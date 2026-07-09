import { getSyntheticCaseProofTrialPackets } from "./caseProofSyntheticTrialWorkbench";

export const CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY =
  "clinic-case-manager-caseproof-synthetic-trial-workspace-draft-v1";
// Increment when fixed preset identity or reconstructed draft semantics change.
export const CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION = 1;

export interface CaseProofSyntheticTrialWorkspaceSavedDraft {
  readonly schemaVersion: typeof CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION;
  readonly packetLabel: string;
  readonly savedAt: string;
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

const allowedPacketLabels = new Set(
  getSyntheticCaseProofTrialPackets().map((packet) => packet.packetLabel)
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
    if (!serialized) {
      return { status: "empty" };
    }

    const record = parseSavedDraft(serialized);
    if (record) {
      return { status: "saved", record };
    }

    try {
      storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
    } catch {
      return { status: "unavailable" };
    }
    return { status: "invalid" };
  } catch {
    return { status: "unavailable" };
  }
}

export function saveSyntheticCaseProofTrialWorkspaceDraft(
  packetLabel: string,
  options: SaveOptions
): CaseProofSyntheticTrialWorkspaceDraftPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }
  if (!allowedPacketLabels.has(packetLabel)) {
    return { status: "invalid" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  const record = freezeSavedDraft({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
    packetLabel,
    savedAt: (options.now ?? (() => new Date()))().toISOString()
  });

  try {
    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
      JSON.stringify(record)
    );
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
    storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
    return { status: "empty" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSavedDraft(serialized: string): CaseProofSyntheticTrialWorkspaceSavedDraft | null {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.join("|") !== "packetLabel|savedAt|schemaVersion") {
    return null;
  }
  if (record.schemaVersion !== CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION) {
    return null;
  }
  if (typeof record.packetLabel !== "string" || !allowedPacketLabels.has(record.packetLabel)) {
    return null;
  }
  if (typeof record.savedAt !== "string" || !isCanonicalIsoTimestamp(record.savedAt)) {
    return null;
  }

  return freezeSavedDraft({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
    packetLabel: record.packetLabel,
    savedAt: record.savedAt
  });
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
