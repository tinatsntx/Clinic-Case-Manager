import type { CaseQueue, QueuedCreate } from "./caseOutbox";

export async function inspectLegacyOutbox(legacy: CaseQueue, userId: string) {
  const movable: QueuedCreate[] = [];
  let needsReview = 0;
  for (const item of await legacy.listQueued()) {
    const sync = item.envelope?.sync;
    if (
      item.kind !== "update" && item.id !== undefined &&
      sync?.updatedByUserId === userId &&
      sync.updateSource === "web" &&
      sync.baseSyncVersion === 0 &&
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
  legacy: CaseQueue,
  outbox: CaseQueue,
  items: QueuedCreate[],
  isCurrent: () => boolean
): Promise<void> {
  if (!items.length || !isCurrent()) return;
  const queuedIds = createIds(await outbox.listQueued());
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

function createIds(items: Awaited<ReturnType<CaseQueue["listQueued"]>>) {
  return new Set(items.filter((item) => item.kind !== "update").map(({ envelope }) => envelope.sync.stableId));
}

export async function readCaseQueue(outbox: CaseQueue, legacy: CaseQueue, userId: string) {
  const inspected = await inspectLegacyOutbox(legacy, userId).catch(() => null);
  const queued = await (async () => {
    if (!inspected?.movable.length) return outbox.count();
    const current = await outbox.listQueued();
    const ids = createIds(current);
    const currentUnique = ids.size;
    for (const { envelope } of inspected.movable) ids.add(envelope.sync.stableId);
    return current.length + ids.size - currentUnique;
  })().catch(() => null);
  return { queued, needsReview: inspected?.needsReview ?? null };
}

export function hasCaseQueueLock(): boolean {
  return typeof navigator.locks?.request === "function";
}

export async function withCaseQueueLock(scopeKey: string, process: () => Promise<void>): Promise<boolean> {
  if (!hasCaseQueueLock()) return false;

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
