import {
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS
} from "../types";
import type {
  AuditEvent,
  AuthenticatedActor,
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofRuntimePosture,
  CaseProofSyntheticTrialInvitePreviewContract,
  CaseProofSyntheticTrialWorkspace,
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialOnboardingStepId,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReportBackChoices,
  CaseProofSyntheticTrialReviewCheckpointId,
  CaseProofSyntheticTrialReviewProgress,
  CDLCaseSyncEnvelope,
  DoctorContactEnvelope,
  ExtractCasePayload,
  ExtractResponse,
  HealthResponse,
  IPhoneDashboardSnapshot,
  CreateIPhoneImportSessionResponse,
  IPhoneBackupImportSummary,
  IPhoneImportSession,
  OperationalAssetEnvelope,
  PatientEnvelope,
  PendingReviewProjection,
  Session,
  TaskItemEnvelope,
  WebAuthMode
} from "../types";

export interface ApiClient {
  health(): Promise<HealthResponse>;
  me(): Promise<AuthenticatedActor>;
  listCases(): Promise<CDLCaseSyncEnvelope[]>;
  getCase(id: string): Promise<CDLCaseSyncEnvelope>;
  createCase(payload: CDLCaseSyncEnvelope): Promise<CDLCaseSyncEnvelope>;
  updateCase(id: string, payload: CDLCaseSyncEnvelope): Promise<CDLCaseSyncEnvelope>;
  deleteCase(id: string): Promise<CDLCaseSyncEnvelope>;
  syncSince(since?: string): Promise<CDLCaseSyncEnvelope[]>;
  auditForCase(id: string): Promise<AuditEvent[]>;
  listSyncConflictAudit(): Promise<AuditEvent[]>;
  getIphoneDashboardSnapshot(): Promise<IPhoneDashboardSnapshot | null>;
  listDoctorContacts(): Promise<DoctorContactEnvelope[] | null>;
  listPendingReviews(): Promise<PendingReviewProjection[] | null>;
  listPatients(): Promise<PatientEnvelope[] | null>;
  createPatient(payload: PatientEnvelope): Promise<PatientEnvelope | null>;
  updatePatient(stableId: string, payload: PatientEnvelope): Promise<PatientEnvelope | null>;
  deletePatient(stableId: string): Promise<PatientEnvelope | null>;
  listTaskItems(): Promise<TaskItemEnvelope[] | null>;
  createTaskItem(payload: TaskItemEnvelope): Promise<TaskItemEnvelope | null>;
  updateTaskItem(stableId: string, payload: TaskItemEnvelope): Promise<TaskItemEnvelope | null>;
  deleteTaskItem(stableId: string): Promise<TaskItemEnvelope | null>;
  listOperationalAssets(): Promise<OperationalAssetEnvelope[] | null>;
  listCaseProofAccountScopes(): Promise<CaseProofAccountScope[] | null>;
  listCaseProofLabDirectoryEntries(): Promise<CaseProofLabDirectoryEntry[] | null>;
  getCaseProofRuntimePosture(): Promise<CaseProofRuntimePosture>;
  getCaseProofSyntheticTrialWorkspace(): Promise<{
    available: boolean;
    workspace: CaseProofSyntheticTrialWorkspace | null;
  }>;
  getCaseProofSyntheticTrialInvitePreview?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    preview: CaseProofSyntheticTrialInvitePreviewContract | null;
  }>;
  createCaseProofSyntheticTrialWorkspace(): Promise<{
    workspace: CaseProofSyntheticTrialWorkspace;
    created: boolean;
  }>;
  resetCaseProofSyntheticTrialWorkspace(workspaceId: string): Promise<void>;
  getCaseProofSyntheticTrialCaseSummaries?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    summaries: readonly CaseProofSyntheticTrialCaseSummary[];
  }>;
  getCaseProofSyntheticTrialOnboardingProgress?(): Promise<{
    available: boolean;
    progress: CaseProofSyntheticTrialOnboardingProgress | null;
  }>;
  saveCaseProofSyntheticTrialOnboardingProgress?(
    completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[],
    expectedProgress: CaseProofSyntheticTrialOnboardingProgress
  ): Promise<CaseProofSyntheticTrialOnboardingProgress>;
  getCaseProofSyntheticTrialReportBack?(): Promise<{
    available: boolean;
    reportBack: CaseProofSyntheticTrialReportBack | null;
  }>;
  saveCaseProofSyntheticTrialReportBack?(
    choices: CaseProofSyntheticTrialReportBackChoices,
    expectedReportBack: CaseProofSyntheticTrialReportBack
  ): Promise<CaseProofSyntheticTrialReportBack>;
  getCaseProofSyntheticTrialReviewProgress?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    progress: readonly CaseProofSyntheticTrialReviewProgress[];
  }>;
  saveCaseProofSyntheticTrialReviewProgress?(
    completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[],
    expectedProgress: CaseProofSyntheticTrialReviewProgress
  ): Promise<CaseProofSyntheticTrialReviewProgress>;
  exportBackendData(): Promise<BackendExportDocument>;
  dryRunIphoneBackup(payload: unknown | FormData): Promise<IPhoneBackupImportSummary>;
  commitIphoneBackup(payload: unknown | FormData): Promise<IPhoneBackupImportSummary>;
  createIphoneImportSession(): Promise<CreateIPhoneImportSessionResponse>;
  getIphoneImportSession(id: string): Promise<IPhoneImportSession>;
  cancelIphoneImportSession(id: string): Promise<IPhoneImportSession>;
  /**
   * Extract case fields from an image via the AI proxy.
   * Returns null when the feature is disabled (404) or the caller lacks access (403).
   */
  extractCaseFields(payload: ExtractCasePayload): Promise<ExtractResponse | null>;
  /**
   * Probe whether the AI extract endpoint is available for this session.
   *
   * Strategy: POST an intentionally empty/invalid body to /v1/ai/extract-case.
   *   - 404 => route not registered => feature disabled => false
   *   - 403 => route exists but caller lacks permission => disabled => false
   *   - 400 => route exists and rejected the bad body => AVAILABLE => true
   *   - 2xx or any other status => treat as available => true
   * This avoids wasting an actual image upload just to probe availability.
   */
  aiExtractAvailable(): Promise<boolean>;
}

