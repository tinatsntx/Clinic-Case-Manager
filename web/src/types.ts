export type Role = "caseproof_tester" | "viewer" | "operator" | "admin";
export type WebAuthMode = "token" | "oidc";
export type BackendAuthMode = "dev" | "token" | "oidc";

export interface OidcIdentity {
  issuer: string;
  subject: string;
}

export interface Session {
  userId: string;
  role: Role;
  authMode?: BackendAuthMode;
  apiToken?: string;
  accessToken?: string;
  email?: string;
  expiresAt?: number;
  backendVerified?: boolean;
  oidcIdentity?: OidcIdentity;
  oidcLoginHint?: string;
  linkedDoctor?: AuthenticatedActor["linkedDoctor"];
}

export interface AuthenticatedActor {
  id: string;
  role: Role;
  email?: string;
  authMode: BackendAuthMode;
  linkedDoctor?: { doctorContactId: string; name: string };
}

export interface CaseProofAccountScope {
  accountId: string;
  accountKind: string;
  userId: string;
  membershipRole: string;
}

export interface CaseProofRuntimePosture {
  contractVersion: 1;
  environment: "local_development" | "test" | "synthetic_staging" | "production_closed";
  dataBoundary: "local_configuration" | "synthetic_only" | "production_closed";
  auth: {
    mode: BackendAuthMode;
    mfa: "verified" | "not_configured" | "not_applicable";
  };
  gates: {
    accountsEnabled: boolean;
    labDirectoryEnabled: boolean;
    externalExchangeEnabled: boolean;
    syntheticTrialWorkspaceEnabled: boolean;
    syntheticCaseSummariesEnabled: boolean;
    syntheticTrialReviewProgressEnabled: boolean;
    syntheticTrialMissingInformationResolutionEnabled: boolean;
    syntheticTrialProductionHoldChoiceEnabled: boolean;
    syntheticTrialHandoffRehearsalEnabled: boolean;
    packetReadinessEnabled: boolean;
    productionEnabled: false;
  };
  actions: {
    workspaceResetAvailable: boolean;
    sendingAvailable: false;
    uploadsAvailable: false;
    aiAvailable: false;
  };
}

export interface CaseProofSyntheticTrialWorkspace {
  workspaceId: string;
  accountKind: "demo";
  environment: "demo";
  synthetic: true;
  membershipRole: "owner" | "operator";
}

export interface CaseProofSyntheticTrialInvitation {
  invitationId: string;
  workspaceId: string;
  status: "pending" | "accepted" | "revoked";
  participantRole: "operator";
  delivery: "manual_code_only";
  publicLink: "disabled";
  createdAt: string;
  acceptedAt: string | null;
}

export interface CaseProofSyntheticTrialCaseSummary {
  summaryId: string;
  displayOrder: number;
  summaryLabel: string;
  caseType: string;
  workflowStatus: "needs_review" | "ready" | "completed";
  priority: "routine" | "urgent" | "rush";
  readinessStatus: "missing_information" | "ready_for_review" | "reference_complete";
}

export interface CaseProofSyntheticTrialLabRoute {
  workspaceId: string;
  labRoute: {
    labDirectoryEntryId: string;
    displayName: string;
    routeMode: "manual_review";
    manualPacketAllowed: true;
    seamlessExchangeEligible: false;
    synthetic: true;
  };
  summaryBindings: readonly {
    summaryId: string;
    displayOrder: number;
    labDirectoryEntryId: string;
  }[];
}

export interface CaseProofSyntheticTrialInvitePreviewContract {
  contractVersion: 1;
  mode: "internal_synthetic_invite_simulation";
  scope: "current_actor_workspace";
  ownerReview: "required";
  landing: "caseproof_trial_start";
  recipientAccess: "none";
  delivery: "disabled";
  workspaceProvisioning: "not_provisioned";
  externalSharing: "disabled";
  production: "closed";
  phi: "excluded";
  uploads: "excluded";
  exchange: "excluded";
  aiRuntime: "excluded";
}

export const CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS = [
  "review-demo-workflow",
  "inspect-packet-readiness",
  "review-closed-actions",
  "identify-next-safe-action"
] as const;

