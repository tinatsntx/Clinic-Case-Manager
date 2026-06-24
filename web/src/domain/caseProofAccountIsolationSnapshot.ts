export type CaseProofAccountIsolationSnapshotTone = "neutral" | "good" | "warn" | "danger";

export interface CaseProofAccountIsolationSnapshotItem {
  key: string;
  scenario: string;
  statusLabel: string;
  detail: string;
  tone: CaseProofAccountIsolationSnapshotTone;
}

export interface CaseProofAccountIsolationSnapshotSummary {
  label: string;
  statusLabel: string;
  detail: string;
  allowed: number;
  blocked: number;
  total: number;
  tone: CaseProofAccountIsolationSnapshotTone;
}

const syntheticCaseProofAccountIsolationSnapshot: readonly CaseProofAccountIsolationSnapshotItem[] = Object.freeze([
  {
    key: "same-account-resource",
    scenario: "Same-account resource check",
    statusLabel: "Allowed",
    detail: "Synthetic doctor-office scope matches the requested resource account.",
    tone: "good"
  },
  {
    key: "cross-account-resource",
    scenario: "Cross-account resource check",
    statusLabel: "Blocked",
    detail: "Synthetic actor account does not match the requested resource account.",
    tone: "warn"
  },
  {
    key: "va-commercial-boundary",
    scenario: "VA/commercial comparison",
    statusLabel: "Blocked",
    detail: "VA clinic accounts stay distinct from commercial doctor-office accounts.",
    tone: "warn"
  },
  {
    key: "demo-production-boundary",
    scenario: "Demo/production comparison",
    statusLabel: "Blocked",
    detail: "Demo accounts stay distinguishable from production account kinds.",
    tone: "warn"
  }
]);

function cloneItem(item: CaseProofAccountIsolationSnapshotItem): CaseProofAccountIsolationSnapshotItem {
  return {
    key: item.key,
    scenario: item.scenario,
    statusLabel: item.statusLabel,
    detail: item.detail,
    tone: item.tone
  };
}

export function getSyntheticCaseProofAccountIsolationSnapshot(): CaseProofAccountIsolationSnapshotItem[] {
  return syntheticCaseProofAccountIsolationSnapshot.map(cloneItem);
}

export function summarizeCaseProofAccountIsolationSnapshot(
  items: readonly CaseProofAccountIsolationSnapshotItem[]
): CaseProofAccountIsolationSnapshotSummary {
  const allowed = items.filter((item) => item.statusLabel === "Allowed").length;
  const blocked = items.filter((item) => item.statusLabel === "Blocked").length;
  const total = items.length;

  return {
    label: "Account isolation visible",
    statusLabel: "Read-only proof",
    detail: `${allowed} allowed, ${blocked} blocked before runtime.`,
    allowed,
    blocked,
    total,
    tone: total > 0 && blocked >= 3 ? "good" : "warn"
  };
}
