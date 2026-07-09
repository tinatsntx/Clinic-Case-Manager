import {
  getSyntheticCaseProofGuidedReviewSteps,
  getSyntheticCaseProofTrialPackets
} from "./caseProofSyntheticTrialWorkbench";

export const CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY =
  "clinic-case-manager-caseproof-synthetic-trial-workspace-draft-v1";
export const CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY =
  "clinic-case-manager-caseproof-synthetic-trial-workspace-draft-v2";
// Increment when fixed preset identity or reconstructed draft semantics change.
export const CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION = 2;

export interface CaseProofSyntheticTrialWorkspaceSavedDraft {
  readonly schemaVersion: typeof CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION;
  readonly packetLabel: string;
  readonly savedAt: string;
  readonly guidedStepIndex: number | null;
}

export interface CaseProofSyntheticTrialWorkspaceDraftSnapshot {
  readonly packetLabel: string;
  readonly guidedStepIndex: number | null;
}

export type CaseProofSyntheticTrialWorkspaceDraftPersistenceState =
  | { readonly status: "disabled" }
  | { readonly status: "empty" }
  | { readonly status: "invalid" }
  | { readonly status: "unavailable" }
  | { readonly status: "saved"; readonly record: CaseProofSyntheticTrialWorkspaceSavedDraft };

interface PersistenceOptions {
  readonly enabled: boolean;
  readonly storage?: Storage | null;
}

interface SaveOptions extends PersistenceOptions {
  readonly now?: () => Date;
}

interface LegacySavedDraft {
  readonly schemaVersion: 1;
  readonly packetLabel: string;
  readonly savedAt: string;
}

const syntheticTrialPackets = getSyntheticCaseProofTrialPackets();
const guidedStepCountByPacketLabel = new Map(
  syntheticTrialPackets.map((packet) => [
    packet.packetLabel,
    getSyntheticCaseProofGuidedReviewSteps(packet).length
  ])
);

export function loadSyntheticCaseProofTrialWorkspaceDraft(
  options: PersistenceOptions
): CaseProofSyntheticTrialWorkspaceDraftPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  try {
    const serialized = storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
    let discardedInvalidCurrentRecord = false;
    if (serialized) {
      const record = parseSavedDraft(serialized);
      if (record) {
        return { status: "saved", record };
      }

      storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
      discardedInvalidCurrentRecord = true;
    }

    const legacySerialized = storage.getItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY
    );
    if (!legacySerialized) {
      return { status: discardedInvalidCurrentRecord ? "invalid" : "empty" };
    }

    const legacyRecord = parseLegacySavedDraft(legacySerialized);
    if (!legacyRecord) {
      storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY);
      return { status: "invalid" };
    }

    const migratedRecord = freezeSavedDraft({
      schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
      packetLabel: legacyRecord.packetLabel,
      savedAt: legacyRecord.savedAt,
      guidedStepIndex: null
    });

    try {
      storage.setItem(
        CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
        JSON.stringify(migratedRecord)
      );
      try {
        storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY);
      } catch {
        // The v2 record is already canonical and wins on the next load.
      }
    } catch {
      // Preserve the valid v1 record and keep it usable until migration can be retried.
    }

    return { status: "saved", record: migratedRecord };
  } catch {
    return { status: "unavailable" };
  }
}

export function saveSyntheticCaseProofTrialWorkspaceDraft(
  snapshot: CaseProofSyntheticTrialWorkspaceDraftSnapshot,
  options: SaveOptions
): CaseProofSyntheticTrialWorkspaceDraftPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }
  if (!isValidSnapshot(snapshot)) {
    return { status: "invalid" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  let savedAt: string;
  try {
    savedAt = (options.now ?? (() => new Date()))().toISOString();
  } catch {
    return { status: "invalid" };
  }
  if (!isCanonicalIsoTimestamp(savedAt)) {
    return { status: "invalid" };
  }

  const record = freezeSavedDraft({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
    packetLabel: snapshot.packetLabel,
    savedAt,
    guidedStepIndex: snapshot.guidedStepIndex
  });

  try {
    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
      JSON.stringify(record)
    );
    try {
      storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY);
    } catch {
      // A valid v2 record takes precedence; a stale legacy value cannot restore progress.
    }
    return { status: "saved", record };
  } catch {
    return { status: "unavailable" };
  }
}

export function clearSyntheticCaseProofTrialWorkspaceDraft(
  options: PersistenceOptions
): CaseProofSyntheticTrialWorkspaceDraftPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  try {
    // Remove legacy first so a failed clear cannot resurrect it after deleting v2.
    storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY);
    storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
    return { status: "empty" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSavedDraft(serialized: string): CaseProofSyntheticTrialWorkspaceSavedDraft | null {
  const record = parseRecord(serialized);
  if (!record) {
    return null;
  }

  const keys = Object.keys(record).sort();
  if (keys.join("|") !== "guidedStepIndex|packetLabel|savedAt|schemaVersion") {
    return null;
  }
  if (record.schemaVersion !== CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION) {
    return null;
  }
  if (
    typeof record.packetLabel !== "string" ||
    !isValidGuidedStepIndex(record.packetLabel, record.guidedStepIndex)
  ) {
    return null;
  }
  if (typeof record.savedAt !== "string" || !isCanonicalIsoTimestamp(record.savedAt)) {
    return null;
  }

  return freezeSavedDraft({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
    packetLabel: record.packetLabel,
    savedAt: record.savedAt,
    guidedStepIndex: record.guidedStepIndex as number | null
  });
}

function parseLegacySavedDraft(serialized: string): LegacySavedDraft | null {
  const record = parseRecord(serialized);
  if (!record) {
    return null;
  }

  const keys = Object.keys(record).sort();
  if (keys.join("|") !== "packetLabel|savedAt|schemaVersion") {
    return null;
  }
  if (record.schemaVersion !== 1) {
    return null;
  }
  if (
    typeof record.packetLabel !== "string" ||
    !guidedStepCountByPacketLabel.has(record.packetLabel)
  ) {
    return null;
  }
  if (typeof record.savedAt !== "string" || !isCanonicalIsoTimestamp(record.savedAt)) {
    return null;
  }

  return Object.freeze({
    schemaVersion: 1,
    packetLabel: record.packetLabel,
    savedAt: record.savedAt
  });
}

function parseRecord(serialized: string): Record<string, unknown> | null {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }

  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isValidSnapshot(
  snapshot: CaseProofSyntheticTrialWorkspaceDraftSnapshot
): boolean {
  const keys = Object.keys(snapshot).sort();
  return (
    keys.join("|") === "guidedStepIndex|packetLabel" &&
    isValidGuidedStepIndex(snapshot.packetLabel, snapshot.guidedStepIndex)
  );
}

function isValidGuidedStepIndex(packetLabel: string, value: unknown): boolean {
  const guidedStepCount = guidedStepCountByPacketLabel.get(packetLabel);
  if (guidedStepCount === undefined) {
    return false;
  }
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      Number.isInteger(value) &&
      value >= 0 &&
      value < guidedStepCount)
  );
}

function isCanonicalIsoTimestamp(value: string): boolean {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function freezeSavedDraft(
  record: CaseProofSyntheticTrialWorkspaceSavedDraft
): CaseProofSyntheticTrialWorkspaceSavedDraft {
  return Object.freeze({ ...record });
}

function resolveStorage(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) {
    return storage;
  }
  return typeof window === "undefined" ? null : window.localStorage;
}