export type CaseProofSyntheticTrialOnboardingStepId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_ONBOARDING_STEP_IDS)[number];

export interface CaseProofSyntheticTrialOnboardingProgress {
  workspaceId: string;
  completedStepIds: readonly CaseProofSyntheticTrialOnboardingStepId[];
  revision: number;
}

export const CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES = [
  "unanswered",
  "clear",
  "needs_follow_up"
] as const;

export type CaseProofSyntheticTrialReportBackChoice =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REPORT_BACK_CHOICES)[number];

export interface CaseProofSyntheticTrialReportBack {
  workspaceId: string;
  workflowClarity: CaseProofSyntheticTrialReportBackChoice;
  packetEvidenceClarity: CaseProofSyntheticTrialReportBackChoice;
  missingInformationClarity: CaseProofSyntheticTrialReportBackChoice;
  routeOwnerClarity: CaseProofSyntheticTrialReportBackChoice;
  trialReadoutClarity: CaseProofSyntheticTrialReportBackChoice;
  revision: number;
}

export interface CaseProofSyntheticTrialEvaluationReceipt {
  workspaceId: string;
  contractVersion: 1;
  receiptType: "synthetic_trial_evaluation";
  status: "recorded";
  evaluationVersion: 1;
  synthetic: true;
  sourceReportBackRevision: number;
  recordedAt: string;
  approval: "not_granted";
  humanVerification: "not_proven";
  staging: "not_started";
  production: "closed";
  phi: "excluded";
}

export const CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES = [
  "trial_entry",
  "workspace_setup",
  "packet_review",
  "report_back",
  "readout_next_action"
] as const;

export type CaseProofSyntheticTrialObservationFrictionCategory =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_OBSERVATION_FRICTION_CATEGORIES)[number];

export const CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS = [
  "unfamiliar_dental_tester_observed",
  "assisted_rehearsal"
] as const;

export type CaseProofSyntheticTrialFacilitatedSessionContext =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_FACILITATED_SESSION_CONTEXTS)[number];

export interface CaseProofSyntheticTrialObservation {
  workspaceId: string;
  contractVersion: 1;
  observationVersion: 1 | 2;
  status: "recorded";
  sourceReportBackRevision: number;
  frictionCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[];
  facilitatedSessionContext:
    | CaseProofSyntheticTrialFacilitatedSessionContext
    | "not_recorded";
  sessionConditions: {
    participantControlledBrowser: true;
    visibleGuidanceOnly: true;
    syntheticDataOnly: true;
  };
  recordedAt: string;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
}

export interface CaseProofSyntheticTrialFollowUpRetest {
  workspaceId: string;
  contractVersion: 1;
  retestVersion: 1;
  status: "prepared";
  sourceReportBackRevision: number;
  focusCategories: readonly CaseProofSyntheticTrialObservationFrictionCategory[];
  facilitatedSessionContext:
    | CaseProofSyntheticTrialFacilitatedSessionContext
    | "not_recorded";
  preparedAt: string;
  attempt: 2;
  attemptLimit: 2;
  observationScope: "facilitated_internal_synthetic";
  independentHumanIdentity: "not_proven";
  outsideLabValidation: "not_claimed";
  approval: "not_granted";
  production: "closed";
  phi: "excluded";
}

export interface CaseProofSyntheticTrialParticipantReportBack {
  workspaceId: string;
  participantStatus: "not_invited" | "claim_pending" | "joined";
  stage:
    | "not_prepared"
    | "ready_for_tester"
    | "joined"
    | "setup"
    | "review"
    | "report_back"
    | "readout";
  reportBack: CaseProofSyntheticTrialReportBack | null;
  evaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null;
  observation: CaseProofSyntheticTrialObservation | null;
}

export type CaseProofSyntheticTrialReportBackChoices = Omit<
  CaseProofSyntheticTrialReportBack,
  "workspaceId" | "revision"
>;

export const CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS = [
  "intake",
  "evidence",
  "missing",
  "route",
  "review"
] as const;

export type CaseProofSyntheticTrialReviewCheckpointId =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_REVIEW_CHECKPOINT_IDS)[number];

