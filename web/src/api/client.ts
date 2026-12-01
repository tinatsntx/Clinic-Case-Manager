import {
  parseClinicSetting,
  parseClinicSettings,
  type ClinicSetting,
  type ClinicSettingInput,
  type ClinicSettings,
  type ClinicSettingsSection
} from "../domain/clinicSettings";
import { isSessionExpired } from "../auth/sessionExpiry";
import {
  CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES,
  CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS,
  CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES,
  CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS,
  CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES
} from "../types";
import type {
  AuditEvent,
  AuthenticatedActor,
  CaseProofAccountScope,
  CaseProofLabDirectoryEntry,
  CaseProofSyntheticTrialInvitation,
  CaseProofRuntimePosture,
  CaseProofPacketReadiness,
  CaseProofSyntheticTrialInvitePreviewContract,
  CaseProofSyntheticTrialWorkspace,
  CaseProofSyntheticTrialCaseSummary,
  CaseProofSyntheticTrialEvaluationReceipt,
  CaseProofSyntheticTrialFollowUpRetest,
  CaseProofSyntheticTrialLabRoute,
  CaseProofSyntheticTrialMissingInformationResolution,
  CaseProofSyntheticTrialProductionHoldChoice,
  CaseProofSyntheticTrialProductionHoldChoiceValue,
  CaseProofSyntheticTrialOnboardingProgress,
  CaseProofSyntheticTrialOnboardingStepId,
  CaseProofSyntheticTrialObservation,
  CaseProofSyntheticTrialObservationFrictionCategory,
  CaseProofSyntheticTrialFacilitatedSessionContext,
  CaseProofSyntheticTrialParticipantReportBack,
  CaseProofSyntheticTrialReportBack,
  CaseProofSyntheticTrialReportBackChoices,
  CaseProofSyntheticTrialReviewCheckpointId,
  CaseProofSyntheticTrialReviewProgress,
  CaseProofSyntheticTrialHandoffRehearsal,
  CaseProofSyntheticTrialHandoffRehearsalState,
  CaseProofSyntheticTrialWorkspaceSnapshot,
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
import type {
  SyntheticVisionFixture,
  SyntheticVisionAssetAcceptanceInput,
  SyntheticVisionAssetAcceptanceReceipt,
  SyntheticVisionTesterAssetAcceptanceEvidence,
  SyntheticVisionObservationAccess,
  SyntheticVisionObservationInput,
  SyntheticVisionObservationReceipt,
  SyntheticVisionObservationScopePreparation,
  SyntheticVisionReview,
  SyntheticVisionRuntimeReadiness
} from "../pages/caseproof/CaseProofSyntheticVisionTypes";
import type {
  ImprovementBatchReceipt,
  ImprovementConfig,
  ImprovementEventBatchV1,
  ImprovementSummary
} from "../improvement/contracts";
import { improvementSummaryEventTypes } from "../improvement/contracts";

export interface AuditPage {
  data: AuditEvent[];
  nextCursor?: string | null;
}

export interface ArchivedCasesPageResult {
  data: CDLCaseSyncEnvelope[];
  nextCursor: string | null;
}

function pageQuery(cursor?: string): string {
  const params = new URLSearchParams({ limit: "50" });
  if (cursor !== undefined) params.set("cursor", cursor);
  return `?${params}`;
}

export interface DoctorContactEdit {
  name: string;
  practice: string | null;
  phone: string | null;
  email: string | null;
}

export interface AuthoritativeDoctorContact extends Partial<DoctorContactEdit> {
  id: string;
  name: string;
  syncVersion: number;
}

export interface StaffLinkEdit {
  doctorContactId: string | null;
  active: boolean;
}

export interface StaffLink extends StaffLinkEdit {
  loginKey: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export type IPhoneBackupImportPreview = IPhoneBackupImportSummary & { previewToken: string };

export interface ApiClient {
  health(): Promise<HealthResponse>;
  listClinicSettings?(): Promise<ClinicSettings | null>;
  getClinicSetting?(section: ClinicSettingsSection): Promise<ClinicSetting>;
  saveClinicSetting?(input: ClinicSettingInput, version: number): Promise<ClinicSetting>;
  me(init?: { signal?: AbortSignal }): Promise<AuthenticatedActor>;
  listStaffLinks?(signal?: AbortSignal): Promise<StaffLink[] | null>;
  saveStaffLink?(loginKey: string, edit: StaffLinkEdit, version: number): Promise<StaffLink>;
  listCases(): Promise<CDLCaseSyncEnvelope[]>;
  getCase(id: string): Promise<CDLCaseSyncEnvelope>;
  listArchivedCases(cursor?: string): Promise<ArchivedCasesPageResult>;
  getArchivedCase(id: string): Promise<CDLCaseSyncEnvelope>;
  createCase(payload: CDLCaseSyncEnvelope, init?: Pick<RequestInit, "signal">): Promise<CDLCaseSyncEnvelope>;
  updateCase(id: string, payload: CDLCaseSyncEnvelope, init?: Pick<RequestInit, "signal">): Promise<CDLCaseSyncEnvelope>;
  deleteCase(id: string): Promise<CDLCaseSyncEnvelope>;
  /** Admin only. `baseSyncVersion` must equal the archived case's current `syncVersion`. */
  unarchiveCase(id: string, baseSyncVersion: number): Promise<CDLCaseSyncEnvelope>;
  syncSince(since?: string): Promise<CDLCaseSyncEnvelope[]>;
  auditForCase(id: string, paging?: { cursor?: string }): Promise<AuditPage>;
  listSyncConflictAudit(cursor?: string): Promise<AuditPage>;
  getIphoneDashboardSnapshot(): Promise<IPhoneDashboardSnapshot | null>;
  listDoctorContacts(): Promise<DoctorContactEnvelope[] | null>;
  listAuthoritativeDoctorContacts?(): Promise<AuthoritativeDoctorContact[] | null>;
  saveDoctorContact?(id: string, edit: DoctorContactEdit, version: number): Promise<AuthoritativeDoctorContact>;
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
  getCaseProofPacketReadiness?(caseId: string): Promise<CaseProofPacketReadiness | null>;
  getCaseProofSyntheticTrialWorkspace(): Promise<{
    available: boolean;
    workspace: CaseProofSyntheticTrialWorkspace | null;
  }>;
  getCaseProofSyntheticTrialWorkspaceSnapshot?(): Promise<{
    available: boolean;
    snapshot: CaseProofSyntheticTrialWorkspaceSnapshot | null;
  }>;
  getCaseProofSyntheticTrialInvitePreview?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    preview: CaseProofSyntheticTrialInvitePreviewContract | null;
  }>;
  getCaseProofSyntheticTrialInvitation?(): Promise<{
    available: boolean;
    invitation: CaseProofSyntheticTrialInvitation | null;
  }>;
  createCaseProofSyntheticTrialInvitation?(
    workspaceId: string
  ): Promise<{ invitation: CaseProofSyntheticTrialInvitation; claimCode: string }>;
  revokeCaseProofSyntheticTrialInvitation?(invitationId: string): Promise<void>;
  replaceCaseProofSyntheticTrialInvitation?(
    invitationId: string
  ): Promise<{ invitation: CaseProofSyntheticTrialInvitation; claimCode: string }>;
  acceptCaseProofSyntheticTrialInvitation?(claimCode: string): Promise<{
    available: boolean;
    workspace: CaseProofSyntheticTrialWorkspace | null;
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
  getCaseProofSyntheticTrialLabRoute?(): Promise<CaseProofSyntheticTrialLabRoute | null>;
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
  getCaseProofSyntheticTrialParticipantReportBack?(): Promise<{
    available: boolean;
    participantReportBack: CaseProofSyntheticTrialParticipantReportBack | null;
  }>;
  saveCaseProofSyntheticTrialReportBack?(
    choices: CaseProofSyntheticTrialReportBackChoices,
    expectedReportBack: CaseProofSyntheticTrialReportBack
  ): Promise<CaseProofSyntheticTrialReportBack>;
  saveCaseProofSyntheticTrialEvaluationReceipt?(
    expectedReportBack: CaseProofSyntheticTrialReportBack
  ): Promise<CaseProofSyntheticTrialEvaluationReceipt>;
  saveCaseProofSyntheticTrialObservation?(
    frictionCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[],
    facilitatedSessionContext: CaseProofSyntheticTrialFacilitatedSessionContext,
    expectedReportBack: CaseProofSyntheticTrialReportBack
  ): Promise<CaseProofSyntheticTrialObservation>;
  getCaseProofSyntheticTrialFollowUpRetest?(): Promise<{
    available: boolean;
    followUpRetest: CaseProofSyntheticTrialFollowUpRetest | null;
  }>;
  prepareCaseProofSyntheticTrialFollowUpRetest?(
    expectedReportBack: CaseProofSyntheticTrialReportBack
  ): Promise<CaseProofSyntheticTrialFollowUpRetest>;
  getCaseProofSyntheticTrialReviewProgress?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    progress: readonly CaseProofSyntheticTrialReviewProgress[];
  }>;
  saveCaseProofSyntheticTrialReviewProgress?(
    completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[],
    expectedProgress: CaseProofSyntheticTrialReviewProgress
  ): Promise<CaseProofSyntheticTrialReviewProgress>;
  getCaseProofSyntheticTrialMissingInformationResolution?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    resolution: CaseProofSyntheticTrialMissingInformationResolution | null;
  }>;
  saveCaseProofSyntheticTrialMissingInformationResolution?(
    expectedProgress: CaseProofSyntheticTrialReviewProgress
  ): Promise<CaseProofSyntheticTrialMissingInformationResolution>;
  getCaseProofSyntheticTrialProductionHoldChoice?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    productionHoldChoice: CaseProofSyntheticTrialProductionHoldChoice | null;
  }>;
  saveCaseProofSyntheticTrialProductionHoldChoice?(
    choice: CaseProofSyntheticTrialProductionHoldChoiceValue,
    expectedProgress: CaseProofSyntheticTrialReviewProgress,
    expectedChoiceRevision: number
  ): Promise<CaseProofSyntheticTrialProductionHoldChoice>;
  getCaseProofSyntheticTrialHandoffRehearsals?(): Promise<{
    available: boolean;
    workspaceId: string | null;
    rehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[];
  }>;
  saveCaseProofSyntheticTrialHandoffRehearsal?(
    state: Exclude<CaseProofSyntheticTrialHandoffRehearsalState, "not_started">,
    followUpRequired: boolean,
    expectedRehearsal: CaseProofSyntheticTrialHandoffRehearsal
  ): Promise<CaseProofSyntheticTrialHandoffRehearsal>;
  exportBackendData(): Promise<BackendExportDocument>;
  dryRunIphoneBackup(payload: unknown | FormData): Promise<IPhoneBackupImportPreview>;
  commitIphoneBackup(payload: unknown | FormData, previewToken: string): Promise<IPhoneBackupImportSummary>;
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
  getCaseProofSyntheticVisionReadiness?(): Promise<SyntheticVisionRuntimeReadiness>;
  listCaseProofSyntheticVisionFixtures?(): Promise<{ fixtures: SyntheticVisionFixture[] }>;
  reviewCaseProofSyntheticVisionFixture?(fixtureId: string): Promise<SyntheticVisionReview>;
  loadCaseProofSyntheticVisionAsset?(fixtureId: string, assetId: string): Promise<string>;
  getCaseProofSyntheticVisionFacilitatedObservation?(): Promise<SyntheticVisionObservationAccess>;
  prepareCaseProofSyntheticVisionFacilitatedObservationScope?(): Promise<SyntheticVisionObservationScopePreparation>;
  getCaseProofSyntheticVisionAssetAcceptance?(): Promise<SyntheticVisionAssetAcceptanceReceipt | null>;
  getCaseProofSyntheticVisionTesterAdmissionAssetEvidence?(): Promise<SyntheticVisionTesterAssetAcceptanceEvidence>;
  recordCaseProofSyntheticVisionAssetAcceptance?(
    input: SyntheticVisionAssetAcceptanceInput
  ): Promise<SyntheticVisionAssetAcceptanceReceipt>;
  recordCaseProofSyntheticVisionFacilitatedObservation?(
    input: SyntheticVisionObservationInput
  ): Promise<SyntheticVisionObservationReceipt>;
  closeCaseProofSyntheticVisionFacilitatedObservation?(
    receipt: SyntheticVisionObservationReceipt
  ): Promise<SyntheticVisionObservationReceipt>;
  postImprovementEvents?(
    payload: ImprovementEventBatchV1,
    init?: Pick<RequestInit, "signal">
  ): Promise<ImprovementBatchReceipt>;
  getImprovementSummary?(): Promise<ImprovementSummary>;
  getImprovementConfig?(): Promise<ImprovementConfig>;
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

// Keep this validation aligned with the backend request context.
const requestIdPattern = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;
const failureCodePattern = /^[a-z_]{1,64}$/;
// Mirror the BE-18 vocabulary so free text that matches the pattern stays out of the clipboard.
const supportFailureCodes = new Set([
  "unexpected_error",
  "framework_error",
  "support_failure_drill",
  "authentication_rejected",
  "identity_provider_unavailable",
  "improvement_retention_maintenance_failure",
  "cdl_sync_fence_lag",
  "cdl_sync_pull_failed",
  "cdl_sync_push_failed",
  "cdl_sync_dashboard_read_failed",
  "cdl_sync_dashboard_write_failed",
  "cdl_sync_feed_future_rows",
  "cdl_sync_feed_status_unavailable",
  "server_closing",
  "database_unavailable",
  "schema_behind",
  "schema_mismatch",
  "release_manifest_invalid",
  "database_pool_error",
  "database_client_error",
  "process_uncaught_exception",
  "process_unhandled_rejection",
  "shutdown_failed",
  "shutdown_timeout",
  "startup_failed",
  "support_drill_forbidden",
  "writes_pause_invalid",
  "migration_failed",
  "migration_connection_failed",
  "migration_ledger_mismatch",
  "migration_database_url_required",
  "migration_invalid_arguments",
  "seed_failed",
  "seed_database_url_required"
]);

function validRequestId(value: unknown): string | undefined {
  return typeof value === "string" && value.length === 36 && requestIdPattern.test(value) ? value : undefined;
}

