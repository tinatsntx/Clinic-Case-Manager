import type { CaseProofSyntheticTrialInvitePreviewContract } from "../types";
import {
  getSyntheticCaseProofTrialPackets,
  type CaseProofSyntheticWorkbenchPacket
} from "./caseProofSyntheticTrialWorkbench";

export type CaseProofSyntheticTrialInvitePreviewPhase = "preview_open" | "reviewed";

export interface CaseProofSyntheticTrialInvitePreview {
  readonly phase: CaseProofSyntheticTrialInvitePreviewPhase;
  readonly workspaceId: string;
  readonly labLabel: string;
  readonly packetLabel: string;
  readonly scopeLabel: "Internal owner review";
  readonly dataLabel: "Synthetic only";
  readonly deliveryLabel: "Not sent";
  readonly recipientAccessLabel: "None";
  readonly landingLabel: "Trial Lab Start Here";
  readonly provisioningLabel: "Not provisioned";
  readonly nextAction: "Review synthetic packet" | "Continue synthetic review";
}

const workspaceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const claimCodePattern = /^CPTRIAL-[A-Z2-9]{24}$/u;

export function normalizeSyntheticCaseProofTrialClaimCode(value: string): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const compact = value.trim().toUpperCase().replace(/\s+/gu, "");
  if (!compact.startsWith("CPTRIAL")) {
    return null;
  }
  const candidate = compact.startsWith("CPTRIAL-")
    ? compact
    : `CPTRIAL-${compact.slice("CPTRIAL".length)}`;
  return claimCodePattern.test(candidate) ? candidate : null;
}

export function createSyntheticCaseProofTrialInvitePreview(
  contract: CaseProofSyntheticTrialInvitePreviewContract,
  workspaceId: string,
  packet: CaseProofSyntheticWorkbenchPacket,
  verifiedManualLabLabel?: string
): CaseProofSyntheticTrialInvitePreview {
  assertInvitePreviewContract(contract);
  if (!workspaceIdPattern.test(workspaceId)) {
    throw new Error("Invalid synthetic trial workspace id");
  }
  const canonicalPacket = getSyntheticCaseProofTrialPackets().find(
    (candidate) => candidate.packetLabel === packet.packetLabel
  );
  if (!canonicalPacket) {
    throw new Error("Invalid synthetic trial workbench packet");
  }
  if (
    verifiedManualLabLabel !== undefined &&
    verifiedManualLabLabel !== "Synthetic Review Lab"
  ) {
    throw new Error("Invalid synthetic trial manual lab label");
  }

  return freezePreview(
    workspaceId,
    canonicalPacket.packetLabel,
    verifiedManualLabLabel ?? canonicalPacket.labLabel,
    "preview_open"
  );
}

export function markSyntheticCaseProofTrialInvitePreviewReviewed(
  preview: CaseProofSyntheticTrialInvitePreview
): CaseProofSyntheticTrialInvitePreview {
  return freezePreview(preview.workspaceId, preview.packetLabel, preview.labLabel, "reviewed");
}

function assertInvitePreviewContract(contract: CaseProofSyntheticTrialInvitePreviewContract): void {
  const expected: CaseProofSyntheticTrialInvitePreviewContract = {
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
  const source = contract as unknown as Record<string, unknown>;
  const expectedKeys = Object.keys(expected);
  if (
    typeof contract !== "object" ||
    contract === null ||
    Array.isArray(contract) ||
    Object.keys(source).length !== expectedKeys.length ||
    !expectedKeys.every((key) => source[key] === expected[key as keyof typeof expected])
  ) {
    throw new Error("Invalid synthetic trial invite preview contract");
  }
}

function freezePreview(
  workspaceId: string,
  packetLabel: string,
  labLabel: string,
  phase: CaseProofSyntheticTrialInvitePreviewPhase
): CaseProofSyntheticTrialInvitePreview {
  return Object.freeze({
    phase,
    workspaceId,
    labLabel,
    packetLabel,
    scopeLabel: "Internal owner review",
    dataLabel: "Synthetic only",
    deliveryLabel: "Not sent",
    recipientAccessLabel: "None",
    landingLabel: "Trial Lab Start Here",
    provisioningLabel: "Not provisioned",
    nextAction: phase === "preview_open" ? "Review synthetic packet" : "Continue synthetic review"
  });
}
