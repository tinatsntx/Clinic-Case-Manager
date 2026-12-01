/**
 * outboxReplay.ts
 *
 * Sequential replay engine for the offline case outbox.
 * Processes queued envelopes one at a time:
 *   - Success  → remove from queue, count as sent
 *   - 409 confirming the queued create or exact update revision → remove
 *     from queue, count as already sent (an earlier replay, another tab or a
 *     create that committed after its timeout already delivered it)
 *   - Any other create 409 → keep for review and continue
 *   - Other non-retryable 4xx → keep the entry for the operator to resolve and continue
 *   - Network/fetch error, or no response within the create timeout → stop and
 *     keep remainder in queue
 *   - Removal or final count failure → throw OutboxReplayStorageError with the
 *     counts confirmed so far
 */

import { ApiError, isWritesPaused, type ApiClient } from "../api/client";
import type { SyncMetadata } from "../types";
import type { CaseOutbox, QueuedEnvelope, QueuedUpdate } from "./caseOutbox";

export interface ReplayCounts {
  sent: number;
  alreadySent: number;
  conflicts: number;
  updateConflicts?: number;
  deletedUpdates?: number;
  rejectedUpdates?: number;
  rejectedCreates?: number;
}

export interface ReplayResult extends ReplayCounts {
  remaining: number;
  retryableFailure?: true;
  writesPaused?: true;
}

/**
 * Thrown when offline storage fails after the server confirmed some items:
 * a processed item could not be removed, or the remaining count could not be read.
 */
export class OutboxReplayStorageError extends Error {
  readonly partial: ReplayCounts;

  constructor(
    partial: ReplayCounts,
    options?: ErrorOptions,
    message = "A queued case was processed but could not be removed from offline storage."
  ) {
    super(message, options);
    this.name = "OutboxReplayStorageError";
    this.partial = partial;
  }
}

/** Banner text for a finished replay; empty when nothing was processed. */
export function replaySummary({ sent, alreadySent, conflicts, rejectedUpdates = 0, rejectedCreates = 0 }: ReplayCounts): string {
  const parts: string[] = [];
  if (sent > 0) parts.push(`${sent} queued case${sent === 1 ? "" : "s"} sent`);
  if (alreadySent > 0) parts.push(`${alreadySent} already on the server`);
  if (conflicts > 0) parts.push(`${conflicts} queued new case${conflicts === 1 ? " needs" : "s need"} review`);
  if (rejectedUpdates > 0) parts.push(`Server did not accept ${rejectedUpdates} queued edit${rejectedUpdates === 1 ? "" : "s"}`);
  if (rejectedCreates > 0) parts.push(`Server did not accept ${rejectedCreates} queued new case${rejectedCreates === 1 ? "" : "s"}`);
  return parts.join("; ");
}

export function canReplayQueuedUpdate(item: QueuedUpdate, offlineCaseEdits: boolean): boolean {
  return offlineCaseEdits && item.queuedWithOfflineCaseEdits === true &&
    item.reviewedBaseSyncVersion === undefined && item.status === "pending";
}

function serverHoldsCase(error: ApiError, item: QueuedEnvelope): boolean {
  const body = error.body as {
    conflictingFields?: unknown;
    serverRecord?: { record?: Record<string, unknown> | null; sync?: Partial<SyncMetadata> };
  } | null;
  const record = body?.serverRecord?.record;
  const server = body?.serverRecord?.sync;
  const stableId = item.envelope.sync.stableId;
  if (!record || record.id !== stableId || server?.stableId !== stableId || server.deletedAt !== null ||
    !Array.isArray(body?.conflictingFields) || body.conflictingFields.length !== 0) return false;
  if (item.kind !== "update") return true;

  // A stale PUT can have identical case fields even when a peer made the edit.
  // Save records the session actor. The backend stamps that actor and advances the submitted base once.
  const sync = item.envelope.sync;
  const base = item.baseSyncVersion;
  if (server.baseSyncVersion !== base || server.syncVersion !== base + 1 || server.conflict !== null ||
    server.updatedAt !== sync.updatedAt || server.lastSyncedAt !== sync.lastSyncedAt ||
    server.updateSource !== sync.updateSource || server.sourceDeviceId !== sync.sourceDeviceId ||
    !sync.updatedByUserId || server.updatedByUserId !== sync.updatedByUserId) return false;

  // Save already normalized the queued record. Older envelopes can omit the nullable partial-return list.
  const queued = { ...item.envelope.record, cdlPartialReturnRecords: item.envelope.record.cdlPartialReturnRecords ?? null };
  return Object.entries(queued).every(([field, value]) => {
    const stored = field === "cdlPartialReturnRecords" ? record[field] ?? null : record[field];
    return JSON.stringify(stored) === JSON.stringify(value);
  });
}

