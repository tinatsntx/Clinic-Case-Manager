import type { CaseProofRuntimePosture } from "../types";
import {
  resolveCaseProofSyntheticTrialEvaluationRun,
  type CaseProofSyntheticTrialEvaluationRunScope,
  type CaseProofSyntheticTrialEvaluationRunState,
  type CaseProofSyntheticTrialEvaluationRunStepId
} from "./caseProofSyntheticTrialEvaluationRun";

export const CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX =
  "clinic-case-manager-caseproof-synthetic-trial-evaluation-run-v1";
export const CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_SCHEMA_VERSION = 1;
export const CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1_000;

interface CaseProofSyntheticTrialEvaluationRunSavedRecord {
  readonly schemaVersion: typeof CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_SCHEMA_VERSION;
  readonly savedAt: string;
  readonly scope: CaseProofSyntheticTrialEvaluationRunScope;
  readonly status: CaseProofSyntheticTrialEvaluationRunState["status"];
  readonly activeStepId: CaseProofSyntheticTrialEvaluationRunStepId | null;
}

export type CaseProofSyntheticTrialEvaluationRunPersistenceState =
  | { readonly status: "disabled" }
  | { readonly status: "empty" }
  | { readonly status: "invalid" }
  | { readonly status: "unavailable" }
  | {
      readonly status: "saved";
      readonly savedAt: string;
      readonly state: CaseProofSyntheticTrialEvaluationRunState;
    };

interface PersistenceOptions {
  readonly enabled: boolean;
  readonly storage?: Storage | null;
  readonly now?: () => Date;
}

const FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1_000;

export function caseProofSyntheticTrialEvaluationRunPersistenceAllowed(
  localDevelopmentGateEnabled: boolean,
  runtimePosture: CaseProofRuntimePosture | null | undefined
): boolean {
  if (!runtimePosture) {
    return false;
  }
  if (
    runtimePosture.environment === "production_closed" ||
    runtimePosture.dataBoundary === "production_closed"
  ) {
    return false;
  }

  const environmentAllowed =
    runtimePosture.environment === "synthetic_staging" ||
    runtimePosture.environment === "test" ||
    (runtimePosture.environment === "local_development" && localDevelopmentGateEnabled);

  return Boolean(
    environmentAllowed &&
      runtimePosture.gates.syntheticTrialWorkspaceEnabled === true &&
      runtimePosture.gates.externalExchangeEnabled === false &&
      (runtimePosture.environment !== "synthetic_staging" ||
        runtimePosture.dataBoundary === "synthetic_only")
  );
}

export function loadCaseProofSyntheticTrialEvaluationRun(
  expectedScope: CaseProofSyntheticTrialEvaluationRunScope,
  options: PersistenceOptions
): CaseProofSyntheticTrialEvaluationRunPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }

  const storageKey = storageKeyForScope(expectedScope);
  if (!storageKey) {
    return { status: "invalid" };
  }
  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  try {
    const serialized = storage.getItem(storageKey);
    if (serialized === null) {
      return { status: "empty" };
    }

    const record = parseSavedRecord(serialized, expectedScope, options.now);
    if (record) {
      return persistenceStateFromRecord(record);
    }

    storage.removeItem(storageKey);
    return { status: "invalid" };
  } catch {
    return { status: "unavailable" };
  }
}

export function saveCaseProofSyntheticTrialEvaluationRun(
  state: CaseProofSyntheticTrialEvaluationRunState,
  expectedScope: CaseProofSyntheticTrialEvaluationRunScope,
  options: PersistenceOptions
): CaseProofSyntheticTrialEvaluationRunPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }

  const resolution = resolveCaseProofSyntheticTrialEvaluationRun(state, expectedScope);
  const storageKey = storageKeyForScope(expectedScope);
  if (!resolution || !storageKey) {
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
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_SCHEMA_VERSION,
    savedAt,
    scope: expectedScope,
    status: state.status,
    activeStepId: state.activeStepId
  });

  try {
    storage.setItem(storageKey, JSON.stringify(record));
    return persistenceStateFromRecord(record);
  } catch {
    return { status: "unavailable" };
  }
}