export class ApiError extends Error {
  readonly requestId?: string;
  readonly failureCode?: string;
  constructor(
    readonly status: number,
    readonly body: unknown,
    requestIdHeader?: string | null
  ) {
    super(`API request failed with status ${status}`);
    const metadata = objectRecord(body);
    this.requestId = validRequestId(requestIdHeader) ?? validRequestId(metadata?.requestId);
    const failureCode = metadata?.failureCode;
    this.failureCode = typeof failureCode === "string" && failureCodePattern.test(failureCode) && supportFailureCodes.has(failureCode)
      ? failureCode
      : undefined;
  }
}

export interface DeviceWriteConflict {
  deleted: boolean;
  currentVersion: number | null;
}

function isDeviceRecordDeleted(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404 && objectRecord(error.body)?.error === "record_deleted";
}

export function deviceWriteConflict(error: unknown): DeviceWriteConflict | null {
  if (isDeviceRecordDeleted(error)) return { deleted: true, currentVersion: null };
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = objectRecord(error.body);
  const sync = objectRecord(objectRecord(body?.serverRecord)?.sync);
  const version = body?.error === "version_conflict" ? body.currentVersion : body?.serverSyncVersion;
  return {
    deleted: body?.deleted === true || body?.code === "backend_deleted" ||
      (typeof sync?.deletedAt === "string" && sync.deletedAt.length > 0),
    currentVersion: typeof version === "number" && Number.isSafeInteger(version) && version > 0 ? version : null
  };
}

export class SessionExpiredError extends Error {
  constructor() {
    super("Session expired. Sign in again.");
    this.name = "SessionExpiredError";
  }
}

export function isWritesPaused(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503 && objectRecord(error.body)?.error === "writes_paused";
}

export function isStaffLinkInactive(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && objectRecord(error.body)?.error === "staff_link_inactive";
}

export interface CreateApiClientOptions {
  baseUrl: string;
  getSession: () => Session | null;
  onSessionExpired?: (session: Session) => void;
  onUnauthorized?: (session: Session, optionalEndpoint: boolean) => void;
  onStaffLinkInactive?: (session: Session) => void;
  onWritesPaused?: () => void;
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

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const isoDateTimePattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u;
const syntheticTrialClaimCodePattern = /^CPTRIAL-[A-Z2-9]{24}$/u;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

function isIsoDateTime(value: unknown): value is string {
  return typeof value === "string" && isoDateTimePattern.test(value);
}

function hasExactKeys(value: Record<string, unknown>, expectedKeys: readonly string[]): boolean {
  return (
    Object.keys(value).length === expectedKeys.length &&
    expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  );
}

const CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION = "caseproof.syntheticDentalEvidenceReview.v2" as const;
const caseProofSyntheticVisionCaseTypes = new Set(["single_crown", "partial_denture", "implant_crown", "complete_denture", "unknown"]);
const caseProofSyntheticVisionSourceTypes = new Set(["rx_document", "impression", "model", "bite_registration", "component_evidence", "unknown"]);
const caseProofSyntheticVisionArches = new Set(["upper", "lower", "bite", "not_applicable", "unknown"]);
const caseProofSyntheticVisionRoles = new Set(["prescription", "working", "opposing", "bite", "component", "unknown"]);
const caseProofSyntheticVisionReviewStates = new Set(["present", "missing", "unclear", "not_applicable", "not_reviewed", "consistent", "conflict", "not_observed", "observed"]);
const caseProofSyntheticVisionConfidence = new Set(["high", "medium", "low", "not_applicable"]);

function objectRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function safeSyntheticVisionIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,160}$/u.test(value);
}

function parseSyntheticVisionEvidenceIds(value: unknown, allowedEvidenceIds: Set<string>): string[] | null {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > allowedEvidenceIds.size ||
    value.some((item) => typeof item !== "string" || !allowedEvidenceIds.has(item)) ||
    new Set(value).size !== value.length
  ) {
    return null;
  }
  return [...value] as string[];
}

function parseCaseProofSyntheticVisionFixtures(value: unknown): { fixtures: SyntheticVisionFixture[] } {
  const source = objectRecord(value);
  const fixtures = source?.fixtures;
  if (!source || !hasExactKeys(source, ["schemaVersion", "fixtures"]) || source.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION || !Array.isArray(fixtures) || fixtures.length !== 4) {
    throw new Error("Malformed CaseProof synthetic vision fixture response");
  }
  const seenFixtures = new Set<string>();
  return {
    fixtures: fixtures.map((candidate) => {
      const fixture = objectRecord(candidate);
      const assets = fixture?.evidenceAssets;
      if (
        !fixture || !hasExactKeys(fixture, ["fixtureId", "packetLabel", "assetVersion", "evidenceAssets"]) ||
        !safeSyntheticVisionIdentifier(fixture.fixtureId) ||
        seenFixtures.has(fixture.fixtureId) ||
        typeof fixture.packetLabel !== "string" ||
        !/^[A-Za-z0-9 ]{3,80}$/u.test(fixture.packetLabel) ||
        !safeSyntheticVisionIdentifier(fixture.assetVersion) ||
        !Array.isArray(assets) || assets.length < 3 || assets.length > 6
      ) {
        throw new Error("Malformed CaseProof synthetic vision fixture response");
      }
      seenFixtures.add(fixture.fixtureId);
      const seenAssets = new Set<string>();
      const seenEvidence = new Set<string>();
      return {
        fixtureId: fixture.fixtureId,
        packetLabel: fixture.packetLabel,
        assetVersion: fixture.assetVersion,
        assets: assets.map((assetCandidate) => {
          const asset = objectRecord(assetCandidate);
          if (
            !asset || !hasExactKeys(asset, ["sourceId", "sourceLabel", "evidenceId", "mediaType"]) || !safeSyntheticVisionIdentifier(asset.sourceId) || seenAssets.has(asset.sourceId) ||
            typeof asset.sourceLabel !== "string" || !/^[A-Za-z0-9 ]{3,80}$/u.test(asset.sourceLabel) ||
            !safeSyntheticVisionIdentifier(asset.evidenceId) || seenEvidence.has(asset.evidenceId) ||
            asset.mediaType !== "image/png"
          ) {
            throw new Error("Malformed CaseProof synthetic vision fixture response");
          }
          seenAssets.add(asset.sourceId);
          seenEvidence.add(asset.evidenceId);
          return { assetId: asset.sourceId, sourceLabel: asset.sourceLabel, evidenceId: asset.evidenceId, mediaType: "image/png" as const };
        })
      };
    })
  };
}

function parseCaseProofSyntheticVisionReadiness(value: unknown): SyntheticVisionRuntimeReadiness {
  const source = objectRecord(value);
  if (
    !source ||
    !hasExactKeys(source, ["schemaVersion", "status", "syntheticOnly", "providerCallMade"]) ||
    source.schemaVersion !== "caseproof.syntheticVisionRuntimeReadiness.v1" ||
    source.status !== "ready" ||
    source.syntheticOnly !== true ||
    source.providerCallMade !== false
  ) {
    throw new Error("Malformed CaseProof synthetic vision readiness response");
  }
  return source as unknown as SyntheticVisionRuntimeReadiness;
}

function parseCaseProofSyntheticVisionObservationReceipt(value: unknown): SyntheticVisionObservationReceipt {
  const envelope = objectRecord(value);
  const source = objectRecord(envelope?.receipt);
  const assetCounts = objectRecord(source?.assetAssessmentCounts);
  const comprehensionCounts = objectRecord(source?.comprehensionAssessmentCounts);
  const conditions = objectRecord(source?.sessionConditions);
  const keys = [
    "receiptId", "schemaVersion", "fixtureSetVersion", "fixtureCount", "assetCount",
    "assetAssessmentCounts", "comprehensionAssessmentCounts", "sessionContext", "sessionConditions",
    "status", "revision", "recordedAt", "closedAt", "observationScope", "independentHumanIdentity",
    "outsideLabValidation", "approval", "production", "phi", "evidenceBasis", "workflowCompletionProof"
  ];
  if (
    !envelope || !hasExactKeys(envelope, ["receipt"]) || !source || !hasExactKeys(source, keys) ||
    !isUuid(source.receiptId) || source.schemaVersion !== 1 ||
    source.fixtureSetVersion !== "caseproof.syntheticDentalEvidenceFixtures.v2.4" ||
    source.fixtureCount !== 4 || source.assetCount !== 20 ||
    !assetCounts || !hasExactKeys(assetCounts, ["acceptable", "needsRevision", "notAssessed"]) ||
    !comprehensionCounts || !hasExactKeys(comprehensionCounts, ["demonstrated", "needsReview", "notAssessed"]) ||
    !conditions || !hasExactKeys(conditions, ["participantControlledBrowser", "visibleGuidanceOnly", "syntheticDataOnly", "ownerAttestedObservedSession"]) ||
    conditions.participantControlledBrowser !== true || conditions.visibleGuidanceOnly !== true || conditions.syntheticDataOnly !== true || conditions.ownerAttestedObservedSession !== true ||
    !["unfamiliar_dental_tester_observed", "assisted_rehearsal"].includes(String(source.sessionContext)) ||
    !["recorded", "closed_synthetic_only"].includes(String(source.status)) ||
    ![1, 2].includes(Number(source.revision)) || !isIsoDateTime(source.recordedAt) ||
    !(source.closedAt === null || isIsoDateTime(source.closedAt)) ||
    source.observationScope !== "facilitated_internal_synthetic" || source.independentHumanIdentity !== "not_proven" ||
    source.outsideLabValidation !== "not_claimed" || source.approval !== "not_granted" ||
    source.production !== "closed" || source.phi !== "excluded" ||
    source.evidenceBasis !== "owner_attested_aggregate_only" || source.workflowCompletionProof !== "not_server_verified"
  ) throw new Error("Malformed CaseProof facilitated observation receipt");
  const assetValues = [assetCounts.acceptable, assetCounts.needsRevision, assetCounts.notAssessed].map(Number);
  const comprehensionValues = [comprehensionCounts.demonstrated, comprehensionCounts.needsReview, comprehensionCounts.notAssessed].map(Number);
  if (
    [...assetValues, ...comprehensionValues].some((count) => !Number.isInteger(count) || count < 0) ||
    assetValues.reduce((total, count) => total + count, 0) !== 20 ||
    comprehensionValues.reduce((total, count) => total + count, 0) !== 6 ||
    (source.status === "recorded" && (source.revision !== 1 || source.closedAt !== null)) ||
    (source.status === "closed_synthetic_only" && (source.revision !== 2 || source.closedAt === null))
  ) throw new Error("Malformed CaseProof facilitated observation receipt");
  return source as unknown as SyntheticVisionObservationReceipt;
}

function parseCaseProofSyntheticVisionAssetAcceptanceReceipt(
  value: unknown
): SyntheticVisionAssetAcceptanceReceipt {
  const envelope = objectRecord(value);
  const source = objectRecord(envelope?.receipt);
  const counts = objectRecord(source?.assetAssessmentCounts);
  const keys = [
    "receiptId", "schemaVersion", "fixtureSetVersion", "assetManifestSha256", "fixtureCount",
    "assetCount", "assetAssessmentCounts", "outcome", "ownerAttestedAssetAssessment",
    "recordedAt", "acceptanceScope", "evidenceBasis", "unfamiliarUserValidation",
    "outsideLabValidation", "production", "phi"
  ];
  if (
    !envelope || !hasExactKeys(envelope, ["receipt"]) || !source || !hasExactKeys(source, keys) ||
    !isUuid(source.receiptId) || source.schemaVersion !== 1 ||
    source.fixtureSetVersion !== "caseproof.syntheticDentalEvidenceFixtures.v2.4" ||
    typeof source.assetManifestSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(source.assetManifestSha256) ||
    source.fixtureCount !== 4 || source.assetCount !== 20 ||
    !counts || !hasExactKeys(counts, ["acceptable", "needsRevision", "notAssessed"]) ||
    !["accepted", "needs_revision", "incomplete"].includes(String(source.outcome)) ||
    source.ownerAttestedAssetAssessment !== true || !isIsoDateTime(source.recordedAt) ||
    source.acceptanceScope !== "synthetic_assets_only" ||
    source.evidenceBasis !== "owner_attested_aggregate_manifest_bound" ||
    source.unfamiliarUserValidation !== "not_claimed" ||
    source.outsideLabValidation !== "not_claimed" ||
    source.production !== "closed" || source.phi !== "excluded"
  ) throw new Error("Malformed CaseProof synthetic asset acceptance receipt");
  const values = [counts.acceptable, counts.needsRevision, counts.notAssessed].map(Number);
  const [acceptable, needsRevision, notAssessed] = values;
  if (
    values.some((count) => !Number.isInteger(count) || count < 0) ||
    values.reduce((total, count) => total + count, 0) !== 20 ||
    (source.outcome === "accepted" && (acceptable !== 20 || needsRevision !== 0 || notAssessed !== 0)) ||
    (source.outcome === "needs_revision" && (needsRevision === 0 || notAssessed !== 0)) ||
    (source.outcome === "incomplete" && notAssessed === 0)
  ) throw new Error("Malformed CaseProof synthetic asset acceptance receipt");
  return source as unknown as SyntheticVisionAssetAcceptanceReceipt;
}

function parseCaseProofSyntheticVisionTesterAdmissionAssetEvidence(
  value: unknown
): SyntheticVisionTesterAssetAcceptanceEvidence {
  const envelope = objectRecord(value);
  const source = objectRecord(envelope?.assetAcceptance);
  const receipt = objectRecord(source?.receipt);
  if (
    !envelope || !hasExactKeys(envelope, ["assetAcceptance"]) ||
    !source || !hasExactKeys(source, [
      "status", "fixtureSetVersion", "assetManifestSha256", "receipt", "receiptSha256",
      "signatureHmacSha256"
    ]) ||
    !receipt || !hasExactKeys(receipt, [
      "receiptId", "recordedAt", "fixtureSetVersion", "assetManifestSha256",
      "assetCount", "acceptableCount", "outcome", "ownerAttested", "scope"
    ]) ||
    source.status !== "accepted" ||
    source.fixtureSetVersion !== "caseproof.syntheticDentalEvidenceFixtures.v2.4" ||
    typeof source.assetManifestSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(source.assetManifestSha256) ||
    typeof source.receiptSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(source.receiptSha256) ||
    typeof source.signatureHmacSha256 !== "string" || !/^[a-f0-9]{64}$/u.test(source.signatureHmacSha256) ||
    source.signatureHmacSha256 === source.receiptSha256 ||
    !isUuid(receipt.receiptId) || !isIsoDateTime(receipt.recordedAt) ||
    receipt.fixtureSetVersion !== source.fixtureSetVersion ||
    receipt.assetManifestSha256 !== source.assetManifestSha256 ||
    receipt.assetCount !== 20 || receipt.acceptableCount !== 20 ||
    receipt.outcome !== "accepted" || receipt.ownerAttested !== true ||
    receipt.scope !== "synthetic_assets_only"
  ) throw new Error("Malformed CaseProof synthetic tester admission asset evidence");
  return source as unknown as SyntheticVisionTesterAssetAcceptanceEvidence;
}

