import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { ApiError, SessionExpiredError, createApiClient, isStaffLinkInactive, isWritesPaused, type ApiClient } from "./api/client";
import { AUTH_RETURN_PATH_KEY, AuthProvider, roleAllows, useAuth, type SessionLockReason } from "./auth/AuthContext";
import { ClinicSessionOwnership, useMountedOwnership } from "./auth/clinicSessionOwnership";
import { confirmSignOut } from "./auth/confirmSignOut";
import { defaultOidcHandlers, type OidcHandlers, type OidcLoginResult } from "./auth/oidc";
import { watchIdleLock } from "./auth/idleLock";
import { completeReauthentication, pendingReauthentication } from "./auth/reauthentication";
import { isSessionExpired } from "./auth/sessionExpiry";
import { Shell } from "./components/Shell";
import { FailureMessage, staffFailure, supportDetailsFrom, type StaffFailure, type SupportDetails } from "./components/SupportReference";
import { CaseProofTesterShell } from "./components/CaseProofTesterShell";
import type {
  DoctorCaseTransferAssignment,
  DoctorCaseTransferResult
} from "./components/DoctorCaseTransferDialog";
import { webConfig } from "./config";
import { openLegacyOutbox, openOutbox, type QueuedCreate, type QueuedUpdate } from "./offline/caseOutbox";
import { createCaseQueueChanges } from "./offline/caseQueueChanges";
import { hasCaseQueueLock, inspectLegacyOutbox, moveLegacyCases, readCaseQueue, withCaseQueueLock } from "./offline/legacyCaseOutbox";
import { outboxScopeKey } from "./offline/outboxScope";
import { caseDraftKey, openCaseDraftStore, sweepExpiredCaseDrafts } from "./offline/caseDraftStore";
import { canReplayQueuedUpdate, OutboxReplayStorageError, replayQueued, replaySummary } from "./offline/outboxReplay";
import {
  createImprovementWorkflowRunId,
  SessionImprovementOutbox,
  type ImprovementEventDraft
} from "./improvement/sessionImprovementOutbox";
import { improvementBuildVersionFrom } from "./improvement/contracts";
import {
  defaultCdlTurnaroundRuleSettings,
  loadCdlTurnaroundRuleSettings,
  sanitizeCdlTurnaroundRuleSettings,
  saveCdlTurnaroundRuleSettings,
  type CdlTurnaroundRuleSettings
} from "./domain/cdlTurnaroundPolicy";
import { isOpenCdlCase } from "./domain/cdlCaseMetrics";
import { resolveCurrentOverdueCases } from "./domain/cdlOverdueSource";
import { doctorIdentityKey } from "./domain/doctorIdentity";
import { useAuditPaging } from "./hooks/useAuditPaging";
import { useArchivedCases } from "./hooks/useArchivedCases";
import { useClinicSettings } from "./hooks/useClinicSettings";
import { caseFormLabs, clinicTurnaroundSettings, readClinicSettingsCache } from "./domain/clinicSettings";
import { useLiveCdlRefresh } from "./hooks/useLiveCdlRefresh";
import { LoginPage } from "./pages/LoginPage";
import { CaseProofTesterLoginPage } from "./pages/CaseProofTesterLoginPage";
import type { CaseProofTrialWorkspaceAccess } from "./pages/caseproof/CaseProofTypes";
import type { CaseProofSyntheticVisionDemoClient } from "./pages/caseproof/CaseProofSyntheticVisionTypes";
import { DashboardPage } from "./pages/DashboardPage";
import { CaseListPage, type CaseOwnershipFilter } from "./pages/CaseListPage";
import { CaseDetailPage } from "./pages/CaseDetailPage";
import { QueuedCaseEditNotice } from "./components/QueuedCaseEditNotice";
import { CaseFormPage } from "./pages/CaseFormPage";
import { ArchivedCaseDetailPage, ArchivedCasesPage } from "./pages/ArchivedCasesPage";
import { DoctorsPage } from "./pages/DoctorsPage";
import { StaffLinksEditor } from "./components/StaffLinksEditor";
import { DoctorContactEditor } from "./components/DoctorContactEditor";
import { ExecutiveReportPage } from "./pages/ExecutiveReportPage";
import { ImportPage } from "./pages/ImportPage";
import { LabOperationsPage } from "./pages/LabOperationsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { PublicPolicyPage } from "./pages/PublicPolicyPage";
import { SyncReviewPage } from "./pages/SyncReviewPage";
import { DeviceRecordsPage } from "./pages/DeviceRecordsPage";
import { PatientsPage, type PatientListLoadStatus } from "./pages/PatientsPage";
import { TasksPage } from "./pages/TasksPage";
import { applyPwaUpdate } from "./pwa";
import { pathForRoute, routeFromLocation, type AppRoute, type CaseRouteFilter } from "./routes/routes";
import type {
  AuthenticatedActor,
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofPacketReadiness,
  CaseProofRuntimePosture,
  CaseProofSyntheticTrialLabRoute,
  CDLCaseRecord,
  CDLCaseSyncEnvelope,
  ConflictResponse,
  DoctorContactEnvelope,
  HealthResponse,
  IPhoneDashboardSnapshot,
  OperationalAssetEnvelope,
  PatientEnvelope,
  PendingReviewProjection,
  Session,
  TaskItemEnvelope,
  WebAuthMode
} from "./types";
import "./styles/app.css";
import "./styles/caseproof-viability.css";

const CaseProofModulePage = lazy(async () => {
  const module = await import("./pages/caseproof/CaseProofModulePage");
  return { default: module.CaseProofModulePage };
});

const CaseProofSyntheticVisionDemo = lazy(async () => {
  const module = await import("./pages/caseproof/CaseProofSyntheticVisionDemo");
  return { default: module.CaseProofSyntheticVisionDemo };
});

const SettingsPage = lazy(async () => {
  const module = await import("./pages/SettingsPage");
  return { default: module.SettingsPage };
});

const MAX_TIMEOUT_MS = 2_147_483_647;
const SESSION_VERIFICATION_RETRY_MS = 30_000;
const SESSION_VERIFICATION_TIMEOUT_MS = 15_000;
const RENEWAL_VERIFICATION_RETRY_MS = 10_000;
const LEGACY_QUEUE_UNAVAILABLE = "Cases from an earlier version could not be checked or moved in offline storage.";
const QUEUE_PERMISSION_REQUIRED = "Queued cases need someone with permission to capture cases. They can only be sent from the account that queued them.";

interface AppAuthOptions {
  authMode?: WebAuthMode;
  devAuthEnabled?: boolean;
  oidcHandlers?: OidcHandlers;
}

interface AppContentProps {
  providedApiClient?: ApiClient;
  authMode: WebAuthMode;
  devAuthEnabled: boolean;
  oidcHandlers: OidcHandlers;
  caseProofBrowserDemoEnabled: boolean;
  caseProofSyntheticVisionDemoEnabled: boolean;
  caseProofSyntheticTesterHostEnabled: boolean;
}

interface HeldCaseDraft {
  scopeKey: string;
  path: string;
  record: CDLCaseRecord;
  baseVersion: number;
  queuedRevision: string | null;
  originalRecord?: CDLCaseRecord;
  existing?: CDLCaseSyncEnvelope;
}

type RefreshOutcome = "applied" | "superseded" | "failed";

function isConflict(body: unknown): body is ConflictResponse {
  return typeof body === "object" && body !== null && (body as ConflictResponse).code === "sync_conflict";
}

function verifiedSession(session: Session, actor: AuthenticatedActor): Session {
  return {
    ...session,
    userId: actor.id,
    role: actor.role,
    email: actor.email,
    authMode: actor.authMode,
    linkedDoctor: actor.linkedDoctor,
    backendVerified: true
  };
}

async function loadOptionalSyncList<T>(request: Promise<T[] | null>): Promise<T[] | null> {
  try {
    return await request;
  } catch {
    return null;
  }
}

function sameCaseEnvelopeSnapshot(previous: CDLCaseSyncEnvelope[], next: CDLCaseSyncEnvelope[]): boolean {
  if (previous.length !== next.length) return false;
  for (let i = 0; i < previous.length; i += 1) {
    const a = previous[i];
    const b = next[i];
    if (
      a.sync.stableId !== b.sync.stableId ||
      a.sync.syncVersion !== b.sync.syncVersion ||
      a.sync.updatedAt !== b.sync.updatedAt ||
      a.sync.deletedAt !== b.sync.deletedAt ||
      a.record.status !== b.record.status ||
      a.record.needsReview !== b.record.needsReview
    ) {
      return false;
    }
  }
  return true;
}

function caseListSignature(items: CDLCaseSyncEnvelope[]): string {
  return items
    .map((item) => `${item.record.id}:${item.sync.syncVersion}:${item.sync.deletedAt ?? ""}`)
    .sort()
    .join("|");
}

function stableUuidFromText(value: string): string {
  const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  const parts = seeds.map((seed) => {
    let hash = seed;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  });
  const hex = parts.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function last4FromDisplayKey(value: string): string {
  return value.match(/(\d{4})(?!.*\d)/u)?.[1] ?? "unknown";
}

function buildLabelFromEnv(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value === "local") {
    return "local build";
  }
  return value.trim();
}

const webBuildLabel = buildLabelFromEnv(import.meta.env.VITE_BUILD_COMMIT);
// Use the event contract's own version rule, so a build label it would reject (e.g. a label
// without a digit) cannot make every optional tracking event be dropped.
const improvementBuildVersion = improvementBuildVersionFrom(import.meta.env.VITE_BUILD_COMMIT);
const IMPROVEMENT_POST_DEADLINE_MS = 3_000;

interface WebBuildMetadata {
  buildId: string;
  buildCommit?: string;
}

function buildLabelFromVersionMetadata(value: WebBuildMetadata): string {
  const commitLabel = buildLabelFromEnv(value.buildCommit);
  return commitLabel === "local build" ? `build ${value.buildId}` : commitLabel;
}

function derivePatientsFromCases(items: CDLCaseSyncEnvelope[]): PatientEnvelope[] {
  const byKey = new Map<string, PatientEnvelope>();

  for (const item of items) {
    if (item.sync.deletedAt) {
      continue;
    }
    const displayKey = item.record.patientIdentifier.trim();
    if (!displayKey) {
      continue;
    }
    const normalizedKey = displayKey.toUpperCase();
    const existing = byKey.get(normalizedKey);
    const createdAt =
      existing && existing.record.createdAt.localeCompare(item.sync.createdAt) < 0
        ? existing.record.createdAt
        : item.sync.createdAt;
    const updatedAt =
      existing && existing.record.updatedAt.localeCompare(item.sync.updatedAt) > 0
        ? existing.record.updatedAt
        : item.sync.updatedAt;
    const stableId = existing?.sync.stableId ?? stableUuidFromText(normalizedKey);

    byKey.set(normalizedKey, {
      contractVersion: 1,
      recordType: "patient",
      record: {
        id: stableId,
        displayKey: existing?.record.displayKey ?? displayKey,
        last4: existing?.record.last4 ?? last4FromDisplayKey(displayKey),
        riskLevel: existing?.record.riskLevel ?? "low",
        createdAt,
        updatedAt
      },
      sync: {
        stableId,
        syncVersion: existing?.sync.syncVersion ?? 0,
        createdAt,
        updatedAt,
        deletedAt: null,
        baseSyncVersion: null,
        updateSource: "backend-import"
      }
    });
  }

  return [...byKey.values()].sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt));
}

