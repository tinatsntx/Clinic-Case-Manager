import { describe, expect, it, vi } from "vitest";
import type { CaseProofRuntimePosture } from "../types";
import {
  advanceCaseProofSyntheticTrialEvaluationRun,
  CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS,
  createCaseProofSyntheticTrialEvaluationRun
} from "../domain/caseProofSyntheticTrialEvaluationRun";
import {
  CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_MAX_AGE_MS,
  CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX,
  caseProofSyntheticTrialEvaluationRunPersistenceAllowed,
  clearCaseProofSyntheticTrialEvaluationRun,
  loadCaseProofSyntheticTrialEvaluationRun,
  saveCaseProofSyntheticTrialEvaluationRun
} from "../domain/caseProofSyntheticTrialEvaluationRunStore";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

const scope = {
  actorKey: "synthetic-evaluator",
  workspaceId: "11111111-1111-4111-8111-111111111111"
} as const;
const savedAt = "2026-07-13T15:00:00.000Z";
const now = () => new Date(savedAt);

const safeSyntheticRuntime: CaseProofRuntimePosture = {
  contractVersion: 1,
  environment: "synthetic_staging",
  dataBoundary: "synthetic_only",
  auth: { mode: "oidc", mfa: "verified" },
  gates: {
    accountsEnabled: true,
    labDirectoryEnabled: true,
    externalExchangeEnabled: false,
    syntheticTrialWorkspaceEnabled: true,
    syntheticCaseSummariesEnabled: true,
    syntheticTrialReviewProgressEnabled: true,
    syntheticTrialMissingInformationResolutionEnabled: true,
    syntheticTrialProductionHoldChoiceEnabled: false,
    syntheticTrialHandoffRehearsalEnabled: true,
    packetReadinessEnabled: false,
    productionEnabled: false
  },
  actions: {
    workspaceResetAvailable: true,
    sendingAvailable: false,
    uploadsAvailable: false,
    aiAvailable: false
  }
};