export interface BackendExportDocument {
  exportedAt: string;
  contractVersion: 1;
  counts: {
    cdlCases: number;
    doctorContacts: number;
    pendingReviews: number;
    patients: number;
    taskItems: number;
    operationalAssets: number;
  };
  cdlCases: unknown[];
  dashboardSnapshot: unknown | null;
  doctorContacts: unknown[];
  pendingReviews: unknown[];
  patients: unknown[];
  taskItems: unknown[];
  operationalAssets: unknown[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown
  ) {
    super(`API request failed with status ${status}`);
  }
}

export interface CreateApiClientOptions {
  baseUrl: string;
  getSession: () => Session | null;
  devAuthEnabled: boolean;
  authMode: WebAuthMode;
}

function authHeaders(session: Session | null, devAuthEnabled: boolean, authMode: WebAuthMode): HeadersInit {
  if (!session) {
    return {};
  }
  if (authMode === "oidc") {
    return {
      Authorization: session.accessToken ? `Bearer ${session.accessToken}` : ""
    };
  }
  if (devAuthEnabled) {
    return {
      "X-Dev-User": session.userId,
      "X-Dev-Role": session.role
    };
  }
  return {
    Authorization: session.apiToken ? `Bearer ${session.apiToken}` : ""
  };
}

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function listEnvelopeValue<T>(body: ({ data?: T[] } & Record<string, unknown>) | T[], key: string): T[] {
  if (Array.isArray(body)) {
    return body;
  }
  const keyedValue = body[key];
  if (Array.isArray(keyedValue)) {
    return keyedValue as T[];
  }
  return Array.isArray(body.data) ? body.data : [];
}

function parseCaseProofLabDirectoryEntry(value: unknown): CaseProofLabDirectoryEntry | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const source = value as Record<string, unknown>;
  const {
    id,
    entryKind,
    displayName,
    connectionStatus,
    caseProofVerificationStatus,
    manualPacketAllowed,
    seamlessExchangeEligible,
    synthetic
  } = source;
  if (
    typeof id !== "string" ||
    typeof entryKind !== "string" ||
    typeof displayName !== "string" ||
    typeof connectionStatus !== "string" ||
    typeof caseProofVerificationStatus !== "string" ||
    typeof manualPacketAllowed !== "boolean" ||
    typeof seamlessExchangeEligible !== "boolean" ||
    typeof synthetic !== "boolean"
  ) {
    return null;
  }
  return {
    id,
    entryKind,
    displayName,
    connectionStatus,
    caseProofVerificationStatus,
    manualPacketAllowed,
    seamlessExchangeEligible,
    synthetic
  };
}

