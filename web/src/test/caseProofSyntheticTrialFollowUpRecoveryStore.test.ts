import { describe, expect, it, vi } from "vitest";
import {
  CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_MAX_AGE_MS,
  CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY,
  clearCaseProofSyntheticTrialFollowUpRecovery,
  loadCaseProofSyntheticTrialFollowUpRecovery,
  saveCaseProofSyntheticTrialFollowUpRecovery
} from "../domain/caseProofSyntheticTrialFollowUpRecoveryStore";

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
  actorKey: "synthetic-operator",
  workspaceId: "11111111-1111-4111-8111-111111111111"
} as const;
const savedAt = "2026-07-13T18:00:00.000Z";
const now = () => new Date(savedAt);

describe("CaseProof synthetic trial follow-up recovery storage", () => {
  it("round-trips one minimized session checkpoint for the exact actor and workspace", () => {
    const storage = new MemoryStorage();
    const checkpoint = { scope, itemKey: "routeOwnerClarity" as const };

    const saved = saveCaseProofSyntheticTrialFollowUpRecovery(checkpoint, scope, {
      enabled: true,
      storage,
      now
    });
    expect(saved).toEqual({ status: "saved", savedAt, checkpoint });
    expect(saved.status === "saved" && Object.isFrozen(saved.checkpoint)).toBe(true);
    expect(saved.status === "saved" && Object.isFrozen(saved.checkpoint.scope)).toBe(true);

    const serialized = storage.getItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY);
    expect(JSON.parse(serialized ?? "{}")).toEqual({
      schemaVersion: 1,
      savedAt,
      scope,
      itemKey: "routeOwnerClarity"
    });
    expect(serialized).not.toMatch(
      /patient|clinic|recipient|invitee|email|contact|attachment|ocr|base64|blob|token|secret|password|upload|download|\bsend\b|openai|prompt|response|answer|note|decision|approval|packetLabel|question/i
    );
    expect(loadCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: true, storage, now })).toEqual(saved);
  });

  it("removes a checkpoint when the actor or workspace does not match", () => {
    const storage = new MemoryStorage();
    saveCaseProofSyntheticTrialFollowUpRecovery(
      { scope, itemKey: "packetEvidenceClarity" },
      scope,
      { enabled: true, storage, now }
    );

    expect(
      loadCaseProofSyntheticTrialFollowUpRecovery(
        { ...scope, actorKey: "synthetic-viewer" },
        { enabled: true, storage, now }
      )
    ).toEqual({ status: "invalid" });
    expect(storage.length).toBe(0);

    saveCaseProofSyntheticTrialFollowUpRecovery(
      { scope, itemKey: "packetEvidenceClarity" },
      scope,
      { enabled: true, storage, now }
    );
    expect(
      loadCaseProofSyntheticTrialFollowUpRecovery(
        { ...scope, workspaceId: "22222222-2222-4222-8222-222222222222" },
        { enabled: true, storage, now }
      )
    ).toEqual({ status: "invalid" });
    expect(storage.length).toBe(0);
  });

  it("discards malformed, unknown-item, and stale records", () => {
    const storage = new MemoryStorage();
    for (const record of [
      "not-json",
      JSON.stringify({ schemaVersion: 1, savedAt, scope, itemKey: "clinicalDecision" }),
      JSON.stringify({ schemaVersion: 1, savedAt, scope, itemKey: "routeOwnerClarity", note: "extra" })
    ]) {
      storage.setItem(CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_STORAGE_KEY, record);
      expect(loadCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: true, storage, now })).toEqual({
        status: "invalid"
      });
      expect(storage.length).toBe(0);
    }

    saveCaseProofSyntheticTrialFollowUpRecovery(
      { scope, itemKey: "routeOwnerClarity" },
      scope,
      { enabled: true, storage, now }
    );
    const staleNow = () =>
      new Date(Date.parse(savedAt) + CASEPROOF_SYNTHETIC_TRIAL_FOLLOW_UP_RECOVERY_MAX_AGE_MS + 1);
    expect(loadCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: true, storage, now: staleNow })).toEqual({
      status: "invalid"
    });
    expect(storage.length).toBe(0);
  });

  it("fails closed when disabled, unavailable, invalid, or explicitly cleared", () => {
    const storage = new MemoryStorage();
    const getItem = vi.spyOn(storage, "getItem");
    const setItem = vi.spyOn(storage, "setItem");
    const removeItem = vi.spyOn(storage, "removeItem");
    const checkpoint = { scope, itemKey: "routeOwnerClarity" as const };

    expect(loadCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(saveCaseProofSyntheticTrialFollowUpRecovery(checkpoint, scope, { enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(clearCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: false, storage })).toEqual({
      status: "disabled"
    });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    expect(loadCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: true, storage: null })).toEqual({
      status: "unavailable"
    });
    expect(
      saveCaseProofSyntheticTrialFollowUpRecovery(
        { scope: { ...scope, actorKey: "other" }, itemKey: "routeOwnerClarity" },
        scope,
        { enabled: true, storage, now }
      )
    ).toEqual({ status: "invalid" });

    saveCaseProofSyntheticTrialFollowUpRecovery(checkpoint, scope, { enabled: true, storage, now });
    expect(clearCaseProofSyntheticTrialFollowUpRecovery(scope, { enabled: true, storage })).toEqual({
      status: "empty"
    });
    expect(storage.length).toBe(0);
  });
});
