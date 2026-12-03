import { describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate";
import { PostgresCaseStore } from "../src/db/postgres";
import { syntheticSeedCases } from "../src/db/seedData";
import { IPhoneBackupImportService } from "../src/services/iphoneBackupImportService";
import { createClinicTestDatabase } from "./helpers/clinicPostgresTestUrl";

const databaseUrl = process.env.CLINIC_POSTGRES_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("PostgreSQL iPhone backup import", () => {
  it("previews and updates an existing case from an uppercase backup UUID", async () => {
    const database = await createClinicTestDatabase(databaseUrl!);
    const store = new PostgresCaseStore(database.url);
    try {
      await runMigrations(database.url);
      const seed = syntheticSeedCases[0];
      const id = "a2de700e-5a95-47da-afe7-1f739444adb0";
      await store.saveCase({
        ...seed,
        record: { ...seed.record, id },
        sync: { ...seed.sync, stableId: id, syncVersion: 1, updatedAt: "2026-05-20T14:10:00Z" }
      });
      const payload = {
        schemaVersion: 5,
        exportedAt: "2026-05-28T12:00:00Z",
        cdlCases: [{
          id: id.toUpperCase(),
          date: seed.record.caseDate,
          createdAt: seed.sync.createdAt,
          updatedAt: "2026-05-21T14:10:00Z",
          direction: seed.record.direction,
          status: seed.record.status,
          provider: seed.record.providerName,
          patientId: seed.record.patientIdentifier,
          priority: seed.record.priority,
          caseType: seed.record.caseType,
          product: "Synthetic updated product"
        }]
      };
      const service = new IPhoneBackupImportService(store);
      await expect(service.dryRun(payload)).resolves.toMatchObject({ newCases: 0, updates: 1, committed: false });
      await expect(service.commit(payload, { id: "synthetic-admin", role: "admin", authMode: "dev" }))
        .resolves.toMatchObject({ newCases: 0, updates: 1, committed: true });
      await expect(store.getCase(id)).resolves.toMatchObject({
        record: { id, product: "Synthetic updated product" },
        sync: { stableId: id, syncVersion: 2 }
      });
    } finally {
      try { await store.close(); }
      finally { await database.drop(); }
    }
  }, 60_000);
});