export interface CaseProofSyntheticTrialReviewProgress {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  completedCheckpointIds: readonly CaseProofSyntheticTrialReviewCheckpointId[];
  revision: number;
}

export interface CaseProofSyntheticTrialMissingInformationResolution {
  workspaceId: string;
  summaryId: string;
  displayOrder: 1;
  resolutionState: "recorded";
  revision: 1;
  sourceReviewRevision: number;
}

export const CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES = [
  "hold_for_missing_information",
  "continue_human_review"
] as const;

export type CaseProofSyntheticTrialProductionHoldChoiceValue =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICES)[number];

export interface CaseProofSyntheticTrialProductionHoldChoice {
  workspaceId: string;
  summaryId: string;
  displayOrder: 1;
  choice: CaseProofSyntheticTrialProductionHoldChoiceValue;
  revision: number;
  sourceReviewRevision: number;
  sourceResolutionRevision: 1;
}

export const CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES = [
  "not_started",
  "rehearsal_prepared",
  "rehearsal_recorded"
] as const;

export type CaseProofSyntheticTrialHandoffRehearsalState =
  (typeof CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_STATES)[number];

export interface CaseProofSyntheticTrialHandoffRehearsal {
  workspaceId: string;
  summaryId: string;
  displayOrder: number;
  labDirectoryEntryId: string;
  state: CaseProofSyntheticTrialHandoffRehearsalState;
  followUpRequired: boolean;
  revision: number;
}

export interface CaseProofSyntheticTrialWorkspaceSnapshot {
  workspace: CaseProofSyntheticTrialWorkspace;
  participantStatus: "not_invited" | "claim_pending" | "joined";
  onboardingProgress: CaseProofSyntheticTrialOnboardingProgress;
  caseSummaries: readonly CaseProofSyntheticTrialCaseSummary[];
  labRoute: CaseProofSyntheticTrialLabRoute["labRoute"];
  summaryBindings: CaseProofSyntheticTrialLabRoute["summaryBindings"];
  reviewProgress: readonly CaseProofSyntheticTrialReviewProgress[];
  handoffRehearsals: readonly CaseProofSyntheticTrialHandoffRehearsal[];
  reportBackState: "locked" | "ready";
  reportBack: CaseProofSyntheticTrialReportBack | null;
  evaluationReceipt: CaseProofSyntheticTrialEvaluationReceipt | null;
}

export interface CaseProofLabDirectoryEntry {
  id: string;
  entryKind: string;
  displayName: string;
  connectionStatus: string;
  caseProofVerificationStatus: string;
  manualPacketAllowed: boolean;
  seamlessExchangeEligible: boolean;
  synthetic: boolean;
}

export interface CDLCaseRecord {
  id: string;
  caseDate: string;
  direction: "Incoming" | "Outgoing";
  status: "intake" | "at-CDL" | "completed" | "rework" | "partial-return";
  providerName: string;
  patientIdentifier: string;
  caseType: string;
  priority: "routine" | "urgent" | "rush";
  labName: string;
  doctorCaseId: string | null;
  digitalCase: boolean | null;
  deliveryMode: string | null;
  product: string | null;
  tooth: string | null;
  shade: string | null;
  shipDate: string | null;
  estimatedArrivalAtCdl: string | null;
  requestedReturnDate: string | null;
  nextWalkoverDate: string | null;
  sentToCdlAt: string | null;
  receivedFromCdlAt: string | null;
  completedAt: string | null;
  cdlLastStatusRequestSentAt: string | null;
  cdlFollowUpResponseSummary: string | null;
  cdlPromisedReturnDate: string | null;
  cdlFollowUpAfterDate: string | null;
  cdlFollowUpRecordedAt: string | null;
  cdlPartialReturnRecords?: string[] | null;
  needsReview: boolean;
}

export interface ConflictMetadata {
  code: "sync_conflict";
  conflictingFields: string[];
  serverSyncVersion: number;
  clientBaseSyncVersion: number | null;
  resolutionRequired: true;
}

export interface SyncMetadata {
  stableId: string;
  syncVersion: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  lastSyncedAt: string | null;
  baseSyncVersion: number | null;
  updateSource: "iphone" | "web" | "backend-import" | "admin-repair" | "backup-restore" | "seed";
  sourceDeviceId: string | null;
  updatedByUserId: string | null;
  conflict: ConflictMetadata | null;
}

