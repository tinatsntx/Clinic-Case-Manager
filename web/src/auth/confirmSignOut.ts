import type { CaseQueue } from "../offline/caseOutbox";
import { hasCaseQueueLock } from "../offline/legacyCaseOutbox";
import { openCaseDraftStore } from "../offline/caseDraftStore";

export async function confirmSignOut(
  hasDraft: boolean,
  outbox: CaseQueue | null,
  knownQueued: number,
  isCurrent: () => boolean,
  signOut: () => void,
  draftScope?: string | null,
  replayAvailable = hasCaseQueueLock()
) {
  const [count, hasSavedDrafts] = await Promise.all([
    outbox?.count().catch(() => 0),
    draftScope && !hasDraft ? openCaseDraftStore(draftScope).hasDrafts() : false
  ]);
  const queued = Math.max(knownQueued, count ?? 0);
  if (!isCurrent()) return;
  const warnings: string[] = [];
  if (hasDraft) warnings.push("Your unsaved case changes will be discarded.");
  if (draftScope && (hasDraft || hasSavedDrafts)) warnings.push("Your saved case drafts will be removed.");
  if (queued > 0) {
    warnings.push(replayAvailable
      ? "Your queued cases will stay in this browser and will send the next time you sign in with this account and are online."
      : "Your queued cases will stay in this browser. Sending requires Web Locks in this browser profile.");
  }
  if (!warnings.length || window.confirm([...warnings, "Sign out anyway?"].join("\n\n"))) {
    signOut();
  }
}
