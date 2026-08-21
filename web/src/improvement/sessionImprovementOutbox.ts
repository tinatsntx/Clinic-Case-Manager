import {
  IMPROVEMENT_EVENT_BATCH_SCHEMA_VERSION,
  IMPROVEMENT_EVENT_SCHEMA_VERSION,
  isImprovementEventEnvelopeV1,
  type ImprovementEventEnvelopeV1
} from "./contracts";

export const SESSION_IMPROVEMENT_EVENT_LIMIT = 100;
export const IMPROVEMENT_COLLECTION_STORAGE_KEY = "ccm.improvement.collection.enabled.v1";

export type ImprovementEventDraft = Omit<ImprovementEventEnvelopeV1, "schemaVersion" | "eventId" | "occurredAt">;

export interface SessionImprovementOutboxSnapshot {
  collectionEnabled: boolean;
  queuedCount: number;
}

function randomUuid(): string | null {
  const secureCrypto = globalThis.crypto;
  if (secureCrypto?.randomUUID) return secureCrypto.randomUUID();
  if (!secureCrypto?.getRandomValues) return null;
  const bytes = secureCrypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createImprovementWorkflowRunId(): string | null {
  return randomUuid();
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

/** Memory-only bounded queue: a reload, identity change, or opt-out removes every unsent event. */
export class SessionImprovementOutbox {
  private collectionEnabled: boolean;
  private events: ImprovementEventEnvelopeV1[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(private readonly preferenceStorage: Storage | null = browserStorage()) {
    this.collectionEnabled = preferenceStorage?.getItem(IMPROVEMENT_COLLECTION_STORAGE_KEY) !== "false";
  }

  snapshot(): SessionImprovementOutboxSnapshot {
    return Object.freeze({ collectionEnabled: this.collectionEnabled, queuedCount: this.events.length });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setCollectionEnabled(enabled: boolean): void {
    this.collectionEnabled = enabled;
    if (!enabled) this.events = [];
    try {
      this.preferenceStorage?.setItem(IMPROVEMENT_COLLECTION_STORAGE_KEY, enabled ? "true" : "false");
    } catch {
      // Collection remains memory-only when browser preference storage is unavailable.
    }
    this.notify();
  }

  enqueue(draft: ImprovementEventDraft): ImprovementEventEnvelopeV1 | null {
    if (!this.collectionEnabled) return null;
    const eventId = randomUuid();
    if (!eventId) return null;
    const event: ImprovementEventEnvelopeV1 = {
      ...draft,
      schemaVersion: IMPROVEMENT_EVENT_SCHEMA_VERSION,
      eventId,
      occurredAt: new Date().toISOString()
    };
    if (!isImprovementEventEnvelopeV1(event)) throw new Error("Rejected unsafe improvement event");
    if (this.events.length >= SESSION_IMPROVEMENT_EVENT_LIMIT) this.events.shift();
    this.events.push(Object.freeze(event));
    this.notify();
    return event;
  }

  batch(limit = 100): ReadonlyArray<ImprovementEventEnvelopeV1> {
    return this.events.slice(0, Math.min(100, Math.max(1, limit)));
  }

  acknowledge(eventIds: readonly string[]): void {
    if (!eventIds.length) return;
    const accepted = new Set(eventIds);
    this.events = this.events.filter((event) => !accepted.has(event.eventId));
    this.notify();
  }

  clear(): void {
    if (!this.events.length) return;
    this.events = [];
    this.notify();
  }

  batchEnvelope(limit = 100) {
    return Object.freeze({ schemaVersion: IMPROVEMENT_EVENT_BATCH_SCHEMA_VERSION, events: this.batch(limit) });
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