export function clearCaseProofSyntheticTrialEvaluationRun(
  expectedScope: CaseProofSyntheticTrialEvaluationRunScope,
  options: Pick<PersistenceOptions, "enabled" | "storage">
): CaseProofSyntheticTrialEvaluationRunPersistenceState {
  if (!options.enabled) {
    return { status: "disabled" };
  }

  const storageKey = storageKeyForScope(expectedScope);
  if (!storageKey) {
    return { status: "invalid" };
  }
  const storage = resolveStorage(options.storage);
  if (!storage) {
    return { status: "unavailable" };
  }

  try {
    storage.removeItem(storageKey);
    return { status: "empty" };
  } catch {
    return { status: "unavailable" };
  }
}

function parseSavedRecord(
  serialized: string,
  expectedScope: CaseProofSyntheticTrialEvaluationRunScope,
  now: PersistenceOptions["now"]
): CaseProofSyntheticTrialEvaluationRunSavedRecord | null {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }
  if (!isRecord(value) || !hasExactKeys(value, ["schemaVersion", "savedAt", "scope", "status", "activeStepId"])) {
    return null;
  }
  if (value.schemaVersion !== CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_SCHEMA_VERSION) {
    return null;
  }
  if (!isRecord(value.scope) || !hasExactKeys(value.scope, ["actorKey", "workspaceId"])) {
    return null;
  }
  if (
    value.scope.actorKey !== expectedScope.actorKey ||
    value.scope.workspaceId !== expectedScope.workspaceId ||
    typeof value.savedAt !== "string" ||
    !isFreshCanonicalTimestamp(value.savedAt, now)
  ) {
    return null;
  }

  const state: CaseProofSyntheticTrialEvaluationRunState = {
    scope: expectedScope,
    status: value.status as CaseProofSyntheticTrialEvaluationRunState["status"],
    activeStepId: value.activeStepId as CaseProofSyntheticTrialEvaluationRunStepId | null
  };
  if (!resolveCaseProofSyntheticTrialEvaluationRun(state, expectedScope)) {
    return null;
  }

  return freezeSavedRecord({
    schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_SCHEMA_VERSION,
    savedAt: value.savedAt,
    scope: expectedScope,
    status: state.status,
    activeStepId: state.activeStepId
  });
}

function persistenceStateFromRecord(
  record: CaseProofSyntheticTrialEvaluationRunSavedRecord
): CaseProofSyntheticTrialEvaluationRunPersistenceState {
  return Object.freeze({
    status: "saved",
    savedAt: record.savedAt,
    state: Object.freeze({
      scope: Object.freeze({ ...record.scope }),
      status: record.status,
      activeStepId: record.activeStepId
    })
  });
}

function storageKeyForScope(scope: CaseProofSyntheticTrialEvaluationRunScope): string | null {
  const probe: CaseProofSyntheticTrialEvaluationRunState = {
    scope,
    status: "in_progress",
    activeStepId: "readiness_questions"
  };
  if (!resolveCaseProofSyntheticTrialEvaluationRun(probe, scope)) {
    return null;
  }

  return `${CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX}:${encodeURIComponent(
    scope.actorKey
  )}:${encodeURIComponent(scope.workspaceId)}`;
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
  return ageMs >= -FUTURE_CLOCK_SKEW_MS && ageMs <= CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_MAX_AGE_MS;
}

function isCanonicalIsoTimestamp(value: string): boolean {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function freezeSavedRecord(
  record: CaseProofSyntheticTrialEvaluationRunSavedRecord
): CaseProofSyntheticTrialEvaluationRunSavedRecord {
  return Object.freeze({
    ...record,
    scope: Object.freeze({ ...record.scope })
  });
}

function resolveStorage(storage: Storage | null | undefined): Storage | null {
  if (storage !== undefined) {
    return storage;
  }
  return typeof window === "undefined" ? null : window.localStorage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => key in value);
}
