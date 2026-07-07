import { Activity, ChartBar, ClipboardCheck, ClipboardList, FileText, GitMerge, LogOut, Microscope, Plus, Settings, ShieldCheck, Smartphone, Stethoscope, Upload, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import type { AppRoute } from "../routes/routes";
import type { CdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import type { CDLCaseSyncEnvelope, HealthResponse, IPhoneDashboardSnapshot } from "../types";
import { DataStatusPanel } from "./DataStatusPanel";
import { LiveRefreshStatus, type LiveRefreshState } from "./LiveRefreshStatus";

export function Shell({
  children,
  route,
  setRoute,
  onRefresh,
  canCreate,
  canImport,
  cases,
  health,
  stale,
  turnaroundSettings,
  iphoneDashboardSnapshot,
  lastRefreshedAt,
  webBuildLabel,
  refreshState,
  pollingEnabled,
  pendingUpdate,
  outboxCount = 0
}: {
  children: React.ReactNode;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  onRefresh: () => void;
  canCreate: boolean;
  canImport: boolean;
  cases: CDLCaseSyncEnvelope[];
  health: HealthResponse | null;
  stale: boolean;
  turnaroundSettings: CdlTurnaroundRuleSettings;
  iphoneDashboardSnapshot: IPhoneDashboardSnapshot | null;
  lastRefreshedAt: string | null;
  webBuildLabel: string;
  refreshState: LiveRefreshState;
  pollingEnabled: boolean;
  pendingUpdate: boolean;
  outboxCount?: number;
}) {
  const { session, logout } = useAuth();
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-block">
          <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
          <div>
            <div className="brand-title">Clinic Case Manager</div>
            <div className="brand-subtitle">CDL sync workspace</div>
          </div>
        </div>
        <nav className="nav-stack" aria-label="Primary">
          <button className={route.name === "dashboard" ? "active" : ""} onClick={() => setRoute({ name: "dashboard" })}>
            <Activity size={18} /> Dashboard
          </button>
          <button className={route.name === "cases" ? "active" : ""} onClick={() => setRoute({ name: "cases" })}>
            <ClipboardList size={18} /> CDL Cases
          </button>
          <button className={route.name === "lab" ? "active" : ""} onClick={() => setRoute({ name: "lab" })}>
            <Microscope size={18} /> In-House Lab
          </button>
          <button className={route.name === "doctors" ? "active" : ""} onClick={() => setRoute({ name: "doctors" })}>
            <Stethoscope size={18} /> Doctors
          </button>
          <button className={route.name === "executive-report" ? "active" : ""} onClick={() => setRoute({ name: "executive-report" })}>
            <ChartBar size={18} /> Executive
          </button>
          <button className={route.name === "reports" ? "active" : ""} onClick={() => setRoute({ name: "reports" })}>
            <FileText size={18} /> Reports
          </button>
          <button className={route.name === "caseproof" ? "active" : ""} onClick={() => setRoute({ name: "caseproof" })}>
            <ShieldCheck size={18} /> CaseProof
          </button>
          <button className={route.name === "sync-review" ? "active" : ""} onClick={() => setRoute({ name: "sync-review" })}>
            <GitMerge size={18} /> Sync Review
          </button>
          <button className={route.name === "device-records" ? "active" : ""} onClick={() => setRoute({ name: "device-records" })}>
            <Smartphone size={18} /> iPhone Records
          </button>
          <button className={route.name === "patients" ? "active" : ""} onClick={() => setRoute({ name: "patients" })}>
            <Users size={18} /> Patients
          </button>
          <button className={route.name === "tasks" ? "active" : ""} onClick={() => setRoute({ name: "tasks" })}>
            <ClipboardCheck size={18} /> Tasks
          </button>
          <button className={route.name === "settings" ? "active" : ""} onClick={() => setRoute({ name: "settings" })}>
            <Settings size={18} /> Settings
          </button>
          {canImport ? (
            <button className={route.name === "import" ? "active" : ""} onClick={() => setRoute({ name: "import" })}>
              <Upload size={18} /> Import Backup
            </button>
          ) : null}
        </nav>
        <DataStatusPanel
          cases={cases}
          health={health}
          stale={stale}
          lastRefreshedAt={lastRefreshedAt}
          turnaroundSettings={turnaroundSettings}
          iphoneDashboardSnapshot={iphoneDashboardSnapshot}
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
          <button title="Sign out" onClick={logout}>
            <LogOut size={18} /> Sign out
          </button>
        </div>
      </aside>
      <main className="main-surface">{children}</main>
    </div>
  );
}
