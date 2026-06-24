export type CaseProofDraftGateSnapshotTone = "neutral" | "good" | "warn" | "danger";

export interface CaseProofDraftGateSnapshotItem {
  key: string;
  area: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofDraftGateSnapshotTone;
}

export interface CaseProofDraftGateSnapshotSummary {
  label: string;
  statusLabel: string;
  detail: string;
  gated: number;
  total: number;
  tone: CaseProofDraftGateSnapshotTone;
}

const syntheticCaseProofDraftGateSnapshot: readonly CaseProofDraftGateSnapshotItem[] = Object.freeze([
  {
    key: "draft-preparation",
    area: "Draft preparation",
    statusLabel: "Gated off",
    detail: "Dashboard does not create, prepare, read, or store external-exchange drafts.",
    tone: "warn"
  },
  {
    key: "exchange-runtime-path",
    area: "Exchange runtime path",
    statusLabel: "Gated off",
    detail: "External transfer, lab exchange, status events, and lab acceptance stay unavailable.",
    tone: "warn"
  },
  {
    key: "production-boundary",
    area: "Production boundary",
    statusLabel: "Off",
    detail: "Uploads, AI calls, public links, production flags, and sensitive-data behavior stay disabled.",
    tone: "neutral"
  }
]);

function cloneItem(item: CaseProofDraftGateSnapshotItem): CaseProofDraftGateSnapshotItem {
  return {
    key: item.key,
    area: item.area,
    statusLabel: item.statusLabel,
    detail: item.detail,
    tone: item.tone
  };
}

export function getSyntheticCaseProofDraftGateSnapshot(): CaseProofDraftGateSnapshotItem[] {
  return syntheticCaseProofDraftGateSnapshot.map(cloneItem);
}

export function summarizeCaseProofDraftGateSnapshot(
  items: readonly CaseProofDraftGateSnapshotItem[]
): CaseProofDraftGateSnapshotSummary {
  const gated = items.filter((item) => item.statusLabel === "Gated off" || item.statusLabel === "Off").length;
  const total = items.length;

  return {
    label: "External-exchange drafts gated off",
    statusLabel: "No draft calls",
    detail: `${gated} safeguards visible before runtime.`,
    gated,
    total,
    tone: total > 0 && gated === total ? "good" : "warn"
  };
}