function parseCaseProofRuntimePosture(value: unknown): CaseProofRuntimePosture {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed CaseProof runtime posture response");
  }

  const source = value as Record<string, unknown>;
  const auth = source.auth;
  const gates = source.gates;
  const actions = source.actions;
  if (
    source.contractVersion !== 1 ||
    !["local_development", "test", "synthetic_staging", "production_closed"].includes(
      source.environment as string
    ) ||
    !["local_configuration", "synthetic_only", "production_closed"].includes(source.dataBoundary as string) ||
    typeof auth !== "object" ||
    auth === null ||
    Array.isArray(auth) ||
    !["dev", "token", "oidc"].includes((auth as Record<string, unknown>).mode as string) ||
    !["verified", "not_configured", "not_applicable"].includes(
      (auth as Record<string, unknown>).mfa as string
    ) ||
    typeof gates !== "object" ||
    gates === null ||
    Array.isArray(gates) ||
    typeof (gates as Record<string, unknown>).accountsEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).labDirectoryEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).externalExchangeEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).syntheticTrialWorkspaceEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).syntheticCaseSummariesEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).syntheticTrialReviewProgressEnabled !== "boolean" ||
    (gates as Record<string, unknown>).productionEnabled !== false ||
    typeof actions !== "object" ||
    actions === null ||
    Array.isArray(actions) ||
    typeof (actions as Record<string, unknown>).workspaceResetAvailable !== "boolean" ||
    (actions as Record<string, unknown>).sendingAvailable !== false ||
    (actions as Record<string, unknown>).uploadsAvailable !== false ||
    (actions as Record<string, unknown>).aiAvailable !== false
  ) {
    throw new Error("Malformed CaseProof runtime posture response");
  }

  const typedAuth = auth as CaseProofRuntimePosture["auth"];
  const typedGates = gates as CaseProofRuntimePosture["gates"];
  const typedActions = actions as CaseProofRuntimePosture["actions"];
  return {
    contractVersion: 1,
    environment: source.environment as CaseProofRuntimePosture["environment"],
    dataBoundary: source.dataBoundary as CaseProofRuntimePosture["dataBoundary"],
    auth: {
      mode: typedAuth.mode,
      mfa: typedAuth.mfa
    },
    gates: {
      accountsEnabled: typedGates.accountsEnabled,
      labDirectoryEnabled: typedGates.labDirectoryEnabled,
      externalExchangeEnabled: typedGates.externalExchangeEnabled,
      syntheticTrialWorkspaceEnabled: typedGates.syntheticTrialWorkspaceEnabled,
      syntheticCaseSummariesEnabled: typedGates.syntheticCaseSummariesEnabled,
      syntheticTrialReviewProgressEnabled: typedGates.syntheticTrialReviewProgressEnabled,
      productionEnabled: false
    },
    actions: {
      workspaceResetAvailable: typedActions.workspaceResetAvailable,
      sendingAvailable: false,
      uploadsAvailable: false,
      aiAvailable: false
    }
  };
}

function parseCaseProofSyntheticTrialWorkspace(value: unknown): CaseProofSyntheticTrialWorkspace {
  if (typeof value !== "object" || value === null) {
    throw new Error("Malformed synthetic trial workspace response");
  }
  const source = value as Record<string, unknown>;
  if (
    typeof source.workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(source.workspaceId) ||
    source.accountKind !== "demo" ||
    source.environment !== "demo" ||
    source.synthetic !== true ||
    source.membershipRole !== "owner"
  ) {
    throw new Error("Malformed synthetic trial workspace response");
  }
  return {
    workspaceId: source.workspaceId,
    accountKind: "demo",
    environment: "demo",
    synthetic: true,
    membershipRole: "owner"
  };
}

function parseCaseProofSyntheticTrialCaseSummary(value: unknown): CaseProofSyntheticTrialCaseSummary {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial case summary response");
  }
  const source = value as Record<string, unknown>;
  if (
    Object.keys(source).length !== 7 ||
    typeof source.summaryId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(source.summaryId) ||
    typeof source.displayOrder !== "number" ||
    !Number.isSafeInteger(source.displayOrder) ||
    source.displayOrder < 1 ||
    source.displayOrder > 3 ||
    typeof source.summaryLabel !== "string" ||
    source.summaryLabel.trim() !== source.summaryLabel ||
    source.summaryLabel.length < 1 ||
    source.summaryLabel.length > 120 ||
    typeof source.caseType !== "string" ||
    source.caseType.trim() !== source.caseType ||
    source.caseType.length < 1 ||
    source.caseType.length > 80 ||
    !["needs_review", "ready", "completed"].includes(String(source.workflowStatus)) ||
    !["routine", "urgent", "rush"].includes(String(source.priority)) ||
    !["missing_information", "ready_for_review", "reference_complete"].includes(
      String(source.readinessStatus)
    ) ||
    !(
      (source.workflowStatus === "needs_review" && source.readinessStatus === "missing_information") ||
      (source.workflowStatus === "ready" && source.readinessStatus === "ready_for_review") ||
      (source.workflowStatus === "completed" && source.readinessStatus === "reference_complete")
    )
  ) {
    throw new Error("Malformed synthetic trial case summary response");
  }
  return {
    summaryId: source.summaryId,
    displayOrder: source.displayOrder,
    summaryLabel: source.summaryLabel,
    caseType: source.caseType,
    workflowStatus: source.workflowStatus as CaseProofSyntheticTrialCaseSummary["workflowStatus"],
    priority: source.priority as CaseProofSyntheticTrialCaseSummary["priority"],
    readinessStatus: source.readinessStatus as CaseProofSyntheticTrialCaseSummary["readinessStatus"]
  };
}

