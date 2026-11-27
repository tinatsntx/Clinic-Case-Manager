import type { CaseOutbox, QueuedEnvelope } from "./caseOutbox";

export async function inspectLegacyOutbox(legacy: CaseOutbox, userId: string) {
  const movable: QueuedEnvelope[] = [];
  let needsReview = 0;
  for (const item of await legacy.listQueued()) {
    const sync = item.envelope?.sync;
    if (
      item.id !== undefined &&
      sync?.updatedByUserId === userId &&
      sync.updateSource === "web" &&
      item.envelope.record?.id === sync.stableId &&
      typeof sync.stableId === "string" &&
      sync.stableId !== ""
    ) {
      movable.push(item);
    } else {
      needsReview++;
    }
  }
  return { movable, needsReview };
}

export async function moveLegacyCases(
  legacy: CaseOutbox,
  outbox: CaseOutbox,
  items: QueuedEnvelope[],
  isCurrent: () => boolean
): Promise<void> {
  for (const { id, envelope } of items) {
    if (!isCurrent()) return;
    if (id === undefined) continue;
    // Commit the copy before deleting. If both copies survive, replay uses
    // the stable id to recognize an already delivered case.
    await outbox.enqueue(envelope);
    if (!isCurrent()) return;
    await legacy.remove(id);
  }
}
