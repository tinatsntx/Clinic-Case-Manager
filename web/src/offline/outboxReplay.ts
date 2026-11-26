/**
 * outboxReplay.ts
 *
 * Sequential replay engine for the offline case-create outbox.
 * Processes queued envelopes one at a time:
 *   - Success  → remove from queue, count as sent
 *   - 409 conflict → remove from queue, count as conflict (stale stableId; user must re-enter)
 *   - Network/fetch error → stop and keep remainder in queue
 *   - Removal failure → throw OutboxReplayStorageError with the partial counts
 */

import { ApiError, type ApiClient } from "../api/client";
import type { CaseOutbox } from "./caseOutbox";

export interface ReplayResult {
  sent: number;
  conflicts: number;
  remaining: number;
}

/** Thrown when a processed item could not be removed from offline storage. */
export class OutboxReplayStorageError extends Error {
  readonly partial: { sent: number; conflicts: number };

  constructor(partial: { sent: number; conflicts: number }, options?: ErrorOptions) {
    super("A queued case was processed but could not be removed from offline storage.", options);
    this.name = "OutboxReplayStorageError";
    this.partial = partial;
  }
}

// Stable ids the server accepted in this session whose queued copy could not be
// removed. A later 409 for one of them confirms that earlier create; it is not a
// conflict the user must re-enter.
const createdButNotRemoved = new Set<string>();

export async function replayQueued(
  apiClient: ApiClient,
  outbox: CaseOutbox
): Promise<ReplayResult> {
  const items = await outbox.listQueued();
  let sent = 0;
  let conflicts = 0;

  for (const item of items) {
    if (item.id === undefined) continue;
    const stableId = item.envelope.sync.stableId;
    let outcome: "sent" | "conflict";
    try {
      await apiClient.createCase(item.envelope);
      outcome = "sent";
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409)) {
        // Network error or other non-HTTP failure — stop and keep remainder.
        break;
      }
      // Stale stableId conflict — the case may have been created already.
      // Remove from queue; user must verify and re-enter if needed.
      outcome = createdButNotRemoved.has(stableId) ? "sent" : "conflict";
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
      if (outcome === "sent") createdButNotRemoved.add(stableId);
      throw new OutboxReplayStorageError({ sent, conflicts }, { cause: error });
    }
    createdButNotRemoved.delete(stableId);
  }

  const remaining = await outbox.count();
  return { sent, conflicts, remaining };
}