function parseCaseProofSyntheticTrialInvitePreviewContract(
  value: unknown
): CaseProofSyntheticTrialInvitePreviewContract {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial invite preview response");
  }

  const source = value as Record<string, unknown>;
  const expectedKeys = [
    "contractVersion",
    "mode",
    "scope",
    "ownerReview",
    "landing",
    "recipientAccess",
    "delivery",
    "workspaceProvisioning",
    "externalSharing",
    "production",
    "phi",
    "uploads",
    "exchange",
    "aiRuntime"
  ];
  if (
    Object.keys(source).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(source, key)) ||
    source.contractVersion !== 1 ||
    source.mode !== "internal_synthetic_invite_simulation" ||
    source.scope !== "current_actor_workspace" ||
    source.ownerReview !== "required" ||
    source.landing !== "caseproof_trial_start" ||
    source.recipientAccess !== "none" ||
    source.delivery !== "disabled" ||
    source.workspaceProvisioning !== "not_provisioned" ||
    source.externalSharing !== "disabled" ||
    source.production !== "closed" ||
    source.phi !== "excluded" ||
    source.uploads !== "excluded" ||
    source.exchange !== "excluded" ||
    source.aiRuntime !== "excluded"
  ) {
    throw new Error("Malformed synthetic trial invite preview response");
  }

  return {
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
}

function parseCaseProofSyntheticTrialOnboardingProgress(
  value: unknown
): CaseProofSyntheticTrialOnboardingProgress {
  if (typeof value !== "object" || value === null) {
    throw new Error("Malformed synthetic trial onboarding progress response");
  }
  const source = value as Record<string, unknown>;
  if (
    typeof source.workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(source.workspaceId) ||
    !Array.isArray(source.completedStepIds) ||
    typeof source.revision !== "number" ||
    !Number.isSafeInteger(source.revision) ||
    source.revision < 0
  ) {
    throw new Error("Malformed synthetic trial onboarding progress response");
  }
  const completedStepIds = source.completedStepIds;
  if (
    !completedStepIds.every(
      (stepId) =>
        typeof stepId === "string" &&
        (CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS as readonly string[]).includes(stepId)
    ) ||
    new Set(completedStepIds).size !== completedStepIds.length
  ) {
    throw new Error("Malformed synthetic trial onboarding progress response");
  }
  return {
    workspaceId: source.workspaceId,
    completedStepIds: CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.filter((stepId) =>
      completedStepIds.includes(stepId)
    ),
    revision: source.revision
  };
}

function parseCaseProofSyntheticTrialReportBack(value: unknown): CaseProofSyntheticTrialReportBack {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial report-back response");
  }
  const source = value as Record<string, unknown>;
  const choiceKeys = [
    "workflowClarity",
    "packetEvidenceClarity",
    "missingInformationClarity",
    "routeOwnerClarity",
    "trialReadoutClarity"
  ] as const;
  if (
    typeof source.workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(source.workspaceId) ||
    typeof source.revision !== "number" ||
    !Number.isSafeInteger(source.revision) ||
    source.revision < 0 ||
    choiceKeys.some(
      (key) =>
        typeof source[key] !== "string" ||
        !CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES.includes(
          source[key] as CaseProofSyntheticTrialReportBack[typeof key]
        )
    )
  ) {
    throw new Error("Malformed synthetic trial report-back response");
  }
  return {
    workspaceId: source.workspaceId,
    workflowClarity: source.workflowClarity as CaseProofSyntheticTrialReportBack["workflowClarity"],
    packetEvidenceClarity: source.packetEvidenceClarity as CaseProofSyntheticTrialReportBack["packetEvidenceClarity"],
    missingInformationClarity:
      source.missingInformationClarity as CaseProofSyntheticTrialReportBack["missingInformationClarity"],
    routeOwnerClarity: source.routeOwnerClarity as CaseProofSyntheticTrialReportBack["routeOwnerClarity"],
    trialReadoutClarity: source.trialReadoutClarity as CaseProofSyntheticTrialReportBack["trialReadoutClarity"],
    revision: source.revision
  };
}