function parseCaseProofSyntheticVisionObservationScopePreparation(
  value: unknown
): SyntheticVisionObservationScopePreparation {
  const source = objectRecord(value);
  if (
    !source ||
    !hasExactKeys(source, ["scopeStatus", "created", "syntheticOnly", "production", "phi"]) ||
    source.scopeStatus !== "ready" ||
    typeof source.created !== "boolean" ||
    source.syntheticOnly !== true ||
    source.production !== "closed" ||
    source.phi !== "excluded"
  ) throw new Error("Malformed CaseProof facilitated observation scope response");
  return source as unknown as SyntheticVisionObservationScopePreparation;
}

function parseSyntheticVisionRegions(value: unknown): Array<{ x: number; y: number; width: number; height: number }> | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const regions = value.map((candidate) => objectRecord(candidate));
  if (regions.some((region) => !region)) return null;
  if (regions.some((region) => {
    const { x, y, width, height } = region!;
    if (![x, y, width, height].every((number) => typeof number === "number" && Number.isInteger(number))) return true;
    return (x as number) < 0 || (y as number) < 0 || (width as number) <= 0 || (height as number) <= 0 ||
      (x as number) + (width as number) > 1000 || (y as number) + (height as number) > 1000;
  })) return null;
  return regions.map((region) => ({ x: region!.x as number, y: region!.y as number, width: region!.width as number, height: region!.height as number }));
}

function parseSyntheticVisionEvidenceRegions(
  value: unknown,
  allowedEvidenceIds: Set<string>,
  citedEvidenceIds: string[]
): Array<{ evidenceId: string; region: { x: number; y: number; width: number; height: number } }> | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return null;
  const cited = new Set(citedEvidenceIds);
  const parsed = value.map((candidate) => {
    const item = objectRecord(candidate);
    const regions = parseSyntheticVisionRegions(item ? [item.region] : null);
    if (!item || !hasExactKeys(item, ["evidenceId", "region"]) ||
      typeof item.evidenceId !== "string" || !allowedEvidenceIds.has(item.evidenceId) || !cited.has(item.evidenceId) ||
      !regions?.[0]) return null;
    return { evidenceId: item.evidenceId, region: regions[0] };
  });
  if (parsed.some((item) => !item)) return null;
  const refs = parsed as Array<{ evidenceId: string; region: { x: number; y: number; width: number; height: number } }>;
  const unique = new Set(refs.map(({ evidenceId, region }) => `${evidenceId}:${region.x}:${region.y}:${region.width}:${region.height}`));
  if (unique.size !== refs.length || citedEvidenceIds.some((evidenceId) => !refs.some((ref) => ref.evidenceId === evidenceId))) return null;
  return refs;
}

function parseCaseProofSyntheticVisionReview(value: unknown): SyntheticVisionReview {
  const source = objectRecord(value);
  const evidence = source?.evidence;
  const classification = objectRecord(source?.classification);
  const fieldSuggestions = source?.fieldSuggestions;
  const sourceClassifications = source?.sourceClassifications;
  const qualityFindings = source?.qualityFindings;
  const crossChecks = source?.crossChecks;
  const review = objectRecord(source?.review);
  const telemetry = objectRecord(source?.telemetry);
  const evaluationBaseline = objectRecord(source?.evaluationBaseline);
  if (
    !source || !hasExactKeys(source, ["schemaVersion", "fixtureId", "assetVersion", "evidence", "classification", "sourceClassifications", "fieldSuggestions", "qualityFindings", "crossChecks", "review", "telemetry", "evaluationBaseline", "humanReviewRequired", "autonomousApprovalAllowed"]) ||
    source?.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION ||
    !safeSyntheticVisionIdentifier(source?.fixtureId) ||
    !safeSyntheticVisionIdentifier(source?.assetVersion) ||
    source.humanReviewRequired !== true ||
    source.autonomousApprovalAllowed !== false ||
    !Array.isArray(evidence) ||
    evidence.length < 3 || evidence.length > 6 ||
    !classification || !Array.isArray(sourceClassifications) || !Array.isArray(fieldSuggestions) ||
    !Array.isArray(qualityFindings) || !Array.isArray(crossChecks) ||
    !review ||
    !telemetry ||
    !evaluationBaseline ||
    !["draft_only", "requires_human_review", "insufficient_evidence", "blocked_by_policy", "not_run"].includes(review.status as string) ||
    !hasExactKeys(telemetry, ["providerLabel", "modelLabel", "durationMs"]) ||
    typeof telemetry.providerLabel !== "string" || !safeSyntheticVisionIdentifier(telemetry.providerLabel) ||
    !safeSyntheticVisionIdentifier(telemetry.modelLabel) ||
    typeof telemetry.durationMs !== "number" ||
    !Number.isFinite(telemetry.durationMs) ||
    telemetry.durationMs < 0
  ) {
    throw new Error("Malformed CaseProof synthetic vision review response");
  }

  const baselineKeys = [
    "schemaVersion",
    "fixtureVersion",
    "promptVersion",
    "modelLabel",
    "modelPolicyVersion",
    "evaluatorVersion",
    "configurationVersion"
  ] as const;
  if (
    !hasExactKeys(evaluationBaseline, baselineKeys) ||
    evaluationBaseline.schemaVersion !== CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION ||
    evaluationBaseline.fixtureVersion !== source.assetVersion ||
    evaluationBaseline.modelLabel !== telemetry.modelLabel ||
    baselineKeys.slice(2).some((key) => !safeSyntheticVisionIdentifier(evaluationBaseline[key]))
  ) {
    throw new Error("Malformed CaseProof synthetic vision review response");
  }

  const evidenceBySourceId = new Map<string, string>();
  const evidenceIds = new Set<string>();
  for (const itemCandidate of evidence) {
    const item = objectRecord(itemCandidate);
    if (
      !item || !hasExactKeys(item, ["sourceId", "sourceLabel", "evidenceId", "mediaType"]) || !safeSyntheticVisionIdentifier(item.sourceId) || evidenceBySourceId.has(item.sourceId) ||
      typeof item.sourceLabel !== "string" || !/^[A-Za-z0-9 ]{3,80}$/u.test(item.sourceLabel) ||
      !safeSyntheticVisionIdentifier(item.evidenceId) || evidenceIds.has(item.evidenceId) ||
      item?.mediaType !== "image/png"
    ) {
      throw new Error("Malformed CaseProof synthetic vision review response");
    }
    evidenceBySourceId.set(item.sourceId, item.evidenceId);
    evidenceIds.add(item.evidenceId);
  }

  const classificationEvidenceIds = parseSyntheticVisionEvidenceIds(classification.evidenceIds, evidenceIds);
  const classificationEvidenceRegions = classificationEvidenceIds
    ? parseSyntheticVisionEvidenceRegions(classification.evidenceRegions, evidenceIds, classificationEvidenceIds)
    : null;
  if (!hasExactKeys(classification, ["caseType", "confidenceBand", "reasonCode", "evidenceIds", "evidenceRegions"]) || !caseProofSyntheticVisionCaseTypes.has(classification.caseType as string) ||
      !caseProofSyntheticVisionConfidence.has(classification.confidenceBand as string) ||
      !classificationEvidenceIds || !classificationEvidenceRegions || !safeSyntheticVisionIdentifier(classification.reasonCode)) {
    throw new Error("Malformed CaseProof synthetic vision review response");
  }

  const parsedSourceClassifications = sourceClassifications.map((candidate) => {
    const item = objectRecord(candidate);
    const itemEvidenceIds = parseSyntheticVisionEvidenceIds(item?.evidenceIds, evidenceIds);
    const regions = parseSyntheticVisionRegions(item?.regions);
    const evidenceRegions = itemEvidenceIds ? parseSyntheticVisionEvidenceRegions(item?.evidenceRegions, evidenceIds, itemEvidenceIds) : null;
    if (!item || !hasExactKeys(item, ["sourceId", "evidenceIds", "evidenceRegions", "sourceType", "arch", "role", "confidenceBand", "regions"]) || !safeSyntheticVisionIdentifier(item.sourceId) || !evidenceBySourceId.has(item.sourceId) ||
      !caseProofSyntheticVisionSourceTypes.has(item.sourceType as string) || !caseProofSyntheticVisionArches.has(item.arch as string) ||
      !caseProofSyntheticVisionRoles.has(item.role as string) || !caseProofSyntheticVisionConfidence.has(item.confidenceBand as string) ||
      !itemEvidenceIds || itemEvidenceIds.length !== 1 || itemEvidenceIds[0] !== evidenceBySourceId.get(item.sourceId) ||
      !regions || !evidenceRegions) throw new Error("Malformed CaseProof synthetic vision review response");
    return { sourceId: item.sourceId, sourceType: item.sourceType, arch: item.arch, role: item.role,
      confidenceBand: item.confidenceBand, evidenceIds: itemEvidenceIds, evidenceRegions, regions };
  });
  if (parsedSourceClassifications.length !== evidence.length || new Set(parsedSourceClassifications.map((item) => item.sourceId)).size !== evidence.length) {
    throw new Error("Malformed CaseProof synthetic vision review response");
  }

  const parseItems = (items: unknown, prefix: string, allowEmpty = false) => {
    if (!Array.isArray(items) || (!allowEmpty && items.length < 1) || items.length > 12) throw new Error("Malformed CaseProof synthetic vision review response");
    const seen = new Set<string>();
    return items.map((candidate) => {
      const item = objectRecord(candidate);
      const itemEvidenceIds = parseSyntheticVisionEvidenceIds(item?.evidenceIds, evidenceIds);
      const regions = parseSyntheticVisionRegions(item?.regions);
      const evidenceRegions = itemEvidenceIds ? parseSyntheticVisionEvidenceRegions(item?.evidenceRegions, evidenceIds, itemEvidenceIds) : null;
      if (!item || !hasExactKeys(item, ["itemKey", "requirementKey", "label", "state", "confidenceBand", "reasonCode", "evidenceIds", "evidenceRegions", "required", "regions"]) || !safeSyntheticVisionIdentifier(item.itemKey) || !item.itemKey.startsWith(prefix) || seen.has(item.itemKey) ||
        !safeSyntheticVisionIdentifier(item.requirementKey) || typeof item.label !== "string" || item.label.length < 2 || item.label.length > 100 ||
        !caseProofSyntheticVisionReviewStates.has(item.state as string) || !caseProofSyntheticVisionConfidence.has(item.confidenceBand as string) ||
        !safeSyntheticVisionIdentifier(item.reasonCode) || !itemEvidenceIds || typeof item.required !== "boolean" || !regions || !evidenceRegions) throw new Error("Malformed CaseProof synthetic vision review response");
      seen.add(item.itemKey);
      return { itemKey: item.itemKey, requirementKey: item.requirementKey, label: item.label, state: item.state,
        confidenceBand: item.confidenceBand, reasonCode: item.reasonCode, evidenceIds: itemEvidenceIds, evidenceRegions, required: item.required, regions };
    });
  };

  const parsedFields = fieldSuggestions.map((candidate) => {
    const field = objectRecord(candidate);
    const fieldEvidenceIds = parseSyntheticVisionEvidenceIds(field?.evidenceIds, evidenceIds);
    const regions = parseSyntheticVisionRegions(field?.regions);
    const evidenceRegions = fieldEvidenceIds ? parseSyntheticVisionEvidenceRegions(field?.evidenceRegions, evidenceIds, fieldEvidenceIds) : null;
    const fieldValue = field?.value;
    if (
      !field || !hasExactKeys(field, ["fieldKey", "label", "value", "evidenceIds", "evidenceRegions", "confidenceBand", "required", "regions"]) || !safeSyntheticVisionIdentifier(field.fieldKey) || typeof field.label !== "string" ||
      (fieldValue !== null && (typeof fieldValue !== "string" || fieldValue.length > 80)) || !fieldEvidenceIds ||
      !caseProofSyntheticVisionConfidence.has(field.confidenceBand as string) || typeof field.required !== "boolean" || !regions || !evidenceRegions
    ) {
      throw new Error("Malformed CaseProof synthetic vision review response");
    }
    return {
      fieldKey: field.fieldKey, label: field.label, value: fieldValue ?? "Not detected", evidenceIds: fieldEvidenceIds,
      evidenceRegions, confidenceBand: field.confidenceBand, required: field.required,
      regions
    };
  });
  if (parsedFields.length > 8 || new Set(parsedFields.map((item) => item.fieldKey)).size !== parsedFields.length) {
    throw new Error("Malformed CaseProof synthetic vision review response");
  }
  if (!hasExactKeys(review, ["status", "requirements", "issues"]) || !Array.isArray(review.issues)) throw new Error("Malformed CaseProof synthetic vision review response");
  const requirements = parseItems(review.requirements, "requirement:");
  const parsedQualityFindings = parseItems(qualityFindings, "quality:", true);
  const parsedCrossChecks = parseItems(crossChecks, "cross_check:");

  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtureId: source.fixtureId,
    assetVersion: source.assetVersion,
    classification: { caseType: classification.caseType, confidenceBand: classification.confidenceBand, evidenceIds: classificationEvidenceIds, evidenceRegions: classificationEvidenceRegions, reasonCode: classification.reasonCode },
    sourceClassifications: parsedSourceClassifications,
    fieldSuggestions: parsedFields,
    qualityFindings: parsedQualityFindings,
    crossChecks: parsedCrossChecks,
    requirements,
    status: review.status as string,
    providerLabel: telemetry.providerLabel === "openai" ? "OpenAI" : telemetry.providerLabel,
    modelLabel: telemetry.modelLabel,
    durationMs: telemetry.durationMs,
    evaluationBaseline: evaluationBaseline as SyntheticVisionReview["evaluationBaseline"],
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  } as unknown as SyntheticVisionReview;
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
    typeof (gates as Record<string, unknown>)
      .syntheticTrialMissingInformationResolutionEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).syntheticTrialProductionHoldChoiceEnabled !==
      "boolean" ||
    typeof (gates as Record<string, unknown>).syntheticTrialHandoffRehearsalEnabled !== "boolean" ||
    typeof (gates as Record<string, unknown>).packetReadinessEnabled !== "boolean" ||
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
      syntheticTrialMissingInformationResolutionEnabled:
        typedGates.syntheticTrialMissingInformationResolutionEnabled,
      syntheticTrialProductionHoldChoiceEnabled:
        typedGates.syntheticTrialProductionHoldChoiceEnabled,
      syntheticTrialHandoffRehearsalEnabled: typedGates.syntheticTrialHandoffRehearsalEnabled,
      packetReadinessEnabled: typedGates.packetReadinessEnabled,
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

