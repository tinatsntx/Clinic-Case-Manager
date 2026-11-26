/**
 * outboxReplay.ts
 *
 * Sequential replay engine for the offline case-create outbox.
 * Processes queued envelopes one at a time:
 *   - Success  → remove from queue, count as sent
 *   - 409 conflict → remove from queue, count as conflict (stale stableId; user must re-enter)
 *   - Network/fetch error, or no response within the create timeout → stop and
 *     keep remainder in queue
 *   - Removal or final count failure → throw OutboxReplayStorageError with the
 *     counts confirmed so far
 */

import { ApiError, type ApiClient } from "../api/client";
import type { CaseOutbox, QueuedEnvelope } from "./caseOutbox";

export interface ReplayResult {
  sent: number;
  conflicts: number;
  remaining: number;
}

/**
 * Thrown when offline storage fails after the server confirmed some items:
 * a processed item could not be removed, or the remaining count could not be read.
 */
export class OutboxReplayStorageError extends Error {
  readonly partial: { sent: number; conflicts: number };

  constructor(
    partial: { sent: number; conflicts: number },
    options?: ErrorOptions,
    message = "A queued case was processed but could not be removed from offline storage."
  ) {
    super(message, options);
    this.name = "OutboxReplayStorageError";
    this.partial = partial;
  }
}

// Queued entries the server accepted in this session whose copy could not be
// removed, keyed by outbox scope (backend + account), queued entry id and
// stable id. A later 409 for that same entry confirms the earlier create; it is
// not a conflict the user must re-enter. Other scopes and entries are unaffected.
const createdButNotRemoved = new Set<string>();

function acceptedKey(outbox: CaseOutbox, entryId: number, stableId: string): string {
  return JSON.stringify([outbox.scopeKey, entryId, stableId]);
}

/** How long one replayed create may wait for the server before the replay stops. */
export const OUTBOX_REPLAY_CREATE_TIMEOUT_MS = 30_000;

// Bounds a replayed create so a stalled request cannot hold the per-scope
// replay lock (and so every later reconnect) open until the page reloads. The
// request is aborted and the create rejects as a non-409 failure, which stops
// the replay and keeps the item queued for the next reconnect.
async function createWithTimeout(
  apiClient: ApiClient,
  envelope: QueuedEnvelope["envelope"]
): Promise<void> {
  const controller = new AbortController();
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
  }
}

// At most one replay runs per outbox scope. A replay requested while one is
// running joins it, so overlapping reconnects never send a queued item twice
// (which would report the second copy as a conflict to re-enter).
const activeReplays = new Map<string, Promise<ReplayResult>>();

export function replayQueued(
  apiClient: ApiClient,
  outbox: CaseOutbox
): Promise<ReplayResult> {
  const running = activeReplays.get(outbox.scopeKey);
  if (running) return running;
  const replay: Promise<ReplayResult> = replayOnce(apiClient, outbox).finally(() => {
    if (activeReplays.get(outbox.scopeKey) === replay) activeReplays.delete(outbox.scopeKey);
  });
  activeReplays.set(outbox.scopeKey, replay);
  return replay;
}

async function replayOnce(
  apiClient: ApiClient,
  outbox: CaseOutbox
): Promise<ReplayResult> {
  const items = await outbox.listQueued();
  let sent = 0;
  let conflicts = 0;

  for (const item of items) {
    if (item.id === undefined) continue;
    const accepted = acceptedKey(outbox, item.id, item.envelope.sync.stableId);
    let outcome: "sent" | "conflict";
    try {
      await createWithTimeout(apiClient, item.envelope);
      outcome = "sent";
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) {
        // Network error or other non-HTTP failure — stop and keep remainder.
        break;
      }
      // Stale stableId conflict — the case may have been created already.
      // Remove from queue; user must verify and re-enter if needed.
      outcome = createdButNotRemoved.has(accepted) ? "sent" : "conflict";
    }
    // Removal is a storage step, not part of the create: a failure here is
    // surfaced to the caller instead of being mistaken for a create error. The
    // item stays queued and its stable id keeps a later replay idempotent.
    // The throw carries the counts so far, including this item.
    if (outcome === "sent") sent++;
    else conflicts++;
    try {
      await outbox.remove(item.id);
    } catch (error) {
      if (outcome === "sent") createdButNotRemoved.add(accepted);
      throw new OutboxReplayStorageError({ sent, conflicts }, { cause: error });
    }
    createdButNotRemoved.delete(accepted);
  }

  let remaining: number;
  try {
    remaining = await outbox.count();
  } catch (error) {
    // The sends and conflicts above are confirmed; keep them for the caller.
    throw new OutboxReplayStorageError(
      { sent, conflicts },
      { cause: error },
      "Queued cases were processed but the remaining offline queue could not be counted."
    );
  }
  return { sent, conflicts, remaining };
}