function parseCaseProofSyntheticTrialReviewProgress(
  value: unknown
): CaseProofSyntheticTrialReviewProgress {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial review progress response");
  }
  const source = value as Record<string, unknown>;
  if (
    Object.keys(source).length !== 5 ||
    typeof source.workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(source.workspaceId) ||
    typeof source.summaryId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(source.summaryId) ||
    typeof source.displayOrder !== "number" ||
    !Number.isSafeInteger(source.displayOrder) ||
    source.displayOrder < 1 ||
    source.displayOrder > 3 ||
    !Array.isArray(source.completedCheckpointIds) ||
    source.completedCheckpointIds.some(
      (checkpointId) =>
        typeof checkpointId !== "string" ||
        !CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.includes(
          checkpointId as CaseProofSyntheticTrialReviewCheckpointId
        )
    ) ||
    new Set(source.completedCheckpointIds).size !== source.completedCheckpointIds.length ||
    typeof source.revision !== "number" ||
    !Number.isSafeInteger(source.revision) ||
    source.revision < 0
  ) {
    throw new Error("Malformed synthetic trial review progress response");
  }
  const completed = new Set(source.completedCheckpointIds as string[]);
  return {
    workspaceId: source.workspaceId,
    summaryId: source.summaryId,
    displayOrder: source.displayOrder,
    completedCheckpointIds: CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.filter(
      (checkpointId) => completed.has(checkpointId)
    ),
    revision: source.revision
  };
}