function parseCaseProofPacketReadiness(value: unknown): CaseProofPacketReadiness {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed CaseProof packet-readiness response");
  }
  const source = value as Record<string, unknown>;
  const counts = source.counts;
  const items = source.items;
  const validTemplateKey =
    source.templateKey === null ||
    ["single_crown", "bridge", "implant_crown", "partial_denture", "complete_denture"].includes(String(source.templateKey));
  if (
    source.contractVersion !== 1 ||
    typeof source.caseId !== "string" ||
    !validTemplateKey ||
    typeof source.templateLabel !== "string" ||
    !["complete", "incomplete", "needs_confirmation", "unsupported"].includes(
      String(source.status)
    ) ||
    typeof source.ready !== "boolean" ||
    typeof counts !== "object" ||
    counts === null ||
    Array.isArray(counts) ||
    !["required", "present", "missing", "unverified", "recommendedMissing"].every(
      (key) => Number.isInteger((counts as Record<string, unknown>)[key])
    ) ||
    !Array.isArray(items)
  ) {
    throw new Error("Malformed CaseProof packet-readiness response");
  }

  for (const item of items) {
    if (
      typeof item !== "object" ||
      item === null ||
      Array.isArray(item) ||
      typeof (item as Record<string, unknown>).key !== "string" ||
      typeof (item as Record<string, unknown>).label !== "string" ||
      !["required", "recommended", "conditional"].includes(
        String((item as Record<string, unknown>).importance)
      ) ||
      ![
        "scalar_field",
        "photo_expected",
        "scan_or_impression_expected",
        "document_expected",
        "human_confirmation"
      ].includes(String((item as Record<string, unknown>).evidenceKind)) ||
      !["present", "missing", "unverified", "not_applicable"].includes(
        String((item as Record<string, unknown>).status)
      ) ||
      typeof (item as Record<string, unknown>).blocking !== "boolean"
    ) {
      throw new Error("Malformed CaseProof packet-readiness response");
    }
  }

  return source as unknown as CaseProofPacketReadiness;
}

function parseCaseProofSyntheticTrialWorkspace(value: unknown): CaseProofSyntheticTrialWorkspace {
  if (typeof value !== "object" || value === null) {
    throw new Error("Malformed synthetic trial workspace response");
  }
  const source = value as Record<string, unknown>;
  if (
    !isUuid(source.workspaceId) ||
    source.accountKind !== "demo" ||
    source.environment !== "demo" ||
    source.synthetic !== true ||
    !["owner", "operator"].includes(String(source.membershipRole))
  ) {
    throw new Error("Malformed synthetic trial workspace response");
  }
  return {
    workspaceId: source.workspaceId,
    accountKind: "demo",
    environment: "demo",
    synthetic: true,
    membershipRole: source.membershipRole as CaseProofSyntheticTrialWorkspace["membershipRole"]
  };
}

function parseCaseProofSyntheticTrialInvitation(value: unknown): CaseProofSyntheticTrialInvitation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial invitation response");
  }
  const source = value as Record<string, unknown>;
  const expectedKeys = [
    "invitationId",
    "workspaceId",
    "status",
    "participantRole",
    "delivery",
    "publicLink",
    "createdAt",
    "acceptedAt"
  ];
  if (
    Object.keys(source).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(source, key)) ||
    !isUuid(source.invitationId) ||
    !isUuid(source.workspaceId) ||
    !["pending", "accepted", "revoked"].includes(String(source.status)) ||
    source.participantRole !== "operator" ||
    source.delivery !== "manual_code_only" ||
    source.publicLink !== "disabled" ||
    !isIsoDateTime(source.createdAt) ||
    !(
      source.acceptedAt === null ||
      (source.status === "accepted" && isIsoDateTime(source.acceptedAt))
    ) ||
    (source.status !== "accepted" && source.acceptedAt !== null)
  ) {
    throw new Error("Malformed synthetic trial invitation response");
  }
  return {
    invitationId: source.invitationId,
    workspaceId: source.workspaceId,
    status: source.status as CaseProofSyntheticTrialInvitation["status"],
    participantRole: "operator",
    delivery: "manual_code_only",
    publicLink: "disabled",
    createdAt: source.createdAt,
    acceptedAt: source.acceptedAt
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

function parseCaseProofSyntheticTrialLabRoute(value: unknown): CaseProofSyntheticTrialLabRoute {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial lab route response");
  }

  const source = value as Record<string, unknown>;
  const labRoute = source.labRoute;
  const summaryBindings = source.summaryBindings;
  const expectedKeys = ["workspaceId", "labRoute", "summaryBindings"];
  const expectedLabRouteKeys = [
    "labDirectoryEntryId",
    "displayName",
    "routeMode",
    "manualPacketAllowed",
    "seamlessExchangeEligible",
    "synthetic"
  ];
  if (
    Object.keys(source).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(source, key)) ||
    !isUuid(source.workspaceId) ||
    typeof labRoute !== "object" ||
    labRoute === null ||
    Array.isArray(labRoute) ||
    Object.keys(labRoute).length !== expectedLabRouteKeys.length ||
    !expectedLabRouteKeys.every((key) => Object.prototype.hasOwnProperty.call(labRoute, key)) ||
    !isUuid((labRoute as Record<string, unknown>).labDirectoryEntryId) ||
    (labRoute as Record<string, unknown>).displayName !== "Synthetic Review Lab" ||
    (labRoute as Record<string, unknown>).routeMode !== "manual_review" ||
    (labRoute as Record<string, unknown>).manualPacketAllowed !== true ||
    (labRoute as Record<string, unknown>).seamlessExchangeEligible !== false ||
    (labRoute as Record<string, unknown>).synthetic !== true ||
    !Array.isArray(summaryBindings) ||
    summaryBindings.length !== 3
  ) {
    throw new Error("Malformed synthetic trial lab route response");
  }

  const typedLabRoute = labRoute as CaseProofSyntheticTrialLabRoute["labRoute"];
  const parsedBindings = summaryBindings.map((binding, index) => {
    if (typeof binding !== "object" || binding === null || Array.isArray(binding)) {
      throw new Error("Malformed synthetic trial lab route response");
    }
    const typedBinding = binding as Record<string, unknown>;
    const expectedBindingKeys = ["summaryId", "displayOrder", "labDirectoryEntryId"];
    if (
      Object.keys(typedBinding).length !== expectedBindingKeys.length ||
      !expectedBindingKeys.every((key) => Object.prototype.hasOwnProperty.call(typedBinding, key)) ||
      !isUuid(typedBinding.summaryId) ||
      typedBinding.displayOrder !== index + 1 ||
      typedBinding.labDirectoryEntryId !== typedLabRoute.labDirectoryEntryId
    ) {
      throw new Error("Malformed synthetic trial lab route response");
    }
    return Object.freeze({
      summaryId: typedBinding.summaryId,
      displayOrder: typedBinding.displayOrder as number,
      labDirectoryEntryId: typedBinding.labDirectoryEntryId as string
    });
  });

  if (new Set(parsedBindings.map((binding) => binding.summaryId)).size !== parsedBindings.length) {
    throw new Error("Malformed synthetic trial lab route response");
  }

  return Object.freeze({
    workspaceId: source.workspaceId,
    labRoute: Object.freeze({
      labDirectoryEntryId: typedLabRoute.labDirectoryEntryId,
      displayName: typedLabRoute.displayName,
      routeMode: "manual_review",
      manualPacketAllowed: true,
      seamlessExchangeEligible: false,
      synthetic: true
    }),
    summaryBindings: Object.freeze(parsedBindings)
  });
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

function parseCaseProofSyntheticTrialEvaluationReceipt(
  value: unknown
): CaseProofSyntheticTrialEvaluationReceipt {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial evaluation receipt response");
  }
  const source = value as Record<string, unknown>;
  const expectedKeys = [
    "workspaceId",
    "contractVersion",
    "receiptType",
    "status",
    "evaluationVersion",
    "synthetic",
    "sourceReportBackRevision",
    "recordedAt",
    "approval",
    "humanVerification",
    "staging",
    "production",
    "phi"
  ] as const;
  if (
    !hasExactKeys(source, expectedKeys) ||
    !isUuid(source.workspaceId) ||
    source.contractVersion !== 1 ||
    source.receiptType !== "synthetic_trial_evaluation" ||
    source.status !== "recorded" ||
    source.evaluationVersion !== 1 ||
    source.synthetic !== true ||
    typeof source.sourceReportBackRevision !== "number" ||
    !Number.isSafeInteger(source.sourceReportBackRevision) ||
    source.sourceReportBackRevision < 1 ||
    typeof source.recordedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(source.recordedAt) ||
    Number.isNaN(Date.parse(source.recordedAt)) ||
    source.approval !== "not_granted" ||
    source.humanVerification !== "not_proven" ||
    source.staging !== "not_started" ||
    source.production !== "closed" ||
    source.phi !== "excluded"
  ) {
    throw new Error("Malformed synthetic trial evaluation receipt response");
  }
  return Object.freeze({
    workspaceId: source.workspaceId,
    contractVersion: 1,
    receiptType: "synthetic_trial_evaluation",
    status: "recorded",
    evaluationVersion: 1,
    synthetic: true,
    sourceReportBackRevision: source.sourceReportBackRevision,
    recordedAt: source.recordedAt,
    approval: "not_granted",
    humanVerification: "not_proven",
    staging: "not_started",
    production: "closed",
    phi: "excluded"
  });
}

function parseImprovementBatchReceipt(value: unknown): ImprovementBatchReceipt {
  const source = objectRecord(value);
  if (
    !source ||
    !hasExactKeys(source, ["schemaVersion", "accepted", "duplicates", "expiredPruned"]) ||
    source.schemaVersion !== "ccm.improvementEventBatch.v1" ||
    !Number.isSafeInteger(source.accepted) || (source.accepted as number) < 0 ||
    !Number.isSafeInteger(source.duplicates) || (source.duplicates as number) < 0 ||
    !Number.isSafeInteger(source.expiredPruned) || (source.expiredPruned as number) < 0
  ) {
    throw new Error("Malformed improvement event receipt");
  }
  return Object.freeze({
    schemaVersion: "ccm.improvementEventBatch.v1",
    accepted: source.accepted as number,
    duplicates: source.duplicates as number,
    expiredPruned: source.expiredPruned as number
  });
}

function parseImprovementSummary(value: unknown): ImprovementSummary {
  const source = objectRecord(value);
  const eventsByType = source?.eventsByType;
  const eventsByRole = source?.eventsByRole;
  const allowedEventTypes = new Set<string>(improvementSummaryEventTypes);
  const allowedRoles = new Set(["owner", "admin", "operator", "viewer"]);
  if (
    !source ||
    !hasExactKeys(source, [
      "schemaVersion", "windowDays", "totalEventCount", "lastEventAt", "eventsByType", "contributorCount",
      "roleBreakdownSuppressed", "eventsByRole"
    ]) ||
    source.schemaVersion !== "1.0.0" || source.windowDays !== 90 ||
    !Number.isSafeInteger(source.totalEventCount) || (source.totalEventCount as number) < 0 ||
    !(source.lastEventAt === null || isIsoDateTime(source.lastEventAt)) ||
    !Array.isArray(eventsByType) ||
    !Number.isSafeInteger(source.contributorCount) || (source.contributorCount as number) < 0 ||
    typeof source.roleBreakdownSuppressed !== "boolean" ||
    !(eventsByRole === null || Array.isArray(eventsByRole))
  ) {
    throw new Error("Malformed improvement summary");
  }
  if ((source.totalEventCount === 0) !== (source.lastEventAt === null)) {
    throw new Error("Contradictory improvement summary");
  }
  const parsedEvents = eventsByType.map((item) => {
    const row = objectRecord(item);
    if (
      !row || !hasExactKeys(row, ["eventType", "count"]) || !allowedEventTypes.has(String(row.eventType)) ||
      !Number.isSafeInteger(row.count) || (row.count as number) < 0
    ) {
      throw new Error("Malformed improvement summary");
    }
    return Object.freeze({ eventType: row.eventType as ImprovementSummary["eventsByType"][number]["eventType"], count: row.count as number });
  });
  if (new Set(parsedEvents.map((row) => row.eventType)).size !== parsedEvents.length ||
      parsedEvents.reduce((total, row) => total + row.count, 0) !== source.totalEventCount) {
    throw new Error("Contradictory improvement summary");
  }
  if (source.roleBreakdownSuppressed && eventsByRole !== null) {
    throw new Error("Contradictory improvement summary");
  }
  if (!source.roleBreakdownSuppressed && (source.contributorCount as number) < 5) {
    throw new Error("Contradictory improvement summary");
  }
  if (!source.roleBreakdownSuppressed && !Array.isArray(eventsByRole)) {
    throw new Error("Contradictory improvement summary");
  }
  const parsedRoles = eventsByRole === null ? null : eventsByRole.map((item) => {
    const row = objectRecord(item);
    if (
      !row || !hasExactKeys(row, ["role", "count"]) || !allowedRoles.has(String(row.role)) ||
      !Number.isSafeInteger(row.count) || (row.count as number) < 0
    ) {
      throw new Error("Malformed improvement summary");
    }
    return Object.freeze({ role: row.role as string, count: row.count as number });
  });
  if (parsedRoles && (
    new Set(parsedRoles.map((row) => row.role)).size !== parsedRoles.length ||
    parsedRoles.reduce((total, row) => total + row.count, 0) !== source.totalEventCount
  )) {
    throw new Error("Contradictory improvement summary");
  }
  return Object.freeze({
    schemaVersion: "1.0.0",
    windowDays: 90,
    totalEventCount: source.totalEventCount as number,
    lastEventAt: source.lastEventAt as string | null,
    eventsByType: Object.freeze(parsedEvents),
    contributorCount: source.contributorCount as number,
    roleBreakdownSuppressed: source.roleBreakdownSuppressed,
    eventsByRole: parsedRoles
  });
}

