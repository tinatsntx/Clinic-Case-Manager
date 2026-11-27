import { describe, expect, it } from "vitest";
import { archiveSyntheticCase, validateArchiveSyntheticCaseEnv } from "../src/admin/archiveSyntheticCase";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import { CDLCaseService } from "../src/services/cdlCaseService";
import type { CDLCaseSyncEnvelope } from "../src/types";

function cloneCase(): CDLCaseSyncEnvelope {
  return JSON.parse(JSON.stringify(syntheticSeedCases[0])) as CDLCaseSyncEnvelope;
}

function syntheticCase(patientIdentifier = "SYNTHETIC, S9201", stableId = "00000000-0000-0000-0000-000000009201"): CDLCaseSyncEnvelope {
  const item = cloneCase();
  item.record.id = stableId;
  item.sync.stableId = item.record.id;
  item.record.patientIdentifier = patientIdentifier;
  item.record.providerName = "Synthetic Repair Provider";
  item.record.doctorCaseId = "SYN-REPAIR-9201";
  item.sync.syncVersion = 1;
  item.sync.baseSyncVersion = 0;
  item.sync.deletedAt = null;
  return item;
}

function serviceWithSeed(seed: CDLCaseSyncEnvelope[]) {
  return new CDLCaseService(new MemoryCaseStore(seed));
}

describe("archive synthetic admin repair", () => {
  it("requires explicit repair opt-in and a synthetic patient identifier", () => {
    expect(() =>
      validateArchiveSyntheticCaseEnv({
        DATABASE_URL: "postgres://localhost:5433/ccm_sync_dev",
        SYNTHETIC_PATIENT_IDENTIFIER: "SYNTHETIC, S9201"
      })
    ).toThrow(/ALLOW_SYNTHETIC_ADMIN_REPAIR/);

    expect(() =>
      validateArchiveSyntheticCaseEnv({
        ALLOW_SYNTHETIC_ADMIN_REPAIR: "true",
        DATABASE_URL: "postgres://localhost:5433/ccm_sync_dev",
        SYNTHETIC_PATIENT_IDENTIFIER: "REAL, P1234"
      })
    ).toThrow(/SYNTHETIC_PATIENT_IDENTIFIER/);
  });

  it("archives one matching synthetic case through the service soft-delete path", async () => {
    const service = serviceWithSeed([syntheticCase()]);

    const result = await archiveSyntheticCase(service, "SYNTHETIC, S9201");

    expect(result.dryRun).toBe(false);
    expect(result.syncVersion).toBe(2);
    expect(result.deletedAt).toEqual(expect.any(String));
    expect(result.auditEvents).toBe(1);
    await expect(service.getCase(result.stableId)).rejects.toThrow();
    const audit = await service.auditForCase(result.stableId, {
      id: "synthetic-admin-repair",
      role: "admin",
      authMode: "dev"
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      action: "soft_delete",
      actorId: "synthetic-admin-repair",
      role: "admin",
      changedFields: ["deletedAt"]
    });
  });

  it("supports dry-run without modifying the matching synthetic case", async () => {
    const service = serviceWithSeed([syntheticCase()]);

    const result = await archiveSyntheticCase(service, "SYNTHETIC, S9201", { dryRun: true });

    expect(result.dryRun).toBe(true);
    expect(result.syncVersion).toBe(1);
    expect(result.deletedAt).toBeNull();
    expect(await service.getCase(result.stableId)).toBeTruthy();
  });

  it("refuses ambiguous or non-synthetic repairs", async () => {
    await expect(archiveSyntheticCase(serviceWithSeed([]), "SYNTHETIC, S9201")).rejects.toThrow(/No active synthetic case/);
    await expect(archiveSyntheticCase(serviceWithSeed([syntheticCase("REAL, P1234")]), "REAL, P1234")).rejects.toThrow(
      /Only SYNTHETIC/
    );
    await expect(
      archiveSyntheticCase(
        serviceWithSeed([syntheticCase(), syntheticCase("SYNTHETIC, S9201", "00000000-0000-0000-0000-000000009202")]),
        "SYNTHETIC, S9201"
      )
    ).rejects.toThrow(/Multiple active synthetic cases/);
  });
});