export function createApiClient({ baseUrl, getSession, devAuthEnabled, authMode }: CreateApiClientOptions): ApiClient {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body && !isFormData(init.body)) {
      headers.set("Content-Type", "application/json");
    }
    for (const [key, value] of Object.entries(authHeaders(getSession(), devAuthEnabled, authMode))) {
      if (value) {
        headers.set(key, value);
      }
    }

    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials: "omit"
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new ApiError(response.status, body);
    }
    return body as T;
  }

  return {
    health: () => request<HealthResponse>("/health"),
    me: () => request<AuthenticatedActor>("/v1/me"),
    listCases: async () => (await request<{ data: CDLCaseSyncEnvelope[] }>("/v1/cdl-cases")).data,
    getCase: (id) => request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${id}`),
    createCase: (payload) =>
      request<CDLCaseSyncEnvelope>("/v1/cdl-cases", {
        method: "POST",
        body: JSON.stringify(payload)
      }),
    updateCase: (id, payload) =>
      request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      }),
    deleteCase: (id) => request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${id}`, { method: "DELETE" }),
    syncSince: async (since) =>
      (await request<{ data: CDLCaseSyncEnvelope[] }>(`/v1/sync/cdl-cases${since ? `?since=${encodeURIComponent(since)}` : ""}`))
        .data,
    auditForCase: async (id) =>
      (await request<{ data: AuditEvent[] }>(`/v1/audit/cdl-cases/${id}`)).data,
    listSyncConflictAudit: async () =>
      (await request<{ data: AuditEvent[] }>("/v1/audit/cdl-cases?limit=50")).data,
    getIphoneDashboardSnapshot: async () => {
      try {
        return (await request<{ snapshot: IPhoneDashboardSnapshot | null }>("/v1/sync/iphone-dashboard")).snapshot;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listDoctorContacts: async () => {
      try {
        const body = await request<{ data?: DoctorContactEnvelope[]; doctorContacts?: DoctorContactEnvelope[] }>(
          "/v1/sync/doctor-contacts"
        );
        return listEnvelopeValue<DoctorContactEnvelope>(body, "doctorContacts");
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listPendingReviews: async () => {
      try {
        const body = await request<{ data?: PendingReviewProjection[]; pendingReviews?: PendingReviewProjection[] }>(
          "/v1/sync/pending-reviews"
        );
        return listEnvelopeValue<PendingReviewProjection>(body, "pendingReviews");
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listPatients: async () => {
      try {
        const body = await request<{ data?: PatientEnvelope[]; patients?: PatientEnvelope[] }>("/v1/sync/patients");
        return listEnvelopeValue<PatientEnvelope>(body, "patients");
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    createPatient: async (payload) => {
      try {
        return await request<PatientEnvelope>("/v1/sync/patients", {
          method: "POST",
          body: JSON.stringify(payload)
        });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    updatePatient: async (stableId, payload) => {
      try {
        return await request<PatientEnvelope>(`/v1/sync/patients/${stableId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    deletePatient: async (stableId) => {
      try {
        return await request<PatientEnvelope>(`/v1/sync/patients/${stableId}`, { method: "DELETE" });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listTaskItems: async () => {
      try {
        const body = await request<{ data?: TaskItemEnvelope[]; taskItems?: TaskItemEnvelope[] }>("/v1/sync/task-items");
        return listEnvelopeValue<TaskItemEnvelope>(body, "taskItems");
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    createTaskItem: async (payload) => {
      try {
        return await request<TaskItemEnvelope>("/v1/sync/task-items", {
          method: "POST",
          body: JSON.stringify(payload)
        });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    updateTaskItem: async (stableId, payload) => {
      try {
        return await request<TaskItemEnvelope>(`/v1/sync/task-items/${stableId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    deleteTaskItem: async (stableId) => {
      try {
        return await request<TaskItemEnvelope>(`/v1/sync/task-items/${stableId}`, { method: "DELETE" });
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listOperationalAssets: async () => {
      try {
        const body = await request<{ data?: OperationalAssetEnvelope[]; operationalAssets?: OperationalAssetEnvelope[] }>(
          "/v1/sync/operational-assets"
        );
        return listEnvelopeValue<OperationalAssetEnvelope>(body, "operationalAssets");
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listCaseProofAccountScopes: async () => {
      try {
        return (await request<{ scopes: CaseProofAccountScope[] }>("/v1/caseproof/account-scopes")).scopes;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listCaseProofLabDirectoryEntries: async () => {
      try {
        const response = await request<{ entries: unknown[] }>("/v1/caseproof/lab-directory");
        return Array.isArray(response.entries)
          ? response.entries.flatMap((entry) => {
              const parsed = parseCaseProofLabDirectoryEntry(entry);
              return parsed === null ? [] : [parsed];
            })
          : [];
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    getCaseProofRuntimePosture: async () =>
      parseCaseProofRuntimePosture(await request<unknown>("/v1/internal/caseproof/runtime-posture")),
    getCaseProofSyntheticTrialWorkspace: async () => {
      try {
        const response = await request<{ workspace: unknown | null }>("/v1/caseproof/synthetic-trial-workspace");
        return {
          available: true,
          workspace: response.workspace === null ? null : parseCaseProofSyntheticTrialWorkspace(response.workspace)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspace: null };
        }
        throw error;
      }
    },
    getCaseProofSyntheticTrialInvitePreview: async () => {
      try {
        const response = await request<{ workspaceId: unknown; preview: unknown }>(
          "/v1/caseproof/synthetic-trial-workspace/invite-preview"
        );
        if (
          typeof response !== "object" ||
          response === null ||
          Array.isArray(response) ||
          Object.keys(response).length !== 2 ||
          !Object.prototype.hasOwnProperty.call(response, "workspaceId") ||
          !Object.prototype.hasOwnProperty.call(response, "preview") ||
          typeof response.workspaceId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(response.workspaceId) ||
          response.preview === null
        ) {
          throw new Error("Malformed synthetic trial invite preview response");
        }
        return {
          available: true,
          workspaceId: response.workspaceId,
          preview: parseCaseProofSyntheticTrialInvitePreviewContract(response.preview)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspaceId: null, preview: null };
        }
        throw error;
      }
    },
    createCaseProofSyntheticTrialWorkspace: async () => {
      const response = await request<{ workspace: unknown; created: unknown }>("/v1/caseproof/synthetic-trial-workspace", {
        method: "POST"
      });
      if (typeof response.created !== "boolean") {
        throw new Error("Malformed synthetic trial workspace response");
      }
      return {
        workspace: parseCaseProofSyntheticTrialWorkspace(response.workspace),
        created: response.created
      };
    },
    resetCaseProofSyntheticTrialWorkspace: async (workspaceId) => {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(workspaceId)) {
        throw new Error("Invalid synthetic trial workspace id");
      }
      await request<unknown>("/v1/caseproof/synthetic-trial-workspace", {
        method: "DELETE",
        headers: { "If-Match": `"${workspaceId}"` }
      });
    },
    getCaseProofSyntheticTrialCaseSummaries: async () => {
      try {
        const response = await request<{ workspaceId: unknown; summaries: unknown }>(
          "/v1/caseproof/synthetic-trial-workspace/case-summaries"
        );
        if (
          typeof response.workspaceId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(response.workspaceId) ||
          !Array.isArray(response.summaries) ||
          response.summaries.length !== 3
        ) {
          throw new Error("Malformed synthetic trial case summary response");
        }
        const summaries = response.summaries.map(parseCaseProofSyntheticTrialCaseSummary);
        if (
          new Set(summaries.map((summary) => summary.summaryId)).size !== summaries.length ||
          summaries.some((summary, index) => summary.displayOrder !== index + 1)
        ) {
          throw new Error("Malformed synthetic trial case summary response");
        }
        return { available: true, workspaceId: response.workspaceId, summaries };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspaceId: null, summaries: [] };
        }
        throw error;
      }
    },
    getCaseProofSyntheticTrialOnboardingProgress: async () => {
      try {
        const response = await request<{ progress: unknown | null }>(
          "/v1/caseproof/synthetic-trial-workspace/onboarding-progress"
        );
        return {
          available: true,
          progress:
            response.progress === null
              ? null
              : parseCaseProofSyntheticTrialOnboardingProgress(response.progress)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, progress: null };
        }
        throw error;
      }
    },
    saveCaseProofSyntheticTrialOnboardingProgress: async (completedStepIds, expectedProgress) => {
      const expected = parseCaseProofSyntheticTrialOnboardingProgress(expectedProgress);
      const canonicalCompletedStepIds = CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.filter((stepId) =>
        completedStepIds.includes(stepId)
      );
      if (
        completedStepIds.length !== canonicalCompletedStepIds.length ||
        new Set(completedStepIds).size !== completedStepIds.length
      ) {
        throw new Error("Invalid synthetic trial onboarding progress request");
      }
      const response = await request<{ progress: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/onboarding-progress",
        {
          method: "PUT",
          headers: { "If-Match": `"${expected.workspaceId}:${expected.revision}"` },
          body: JSON.stringify({ completedStepIds: canonicalCompletedStepIds })
        }
      );
      const saved = parseCaseProofSyntheticTrialOnboardingProgress(response.progress);
      if (saved.workspaceId !== expected.workspaceId || saved.revision <= expected.revision) {
        throw new Error("Malformed synthetic trial onboarding progress response");
      }
      return saved;
    },
    getCaseProofSyntheticTrialReportBack: async () => {
      try {
        const response = await request<{ reportBack: unknown | null }>(
          "/v1/caseproof/synthetic-trial-workspace/report-back"
        );
        return {
          available: true,
          reportBack:
            response.reportBack === null ? null : parseCaseProofSyntheticTrialReportBack(response.reportBack)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, reportBack: null };
        }
        throw error;
      }
    },
    saveCaseProofSyntheticTrialReportBack: async (choices, expectedReportBack) => {
      const expected = parseCaseProofSyntheticTrialReportBack(expectedReportBack);
      const choiceKeys = [
        "workflowClarity",
        "packetEvidenceClarity",
        "missingInformationClarity",
        "routeOwnerClarity",
        "trialReadoutClarity"
      ] as const;
      if (
        typeof choices !== "object" ||
        choices === null ||
        Object.keys(choices).length !== choiceKeys.length ||
        choiceKeys.some(
          (key) =>
            !CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES.includes(
              choices[key] as CaseProofSyntheticTrialReportBack[typeof key]
            )
        )
      ) {
        throw new Error("Invalid synthetic trial report-back request");
      }
      const response = await request<{ reportBack: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/report-back",
        {
          method: "PUT",
          headers: { "If-Match": `\"${expected.workspaceId}:${expected.revision}\"` },
          body: JSON.stringify(choices)
        }
      );
      const saved = parseCaseProofSyntheticTrialReportBack(response.reportBack);
      if (saved.workspaceId !== expected.workspaceId || saved.revision <= expected.revision) {
        throw new Error("Malformed synthetic trial report-back response");
      }
      return saved;
    },
    getCaseProofSyntheticTrialReviewProgress: async () => {
      try {
        const response = await request<{ workspaceId: unknown; progress: unknown }>(
          "/v1/caseproof/synthetic-trial-workspace/review-progress"
        );
        if (
          typeof response.workspaceId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(response.workspaceId) ||
          !Array.isArray(response.progress) ||
          response.progress.length !== 3
        ) {
          throw new Error("Malformed synthetic trial review progress response");
        }
        const progress = response.progress.map(parseCaseProofSyntheticTrialReviewProgress);
        if (
          progress.some(
            (entry, index) =>
              entry.workspaceId !== response.workspaceId || entry.displayOrder !== index + 1
          ) ||
          new Set(progress.map((entry) => entry.summaryId)).size !== progress.length
        ) {
          throw new Error("Malformed synthetic trial review progress response");
        }
        return { available: true, workspaceId: response.workspaceId, progress };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspaceId: null, progress: [] };
        }
        throw error;
      }
    },
    saveCaseProofSyntheticTrialReviewProgress: async (
      completedCheckpointIds,
      expectedProgress
    ) => {
      const expected = parseCaseProofSyntheticTrialReviewProgress(expectedProgress);
      const canonicalCheckpointIds = CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.filter(
        (checkpointId) => completedCheckpointIds.includes(checkpointId)
      );
      if (
        completedCheckpointIds.length !== canonicalCheckpointIds.length ||
        new Set(completedCheckpointIds).size !== completedCheckpointIds.length
      ) {
        throw new Error("Invalid synthetic trial review progress request");
      }
      const response = await request<{ progress: unknown }>(
        `/v1/caseproof/synthetic-trial-workspace/review-progress/${encodeURIComponent(expected.summaryId)}`,
        {
          method: "PUT",
          headers: {
            "If-Match": `"${expected.workspaceId}:${expected.summaryId}:${expected.revision}"`
          },
          body: JSON.stringify({ completedCheckpointIds: canonicalCheckpointIds })
        }
      );
      const saved = parseCaseProofSyntheticTrialReviewProgress(response.progress);
      if (
        saved.workspaceId !== expected.workspaceId ||
        saved.summaryId !== expected.summaryId ||
        saved.displayOrder !== expected.displayOrder ||
        saved.revision <= expected.revision
      ) {
        throw new Error("Malformed synthetic trial review progress response");
      }
      return saved;
    },
    exportBackendData: () => request<BackendExportDocument>("/v1/exports/backend-data"),
    dryRunIphoneBackup: (payload) =>
      request<IPhoneBackupImportSummary>("/v1/imports/iphone-backup/dry-run", {
        method: "POST",
        body: isFormData(payload) ? payload : JSON.stringify(payload)
      }),
    commitIphoneBackup: (payload) =>
      request<IPhoneBackupImportSummary>("/v1/imports/iphone-backup/commit", {
        method: "POST",
        body: isFormData(payload) ? payload : JSON.stringify(payload)
      }),
    createIphoneImportSession: () =>
      request<CreateIPhoneImportSessionResponse>("/v1/imports/iphone-backup/sessions", { method: "POST" }),
    getIphoneImportSession: async (id) =>
      (await request<{ session: IPhoneImportSession }>(`/v1/imports/iphone-backup/sessions/${id}`)).session,
    cancelIphoneImportSession: async (id) =>
      (await request<{ session: IPhoneImportSession }>(`/v1/imports/iphone-backup/sessions/${id}/cancel`, { method: "POST" }))
        .session,
    extractCaseFields: async (payload) => {
      try {
        // The AI proxy returns extracted fields at the TOP LEVEL of the JSON
        // alongside confidence_by_field / source_by_field metadata keys (there
        // is no "values" wrapper) - normalize into ExtractResponse here.
        const raw = await request<Record<string, unknown>>("/v1/ai/extract-case", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        const metadataKeys = new Set(["confidence_by_field", "source_by_field", "request_id"]);
        const values: Record<string, string> = {};
        for (const [key, value] of Object.entries(raw ?? {})) {
          if (!metadataKeys.has(key) && typeof value === "string" && value.trim() !== "") {
            values[key] = value;
          }
        }
        return {
          values: values as ExtractResponse["values"],
          field_sources: (raw?.source_by_field ?? undefined) as ExtractResponse["field_sources"],
          confidence_by_field: (raw?.confidence_by_field ?? undefined) as ExtractResponse["confidence_by_field"]
        };
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    aiExtractAvailable: async () => {
      try {
        // POST an empty body — backend should return 400 (invalid body) if the route
        // exists, or 404/403 if the feature is disabled or the caller lacks access.
        await request<unknown>("/v1/ai/extract-case", {
          method: "POST",
          body: JSON.stringify({})
        });
        // A 2xx means available (e.g. backend chose to accept an empty probe).
        return true;
      } catch (error) {
        if (error instanceof ApiError) {
          if (error.status === 404 || error.status === 403) {
            return false;
          }
          // 400 => route exists, body was invalid => feature IS available.
          return true;
        }
        // Network error or other unexpected error — assume unavailable.
        return false;
      }
    }
  };
}