/** How long one replayed create may wait for the server before the replay stops. */
export const OUTBOX_REPLAY_CREATE_TIMEOUT_MS = 30_000;

// Bound the time a stalled write can hold the scope lock.
async function writeWithTimeout(
  apiClient: ApiClient,
  item: QueuedEnvelope,
  ownerSignal?: AbortSignal
): Promise<void> {
  const controller = new AbortController();
  const abortForOwner = () => controller.abort(ownerSignal?.reason);
  ownerSignal?.addEventListener("abort", abortForOwner, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const reason = new Error("Replayed case write timed out.");
      controller.abort(reason);
      reject(reason);
    }, OUTBOX_REPLAY_CREATE_TIMEOUT_MS);
  });
  try {
    const { envelope } = item;
    const options = { signal: controller.signal };
    if (item.kind === "update") {
      const baseSyncVersion = item.baseSyncVersion;
      const write = apiClient.updateCase(item.caseId, {
        ...envelope,
        sync: { ...envelope.sync, syncVersion: baseSyncVersion, baseSyncVersion }
      }, options);
      await Promise.race([write, timedOut]);
    } else {
      await Promise.race([apiClient.createCase(envelope, options), timedOut]);
    }
  } finally {
    clearTimeout(timer);
    ownerSignal?.removeEventListener("abort", abortForOwner);
  }
}

// At most one replay runs per outbox scope. A replay requested by the same
// owner (the same isCurrent function) while one is running joins it, so
// overlapping reconnects in one tab do not send a queued item twice. A
// different owner (for example a fresh session of the same account whose
// predecessor expired mid-replay) runs its own replay once the running one
// settles, so items the old owner stopped on are still sent.
const activeReplays = new Map<string, { owner: () => boolean; replay: Promise<ReplayResult> }>();
// Replay stops at the first storage failure. Keep only that acknowledged
// revision per scope so reconnects and fresh owners retry its local removal.
const pendingUpdateCleanup = new Map<string, string>();
const alwaysCurrent = () => true;

/**
 * Replays the queue with apiClient while isCurrent() holds. Once the session or
 * outbox that started the replay is gone, it starts no further create, removal
 * or count and leaves the unprocessed items queued. Pass the same isCurrent
 * function for calls that should join one replay.
 */
export function replayQueued(
  apiClient: ApiClient,
  outbox: CaseOutbox,
  isCurrent: () => boolean = alwaysCurrent,
  ownerSignal?: AbortSignal,
  offlineCaseEdits = false
): Promise<ReplayResult> {
  const running = activeReplays.get(outbox.scopeKey);
  if (running?.owner === isCurrent) return running.replay;
  const start = () => replayOnce(apiClient, outbox, isCurrent, ownerSignal, offlineCaseEdits);
  const replay: Promise<ReplayResult> = (running ? running.replay.then(start, start) : start()).finally(() => {
    if (activeReplays.get(outbox.scopeKey)?.replay === replay) activeReplays.delete(outbox.scopeKey);
  });
  activeReplays.set(outbox.scopeKey, { owner: isCurrent, replay });
  return replay;
}

