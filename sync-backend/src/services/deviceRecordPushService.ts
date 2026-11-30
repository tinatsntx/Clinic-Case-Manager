import { defaultBulkArchivePolicy } from "../config";
import { archiveHoldAudit, bulkArchiveHeld, type ArchiveIntent } from "../db/bulkArchive";
import { deviceRecordFieldValue, deviceRecordProjection } from "../db/deviceRecordPush";
import type { DeviceRecordEnvelope, DeviceRecordPushStore } from "../db/types";
import type { Actor } from "../types";

export type DeviceRecordPushWriter = Pick<DeviceRecordPushStore, "applyDeviceRecordPushWrite" | "setDeviceRecordConflict" | "admitArchiveBatch" | "withAdmittedArchive" | "withBoundedPushWrite" | "addAuditEvent">;
type PushActor = Pick<Actor, "id" | "role">;

interface AcceptedItem {
  stableId: string;
  syncVersion: number;
  status: "upserted" | "unchanged";
}

interface ConflictedItem {
  stableId: string;
  code: "sync_conflict" | "backend_deleted";
  serverSyncVersion: number;
  clientBaseSyncVersion: number;
  conflictingFields: string[];
}

interface RejectedItem {
  stableId: string;
  error: "duplicate_stable_id" | "unknown_base_version" | "write_busy" | typeof bulkArchiveHeld.error;
  message?: string;
}

interface PushResponse {
  upserted: number;
  accepted: AcceptedItem[];
  conflicts: ConflictedItem[];
  rejected: RejectedItem[];
}

export class DeviceRecordPushService {
  constructor(private readonly store: DeviceRecordPushWriter, private readonly bulkArchivePolicy = defaultBulkArchivePolicy) {}

  async push<T extends DeviceRecordEnvelope>(
    items: readonly T[],
    actor: PushActor,
    readCurrent: (stableId: string) => Promise<Extract<DeviceRecordEnvelope, { recordType: T["recordType"] }> | null>
  ): Promise<PushResponse> {
    const response: PushResponse = { upserted: 0, accepted: [], conflicts: [], rejected: [] };
    const seen = new Set<string>();
    const deleteMarkers = new Map<T, ArchiveIntent>();
    for (const item of items) {
      const key = item.sync.stableId.toLowerCase();
      if (!seen.has(key) && item.recordType !== "doctorContact" && item.sync.deletedAt !== null) {
        deleteMarkers.set(item, {
          recordType: item.recordType, stableId: item.sync.stableId,
          baseVersion: item.sync.baseSyncVersion ?? 0, deviceId: item.sync.sourceDeviceId
        });
      }
      seen.add(key);
    }
    const intents = [...deleteMarkers.values()];
    const held = intents.length > 0 && !await this.store.admitArchiveBatch(actor, intents, this.bulkArchivePolicy);
    seen.clear();
    let expired = 0;
    try {
      for (const item of items) {
        const { stableId } = item.sync;
        const key = stableId.toLowerCase();
        if (seen.has(key)) {
          response.rejected.push({ stableId, error: "duplicate_stable_id" });
          continue;
        }
        seen.add(key);

        const intent = deleteMarkers.get(item);
        if (held && intent) {
          response.rejected.push({ stableId, ...bulkArchiveHeld });
          continue;
        }
        const write = () => this.applyItem(item, actor, readCurrent);
        let outcome;
        if (intent) {
          outcome = await this.store.withAdmittedArchive(actor.id, intent, this.bulkArchivePolicy, write);
        } else if (held || expired) {
          outcome = await this.store.withBoundedPushWrite(write);
        } else {
          outcome = await write();
        }
        if (!outcome) {
          if (intent) {
            expired++;
            response.rejected.push({ stableId, ...bulkArchiveHeld });
          } else {
            response.rejected.push({ stableId, error: "write_busy" });
          }
          continue;
        }
        if ("accepted" in outcome) {
          response.accepted.push(outcome.accepted);
          if (outcome.accepted.status === "upserted") response.upserted++;
        } else if ("conflict" in outcome) {
          response.conflicts.push(outcome.conflict);
        } else {
          response.rejected.push(outcome.rejected);
        }
      }
    } finally {
      if (expired) await this.store.addAuditEvent(archiveHoldAudit(actor, expired));
    }
    return response;
  }

  private async applyItem(
    item: DeviceRecordEnvelope,
    actor: PushActor,
    readCurrent: (stableId: string) => Promise<DeviceRecordEnvelope | null>
  ): Promise<{ accepted: AcceptedItem } | { conflict: ConflictedItem } | { rejected: RejectedItem }> {
    const { stableId } = item.sync;
    const clientBaseSyncVersion = item.sync.baseSyncVersion ?? 0;
    for (;;) {
      const result = await this.store.applyDeviceRecordPushWrite(item, actor);
      if (result.status === "upserted" || result.status === "unchanged") {
        return { accepted: { stableId, syncVersion: result.syncVersion, status: result.status } };
      }
      if (result.status === "unknown_base_version") {
        return { rejected: { stableId, error: result.status } };
      }

      // A write can win between the store's version check, this read and the
      // conflict metadata write. Only report conflict metadata that committed.
      const current = await readCurrent(stableId);
      if (!current || (clientBaseSyncVersion !== 0 && !current.sync.deletedAt && current.sync.syncVersion === clientBaseSyncVersion)) {
        continue;
      }

      const conflictingFields = current.sync.deletedAt
        ? ["deletedAt"]
        : deviceRecordProjection[item.recordType].fields
          .filter((field) => deviceRecordFieldValue(current.record, field) !== deviceRecordFieldValue(item.record, field))
          .map(([name]) => name);
      const serverSyncVersion = current.sync.syncVersion;
      const recorded = await this.store.setDeviceRecordConflict(item.recordType, stableId, {
        code: "sync_conflict",
        serverSyncVersion,
        clientBaseSyncVersion,
        conflictingFields,
        resolutionRequired: true
      }, actor);
      if (recorded) {
        return { conflict: {
          stableId,
          code: current.sync.deletedAt ? "backend_deleted" : "sync_conflict",
          serverSyncVersion,
          clientBaseSyncVersion,
          conflictingFields
        } };
      }
    }
  }
}
