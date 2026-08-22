import { describe, expect, it, vi } from "vitest";
import {
  caseProofBrowserDemoEnabledFromEnv,
  caseProofSyntheticDraftPersistenceEnabledFromEnv,
  caseProofSyntheticTesterHostEnabledFromEnv,
  caseProofSyntheticVisionDemoEnabledFromEnv
} from "../config";
import {
  CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY,
  CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
  CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
  clearSyntheticCaseProofTrialWorkspaceDraft,
  loadSyntheticCaseProofTrialWorkspaceDraft,
  saveSyntheticCaseProofTrialWorkspaceDraft
} from "../domain/caseProofSyntheticTrialWorkspaceDraftStore";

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

const savedAt = "2026-07-09T21:30:00.000Z";

describe("CaseProof synthetic trial workspace draft storage", () => {
  it("requires an explicit browser-demo build flag", () => {
    expect(caseProofBrowserDemoEnabledFromEnv("true")).toBe(true);
    expect(caseProofBrowserDemoEnabledFromEnv("false")).toBe(false);
    expect(caseProofBrowserDemoEnabledFromEnv(true)).toBe(false);
    expect(caseProofBrowserDemoEnabledFromEnv(undefined)).toBe(false);
  });

  it("requires an explicit synthetic-vision demo build flag", () => {
    expect(caseProofSyntheticVisionDemoEnabledFromEnv("true")).toBe(true);
    expect(caseProofSyntheticVisionDemoEnabledFromEnv("false")).toBe(false);
    expect(caseProofSyntheticVisionDemoEnabledFromEnv(true)).toBe(false);
    expect(caseProofSyntheticVisionDemoEnabledFromEnv(undefined)).toBe(false);
  });

  it("requires an explicit isolated tester-host build flag", () => {
    expect(caseProofSyntheticTesterHostEnabledFromEnv("true")).toBe(true);
    expect(caseProofSyntheticTesterHostEnabledFromEnv("false")).toBe(false);
    expect(caseProofSyntheticTesterHostEnabledFromEnv(true)).toBe(false);
    expect(caseProofSyntheticTesterHostEnabledFromEnv(undefined)).toBe(false);
  });

  it("requires an explicit development-only gate", () => {
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv("true", true)).toBe(true);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv("true", false)).toBe(false);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv("false", true)).toBe(false);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv(true, true)).toBe(false);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv(undefined, true)).toBe(false);
  });

  it("does not touch either browser key while the gate is disabled", () => {
    const storage = new MemoryStorage();
    const getItem = vi.spyOn(storage, "getItem");
    const setItem = vi.spyOn(storage, "setItem");
    const removeItem = vi.spyOn(storage, "removeItem");

    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(
      saveSyntheticCaseProofTrialWorkspaceDraft(
        { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 0 },
        { enabled: false, storage }
      )
    ).toEqual({ status: "disabled" });
    expect(clearSyntheticCaseProofTrialWorkspaceDraft({ enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it("round-trips one exact v2 synthetic pointer and freezes the loaded result", () => {
    const storage = new MemoryStorage();
    const saved = saveSyntheticCaseProofTrialWorkspaceDraft(
      { packetLabel: "SYN-TRIAL-002", guidedStepIndex: 2 },
      { enabled: true, storage, now: () => new Date(savedAt) }
    );

    expect(saved).toEqual({
      status: "saved",
      record: {
        schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
        packetLabel: "SYN-TRIAL-002",
        savedAt,
        guidedStepIndex: 2
      }
    });
    expect(saved.status === "saved" && Object.isFrozen(saved.record)).toBe(true);

    const serialized = storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
    expect(JSON.parse(serialized ?? "{}")).toEqual({
      schemaVersion: 2,
      packetLabel: "SYN-TRIAL-002",
      savedAt,
      guidedStepIndex: 2
    });
    expect(serialized).not.toMatch(
      /patient|\bphi\b|clinic|lab(?!el)|account|member|recipient|invitee|email|contact|attachment|ocr|base64|blob|url|token|secret|password|upload|download|\bsend\b|openai|production|prompt|response|answer|note|decision/i
    );

    const loaded = loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage });
    expect(loaded).toEqual(saved);
    expect(loaded.status === "saved" && Object.isFrozen(loaded.record)).toBe(true);
  });

  it("accepts not-started and final-step pointers but rejects unsafe snapshots", () => {
    const storage = new MemoryStorage();
    expect(
      saveSyntheticCaseProofTrialWorkspaceDraft(
        { packetLabel: "SYN-TRIAL-001", guidedStepIndex: null },
        { enabled: true, storage, now: () => new Date(savedAt) }
      )
    ).toMatchObject({ status: "saved", record: { guidedStepIndex: null } });
    expect(
      saveSyntheticCaseProofTrialWorkspaceDraft(
        { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 4 },
        { enabled: true, storage, now: () => new Date(savedAt) }
      )
    ).toMatchObject({ status: "saved", record: { guidedStepIndex: 4 } });

    for (const snapshot of [
      { packetLabel: "REAL-OR-UNKNOWN", guidedStepIndex: 0 },
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: -1 },
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 1.5 },
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 5 },
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: Number.NaN },
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: "1" },
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 0, note: "unexpected" }
    ]) {
      expect(
        saveSyntheticCaseProofTrialWorkspaceDraft(
          snapshot as never,
          { enabled: true, storage }
        )
      ).toEqual({ status: "invalid" });
    }
    expect(
      saveSyntheticCaseProofTrialWorkspaceDraft(
        { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 0 },
        { enabled: true, storage, now: () => new Date("invalid") }
      )
    ).toEqual({ status: "invalid" });
  });

  it("migrates a valid v1 pointer to v2 without inventing guided progress", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, packetLabel: "SYN-TRIAL-003", savedAt })
    );

    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toEqual({
      status: "saved",
      record: {
        schemaVersion: 2,
        packetLabel: "SYN-TRIAL-003",
        savedAt,
        guidedStepIndex: null
      }
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY)).toBeNull();
    expect(
      JSON.parse(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY) ?? "{}")
    ).toMatchObject({ schemaVersion: 2, packetLabel: "SYN-TRIAL-003", guidedStepIndex: null });
  });

  it("keeps a valid v1 pointer recoverable when migration cannot write v2", () => {
    const storage = new MemoryStorage();
    const legacySerialized = JSON.stringify({
      schemaVersion: 1,
      packetLabel: "SYN-TRIAL-001",
      savedAt
    });
    storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY, legacySerialized);
    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });

    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toMatchObject({
      status: "saved",
      record: { packetLabel: "SYN-TRIAL-001", guidedStepIndex: null }
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY)).toBe(
      legacySerialized
    );
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("prefers valid v2 and recovers a valid v1 after discarding invalid v2", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, packetLabel: "SYN-TRIAL-001", savedAt })
    );
    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        packetLabel: "SYN-TRIAL-002",
        savedAt,
        guidedStepIndex: 3
      })
    );
    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toMatchObject({
      status: "saved",
      record: { packetLabel: "SYN-TRIAL-002", guidedStepIndex: 3 }
    });

    storage.setItem(
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-002", savedAt, guidedStepIndex: 9 })
    );
    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toMatchObject({
      status: "saved",
      record: { packetLabel: "SYN-TRIAL-001", guidedStepIndex: null }
    });
  });

  it.each([
    "not-json",
    JSON.stringify({ schemaVersion: 3, packetLabel: "SYN-TRIAL-001", savedAt, guidedStepIndex: 0 }),
    JSON.stringify({ schemaVersion: 2, packetLabel: "UNKNOWN", savedAt, guidedStepIndex: 0 }),
    JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-001", savedAt: "yesterday", guidedStepIndex: 0 }),
    JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-001", savedAt, guidedStepIndex: -1 }),
    JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-001", savedAt, guidedStepIndex: 1.5 }),
    JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-001", savedAt, guidedStepIndex: 5 }),
    JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-001", savedAt, guidedStepIndex: "1" }),
    JSON.stringify({
      schemaVersion: 2,
      packetLabel: "SYN-TRIAL-001",
      savedAt,
      guidedStepIndex: 0,
      note: "unexpected"
    })
  ])("fails closed and removes an invalid v2 value", (serialized) => {
    const storage = new MemoryStorage();
    storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY, serialized);

    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toEqual({
      status: "invalid"
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("fails soft when storage is unavailable and clears both schema keys", () => {
    const throwingStorage = new MemoryStorage();
    vi.spyOn(throwingStorage, "getItem").mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(
      loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage: throwingStorage })
    ).toEqual({ status: "unavailable" });

    const storage = new MemoryStorage();
    storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY, "legacy");
    saveSyntheticCaseProofTrialWorkspaceDraft(
      { packetLabel: "SYN-TRIAL-003", guidedStepIndex: 1 },
      { enabled: true, storage }
    );
    storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY, "legacy");
    expect(clearSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toEqual({
      status: "empty"
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY)).toBeNull();
    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage: null })).toEqual({
      status: "unavailable"
    });
  });

  it("reports unavailable without deleting v2 when legacy cleanup is blocked", () => {
    const storage = new MemoryStorage();
    saveSyntheticCaseProofTrialWorkspaceDraft(
      { packetLabel: "SYN-TRIAL-001", guidedStepIndex: 2 },
      { enabled: true, storage, now: () => new Date(savedAt) }
    );
    storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY, "legacy");
    vi.spyOn(storage, "removeItem").mockImplementation((key) => {
      if (key === CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_LEGACY_STORAGE_KEY) {
        throw new Error("blocked");
      }
    });

    expect(clearSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toEqual({
      status: "unavailable"
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).not.toBeNull();
  });
});
