import { describe, expect, it, vi } from "vitest";
import { caseProofSyntheticDraftPersistenceEnabledFromEnv } from "../config";
import {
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

describe("CaseProof synthetic trial workspace draft storage", () => {
  it("requires an explicit development-only gate", () => {
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv("true", true)).toBe(true);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv("true", false)).toBe(false);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv("false", true)).toBe(false);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv(true, true)).toBe(false);
    expect(caseProofSyntheticDraftPersistenceEnabledFromEnv(undefined, true)).toBe(false);
  });

  it("does not touch browser storage while the gate is disabled", () => {
    const storage = new MemoryStorage();
    const getItem = vi.spyOn(storage, "getItem");
    const setItem = vi.spyOn(storage, "setItem");
    const removeItem = vi.spyOn(storage, "removeItem");

    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(
      saveSyntheticCaseProofTrialWorkspaceDraft("SYN-TRIAL-001", { enabled: false, storage })
    ).toEqual({ status: "disabled" });
    expect(clearSyntheticCaseProofTrialWorkspaceDraft({ enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it("round-trips one versioned fixed-preset record and freezes the loaded result", () => {
    const storage = new MemoryStorage();
    const savedAt = new Date("2026-07-09T21:30:00.000Z");
    const saved = saveSyntheticCaseProofTrialWorkspaceDraft("SYN-TRIAL-002", {
      enabled: true,
      storage,
      now: () => savedAt
    });

    expect(saved).toEqual({
      status: "saved",
      record: {
        schemaVersion: CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_SCHEMA_VERSION,
        packetLabel: "SYN-TRIAL-002",
        savedAt: savedAt.toISOString()
      }
    });
    expect(saved.status === "saved" && Object.isFrozen(saved.record)).toBe(true);

    const serialized = storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY);
    expect(JSON.parse(serialized ?? "{}")).toEqual({
      schemaVersion: 1,
      packetLabel: "SYN-TRIAL-002",
      savedAt: savedAt.toISOString()
    });
    expect(serialized).not.toMatch(
      /patient|\bphi\b|clinic|lab(?!el)|account|member|recipient|invitee|email|contact|attachment|ocr|base64|blob|url|token|secret|password|upload|download|\bsend\b|openai|production|prompt|response/i
    );

    const loaded = loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage });
    expect(loaded).toEqual(saved);
    expect(loaded.status === "saved" && Object.isFrozen(loaded.record)).toBe(true);
  });

  it("rejects unknown presets without writing", () => {
    const storage = new MemoryStorage();
    const setItem = vi.spyOn(storage, "setItem");

    expect(
      saveSyntheticCaseProofTrialWorkspaceDraft("REAL-OR-UNKNOWN", { enabled: true, storage })
    ).toEqual({ status: "invalid" });
    expect(setItem).not.toHaveBeenCalled();
  });

  it.each([
    "not-json",
    JSON.stringify({ schemaVersion: 2, packetLabel: "SYN-TRIAL-001", savedAt: "2026-07-09T21:30:00.000Z" }),
    JSON.stringify({ schemaVersion: 1, packetLabel: "UNKNOWN", savedAt: "2026-07-09T21:30:00.000Z" }),
    JSON.stringify({ schemaVersion: 1, packetLabel: "SYN-TRIAL-001", savedAt: "yesterday" }),
    JSON.stringify({
      schemaVersion: 1,
      packetLabel: "SYN-TRIAL-001",
      savedAt: "2026-07-09T21:30:00.000Z",
      note: "unexpected"
    })
  ])("fails closed and removes an invalid saved value", (serialized) => {
    const storage = new MemoryStorage();
    storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY, serialized);

    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toEqual({
      status: "invalid"
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("fails soft when browser storage is unavailable and clears valid records explicitly", () => {
    const throwingStorage = new MemoryStorage();
    vi.spyOn(throwingStorage, "getItem").mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(
      loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage: throwingStorage })
    ).toEqual({ status: "unavailable" });

    const storage = new MemoryStorage();
    saveSyntheticCaseProofTrialWorkspaceDraft("SYN-TRIAL-003", { enabled: true, storage });
    expect(clearSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage })).toEqual({
      status: "empty"
    });
    expect(storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).toBeNull();
    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage: null })).toEqual({
      status: "unavailable"
    });
  });

  it("reports unavailable when invalid data or a valid record cannot be removed", () => {
    const invalidStorage = new MemoryStorage();
    invalidStorage.setItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY, "not-json");
    vi.spyOn(invalidStorage, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(loadSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage: invalidStorage })).toEqual({
      status: "unavailable"
    });

    const savedStorage = new MemoryStorage();
    saveSyntheticCaseProofTrialWorkspaceDraft("SYN-TRIAL-001", {
      enabled: true,
      storage: savedStorage
    });
    vi.spyOn(savedStorage, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(clearSyntheticCaseProofTrialWorkspaceDraft({ enabled: true, storage: savedStorage })).toEqual({
      status: "unavailable"
    });
    expect(savedStorage.getItem(CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_DRAFT_STORAGE_KEY)).not.toBeNull();
  });
});
