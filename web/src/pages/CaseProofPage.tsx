import { ShieldCheck, Workflow } from "lucide-react";
import { StatusPill } from "../components/StatusPill";
import {
  getSyntheticCaseProofDemoPacketOverview,
  getSyntheticCaseProofDemoPacketReadinessRollup,
  getSyntheticCaseProofDemoPacketReleaseReadiness,
  getSyntheticCaseProofDemoWorkflowPreview,
  summarizeCaseProofDemoPacketOverview,
  summarizeCaseProofDemoPacketReadinessRollup,
  summarizeCaseProofDemoPacketReleaseReadiness,
  summarizeCaseProofDemoWorkflowPreview
} from "../domain/caseProofDemoWorkflowPreview";
import {
  getSyntheticCaseProofHumanReviewPreview,
  summarizeCaseProofHumanReviewPreview
} from "../domain/caseProofHumanReviewPreview";
import type { CaseProofAccountScope, CaseProofLabDirectoryEntry } from "../types";

type CaseProofTone = "neutral" | "good" | "warn" | "danger";

interface CaseProofSignal {
  label: string;
  status: string;
  detail: string;
  tone: CaseProofTone;
}

function countText(count: number, label: string): string {
  return `${count} ${label}${count === 1 ? "" : "s"}`;
}

