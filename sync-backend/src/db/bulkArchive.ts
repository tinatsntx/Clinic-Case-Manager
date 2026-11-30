import { randomUUID } from "node:crypto";
import type { BulkArchivePolicy } from "../config";
import type { Actor, AuditEvent } from "../types";

export interface ArchiveIntent {
  recordType: string;
  stableId: string;
  baseVersion: number;
  deviceId: string | null;
}

export interface BulkArchiveStore {
  /** Process an ordinary item in a held batch. Undefined means it must be retried. */
  withBoundedPushWrite<T>(write: () => Promise<T>): Promise<T | undefined>;
  /** Keep the reservation through the write transaction. Undefined means expired or lock-timed-out. */
  withAdmittedArchive<T>(actorId: string, intent: ArchiveIntent, policy: BulkArchivePolicy, write: () => Promise<T>): Promise<T | undefined>;
  admitArchiveBatch(actor: Pick<Actor, "id" | "role">, intents: ArchiveIntent[], policy: BulkArchivePolicy): Promise<boolean>;
}

export const bulkArchiveHeld = {
  error: "bulk_archive_held",
  message: "Bulk archive or delete held. Review the changes with a clinic administrator."
} as const;

export interface ArchiveCharge {
  scope: string;
  item: string;
}

// Count distinct versioned intents, so retries cannot consume another slot. Check the
// authenticated actor even when the client supplies a device ID, and vice versa.
export function archiveCharges(actorId: string, intents: ArchiveIntent[]): ArchiveCharge[] {
  const byScope = new Map<string, Set<string>>();
  for (const intent of intents) {
    const item = [intent.recordType, intent.stableId.toLowerCase(), intent.baseVersion].join(":");
    const scopes = ["actor:" + actorId];
    if (intent.deviceId) scopes.push("device:" + intent.deviceId);
    for (const scope of scopes) {
      const items = byScope.get(scope) ?? new Set<string>();
      items.add(item);
      byScope.set(scope, items);
    }
  }
  return Array.from(byScope, ([scope, items]) => Array.from(items, item => ({ scope, item }))).flat();
}

// Include already committed archives, including writes by the previous server release.
export function chargesForArchiveAudit(id: string, actorId: string, recordId: string, fields: string[]): ArchiveCharge[] {
  const version = fields.find(field => field.startsWith("baseSyncVersion:"));
  const item = version ? "case:" + recordId.toLowerCase() + ":" + version.slice("baseSyncVersion:".length) : "audit:" + id;
  const device = fields.find(field => field.startsWith("clientId:"));
  const charges = [{ scope: "actor:" + actorId, item }];
  if (device) charges.push({ scope: "device:" + device.slice("clientId:".length), item });
  return charges;
}

export function archiveAllowance(activeCases: number, policy: BulkArchivePolicy): number {
  return Math.max(5, Math.min(policy.maxItems, Math.floor(activeCases * policy.percent / 100)));
}

export function exceedsAllowance(recent: ArchiveCharge[], requested: ArchiveCharge[], limit: number): boolean {
  const items = new Map<string, Set<string>>();
  for (const row of recent) {
    const seen = items.get(row.scope) ?? new Set<string>();
    seen.add(row.item);
    items.set(row.scope, seen);
  }
  for (const row of requested) {
    const seen = items.get(row.scope) ?? new Set<string>();
    if (!seen.has(row.item) && seen.size >= limit) return true;
    seen.add(row.item);
    items.set(row.scope, seen);
  }
  return false;
}

export function archiveHoldAudit(actor: Pick<Actor, "id" | "role">, held: number, limit?: number): AuditEvent {
  return {
    id: randomUUID(), actorId: actor.id, role: actor.role, action: "iphone_sync_archive_held",
    recordId: "00000000-0000-0000-0000-000000000000", sourceClient: "iphone-sync",
    timestamp: new Date().toISOString(), changedFields: limit === undefined ? [`held:${held}`] : [`held:${held}`, `limit:${limit}`]
  };
}