describe("CaseProof synthetic trial evaluation run storage", () => {
  it("allows the explicit local gate or verified synthetic runtime and rejects closed production", () => {
    expect(caseProofSyntheticTrialEvaluationRunPersistenceAllowed(true, undefined)).toBe(false);
    expect(caseProofSyntheticTrialEvaluationRunPersistenceAllowed(true, null)).toBe(false);
    expect(caseProofSyntheticTrialEvaluationRunPersistenceAllowed(false, safeSyntheticRuntime)).toBe(true);
    expect(
      caseProofSyntheticTrialEvaluationRunPersistenceAllowed(false, {
        ...safeSyntheticRuntime,
        environment: "local_development",
        dataBoundary: "local_configuration"
      })
    ).toBe(false);
    expect(
      caseProofSyntheticTrialEvaluationRunPersistenceAllowed(true, {
        ...safeSyntheticRuntime,
        environment: "local_development",
        dataBoundary: "local_configuration"
      })
    ).toBe(true);
    expect(
      caseProofSyntheticTrialEvaluationRunPersistenceAllowed(true, {
        ...safeSyntheticRuntime,
        environment: "production_closed",
        dataBoundary: "production_closed"
      })
    ).toBe(false);
    expect(
      caseProofSyntheticTrialEvaluationRunPersistenceAllowed(false, {
        ...safeSyntheticRuntime,
        gates: { ...safeSyntheticRuntime.gates, externalExchangeEnabled: true }
      })
    ).toBe(false);
  });

  it("round-trips one strict actor and workspace scoped checkpoint", () => {
    const storage = new MemoryStorage();
    let state = createCaseProofSyntheticTrialEvaluationRun(scope);
    if (!state) throw new Error("Expected a valid synthetic evaluation run.");
    state = advanceCaseProofSyntheticTrialEvaluationRun(state, scope, "readiness_questions");
    if (!state) throw new Error("Expected the second synthetic evaluation step.");

    const saved = saveCaseProofSyntheticTrialEvaluationRun(state, scope, {
      enabled: true,
      storage,
      now
    });
    expect(saved).toEqual({ status: "saved", savedAt, state });
    expect(saved.status === "saved" && Object.isFrozen(saved.state)).toBe(true);
    expect(saved.status === "saved" && Object.isFrozen(saved.state.scope)).toBe(true);

    const storageKey = storage.key(0);
    expect(storageKey).toContain(CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STORAGE_KEY_PREFIX);
    const serialized = storage.getItem(storageKey ?? "");
    expect(JSON.parse(serialized ?? "{}")).toEqual({
      schemaVersion: 1,
      savedAt,
      scope,
      status: "in_progress",
      activeStepId: "trial_evaluation"
    });
    expect(serialized).not.toMatch(
      /patient|clinic|recipient|invitee|email|contact|attachment|ocr|base64|blob|token|secret|password|upload|download|\bsend\b|openai|prompt|response|answer|note|decision|approval/i
    );
    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage, now })).toEqual(saved);
  });

  it("keeps independent scope keys and never returns another actor or workspace checkpoint", () => {
    const storage = new MemoryStorage();
    const otherScope = { ...scope, actorKey: "synthetic-reviewer" } as const;
    const first = createCaseProofSyntheticTrialEvaluationRun(scope);
    const second = createCaseProofSyntheticTrialEvaluationRun(otherScope);
    if (!first || !second) throw new Error("Expected valid synthetic evaluation runs.");

    saveCaseProofSyntheticTrialEvaluationRun(first, scope, { enabled: true, storage, now });
    saveCaseProofSyntheticTrialEvaluationRun(second, otherScope, { enabled: true, storage, now });

    expect(storage.length).toBe(2);
    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage, now })).toMatchObject({
      status: "saved",
      state: { scope }
    });
    expect(
      loadCaseProofSyntheticTrialEvaluationRun(
        { ...scope, workspaceId: "22222222-2222-4222-8222-222222222222" },
        { enabled: true, storage, now }
      )
    ).toEqual({ status: "empty" });
  });

  it("restores completed runs and removes malformed or stale records", () => {
    const storage = new MemoryStorage();
    let state = createCaseProofSyntheticTrialEvaluationRun(scope);
    for (const step of CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_STEPS) {
      state = advanceCaseProofSyntheticTrialEvaluationRun(state, scope, step.id);
    }
    if (!state) throw new Error("Expected a completed synthetic evaluation run.");
    expect(state.status).toBe("complete");

    saveCaseProofSyntheticTrialEvaluationRun(state, scope, { enabled: true, storage, now });
    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage, now })).toMatchObject({
      status: "saved",
      state: { status: "complete", activeStepId: null }
    });

    const storageKey = storage.key(0);
    if (!storageKey) throw new Error("Expected a scoped storage key.");
    storage.setItem(
      storageKey,
      JSON.stringify({
        schemaVersion: 1,
        savedAt,
        scope,
        status: "complete",
        activeStepId: null,
        approval: true
      })
    );
    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage, now })).toEqual({
      status: "invalid"
    });
    expect(storage.getItem(storageKey)).toBeNull();

    saveCaseProofSyntheticTrialEvaluationRun(state, scope, { enabled: true, storage, now });
    const staleNow = () => new Date(Date.parse(savedAt) + CASEPROOF_SYNTHETIC_TRIAL_EVALUATION_RUN_MAX_AGE_MS + 1);
    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage, now: staleNow })).toEqual({
      status: "invalid"
    });
    expect(storage.getItem(storageKey)).toBeNull();
  });

  it("fails closed for disabled or unavailable storage and clears only the exact scope", () => {
    const storage = new MemoryStorage();
    const state = createCaseProofSyntheticTrialEvaluationRun(scope);
    if (!state) throw new Error("Expected a valid synthetic evaluation run.");
    const getItem = vi.spyOn(storage, "getItem");
    const setItem = vi.spyOn(storage, "setItem");

    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(saveCaseProofSyntheticTrialEvaluationRun(state, scope, { enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(loadCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage: null })).toEqual({
      status: "unavailable"
    });

    saveCaseProofSyntheticTrialEvaluationRun(state, scope, { enabled: true, storage, now });
    expect(clearCaseProofSyntheticTrialEvaluationRun(scope, { enabled: true, storage })).toEqual({
      status: "empty"
    });
    expect(storage.length).toBe(0);
  });
});
