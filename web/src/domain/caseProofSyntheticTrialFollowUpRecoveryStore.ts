import type { CaseProofSyntheticTrialFollowUpWorklistItem } from "./caseProofSyntheticTrialFollowUpWorklist";

export const CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY =
  "clinic-case-manager-caseproof-synthetic-trial-follow-up-recovery-v1";
export const CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_SCHEMA_VERSION = 1;
export const CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

export interface CaseProofSyntheticTrialFollowUpRecoveryScope {
  readonly actorKey: string;
  readonly workspaceId: string;
}

export interface CaseProofSyntheticTrialFollowUpRecoveryCheckpoint {
  readonly scope: CaseProofSyntheticTrialFollowUpRecoveryScope;
  readonly itemKey: CaseProofSyntheticTrialFollowUpWorklistItem["key"];
}

interface SavedRecord {
  readonly schemaVersion: typeof CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_SCHEMA_VERSION;
  readonly savedAt: string;
  readonly scope: CaseProofSyntheticTrialFollowUpRecoveryScope;
  readonly itemKey: CaseProofSyntheticTrialFollowUpRecoveryCheckpoint["itemKey"];
}

export type CaseProofSyntheticTrialFollowUpRecoveryPersistenceState =
  | { readonly status: "disabled" }
  | { readonly status: "empty" }
  | { readonly status: "invalid" }
  | { readonly status: "unavailable" }
  | {
      readonly status: "saved";
      readonly savedAt: string;
      readonly checkpoint: CaseProofSyntheticTrialFollowUpRecoveryCheckpoint;
    };

interface PersistenceOptions {
  readonly enabled: boolean;
  readonly storage?: Storage | null;
  readonly now?: () => Date;
}

const FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1_000;
const ITEM_KEYS = new Set<CaseProofSyntheticTrialFollowUpRecoveryCheckpoint["itemKey"]>([
  "workflowClarity",
  "packetEvidenceClarity",
  "missingInformationClarity",
  "routeOwnerClarity",
  "trialReadoutClarity"
]);

export function loadCaseProofSyntheticTrialFollowUpRecovery(
  expectedScope: CaseProofSyntheticTrialFollowUpRecoveryScope,
  options: PersistenceOptions
): CaseProofSyntheticTrialFollowUpRecoveryPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }
  if (!isValidScope(expectedScope)) {
    return { status: "invalid" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  try {
    const serialized = storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY);
    if (serialized === null) {
      return { status: "empty" };
    }

    const record = parseSavedRecord(serialized, expectedScope, options.now);
    if (record) {
      return persistenceStateFromRecord(record);
    }

    storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY);
    return { status: "invalid" };
  } catch {
    return { status: "unavailable" };
  }
}

export function saveCaseProofSyntheticTrialFollowUpRecovery(
  checkpoint: CaseProofSyntheticTrialFollowUpRecoveryCheckpoint,
  expectedScope: CaseProofSyntheticTrialFollowUpRecoveryScope,
  options: PersistenceOptions
): CaseProofSyntheticTrialFollowUpRecoveryPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }
  if (
    !isValidScope(expectedScope) ||
    !isValidScope(checkpoint.scope) ||
    checkpoint.scope.actorKey !== expectedScope.actorKey ||
    checkpoint.scope.workspaceId !== expectedScope.workspaceId ||
    !isItemKey(checkpoint.itemKey)
  ) {
    return { status: "invalid" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }
  const savedAt = resolveNow(options.now);
  if (!savedAt) {
    return { status: "invalid" };
  }

  const record = freezeSavedRecord({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_SCHEMA_VERSION,
    savedAt,
    scope: expectedScope,
    itemKey: checkpoint.itemKey
  });
  try {
    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
      JSON.stringify(record)
    );
    return persistenceStateFromRecord(record);
  } catch {
    return { status: "unavailable" };
  }
}

export function clearCaseProofSyntheticTrialFollowUpRecovery(
  expectedScope: CaseProofSyntheticTrialFollowUpRecoveryScope,
  options: Pick<PersistenceOptions, "enabled" | "storage">
): CaseProofSyntheticTrialFollowUpRecoveryPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }
  if (!isValidScope(expectedScope)) {
    return { status: "invalid" };
  }

  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }
  try {
    storage.removeItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY);
    return { status: "empty" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSavedRecord(
  serialized: string,
  expectedScope: CaseProofSyntheticTrialFollowUpRecoveryScope,
  now: PersistenceOptions["now"]
): SavedRecord | null {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }

  if (!isRecord(value) || !hasExactKeys(value, ["schemaVersion", "savedAt", "scope", "itemKey"])) {
    return null;
  }
  if (
    value.schemaVersion !== CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_SCHEMA_VERSION ||
    typeof value.savedAt !== "string" ||
    !isFreshCanonicalTimestamp(value.savedAt, now) ||
    !isRecord(value.scope) ||
    !hasExactKeys(value.scope, ["actorKey", "workspaceId"]) ||
    !isValidScope(value.scope) ||
    value.scope.actorKey !== expectedScope.actorKey ||
    value.scope.workspaceId !== expectedScope.workspaceId ||
    !isItemKey(value.itemKey)
  ) {
    return null;
  }

  return freezeSavedRecord({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_SCHEMA_VERSION,
    savedAt: value.savedAt,
    scope: expectedScope,
    itemKey: value.itemKey
  });
}

function persistenceStateFromRecord(
  record: SavedRecord
): CaseProofSyntheticTrialFollowUpRecoveryPersistenceState {
  return Object.freeze({
    status: "saved",
    savedAt: record.savedAt,
    checkpoint: Object.freeze({
      scope: Object.freeze({ ...record.scope }),
      itemKey: record.itemKey
    })
  });
}

function isValidScope(value: unknown): value is CaseProofSyntheticTrialFollowUpRecoveryScope {
  return (
    isRecord(value) &&
    isBoundedText(value.actorKey, 256) &&
    isBoundedText(value.workspaceId, 128)
  );
}

function isItemKey(value: unknown): value is CaseProofSyntheticTrialFollowUpRecoveryCheckpoint["itemKey"] {
  return typeof value === "string" && ITEM_KEYS.has(value as CaseProofSyntheticTrialFollowUpRecoveryCheckpoint["itemKey"]);
}

function resolveStorage(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) {
    return storage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function resolveNow(now: PersistenceOptions["now"]): string | null {
  try {
    const value = (now ?? (() => new Date()))().toISOString();
    return isCanonicalIsoTimestamp(value) ? value : null;
  } catch {
    return null;
  }
}

function isFreshCanonicalTimestamp(value: string, now: PersistenceOptions["now"]): boolean {
  if (!isCanonicalIsoTimestamp(value)) {
    return false;
  }
  const current = resolveNow(now);
  if (!current) {
    return false;
  }

  const ageMs = Date.parse(current) - Date.parse(value);
  return ageMs >= -FUTURE_CLOCK_SKEW_MS && ageMs <= CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_MAX_AGE_MS;
}

function isCanonicalIsoTimestamp(value: string): boolean {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function freezeSavedRecord(record: SavedRecord): SavedRecord {
  return Object.freeze({
    ...record,
    scope: Object.freeze({ ...record.scope })
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength && value.trim() === value;
}
