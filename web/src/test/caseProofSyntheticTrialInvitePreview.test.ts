import { describe, expect, it } from "vitest";
import {
  createSyntheticCaseProofTrialInvitePreview,
  markSyntheticCaseProofTrialInvitePreviewReviewed,
  normalizeSyntheticCaseProofTrialClaimCode
} from "../domain/caseProofSyntheticTrialInvitePreview";
import { getSyntheticCaseProofTrialPackets } from "../domain/caseProofSyntheticTrialWorkbench";
import type { CaseProofSyntheticTrialInvitePreviewContract } from "../types";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const contract: CaseProofSyntheticTrialInvitePreviewContract = {
  contractVersion: 1,
  mode: "internal_synthetic_invite_simulation",
  scope: "current_actor_workspace",
  ownerReview: "required",
  landing: "caseproof_trial_start",
  recipientAccess: "none",
  delivery: "disabled",
  workspaceProvisioning: "not_provisioned",
  externalSharing: "disabled",
  production: "closed",
  phi: "excluded",
  uploads: "excluded",
  exchange: "excluded",
  aiRuntime: "excluded"
};

describe("CaseProof synthetic trial invite preview", () => {
  it("maps a fixed synthetic packet into the exact safe session-only preview", () => {
    const preview = createSyntheticCaseProofTrialInvitePreview(
      contract,
      workspaceId,
      getSyntheticCaseProofTrialPackets()[0]!
    );

    expect(preview).toEqual({
      phase: "preview_open",
      workspaceId,
      labLabel: "Synthetic Lab Alpha",
      packetLabel: "SYN-TRIAL-001",
      scopeLabel: "Internal owner review",
      dataLabel: "Synthetic only",
      deliveryLabel: "Not sent",
      recipientAccessLabel: "None",
      landingLabel: "Trial Lab Start Here",
      provisioningLabel: "Not provisioned",
      nextAction: "Review synthetic packet"
    });
  });

  it("returns frozen previews and transitions review state without mutating the original", () => {
    const preview = createSyntheticCaseProofTrialInvitePreview(
      contract,
      workspaceId,
      getSyntheticCaseProofTrialPackets()[0]!
    );
    const reviewed = markSyntheticCaseProofTrialInvitePreviewReviewed(preview);

    expect(Object.isFrozen(preview)).toBe(true);
    expect(Object.isFrozen(reviewed)).toBe(true);
    expect(reviewed).not.toBe(preview);
    expect(preview.phase).toBe("preview_open");
    expect(reviewed.phase).toBe("reviewed");
    expect(reviewed.nextAction).toBe("Continue synthetic review");
    expect({ ...reviewed, phase: preview.phase, nextAction: preview.nextAction }).toEqual(preview);
    expect(() => {
      (preview as { phase: string }).phase = "reviewed";
    }).toThrow();
  });

  it("uses a separately verified manual lab label without changing fixed local defaults", () => {
    const preview = createSyntheticCaseProofTrialInvitePreview(
      contract,
      workspaceId,
      getSyntheticCaseProofTrialPackets()[0]!,
      "Synthetic Review Lab"
    );

    expect(preview.labLabel).toBe("Synthetic Review Lab");
    expect(() =>
      createSyntheticCaseProofTrialInvitePreview(
        contract,
        workspaceId,
        getSyntheticCaseProofTrialPackets()[0]!,
        " Synthetic Review Lab"
      )
    ).toThrow("Invalid synthetic trial manual lab label");
    expect(() =>
      createSyntheticCaseProofTrialInvitePreview(
        contract,
        workspaceId,
        getSyntheticCaseProofTrialPackets()[0]!,
        "Synthetic Review Lab Copy"
      )
    ).toThrow("Invalid synthetic trial manual lab label");
  });

  it("rejects invalid contract, workspace, or non-fixed packet inputs", () => {
    expect(() =>
      createSyntheticCaseProofTrialInvitePreview(
        { ...contract, delivery: "enabled" } as never,
        workspaceId,
        getSyntheticCaseProofTrialPackets()[0]!
      )
    ).toThrow("Invalid synthetic trial invite preview contract");
    expect(() =>
      createSyntheticCaseProofTrialInvitePreview(contract, "not-a-workspace", getSyntheticCaseProofTrialPackets()[0]!)
    ).toThrow("Invalid synthetic trial workspace id");
    expect(() =>
      createSyntheticCaseProofTrialInvitePreview(
        contract,
        workspaceId,
        { ...getSyntheticCaseProofTrialPackets()[0]!, packetLabel: "untrusted" }
      )
    ).toThrow("Invalid synthetic trial workbench packet");
  });

  it("has only the exact deterministic fields and no email, token, URL, or send fields", () => {
    const preview = createSyntheticCaseProofTrialInvitePreview(
      contract,
      workspaceId,
      getSyntheticCaseProofTrialPackets()[0]!
    );
    const keys = Object.keys(preview).join(" ");
    const serialized = JSON.stringify(preview);

    expect(keys).not.toMatch(/email|token|url|send/i);
    expect(serialized).not.toMatch(/email|token|url/i);
    expect(Object.keys(preview)).toEqual([
      "phase",
      "workspaceId",
      "labLabel",
      "packetLabel",
      "scopeLabel",
      "dataLabel",
      "deliveryLabel",
      "recipientAccessLabel",
      "landingLabel",
      "provisioningLabel",
      "nextAction"
    ]);
  });

  it("normalizes a manually entered claim code without relaxing its fixed format", () => {
    const canonical = `CPTRIAL-${"A".repeat(24)}`;

    expect(normalizeSyntheticCaseProofTrialClaimCode(`  cptrial - ${"a ".repeat(24)} `)).toBe(canonical);
    expect(normalizeSyntheticCaseProofTrialClaimCode(`cptrial${"a".repeat(24)}`)).toBe(canonical);
  });

  it("rejects malformed manual claim codes", () => {
    for (const value of [
      "",
      `CPTRIAL-${"A".repeat(23)}`,
      `CPTRIAL-${"A".repeat(25)}`,
      `CPTRIAL-${"A".repeat(23)}1`,
      `OTHER-${"A".repeat(24)}`,
      `CPTRIAL_${"A".repeat(24)}`
    ]) {
      expect(normalizeSyntheticCaseProofTrialClaimCode(value)).toBeNull();
    }
  });
});