export interface CDLCaseSyncEnvelope {
  contractVersion: 1;
  recordType: "cdlCaseLog";
  record: CDLCaseRecord;
  sync: SyncMetadata;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  role: Role;
  action:
    | "create"
    | "update"
    | "soft_delete"
    | "soft_restore"
    | "batch_create"
    | "batch_update"
    | "iphone_backup_import"
    | "iphone_import_session_created"
    | "iphone_import_session_dry_run"
    | "iphone_import_session_committed"
    | "iphone_import_session_cancelled"
    | "iphone_sync_pull"
    | "iphone_sync_push"
    | "iphone_sync_conflict"
    | "iphone_sync_archive";
  recordId: string;
  sourceClient: string;
  timestamp: string;
  changedFields: string[];
}

export interface IPhoneDashboardCounts {
  patients: number;
  openTasks: number;
  dueTodayTasks: number;
  casesOpen: number;
  overdueCases: number;
  reviewQueue: number;
  inHouseLab: number;
  overdueLab: number;
  reports: number;
  equipmentDue: number;
  equipmentDueSoon: number;
  assetDataMissing: number;
}

interface IPhoneDashboardSnapshotBase {
  source: "iphone_dashboard";
  capturedAt: string;
  deviceId: string | null;
  counts: IPhoneDashboardCounts;
  updatedAt: string;
  updatedByActorId: string;
}

export type CaseProofPacketReadinessTemplateKey =
  | "single_crown"
  | "bridge"
  | "implant_crown"
  | "partial_denture"
  | "complete_denture";

export interface CaseProofPacketReadinessItem {
  key: string;
  label: string;
  importance: "required" | "recommended" | "conditional";
  evidenceKind:
    | "scalar_field"
    | "photo_expected"
    | "scan_or_impression_expected"
    | "document_expected"
    | "human_confirmation";
  status: "present" | "missing" | "unverified" | "not_applicable";
  blocking: boolean;
}

export interface CaseProofPacketReadiness {
  contractVersion: 1;
  caseId: string;
  templateKey: CaseProofPacketReadinessTemplateKey | null;
  templateLabel: string;
  status: "complete" | "incomplete" | "needs_confirmation" | "unsupported";
  ready: boolean;
  counts: {
    required: number;
    present: number;
    missing: number;
    unverified: number;
    recommendedMissing: number;
  };
  items: CaseProofPacketReadinessItem[];
}

export interface IPhoneDashboardSnapshotV1 extends IPhoneDashboardSnapshotBase {
  schemaVersion: 1;
}

export interface IPhoneDashboardOverdueDetails {
  policyVersion: string;
  timeZone: string;
  caseStableIds: string[];
}

export interface IPhoneDashboardSnapshotV2 extends IPhoneDashboardSnapshotBase {
  schemaVersion: 2;
  overdue: IPhoneDashboardOverdueDetails;
}

export type IPhoneDashboardSnapshot = IPhoneDashboardSnapshotV1 | IPhoneDashboardSnapshotV2;

export interface ConflictResponse extends ConflictMetadata {
  stableId: string;
  serverRecord: CDLCaseSyncEnvelope;
  attemptedRecord: CDLCaseSyncEnvelope;
}

export interface HealthResponse {
  ok: boolean;
  writesPaused?: boolean;
  service: string;
  buildCommit?: string;
  time: string;
}

export interface IPhoneBackupImportSummary {
  source: "iphone_backup";
  sourceType: "metadata_json" | "ccmbackup_package";
  schemaVersion: number;
  recordsFound: number;
  newCases: number;
  updates: number;
  unchanged: number;
  conflicts: number;
  skipped: number;
  skippedBreakdown?: {
    duplicates: number;
    invalid: number;
    missingPatientIdentifier: number;
    backendNewerOrArchived: number;
    sameTimestampConflict: number;
  };
  warnings: string[];
  committed: boolean;
}

export type IPhoneImportSessionStatus = "pending" | "dry_run_complete" | "committed" | "expired" | "cancelled" | "failed";