function parseImprovementConfig(value: unknown): ImprovementConfig {
  const source = objectRecord(value);
  const shortcuts = source?.optionalShortcuts;
  const validShortcuts = new Set(["new_case", "scan_packet", "review_queue", "sync_status"]);
  if (
    !source ||
    !hasExactKeys(source, [
      "schemaVersion", "configVersion", "source", "activeReleaseId", "rollbackAvailable", "layoutDensity",
      "defaultTab", "defaultSort", "optionalShortcuts", "workflowPresentation"
    ]) ||
    source.schemaVersion !== "1.0.0" || !safeSyntheticVisionIdentifier(source.configVersion) ||
    !["builtin", "release"].includes(String(source.source)) ||
    !(source.activeReleaseId === null || isUuid(source.activeReleaseId)) ||
    typeof source.rollbackAvailable !== "boolean" ||
    !["compact", "comfortable"].includes(String(source.layoutDensity)) ||
    !["overview", "cases", "tasks", "caseproof"].includes(String(source.defaultTab)) ||
    !["updated_desc", "due_date_asc", "priority_desc"].includes(String(source.defaultSort)) ||
    !Array.isArray(shortcuts) || shortcuts.length > 4 ||
    shortcuts.some((shortcut) => typeof shortcut !== "string" || !validShortcuts.has(shortcut)) ||
    new Set(shortcuts).size !== shortcuts.length ||
    !["guided", "standard"].includes(String(source.workflowPresentation))
  ) {
    throw new Error("Malformed improvement configuration");
  }
  if (
    (source.source === "builtin" && (source.activeReleaseId !== null || source.rollbackAvailable !== false)) ||
    (source.source === "release" && (!isUuid(source.activeReleaseId) || source.rollbackAvailable !== true))
  ) {
    throw new Error("Contradictory improvement configuration");
  }
  return Object.freeze({
    schemaVersion: "1.0.0",
    configVersion: source.configVersion as string,
    source: source.source as ImprovementConfig["source"],
    activeReleaseId: source.activeReleaseId as string | null,
    rollbackAvailable: source.rollbackAvailable,
    layoutDensity: source.layoutDensity as ImprovementConfig["layoutDensity"],
    defaultTab: source.defaultTab as ImprovementConfig["defaultTab"],
    defaultSort: source.defaultSort as ImprovementConfig["defaultSort"],
    optionalShortcuts: Object.freeze([...shortcuts] as ImprovementConfig["optionalShortcuts"][number][]),
    workflowPresentation: source.workflowPresentation as ImprovementConfig["workflowPresentation"]
  });
}

function parseCaseProofSyntheticTrialObservation(
  value: unknown
): CaseProofSyntheticTrialObservation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial observation response");
  }
  const source = value as Record<string, unknown>;
  const conditions = source.sessionConditions;
  const frictionCategories = source.frictionCategories;
  const expectedKeys = [
    "workspaceId",
    "contractVersion",
    "observationVersion",
    "status",
    "sourceReportBackRevision",
    "frictionCategories",
    "facilitatedSessionContext",
    "sessionConditions",
    "recordedAt",
    "observationScope",
    "independentHumanIdentity",
    "outsideLabValidation",
    "approval",
    "production",
    "phi"
  ] as const;
  if (
    !hasExactKeys(source, expectedKeys) ||
    !isUuid(source.workspaceId) ||
    source.contractVersion !== 1 ||
    ![1, 2].includes(Number(source.observationVersion)) ||
    source.status !== "recorded" ||
    typeof source.sourceReportBackRevision !== "number" ||
    !Number.isSafeInteger(source.sourceReportBackRevision) ||
    source.sourceReportBackRevision < 1 ||
    !Array.isArray(frictionCategories) ||
    frictionCategories.length >
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.length ||
    frictionCategories.some(
      (category) =>
        typeof category !== "string" ||
        !CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.includes(
          category as CaseProofSyntheticTrialObservationFrictionCategory
        )
    ) ||
    new Set(frictionCategories).size !== frictionCategories.length ||
    !(
      (source.observationVersion === 1 && source.facilitatedSessionContext === "not_recorded") ||
      (source.observationVersion === 2 &&
        typeof source.facilitatedSessionContext === "string" &&
        CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
          source.facilitatedSessionContext as CaseProofSyntheticTrialFacilitatedSessionContext
        ))
    ) ||
    typeof conditions !== "object" ||
    conditions === null ||
    Array.isArray(conditions) ||
    !hasExactKeys(conditions as Record<string, unknown>, [
      "participantControlledBrowser",
      "visibleGuidanceOnly",
      "syntheticDataOnly"
    ]) ||
    (conditions as Record<string, unknown>).participantControlledBrowser !== true ||
    (conditions as Record<string, unknown>).visibleGuidanceOnly !== true ||
    (conditions as Record<string, unknown>).syntheticDataOnly !== true ||
    typeof source.recordedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(source.recordedAt) ||
    Number.isNaN(Date.parse(source.recordedAt)) ||
    source.observationScope !== "facilitated_internal_synthetic" ||
    source.independentHumanIdentity !== "not_proven" ||
    source.outsideLabValidation !== "not_claimed" ||
    source.approval !== "not_granted" ||
    source.production !== "closed" ||
    source.phi !== "excluded"
  ) {
    throw new Error("Malformed synthetic trial observation response");
  }
  return Object.freeze({
    workspaceId: source.workspaceId,
    contractVersion: 1,
    observationVersion: source.observationVersion as 1 | 2,
    status: "recorded",
    sourceReportBackRevision: source.sourceReportBackRevision,
    frictionCategories: Object.freeze(
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter((category) =>
        frictionCategories.includes(category)
      )
    ),
    facilitatedSessionContext: source.facilitatedSessionContext as
      | CaseProofSyntheticTrialFacilitatedSessionContext
      | "not_recorded",
    sessionConditions: Object.freeze({
      participantControlledBrowser: true,
      visibleGuidanceOnly: true,
      syntheticDataOnly: true
    }),
    recordedAt: source.recordedAt,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded"
  });
}

function parseCaseProofSyntheticTrialFollowUpRetest(
  value: unknown
): CaseProofSyntheticTrialFollowUpRetest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial follow-up retest response");
  }
  const source = value as Record<string, unknown>;
  const focusCategories = source.focusCategories;
  const expectedKeys = [
    "workspaceId",
    "contractVersion",
    "retestVersion",
    "status",
    "sourceReportBackRevision",
    "focusCategories",
    "facilitatedSessionContext",
    "preparedAt",
    "attempt",
    "attemptLimit",
    "observationScope",
    "independentHumanIdentity",
    "outsideLabValidation",
    "approval",
    "production",
    "phi"
  ];
  if (
    !hasExactKeys(source, expectedKeys) ||
    !isUuid(source.workspaceId) ||
    source.contractVersion !== 1 ||
    source.retestVersion !== 1 ||
    source.status !== "prepared" ||
    typeof source.sourceReportBackRevision !== "number" ||
    !Number.isSafeInteger(source.sourceReportBackRevision) ||
    source.sourceReportBackRevision < 1 ||
    !Array.isArray(focusCategories) ||
    focusCategories.length < 1 ||
    focusCategories.length >
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.length ||
    focusCategories.some(
      (category) =>
        typeof category !== "string" ||
        !CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.includes(
          category as CaseProofSyntheticTrialObservationFrictionCategory
        )
    ) ||
    new Set(focusCategories).size !== focusCategories.length ||
    !(
      source.facilitatedSessionContext === "not_recorded" ||
      (typeof source.facilitatedSessionContext === "string" &&
        CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
          source.facilitatedSessionContext as CaseProofSyntheticTrialFacilitatedSessionContext
        ))
    ) ||
    typeof source.preparedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T/iu.test(source.preparedAt) ||
    Number.isNaN(Date.parse(source.preparedAt)) ||
    source.attempt !== 2 ||
    source.attemptLimit !== 2 ||
    source.observationScope !== "facilitated_internal_synthetic" ||
    source.independentHumanIdentity !== "not_proven" ||
    source.outsideLabValidation !== "not_claimed" ||
    source.approval !== "not_granted" ||
    source.production !== "closed" ||
    source.phi !== "excluded"
  ) {
    throw new Error("Malformed synthetic trial follow-up retest response");
  }
  return Object.freeze({
    workspaceId: source.workspaceId,
    contractVersion: 1,
    retestVersion: 1,
    status: "prepared",
    sourceReportBackRevision: source.sourceReportBackRevision,
    focusCategories: Object.freeze(
      CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter((category) =>
        focusCategories.includes(category)
      )
    ),
    facilitatedSessionContext: source.facilitatedSessionContext as
      | CaseProofSyntheticTrialFacilitatedSessionContext
      | "not_recorded",
    preparedAt: source.preparedAt,
    attempt: 2,
    attemptLimit: 2,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded"
  });
}

function parseCaseProofSyntheticTrialParticipantReportBack(
  value: unknown
): CaseProofSyntheticTrialParticipantReportBack {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial participant report-back response");
  }
  const source = value as Record<string, unknown>;
  const expectedKeys = [
    "workspaceId",
    "participantStatus",
    "stage",
    "reportBack",
    "evaluationReceipt",
    "observation"
  ];
  if (
    Object.keys(source).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(source, key)) ||
    !isUuid(source.workspaceId) ||
    !["not_invited", "claim_pending", "joined"].includes(
      String(source.participantStatus)
    ) ||
    ![
      "not_prepared",
      "ready_for_tester",
      "joined",
      "setup",
      "review",
      "report_back",
      "readout"
    ].includes(String(source.stage)) ||
    (source.participantStatus === "not_invited" && source.stage !== "not_prepared") ||
    (source.participantStatus === "claim_pending" && source.stage !== "ready_for_tester") ||
    (source.participantStatus === "joined" &&
      !["joined", "setup", "review", "report_back", "readout"].includes(String(source.stage)))
  ) {
    throw new Error("Malformed synthetic trial participant report-back response");
  }
  const reportBack =
    source.reportBack === null
      ? null
      : parseCaseProofSyntheticTrialReportBack(source.reportBack);
  const evaluationReceipt =
    source.evaluationReceipt === null
      ? null
      : parseCaseProofSyntheticTrialEvaluationReceipt(source.evaluationReceipt);
  const observation =
    source.observation === null
      ? null
      : parseCaseProofSyntheticTrialObservation(source.observation);
  if (
    (source.participantStatus !== "joined" && reportBack !== null) ||
    (source.participantStatus !== "joined" && evaluationReceipt !== null) ||
    (!["report_back", "readout"].includes(String(source.stage)) && reportBack !== null) ||
    (source.stage === "readout" && evaluationReceipt === null) ||
    (source.stage !== "readout" && evaluationReceipt !== null) ||
    (source.stage !== "readout" && observation !== null) ||
    (reportBack !== null && reportBack.workspaceId !== source.workspaceId) ||
    (evaluationReceipt !== null &&
      (reportBack === null ||
        evaluationReceipt.workspaceId !== source.workspaceId ||
        evaluationReceipt.sourceReportBackRevision !== reportBack.revision ||
        ![
          reportBack.workflowClarity,
          reportBack.packetEvidenceClarity,
          reportBack.missingInformationClarity,
          reportBack.routeOwnerClarity,
          reportBack.trialReadoutClarity
        ].every((choice) => choice !== "unanswered")))
    ||
    (observation !== null &&
      (evaluationReceipt === null ||
        observation.workspaceId !== source.workspaceId ||
        observation.sourceReportBackRevision !==
          evaluationReceipt.sourceReportBackRevision))
  ) {
    throw new Error("Malformed synthetic trial participant report-back response");
  }
  return {
    workspaceId: source.workspaceId,
    participantStatus:
      source.participantStatus as CaseProofSyntheticTrialParticipantReportBack["participantStatus"],
    stage: source.stage as CaseProofSyntheticTrialParticipantReportBack["stage"],
    reportBack,
    evaluationReceipt,
    observation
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

function parseCaseProofSyntheticTrialMissingInformationResolution(
  value: unknown
): CaseProofSyntheticTrialMissingInformationResolution {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial missing-information resolution response");
  }
  const source = value as Record<string, unknown>;
  if (
    Object.keys(source).length !== 6 ||
    typeof source.workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
      source.workspaceId
    ) ||
    typeof source.summaryId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
      source.summaryId
    ) ||
    source.displayOrder !== 1 ||
    source.resolutionState !== "recorded" ||
    source.revision !== 1 ||
    typeof source.sourceReviewRevision !== "number" ||
    !Number.isSafeInteger(source.sourceReviewRevision) ||
    source.sourceReviewRevision < 1
  ) {
    throw new Error("Malformed synthetic trial missing-information resolution response");
  }
  return {
    workspaceId: source.workspaceId,
    summaryId: source.summaryId,
    displayOrder: 1,
    resolutionState: "recorded",
    revision: 1,
    sourceReviewRevision: source.sourceReviewRevision
  };
}

function parseCaseProofSyntheticTrialProductionHoldChoice(
  value: unknown
): CaseProofSyntheticTrialProductionHoldChoice {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial production-hold choice response");
  }
  const source = value as Record<string, unknown>;
  if (
    Object.keys(source).length !== 7 ||
    typeof source.workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
      source.workspaceId
    ) ||
    typeof source.summaryId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
      source.summaryId
    ) ||
    source.displayOrder !== 1 ||
    (source.choice !== "hold_for_missing_information" &&
      source.choice !== "continue_human_review") ||
    typeof source.revision !== "number" ||
    !Number.isSafeInteger(source.revision) ||
    source.revision < 1 ||
    typeof source.sourceReviewRevision !== "number" ||
    !Number.isSafeInteger(source.sourceReviewRevision) ||
    source.sourceReviewRevision < 1 ||
    source.sourceResolutionRevision !== 1
  ) {
    throw new Error("Malformed synthetic trial production-hold choice response");
  }
  return {
    workspaceId: source.workspaceId,
    summaryId: source.summaryId,
    displayOrder: 1,
    choice: source.choice,
    revision: source.revision,
    sourceReviewRevision: source.sourceReviewRevision,
    sourceResolutionRevision: 1
  };
}

