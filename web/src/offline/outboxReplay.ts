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
  outbox: CaseOutbox,
  isAuthorized: () => boolean = () => true
): Promise<ReplayResult> {
  const items = await outbox.listQueued();
  let sent = 0;
  let conflicts = 0;

  for (const item of items) {
    if (!isAuthorized()) break;
    if (item.id === undefined) continue;
    try {
      await apiClient.createCase(item.envelope);
      await outbox.remove(item.id);
      sent++;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Stale stableId conflict — the case may have been created already.
        // Remove from queue; user must verify and re-enter if needed.
        await outbox.remove(item.id);
        conflicts++;
        continue;
      }
      // Network error or other non-HTTP failure — stop and keep remainder.
      break;
    }
  }

  const remaining = await outbox.count();
  return { sent, conflicts, remaining };
}