export interface IPhoneImportSession {
  id: string;
  status: IPhoneImportSessionStatus;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  updatedAt: string;
  dryRunSummary: IPhoneBackupImportSummary | null;
  commitSummary: IPhoneBackupImportSummary | null;
  sourceType: IPhoneBackupImportSummary["sourceType"] | null;
}

export interface CreateIPhoneImportSessionResponse {
  id: string;
  session: IPhoneImportSession;
  uploadCode: string;
  expiresAt: string;
}

export interface DoctorContactRecord {
  id: string;
  doctorDisplayName: string;
  emailTo: string;
  emailCC: string;
  sendDailyReport: boolean;
  preferredTimezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorContactEnvelope {
  contractVersion: 1;
  recordType: "doctorContact";
  record: DoctorContactRecord;
  sync: {
    stableId: string;
    syncVersion: number;
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
  };
}

export interface PendingReviewItem {
  stableId: string;
  conflictingFields: string[];
  serverSyncVersion: number;
  clientBaseSyncVersion: number;
  reason: string;
  detectedAt: string;
}

export interface PendingReviewBatch {
  deviceId: string;
  items: PendingReviewItem[];
}

export interface PendingReviewProjection {
  deviceId: string;
  batch: PendingReviewBatch;
  storedAt: string;
}

export interface PatientRecord {
  id: string;
  displayKey: string;
  last4: string;
  riskLevel: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientEnvelope {
  contractVersion: 1;
  recordType: "patient";
  record: PatientRecord;
  sync: {
    stableId: string;
    syncVersion: number;
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
    baseSyncVersion?: number | null;
    updateSource?: string;
  };
}

export interface TaskItemRecord {
  id: string;
  patientId: string;
  dueDate: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskItemEnvelope {
  contractVersion: 1;
  recordType: "taskItem";
  record: TaskItemRecord;
  sync: {
    stableId: string;
    syncVersion: number;
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
    baseSyncVersion?: number | null;
    updateSource?: string;
  };
}

export interface OperationalAssetRecord {
  id: string;
  templateKey: string | null;
  name: string;
  categoryKey:
    | "scanner"
    | "labEquipment"
    | "millingPrinting"
    | "imaging"
    | "softwareLicense"
    | "operationalSystem"
    | "other";
  statusKey: "active" | "monitorOnly" | "inactive";
  manufacturer: string | null;
  modelName: string | null;
  serialNumber: string | null;
  assetTag: string | null;
  location: string | null;
  systemURL: string | null;
  vendorName: string | null;
  installedAt: string | null;
  calibrationDueAt: string | null;
  preventiveMaintenanceDueAt: string | null;
  serviceFollowUpAt: string | null;
  warrantyExpiresAt: string | null;
  licenseRenewsAt: string | null;
  recordReviewDueAt: string | null;
  serviceTicketReference: string | null;
  repeatedIssueCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface OperationalAssetEnvelope {
  contractVersion: 1;
  recordType: "operationalAsset";
  record: OperationalAssetRecord;
  sync: {
    stableId: string;
    syncVersion: number;
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
  };
}

// ---------------------------------------------------------------------------
// AI case-field extraction
// ---------------------------------------------------------------------------

/** Fields the backend proxy can extract from a case-slip image. */
export type ExtractableField =
  | "patient_id"
  | "doctor"
  | "product"
  | "case_type"
  | "tooth"
  | "shade";

export interface ExtractCasePayload {
  /** Base64-encoded JPEG, WITHOUT the "data:..." prefix. */
  image_base64: string;
  ocr_text?: string;
  /** Current non-empty form values as extraction hints. */
  draft_fields?: Partial<Record<ExtractableField, string>>;
  /** Fields the caller wants extracted. */
  required_fields?: ExtractableField[];
}

export interface ExtractResponse {
  /** Extracted field values, keyed by ExtractableField. */
  values: Partial<Record<ExtractableField, string>>;
  /** Source per field ("parser" | "ai" | unknown). */
  field_sources?: Partial<Record<ExtractableField, string>>;
  /** Confidence per field, 0–1. */
  confidence_by_field?: Partial<Record<ExtractableField, number>>;
}