async function replayOnce(
  apiClient: ApiClient,
  outbox: CaseOutbox,
  isCurrent: () => boolean,
  ownerSignal: AbortSignal | undefined,
  offlineCaseEdits: boolean
): Promise<ReplayResult> {
  const queued = await outbox.listQueued();
  // Held updates are excluded from both sends and acknowledged-write cleanup.
  const items = queued.filter((item) => item.kind !== "update" || canReplayQueuedUpdate(item, offlineCaseEdits));
  let retryableFailure = false;
  let writesPaused = false;
  const counts: ReplayCounts = { sent: 0, alreadySent: 0, conflicts: 0 };
  let leftQueued = queued.length;
  const stopped = (): ReplayResult => ({ ...counts, remaining: leftQueued });

  async function removeAcknowledgedUpdate(item: QueuedUpdate) {
    try {
      if (await outbox.changeUpdate(item, "remove")) leftQueued--;
    } catch (error) {
      throw new OutboxReplayStorageError({ ...counts }, { cause: error }, "A queued edit could not be updated in offline storage.");
    }
    pendingUpdateCleanup.delete(outbox.scopeKey);
  }

  const acknowledgedRevision = pendingUpdateCleanup.get(outbox.scopeKey);
  if (acknowledgedRevision !== undefined) {
    if (!isCurrent()) return stopped();
    const item = items.find((row) => row.kind === "update" && row.revision === acknowledgedRevision);
    if (item?.kind === "update") {
      await removeAcknowledgedUpdate(item);
      counts.alreadySent++;
    } else {
      // Another tab removed or replaced this revision while cleanup waited.
      pendingUpdateCleanup.delete(outbox.scopeKey);
    }
  }

  for (const item of items) {
    if (!isCurrent()) return stopped();
    if (item.id === undefined || (item.kind === "update" ? item.status !== "pending" : item.status === "rejected")) continue;
    if (item.kind === "update" && item.revision === acknowledgedRevision) continue;
    let outcome: keyof ReplayCounts = "sent";
    try {
      await writeWithTimeout(apiClient, item, ownerSignal);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && serverHoldsCase(err, item)) {
        outcome = "alreadySent";
      } else if (item.kind === "update" && err instanceof ApiError && (err.status === 409 || err.status === 404)) {
        outcome = err.status === 409 ? "updateConflicts" : "deletedUpdates";
      } else if (item.kind !== "update" && err instanceof ApiError && err.status === 409) {
        outcome = "conflicts";
      } else if (err instanceof ApiError && err.status >= 400 && err.status < 500 &&
        err.status !== 401 && err.status !== 408 && err.status !== 429) {
        outcome = item.kind === "update" ? "rejectedUpdates" : "rejectedCreates";
      } else {
        // Keep the remainder. Only transient failures schedule a timed retry.
        retryableFailure = !(err instanceof ApiError) || err.status === 408 || err.status === 429 || err.status >= 500;
        writesPaused = isWritesPaused(err);
        break;
      }
    }
    if (item.kind === "update" && (outcome === "sent" || outcome === "alreadySent")) {
      pendingUpdateCleanup.set(outbox.scopeKey, item.revision);
      if (!isCurrent()) return stopped();
      counts[outcome]++;
      await removeAcknowledgedUpdate(item);
      continue;
    }
    if (!isCurrent()) return stopped();
    try {
      if (item.kind === "update") {
        const status = outcome === "updateConflicts" ? "conflicted" : outcome === "deletedUpdates" ? "deleted" : "rejected";
        if (await outbox.changeUpdate(item, status)) counts[outcome] = (counts[outcome] ?? 0) + 1;
      } else if (outcome === "rejectedCreates" || outcome === "conflicts") {
        if (await outbox.changeCreate(item.id, "rejected")) counts[outcome] = (counts[outcome] ?? 0) + 1;
      } else {
        counts[outcome] = (counts[outcome] ?? 0) + 1;
        await outbox.remove(item.id);
        leftQueued--;
      }
    } catch (error) {
      throw new OutboxReplayStorageError(
        { ...counts }, { cause: error },
        item.kind === "update" ? "A queued edit could not be updated in offline storage."
          : outcome === "rejectedCreates" || outcome === "conflicts" ? "A queued new case could not be updated in offline storage." : undefined
      );
    }
  }

  if (!isCurrent()) return stopped();
  let remaining: number;
  try {
    remaining = await outbox.count();
  } catch (error) {
    // The processed items above are confirmed; keep them for the caller.
    throw new OutboxReplayStorageError(
      { ...counts },
      { cause: error },
      "Queued cases were processed but the remaining offline queue could not be counted."
    );
  }
  return {
    ...counts, remaining,
    ...(retryableFailure && { retryableFailure: true }),
    ...(writesPaused && { writesPaused: true })
  };
}
