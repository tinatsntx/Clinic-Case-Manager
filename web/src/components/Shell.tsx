import { Activity, ArchiveRestore, ChartBar, ClipboardCheck, ClipboardList, FileText, GitMerge, LogOut, Microscope, Plus, Settings, ShieldCheck, Smartphone, Stethoscope, Upload, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import type { AppRoute } from "../routes/routes";
import type { CurrentOverdueResolution } from "../domain/cdlOverdueSource";
import type { CDLCaseSyncEnvelope, HealthResponse, IPhoneDashboardSnapshot } from "../types";
import { DataStatusPanel } from "./DataStatusPanel";
import { LiveRefreshStatus, type LiveRefreshState } from "./LiveRefreshStatus";

export function Shell({
  children,
  route,
  setRoute,
  onRefresh,
  onSignOut,
  canCreate,
  canImport,
  canViewArchived = false,
  cases,
  health,
  stale,
  iphoneDashboardSnapshot,
  currentOverdue,
  lastRefreshedAt,
  webBuildLabel,
  refreshState,
  pollingEnabled,
  pendingUpdate,
  outboxCount = 0,
  caseProofEnabled,
  onOpenPrivacy,
  onOpenTerms,
  onOpenSecurity
}: {
  children: React.ReactNode;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  onRefresh: () => void;
  onSignOut: () => void;
  canCreate: boolean;
  canImport: boolean;
  canViewArchived?: boolean;
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  stale: boolean;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  currentOverdue: CurrentOverdueResolution;
  lastRefreshedAt: string | null;
  webBuildLabel: string;
  refreshState: LiveRefreshState;
  pollingEnabled: boolean;
  pendingUpdate: boolean;
  outboxCount?: number;
  caseProofEnabled: boolean;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenSecurity: () => void;
}) {
  const { session } = useAuth();
  const casesActive = route.name === "cases" || route.name === "detail" || route.name === "new" || route.name === "edit";
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">
        <div className="brand-block">
          <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
          <div>
            <div className="brand-title">Clinic Case Manager</div>
            <div className="brand-subtitle">CDL sync workspace</div>
          </div>
        </div>
        <nav className="nav-stack" aria-label="Primary">
          <div className="nav-group">
            <span className="nav-group-label">Overview</span>
            <button
              className={route.name === "dashboard" ? "active" : ""}
              aria-current={route.name === "dashboard" ? "page" : undefined}
              onClick={() => setRoute({ name: "dashboard" })}
            >
              <Activity size={18} /> Dashboard
            </button>
          </div>
          <div className="nav-group">
            <span className="nav-group-label">Clinical work</span>
            <button
              className={casesActive ? "active" : ""}
              aria-current={casesActive ? "page" : undefined}
              onClick={() => setRoute({ name: "cases" })}
            >
              <ClipboardList size={18} /> CDL Cases
            </button>
            <button
              className={route.name === "patients" ? "active" : ""}
              aria-current={route.name === "patients" ? "page" : undefined}
              onClick={() => setRoute({ name: "patients" })}
            >
              <Users size={18} /> Patients
            </button>
            <button
              className={route.name === "lab" ? "active" : ""}
              aria-current={route.name === "lab" ? "page" : undefined}
              onClick={() => setRoute({ name: "lab" })}
            >
              <Microscope size={18} /> In-House Lab
            </button>
            <button
              className={route.name === "doctors" ? "active" : ""}
              aria-current={route.name === "doctors" ? "page" : undefined}
              onClick={() => setRoute({ name: "doctors" })}
            >
              <Stethoscope size={18} /> Doctors
            </button>
            <button
              className={route.name === "tasks" ? "active" : ""}
              aria-current={route.name === "tasks" ? "page" : undefined}
              onClick={() => setRoute({ name: "tasks" })}
            >
              <ClipboardCheck size={18} /> Tasks
            </button>
          </div>
          <div className="nav-group">
            <span className="nav-group-label">Insights</span>
            <button
              className={route.name === "executive-report" ? "active" : ""}
              aria-current={route.name === "executive-report" ? "page" : undefined}
              onClick={() => setRoute({ name: "executive-report" })}
            >
              <ChartBar size={18} /> Executive
            </button>
            <button
              className={route.name === "reports" ? "active" : ""}
              aria-current={route.name === "reports" ? "page" : undefined}
              onClick={() => setRoute({ name: "reports" })}
            >
              <FileText size={18} /> Reports
            </button>
          </div>
          {caseProofEnabled ? <div className="nav-group nav-group--module">
            <span className="nav-group-label">Platform module</span>
            <button
              className={`nav-module-button${route.name === "caseproof" ? " active" : ""}`}
              aria-label="CaseProof"
              aria-current={route.name === "caseproof" ? "page" : undefined}
              onClick={() => setRoute({ name: "caseproof" })}
            >
              <ShieldCheck size={19} />
              <span className="nav-module-copy">
                <strong>CaseProof</strong>
                <small>Separate workspace</small>
              </span>
            </button>
          </div> : null}
          <div className="nav-group">
            <span className="nav-group-label">System</span>
            <button
              className={route.name === "sync-review" ? "active" : ""}
              aria-current={route.name === "sync-review" ? "page" : undefined}
              onClick={() => setRoute({ name: "sync-review" })}
            >
              <GitMerge size={18} /> Sync Review
            </button>
            <button
              className={route.name === "device-records" ? "active" : ""}
              aria-current={route.name === "device-records" ? "page" : undefined}
              onClick={() => setRoute({ name: "device-records" })}
            >
              <Smartphone size={18} /> iPhone Records
            </button>
            <button
              className={route.name === "settings" ? "active" : ""}
              aria-current={route.name === "settings" ? "page" : undefined}
              onClick={() => setRoute({ name: "settings" })}
            >
              <Settings size={18} /> Settings
            </button>
            {canImport ? (
              <button
                className={route.name === "import" ? "active" : ""}
                aria-current={route.name === "import" ? "page" : undefined}
                onClick={() => setRoute({ name: "import" })}
              >
                <Upload size={18} /> Import Backup
              </button>
            ) : null}
            {canViewArchived ? (
              <button
                className={route.name === "archived" || route.name === "archived-detail" ? "active" : ""}
                aria-current={route.name === "archived" || route.name === "archived-detail" ? "page" : undefined}
                onClick={() => setRoute({ name: "archived" })}
              >
                <ArchiveRestore size={18} /> Archived Cases
              </button>
            ) : null}
          </div>
        </nav>
        <DataStatusPanel
          cases={cases}
          health={health}
          stale={stale}
          lastRefreshedAt={lastRefreshedAt}
          iphoneDashboardSnapshot={iphoneDashboardSnapshot}
          currentOverdue={currentOverdue}
          webBuildLabel={webBuildLabel}
        />
        <div className="sidebar-footer">
          <div className="signed-in">
            <span>{session?.email ?? session?.userId}</span>
            <strong>{session?.role}</strong>
          </div>
          <LiveRefreshStatus
            lastRefreshedAt={lastRefreshedAt}
            state={refreshState}
            pollingEnabled={pollingEnabled}
            pendingUpdate={pendingUpdate}
            onRefresh={onRefresh}
          />
          {canCreate ? (
            <button className={route.name === "new" ? "active" : ""} title="Create case" onClick={() => setRoute({ name: "new" })}>
              <Plus size={18} /> New Case
            </button>
          ) : null}
          {outboxCount > 0 ? (
            <div className="offline-outbox-badge" role="status" aria-live="polite">
              {outboxCount} queued offline
            </div>
          ) : null}
          <button title="Sign out" onClick={onSignOut}>
            <LogOut size={18} /> Sign out
          </button>
          <nav className="app-legal-links" aria-label="Legal">
            <button type="button" onClick={onOpenPrivacy}>Privacy</button>
            <button type="button" onClick={onOpenTerms}>Terms</button>
            <button type="button" onClick={onOpenSecurity}>Security</button>
          </nav>
        </div>
      </aside>
      <main id="main-content" className="main-surface" tabIndex={-1}>
        {stale ? (
          <div className="stale-view-banner" role="status" aria-live="polite">
            <span>
              <strong>Showing the last loaded view</strong>
              {lastRefreshedAt ? ` as of ${formatStatusDate(lastRefreshedAt)}.` : "."}
            </span>
            <button type="button" onClick={onRefresh}>Retry</button>
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}

function formatStatusDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(value));
}
