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
  if (!items.length || !isCurrent()) return;
  const queuedIds = new Set((await outbox.listQueued()).map(({ envelope }) => envelope.sync.stableId));
  for (const { id, envelope } of items) {
    if (!isCurrent()) return;
    if (id === undefined) continue;
    const stableId = envelope.sync.stableId;
    // A prior copy may have committed before deleting the legacy row.
    if (!queuedIds.has(stableId)) {
      await outbox.enqueue(envelope);
      queuedIds.add(stableId);
    }
    if (!isCurrent()) return;
    await legacy.remove(id);
  }
}

export async function readCaseQueue(outbox: CaseOutbox, legacy: CaseOutbox, userId: string) {
  const inspected = await inspectLegacyOutbox(legacy, userId).catch(() => null);
  const queued = await (async () => {
    if (!inspected?.movable.length) return outbox.count();
    const current = await outbox.listQueued();
    const ids = new Set(current.map(({ envelope }) => envelope.sync.stableId));
    const currentUnique = ids.size;
    for (const { envelope } of inspected.movable) ids.add(envelope.sync.stableId);
    return current.length + ids.size - currentUnique;
  })().catch(() => null);
  return { queued, needsReview: inspected?.needsReview ?? null };
}

export async function withCaseQueueLock(scopeKey: string, process: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks?.request) return false;

  let acquired = false;
  try {
    await navigator.locks.request(`ccm-case-outbox-${scopeKey}`, async () => {
      acquired = true;
      await process();
    });
    return acquired;
  } catch (error) {
    if (acquired) throw error;
    // Remain queued if this context cannot acquire a cross-tab lock.
    return false;
  }
}
