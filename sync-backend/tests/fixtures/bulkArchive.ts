import { randomUUID } from "node:crypto";
import { syntheticSeedCases } from "../../src/db/seedData";
import type { Actor } from "../../src/types";

export const admin: Actor = { id: "synthetic-archive-admin", role: "admin", authMode: "dev" };
export const device = "synthetic-archive-phone";

export function syntheticCase() {
  const row = structuredClone(syntheticSeedCases[0]);
  row.record.id = row.sync.stableId = randomUUID();
  return row;
}

export function archive(row: ReturnType<typeof syntheticCase>) {
  return { operation: "archive", stableId: row.sync.stableId, baseSyncVersion: row.sync.syncVersion,
    clientUpdatedAt: row.sync.updatedAt };
}