function parseCaseProofSyntheticTrialHandoffRehearsal(
  value: unknown
): CaseProofSyntheticTrialHandoffRehearsal {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Malformed synthetic trial handoff rehearsal response");
  }
  const source = value as Record<string, unknown>;
  const expectedKeys = [
    "workspaceId",
    "summaryId",
    "displayOrder",
    "labDirectoryEntryId",
    "state",
    "followUpRequired",
    "revision"
  ];
  const canonicalRevision =
    source.state === "not_started"
      ? 0
      : source.state === "rehearsal_prepared"
        ? 1
        : source.state === "rehearsal_recorded"
          ? 2
          : null;
  if (
    Object.keys(source).length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(source, key)) ||
    !isUuid(source.workspaceId) ||
    !isUuid(source.summaryId) ||
    !Number.isSafeInteger(source.displayOrder) ||
    (source.displayOrder as number) < 1 ||
    (source.displayOrder as number) > 3 ||
    !isUuid(source.labDirectoryEntryId) ||
    !CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES.includes(
      source.state as CaseProofSyntheticTrialHandoffRehearsalState
    ) ||
    typeof source.followUpRequired !== "boolean" ||
    !Number.isSafeInteger(source.revision) ||
    source.revision !== canonicalRevision
  ) {
    throw new Error("Malformed synthetic trial handoff rehearsal response");
  }
  return Object.freeze({
    workspaceId: source.workspaceId as string,
    summaryId: source.summaryId as string,
    displayOrder: source.displayOrder as number,
    labDirectoryEntryId: source.labDirectoryEntryId as string,
    state: source.state as CaseProofSyntheticTrialHandoffRehearsalState,
    followUpRequired: source.followUpRequired,
    revision: source.revision as number
  });
}

function parseCaseProofSyntheticTrialWorkspaceSnapshot(
  value: unknown
): CaseProofSyntheticTrialWorkspaceSnapshot {
  const malformed = () => new Error("Malformed synthetic trial workspace snapshot response");
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw malformed();
  }

  const source = value as Record<string, unknown>;
  const expectedKeys = [
    "workspace",
    "participantStatus",
    "onboardingProgress",
    "caseSummaries",
    "labRoute",
    "summaryBindings",
    "reviewProgress",
    "handoffRehearsals",
    "reportBackState",
    "reportBack",
    "evaluationReceipt"
  ] as const;
  if (
    !hasExactKeys(source, expectedKeys) ||
    !["not_invited", "claim_pending", "joined"].includes(String(source.participantStatus)) ||
    !["locked", "ready"].includes(String(source.reportBackState)) ||
    typeof source.workspace !== "object" ||
    source.workspace === null ||
    Array.isArray(source.workspace) ||
    !hasExactKeys(source.workspace as Record<string, unknown>, [
      "workspaceId",
      "accountKind",
      "environment",
      "synthetic",
      "membershipRole"
    ]) ||
    typeof source.onboardingProgress !== "object" ||
    source.onboardingProgress === null ||
    Array.isArray(source.onboardingProgress) ||
    !hasExactKeys(source.onboardingProgress as Record<string, unknown>, [
      "workspaceId",
      "completedStepIds",
      "revision"
    ]) ||
    !Array.isArray(source.caseSummaries) ||
    source.caseSummaries.length !== 3 ||
    typeof source.labRoute !== "object" ||
    source.labRoute === null ||
    Array.isArray(source.labRoute) ||
    !Array.isArray(source.summaryBindings) ||
    source.summaryBindings.length !== 3 ||
    !Array.isArray(source.reviewProgress) ||
    source.reviewProgress.length !== 3 ||
    !Array.isArray(source.handoffRehearsals) ||
    source.handoffRehearsals.length !== 3
  ) {
    throw malformed();
  }

  try {
    const workspace = parseCaseProofSyntheticTrialWorkspace(source.workspace);
    const onboardingProgress = parseCaseProofSyntheticTrialOnboardingProgress(
      source.onboardingProgress
    );
    const rawCompletedStepIds = (
      source.onboardingProgress as Record<string, unknown>
    ).completedStepIds;
    if (
      !Array.isArray(rawCompletedStepIds) ||
      rawCompletedStepIds.length !== onboardingProgress.completedStepIds.length ||
      rawCompletedStepIds.some(
        (stepId, index) => stepId !== onboardingProgress.completedStepIds[index]
      )
    ) {
      throw malformed();
    }

    const caseSummaries = source.caseSummaries.map(parseCaseProofSyntheticTrialCaseSummary);
    const route = parseCaseProofSyntheticTrialLabRoute({
      workspaceId: workspace.workspaceId,
      labRoute: source.labRoute,
      summaryBindings: source.summaryBindings
    });
    const reviewProgress = source.reviewProgress.map((entry) => {
      const parsed = parseCaseProofSyntheticTrialReviewProgress(entry);
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        throw malformed();
      }
      const rawCheckpointIds = (entry as Record<string, unknown>).completedCheckpointIds;
      if (
        !Array.isArray(rawCheckpointIds) ||
        rawCheckpointIds.length !== parsed.completedCheckpointIds.length ||
        rawCheckpointIds.some(
          (checkpointId, index) => checkpointId !== parsed.completedCheckpointIds[index]
        )
      ) {
        throw malformed();
      }
      return parsed;
    });
    const handoffRehearsals = source.handoffRehearsals.map(
      parseCaseProofSyntheticTrialHandoffRehearsal
    );
    const reportBack =
      source.reportBack === null
        ? null
        : (() => {
            if (
              typeof source.reportBack !== "object" ||
              Array.isArray(source.reportBack) ||
              !hasExactKeys(source.reportBack as Record<string, unknown>, [
                "workspaceId",
                "workflowClarity",
                "packetEvidenceClarity",
                "missingInformationClarity",
                "routeOwnerClarity",
                "trialReadoutClarity",
                "revision"
              ])
            ) {
              throw malformed();
            }
            return parseCaseProofSyntheticTrialReportBack(source.reportBack);
          })();
    const evaluationReceipt =
      source.evaluationReceipt === null
        ? null
        : parseCaseProofSyntheticTrialEvaluationReceipt(source.evaluationReceipt);

    const workspaceId = workspace.workspaceId;
    const labDirectoryEntryId = route.labRoute.labDirectoryEntryId;
    const reportBackReady = source.reportBackState === "ready";
    const onboardingComplete =
      onboardingProgress.completedStepIds.length ===
        CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.length &&
      CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS.every(
        (stepId, index) => onboardingProgress.completedStepIds[index] === stepId
      );
    const reviewComplete = reviewProgress.every(
      (entry) =>
        entry.completedCheckpointIds.length ===
          CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.length &&
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.every(
          (checkpointId, index) => entry.completedCheckpointIds[index] === checkpointId
        )
    );
    const rehearsalsComplete = handoffRehearsals.every(
      (entry) => entry.state === "rehearsal_recorded"
    );
    const reportBackIsInitial =
      reportBack?.revision === 0 &&
      [
        reportBack.workflowClarity,
        reportBack.packetEvidenceClarity,
        reportBack.missingInformationClarity,
        reportBack.routeOwnerClarity,
        reportBack.trialReadoutClarity
      ].some((choice) => choice !== "unanswered");

    if (
      onboardingProgress.workspaceId !== workspaceId ||
      (workspace.membershipRole === "operator" && source.participantStatus !== "joined") ||
      caseSummaries.some((summary, index) => summary.displayOrder !== index + 1) ||
      new Set(caseSummaries.map((summary) => summary.summaryId)).size !== 3 ||
      route.workspaceId !== workspaceId ||
      route.summaryBindings.some(
        (binding, index) =>
          binding.displayOrder !== index + 1 ||
          binding.summaryId !== caseSummaries[index]?.summaryId ||
          binding.labDirectoryEntryId !== labDirectoryEntryId
      ) ||
      reviewProgress.some(
        (entry, index) =>
          entry.workspaceId !== workspaceId ||
          entry.displayOrder !== index + 1 ||
          entry.summaryId !== caseSummaries[index]?.summaryId
      ) ||
      handoffRehearsals.some(
        (entry, index) =>
          entry.workspaceId !== workspaceId ||
          entry.displayOrder !== index + 1 ||
          entry.summaryId !== caseSummaries[index]?.summaryId ||
          entry.labDirectoryEntryId !== labDirectoryEntryId ||
          (entry.state === "not_started" && entry.followUpRequired)
      ) ||
      reportBackReady !== (onboardingComplete && reviewComplete && rehearsalsComplete) ||
      reportBackReady !== (reportBack !== null) ||
      (reportBack !== null && reportBack.workspaceId !== workspaceId) ||
      reportBackIsInitial ||
      (evaluationReceipt !== null &&
        (reportBack === null ||
          evaluationReceipt.workspaceId !== workspaceId ||
          evaluationReceipt.sourceReportBackRevision !== reportBack.revision ||
          ![
            reportBack.workflowClarity,
            reportBack.packetEvidenceClarity,
            reportBack.missingInformationClarity,
            reportBack.routeOwnerClarity,
            reportBack.trialReadoutClarity
          ].every((choice) => choice !== "unanswered")))
    ) {
      throw malformed();
    }

    return Object.freeze({
      workspace: Object.freeze(workspace),
      participantStatus:
        source.participantStatus as CaseProofSyntheticTrialWorkspaceSnapshot["participantStatus"],
      onboardingProgress: Object.freeze({
        ...onboardingProgress,
        completedStepIds: Object.freeze([...onboardingProgress.completedStepIds])
      }),
      caseSummaries: Object.freeze(caseSummaries.map((summary) => Object.freeze(summary))),
      labRoute: route.labRoute,
      summaryBindings: route.summaryBindings,
      reviewProgress: Object.freeze(
        reviewProgress.map((entry) =>
          Object.freeze({
            ...entry,
            completedCheckpointIds: Object.freeze([...entry.completedCheckpointIds])
          })
        )
      ),
      handoffRehearsals: Object.freeze(handoffRehearsals),
      reportBackState:
        source.reportBackState as CaseProofSyntheticTrialWorkspaceSnapshot["reportBackState"],
      reportBack: reportBack === null ? null : Object.freeze(reportBack),
      evaluationReceipt:
        evaluationReceipt === null ? null : Object.freeze(evaluationReceipt)
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw malformed();
  }
}