function formatFreshnessDate(value: string | null): string {
  if (!value) {
    return "not captured yet";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function readinessStatus({
  backendConnected,
  accountScopes,
  labDirectoryEntries,
  labDirectoryError
}: {
  backendConnected: boolean;
  accountScopes: CaseProofAccountScope[] | null;
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  labDirectoryError: boolean;
}): CaseProofSignal {
  const hasAccounts = accountScopes !== null && accountScopes.length > 0;
  const hasLabEntries = Array.isArray(labDirectoryEntries) && labDirectoryEntries.length > 0;
  const hasSyntheticLab = Array.isArray(labDirectoryEntries) && labDirectoryEntries.some((entry) => entry.synthetic);

  if (!backendConnected) {
    return {
      label: "CaseProof readiness",
      status: "Backend offline",
      tone: "danger",
      detail: "The CaseProof module is waiting for the sync backend before checking read-only setup status."
    };
  }
  if (labDirectoryError) {
    return {
      label: "CaseProof readiness",
      status: "Needs backend check",
      tone: "danger",
      detail: "The read-only lab directory check failed; raw backend details stay hidden."
    };
  }
  if (hasAccounts && hasLabEntries && hasSyntheticLab) {
    return {
      label: "CaseProof readiness",
      status: "Local/dev visible",
      tone: "good",
      detail: "Account scope, lab directory, synthetic packet proof, and human-review status can render safely."
    };
  }
  return {
    label: "CaseProof readiness",
    status: "Setup needed",
    tone: "warn",
    detail: "One or more read-only setup inputs is not visible yet."
  };
}

function accountStatus(accountScopes: CaseProofAccountScope[] | null): CaseProofSignal {
  if (accountScopes === null) {
    return {
      label: "Account scope",
      status: "Unavailable",
      tone: "neutral",
      detail: "The read-only account-scope route returned no display data."
    };
  }
  if (accountScopes.length === 0) {
    return {
      label: "Account scope",
      status: "No scopes",
      tone: "warn",
      detail: "The route responded, but no active memberships were returned."
    };
  }
  return {
    label: "Account scope",
    status: `${accountScopes.length} active`,
    tone: "good",
    detail: `${countText(accountScopes.length, "active scope")} returned from the read-only route.`
  };
}

function labDirectoryStatus({
  labDirectoryEntries,
  labDirectoryError
}: {
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  labDirectoryError: boolean;
}): CaseProofSignal {
  if (labDirectoryError) {
    return {
      label: "Lab directory",
      status: "Check failed",
      tone: "danger",
      detail: "The read-only lab directory probe failed; this module does not expose backend payloads."
    };
  }
  if (labDirectoryEntries === undefined) {
    return {
      label: "Lab directory",
      status: "Checking",
      tone: "neutral",
      detail: "Waiting for the read-only lab directory probe to finish."
    };
  }
  if (labDirectoryEntries === null) {
    return {
      label: "Lab directory",
      status: "Disabled",
      tone: "neutral",
      detail: "The lab-directory route returned no display data."
    };
  }
  if (labDirectoryEntries.length === 0) {
    return {
      label: "Lab directory",
      status: "No entries",
      tone: "warn",
      detail: "The route responded, but no lab entries are visible for this account."
    };
  }
  const syntheticCount = labDirectoryEntries.filter((entry) => entry.synthetic).length;
  return {
    label: "Lab directory",
    status: countText(labDirectoryEntries.length, "entry"),
    tone: syntheticCount > 0 ? "good" : "warn",
    detail: `${countText(syntheticCount, "synthetic entry")} available for demo-safe preview.`
  };
}

function nextSetupAction(signals: CaseProofSignal[]): string {
  if (signals.some((item) => item.status === "Backend offline")) {
    return "Start the sync backend and refresh the CaseProof module.";
  }
  if (signals.some((item) => item.label === "Account scope" && item.status === "Unavailable")) {
    return "Enable the local/dev account-scope route with synthetic memberships.";
  }
  if (signals.some((item) => item.label === "Lab directory" && item.status === "Checking")) {
    return "Wait for the lab directory check to finish.";
  }
  if (signals.some((item) => item.label === "Lab directory" && item.status === "Check failed")) {
    return "Check the read-only lab directory route and store wiring.";
  }
  if (signals.some((item) => item.label === "Lab directory" && item.status === "Disabled")) {
    return "Enable the local/dev lab-directory route with synthetic rows.";
  }
  return "Review the synthetic packet proof; exchange, sending, uploads, AI, public links, production flags, and PHI behavior remain disabled.";
}

function SignalCard({ signal }: { signal: CaseProofSignal }) {
  return (
    <article className={`metric-card metric-card--${signal.tone}`}>
      <span>{signal.label}</span>
      <strong>{signal.status}</strong>
      <small>{signal.detail}</small>
    </article>
  );
}

export function CaseProofPage({
  backendConnected,
  backendService,
  accountScopes,
  labDirectoryEntries,
  labDirectoryError,
  lastRefreshedAt,
  webBuildLabel,
  onOpenSettings
}: {
  backendConnected: boolean;
  backendService: string | null;
  accountScopes: CaseProofAccountScope[] | null;
  labDirectoryEntries: CaseProofLabDirectoryEntry[] | null | undefined;
  labDirectoryError: boolean;
  lastRefreshedAt: string | null;
  webBuildLabel: string;
  onOpenSettings: () => void;
}) {
  const workflowPreview = getSyntheticCaseProofDemoWorkflowPreview();
  const workflowSummary = summarizeCaseProofDemoWorkflowPreview(workflowPreview);
  const packetOverview = getSyntheticCaseProofDemoPacketOverview();
  const packetOverviewSummary = summarizeCaseProofDemoPacketOverview(packetOverview);
  const readinessRollupSummary = summarizeCaseProofDemoPacketReadinessRollup(
    getSyntheticCaseProofDemoPacketReadinessRollup()
  );
  const releaseReadinessSummary = summarizeCaseProofDemoPacketReleaseReadiness(
    getSyntheticCaseProofDemoPacketReleaseReadiness()
  );
  const humanReviewPreview = getSyntheticCaseProofHumanReviewPreview();
  const humanReviewSummary = summarizeCaseProofHumanReviewPreview(humanReviewPreview);
  const signals = [
    readinessStatus({ backendConnected, accountScopes, labDirectoryEntries, labDirectoryError }),
    {
      label: "Backend",
      status: backendConnected ? "Connected" : "Unavailable",
      tone: backendConnected ? "good" : "danger",
      detail: backendConnected
        ? `${backendService ?? "Sync backend"} health check has responded.`
        : "The sync backend health check has not completed successfully."
    } satisfies CaseProofSignal,
    accountStatus(accountScopes),
    labDirectoryStatus({ labDirectoryEntries, labDirectoryError }),
    {
      label: "Draft exchange",
      status: "Gated off",
      tone: "neutral",
      detail: "This module does not call draft APIs, send packets, or create exchange records."
    } satisfies CaseProofSignal,
    {
      label: "Safeguards",
      status: "Locked",
      tone: "neutral",
      detail: "Writes, uploads, AI review, public links, production flags, and PHI behavior remain off."
    } satisfies CaseProofSignal
  ];

  return (
    <div className="page-stack caseproof-module">
      <header className="page-header">
        <div>
          <h1>CaseProof</h1>
          <span className="eyebrow-label">Doctor-office module</span>
          <p>Read-only setup, readiness, and synthetic packet proof for clinic-to-lab exchange.</p>
        </div>
        <div className="status-cluster">
          <ShieldCheck size={20} />
          <StatusPill tone={signals[0].tone}>{signals[0].status}</StatusPill>
        </div>
      </header>

      <section className="content-band caseproof-summary-card" aria-label="CaseProof module summary">
        <div className="section-heading">
          <div>
            <h2>Module overview</h2>
            <span>
              First-class CaseProof workspace; Dashboard and operational reports stay focused on clinical operations.
            </span>
          </div>
          <button type="button" onClick={onOpenSettings}>
            Open setup details
          </button>
        </div>
        <div className="metric-grid">
          <article className="metric-card metric-card--good">
            <span>Visible surface</span>
            <strong>CaseProof tab</strong>
            <small>Primary navigation module, not a Dashboard tile.</small>
          </article>
          <article className="metric-card metric-card--neutral">
            <span>Freshness</span>
            <strong>{webBuildLabel}</strong>
            <small>Last web refresh {formatFreshnessDate(lastRefreshedAt)}</small>
          </article>
          <article className="metric-card metric-card--warn">
            <span>Next setup action</span>
            <strong>Read-only</strong>
            <small>{nextSetupAction(signals)}</small>
          </article>
        </div>
      </section>

      <section className="metric-grid" aria-label="CaseProof readiness status">
        {signals.map((signal) => (
          <SignalCard key={signal.label} signal={signal} />
        ))}
      </section>

      <section className="content-band" aria-label="CaseProof synthetic packet summary">
        <div className="section-heading">
          <div>
            <h2>Synthetic packet proof</h2>
            <span>Demo-safe preview only; no upload, storage, sending, AI, public link, or lab exchange action.</span>
          </div>
          <StatusPill tone="warn">Synthetic only</StatusPill>
        </div>
        <div className="caseproof-proof-grid">
          <article className="detail-field">
            <span>Workflow</span>
            <strong>
              {workflowSummary.ready} ready / {workflowSummary.attention} attention
            </strong>
          </article>
          <article className="detail-field">
            <span>Packet overview</span>
            <strong>
              {packetOverviewSummary.clear} clear / {packetOverviewSummary.review} review
            </strong>
          </article>
          <article className="detail-field">
            <span>Readiness checkpoints</span>
            <strong>
              {readinessRollupSummary.ready} ready / {readinessRollupSummary.review} review
            </strong>
          </article>
          <article className="detail-field">
            <span>Release gates</span>
            <strong>
              {releaseReadinessSummary.clear} clear / {releaseReadinessSummary.locked} locked
            </strong>
          </article>
          <article className="detail-field">
            <span>Human review</span>
            <strong>
              {humanReviewSummary.cleared} cleared / {humanReviewSummary.attention} needs review
            </strong>
          </article>
        </div>
      </section>

      <section className="content-band" aria-label="CaseProof workflow boundaries">
        <div className="section-heading">
          <div>
            <h2>Boundaries</h2>
            <span>This page is visible product progress without enabling risky behavior.</span>
          </div>
          <Workflow size={20} />
        </div>
        <div className="caseproof-boundary-list" role="list">
          {[
            "No writes or create/update/delete calls.",
            "No sending, dispatch, lab exchange, uploads, storage, or public links.",
            "No AI/model calls or diagnostic behavior.",
            "No production flag enablement, account switching, or PHI behavior."
          ].map((item) => (
            <span key={item} role="listitem">
              {item}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
