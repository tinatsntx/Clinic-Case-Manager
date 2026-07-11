import { describe, expect, it } from "vitest";
import {
  CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS,
  createCaseProofSyntheticStagingRehearsal,
  isCaseProofSyntheticStagingRehearsalInScope,
  setCaseProofSyntheticStagingRehearsalCheckpointCompletion
} from "../domain/caseProofSyntheticStagingRehearsal";

const scope = {
  actorKey: "synthetic-operator",
  workspaceId: "11111111-1111-4111-8111-111111111111",
  packetId: "SYN-TRIAL-001" as const
};

describe("CaseProof synthetic staging rehearsal", () => {
  it("creates frozen session state and completes canonical checkpoints idempotently", () => {
    let state = createCaseProofSyntheticStagingRehearsal(scope);
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.scope)).toBe(true);
    expect(Object.isFrozen(state.completedCheckpointIds)).toBe(true);
    expect(state.status).toBe("in_progress");

    state = setCaseProofSyntheticStagingRehearsalCheckpointCompletion(
      state,
      CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS[0].id,
      true
    );
    const duplicate = setCaseProofSyntheticStagingRehearsalCheckpointCompletion(
      state,
      CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS[0].id,
      true
    );
    expect(duplicate.completedCheckpointIds).toEqual(state.completedCheckpointIds);
    expect(duplicate.status).toBe("in_progress");

    state = setCaseProofSyntheticStagingRehearsalCheckpointCompletion(
      state,
      CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS[0].id,
      false
    );
    expect(state.completedCheckpointIds).toEqual([]);

    for (const checkpoint of CASEPROOF_SYNTHETIC_STAGING_REHEARSAL_CHECKPOINTS) {
      state = setCaseProofSyntheticStagingRehearsalCheckpointCompletion(state, checkpoint.id, true);
    }
    expect(state.completedCheckpointIds).toHaveLength(4);
    expect(state.status).toBe("complete");
  });

  it("rejects noncanonical scope values and only matches its original scope", () => {
    expect(() =>
      createCaseProofSyntheticStagingRehearsal({ ...scope, workspaceId: "not-a-uuid" })
    ).toThrow("Invalid synthetic staging rehearsal scope");
    expect(() =>
      createCaseProofSyntheticStagingRehearsal({ ...scope, packetId: "SYN-TRIAL-999" as "SYN-TRIAL-001" })
    ).toThrow("Invalid synthetic staging rehearsal scope");

    const state = createCaseProofSyntheticStagingRehearsal(scope);
    expect(isCaseProofSyntheticStagingRehearsalInScope(state, scope)).toBe(true);
    expect(
      isCaseProofSyntheticStagingRehearsalInScope(state, {
        ...scope,
        actorKey: "synthetic-viewer"
      })
    ).toBe(false);
    expect(
      isCaseProofSyntheticStagingRehearsalInScope(state, {
        ...scope,
        workspaceId: "22222222-2222-4222-8222-222222222222"
      })
    ).toBe(false);
    expect(
      isCaseProofSyntheticStagingRehearsalInScope(state, {
        ...scope,
        packetId: "SYN-TRIAL-002"
      })
    ).toBe(false);
  });
});
