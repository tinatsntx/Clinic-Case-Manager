/**
 * outboxReplay.ts
 *
 * Sequential replay engine for the offline case-create outbox.
 * Processes queued envelopes one at a time:
 *   - Success  → remove from queue, count as sent
 *   - 409 whose server record is this stable id with the same content → remove
 *     from queue, count as already sent (an earlier replay, another tab or a
 *     create that committed after its timeout already delivered it)
 *   - Any other 409 → remove from queue, count as conflict (user must re-enter)
 *   - Network/fetch error, or no response within the create timeout → stop and
 *     keep remainder in queue
 *   - Removal or final count failure → throw OutboxReplayStorageError with the
 *     counts confirmed so far
 */

import { ApiError, isWritesPaused, type ApiClient } from "../api/client";
import type { CaseOutbox, QueuedEnvelope } from "./caseOutbox";

export interface ReplayCounts {
  sent: number;
  alreadySent: number;
  conflicts: number;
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
export function replaySummary({ sent, alreadySent, conflicts }: ReplayCounts): string {
  const parts: string[] = [];
  if (sent > 0) parts.push(`${sent} queued case${sent === 1 ? "" : "s"} sent`);
  if (alreadySent > 0) parts.push(`${alreadySent} already on the server`);
  if (conflicts > 0) parts.push(`${conflicts} conflict${conflicts === 1 ? "" : "s"} (re-enter)`);
  return parts.join("; ");
}

// The backend answers a create with 409 only when it already stores a record
// under the queued stable id. It returns that envelope as serverRecord and lists
// the record fields where the queued copy differs as conflictingFields. A live
// server envelope whose record and sync both carry this stable id, with an
// explicit null deletedAt and an empty conflictingFields list, is this queued
// case already delivered; a deleted, missing, malformed or different one (for
// example a corrected second offline save of the same form) is a conflict the
// user must check.
function serverHoldsCase(error: ApiError, stableId: string): boolean {
  const body = error.body as {
    conflictingFields?: unknown;
    serverRecord?: { record?: { id?: unknown } | null; sync?: { stableId?: unknown; deletedAt?: unknown } };
  } | null;
  const record = body?.serverRecord?.record;
  const server = body?.serverRecord?.sync;
  return (
    typeof record === "object" &&
    record !== null &&
    record.id === stableId &&
    server?.stableId === stableId &&
    server.deletedAt === null &&
    Array.isArray(body?.conflictingFields) &&
    body.conflictingFields.length === 0
  );
}

/** How long one replayed create may wait for the server before the replay stops. */
export const OUTBOX_REPLAY_CREATE_TIMEOUT_MS = 30_000;

// Bounds a replayed create so a stalled request cannot hold the per-scope
// replay lock (and so every later reconnect) open until the page reloads. The
// request is aborted and the create rejects as a non-409 failure, which stops
// the replay and keeps the item queued for the next reconnect.
async function createWithTimeout(
  apiClient: ApiClient,
  envelope: QueuedEnvelope["envelope"],
  ownerSignal?: AbortSignal
): Promise<void> {
  const controller = new AbortController();
  const abortForOwner = () => controller.abort(ownerSignal?.reason);
  ownerSignal?.addEventListener("abort", abortForOwner, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const reason = new Error("Replayed case create timed out.");
      controller.abort(reason);
      reject(reason);
    }, OUTBOX_REPLAY_CREATE_TIMEOUT_MS);
  });
  try {
    await Promise.race([apiClient.createCase(envelope, { signal: controller.signal }), timedOut]);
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
  ownerSignal?: AbortSignal
): Promise<ReplayResult> {
  const running = activeReplays.get(outbox.scopeKey);
  if (running?.owner === isCurrent) return running.replay;
  const start = () => replayOnce(apiClient, outbox, isCurrent, ownerSignal);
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
  ownerSignal?: AbortSignal
): Promise<ReplayResult> {
  const items = await outbox.listQueued();
  let retryableFailure = false;
  let writesPaused = false;
  const counts: ReplayCounts = { sent: 0, alreadySent: 0, conflicts: 0 };
  // A stopped replay reports the items it left queued without touching storage.
  const stopped = (processed: number): ReplayResult => ({ ...counts, remaining: items.length - processed });

  for (const [index, item] of items.entries()) {
    if (!isCurrent()) return stopped(index);
    if (item.id === undefined) continue;
    let outcome: keyof ReplayCounts;
    try {
      await createWithTimeout(apiClient, item.envelope, ownerSignal);
      outcome = "sent";
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) {
        // Keep the remainder. Only transient failures schedule a timed retry.
        retryableFailure = !(err instanceof ApiError) || err.status === 429 || err.status >= 500;
        writesPaused = isWritesPaused(err);
        break;
      }
      outcome = serverHoldsCase(err, item.envelope.sync.stableId) ? "alreadySent" : "conflicts";
    }
    // Stopped mid-item: the entry stays queued for the next replay (a create
    // the server accepted then comes back as already sent).
    if (!isCurrent()) return stopped(index);
    // Removal is a storage step, not part of the create: a failure here is
    // surfaced to the caller instead of being mistaken for a create error. The
    // item stays queued; its stable id makes a later replay report it as
    // already sent. The throw carries the counts so far, including this item.
    counts[outcome]++;
    try {
      await outbox.remove(item.id);
    } catch (error) {
      throw new OutboxReplayStorageError({ ...counts }, { cause: error });
    }
  }

  if (!isCurrent()) return stopped(items.length);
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
