/**
 * outboxReplay.ts
 *
 * Sequential replay engine for the offline case-create outbox.
 * Processes queued envelopes one at a time:
 *   - Success  → remove from queue, count as sent
 *   - 409 conflict → remove from queue, count as conflict (stale stableId; user must re-enter)
 *   - Network/fetch error → stop and keep remainder in queue
 */

import { ApiError, type ApiClient } from "../api/client";
import type { CaseOutbox } from "./caseOutbox";

export interface ReplayResult {
  sent: number;
  conflicts: number;
  remaining: number;
}

export async function replayQueued(
  apiClient: ApiClient,
  outbox: CaseOutbox
): Promise<ReplayResult> {
  const items = await outbox.listQueued();
  let sent = 0;
  let conflicts = 0;

  for (const item of items) {
    if (item.id === undefined) continue;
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
      outcome = "conflict";
    }
    // Removal is a storage step, not part of the create: a failure here is
    // surfaced to the caller instead of being mistaken for a create error. The
    // item stays queued and its stable id keeps a later replay idempotent.
    try {
      await outbox.remove(item.id);
    } catch (error) {
      throw new Error("A queued case was processed but could not be removed from offline storage.", { cause: error });
    }
    if (outcome === "sent") sent++;
    else conflicts++;
  }

  const remaining = await outbox.count();
  return { sent, conflicts, remaining };
}