export function createApiClient({
  baseUrl,
  getSession,
  onSessionExpired,
  onUnauthorized,
  onStaffLinkInactive,
  onWritesPaused,
  devAuthEnabled,
  authMode
}: CreateApiClientOptions): ApiClient {
  function responseError(response: Response, body: unknown, session: Session | null) {
    const error = new ApiError(response.status, body, response.headers?.get("X-Request-Id"));
    if (session && isStaffLinkInactive(error)) onStaffLinkInactive?.(session);
    return error;
  }

  function setRequestAuthHeaders(headers: Headers) {
    const session = getSession();
    if (session && isSessionExpired(session)) {
      onSessionExpired?.(session);
      throw new SessionExpiredError();
    }
    for (const [key, value] of Object.entries(authHeaders(session, devAuthEnabled, authMode))) {
      if (value) headers.set(key, value);
    }
    return session;
  }

  async function request<T>(path: string, init: RequestInit = {}, optionalEndpoint = false): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body && !isFormData(init.body)) {
      headers.set("Content-Type", "application/json");
    }
    const session = setRequestAuthHeaders(headers);
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      credentials: "omit"
    });
    if (response.status === 401 && session) onUnauthorized?.(session, optionalEndpoint);
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      // An error status is reported even when its body cannot be read.
      if (response.ok) throw error;
      throw new ApiError(response.status, null, response.headers?.get("X-Request-Id"));
    }
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch (error) {
      // An error status is reported even when its body cannot be decoded.
      if (response.ok) throw error;
    }
    if (!response.ok) {
      const error = responseError(response, body, session);
      if (isWritesPaused(error)) onWritesPaused?.();
      throw error;
    }
    return body as T;
  }

  function requestOptional<T>(path: string, init?: RequestInit): Promise<T> {
    return request<T>(path, init, true);
  }

  async function requestSyntheticVisionImage(path: string): Promise<string> {
    const headers = new Headers({ Accept: "image/png" });
    const session = setRequestAuthHeaders(headers);
    const response = await fetch(`${baseUrl}${path}`, {
      headers,
      credentials: "omit"
    });
    if (response.status === 401 && session) onUnauthorized?.(session, true);
    if (!response.ok) {
      let body: unknown = null;
      try {
        const text = await response.text();
        body = text ? JSON.parse(text) : null;
      } catch {
        body = null;
      }
      throw responseError(response, body, session);
    }
    if (response.headers.get("content-type")?.split(";", 1)[0]?.trim() !== "image/png") {
      throw new Error("Malformed CaseProof synthetic vision asset response");
    }
    const blob = await response.blob();
    if (blob.size < 1 || blob.size > 8 * 1024 * 1024) {
      throw new Error("Malformed CaseProof synthetic vision asset response");
    }
    return URL.createObjectURL(blob);
  }

  return {
    health: () => request<HealthResponse>("/health"),
    me: (init) => request<AuthenticatedActor>("/v1/me", { signal: init?.signal }),
    listStaffLinks: async (signal) => {
      try {
        return (await requestOptional<{ staffLinks: StaffLink[] }>("/v1/staff-links", { signal })).staffLinks;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    saveStaffLink: async (loginKey, edit, version) => {
      // Browsers normalize these path segments even when the dots are escaped.
      if (loginKey === "." || loginKey === "..") {
        throw new ApiError(400, { error: "unsupported_login_key" });
      }
      return requestOptional<StaffLink>("/v1/staff-links/" + encodeURIComponent(loginKey), {
        method: "PUT",
        headers: { "If-Match": '"' + version + '"' },
        body: JSON.stringify(edit)
      });
    },
    listCases: async () => (await request<{ data: CDLCaseSyncEnvelope[] }>("/v1/cdl-cases")).data,
    getCase: (id) => request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${id}`),
    listArchivedCases: (cursor) =>
      request<ArchivedCasesPageResult>(`/v1/archived-cdl-cases${pageQuery(cursor)}`),
    getArchivedCase: (id) =>
      request<CDLCaseSyncEnvelope>(`/v1/archived-cdl-cases/${encodeURIComponent(id)}`),
    createCase: (payload, init) =>
      request<CDLCaseSyncEnvelope>("/v1/cdl-cases", {
        method: "POST",
        body: JSON.stringify(payload),
        signal: init?.signal
      }),
    updateCase: (id, payload, init) =>
      request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
        signal: init?.signal
      }),
    deleteCase: (id) => request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${id}`, { method: "DELETE" }),
    unarchiveCase: (id, baseSyncVersion) =>
      request<CDLCaseSyncEnvelope>(`/v1/cdl-cases/${encodeURIComponent(id)}/unarchive`, {
        method: "POST",
        body: JSON.stringify({ baseSyncVersion })
      }),
    syncSince: async (since) =>
      (await request<{ data: CDLCaseSyncEnvelope[] }>(`/v1/sync/cdl-cases${since ? `?since=${encodeURIComponent(since)}` : ""}`))
        .data,
    auditForCase: (id, paging) => {
      const path = `/v1/audit/cdl-cases/${id}`;
      return request<AuditPage>(paging ? `${path}${pageQuery(paging.cursor)}` : path);
    },
    listSyncConflictAudit: (cursor) =>
      request<AuditPage>(`/v1/audit/cdl-cases${pageQuery(cursor)}`),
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
    listClinicSettings: async () => {
      try {
        return parseClinicSettings(await requestOptional<unknown>("/v1/settings/clinic"));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    getClinicSetting: async (section) => {
      const entry = parseClinicSetting(await requestOptional<unknown>("/v1/settings/clinic/" + section));
      if (entry.section !== section) throw new Error("Unexpected clinic settings section.");
      return entry;
    },
    saveClinicSetting: async ({ section, value }, version) => {
      const entry = parseClinicSetting(await requestOptional<unknown>("/v1/settings/clinic/" + section, {
        method: "PUT",
        headers: { "If-Match": '"' + version + '"' },
        body: JSON.stringify({ value })
      }));
      if (entry.section !== section) throw new Error("Unexpected clinic settings section.");
      return entry;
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
    listAuthoritativeDoctorContacts: async () => {
      const items: AuthoritativeDoctorContact[] = [];
      const seenCursors = new Set<string>();
      let cursor: string | undefined;
      try {
        for (;;) {
          const query = cursor ? "?" + new URLSearchParams({ cursor }) : "";
          const page: { doctorContacts: AuthoritativeDoctorContact[]; hasMore: boolean; nextCursor: string } =
            await requestOptional("/v1/doctor-contacts" + query);
          items.push(...page.doctorContacts);
          if (!page.hasMore) return items;
          cursor = page.nextCursor;
          if (!cursor || seenCursors.has(cursor)) throw new Error("Invalid doctor contact cursor.");
          seenCursors.add(cursor);
        }
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return null;
        throw error;
      }
    },
    saveDoctorContact: (id, edit, version) =>
      requestOptional<AuthoritativeDoctorContact>("/v1/doctor-contacts/" + encodeURIComponent(id), {
        method: "PUT",
        headers: { "If-Match": '"' + version + '"' },
        body: JSON.stringify(edit)
      }),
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
        if (isDeviceRecordDeleted(error)) throw error;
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
        if (isDeviceRecordDeleted(error)) throw error;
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
        if (isDeviceRecordDeleted(error)) throw error;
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
        if (isDeviceRecordDeleted(error)) throw error;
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
        return (await requestOptional<{ scopes: CaseProofAccountScope[] }>("/v1/caseproof/account-scopes")).scopes;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          return null;
        }
        throw error;
      }
    },
    listCaseProofLabDirectoryEntries: async () => {
      try {
        const response = await requestOptional<{ entries: unknown[] }>("/v1/caseproof/lab-directory");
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
      parseCaseProofRuntimePosture(await requestOptional<unknown>("/v1/internal/caseproof/runtime-posture")),
    getCaseProofSyntheticVisionReadiness: async () =>
      parseCaseProofSyntheticVisionReadiness(
        await requestOptional<unknown>("/v1/internal/caseproof/synthetic-vision/readiness")
      ),
    listCaseProofSyntheticVisionFixtures: async () =>
      parseCaseProofSyntheticVisionFixtures(
        await request<unknown>("/v1/internal/caseproof/synthetic-vision/fixtures")
      ),
    reviewCaseProofSyntheticVisionFixture: async (fixtureId) => {
      if (!safeSyntheticVisionIdentifier(fixtureId)) {
        throw new Error("Unknown CaseProof synthetic vision fixture");
      }
      return parseCaseProofSyntheticVisionReview(
        await request<unknown>("/v1/internal/caseproof/synthetic-vision/reviews", {
          method: "POST",
          body: JSON.stringify({
            schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
            fixtureId
          })
        })
      );
    },
    loadCaseProofSyntheticVisionAsset: async (fixtureId, assetId) => {
      if (!safeSyntheticVisionIdentifier(fixtureId) || !safeSyntheticVisionIdentifier(assetId)) {
        throw new Error("Unknown CaseProof synthetic vision asset");
      }
      return requestSyntheticVisionImage(
        `/v1/internal/caseproof/synthetic-vision/fixtures/${encodeURIComponent(fixtureId)}/assets/${encodeURIComponent(assetId)}`
      );
    },
    getCaseProofSyntheticVisionAssetAcceptance: async () => {
      try {
        const response = await request<unknown>(
          "/v1/internal/caseproof/synthetic-vision/asset-acceptance"
        );
        const envelope = objectRecord(response);
        if (envelope && hasExactKeys(envelope, ["receipt"]) && envelope.receipt === null) return null;
        return parseCaseProofSyntheticVisionAssetAcceptanceReceipt(response);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    getCaseProofSyntheticVisionTesterAdmissionAssetEvidence: async () =>
      parseCaseProofSyntheticVisionTesterAdmissionAssetEvidence(
        await request<unknown>(
          "/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence"
        )
      ),
    recordCaseProofSyntheticVisionAssetAcceptance: async (input) =>
      parseCaseProofSyntheticVisionAssetAcceptanceReceipt(
        await request<unknown>("/v1/internal/caseproof/synthetic-vision/asset-acceptance", {
          method: "PUT",
          body: JSON.stringify(input)
        })
      ),
    getCaseProofSyntheticVisionFacilitatedObservation: async () => {
      try {
        const response = await request<unknown>(
          "/v1/internal/caseproof/synthetic-vision/facilitated-observation"
        );
        const envelope = objectRecord(response);
        if (envelope && hasExactKeys(envelope, ["receipt"]) && envelope.receipt === null) {
          return { scopeStatus: "ready", receipt: null } as const;
        }
        return { scopeStatus: "ready", receipt: parseCaseProofSyntheticVisionObservationReceipt(response) } as const;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { scopeStatus: "missing", receipt: null } as const;
        }
        throw error;
      }
    },
    prepareCaseProofSyntheticVisionFacilitatedObservationScope: async () =>
      parseCaseProofSyntheticVisionObservationScopePreparation(
        await request<unknown>(
          "/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope",
          { method: "PUT" }
        )
      ),
    recordCaseProofSyntheticVisionFacilitatedObservation: async (input) =>
      parseCaseProofSyntheticVisionObservationReceipt(
        await request<unknown>("/v1/internal/caseproof/synthetic-vision/facilitated-observation", {
          method: "PUT",
          body: JSON.stringify(input)
        })
      ),
    closeCaseProofSyntheticVisionFacilitatedObservation: async (receipt) =>
      parseCaseProofSyntheticVisionObservationReceipt(
        await request<unknown>(
          `/v1/internal/caseproof/synthetic-vision/facilitated-observation/${encodeURIComponent(receipt.receiptId)}/closeout`,
          {
            method: "PUT",
            headers: { "If-Match": `\"${receipt.receiptId}:${receipt.revision}\"` },
            body: JSON.stringify({ schemaVersion: 1, closeoutChoice: "closed_synthetic_only" })
          }
        )
      ),
    postImprovementEvents: async (payload, init) => {
      if (payload.schemaVersion !== "ccm.improvementEventBatch.v1" || !Array.isArray(payload.events) || !payload.events.length) {
        throw new Error("Invalid improvement event batch");
      }
      const receipt = parseImprovementBatchReceipt(
        await requestOptional<unknown>("/v1/improvement/events/batch", {
          method: "POST",
          body: JSON.stringify(payload),
          signal: init?.signal
        })
      );
      if (receipt.accepted + receipt.duplicates !== payload.events.length) {
        throw new Error("Incomplete improvement event receipt");
      }
      return receipt;
    },
    getImprovementSummary: async () =>
      parseImprovementSummary(await requestOptional<unknown>("/v1/improvement/summary")),
    getImprovementConfig: async () =>
      parseImprovementConfig(await requestOptional<unknown>("/v1/improvement/config")),
    getCaseProofPacketReadiness: async (caseId) => {
      try {
        return parseCaseProofPacketReadiness(
          await requestOptional<unknown>(`/v1/caseproof/cases/${encodeURIComponent(caseId)}/readiness`)
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },
    getCaseProofSyntheticTrialWorkspace: async () => {
      try {
        const response = await requestOptional<{ workspace: unknown | null }>("/v1/caseproof/synthetic-trial-workspace");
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
    getCaseProofSyntheticTrialWorkspaceSnapshot: async () => {
      try {
        return {
          available: true,
          snapshot: parseCaseProofSyntheticTrialWorkspaceSnapshot(
            await request<unknown>(
              "/v1/caseproof/synthetic-trial-workspace/snapshot"
            )
          )
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, snapshot: null };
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
          !isUuid(response.workspaceId) ||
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
    getCaseProofSyntheticTrialInvitation: async () => {
      try {
        const response = await request<{ invitation: unknown | null }>(
          "/v1/caseproof/synthetic-trial-workspace/invitation"
        );
        if (
          typeof response !== "object" ||
          response === null ||
          Array.isArray(response) ||
          Object.keys(response).length !== 1 ||
          !Object.prototype.hasOwnProperty.call(response, "invitation")
        ) {
          throw new Error("Malformed synthetic trial invitation response");
        }
        return {
          available: true,
          invitation:
            response.invitation === null ? null : parseCaseProofSyntheticTrialInvitation(response.invitation)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, invitation: null };
        }
        throw error;
      }
    },
    createCaseProofSyntheticTrialInvitation: async (workspaceId) => {
      if (!isUuid(workspaceId)) {
        throw new Error("Invalid synthetic trial workspace id");
      }
      const response = await request<{ invitation: unknown; claimCode: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/invitation",
        {
          method: "POST",
          headers: { "If-Match": `"${workspaceId}"` }
        }
      );
      if (
        typeof response !== "object" ||
        response === null ||
        Array.isArray(response) ||
        Object.keys(response).length !== 2 ||
        !Object.prototype.hasOwnProperty.call(response, "invitation") ||
        !Object.prototype.hasOwnProperty.call(response, "claimCode") ||
        !syntheticTrialClaimCodePattern.test(String(response.claimCode))
      ) {
        throw new Error("Malformed synthetic trial invitation response");
      }
      const invitation = parseCaseProofSyntheticTrialInvitation(response.invitation);
      if (invitation.workspaceId !== workspaceId || invitation.status !== "pending" || invitation.acceptedAt !== null) {
        throw new Error("Malformed synthetic trial invitation response");
      }
      return {
        invitation,
        claimCode: response.claimCode as string
      };
    },
    revokeCaseProofSyntheticTrialInvitation: async (invitationId) => {
      if (!isUuid(invitationId)) {
        throw new Error("Invalid synthetic trial invitation id");
      }
      await request<unknown>("/v1/caseproof/synthetic-trial-workspace/invitation", {
        method: "DELETE",
        headers: { "If-Match": `"${invitationId}"` }
      });
    },
    replaceCaseProofSyntheticTrialInvitation: async (invitationId) => {
      if (!isUuid(invitationId)) {
        throw new Error("Invalid synthetic trial invitation id");
      }
      const response = await request<{ invitation: unknown; claimCode: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/invitation",
        {
          method: "PUT",
          headers: { "If-Match": `"${invitationId}"` }
        }
      );
      if (
        typeof response !== "object" ||
        response === null ||
        Array.isArray(response) ||
        Object.keys(response).length !== 2 ||
        !Object.prototype.hasOwnProperty.call(response, "invitation") ||
        !Object.prototype.hasOwnProperty.call(response, "claimCode") ||
        !syntheticTrialClaimCodePattern.test(String(response.claimCode))
      ) {
        throw new Error("Malformed synthetic trial invitation response");
      }
      const invitation = parseCaseProofSyntheticTrialInvitation(response.invitation);
      if (
        invitation.invitationId === invitationId ||
        invitation.status !== "pending" ||
        invitation.acceptedAt !== null
      ) {
        throw new Error("Malformed synthetic trial invitation response");
      }
      return {
        invitation,
        claimCode: response.claimCode as string
      };
    },
    acceptCaseProofSyntheticTrialInvitation: async (claimCode) => {
      if (!syntheticTrialClaimCodePattern.test(claimCode)) {
        throw new Error("Invalid synthetic trial claim code");
      }
      try {
        const response = await request<{ workspace: unknown }>(
          "/v1/caseproof/synthetic-trial-invitations/accept",
          {
            method: "POST",
            body: JSON.stringify({ claimCode })
          }
        );
        if (
          typeof response !== "object" ||
          response === null ||
          Array.isArray(response) ||
          Object.keys(response).length !== 1 ||
          !Object.prototype.hasOwnProperty.call(response, "workspace")
        ) {
          throw new Error("Malformed synthetic trial workspace response");
        }
        const workspace = parseCaseProofSyntheticTrialWorkspace(response.workspace);
        if (workspace.membershipRole !== "operator") {
          throw new Error("Malformed synthetic trial workspace response");
        }
        return { available: true, workspace };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspace: null };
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
      if (!isUuid(workspaceId)) {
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
    getCaseProofSyntheticTrialLabRoute: async () => {
      try {
        return parseCaseProofSyntheticTrialLabRoute(
          await requestOptional<unknown>("/v1/caseproof/synthetic-trial-workspace/lab-route")
        );
      } catch (error) {
        if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
          return null;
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
    getCaseProofSyntheticTrialParticipantReportBack: async () => {
      try {
        return {
          available: true,
          participantReportBack: parseCaseProofSyntheticTrialParticipantReportBack(
            await request<unknown>(
              "/v1/caseproof/synthetic-trial-workspace/participant-report-back"
            )
          )
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, participantReportBack: null };
        }
        throw error;
      }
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
    saveCaseProofSyntheticTrialEvaluationReceipt: async (expectedReportBack) => {
      const expected = parseCaseProofSyntheticTrialReportBack(expectedReportBack);
      if (
        expected.revision < 1 ||
        [
          expected.workflowClarity,
          expected.packetEvidenceClarity,
          expected.missingInformationClarity,
          expected.routeOwnerClarity,
          expected.trialReadoutClarity
        ].some((choice) => choice === "unanswered")
      ) {
        throw new Error("Invalid synthetic trial evaluation receipt request");
      }
      const response = await request<{ evaluationReceipt: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/evaluation-receipt",
        {
          method: "PUT",
          headers: { "If-Match": `\"${expected.workspaceId}:${expected.revision}\"` }
        }
      );
      const saved = parseCaseProofSyntheticTrialEvaluationReceipt(response.evaluationReceipt);
      if (
        saved.workspaceId !== expected.workspaceId ||
        saved.sourceReportBackRevision !== expected.revision
      ) {
        throw new Error("Malformed synthetic trial evaluation receipt response");
      }
      return saved;
    },
    saveCaseProofSyntheticTrialObservation: async (
      frictionCategories,
      facilitatedSessionContext,
      expectedReportBack
    ) => {
      const expected = parseCaseProofSyntheticTrialReportBack(expectedReportBack);
      const canonicalCategories =
        CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES.filter((category) =>
          frictionCategories.includes(category)
        );
      if (
        expected.revision < 1 ||
        frictionCategories.length !== canonicalCategories.length ||
        new Set(frictionCategories).size !== frictionCategories.length ||
        !CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS.includes(
          facilitatedSessionContext
        )
      ) {
        throw new Error("Invalid synthetic trial observation request");
      }
      const response = await request<{ observation: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/internal-observation",
        {
          method: "PUT",
          headers: { "If-Match": `\"${expected.workspaceId}:${expected.revision}\"` },
          body: JSON.stringify({
            frictionCategories: canonicalCategories,
            facilitatedSessionContext,
            sessionConditions: {
              participantControlledBrowser: true,
              visibleGuidanceOnly: true,
              syntheticDataOnly: true
            }
          })
        }
      );
      const saved = parseCaseProofSyntheticTrialObservation(response.observation);
      if (
        saved.workspaceId !== expected.workspaceId ||
        saved.sourceReportBackRevision !== expected.revision
      ) {
        throw new Error("Malformed synthetic trial observation response");
      }
      return saved;
    },
    getCaseProofSyntheticTrialFollowUpRetest: async () => {
      try {
        const response = await request<{ followUpRetest: unknown }>(
          "/v1/caseproof/synthetic-trial-workspace/follow-up-retest"
        );
        return {
          available: true,
          followUpRetest:
            response.followUpRetest === null
              ? null
              : parseCaseProofSyntheticTrialFollowUpRetest(response.followUpRetest)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, followUpRetest: null };
        }
        throw error;
      }
    },
    prepareCaseProofSyntheticTrialFollowUpRetest: async (expectedReportBack) => {
      const expected = parseCaseProofSyntheticTrialReportBack(expectedReportBack);
      if (expected.revision < 1) {
        throw new Error("Invalid synthetic trial follow-up retest request");
      }
      const response = await request<{ followUpRetest: unknown }>(
        "/v1/caseproof/synthetic-trial-workspace/follow-up-retest",
        {
          method: "PUT",
          headers: { "If-Match": `"${expected.workspaceId}:${expected.revision}"` }
        }
      );
      const prepared = parseCaseProofSyntheticTrialFollowUpRetest(response.followUpRetest);
      if (
        prepared.workspaceId !== expected.workspaceId ||
        prepared.sourceReportBackRevision !== expected.revision
      ) {
        throw new Error("Malformed synthetic trial follow-up retest response");
      }
      return prepared;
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
        saved.revision !== expected.revision + 1
      ) {
        throw new Error("Malformed synthetic trial review progress response");
      }
      return saved;
    },
    getCaseProofSyntheticTrialMissingInformationResolution: async () => {
      try {
        const response = await request<unknown>(
          "/v1/caseproof/synthetic-trial-workspace/missing-information-resolution"
        );
        if (typeof response !== "object" || response === null || Array.isArray(response)) {
          throw new Error("Malformed synthetic trial missing-information resolution response");
        }
        const source = response as Record<string, unknown>;
        if (
          Object.keys(source).length !== 2 ||
          typeof source.workspaceId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
            source.workspaceId
          ) ||
          !Object.prototype.hasOwnProperty.call(source, "resolution")
        ) {
          throw new Error("Malformed synthetic trial missing-information resolution response");
        }
        const resolution =
          source.resolution === null
            ? null
            : parseCaseProofSyntheticTrialMissingInformationResolution(source.resolution);
        if (resolution !== null && resolution.workspaceId !== source.workspaceId) {
          throw new Error("Malformed synthetic trial missing-information resolution response");
        }
        return { available: true, workspaceId: source.workspaceId, resolution };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspaceId: null, resolution: null };
        }
        throw error;
      }
    },
    saveCaseProofSyntheticTrialMissingInformationResolution: async (expectedProgress) => {
      const expected = parseCaseProofSyntheticTrialReviewProgress(expectedProgress);
      if (
        expected.displayOrder !== 1 ||
        expected.revision < 1 ||
        !CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.slice(0, 3).every(
          (checkpointId, index) => expected.completedCheckpointIds[index] === checkpointId
        )
      ) {
        throw new Error("Invalid synthetic trial missing-information resolution request");
      }
      const response = await request<unknown>(
        `/v1/caseproof/synthetic-trial-workspace/missing-information-resolution/${encodeURIComponent(expected.summaryId)}`,
        {
          method: "PUT",
          headers: {
            "If-Match": `"${expected.workspaceId}:${expected.summaryId}:${expected.revision}"`
          }
        }
      );
      if (
        typeof response !== "object" ||
        response === null ||
        Array.isArray(response) ||
        Object.keys(response).length !== 1 ||
        !Object.prototype.hasOwnProperty.call(response, "resolution")
      ) {
        throw new Error("Malformed synthetic trial missing-information resolution response");
      }
      const saved = parseCaseProofSyntheticTrialMissingInformationResolution(
        (response as Record<string, unknown>).resolution
      );
      if (
        saved.workspaceId !== expected.workspaceId ||
        saved.summaryId !== expected.summaryId ||
        saved.sourceReviewRevision !== expected.revision
      ) {
        throw new Error("Malformed synthetic trial missing-information resolution response");
      }
      return saved;
    },
    getCaseProofSyntheticTrialProductionHoldChoice: async () => {
      try {
        const response = await request<unknown>(
          "/v1/caseproof/synthetic-trial-workspace/production-hold-choice"
        );
        if (typeof response !== "object" || response === null || Array.isArray(response)) {
          throw new Error("Malformed synthetic trial production-hold choice response");
        }
        const source = response as Record<string, unknown>;
        if (
          Object.keys(source).length !== 2 ||
          typeof source.workspaceId !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(
            source.workspaceId
          ) ||
          !Object.prototype.hasOwnProperty.call(source, "productionHoldChoice")
        ) {
          throw new Error("Malformed synthetic trial production-hold choice response");
        }
        const productionHoldChoice =
          source.productionHoldChoice === null
            ? null
            : parseCaseProofSyntheticTrialProductionHoldChoice(source.productionHoldChoice);
        if (productionHoldChoice !== null && productionHoldChoice.workspaceId !== source.workspaceId) {
          throw new Error("Malformed synthetic trial production-hold choice response");
        }
        return { available: true, workspaceId: source.workspaceId, productionHoldChoice };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspaceId: null, productionHoldChoice: null };
        }
        throw error;
      }
    },
    saveCaseProofSyntheticTrialProductionHoldChoice: async (
      choice,
      expectedProgress,
      expectedChoiceRevision
    ) => {
      const expected = parseCaseProofSyntheticTrialReviewProgress(expectedProgress);
      if (
        expected.displayOrder !== 1 ||
        expected.revision < 1 ||
        !Number.isSafeInteger(expectedChoiceRevision) ||
        expectedChoiceRevision < 0 ||
        !CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS.slice(0, 3).every(
          (checkpointId, index) => expected.completedCheckpointIds[index] === checkpointId
        )
      ) {
        throw new Error("Invalid synthetic trial production-hold choice request");
      }
      const response = await request<unknown>(
        `/v1/caseproof/synthetic-trial-workspace/production-hold-choice/${encodeURIComponent(expected.summaryId)}`,
        {
          method: "PUT",
          headers: {
            "If-Match": `"${expected.workspaceId}:${expected.summaryId}:${expectedChoiceRevision}"`
          },
          body: JSON.stringify({ choice })
        }
      );
      if (
        typeof response !== "object" ||
        response === null ||
        Array.isArray(response) ||
        Object.keys(response).length !== 1 ||
        !Object.prototype.hasOwnProperty.call(response, "productionHoldChoice")
      ) {
        throw new Error("Malformed synthetic trial production-hold choice response");
      }
      const saved = parseCaseProofSyntheticTrialProductionHoldChoice(
        (response as Record<string, unknown>).productionHoldChoice
      );
      if (
        saved.workspaceId !== expected.workspaceId ||
        saved.summaryId !== expected.summaryId ||
        saved.choice !== choice
      ) {
        throw new Error("Malformed synthetic trial production-hold choice response");
      }
      return saved;
    },
    getCaseProofSyntheticTrialHandoffRehearsals: async () => {
      try {
        const response = await request<unknown>(
          "/v1/caseproof/synthetic-trial-workspace/handoff-rehearsals"
        );
        if (typeof response !== "object" || response === null || Array.isArray(response)) {
          throw new Error("Malformed synthetic trial handoff rehearsal response");
        }
        const source = response as Record<string, unknown>;
        if (
          Object.keys(source).length !== 2 ||
          !Object.prototype.hasOwnProperty.call(source, "workspaceId") ||
          !Object.prototype.hasOwnProperty.call(source, "rehearsals") ||
          !isUuid(source.workspaceId) ||
          !Array.isArray(source.rehearsals) ||
          source.rehearsals.length !== 3
        ) {
          throw new Error("Malformed synthetic trial handoff rehearsal response");
        }
        const rehearsals = source.rehearsals.map(parseCaseProofSyntheticTrialHandoffRehearsal);
        if (
          rehearsals.some(
            (rehearsal, index) =>
              rehearsal.workspaceId !== source.workspaceId || rehearsal.displayOrder !== index + 1
          ) ||
          new Set(rehearsals.map((rehearsal) => rehearsal.summaryId)).size !== rehearsals.length ||
          new Set(rehearsals.map((rehearsal) => rehearsal.labDirectoryEntryId)).size !== 1
        ) {
          throw new Error("Malformed synthetic trial handoff rehearsal response");
        }
        return {
          available: true,
          workspaceId: source.workspaceId as string,
          rehearsals: Object.freeze(rehearsals)
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return { available: false, workspaceId: null, rehearsals: [] };
        }
        throw error;
      }
    },
    saveCaseProofSyntheticTrialHandoffRehearsal: async (
      state,
      followUpRequired,
      expectedRehearsal
    ) => {
      const expected = parseCaseProofSyntheticTrialHandoffRehearsal(expectedRehearsal);
      const expectedNextState =
        expected.state === "not_started"
          ? "rehearsal_prepared"
          : expected.state === "rehearsal_prepared"
            ? "rehearsal_recorded"
            : null;
      if (
        state !== expectedNextState ||
        typeof followUpRequired !== "boolean"
      ) {
        throw new Error("Invalid synthetic trial handoff rehearsal request");
      }
      const response = await request<unknown>(
        `/v1/caseproof/synthetic-trial-workspace/handoff-rehearsals/${encodeURIComponent(expected.summaryId)}`,
        {
          method: "PUT",
          headers: {
            "If-Match": `"${expected.workspaceId}:${expected.summaryId}:${expected.revision}"`
          },
          body: JSON.stringify({ state, followUpRequired })
        }
      );
      if (typeof response !== "object" || response === null || Array.isArray(response)) {
        throw new Error("Malformed synthetic trial handoff rehearsal response");
      }
      const source = response as Record<string, unknown>;
      if (
        Object.keys(source).length !== 1 ||
        !Object.prototype.hasOwnProperty.call(source, "rehearsal")
      ) {
        throw new Error("Malformed synthetic trial handoff rehearsal response");
      }
      const saved = parseCaseProofSyntheticTrialHandoffRehearsal(source.rehearsal);
      if (
        saved.workspaceId !== expected.workspaceId ||
        saved.summaryId !== expected.summaryId ||
        saved.displayOrder !== expected.displayOrder ||
        saved.labDirectoryEntryId !== expected.labDirectoryEntryId ||
        saved.state !== state ||
        saved.followUpRequired !== followUpRequired ||
        saved.revision <= expected.revision
      ) {
        throw new Error("Malformed synthetic trial handoff rehearsal response");
      }
      return saved;
    },
    exportBackendData: () => request<BackendExportDocument>("/v1/exports/backend-data"),
    dryRunIphoneBackup: (payload) =>
      request<IPhoneBackupImportPreview>("/v1/imports/iphone-backup/dry-run", {
        method: "POST",
        body: isFormData(payload) ? payload : JSON.stringify(payload)
      }),
    commitIphoneBackup: (payload, previewToken) =>
      request<IPhoneBackupImportSummary>("/v1/imports/iphone-backup/commit", {
        method: "POST",
        headers: { "X-Import-Preview-Token": previewToken },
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
