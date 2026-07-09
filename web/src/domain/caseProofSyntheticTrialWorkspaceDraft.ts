import type {
  CaseProofSyntheticWorkbenchPacket,
  CaseProofSyntheticWorkbenchTone
} from "./caseProofSyntheticTrialWorkbench";

export interface CaseProofSyntheticTrialWorkspaceChecklistItem {
  readonly key: string;
  readonly label: string;
  readonly statusLabel: string;
  readonly tone: CaseProofSyntheticWorkbenchTone;
}

export interface CaseProofSyntheticTrialWorkspaceDraft {
  readonly phase: "preview_ready";
  readonly workspaceLabel: string;
  readonly workspaceKindLabel: string;
  readonly clinicLabel: string;
  readonly labLabel: string;
  readonly packetLabel: string;
  readonly caseTypeLabel: string;
  readonly readinessLabel: string;
  readonly reviewerLabel: string;
  readonly dataLabel: string;
  readonly stateLabel: string;
  readonly inviteLabel: string;
  readonly provisioningLabel: string;
  readonly stagingLabel: string;
  readonly nextAction: string;
  readonly checklist: readonly CaseProofSyntheticTrialWorkspaceChecklistItem[];
}

export function createSyntheticCaseProofTrialWorkspaceDraft(
  packet: CaseProofSyntheticWorkbenchPacket
): CaseProofSyntheticTrialWorkspaceDraft {
  return freezeDraft({
    phase: "preview_ready",
    workspaceLabel: `${packet.labLabel} trial preview`,
    workspaceKindLabel: "Synthetic lab trial",
    clinicLabel: packet.clinicLabel,
    labLabel: packet.labLabel,
    packetLabel: packet.packetLabel,
    caseTypeLabel: packet.caseTypeLabel,
    readinessLabel: packet.readinessLabel,
    reviewerLabel: "Trial reviewer preview",
    dataLabel: "Synthetic only",
    stateLabel: "Read-only | Not saved",
    inviteLabel: "Not created or delivered",
    provisioningLabel: "Not provisioned",
    stagingLabel: "Blocked pending owner evidence",
    nextAction: packet.nextAction,
    checklist: [
      checklistItem("lab", "Lab preset", packet.labLabel, "good"),
      checklistItem("packet", "Demo packet", packet.packetLabel, packet.tone),
      checklistItem("data", "Data boundary", "Synthetic only", "good"),
      checklistItem("runtime", "Runtime actions", "Unavailable", "neutral")
    ]
  });
}

function checklistItem(
  key: string,
  label: string,
  statusLabel: string,
  tone: CaseProofSyntheticWorkbenchTone
): CaseProofSyntheticTrialWorkspaceChecklistItem {
  return Object.freeze({ key, label, statusLabel, tone });
}

function freezeDraft(
  draft: CaseProofSyntheticTrialWorkspaceDraft
): CaseProofSyntheticTrialWorkspaceDraft {
  return Object.freeze({
    ...draft,
    checklist: Object.freeze(draft.checklist.map((item) => Object.freeze({ ...item })))
  });
}