function AuthStatusPanel({
  subtitle,
  children,
  wide = false,
  showLogo = true
}: {
  subtitle: string;
  children: ReactNode;
  wide?: boolean;
  showLogo?: boolean;
}) {
  return (
    <main className="login-page">
      <section className={wide ? "login-panel auth-status-panel auth-status-panel-wide" : "login-panel auth-status-panel"}>
        <div className="login-heading">
          {showLogo ? <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" /> : null}
          <div>
            <h1>Clinic Case Manager</h1>
            <p>{subtitle}</p>
          </div>
        </div>
        {children}
      </section>
    </main>
  );
}

function clinicScopeKey(session: Session, authMode: WebAuthMode): string {
  return outboxScopeKey(webConfig.apiBaseUrl, session.authMode ?? authMode, session.userId);
}

function useDirtyFormReloadGuard(formDirty: boolean) {
  useEffect(() => {
    if (!formDirty) return;
    function confirmLeavingDirtyForm(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", confirmLeavingDirtyForm);
    return () => window.removeEventListener("beforeunload", confirmLeavingDirtyForm);
  }, [formDirty]);
}

const staffAccessTurnedOff = "Your access has been turned off by the clinic admin";

function StaffAccessTurnedOff({ onSignOut, signOutLabel = "Sign out", signingOut = false }: {
  onSignOut: () => void;
  signOutLabel?: string;
  signingOut?: boolean;
}) {
  return (
    <AuthStatusPanel subtitle="Clinic access" showLogo={false}>
      <p role="status">{staffAccessTurnedOff}</p>
      <button type="button" className="primary-button" onClick={onSignOut} disabled={signingOut}>{signOutLabel}</button>
    </AuthStatusPanel>
  );
}

function ClinicAppContent({
  apiClient,
  readHealth,
  writesPaused,
  session,
  scopeKey,
  caseOwnershipFilter,
  onCaseOwnershipFilterChange,
  authMode,
  outboxChanges,
  queueLockAvailable,
  onQueueLockChange,
  heldDraft,
  onParkResumedDraft,
  caseProofBrowserDemoEnabled,
  caseProofSyntheticVisionDemoEnabled
}: Pick<AppContentProps, "caseProofBrowserDemoEnabled" | "caseProofSyntheticVisionDemoEnabled"> & {
  apiClient: ApiClient;
  readHealth: (api: ApiClient) => Promise<HealthResponse>;
  writesPaused: boolean;
  session: Session;
  scopeKey: string;
  caseOwnershipFilter: CaseOwnershipFilter;
  onCaseOwnershipFilterChange: (filter: CaseOwnershipFilter) => void;
  authMode: WebAuthMode;
  outboxChanges: ReturnType<typeof createCaseQueueChanges>;
  queueLockAvailable: boolean | undefined;
  onQueueLockChange: (available: boolean) => void;
  heldDraft: { current: HeldCaseDraft | null };
  onParkResumedDraft: () => void;
}) {
  const { canEdit, canArchive, getSession, signOut } = useAuth();
  const isMounted = useMountedOwnership();
  const ownsScope = useCallback(() => isMounted() && getSession() !== null, [getSession, isMounted]);
  const canAccessArchive = useCallback(() => {
    // OIDC renewal can change roles without remounting the clinic.
    const current = getSession();
    return ownsScope() && current?.backendVerified === true && current.role === "admin" &&
      clinicScopeKey(current, authMode) === scopeKey && !isSessionExpired(current);
  }, [authMode, getSession, ownsScope, scopeKey]);
  const [route, setRouteState] = useState<AppRoute>(() =>
    routeFromLocation(window.location.pathname, window.location.search)
  );
  const routeRef = useRef(route);
  const role = session.role;
  const getAuditRole = useCallback((target: AppRoute) => {
    const current = getSession();
    if (!isMounted() || routeRef.current !== target || !current?.backendVerified ||
        isSessionExpired(current) || clinicScopeKey(current, authMode) !== scopeKey) return null;
    if (target.name === "archived-detail" && current.role !== "admin") return null;
    return current.role;
  }, [authMode, getSession, isMounted, scopeKey]);
  const { rows: auditEvents, error: auditError, loadingOlder, showOlder, load: loadAudit } =
    useAuditPaging(apiClient, route, role, getAuditRole);
  const [resumedDraft, setResumedDraft] = useState(() => {
    const draft = heldDraft.current;
    return draft?.scopeKey === scopeKey && draft.path === pathForRoute(route) ? draft : null;
  });
  const resumedDraftRef = useRef(resumedDraft);
  useLayoutEffect(() => {
    resumedDraftRef.current = resumedDraft;
  }, [resumedDraft]);

  const changeRoute = useCallback((nextRoute: AppRoute) => {
    if (pathForRoute(routeRef.current) !== pathForRoute(nextRoute)) {
      if (resumedDraftRef.current && heldDraft.current) {
        onParkResumedDraft();
      } else {
        heldDraft.current = null;
      }
      setResumedDraft(null);
    }
    routeRef.current = nextRoute;
    setRouteState(nextRoute);
  }, [heldDraft, onParkResumedDraft]);
  const setRoute = useCallback((nextRoute: AppRoute, options?: { replace?: boolean }) => {
    if (!ownsScope()) return;
    const nextPath = pathForRoute(nextRoute);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    changeRoute(nextRoute);
    if (currentPath !== nextPath) {
      if (options?.replace) {
        window.history.replaceState({}, "", nextPath);
      } else {
        window.history.pushState({}, "", nextPath);
      }
    }
  }, [changeRoute, ownsScope]);
  const [cases, setCases] = useState<CDLCaseSyncEnvelope[]>([]);
  const [iphoneDashboardSnapshot, setIphoneDashboardSnapshot] = useState<IPhoneDashboardSnapshot | null>(null);
  const [doctorContacts, setDoctorContacts] = useState<DoctorContactEnvelope[] | null>(null);
  const [pendingReviews, setPendingReviews] = useState<PendingReviewProjection[] | null>(null);
  const [syncPatients, setSyncPatients] = useState<PatientEnvelope[] | null>(null);
  const [syncPatientsDerivedFromCases, setSyncPatientsDerivedFromCases] = useState<PatientEnvelope[] | null>(null);
  const [syncPatientsLoading, setSyncPatientsLoading] = useState(false);
  const [syncPatientsLoadAttempted, setSyncPatientsLoadAttempted] = useState(false);
  const [syncPatientsLoadStatus, setSyncPatientsLoadStatus] = useState<PatientListLoadStatus>("idle");
  const [syncPatientsLoadSupport, setSyncPatientsLoadSupport] = useState<SupportDetails>();
  const patientLoadGenerationRef = useRef(0);
  const [syncTaskItems, setSyncTaskItems] = useState<TaskItemEnvelope[] | null>(null);
  const [syncOperationalAssets, setSyncOperationalAssets] = useState<OperationalAssetEnvelope[] | null>(null);
  const [caseProofAccountScopeState, setCaseProofAccountScopeState] = useState<{
    actorKey: string | null;
    scopes: CaseProofAccountScope[] | null;
    loaded: boolean;
  }>(() => ({
    actorKey: session?.userId ?? null,
    scopes: null,
    loaded: false
  }));
  const caseProofAccountScopes =
    caseProofAccountScopeState.actorKey === (session?.userId ?? null)
      ? caseProofAccountScopeState.scopes
      : null;
  const caseProofAccountScopesLoaded =
    caseProofAccountScopeState.actorKey === (session?.userId ?? null) &&
    caseProofAccountScopeState.loaded;
  const [caseProofLabDirectoryEntries, setCaseProofLabDirectoryEntries] = useState<
    CaseProofLabDirectoryEntry[] | null | undefined
  >(undefined);
  const [caseProofLabDirectoryError, setCaseProofLabDirectoryError] = useState(false);
  const [caseProofRuntimePosture, setCaseProofRuntimePosture] = useState<
    CaseProofRuntimePosture | null | undefined
  >(undefined);
  const caseProofRuntimePostureRef = useRef<CaseProofRuntimePosture | null | undefined>(undefined);
  caseProofRuntimePostureRef.current = caseProofRuntimePosture;
  const [caseProofSyntheticTrialLabRoute, setCaseProofSyntheticTrialLabRoute] = useState<{
    actorKey: string | null;
    route: CaseProofSyntheticTrialLabRoute | null | undefined;
    error: boolean;
  }>(() => ({ actorKey: session?.userId ?? null, route: undefined, error: false }));
  const [caseProofTrialWorkspaceAccess, setCaseProofTrialWorkspaceAccess] =
    useState<CaseProofTrialWorkspaceAccess>(() => ({
      actorKey: session?.userId ?? null,
      status: "loading"
    }));
  const caseProofReadinessGenerationRef = useRef(0);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  useEffect(() => {
    let checking = false;
    async function checkStatus() {
      if (checking || !ownsScope() || document.visibilityState === "hidden") return;
      checking = true;
      try {
        await readHealth(apiClient);
      } catch {
        // Keep the last known write status if the check fails.
      } finally {
        checking = false;
      }
    }
    const timer = writesPaused ? window.setInterval(() => void checkStatus(), 30_000) : undefined;
    document.addEventListener("visibilitychange", checkStatus);
    return () => {
      document.removeEventListener("visibilitychange", checkStatus);
      window.clearInterval(timer);
    };
  }, [apiClient, ownsScope, readHealth, writesPaused]);
  const [loadedCase, setSelectedCase] = useState<CDLCaseSyncEnvelope | null>(null);
  const [queuedUpdates, setQueuedUpdates] = useState<QueuedUpdate[]>([]);
  const [queueReadStatus, setQueueReadStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [editReload, setEditReload] = useState(0);
  const [rejectedCreates, setRejectedCreates] = useState<Array<QueuedCreate & { id: number }>>([]);
  const wakeCaseQueue = useRef<(immediate: boolean) => void>(() => {});
  const caseRouteId = route.name === "detail" || route.name === "edit" ? route.id : null;
  const queuedEdit = canEdit ? queuedUpdates.find((item) => item.caseId === caseRouteId) : undefined;
  const selectedCase = loadedCase?.record.id === caseRouteId ? loadedCase : null;
  // A new route, a change of queued revision, or an explicit discard requires a fresh server read.
  const queuedEditRevision = queuedEdit?.revision;
  const editLoad = useMemo(() => ({ route, queuedEditRevision, editReload, queueReadStatus }),
    [route, queuedEditRevision, editReload, queueReadStatus]);
  const [readyEdit, setReadyEdit] = useState<typeof editLoad | null>(null);
  const [caseProofPacketReadiness, setCaseProofPacketReadiness] =
    useState<CaseProofPacketReadiness | null | undefined>(undefined);
  const caseProofPacketReadinessGenerationRef = useRef(0);
  const [pendingReviewsError, setPendingReviewsError] = useState<StaffFailure | null>(null);
  const [conflict, setConflict] = useState<ConflictResponse | null>(null);
  const archive = useArchivedCases(apiClient, route, canArchive, canAccessArchive);
  const [unarchiveConflict, setUnarchiveConflict] = useState<{ caseId: string; conflict: ConflictResponse } | null>(null);
  const [unarchivingId, setUnarchivingId] = useState<string | null>(null);
  const archiveRoleOwner = useRef({});
  useLayoutEffect(() => {
    archiveRoleOwner.current = {};
    setUnarchivingId(null);
  }, [canArchive]);
  const [error, setError] = useState<StaffFailure | null>(null);
  const [stale, setStale] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [refreshState, setRefreshState] = useState<"idle" | "refreshing" | "failed">("idle");
  const [formDirty, setFormDirty] = useState(false);
  // Whether the AI extract endpoint is available — probed lazily when "new" route first opens.
  const [extractAvailable, setExtractAvailable] = useState(false);
  const extractProbeRanRef = useRef(false);
  const [pendingFormUpdate, setPendingFormUpdate] = useState(false);
  const [localTurnaroundSettings, setTurnaroundSettings] = useState<CdlTurnaroundRuleSettings>(() => loadCdlTurnaroundRuleSettings());
  const clinicSettings = useClinicSettings(apiClient, canAccessArchive, ownsScope);
  const serverTurnaround = clinicSettings.settings?.turnaround_rules.value;
  const useLocalTurnaround = clinicSettings.source === "local";
  const turnaroundSettings = useMemo<CdlTurnaroundRuleSettings>(() => {
    if (serverTurnaround) return clinicTurnaroundSettings(serverTurnaround);
    return useLocalTurnaround ? localTurnaroundSettings : defaultCdlTurnaroundRuleSettings();
  }, [localTurnaroundSettings, serverTurnaround, useLocalTurnaround]);
  const serverLabs = clinicSettings.settings?.labs.value;
  const labOptions = useMemo(() => serverLabs ? caseFormLabs(serverLabs) : useLocalTurnaround ? undefined : null,
    [serverLabs, useLocalTurnaround]);
  const [outboxCount, setOutboxCount] = useState(0);
  const replayAvailable = queueLockAvailable !== false;
  const [legacyReviewCount, setLegacyReviewCount] = useState<number | null>(0);
  const [legacyDrainFailed, setLegacyDrainFailed] = useState(false);
  const [outboxMessage, setOutboxMessage] = useState<string | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<WebBuildMetadata | null>(null);
  const currentOverdue = useMemo(
    () => resolveCurrentOverdueCases(
      cases, iphoneDashboardSnapshot, turnaroundSettings, lastRefreshedAt ? new Date(lastRefreshedAt) : new Date()
    ),
    [cases, iphoneDashboardSnapshot, turnaroundSettings, lastRefreshedAt]
  );

  // Long-lived tabs and installed PWAs keep running stale bundles forever.
  // Poll the build stamp the static host serves and offer a one-tap reload
  // when a newer build is live.
  useEffect(() => {
    const currentBuildId = import.meta.env.VITE_BUILD_ID as string | undefined;
    if (!currentBuildId) return;
    let cancelled = false;
    async function checkVersion() {
      const current = getSession();
      if (cancelled || !ownsScope() || !current || isSessionExpired(current)) return;
      try {
        const response = await fetch("/version.json", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as Partial<WebBuildMetadata>;
        if (!cancelled && ownsScope() && data.buildId && data.buildId !== currentBuildId) {
          setAvailableUpdate({
            buildId: data.buildId,
            buildCommit: typeof data.buildCommit === "string" ? data.buildCommit : undefined
          });
        }
      } catch {
        // Offline or transient failure - try again next interval.
      }
    }
    void checkVersion();
    const interval = setInterval(() => void checkVersion(), 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [getSession, ownsScope]);

  const applyUpdate = useCallback(() => {
    void applyPwaUpdate();
  }, []);
  const casesRef = useRef(cases);
  const resumedServerDraft = resumedDraft?.queuedRevision === null ? resumedDraft : null;
  const editBaseline = readyEdit === editLoad && !queuedEdit && queueReadStatus === "ready" ?
    selectedCase ?? (editReload === 0 ? resumedServerDraft?.existing : undefined) : null;
  const draftStore = useMemo(() => openCaseDraftStore(scopeKey), [scopeKey]);
  const canFlushDraft = useCallback((record: CDLCaseRecord) => heldDraft.current?.record === record, [heldDraft]);
  const trackDraft = useCallback((
    record: CDLCaseRecord | null, baseVersion: number, queuedRevision: string | null = null,
    existing?: CDLCaseSyncEnvelope, originalRecord?: CDLCaseRecord
  ) => {
    heldDraft.current = record ? {
      scopeKey,
      path: pathForRoute(routeRef.current),
      record,
      baseVersion,
      queuedRevision,
      originalRecord,
      existing
    } : null;
    if (!record) setResumedDraft(null);
  }, [heldDraft, scopeKey]);

  const selectedCaseRef = useRef(selectedCase);
  const formDirtyRef = useRef(formDirty);
  const refreshGenerationRef = useRef(0);

  const improvementOutbox = useMemo(
    () => new SessionImprovementOutbox(),
    [session?.userId, session?.role, session?.backendVerified]
  );
  const recordImprovement = useCallback((draft: ImprovementEventDraft) => {
    if (!ownsScope()) return;
    // Optional tracking is best-effort: it must never throw into, block, or
    // decide the workflow that records it.
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const event = improvementOutbox.enqueue(draft);
      if (!event || !session?.backendVerified || !apiClient.postImprovementEvents) return;
      const batch = improvementOutbox.batchEnvelope();
      const controller = new AbortController();
      deadline = setTimeout(() => controller.abort(), IMPROVEMENT_POST_DEADLINE_MS);
      void apiClient.postImprovementEvents(batch, { signal: controller.signal }).then((receipt) => {
        if (ownsScope() && receipt.accepted + receipt.duplicates === batch.events.length) {
          improvementOutbox.acknowledge(batch.events.map((queued) => queued.eventId));
        }
      }).catch(() => {
        // The event is intentionally retained only in this browser session for a truthful retry.
      }).finally(() => clearTimeout(deadline));
    } catch {
      clearTimeout(deadline);
      // Unacknowledged events stay in this session's bounded outbox.
    }
  }, [apiClient, improvementOutbox, ownsScope, session.backendVerified]);
  const caseProofSyntheticVisionClient = useMemo<CaseProofSyntheticVisionDemoClient | undefined>(() => {
    if (
      !apiClient.getCaseProofSyntheticVisionReadiness ||
      !apiClient.listCaseProofSyntheticVisionFixtures ||
      !apiClient.reviewCaseProofSyntheticVisionFixture ||
      !apiClient.loadCaseProofSyntheticVisionAsset
    ) {
      return undefined;
    }
    return {
      checkReadiness: () => apiClient.getCaseProofSyntheticVisionReadiness!(),
      listFixtures: () => apiClient.listCaseProofSyntheticVisionFixtures!(),
      reviewFixture: (fixtureId) => apiClient.reviewCaseProofSyntheticVisionFixture!(fixtureId),
      loadAsset: (fixtureId, assetId) => apiClient.loadCaseProofSyntheticVisionAsset!(fixtureId, assetId),
      ...(apiClient.getCaseProofSyntheticVisionAssetAcceptance &&
      apiClient.recordCaseProofSyntheticVisionAssetAcceptance
        ? {
            getAssetAcceptance: () => apiClient.getCaseProofSyntheticVisionAssetAcceptance!(),
            recordAssetAcceptance: (input) =>
              apiClient.recordCaseProofSyntheticVisionAssetAcceptance!(input)
          }
        : {}),
      ...(apiClient.getCaseProofSyntheticVisionTesterAdmissionAssetEvidence
        ? {
            getTesterAdmissionAssetEvidence: () =>
              apiClient.getCaseProofSyntheticVisionTesterAdmissionAssetEvidence!()
          }
        : {}),
      ...(apiClient.getCaseProofSyntheticVisionFacilitatedObservation &&
      apiClient.prepareCaseProofSyntheticVisionFacilitatedObservationScope &&
      apiClient.recordCaseProofSyntheticVisionFacilitatedObservation &&
      apiClient.closeCaseProofSyntheticVisionFacilitatedObservation
        ? {
            getFacilitatedObservation: () =>
              apiClient.getCaseProofSyntheticVisionFacilitatedObservation!(),
            prepareFacilitatedObservationScope: () =>
              apiClient.prepareCaseProofSyntheticVisionFacilitatedObservationScope!(),
            recordFacilitatedObservation: (input) =>
              apiClient.recordCaseProofSyntheticVisionFacilitatedObservation!(input),
            closeFacilitatedObservation: (receipt) =>
              apiClient.closeCaseProofSyntheticVisionFacilitatedObservation!(receipt)
          }
        : {})
    };
  }, [apiClient]);
  const caseProofPacketReadinessEnabled =
    caseProofRuntimePosture?.gates.packetReadinessEnabled === true;
  const loadCaseProofPacketReadiness = useCallback(async (caseId: string) => {
    if (!ownsScope()) return;
    const generation = ++caseProofPacketReadinessGenerationRef.current;
    setCaseProofPacketReadiness(undefined);
    if (!apiClient.getCaseProofPacketReadiness) {
      if (ownsScope() && caseProofPacketReadinessGenerationRef.current === generation) {
        setCaseProofPacketReadiness(null);
      }
      return;
    }
    try {
      const readiness = await apiClient.getCaseProofPacketReadiness(caseId);
      if (ownsScope() && caseProofPacketReadinessGenerationRef.current === generation) {
        setCaseProofPacketReadiness(readiness);
      }
    } catch {
      if (ownsScope() && caseProofPacketReadinessGenerationRef.current === generation) {
        setCaseProofPacketReadiness(null);
      }
    }
  }, [apiClient, ownsScope]);
  const derivedPatientsFromCases = useMemo(() => derivePatientsFromCases(cases), [cases]);
  const caseDerivedPatientRows = syncPatientsDerivedFromCases ?? derivedPatientsFromCases;
  const activeSyncPatientRows = syncPatients?.filter((item) => !item.sync.deletedAt) ?? null;
  const dashboardPatientDirectory = activeSyncPatientRows?.length
    ? { count: activeSyncPatientRows.length, source: "patient_endpoint" as const }
    : derivedPatientsFromCases.length
      ? { count: derivedPatientsFromCases.length, source: "case_derived" as const }
      : null;
  const patientEndpointHasNoActiveRows = activeSyncPatientRows === null || activeSyncPatientRows.length === 0;
  const patientEndpointPendingWithoutActiveRows = syncPatientsLoading && patientEndpointHasNoActiveRows;
  const patientEndpointLoadedWithoutActiveRows = syncPatientsLoadAttempted && patientEndpointHasNoActiveRows;
  const showingCaseDerivedPatients =
    (patientEndpointLoadedWithoutActiveRows || patientEndpointPendingWithoutActiveRows) &&
    caseDerivedPatientRows.length > 0;
  const effectiveSyncPatients =
    activeSyncPatientRows && activeSyncPatientRows.length > 0
      ? syncPatients
      : showingCaseDerivedPatients
        ? caseDerivedPatientRows
        : syncPatients;

  const outbox = useMemo(() => openOutbox(scopeKey), [scopeKey]);
  const userId = session.userId;
  const legacyOutbox = useMemo(() => openLegacyOutbox(webConfig.apiBaseUrl, userId), [userId]);
  const updateTurnaroundSettings = useCallback((nextSettings: CdlTurnaroundRuleSettings) => {
    const sanitized = sanitizeCdlTurnaroundRuleSettings(nextSettings);
    saveCdlTurnaroundRuleSettings(sanitized);
    setTurnaroundSettings(sanitized);
  }, []);
  const routeScrollKey =
    route.name === "detail" || route.name === "edit" || route.name === "archived-detail" ? `${route.name}:${route.id}` :
    route.name === "cases" ? `${route.name}:${route.filter ?? ""}` :
    route.name;

  useEffect(() => {
    casesRef.current = cases;
  }, [cases]);

  useEffect(() => {
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (!ownsScope()) return;
      const nextRoute = routeFromLocation(window.location.pathname, window.location.search);
      // A same-path popstate (a "#main-content" skip link, or Back/Forward across it) is not a
      // navigation. Keeping the route object keeps the dirty-form guard and the edit baseline.
      if (pathForRoute(nextRoute) === pathForRoute(routeRef.current)) return;
      changeRoute(nextRoute);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [changeRoute, ownsScope]);

  useLayoutEffect(() => {
    if (typeof document === "undefined") return;
    const mainSurface = document.querySelector(".main-surface");
    document.documentElement.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
    document.body.scrollTop = 0;
    document.body.scrollLeft = 0;
    if (mainSurface) {
      mainSurface.scrollTop = 0;
      mainSurface.scrollLeft = 0;
    }
  }, [routeScrollKey]);

  useEffect(() => {
    selectedCaseRef.current = selectedCase;
  }, [selectedCase]);

  useEffect(() => {
    formDirtyRef.current = formDirty;
  }, [formDirty]);

  useDirtyFormReloadGuard((formDirty || Boolean(resumedDraft)) && (route.name === "edit" || route.name === "new"));

  useEffect(() => {
    setFormDirty(false);
    setPendingFormUpdate(false);
  }, [route]);

  const loadPatientsForSyncView = useCallback(async (fallbackCases?: CDLCaseSyncEnvelope[]) => {
    if (!ownsScope()) return;
    const loadGeneration = patientLoadGenerationRef.current + 1;
    patientLoadGenerationRef.current = loadGeneration;
    const isCurrent = () => ownsScope() && patientLoadGenerationRef.current === loadGeneration;
    setSyncPatientsLoading(true);
    try {
      let patientsResult: PatientEnvelope[] | null = null;
      let loadStatus: PatientListLoadStatus = "disabled";
      let support: SupportDetails | undefined;
      try {
        patientsResult = await apiClient.listPatients();
        const hasActivePatientRows = patientsResult?.some((item) => !item.sync.deletedAt) ?? false;
        loadStatus = patientsResult === null ? "disabled" : hasActivePatientRows ? "ready" : "empty";
      } catch (error) {
        loadStatus = "error";
        support = supportDetailsFrom(error);
      }

      if (!isCurrent()) return;
      const hasActivePatientRows = patientsResult?.some((item) => !item.sync.deletedAt) ?? false;
      let derivedRows: PatientEnvelope[] | null = null;
      let latestCases: CDLCaseSyncEnvelope[] | null = null;
      if (!hasActivePatientRows) {
        if (fallbackCases) {
          derivedRows = derivePatientsFromCases(fallbackCases);
        } else if (casesRef.current.length > 0) {
          derivedRows = derivePatientsFromCases(casesRef.current);
        } else {
          try {
            latestCases = await apiClient.listCases();
            derivedRows = derivePatientsFromCases(latestCases);
          } catch {
            derivedRows = null;
            // Keep the patient endpoint result; the page will show the empty-state hint.
          }
        }
      }

      if (!isCurrent()) return;
      if (latestCases) {
        setCases(latestCases);
      }
      setSyncPatientsLoadStatus(loadStatus);
      setSyncPatientsLoadSupport(support);
      setSyncPatientsDerivedFromCases(derivedRows);
      setSyncPatients(patientsResult);
    } finally {
      if (isCurrent()) {
        setSyncPatientsLoadAttempted(true);
        setSyncPatientsLoading(false);
      }
    }
  }, [apiClient, ownsScope]);

  const refreshWithOutcome = useCallback(async (failureMessage?: () => string | undefined): Promise<RefreshOutcome> => {
    if (!ownsScope()) return "superseded";
    const refreshGeneration = refreshGenerationRef.current + 1;
    refreshGenerationRef.current = refreshGeneration;
    const superseded = () => refreshGenerationRef.current !== refreshGeneration || !ownsScope();
    setError(null);
    setRefreshState("refreshing");
    try {
      const [healthResult, caseResult, dashboardSnapshotResult, doctorContactsResult] = await Promise.all([
        readHealth(apiClient),
        apiClient.listCases(),
        apiClient.getIphoneDashboardSnapshot(),
        apiClient.listDoctorContacts()
      ]);
      if (superseded()) return "superseded";
      const currentRoute = routeRef.current;
      const currentSelectedCase = selectedCaseRef.current;
      const isFormDirty = formDirtyRef.current;
      const previousSignature = caseListSignature(casesRef.current);
      const nextSignature = caseListSignature(caseResult);
      setHealth(healthResult);
      if (!sameCaseEnvelopeSnapshot(casesRef.current, caseResult)) {
        setCases(caseResult);
      }
      setIphoneDashboardSnapshot(dashboardSnapshotResult);
      setDoctorContacts(doctorContactsResult);
      setStale(false);
      setLastRefreshedAt(new Date().toISOString());

      const stillOnRoute = () => !superseded() && routeRef.current === currentRoute;
      if (currentRoute.name === "detail" || currentRoute.name === "edit") {
        const refreshedCase = caseResult.find((item) => item.record.id === currentRoute.id);
        const selectedChanged = currentSelectedCase && refreshedCase && currentSelectedCase.sync.syncVersion !== refreshedCase.sync.syncVersion;
        if (currentRoute.name === "edit" && isFormDirty && (selectedChanged || previousSignature !== nextSignature)) {
          setPendingFormUpdate(true);
        } else if (currentRoute.name === "detail" || (!isFormDirty && refreshedCase)) {
          try {
            const item = await apiClient.getCase(currentRoute.id);
            if (stillOnRoute()) {
              if (currentRoute.name === "edit" && formDirtyRef.current) {
                if (selectedCaseRef.current?.sync.syncVersion !== item.sync.syncVersion) setPendingFormUpdate(true);
              } else {
                setSelectedCase(item);
                await loadAudit(currentRoute, { preserveOlder: true });
                if (stillOnRoute() && currentRoute.name === "edit" && !formDirtyRef.current) setPendingFormUpdate(false);
              }
            }
          } catch (err) {
            if (stillOnRoute()) {
              if (currentRoute.name === "edit") throw err;
              const queued = roleAllows(getAuditRole(currentRoute) ?? undefined, "operator") &&
                (await outbox.listUpdates()).some((item) => item.caseId === currentRoute.id);
              if (!stillOnRoute()) return "superseded";
              setSelectedCase(null);
              if (!queued) {
                setRoute({ name: "cases" });
                setError(staffFailure("That case is no longer available. Showing the refreshed case list.", err));
              }
            }
          }
          if (superseded()) return "superseded";
        }
      } else if (currentRoute.name === "new" && isFormDirty && previousSignature !== nextSignature) {
        setPendingFormUpdate(true);
      }

      if (currentRoute.name === "patients" || currentRoute.name === "tasks") {
        const [, taskItemsResult] = await Promise.all([
          loadPatientsForSyncView(caseResult),
          loadOptionalSyncList(apiClient.listTaskItems())
        ]);
        if (superseded()) return "superseded";
        setSyncTaskItems(taskItemsResult);
      } else if (currentRoute.name === "device-records") {
        const [, taskItemsResult, operationalAssetsResult] = await Promise.all([
          loadPatientsForSyncView(caseResult),
          loadOptionalSyncList(apiClient.listTaskItems()),
          loadOptionalSyncList(apiClient.listOperationalAssets())
        ]);
        if (superseded()) return "superseded";
        setSyncTaskItems(taskItemsResult);
        setSyncOperationalAssets(operationalAssetsResult);
      }
      if (superseded()) return "superseded";
      setRefreshState("idle");
      return "applied";
    } catch (err) {
      if (superseded()) return "superseded";
      setHealth(null);
      setStale(true);
      setRefreshState("failed");
      setError(staffFailure(failureMessage?.() ?? "Backend unavailable. Showing the last loaded view if one exists.", err));
      return "failed";
    }
  }, [apiClient, getAuditRole, loadAudit, loadPatientsForSyncView, outbox, ownsScope, readHealth, setRoute]);

  const refresh = useCallback(async (): Promise<void> => {
    await refreshWithOutcome();
  }, [refreshWithOutcome]);

  const liveRefresh = useLiveCdlRefresh({
    enabled: true,
    intervalMs: webConfig.cdlLiveRefreshIntervalMs,
    onRefresh: refresh
  });

  useEffect(() => {
    let current = true;
    let generation = 0;
    setOutboxMessage(null);
    setOutboxCount(0);
    const refreshCount = () => {
      if (!ownsScope()) return;
      const request = ++generation;
      const isCurrent = () => current && ownsScope() && request === generation;
      void readCaseQueue(outbox, legacyOutbox, userId).then(({ queued, needsReview }) => {
        if (!isCurrent()) return;
        setLegacyReviewCount(needsReview);
        if (queued !== null) setOutboxCount(queued);
        else setOutboxMessage((message) => message ?? "Offline saving is unavailable in this browser.");
      });
      if (canEdit) {
        void outbox.listQueued().then((items) => {
          if (!isCurrent()) return;
          setQueuedUpdates(items.filter((item): item is QueuedUpdate => item.kind === "update"));
          setQueueReadStatus("ready");
          setRejectedCreates(items.filter((item): item is QueuedCreate & { id: number } =>
            item.kind !== "update" && item.id !== undefined && item.status === "rejected"));
        }).catch(() => {
          if (isCurrent()) setQueueReadStatus("failed");
        });
      }
    };
    const unsubscribe = outboxChanges.subscribe(scopeKey, refreshCount);
    refreshCount();
    return () => {
      current = false;
      unsubscribe();
    };
  }, [canEdit, legacyOutbox, outbox, outboxChanges, ownsScope, scopeKey, userId]);

  // Older tabs can continue writing to the legacy queue during rollout.
  useEffect(() => {
    if (!canEdit) return;
    const owner = new AbortController();
    let running = false;
    let pendingOnline = false;
    let retryAttempt = 0;
    let retryTimer: number | undefined;
    let pausedRetry = false;
    const maxRetries = 5;
    const owns = () => {
      const current = getSession();
      return !owner.signal.aborted && ownsScope() && current?.backendVerified === true &&
        clinicScopeKey(current, authMode) === scopeKey &&
        roleAllows(current.role, "operator") && !isSessionExpired(current);
    };

    function scheduleRetry() {
      const ceiling = Math.min(60_000, 5_000 * 2 ** retryAttempt);
      // Spread tabs across the upper half of the retry window, even at the cap.
      const delay = Math.round(ceiling * (1 + Math.random()) / 2);
      retryAttempt += 1;
      retryTimer = window.setTimeout(() => void processQueue(), delay);
    }

    async function processQueue() {
      if (!owns() || running) return;
      window.clearTimeout(retryTimer);
      retryTimer = undefined;
      const reconnected = pendingOnline;
      pendingOnline = false;
      running = true;
      let retryableFailure = false;
      let shouldRefresh = false;
      let storageError = false;
      let processed = false;
      try {
        const locked = await withCaseQueueLock(scopeKey, async () => {
          if (!owns()) return;
          onQueueLockChange(true);
          processed = true;
          try {
            const { movable } = await inspectLegacyOutbox(legacyOutbox, userId);
            await moveLegacyCases(legacyOutbox, outbox, movable, owns);
            if (owns()) setLegacyDrainFailed(false);
          } catch {
            if (owns()) setLegacyDrainFailed(true);
          }
          if (!owns()) return;
          if (!navigator.onLine || (!reconnected && await outbox.count() === 0)) return;
          if (!owns()) return;

          const result = await replayQueued(apiClient, outbox, owns, owner.signal, webConfig.offlineCaseEdits);
          if (!owns()) return;
          retryableFailure = result.retryableFailure === true;
          pausedRetry = result.writesPaused === true;
          if (!retryableFailure) retryAttempt = 0;
          const message = replaySummary(result);
          if (message) setOutboxMessage(message);
          shouldRefresh = Boolean(result.sent || result.alreadySent || result.conflicts ||
            result.updateConflicts || result.deletedUpdates || result.rejectedUpdates);
        });
        if (!locked && owns()) onQueueLockChange(false);
      } catch (err) {
        if (!owns()) return;
        retryableFailure = true;
        if (!reconnected && !(err instanceof OutboxReplayStorageError)) {
          setOutboxMessage("Queued cases could not be checked in offline storage.");
        } else {
          storageError = true;
          if (err instanceof OutboxReplayStorageError) {
            const message = replaySummary(err.partial);
            if (message) setOutboxMessage(message);
            shouldRefresh = true;
          }
        }
      } finally {
        running = false;
        // Committed storage changes also belong to peers if this session ended mid-replay.
        if (processed) outboxChanges.publish(scopeKey);
        if (owns() && navigator.onLine) {
          if (pendingOnline && !(retryableFailure && pausedRetry)) {
            void processQueue();
          } else if (retryableFailure) {
            if (retryAttempt < maxRetries) scheduleRetry();
            else setOutboxMessage("Automatic retries stopped. Reopen the clinic desk or reconnect to retry any queued cases.");
          }
        }
      }
      if (shouldRefresh && owns()) await refresh();
      // Set after refresh so a successful list reload does not clear it.
      if (storageError && owns()) {
        setError("Queued cases could not be read or updated. Keep this page open and retry when offline storage is available.");
      }
    }

    const handleOnline = () => {
      pendingOnline = true;
      if (pausedRetry && retryTimer !== undefined) return;
      if (!running) retryAttempt = 0;
      void processQueue();
    };
    wakeCaseQueue.current = (immediate) => {
      if (!owns() || !navigator.onLine) return;
      if (immediate || running) handleOnline();
      else if (retryTimer === undefined) {
        retryAttempt = 0;
        scheduleRetry();
      }
    };
    window.addEventListener("online", handleOnline);
    void processQueue();
    return () => {
      wakeCaseQueue.current = () => {};
      owner.abort();
      window.clearTimeout(retryTimer);
      window.removeEventListener("online", handleOnline);
    };
  }, [apiClient, authMode, canEdit, getSession, legacyOutbox, onQueueLockChange, outbox, outboxChanges, ownsScope, refresh, scopeKey, userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const canChangeCaseQueue = useCallback(() => {
    const current = getSession();
    return ownsScope() && current?.backendVerified === true && clinicScopeKey(current, authMode) === scopeKey &&
      roleAllows(current.role, "operator") && !isSessionExpired(current);
  }, [authMode, getSession, ownsScope, scopeKey]);

  const checkCaseWrite = useCallback(async (id: string) => {
    if (!canChangeCaseQueue()) return false;
    const startedOnRoute = routeRef.current;
    const stillCurrent = () => canChangeCaseQueue() && routeRef.current === startedOnRoute;
    try {
      const updates = await outbox.listUpdates();
      if (!stillCurrent()) return false;
      if (!updates.some((item) => item.caseId === id)) return true;
      outboxChanges.publish(scopeKey);
      setError("A saved edit is queued for this case. Resolve it before changing the case.");
    } catch {
      if (stillCurrent()) setError("Could not check for a saved case edit. Check browser storage and try again.");
    }
    return false;
  }, [canChangeCaseQueue, outbox, outboxChanges, scopeKey]);

  useEffect(() => {
    let active = true;
    const isCurrent = () => active && getAuditRole(route) === role;
    async function loadSelected(target: Extract<AppRoute, { name: "detail" | "edit" }>) {
      const { id } = target;
      if (!isCurrent()) return;
      try {
        if (target.name === "edit" && (!canEdit || editLoad.queueReadStatus !== "ready")) return;
        const item = await apiClient.getCase(id);
        if (!isCurrent()) return;
        setSelectedCase(item);
        if (target.name === "edit" && !editLoad.queuedEditRevision && editLoad.queueReadStatus === "ready" && await checkCaseWrite(id)) {
          if (!isCurrent()) return;
          setReadyEdit(editLoad);
        }
        await loadAudit(target);
      } catch (err) {
        if (!isCurrent() || editLoad.queuedEditRevision) return;
        if (target.name === "edit" && editLoad.queueReadStatus === "ready" && editLoad.editReload === 0 && resumedServerDraft?.existing &&
            await checkCaseWrite(id) && isCurrent()) {
          setSelectedCase(resumedServerDraft.existing);
          setReadyEdit(editLoad);
          return;
        }
        if (!isCurrent()) return;
        if (selectedCaseRef.current?.record.id === id) {
          setError((current) => current ?? staffFailure("Could not refresh case details. Showing the last loaded case.", err));
        } else {
          setError(staffFailure("Unable to load that case from the backend.", err));
        }
      }
    }
    if (route.name === "detail" || route.name === "edit") {
      void loadSelected(route);
    } else {
      setSelectedCase(null);
      setConflict(null);
    }
    return () => { active = false; };
  }, [apiClient, canEdit, checkCaseWrite, editLoad, getAuditRole, loadAudit, resumedServerDraft, role, route]);

  useEffect(() => {
    setUnarchiveConflict(null);
    if (route.name === "archived-detail" && canArchive) void loadAudit(route);
  }, [canArchive, loadAudit, route]);

  useEffect(() => {
    if (
      (route.name === "detail" || route.name === "edit") &&
      caseProofPacketReadinessEnabled
    ) {
      void loadCaseProofPacketReadiness(route.id);
      return;
    }
    caseProofPacketReadinessGenerationRef.current += 1;
    setCaseProofPacketReadiness(undefined);
  }, [caseProofPacketReadinessEnabled, loadCaseProofPacketReadiness, route]);

  useEffect(() => {
    if (route.name !== "sync-review" || getAuditRole(route) !== role) return;
    let cancelled = false;
    const isCurrent = () => !cancelled && getAuditRole(route) === role;
    setPendingReviews(null);
    setPendingReviewsError(null);
    void loadAudit(route);
    (async () => {
      try {
        const pendingReviewsResult = await apiClient.listPendingReviews();
        if (isCurrent()) setPendingReviews(pendingReviewsResult);
      } catch (err) {
        if (isCurrent()) setPendingReviewsError(staffFailure("Could not load pending iPhone reviews.", err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiClient, getAuditRole, loadAudit, role, route]);

  // Lazily probe AI extract availability the first time the "new" route opens.
  // We do NOT probe on every navigation — one probe per session is enough.
  useEffect(() => {
    if (route.name !== "new") return;
    if (extractProbeRanRef.current) return;
    extractProbeRanRef.current = true;
    void apiClient.aiExtractAvailable().then(
      (available) => { if (ownsScope()) setExtractAvailable(available); },
      () => { if (ownsScope()) setExtractAvailable(false); }
    );
  }, [apiClient, ownsScope, route.name]);

  useEffect(() => {
    const syncViewRouteName = route.name;
    if (syncViewRouteName !== "device-records" && syncViewRouteName !== "patients" && syncViewRouteName !== "tasks") {
      return;
    }
    let cancelled = false;
    (async () => {
      if (syncViewRouteName === "device-records") {
        const [, taskItemsResult, operationalAssetsResult] = await Promise.all([
          loadPatientsForSyncView(),
          loadOptionalSyncList(apiClient.listTaskItems()),
          loadOptionalSyncList(apiClient.listOperationalAssets())
        ]);
        if (!cancelled && ownsScope()) {
          setSyncTaskItems(taskItemsResult);
          setSyncOperationalAssets(operationalAssetsResult);
        }
      } else if (syncViewRouteName === "patients" || syncViewRouteName === "tasks") {
        const [, taskItemsResult] = await Promise.all([
          loadPatientsForSyncView(),
          loadOptionalSyncList(apiClient.listTaskItems())
        ]);
        if (!cancelled && ownsScope()) {
          setSyncTaskItems(taskItemsResult);
        }
      }
    })();
    return () => {
      cancelled = true;
      patientLoadGenerationRef.current += 1;
    };
  }, [apiClient, loadPatientsForSyncView, ownsScope, route.name]);

  const refreshCaseProofReadiness = useCallback(async (
    options?: { preserveAuthorization?: boolean }
  ) => {
    if (!ownsScope()) return;
    const generation = caseProofReadinessGenerationRef.current + 1;
    caseProofReadinessGenerationRef.current = generation;
    const actorKey = session?.userId ?? null;
    const isCurrentRequest = () => ownsScope() && caseProofReadinessGenerationRef.current === generation;
    setCaseProofSyntheticTrialLabRoute({ actorKey, route: undefined, error: false });
    if (!options?.preserveAuthorization) {
      setCaseProofAccountScopeState({ actorKey, scopes: null, loaded: false });
      setCaseProofTrialWorkspaceAccess({ actorKey, status: "loading" });
    }

    const accountScopesRequest = apiClient.listCaseProofAccountScopes().then(
      (scopes) => ({ actorKey, scopes, loaded: true }),
      () => ({ actorKey, scopes: null, loaded: true })
    );
    const labDirectoryRequest = apiClient.listCaseProofLabDirectoryEntries().then(
      (value) => {
        if (isCurrentRequest()) {
          setCaseProofLabDirectoryEntries(value);
          setCaseProofLabDirectoryError(false);
        }
      },
      () => {
        if (isCurrentRequest()) {
          setCaseProofLabDirectoryEntries(null);
          setCaseProofLabDirectoryError(true);
        }
      }
    );
    const runtimePostureRequest = apiClient.getCaseProofRuntimePosture().then(
      (value) => {
        if (isCurrentRequest()) setCaseProofRuntimePosture(value);
      },
      () => {
        if (isCurrentRequest()) setCaseProofRuntimePosture(null);
      }
    );
    const syntheticTrialLabRouteRequest = apiClient.getCaseProofSyntheticTrialLabRoute
      ? apiClient.getCaseProofSyntheticTrialLabRoute().then(
          (value) => {
            if (isCurrentRequest()) {
              setCaseProofSyntheticTrialLabRoute({ actorKey, route: value, error: false });
            }
          },
          () => {
            if (isCurrentRequest()) {
              setCaseProofSyntheticTrialLabRoute({ actorKey, route: null, error: true });
            }
          }
        )
      : Promise.resolve().then(() => {
          if (isCurrentRequest()) {
            setCaseProofSyntheticTrialLabRoute({ actorKey, route: null, error: false });
          }
        });
    const currentRuntimePosture = caseProofRuntimePostureRef.current;
    const browserDemoOnly =
      (caseProofSyntheticVisionDemoEnabled && session?.role === "admin") ||
      (caseProofBrowserDemoEnabled &&
        (currentRuntimePosture === null || currentRuntimePosture?.environment === "production_closed"));
    const trialWorkspaceAccessRequest: Promise<CaseProofTrialWorkspaceAccess> = browserDemoOnly
      ? Promise.resolve({ actorKey, status: "unavailable" })
      : apiClient.getCaseProofSyntheticTrialWorkspace().then(
          ({ available, workspace }): CaseProofTrialWorkspaceAccess => {
            if (!available) {
              return { actorKey, status: "unavailable" };
            }
            if (!workspace) return { actorKey, status: "none" };
            return {
              actorKey,
              status: "active",
              membershipRole: workspace.membershipRole
            };
          },
          (): CaseProofTrialWorkspaceAccess => ({ actorKey, status: "unavailable" })
        );
    const authorizationRequest = Promise.all([
      accountScopesRequest,
      trialWorkspaceAccessRequest
    ]).then(([accountScopeState, workspaceAccess]) => {
      if (!isCurrentRequest()) return;
      setCaseProofAccountScopeState(accountScopeState);
      setCaseProofTrialWorkspaceAccess(workspaceAccess);
    });

    await Promise.all([
      authorizationRequest,
      labDirectoryRequest,
      runtimePostureRequest,
      syntheticTrialLabRouteRequest
    ]);
  }, [apiClient, caseProofBrowserDemoEnabled, caseProofSyntheticVisionDemoEnabled, ownsScope, session.role, session.userId]);

  useEffect(() => {
    let cancelled = false;
    void apiClient.getCaseProofRuntimePosture().then(
      (posture) => {
        if (!cancelled && ownsScope()) setCaseProofRuntimePosture(posture);
      },
      () => {
        if (!cancelled && ownsScope()) setCaseProofRuntimePosture(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [apiClient, ownsScope]);

  useEffect(() => {
    if (route.name !== "settings" && route.name !== "caseproof") {
      caseProofReadinessGenerationRef.current += 1;
      return;
    }
    caseProofReadinessGenerationRef.current += 1;
    setCaseProofAccountScopeState({
      actorKey: session?.userId ?? null,
      scopes: null,
      loaded: false
    });
    setCaseProofLabDirectoryEntries(undefined);
    setCaseProofLabDirectoryError(false);
    setCaseProofRuntimePosture(undefined);
    setCaseProofSyntheticTrialLabRoute({
      actorKey: session?.userId ?? null,
      route: undefined,
      error: false
    });
    setCaseProofTrialWorkspaceAccess({
      actorKey: session?.userId ?? null,
      status: "loading"
    });
    void refreshCaseProofReadiness();
    return () => {
      caseProofReadinessGenerationRef.current += 1;
    };
  }, [refreshCaseProofReadiness, route.name, session?.userId]);

  if (route.name === "privacy" || route.name === "terms" || route.name === "security") {
    return <PublicPolicyPage kind={route.name} />;
  }

  function clearHeldDraftFor(payload: CDLCaseSyncEnvelope) {
    if (heldDraft.current?.scopeKey === scopeKey && heldDraft.current.record.id === payload.record.id) {
      heldDraft.current = null;
    }
    void draftStore.discard(caseDraftKey(route.name === "edit" ? payload.record.id : undefined), payload.record.id);
  }

  async function queueEdit(payload: CDLCaseSyncEnvelope) {
    if (!await checkCaseWrite(payload.record.id)) return false;
    try {
      const result = await outbox.enqueueUpdate(payload, null);
      if (result.kind === "revision-mismatch") {
        if (ownsScope()) setError("Another tab saved an edit for this case. Your entries are still here.");
        outboxChanges.publish(scopeKey);
        return false;
      }
    } catch {
      if (ownsScope()) setError("Save failed. Offline storage could not save the case. Your entries are still here; keep this page open and retry.");
      return false;
    }
    clearHeldDraftFor(payload);
    outboxChanges.publish(scopeKey);
    if (!ownsScope()) return true;
    setRoute({ name: "detail", id: payload.record.id });
    wakeCaseQueue.current(false);
    return true;
  }

  async function discardQueuedEdit(item: QueuedUpdate) {
    if (!canChangeCaseQueue()) return false;
    const changed = await outbox.changeUpdate(item, "remove");
    if (changed && ownsScope() && (routeRef.current.name === "detail" || routeRef.current.name === "edit") &&
        routeRef.current.id === item.caseId) {
      refreshGenerationRef.current += 1;
      setRefreshState("idle");
      setReadyEdit(null);
      setSelectedCase(null);
      setError(null);
      setEditReload((n) => n + 1);
    }
    outboxChanges.publish(scopeKey);
    return changed;
  }

  async function discardRejectedCreate(id: number) {
    if (!canChangeCaseQueue()) return;
    try {
      await outbox.changeCreate(id, "discard");
      outboxChanges.publish(scopeKey);
    } catch {
      if (ownsScope()) setError("The queued new case could not be discarded. It is still saved on this computer.");
    }
  }

  async function saveCase(payload: CDLCaseSyncEnvelope) {
    if (!ownsScope()) return false;
    setConflict(null);
    setError(null);
    setOutboxMessage(null);
    const editing = route.name === "edit";
    if (editing) {
      if (!await checkCaseWrite(payload.record.id)) return false;
      if (!navigator.onLine || writesPaused) {
        if (webConfig.offlineCaseEdits) return queueEdit(payload);
        setError("Save failed. Your entries are still here. Keep this page open and retry when saving is available.");
        return false;
      }
    }
    try {
      const saved = editing ? await apiClient.updateCase(payload.record.id, payload) : await apiClient.createCase(payload);
      // The server committed this edit even if the desk locked while the request was in flight,
      // so it must never be offered again as an unsaved edit.
      clearHeldDraftFor(payload);
      if (!ownsScope()) return true;
      await refresh();
      if (!ownsScope()) return true;
      setRoute({ name: "detail", id: saved.record.id });
      return true;
    } catch (err) {
      if (!ownsScope()) return false;
      if (err instanceof ApiError && isConflict(err.body)) {
        setConflict(err.body);
        return false;
      }
      if (editing && (err instanceof TypeError || isWritesPaused(err) ||
          (err instanceof ApiError && [502, 503, 504].includes(err.status)))) {
        if (webConfig.offlineCaseEdits) return queueEdit(payload);
        setError(staffFailure("Save failed. Your entries are still here.", err));
        return false;
      }
      // New cases keep the existing offline-only fallback.
      if (
        !editing &&
        err instanceof TypeError &&
        (navigator.onLine === false || !navigator.onLine)
      ) {
        try {
          await outbox.enqueue(payload);
        } catch {
          if (ownsScope()) setError("Save failed. Offline storage could not save the case. Your entries are still here; keep this page open and retry.");
          return false;
        }
        outboxChanges.publish(scopeKey);
        // Queued durably in the offline outbox: no longer an unsaved draft.
        clearHeldDraftFor(payload);
        if (!ownsScope()) return true;
        setOutboxMessage(replayAvailable
          ? "Saved to offline outbox – will send when back online"
          : "Saved to offline outbox. This case stays in this browser. Sending requires Web Locks in this browser profile.");
        // Stay on the form (do not navigate) — the case is not on the backend yet.
        // The form's own setSaving(false) will be called by CaseFormPage after onSubmit resolves.
        return true;
      }
      setError(staffFailure("Save failed. The backend did not accept the case.", err));
      return false;
    }
  }

  async function archiveCase(id: string) {
    if (!await checkCaseWrite(id) || !canAccessArchive()) return;
    try {
      await apiClient.deleteCase(id);
      if (!ownsScope()) return;
      await refresh();
      if (!ownsScope()) return;
      setRoute({ name: "cases" });
    } catch (err) {
      if (!ownsScope()) return;
      setError(staffFailure("Archive failed. Check your role and backend connection.", err));
    }
  }

  async function unarchiveCase(item: CDLCaseSyncEnvelope) {
    if (!canAccessArchive() || unarchivingId) return;
    const id = item.record.id;
    const startedOnRoute = routeRef.current;
    if (startedOnRoute.name !== "archived-detail" || startedOnRoute.id !== id) return;
    const owner = archiveRoleOwner.current;
    const ownsArchive = () => archiveRoleOwner.current === owner && canAccessArchive();
    const stillOnRoute = () => ownsArchive() && routeRef.current === startedOnRoute;
    setUnarchivingId(id);
    setUnarchiveConflict(null);
    setError(null);
    try {
      const restored = await apiClient.unarchiveCase(id, item.sync.syncVersion);
      if (!ownsArchive()) return;
      // Keep the archive row and its pending state until the list refresh settles.
      await refreshWithOutcome(() => stillOnRoute() ? "Case restored. Could not refresh the case list." : undefined);
      if (!ownsArchive()) return;
      archive.updateArchiveRow(id, null);
      if (stillOnRoute()) {
        setSelectedCase(restored);
        setRoute({ name: "detail", id: restored.record.id });
      }
    } catch (err) {
      if (!ownsArchive()) return;
      if (err instanceof ApiError && isConflict(err.body)) {
        const conflictBody = err.body;
        const serverRecord = conflictBody.serverRecord;
        const stillArchived = Boolean(serverRecord?.sync.deletedAt);
        // Keep the server's current version so a retry sends it.
        archive.updateArchiveRow(id, stillArchived ? serverRecord : null);
        if (stillOnRoute()) setUnarchiveConflict({ caseId: id, conflict: conflictBody });
        if (!stillArchived) {
          void refresh();
        } else {
          void loadAudit(startedOnRoute);
        }
        return;
      }
      if (stillOnRoute()) setError(staffFailure("Unarchive failed. Check your role and backend connection.", err));
    } finally {
      if (ownsArchive()) setUnarchivingId(null);
    }
  }

  async function receiveCase(item: CDLCaseSyncEnvelope, status: "completed" | "rework") {
    if (!await checkCaseWrite(item.record.id)) return;
    const startedOnRoute = routeRef.current;
    const stillOnRoute = () => ownsScope() && routeRef.current === startedOnRoute;
    let workflowRunId: string | null = null;
    try {
      workflowRunId = createImprovementWorkflowRunId();
    } catch {
      // Tracking is optional; Receive proceeds without a run id.
    }
    const recordCaseImprovement = (event: Omit<ImprovementEventDraft, "workflowRunId">) => {
      if (workflowRunId) recordImprovement({ workflowRunId, ...event });
    };
    recordCaseImprovement({
      appSurface: "web",
      workflow: "case_management",
      stage: "persistence",
      eventType: "workflow_started",
      appVersion: "ccm-web.v1",
      buildVersion: improvementBuildVersion,
      configurationVersion: "builtin.v1"
    });
    const timestamp = new Date().toISOString();
    const payload: CDLCaseSyncEnvelope = {
      ...item,
      record: {
        ...item.record,
        direction: "Incoming",
        status,
        receivedFromCdlAt: timestamp,
        completedAt: status === "completed" ? timestamp : null
      },
      sync: {
        ...item.sync,
        updatedAt: timestamp,
        baseSyncVersion: item.sync.syncVersion,
        updateSource: "web",
        sourceDeviceId: "chrome-web-app",
        updatedByUserId: session?.userId ?? null,
        conflict: null
      }
    };
    try {
      const saved = await apiClient.updateCase(item.record.id, payload);
      if (!ownsScope()) return;
      // The committed update is shown before any optional tracking runs.
      if (stillOnRoute()) setSelectedCase(saved);
      recordCaseImprovement({
        appSurface: "web",
        workflow: "case_management",
        stage: "persistence",
        eventType: status === "rework" ? "case_rework_recorded" : "case_status_changed",
        appVersion: "ccm-web.v1",
        buildVersion: improvementBuildVersion,
        configurationVersion: "builtin.v1",
        outcomeCode: status === "rework" ? "rework" : "success"
      });
      recordCaseImprovement({
        appSurface: "web",
        workflow: "case_management",
        stage: "persistence",
        eventType: "workflow_completed",
        appVersion: "ccm-web.v1",
        buildVersion: improvementBuildVersion,
        configurationVersion: "builtin.v1",
        outcomeCode: "success"
      });
      if (stillOnRoute() && startedOnRoute.name === "detail") await loadAudit(startedOnRoute);
      await refresh();
      if (stillOnRoute()) setRoute({ name: "detail", id: item.record.id });
    } catch (err) {
      if (!ownsScope()) return;
      recordCaseImprovement({
        appSurface: "web",
        workflow: "case_management",
        stage: "persistence",
        eventType: "workflow_abandoned",
        appVersion: "ccm-web.v1",
        buildVersion: improvementBuildVersion,
        configurationVersion: "builtin.v1",
        outcomeCode: "retryable_failure",
        errorCode: err instanceof ApiError && err.status === 409 ? "conflict" : "network"
      });
      if (!stillOnRoute()) return;
      if (err instanceof ApiError && isConflict(err.body)) {
        setConflict(err.body);
        setRoute({ name: "edit", id: item.record.id });
        return;
      }
      setError(staffFailure("Receive failed. Check your role and backend connection.", err));
    }
  }

  async function transferDoctorCases(
    assignments: DoctorCaseTransferAssignment[]
  ): Promise<DoctorCaseTransferResult> {
    const result: DoctorCaseTransferResult = {
      moved: 0,
      conflicted: 0,
      failed: 0,
      refreshStatus: "complete"
    };
    let queueRefused = false;
    const timestamp = new Date().toISOString();
    for (const assignment of assignments) {
      if (!ownsScope()) break;
      const item = casesRef.current.find((candidate) => candidate.record.id === assignment.caseId);
      const sourceKey = doctorIdentityKey(assignment.sourceProviderName);
      const targetProviderName = assignment.targetProviderName.trim();
      if (
        !item ||
        !isOpenCdlCase(item) ||
        doctorIdentityKey(item.record.providerName) !== sourceKey
      ) {
        result.conflicted += 1;
        continue;
      }
      if (!targetProviderName || doctorIdentityKey(targetProviderName) === sourceKey) {
        result.failed += 1;
        continue;
      }

      if (!await checkCaseWrite(item.record.id)) {
        queueRefused = true;
        result.failed += 1;
        continue;
      }

      const payload: CDLCaseSyncEnvelope = {
        ...item,
        record: {
          ...item.record,
          providerName: targetProviderName
        },
        sync: {
          ...item.sync,
          updatedAt: timestamp,
          baseSyncVersion: item.sync.syncVersion,
          updateSource: "web",
          sourceDeviceId: "chrome-web-app",
          updatedByUserId: session?.userId ?? null,
          conflict: null
        }
      };

      try {
        await apiClient.updateCase(item.record.id, payload);
        result.moved += 1;
      } catch (err) {
        if (err instanceof ApiError && isConflict(err.body)) {
          result.conflicted += 1;
        } else {
          result.failed += 1;
          result.support ??= supportDetailsFrom(err);
        }
      }
    }

    if (queueRefused && result.moved === 0) return result;
    const refreshOutcome = await refreshWithOutcome();
    result.refreshStatus =
      refreshOutcome === "applied"
        ? "complete"
        : refreshOutcome === "superseded"
          ? "pending"
          : "failed";
    return result;
  }

  const caseProofEntryEnabled = Boolean(
    caseProofRuntimePosture?.gates.packetReadinessEnabled ||
    caseProofRuntimePosture?.gates.syntheticTrialWorkspaceEnabled ||
    (caseProofSyntheticVisionDemoEnabled && session?.role === "admin" && caseProofSyntheticVisionClient) ||
    (caseProofBrowserDemoEnabled &&
      (caseProofRuntimePosture === null || caseProofRuntimePosture?.environment === "production_closed") &&
      session?.role === "admin")
  );
  let page: React.ReactNode;
  if (route.name === "dashboard") {
    page = (
      <DashboardPage
        cases={cases}
        health={health}
        iphoneDashboardSnapshot={iphoneDashboardSnapshot}
        currentOverdue={currentOverdue}
        patientDirectory={dashboardPatientDirectory}
        lastRefreshedAt={lastRefreshedAt}
        stale={stale}
        onOpenCase={(id) => setRoute({ name: "detail", id })}
        onOpenCaseQueue={(filter: CaseRouteFilter) => setRoute({ name: "cases", filter })}
        onOpenLab={() => setRoute({ name: "lab" })}
        onOpenPatients={() => setRoute({ name: "patients" })}
        onOpenCaseProof={() => setRoute({ name: "caseproof" })}
        caseProofEnabled={caseProofEntryEnabled}
        onOpenExecutiveReport={() => setRoute({ name: "executive-report" })}
        onOpenReports={() => setRoute({ name: "reports" })}
      />
    );
  } else if (route.name === "cases") {
    page = (
      <CaseListPage
        cases={cases}
        ownershipFilter={caseOwnershipFilter}
        onOwnershipFilterChange={onCaseOwnershipFilterChange}
        initialQuickFilter={route.filter}
        onOpenCase={(id) => setRoute({ name: "detail", id })}
        canEdit={canEdit}
        apiClient={apiClient}
        session={session}
        onRefresh={refresh}
        checkCaseWrite={checkCaseWrite}
        currentOverdue={currentOverdue}
      />
    );
  } else if (route.name === "lab") {
    page = (
      <LabOperationsPage
        iphoneDashboardSnapshot={iphoneDashboardSnapshot}
        lastRefreshedAt={lastRefreshedAt}
        stale={stale}
        onOpenReports={() => setRoute({ name: "reports" })}
      />
    );
  } else if (route.name === "doctors") {
    page = (
      <DoctorsPage
        cases={cases}
        currentOverdue={currentOverdue}
        doctorContacts={doctorContacts}
        canEdit={canEdit}
        staffLinksEditor={canArchive && apiClient.listStaffLinks && apiClient.saveStaffLink ? (
          <StaffLinksEditor apiClient={apiClient} contacts={doctorContacts} writesPaused={writesPaused} />
        ) : null}
        contactEditor={canArchive && apiClient.listAuthoritativeDoctorContacts && apiClient.saveDoctorContact ? (
          <DoctorContactEditor apiClient={apiClient} onSaved={() => {
            if (!ownsScope()) return;
            void loadOptionalSyncList(apiClient.listDoctorContacts()).then((items) => {
              if (items !== null && ownsScope()) setDoctorContacts(items);
            });
          }} />
        ) : null}
        onOpenCase={(id) => setRoute({ name: "detail", id })}
        onTransferCases={transferDoctorCases}
      />
    );
  } else if (route.name === "executive-report") {
    page = (
      <ExecutiveReportPage
        cases={cases}
        iphoneDashboardSnapshot={iphoneDashboardSnapshot}
        turnaroundSettings={turnaroundSettings}
      />
    );
  } else if (route.name === "reports") {
    page = (
      <ReportsPage
        cases={cases}
        turnaroundSettings={turnaroundSettings}
        onTurnaroundSettingsChange={clinicSettings.source === "local" ? updateTurnaroundSettings : undefined}
        onOpenCase={(id) => setRoute({ name: "detail", id })}
        doctorContacts={doctorContacts}
      />
    );
  } else if (resumedDraft && !canEdit && (route.name === "new" || route.name === "edit")) {
    page = <div className="empty-state">Your draft is held in this tab. Editing requires case capture permission.</div>;
  } else if (route.name === "new") {
    page = (
      <CaseFormPage
        key="new"
        labOptions={labOptions}
        labOptionsLoading={clinicSettings.source === "loading"}
        cases={cases}
        turnaroundSettings={turnaroundSettings}
        conflict={conflict}
        onSubmit={saveCase}
        onCancel={() => {
          trackDraft(null, 0);
          setRoute({ name: "cases" });
        }}
        externalUpdateAvailable={pendingFormUpdate}
        onDirtyChange={setFormDirty}
        initialDraft={resumedDraft?.record}
        draftStore={canEdit ? draftStore : undefined}
        canFlushDraft={canFlushDraft}
        onDraftChange={trackDraft}
        extractAvailable={extractAvailable}
        apiClient={apiClient}
      />
    );
  } else if (route.name === "edit") {
    page = queuedEdit ? null : !canEdit ? (
      <div className="empty-state">Editing requires case capture permission.</div>
    ) : queueReadStatus === "failed" ? (
      <div className="empty-state">Could not check for a saved case edit. Check browser storage and reopen the case.</div>
    ) : editBaseline ? (
      <CaseFormPage
        key={editBaseline.record.id}
        labOptions={labOptions}
        labOptionsLoading={clinicSettings.source === "loading"}
        existing={editBaseline}
        initialDraft={resumedServerDraft?.record}
        initialDraftBaseVersion={resumedServerDraft?.baseVersion}
        initialDraftOriginalRecord={resumedServerDraft?.originalRecord}
        draftStore={canEdit ? draftStore : undefined}
        canFlushDraft={canFlushDraft}
        onDraftChange={trackDraft}
        cases={cases}
        turnaroundSettings={turnaroundSettings}
        conflict={conflict}
        onSubmit={saveCase}
        onCancel={() => {
          trackDraft(null, 0);
          setRoute({ name: "detail", id: editBaseline.record.id });
        }}
        externalUpdateAvailable={pendingFormUpdate}
        onDirtyChange={setFormDirty}
      />
    ) : (
      <div className="empty-state">Loading case...</div>
    );
  } else if (route.name === "import") {
    page = canArchive ? (
      <ImportPage apiClient={apiClient} onImported={refresh} />
    ) : (
      <div className="empty-state">Only admins can import iPhone backups.</div>
    );
  } else if (route.name === "sync-review") {
    page = (
      <SyncReviewPage
        events={auditEvents}
        error={auditError}
        pendingReviewsError={pendingReviewsError}
        loadingOlder={loadingOlder}
        onShowOlder={showOlder}
        cases={cases}
        pendingReviews={pendingReviews}
        onOpenCase={(id) => setRoute({ name: "detail", id })}
      />
    );
  } else if (route.name === "device-records") {
    page = (
      <DeviceRecordsPage
        patients={effectiveSyncPatients}
        taskItems={syncTaskItems}
        operationalAssets={syncOperationalAssets}
        onNavigate={setRoute}
      />
    );
  } else if (route.name === "patients") {
    page = (
      <PatientsPage
        patients={effectiveSyncPatients}
        taskItems={syncTaskItems}
        cases={cases}
        canEdit={canEdit}
        canArchive={canArchive}
        apiClient={apiClient}
        userId={session?.userId ?? null}
        onOpenCase={(id) => setRoute({ name: "detail", id })}
        selectedPatientId={route.selectedPatientId ?? null}
        onSelectPatient={(id) => setRoute(id ? { name: "patients", selectedPatientId: id } : { name: "patients" })}
        loading={!showingCaseDerivedPatients && (syncPatientsLoading || (!syncPatientsLoadAttempted && syncPatients === null))}
        dashboardPatientCount={iphoneDashboardSnapshot?.counts.patients ?? null}
        caseDerived={showingCaseDerivedPatients}
        patientListStatus={syncPatientsLoadStatus}
        patientListSupport={syncPatientsLoadSupport}
        lastRefreshedAt={lastRefreshedAt}
        webBuildLabel={webBuildLabel}
        onRefreshPatients={async () => {
          if (!ownsScope()) return;
          await loadPatientsForSyncView();
          if (!ownsScope()) return;

          const taskItemsResult = await loadOptionalSyncList(apiClient.listTaskItems());
          if (!ownsScope()) return;
          setSyncTaskItems(taskItemsResult);
        }}
      />
    );
  } else if (route.name === "tasks") {
    page = (
      <TasksPage
        patients={effectiveSyncPatients}
        taskItems={syncTaskItems}
        canEdit={canEdit}
        canArchive={canArchive}
        apiClient={apiClient}
        userId={session?.userId ?? null}
        onRefreshTaskItems={async (preserveOnFailure) => {
          if (!ownsScope()) return null;
          const taskItemsResult = await loadOptionalSyncList(apiClient.listTaskItems());
          if (!ownsScope()) return null;
          if (!preserveOnFailure || taskItemsResult !== null) setSyncTaskItems(taskItemsResult);

          await loadPatientsForSyncView();
          return taskItemsResult;
        }}
      />
    );
  } else if (route.name === "caseproof") {
    page = (
      <Suspense fallback={<div className="empty-state">Loading CaseProof…</div>}>
        <CaseProofModulePage
          accountScopesActorKey={caseProofAccountScopeState.actorKey}
          accountScopesLoaded={caseProofAccountScopesLoaded}
          actorRole={session?.role ?? "viewer"}
          trialWorkspaceAccess={caseProofTrialWorkspaceAccess}
          view={route.view ?? "home"}
          onNavigate={(view, options) => setRoute({ name: "caseproof", view }, options)}
          backendConnected={health?.ok === true}
          backendService={health?.service ?? null}
          accountScopes={caseProofAccountScopes}
          labDirectoryEntries={caseProofLabDirectoryEntries}
          labDirectoryError={caseProofLabDirectoryError}
          syntheticTrialLabRoute={
            caseProofSyntheticTrialLabRoute.actorKey === (session?.userId ?? null)
              ? caseProofSyntheticTrialLabRoute.route
              : undefined
          }
          syntheticTrialLabRouteError={
            caseProofSyntheticTrialLabRoute.actorKey === (session?.userId ?? null) &&
            caseProofSyntheticTrialLabRoute.error
          }
          runtimePosture={caseProofRuntimePosture}
          lastRefreshedAt={lastRefreshedAt}
          webBuildLabel={webBuildLabel}
          onOpenSettings={() => setRoute({ name: "settings" })}
          trialWorkspaceClient={apiClient}
          trialWorkspaceActorKey={session?.userId ?? null}
          canManageTrialWorkspace={canEdit}
          onRefreshReadiness={refreshCaseProofReadiness}
          browserDemoEnabled={caseProofBrowserDemoEnabled}
          syntheticVisionDemoEnabled={caseProofSyntheticVisionDemoEnabled}
          syntheticVisionClient={caseProofSyntheticVisionClient}
          onImprovementEvent={recordImprovement}
        />
      </Suspense>
    );
  } else if (route.name === "settings") {
    page = (
      <Suspense fallback={<div className="empty-state">Loading Settings...</div>}>
        <SettingsPage
          turnaroundSettings={turnaroundSettings}
          onOpenReports={() => setRoute({ name: "reports" })}
          clinicSettings={clinicSettings}
          canManageClinicSettings={canArchive}
          writesPaused={writesPaused}
          backendConnected={health?.ok === true}
          backendService={health?.service ?? null}
          doctorContactsAvailable={doctorContacts !== null}
          pendingReviewsAvailable={pendingReviews !== null}
          patientsAvailable={Boolean(effectiveSyncPatients && effectiveSyncPatients.length > 0)}
          taskItemsAvailable={syncTaskItems !== null}
          operationalAssetsAvailable={syncOperationalAssets !== null}
          caseProofAccountScopes={caseProofAccountScopes}
          caseProofLabDirectoryEntries={caseProofLabDirectoryEntries}
          caseProofLabDirectoryError={caseProofLabDirectoryError}
          caseProofRuntimePosture={caseProofRuntimePosture}
          lastRefreshedAt={lastRefreshedAt}
          webBuildLabel={webBuildLabel}
          improvementApiClient={apiClient}
          improvementOutbox={improvementOutbox}
          improvementCanUpload={Boolean(session.backendVerified)}
        />
      </Suspense>
    );
  } else if (route.name === "archived") {
    page = (
      <ArchivedCasesPage
        cases={archive.list.rows}
        status={archive.list.status === "idle" ? "loading" : archive.list.status}
        loadSupport={archive.list.support}
        onShowOlder={archive.showOlder}
        onOpenCase={(id) => setRoute({ name: "archived-detail", id })}
        onRetry={archive.retryList}
      />
    );
  } else if (route.name === "archived-detail") {
    const routeConflict = unarchiveConflict?.caseId === route.id ? unarchiveConflict.conflict : null;
    const activeCaseId =
      cases.some((item) => item.record.id === route.id) ||
      (routeConflict !== null && !routeConflict.serverRecord?.sync.deletedAt)
        ? route.id
        : null;
    page = (
      <ArchivedCaseDetailPage
        item={archive.detail?.item ?? null}
        status={archive.detail?.status ?? "loading"}
        loadSupport={archive.detail?.support}
        onRetry={archive.retryDetail}
        auditEvents={auditEvents}
        auditError={auditError}
        loadingOlder={loadingOlder}
        onShowOlder={showOlder}
        conflict={routeConflict}
        unarchiving={unarchivingId === route.id}
        activeCaseId={activeCaseId}
        onUnarchive={(item) => void unarchiveCase(item)}
        onBack={() => setRoute({ name: "archived" })}
        onOpenActiveCase={(id) => setRoute({ name: "detail", id })}
      />
    );
  } else {
    page = selectedCase ? (
      <CaseDetailPage
        item={selectedCase}
        queuedEdit={queuedEdit?.status}
        cases={cases}
        turnaroundSettings={turnaroundSettings}
        currentOverdue={currentOverdue}
        auditEvents={auditEvents}
        auditError={auditError}
        loadingOlder={loadingOlder}
        onShowOlder={showOlder}
        packetReadiness={queuedEdit ? undefined : caseProofPacketReadiness}
        onEdit={async () => {
          if (await checkCaseWrite(selectedCase.record.id)) setRoute({ name: "edit", id: selectedCase.record.id });
        }}
        onArchive={() => archiveCase(selectedCase.record.id)}
        onReceive={(status) => receiveCase(selectedCase, status)}
      />
    ) : queuedEdit ? null : (
      <div className="empty-state">Loading case...</div>
    );
  }

  return (
    <Shell
      route={route}
      setRoute={setRoute}
      onRefresh={() => {
        void clinicSettings.refresh();
        return liveRefresh.refreshNow();
      }}
      canCreate={canEdit}
      canImport={canArchive}
      canViewArchived={canArchive && !archive.unavailable}
      cases={cases}
      health={health}
      stale={stale}
      iphoneDashboardSnapshot={iphoneDashboardSnapshot}
      currentOverdue={currentOverdue}
      lastRefreshedAt={lastRefreshedAt}
      webBuildLabel={webBuildLabel}
      refreshState={refreshState}
      pollingEnabled={liveRefresh.pollingEnabled}
      pendingUpdate={Boolean(availableUpdate) || pendingFormUpdate}
      outboxCount={outboxCount}
      onSignOut={() => void confirmSignOut(
        (formDirty || Boolean(resumedDraft)) && (route.name === "edit" || route.name === "new"),
        outbox, outboxCount, ownsScope, signOut, scopeKey, queueLockAvailable
      )}
      caseProofEnabled={caseProofEntryEnabled}
      onOpenPrivacy={() => setRoute({ name: "privacy" })}
      onOpenTerms={() => setRoute({ name: "terms" })}
      onOpenSecurity={() => setRoute({ name: "security" })}
    >
      {availableUpdate ? (
        <div className="update-banner" role="status">
          <span>
            <strong>New web build available.</strong> Current build {webBuildLabel}; available build{" "}
            {buildLabelFromVersionMetadata(availableUpdate)}.
          </span>
          <button type="button" onClick={applyUpdate}>Update now</button>
        </div>
      ) : null}
      {error ? <div className="error-banner"><FailureMessage failure={error} /></div> : null}
      {writesPaused ? (
        <div className="update-banner" role="status">
          <span><strong>Saving is paused by the clinic admin.</strong> Record cases on the paper downtime slip and enter them when saving reopens. Keep this page open to preserve your entries.</span>
        </div>
      ) : null}
      <LegacyQueueNotice needsReview={legacyReviewCount} drainFailed={legacyDrainFailed} />
      {!canEdit && outboxCount > 0 ? <div className="outbox-status-banner" role="status">{QUEUE_PERMISSION_REQUIRED}</div> : null}
      {canEdit && queueLockAvailable === false && outboxCount > 0 ? (
        <div className="outbox-status-banner" role="status">Queued cases need a browser that supports coordinating offline replay across tabs.</div>
      ) : null}
      {outboxMessage ? (
        <div className="outbox-status-banner" role="status" aria-live="polite">
          {outboxMessage}
        </div>
      ) : null}
      <ClinicSessionOwnership.Provider value={ownsScope}>
        {canEdit && (route.name === "dashboard" || route.name === "cases") ? rejectedCreates.map((item) => (
          <section key={item.id} className="queued-case-edit" aria-label="Rejected new case">
            <p role="status">
              <strong>{item.envelope.record.patientIdentifier}</strong>{" "}
              This queued new case needs review. It is still saved on this computer.
            </p>
            <button type="button" onClick={() => void discardRejectedCreate(item.id)}>Discard</button>
          </section>
        )) : null}
        {canEdit && (route.name === "dashboard" || route.name === "cases" || caseRouteId) ? queuedUpdates
          .filter((item) => !caseRouteId || item.caseId === caseRouteId)
          .map((item) => (
            <QueuedCaseEditNotice
              key={item.revision}
              item={item}
              replayAvailable={replayAvailable}
              pendingReplay={canReplayQueuedUpdate(item, webConfig.offlineCaseEdits)}
              reviewing={caseRouteId === item.caseId}
              server={caseRouteId === item.caseId ? selectedCase?.record : undefined}
              onReview={() => setRoute({ name: "detail", id: item.caseId })}
              onDiscard={() => discardQueuedEdit(item)}
            />
          )) : null}
        {page}
      </ClinicSessionOwnership.Provider>
    </Shell>
  );
}

function CaseProofTesterContent({
  providedApiClient,
  authMode,
  devAuthEnabled,
  caseProofSyntheticVisionDemoEnabled
}: AppContentProps) {
  const { session, getSession, signOut } = useAuth();
  const isMounted = useMountedOwnership();
  const [route, setRouteState] = useState<AppRoute>(() =>
    routeFromLocation(window.location.pathname, window.location.search)
  );
  const apiClient = useMemo(
    () => providedApiClient ?? createApiClient({
      baseUrl: webConfig.apiBaseUrl,
      getSession: () => session,
      devAuthEnabled,
      authMode
    }),
    [authMode, devAuthEnabled, providedApiClient, session]
  );
  const visionClient = useMemo<CaseProofSyntheticVisionDemoClient | null>(() => {
    if (
      !apiClient.getCaseProofSyntheticVisionReadiness ||
      !apiClient.listCaseProofSyntheticVisionFixtures ||
      !apiClient.reviewCaseProofSyntheticVisionFixture ||
      !apiClient.loadCaseProofSyntheticVisionAsset
    ) {
      return null;
    }
    return {
      checkReadiness: () => apiClient.getCaseProofSyntheticVisionReadiness!(),
      listFixtures: () => apiClient.listCaseProofSyntheticVisionFixtures!(),
      reviewFixture: (fixtureId) => apiClient.reviewCaseProofSyntheticVisionFixture!(fixtureId),
      loadAsset: (fixtureId, assetId) => apiClient.loadCaseProofSyntheticVisionAsset!(fixtureId, assetId)
    };
  }, [apiClient]);

  useEffect(() => {
    const handlePopState = () => {
      setRouteState(routeFromLocation(window.location.pathname, window.location.search));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (route.name === "privacy" || route.name === "terms" || route.name === "security") return;
    if (window.location.pathname !== "/caseproof/internal-test") {
      window.history.replaceState({}, "", "/caseproof/internal-test");
    }
    if (route.name !== "caseproof" || route.view !== "internal-test") {
      setRouteState({ name: "caseproof", view: "internal-test" });
    }
  }, [route]);

  const openPolicy = useCallback((name: "privacy" | "terms" | "security") => {
    window.history.pushState({}, "", `/${name}`);
    setRouteState(
      name === "privacy" ? { name: "privacy" } :
      name === "terms" ? { name: "terms" } :
      { name: "security" }
    );
  }, []);

  if (route.name === "privacy" || route.name === "terms" || route.name === "security") {
    return <PublicPolicyPage kind={route.name} />;
  }

  return (
    <CaseProofTesterShell
      identity={session?.email ?? session?.userId ?? "verified tester"}
      onSignOut={() => {
        if (!session) return;
        const scope = clinicScopeKey(session, authMode);
        void confirmSignOut(false, openOutbox(scope), 0, () => {
          const current = getSession();
          return isMounted() && current !== null && clinicScopeKey(current, authMode) === scope;
        }, signOut, scope);
      }}
      onOpenPrivacy={() => openPolicy("privacy")}
      onOpenTerms={() => openPolicy("terms")}
      onOpenSecurity={() => openPolicy("security")}
    >
      {caseProofSyntheticVisionDemoEnabled && visionClient ? (
        <Suspense fallback={<div className="empty-state">Loading synthetic evidence...</div>}>
          <CaseProofSyntheticVisionDemo client={visionClient} sessionMode="tester_controlled" />
        </Suspense>
      ) : (
        <section className="caseproof-tester-unavailable" role="status">
          <ShieldCheck size={28} aria-hidden="true" />
          <span className="eyebrow-label">Synthetic-only session</span>
          <h1>CaseProof test unavailable</h1>
          <p>The fixture-only vision runtime is closed. No clinic data fallback is available.</p>
        </section>
      )}
    </CaseProofTesterShell>
  );
}

function LegacyQueueNotice({ needsReview, drainFailed = false }: { needsReview: number | null; drainFailed?: boolean }) {
  return (
    <>
      {needsReview ? (
        <div className="outbox-status-banner" role="status">
          {needsReview} {needsReview === 1 ? "case from an earlier version needs" : "cases from an earlier version need"} review
        </div>
      ) : null}
      {needsReview === null || drainFailed ? (
        <div className="outbox-status-banner" role="status">{LEGACY_QUEUE_UNAVAILABLE}</div>
      ) : null}
    </>
  );
}

function ClinicAccess({
  authMode,
  devAuthEnabled,
  oidcHandlers,
  caseProofSyntheticTesterHostEnabled,
  caseProofSyntheticVisionDemoEnabled,
  isCallback,
  authError,
  setAuthError,
  verifySession,
  hasDeskDraft,
  discardDeskDraft,
  queueLockAvailable,
  outboxChanges
}: AppContentProps & {
  isCallback: boolean;
  authError: string | null;
  setAuthError: (message: string | null) => void;
  verifySession: (session: Session) => Promise<Session>;
  hasDeskDraft: boolean;
  discardDeskDraft: () => void;
  queueLockAvailable: boolean | undefined;
  outboxChanges: ReturnType<typeof createCaseQueueChanges>;
}) {
  const { session, status, lockReason, canEdit, getSession, login, lockSession, logout, signOut, signOutStatus, updateSession } = useAuth();
  const restoringSession = status === "restoring";
  const locked = status === "locked";
  const isMounted = useMountedOwnership();
  const signInAttempt = useRef(0);
  const [unavailable, setUnavailable] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureDraft, setCaptureDraft] = useState<CDLCaseRecord | null>(null);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [savingOffline, setSavingOffline] = useState(false);
  const [reauthenticating, setReauthenticating] = useState(false);
  const [verifiedCandidate, setVerifiedCandidate] = useState<Session | null>(null);
  const [queueStatus, setQueueStatus] = useState<Awaited<ReturnType<typeof readCaseQueue>> | null>(null);
  const retryVerification = useRef<(() => Promise<void>) | null>(null);
  const scopeKey = session ? clinicScopeKey(session, authMode) : null;
  const candidateOutbox = useMemo(() => scopeKey ? openOutbox(scopeKey) : null, [scopeKey]);
  const userId = session?.userId;
  const legacyOutbox = useMemo(() => userId ? openLegacyOutbox(webConfig.apiBaseUrl, userId) : null, [userId]);
  const verificationBlocksCapture = verifiedCandidate !== null && !roleAllows(verifiedCandidate.role, "operator");
  const changedToTester = verifiedCandidate?.role === "caseproof_tester" && session?.role !== "caseproof_tester";
  const canCapture = restoringSession && canEdit && !verificationBlocksCapture && candidateOutbox !== null;

  const hasCaptureDraft = captureDraft !== null;
  const offlineRecoveryEligible = useRef(false);
  useLayoutEffect(() => {
    if (!locked) offlineRecoveryEligible.current = canCapture && (unavailable || hasCaptureDraft);
  }, [canCapture, hasCaptureDraft, locked, unavailable]);

  const hasDraft = hasCaptureDraft || hasDeskDraft;
  const requestSignOut = () => {
    if (savingOffline) return;
    const attempt = signInAttempt.current;
    void confirmSignOut(hasDraft, candidateOutbox, queueStatus?.queued ?? 0,
      () => isMounted() && attempt === signInAttempt.current, () => {
        signInAttempt.current += 1;
        setAuthError(null);
        signOut();
      }, scopeKey, queueLockAvailable);
  };
  const signOutLabel = hasDraft ? "Discard draft and sign out" : "Sign out";
  const canReauthenticate = authMode === "oidc" && Boolean(oidcHandlers.reauthenticate);
  useDirtyFormReloadGuard(hasDraft);

  useLayoutEffect(() => {
    signInAttempt.current += 1;
    setUnavailable(false);
    setVerifiedCandidate(null);
    setCaptureOpen(false);
    setIdentityConfirmed(false);
    if (!session || locked || isCallback || isSessionExpired(session) || session.backendVerified) return;

    const candidate = session;
    let active = true;
    let checking = false;
    let verified = false;
    const owns = () => active && getSession() === candidate;
    setAuthError(null);

    function rejectSession() {
      logout();
      setAuthError("Access could not be verified by the backend.");
    }

    async function checkSession() {
      if (!owns() || checking || verified || isSessionExpired(candidate)) return;
      checking = true;
      try {
        const confirmed = await verifySession(candidate);
        if (!owns()) return;
        if (restoringSession && (
          confirmed.userId !== candidate.userId || confirmed.authMode !== (candidate.authMode ?? authMode)
        )) {
          lockSession(candidate, "different-account");
          setAuthError("Access could not be verified by the backend.");
          return;
        }
        if (isSessionExpired(confirmed)) return;
        verified = true;
        setVerifiedCandidate(confirmed);
      } catch (error) {
        if (!owns()) return;
        if (isStaffLinkInactive(error)) {
          lockSession(candidate, "staff-link-inactive");
        } else if (error instanceof ApiError && error.status === 401) {
          lockSession(candidate, "backend-rejected");
          setAuthError("Access could not be verified by the backend.");
        } else if (isSessionExpired(candidate)) {
          return;
        } else if (error instanceof ApiError && error.status === 403) {
          rejectSession();
        } else {
          setUnavailable(true);
        }
      } finally {
        checking = false;
      }
    }

    retryVerification.current = checkSession;
    // The parent layout effect can revoke a restored session on its first idle check.
    if (restoringSession) void Promise.resolve().then(checkSession);
    else void checkSession();
    window.addEventListener("online", checkSession);
    const timer = window.setInterval(checkSession, SESSION_VERIFICATION_RETRY_MS);
    return () => {
      active = false;
      retryVerification.current = null;
      window.clearInterval(timer);
      window.removeEventListener("online", checkSession);
    };
  }, [authMode, getSession, isCallback, locked, lockSession, logout, restoringSession, session, setAuthError, verifySession]);

  useLayoutEffect(() => {
    if (!verifiedCandidate || changedToTester || hasCaptureDraft || isSessionExpired(verifiedCandidate)) return;
    if (verificationBlocksCapture || !captureOpen) updateSession(verifiedCandidate);
  }, [captureOpen, changedToTester, hasCaptureDraft, updateSession, verificationBlocksCapture, verifiedCandidate]);

  useEffect(() => {
    if (locked || (!unavailable && !changedToTester && !hasCaptureDraft) || !scopeKey || !candidateOutbox || !legacyOutbox || !userId) return;
    let active = true;
    let generation = 0;
    const refreshCount = () => {
      const request = ++generation;
      void readCaseQueue(candidateOutbox, legacyOutbox, userId).then((status) => {
        if (active && request === generation) setQueueStatus(status);
      });
    };
    const unsubscribe = outboxChanges.subscribe(scopeKey, refreshCount);
    refreshCount();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [candidateOutbox, changedToTester, hasCaptureDraft, legacyOutbox, locked, outboxChanges, scopeKey, unavailable, userId]);

  function closeCapture() {
    setCaptureDraft(null);
    setCaptureOpen(false);
  }

  async function resumeSignIn(authenticate: () => Promise<{
    candidate: Session;
    matchesPreviousIdentity?: boolean;
  } | null>) {
    if (!session || !locked || reauthenticating) return;
    const reauthentication = authMode === "oidc" ? pendingReauthentication() : undefined;
    const attempt = ++signInAttempt.current;
    const owns = () => isMounted() && signInAttempt.current === attempt;
    setReauthenticating(true);
    setAuthError(null);
    try {
      const result = await authenticate();
      if (!owns()) return;
      const candidate = result?.candidate;
      if (!candidate || isSessionExpired(candidate)) {
        setAuthError(hasCaptureDraft
          ? "Sign in with the same clinic account to resume offline capture."
          : "Sign-in could not be completed. Try again.");
        return;
      }
      const sameOidcIdentity = result?.matchesPreviousIdentity ?? Boolean(session.oidcIdentity &&
        session.oidcIdentity.issuer === candidate.oidcIdentity?.issuer &&
        session.oidcIdentity.subject === candidate.oidcIdentity?.subject);
      // An offline capture may resume its existing verification flow after a fresh
      // sign-in for its bound IdP identity. A locked desk requires backend verification.
      if (lockReason === "deadline" && offlineRecoveryEligible.current && sameOidcIdentity) {
        if (window.location.pathname === "/auth/callback") window.history.replaceState({}, "", "/");
        login({ ...candidate, userId: session.userId, role: session.role, email: session.email }, true);
        if (reauthentication) completeReauthentication(reauthentication);
        return;
      }
      const confirmed = await verifySession(candidate);
      if (!owns()) return;
      if (isSessionExpired(confirmed)) {
        setAuthError("Sign-in returned an expired session. Try again.");
        return;
      }
      if (reauthentication) completeReauthentication(reauthentication);
      if (window.location.pathname === "/auth/callback") window.history.replaceState({}, "", "/");
      const differentOidcIdentity = authMode === "oidc" && Boolean(
        session.oidcIdentity || candidate.oidcIdentity || result?.matchesPreviousIdentity !== undefined
      ) && !sameOidcIdentity;
      if (differentOidcIdentity || clinicScopeKey(confirmed, authMode) !== scopeKey) {
        closeCapture();
        discardDeskDraft();
        window.history.replaceState({}, "", "/");
      } else if (hasCaptureDraft) {
        // Retain the held capture through its existing finish/discard screen.
        login({ ...confirmed, backendVerified: false }, true);
        return;
      }
      login(confirmed);
    } catch (error) {
      if (owns()) setAuthError(isStaffLinkInactive(error) ? staffAccessTurnedOff :
        error instanceof ApiError && error.status === 503
        ? "The backend is temporarily unavailable. Try signing in again."
        : "Sign-in could not be completed. Try again.");
    } finally {
      if (owns()) setReauthenticating(false);
    }
  }

  async function popupSession() {
    if (!session || !oidcHandlers.reauthenticate) return null;
    const result = await oidcHandlers.reauthenticate(session, true);
    if (!result?.accessToken || result.expiresAt == null || !Number.isFinite(result.expiresAt)) return null;
    const candidate: Session = {
      userId: result.userId,
      role: "viewer",
      authMode: "oidc",
      accessToken: result.accessToken,
      expiresAt: result.expiresAt,
      oidcIdentity: result.identity,
      email: result.email,
      oidcLoginHint: result.loginHint,
      backendVerified: false
    };
    return { candidate, matchesPreviousIdentity: result.matchesPreviousIdentity };
  }

  async function startOidcSignIn() {
    if (signOutStatus === "signing-out") return;
    const attempt = ++signInAttempt.current;
    try {
      setAuthError(null);
      const freshLogin = locked || Boolean(pendingReauthentication());
      if (freshLogin) {
        window.sessionStorage.removeItem(AUTH_RETURN_PATH_KEY);
      } else if (!signOutStatus) {
        window.sessionStorage.setItem(AUTH_RETURN_PATH_KEY, window.location.pathname + window.location.search);
      }
      if (freshLogin) await oidcHandlers.signIn({ prompt: "login" });
      else await oidcHandlers.signIn();
    } catch {
      if (isMounted() && signInAttempt.current === attempt) {
        setAuthError("Sign-in could not be started.");
      }
    }
  }

  if (isCallback) {
    return (
      <OidcCallbackPage
        oidcHandlers={oidcHandlers}
        verifySession={verifySession}
        login={login}
        onReturnToSignIn={(message) => {
          setAuthError(message);
          window.sessionStorage.removeItem(AUTH_RETURN_PATH_KEY);
          if (session) logout();
          window.history.replaceState({}, "", "/");
          window.dispatchEvent(new PopStateEvent("popstate"));
        }}
      />
    );
  }

  if (locked && session) {
    // Only the locked session's own revocation replaces the lock screen. A refused sign-in by
    // someone else on a shared desk shows inline, so the locked user can still sign in again.
    if (lockReason === "staff-link-inactive") {
      return <StaffAccessTurnedOff onSignOut={requestSignOut} signOutLabel={signOutLabel} signingOut={savingOffline} />;
    }
    const idleMinutes = webConfig.idleLockMinutes;
    const idleDuration = idleMinutes === 1 ? "1 minute" : `${idleMinutes} minutes`;
    const message = authError ?? (lockReason === "idle"
      ? `Locked after ${idleDuration} without activity. Sign in again to continue.`
      : "Session expired. Sign in again.");
    if (authMode !== "oidc") {
      return (
        <LoginPage
          devAuthEnabled={devAuthEnabled}
          authMode={authMode}
          onOidcSignIn={startOidcSignIn}
          authError={message}
          onSessionSubmit={(candidate) => void resumeSignIn(async () => ({ candidate }))}
          lockedActions={<button type="button" onClick={requestSignOut}>{signOutLabel}</button>}
        />
      );
    }
    return (
      <AuthStatusPanel subtitle="Session locked" showLogo={false}>
        <p role="status">{message}</p>
        {hasDraft ? <p role="status">Your draft is held in this tab.</p> : null}
        <button
          className="primary-button"
          type="button"
          disabled={reauthenticating || savingOffline}
          onClick={() => void (canReauthenticate ? resumeSignIn(popupSession) : startOidcSignIn())}
        >
          {canReauthenticate ? "Sign in again" : "Sign in"}
        </button>
        <button type="button" onClick={requestSignOut}>{signOutLabel}</button>
      </AuthStatusPanel>
    );
  }

  const route = routeFromLocation(window.location.pathname, window.location.search);
  if (route.name === "privacy" || route.name === "terms" || route.name === "security") {
    return <PublicPolicyPage kind={route.name} />;
  }

  if (session && !isSessionExpired(session)) {
    if (unavailable || changedToTester || (verifiedCandidate && captureDraft)) {
      const accountName = verifiedCandidate?.email ?? session.email ?? session.userId;
      const showForm = canCapture && identityConfirmed && captureOpen;
      const cachedSettings = showForm ? readClinicSettingsCache(webConfig.apiBaseUrl) : null;
      return (
        <AuthStatusPanel
          subtitle={verificationBlocksCapture ? "Offline queue access" : verifiedCandidate ? "Finish offline capture" : "Offline, not yet verified"}
          wide={showForm}
        >
          <p className="auth-status-copy" role="status">
            {verificationBlocksCapture
              ? QUEUE_PERMISSION_REQUIRED
              : verifiedCandidate
                ? "Access verified. Save or cancel the new case to open the clinic desk."
                : "The backend is temporarily unavailable. Verification will retry automatically."}
          </p>
          {verificationBlocksCapture && hasCaptureDraft ? (
            <p role="status">Your draft is held in this tab. Your current role cannot send this case.</p>
          ) : null}
          <p role="status">{queueStatus?.queued == null ? "Queued case count unavailable." : `${queueStatus.queued} queued offline`}</p>
          {queueStatus ? <LegacyQueueNotice needsReview={queueStatus.needsReview} /> : null}
          {canCapture ? <p>New cases will be queued under {accountName}.</p> : null}
          {showForm ? (
            <CaseFormPage
              cases={[]}
              turnaroundSettings={cachedSettings && cachedSettings !== "feature-off"
                ? clinicTurnaroundSettings(cachedSettings.turnaround_rules.value)
                : defaultCdlTurnaroundRuleSettings()}
              labOptions={cachedSettings === "feature-off" ? undefined : cachedSettings ? caseFormLabs(cachedSettings.labs.value) : null}
              conflict={null}
              initialDraft={captureDraft ?? undefined}
              onDraftChange={setCaptureDraft}
              onCancel={closeCapture}
              onSubmit={async (payload) => {
                if (getSession() !== session || isSessionExpired(session) || verificationBlocksCapture) return false;
                setSavingOffline(true);
                try {
                  await candidateOutbox.enqueue(payload);
                  if (scopeKey) outboxChanges.publish(scopeKey);
                  if (getSession() === session) closeCapture();
                  return true;
                } finally {
                  if (isMounted()) setSavingOffline(false);
                }
              }}
            />
          ) : (
            <>
              {canCapture && !identityConfirmed ? (
                <button className="primary-button" type="button" onClick={() => setIdentityConfirmed(true)}>I am {accountName}</button>
              ) : canCapture ? (
                <button className="primary-button" type="button" onClick={() => setCaptureOpen(true)}>
                  {captureDraft ? "Resume draft" : "New Case"}
                </button>
              ) : null}
              {verifiedCandidate && verificationBlocksCapture ? (
                <button type="button" onClick={() => {
                  if (getSession() !== session || isSessionExpired(verifiedCandidate)) return;
                  closeCapture();
                  updateSession(verifiedCandidate);
                }}>
                  {changedToTester
                    ? hasCaptureDraft ? "Discard draft and open CaseProof" : "Open CaseProof"
                    : "Discard draft and open clinic desk"}
                </button>
              ) : null}
              {!verifiedCandidate ? <button type="button" onClick={() => void retryVerification.current?.()}>Retry verification</button> : null}
              <button type="button" onClick={requestSignOut}>{signOutLabel}</button>
            </>
          )}
        </AuthStatusPanel>
      );
    }
    return (
      <AuthStatusPanel subtitle="Checking access">
        <div className="auth-status-copy">Verifying staff session...</div>
        <button type="button" onClick={requestSignOut}>{signOutLabel}</button>
      </AuthStatusPanel>
    );
  }

  if (caseProofSyntheticTesterHostEnabled) {
    return <CaseProofTesterLoginPage onSignIn={startOidcSignIn} authError={authError} available={caseProofSyntheticVisionDemoEnabled} signOutStatus={signOutStatus} />;
  }
  return <LoginPage devAuthEnabled={devAuthEnabled} authMode={authMode} onOidcSignIn={startOidcSignIn} authError={authError} />;
}

const optionalSessionEndpoints = new Set<keyof ApiClient>([
  "listStaffLinks",
  "saveStaffLink",
  "listClinicSettings",
  "getClinicSetting",
  "saveClinicSetting",
  "listAuthoritativeDoctorContacts",
  "saveDoctorContact",
  "postImprovementEvents",
  "getImprovementConfig",
  "getImprovementSummary",
  "listCaseProofAccountScopes",
  "listCaseProofLabDirectoryEntries",
  "getCaseProofRuntimePosture",
  "getCaseProofSyntheticTrialLabRoute",
  "getCaseProofSyntheticTrialWorkspace",
  "getCaseProofPacketReadiness",
  "getCaseProofSyntheticVisionReadiness",
  "loadCaseProofSyntheticVisionAsset"
]);

function AppContent(props: AppContentProps) {
  const { session, status, signedInAt, restoredFromStorage, getSession, lockSession, signOut, updateSession } = useAuth();
  const [writesPaused, setWritesPaused] = useState(false);
  const writeStatusRevision = useRef(0);
  const reportWritesPaused = useCallback(() => {
    writeStatusRevision.current += 1;
    setWritesPaused(true);
  }, []);
  const readHealth = useCallback(async (api: ApiClient) => {
    const revision = ++writeStatusRevision.current;
    const result = await api.health();
    if (writeStatusRevision.current === revision && getSession() && result?.ok === true) {
      setWritesPaused(result.writesPaused === true);
    }
    return result;
  }, [getSession]);
  const [authError, setAuthError] = useState<string | null>(null);
  const [, setLocationVersion] = useState(0);
  const [outboxChanges] = useState(createCaseQueueChanges);
  const loseActiveSession = useRef<((session: Session, reason: SessionLockReason) => void) | null>(null);
  const optionalAuthChecks = useRef(new WeakSet<Session>());
  const heldDraft = useRef<HeldCaseDraft | null>(null);
  const [draftChoicePending, setDraftChoicePending] = useState(false);
  const parkResumedDraft = useCallback(() => setDraftChoicePending(true), []);
  const discardDeskDraft = useCallback(() => {
    heldDraft.current = null;
    setDraftChoicePending(false);
  }, []);
  const scopeKey = session ? clinicScopeKey(session, props.authMode) : null;
  const [observedQueueLock, setObservedQueueLock] = useState<{ scope: string; available: boolean }>();
  const queueLockAvailable = hasCaseQueueLock()
    ? (observedQueueLock?.scope === scopeKey ? observedQueueLock.available : undefined)
    : false;
  const onQueueLockChange = useCallback((available: boolean) => {
    if (scopeKey) setObservedQueueLock((prior) => prior?.scope === scopeKey && prior.available === available
      ? prior : { scope: scopeKey, available });
  }, [scopeKey]);
  const [caseOwnershipChoice, setCaseOwnershipChoice] = useState<{ scope: string; filter: CaseOwnershipFilter } | null>(null);
  const signedInDraftScope = status === "active" ? scopeKey : undefined;
  useEffect(() => {
    void sweepExpiredCaseDrafts(signedInDraftScope ?? undefined);
  }, [signedInDraftScope]);
  useLayoutEffect(() => {
    if (heldDraft.current?.scopeKey !== scopeKey) discardDeskDraft();
    else if (status === "locked" && heldDraft.current) parkResumedDraft();
  }, [discardDeskDraft, parkResumedDraft, scopeKey, status]);
  useEffect(() => {
    setCaseOwnershipChoice((choice) => choice?.scope === scopeKey ? choice : null);
    setObservedQueueLock((prior) => prior?.scope === scopeKey ? prior : undefined);
  }, [scopeKey]);
  const { providedApiClient, authMode, devAuthEnabled, oidcHandlers } = props;
  const isCallback = status !== "locked" && authMode === "oidc" && window.location.pathname === "/auth/callback";
  const clientFor = useCallback(
    (readSession: () => Session, onUnauthorized?: (session: Session, optionalEndpoint: boolean) => void) =>
      providedApiClient ??
      createApiClient({
        baseUrl: webConfig.apiBaseUrl.replace(/\/+$/, ""),
        getSession: readSession,
        onSessionExpired: onUnauthorized
          ? (expiredSession) => loseActiveSession.current?.(expiredSession, "deadline")
          : undefined,
        onUnauthorized,
        onStaffLinkInactive: onUnauthorized
          ? (rejected) => loseActiveSession.current?.(rejected, "staff-link-inactive")
          : undefined,
        onWritesPaused: onUnauthorized ? reportWritesPaused : undefined,
        devAuthEnabled,
        authMode
      }),
    [authMode, devAuthEnabled, providedApiClient, reportWritesPaused]
  );
  const verifySession = useCallback(async (nextSession: Session) => {
    const controller = new AbortController();
    let timer: number | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        const error = new Error("Session verification timed out.");
        reject(error);
        controller.abort(error);
      }, SESSION_VERIFICATION_TIMEOUT_MS);
    });
    try {
      const actor = await Promise.race([clientFor(() => nextSession).me({ signal: controller.signal }), timeout]);
      return verifiedSession(nextSession, actor);
    } finally {
      window.clearTimeout(timer);
    }
  }, [clientFor]);
  const handleUnauthorized = useCallback((rejected: Session, optionalEndpoint: boolean) => {
    if (getSession() !== rejected) return;
    if (!optionalEndpoint) {
      loseActiveSession.current?.(rejected, "backend-rejected");
      return;
    }

    // Optional features can reject a valid credential. Coalesce overlapping
    // failures while checking whether the backend still accepts this session.
    const checks = optionalAuthChecks.current;
    if (checks.has(rejected) || isSessionExpired(rejected)) return;
    checks.add(rejected);
    void verifySession(rejected).catch((error: unknown) => {
      if (isStaffLinkInactive(error)) {
        loseActiveSession.current?.(rejected, "staff-link-inactive");
      } else if (error instanceof ApiError && error.status === 401) {
        loseActiveSession.current?.(rejected, "backend-rejected");
      }
    }).finally(() => checks.delete(rejected));
  }, [getSession, verifySession]);

  const apiClient = useMemo(() => {
    if (status !== "active") return null;
    const readSession = () => {
      const current = getSession();
      if (!current?.backendVerified) throw new SessionExpiredError();
      return current;
    };
    if (!providedApiClient) return clientFor(readSession, handleUnauthorized);

    // Injected clients share the production client's request boundary.
    return new Proxy(providedApiClient, {
      get(target, key: keyof ApiClient) {
        const method = target[key];
        if (typeof method !== "function") return method;
        return async (...args: unknown[]) => {
          const current = readSession();
          if (isSessionExpired(current)) {
            loseActiveSession.current?.(current, "deadline");
            throw new SessionExpiredError();
          }
          try {
            return await Reflect.apply(method, target, args);
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) handleUnauthorized(current, optionalSessionEndpoints.has(key));
            if (isStaffLinkInactive(error)) loseActiveSession.current?.(current, "staff-link-inactive");
            if (isWritesPaused(error)) reportWritesPaused();
            throw error;
          }
        };
      }
    });
  }, [clientFor, getSession, handleUnauthorized, providedApiClient, reportWritesPaused, status]);

  useLayoutEffect(() => {
    if (!session || status === "locked" || isCallback) return;
    if (session.backendVerified) setAuthError(null);

    const activeSession = session;
    const scopeKey = clinicScopeKey(activeSession, authMode);
    let timer: number | undefined;
    let unsubscribeRenewal: (() => void) | undefined;
    let stopped = false;
    let latestRenewal = 0;

    function stopWatchingSession() {
      stopped = true;
      loseActiveSession.current = null;
      window.clearTimeout(timer);
      window.removeEventListener("focus", checkExpiry);
      document.removeEventListener("visibilitychange", checkExpiry);
      unsubscribeRenewal?.();
    }

    function endSession(reason: SessionLockReason) {
      if (stopped || getSession() !== activeSession) return;
      stopWatchingSession();
      lockSession(activeSession, reason);
      setAuthError(reason === "backend-rejected" ? "Your session is no longer authorized. Sign in again." : null);
    }

    function checkExpiry() {
      if (stopped || activeSession.expiresAt == null) return;
      window.clearTimeout(timer);
      // Recompute from the wall clock after sleep and after each capped timeout.
      const remaining = activeSession.expiresAt * 1000 - Date.now();
      if (remaining <= 0) {
        endSession("deadline");
        return;
      }
      timer = window.setTimeout(checkExpiry, Math.min(remaining, MAX_TIMEOUT_MS));
    }

    function renewSession({ accessToken, expiresAt }: OidcLoginResult) {
      if (stopped || getSession() !== activeSession) return;
      if (!accessToken || expiresAt == null || !Number.isFinite(expiresAt) || isSessionExpired(activeSession)) {
        endSession(isSessionExpired(activeSession) ? "deadline" : "oidc-session-lost");
        return;
      }
      if (accessToken === activeSession.accessToken && expiresAt === activeSession.expiresAt) return;

      const renewal = ++latestRenewal;
      const isCurrent = () => !stopped && renewal === latestRenewal && getSession() === activeSession;
      const attemptVerification = () => {
        void verifySession({ ...activeSession, accessToken, expiresAt, backendVerified: false }).then(
          (verified) => {
            if (!isCurrent()) return;
            if (
              verified.authMode !== "oidc" || clinicScopeKey(verified, authMode) !== scopeKey ||
              (verified.role === "caseproof_tester") !== (activeSession.role === "caseproof_tester")
            ) {
              endSession("different-account");
              return;
            }
            if (isSessionExpired(activeSession) || isSessionExpired(verified)) {
              endSession(isSessionExpired(activeSession) ? "deadline" : "oidc-session-lost");
              return;
            }
            updateSession(verified);
          },
          (error: unknown) => {
            if (!isCurrent()) return;
            if (isStaffLinkInactive(error)) {
              endSession("staff-link-inactive");
              return;
            }
            if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
              endSession("backend-rejected");
              return;
            }
            // A slow, unreachable or failing backend is not a rejection. Keep the current
            // verified session (checkExpiry still ends it at its own expiry) and retry.
            if (!isSessionExpired(activeSession)) {
              window.setTimeout(() => { if (isCurrent() && !isSessionExpired(activeSession)) attemptVerification(); }, RENEWAL_VERIFICATION_RETRY_MS);
            }
          }
        );
      };
      attemptVerification();
    }

    loseActiveSession.current = (requestSession, reason) => {
      // A late response from a replaced credential cannot lock the current desk.
      if (requestSession === activeSession) endSession(reason);
    };
    if (activeSession.expiresAt != null) {
      window.addEventListener("focus", checkExpiry);
      document.addEventListener("visibilitychange", checkExpiry);
      checkExpiry();
    }
    if (!stopped && authMode === "oidc" && activeSession.authMode === "oidc" &&
      activeSession.backendVerified && activeSession.accessToken) {
      unsubscribeRenewal = oidcHandlers.subscribeToRenewal?.(activeSession.accessToken, renewSession, endSession);
    }
    return stopWatchingSession;
  }, [authMode, getSession, isCallback, lockSession, oidcHandlers, session, status, updateSession, verifySession]);

  const trackDeskIdle = !isCallback && (status === "active" || status === "restoring") &&
    session?.role !== "caseproof_tester";
  useLayoutEffect(() => {
    if (!trackDeskIdle || !scopeKey) return;
    return watchIdleLock(scopeKey, signedInAt, webConfig.idleLockMinutes * 60_000, () => {
      const current = getSession();
      if (current) loseActiveSession.current?.(current, "idle");
    }, restoredFromStorage);
  }, [getSession, restoredFromStorage, scopeKey, signedInAt, trackDeskIdle]);

  useEffect(() => {
    const handlePopState = () => setLocationVersion((value) => value + 1);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (window.location.pathname === "/auth/callback") return;
    const currentPath = window.location.pathname + window.location.search;
    const expectedPath = pathForRoute(routeFromLocation(window.location.pathname, window.location.search));
    if (currentPath !== expectedPath) window.history.replaceState({}, "", expectedPath);
  }, []);

  const deskDraft = heldDraft.current?.scopeKey === scopeKey ? heldDraft.current : null;
  useDirtyFormReloadGuard(draftChoicePending && deskDraft !== null && status === "active");

  if (!session || !scopeKey || !apiClient || isSessionExpired(session) || isCallback) {
    return (
      <ClinicAccess
        key={session ? clinicScopeKey(session, authMode) : "signed-out"}
        {...props}
        isCallback={isCallback}
        authError={authError}
        setAuthError={setAuthError}
        verifySession={verifySession}
        hasDeskDraft={deskDraft !== null}
        discardDeskDraft={discardDeskDraft}
        queueLockAvailable={queueLockAvailable}
        outboxChanges={outboxChanges}
      />
    );
  }

  if (draftChoicePending && deskDraft) {
    const canResume = roleAllows(session.role, "operator");
    return (
      <AuthStatusPanel subtitle="Your unsaved edit" showLogo={false}>
        {canResume ? (
          <button className="primary-button" type="button" onClick={() => {
            if (getSession() !== session || isSessionExpired(session)) return;
            if (deskDraft.path !== window.location.pathname + window.location.search) {
              window.history.pushState({}, "", deskDraft.path);
            }
            setDraftChoicePending(false);
          }}>Resume your unsaved edit</button>
        ) : <p>Editing requires case capture permission.</p>}
        <button type="button" onClick={() => {
          void openCaseDraftStore(scopeKey).discard(caseDraftKey(deskDraft.existing?.record.id));
          discardDeskDraft();
        }}>Discard</button>
        <button type="button" onClick={() => void confirmSignOut(true, openOutbox(scopeKey), 0, () => {
          const current = getSession();
          return current !== null && clinicScopeKey(current, authMode) === scopeKey;
        }, signOut, scopeKey, queueLockAvailable)}>Sign out</button>
      </AuthStatusPanel>
    );
  }

  // The outbox and the tree use the same verified backend/account identity.
  // Signing out unmounts the tree, including when the same account signs back in.
  if (session.role === "caseproof_tester") {
    // Reuse the renewal-stable clinic client so a verified same-account renewal keeps the
    // tester's in-progress review (the workbench resets when its client identity changes).
    return <CaseProofTesterContent key={scopeKey} {...props} providedApiClient={apiClient ?? props.providedApiClient} />;
  }
  return (
    <ClinicAppContent
      key={scopeKey}
      scopeKey={scopeKey}
      caseOwnershipFilter={session.linkedDoctor
        ? (caseOwnershipChoice?.scope === scopeKey ? caseOwnershipChoice.filter : "my")
        : "all"}
      onCaseOwnershipFilterChange={(filter) => setCaseOwnershipChoice({ scope: scopeKey, filter })}
      authMode={authMode}
      session={session}
      apiClient={apiClient}
      readHealth={readHealth}
      writesPaused={writesPaused}
      outboxChanges={outboxChanges}
      queueLockAvailable={queueLockAvailable}
      onQueueLockChange={onQueueLockChange}
      heldDraft={heldDraft}
      onParkResumedDraft={parkResumedDraft}
      caseProofBrowserDemoEnabled={props.caseProofBrowserDemoEnabled}
      caseProofSyntheticVisionDemoEnabled={props.caseProofSyntheticVisionDemoEnabled}
    />
  );
}

function OidcCallbackPage({
  oidcHandlers,
  verifySession,
  login,
  onReturnToSignIn
}: {
  oidcHandlers: OidcHandlers;
  verifySession: (session: Session) => Promise<Session>;
  login: (session: Session) => void;
  onReturnToSignIn: (message: string) => void;
}) {
  const [status, setStatus] = useState<"pending" | "failed" | "forwarded">("pending");
  const [inactiveSession, setInactiveSession] = useState<Session | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const completionPromise = useRef<Promise<{
    session: Session;
    reauthentication: OidcLoginResult["reauthentication"];
    inactive?: true;
  } | undefined> | null>(null);

  useLayoutEffect(() => {
    let active = true;
    if (!completionPromise.current) {
      const callback = oidcHandlers.completeCallback?.() ?? oidcHandlers.completeSignIn();
      completionPromise.current = callback.then(async (result) => {
        if (!result) return;
        const candidate: Session = {
          userId: result.userId,
          role: "viewer",
          authMode: "oidc",
          accessToken: result.accessToken,
          email: result.email,
          oidcLoginHint: result.loginHint,
          expiresAt: result.expiresAt,
          oidcIdentity: result.identity,
          backendVerified: false
        };
        try {
          return { session: await verifySession(candidate), reauthentication: result.reauthentication };
        } catch (error) {
          if (!isStaffLinkInactive(error)) throw error;
          return { session: candidate, reauthentication: result.reauthentication, inactive: true };
        }
      });
    }

    void completionPromise.current
      .then((result) => {
        if (!active) {
          return;
        }
        if (!result) {
          setStatus("forwarded");
          return;
        }
        const { session, reauthentication } = result;
        if (result.inactive) {
          setInactiveSession(session);
          return;
        }
        if (isSessionExpired(session) || (!reauthentication && pendingReauthentication())) {
          setStatus("failed");
          return;
        }
        const returnPath = reauthentication ? "/" : window.sessionStorage.getItem(AUTH_RETURN_PATH_KEY) || "/";
        window.sessionStorage.removeItem(AUTH_RETURN_PATH_KEY);
        window.history.replaceState({}, "", returnPath);
        login(session);
        if (reauthentication) completeReauthentication(reauthentication);
        window.dispatchEvent(new PopStateEvent("popstate"));
      })
      .catch(() => {
        if (active) {
          setStatus("failed");
        }
      });
    return () => {
      active = false;
    };
  }, [login, oidcHandlers, verifySession]);

  if (inactiveSession) {
    return <StaffAccessTurnedOff signingOut={signingOut} onSignOut={() => {
      setSigningOut(true);
      window.sessionStorage.removeItem(AUTH_RETURN_PATH_KEY);
      void oidcHandlers.signOut({ session: inactiveSession, endProviderSession: true }).then(
        () => onReturnToSignIn(""),
        () => onReturnToSignIn("The identity provider could not complete sign-out.")
      );
    }} />;
  }

  if (status === "forwarded") return null;

  if (status === "failed") {
    return (
      <AuthStatusPanel subtitle="Staff sign-in">
        <div className="callback-recovery">
          <strong>Sign-in callback could not be verified.</strong>
          <span>Return to sign in and try again.</span>
          <button
            className="primary-button"
            onClick={() => onReturnToSignIn("Sign-in callback could not be verified. Try again.")}
          >
            Return to sign in
          </button>
        </div>
      </AuthStatusPanel>
    );
  }

  return (
    <AuthStatusPanel subtitle="Staff sign-in">
      <div className="auth-status-copy">Completing sign-in...</div>
    </AuthStatusPanel>
  );
}

export default function App({
  apiClient,
  initialSession,
  authOptions = {},
  caseProofBrowserDemoEnabled = webConfig.caseProofBrowserDemoEnabled,
  caseProofSyntheticVisionDemoEnabled = webConfig.caseProofSyntheticVisionDemoEnabled,
  caseProofSyntheticTesterHostEnabled = webConfig.caseProofSyntheticTesterHostEnabled
}: {
  apiClient?: ApiClient;
  initialSession?: Session | null;
  authOptions?: AppAuthOptions;
  caseProofBrowserDemoEnabled?: boolean;
  caseProofSyntheticVisionDemoEnabled?: boolean;
  caseProofSyntheticTesterHostEnabled?: boolean;
}) {
  const authMode = authOptions.authMode ?? webConfig.authMode;
  const devAuthEnabled = authMode === "oidc" ? false : (authOptions.devAuthEnabled ?? webConfig.devAuthEnabled);
  const oidcHandlers = authOptions.oidcHandlers ?? defaultOidcHandlers;

  return (
    <AuthProvider
      initialSession={initialSession}
      authMode={authMode}
      onOidcLogout={oidcHandlers.signOut}
      onOidcClearStoredUser={oidcHandlers.clearStoredUser}
    >
      <AppContent
        providedApiClient={apiClient}
        authMode={authMode}
        devAuthEnabled={devAuthEnabled}
        oidcHandlers={oidcHandlers}
        caseProofBrowserDemoEnabled={caseProofBrowserDemoEnabled}
        caseProofSyntheticVisionDemoEnabled={caseProofSyntheticVisionDemoEnabled}
        caseProofSyntheticTesterHostEnabled={caseProofSyntheticTesterHostEnabled}
      />
    </AuthProvider>
  );
}
