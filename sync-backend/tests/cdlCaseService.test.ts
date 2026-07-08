import { describe, expect, it } from "vitest";
import { CDLCaseService } from "../src/services/cdlCaseService";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { CDLCaseSyncEnvelope } from "../src/types";

function uuid(number: number): string {
  return `00000000-0000-0000-0000-${number.toString().padStart(12, "0")}`;
}

function envelope(number: number, overrides: any = {}) {
  const id = uuid(number);
  const syncOverrides = overrides.sync ?? {};
  const recordOverrides = overrides.record ?? {};
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id,
      caseDate: "2026-05-29T12:00:00.000Z",
      direction: "outbound",
      status: "case_sent",
      providerName: "Synthetic Provider",
      patientIdentifier: `SYNTHETIC, S${number.toString().padStart(4, "0")}`,
      caseType: "crown",
      priority: "routine",
      labName: "Synthetic Lab",
      ...recordOverrides
    },
    sync: {
      stableId: id,
      syncVersion: 1,
      baseSyncVersion: 0,
      createdAt: "2026-05-29T12:00:00.000Z",
      updatedAt: "2026-05-29T12:00:00.000Z",
      deletedAt: null,
      updateSource: "web",
      updatedByUserId: "synthetic-system",
      ...syncOverrides
    }
  } as CDLCaseSyncEnvelope;
}

describe("CDLCaseService.batchSync", () => {
    it("handles creations, updates, and conflicts in a single batch", async () => {
        const store = new MemoryCaseStore();
        const service = new CDLCaseService(store);
        const actor = { id: "test-actor", role: "operator" as any };

        const currentEnv1 = envelope(1);
        await store.saveCase(currentEnv1);

        const currentEnv2 = envelope(2);
        await store.saveCase(currentEnv2);

        // creation
        const env3 = envelope(3);
        // clean update
        const env1Update = envelope(1, {
            sync: { baseSyncVersion: 1 },
            record: { caseType: "bridge" }
        });
        // conflict update
        const env2Conflict = envelope(2, {
            sync: { baseSyncVersion: 0 },
            record: { caseType: "implant" }
        });

        const result = await service.batchSync([env3, env1Update, env2Conflict], actor);

        expect(result.accepted).toHaveLength(2);
        expect(result.accepted.some(c => c.sync.stableId === uuid(3))).toBe(true);
        expect(result.accepted.some(c => c.sync.stableId === uuid(1))).toBe(true);

        expect(result.conflicts).toHaveLength(1);
        expect(result.conflicts[0].stableId).toBe(uuid(2));

        // Ensure store actually updated
        const updated1 = await store.getCase(uuid(1));
        expect(updated1!.record.caseType).toBe("bridge");
        expect(updated1!.sync.syncVersion).toBe(2);

        const updated2 = await store.getCase(uuid(2));
        expect(updated2!.record.caseType).toBe("crown"); // Should not have changed due to conflict
    });

    it("propagates non-conflict errors", async () => {
        const store = new MemoryCaseStore();
        const service = new CDLCaseService(store);
        const actor = { id: "test-actor", role: "operator" as any };

        // Mock store.getCase to throw an error for a specific ID
        const originalGetCase = store.getCase.bind(store);
        store.getCase = async (id: string) => {
            if (id === uuid(99)) {
                throw new Error("Database connection failed");
            }
            return originalGetCase(id);
        };

        const env = envelope(99);

        await expect(service.batchSync([env], actor)).rejects.toThrow("Database connection failed");
    });
});
