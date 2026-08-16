import { describe, expect, it } from "vitest";
import {
  PostgresCaseProofSyntheticTrialWorkspaceStore,
  type CaseProofSyntheticTrialWorkspaceStoreConnectionProvider,
  type CaseProofSyntheticTrialWorkspaceStoreQueryClient
} from "../src/platform/caseProofPostgresSyntheticTrialWorkspaceStore";

const actorId = "synthetic_actor_01";
const participantActorId = "synthetic_actor_02";
const workspaceId = "00000000-0000-0000-0000-000000000901";
const membershipId = "00000000-0000-0000-0000-000000000902";
const participantMembershipId = "00000000-0000-0000-0000-000000000903";
const invitationId = "00000000-0000-4000-8000-000000000904";
const syntheticLabId = "00000000-0000-4000-8000-000000000905";
const replacementInvitationId = "00000000-0000-4000-8000-000000000906";
const now = "2026-07-10T12:00:00.000Z";
const claimCode = "CPTRIAL-ABCDEFGHJKLMNPQRSTUVWX23";
const onboardingSteps = [
  "review-demo-workflow",
  "inspect-packet-readiness",
  "review-closed-actions",
  "identify-next-safe-action"
] as const;
const reviewCheckpoints = ["intake", "evidence", "missing", "route", "review"] as const;

class QueueingPool implements CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];

  constructor(
    private readonly queuedRows: Record<string, unknown>[][] = [],
    private readonly responder?: (text: string, values?: unknown[]) => Record<string, unknown>[]
  ) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    return { rows: this.responder?.(text, values) ?? this.queuedRows.shift() ?? [] };
  }
}

class QueueingTransactionClient implements CaseProofSyntheticTrialWorkspaceStoreQueryClient {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  releaseCount = 0;
  throwOnMembershipUpdate = false;
  throwOnOnboardingMutation = false;
  throwOnInvitationInsert = false;
  throwOnCommit = false;

  constructor(private readonly queuedRows: Record<string, unknown>[][] = []) {}

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    if (this.throwOnMembershipUpdate && /UPDATE\s+caseproof_account_memberships/iu.test(text)) {
      throw new Error("synthetic membership update failure");
    }
    if (
      this.throwOnOnboardingMutation &&
      /(?:INSERT\s+INTO|UPDATE)\s+caseproof_synthetic_trial_onboarding_progress/iu.test(text)
    ) {
      throw new Error("synthetic onboarding progress mutation failure");
    }
    if (
      this.throwOnInvitationInsert &&
      /INSERT\s+INTO\s+caseproof_synthetic_trial_invitations/iu.test(text)
    ) {
      throw new Error("synthetic invitation insert failure");
    }
    if (this.throwOnCommit && /^COMMIT$/iu.test(text.trim())) {
      throw new Error("synthetic transaction commit failure");
    }
    return { rows: this.queuedRows.shift() ?? [] };
  }

  release(): void {
    this.releaseCount += 1;
  }
}

class ConnectedQueueingPool implements CaseProofSyntheticTrialWorkspaceStoreConnectionProvider {
  readonly queries: { text: string; values?: unknown[] }[] = [];
  readonly transactionClient: QueueingTransactionClient;
  connectCount = 0;

  constructor(queuedRows: Record<string, unknown>[][] = []) {
    this.transactionClient = new QueueingTransactionClient(queuedRows);
  }

  async query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    this.queries.push({ text, values });
    throw new Error("pool.query must not be used for a transaction");
  }

  async connect(): Promise<QueueingTransactionClient> {
    this.connectCount += 1;
    return this.transactionClient;
  }
}

function candidateRow(
  accountOverrides: Record<string, unknown> = {},
  membershipOverrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    membership_id: membershipId,
    membership_account_id: workspaceId,
    membership_account_kind: "demo",
    membership_synthetic: true,
    membership_user_id: actorId,
    membership_role: "owner",
    membership_status: "active",
    membership_created_at: now,
    membership_updated_at: now,
    membership_deleted_at: null,
    account_id: workspaceId,
    account_kind: "demo",
    account_display_name: "CaseProof Trial Workspace",
    account_environment: "demo",
    account_synthetic: true,
    account_status: "active",
    account_created_at: now,
    account_updated_at: now,
    account_deleted_at: null,
    ...accountOverrides,
    ...membershipOverrides
  };
}

function insertedAccountRow(id: string): Record<string, unknown> {
  return {
    id,
    kind: "demo",
    environment: "demo",
    synthetic: true,
    status: "active",
    deleted_at: null
  };
}

function insertedMembershipRow(
  id: string,
  accountId: string,
  userId = actorId,
  role = "owner"
): Record<string, unknown> {
  return {
    id,
    account_id: accountId,
    account_kind: "demo",
    synthetic: true,
    user_id: userId,
    role,
    status: "active",
    deleted_at: null
  };
}

function syntheticLabRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: syntheticLabId,
    created_by_account_id: workspaceId,
    entry_kind: "unmanaged_lab",
    display_name: "Synthetic Review Lab",
    connection_status: "active",
    caseproof_verification_status: "not_applicable",
    owning_account_id: null,
    linked_caseproof_account_id: null,
    synthetic: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

function invitationRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: invitationId,
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    claim_code_sha256:
      "1c6493ffdd0dd0b58f2c5408f2d2f94f1b55b4ba8f33af9c4d3f20b3b22c1f4d",
    invitation_status: "pending",
    participant_role: "operator",
    delivery: "manual_code_only",
    public_link: "disabled",
    created_by_user_id: actorId,
    accepted_by_user_id: null,
    created_at: now,
    updated_at: now,
    accepted_at: null,
    ...overrides
  };
}

function pendingInvitationClaimRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    invitation_id: invitationId,
    invitation_workspace_id: workspaceId,
    invitation_account_kind: "demo",
    invitation_synthetic: true,
    invitation_claim_code_sha256:
      "1c6493ffdd0dd0b58f2c5408f2d2f94f1b55b4ba8f33af9c4d3f20b3b22c1f4d",
    invitation_status: "pending",
    invitation_participant_role: "operator",
    invitation_delivery: "manual_code_only",
    invitation_public_link: "disabled",
    invitation_created_by_user_id: actorId,
    invitation_accepted_by_user_id: null,
    invitation_created_at: now,
    invitation_updated_at: now,
    invitation_accepted_at: null,
    account_id: workspaceId,
    account_kind: "demo",
    account_environment: "demo",
    account_synthetic: true,
    account_status: "active",
    account_created_at: now,
    account_updated_at: now,
    account_deleted_at: null,
    membership_id: membershipId,
    membership_account_id: workspaceId,
    membership_account_kind: "demo",
    membership_synthetic: true,
    membership_user_id: actorId,
    membership_role: "owner",
    membership_status: "active",
    membership_created_at: now,
    membership_updated_at: now,
    membership_deleted_at: null,
    ...overrides
  };
}

function onboardingProgressRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    schema_version: 1,
    revision: 1,
    review_demo_workflow: true,
    inspect_packet_readiness: false,
    review_closed_actions: true,
    identify_next_safe_action: false,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

function caseSummaryRow(displayOrder: number, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const values = [
    {
      summary_label: "Demo crown readiness review",
      case_type: "Crown",
      workflow_status: "needs_review",
      priority: "urgent",
      readiness_status: "missing_information"
    },
    {
      summary_label: "Demo bridge route review",
      case_type: "Bridge",
      workflow_status: "ready",
      priority: "routine",
      readiness_status: "ready_for_review"
    },
    {
      summary_label: "Completed demo reference",
      case_type: "Night guard",
      workflow_status: "completed",
      priority: "routine",
      readiness_status: "reference_complete"
    }
  ][displayOrder - 1]!;
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    summary_id: `00000000-0000-4000-8000-0000000009${displayOrder.toString().padStart(2, "0")}`,
    display_order: displayOrder,
    ...values,
    summary_status: "active",
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides
  };
}

function joinedLabRouteRow(
  displayOrder: number,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  const summary = caseSummaryRow(displayOrder);
  return {
    workspace_count: 1,
    membership_count: 1,
    ...candidateRow(),
    summary_workspace_id: summary.workspace_id,
    summary_account_kind: summary.account_kind,
    summary_synthetic: summary.synthetic,
    summary_id: summary.summary_id,
    display_order: summary.display_order,
    summary_label: summary.summary_label,
    case_type: summary.case_type,
    workflow_status: summary.workflow_status,
    priority: summary.priority,
    readiness_status: summary.readiness_status,
    summary_status: summary.summary_status,
    summary_created_at: summary.created_at,
    summary_updated_at: summary.updated_at,
    summary_deleted_at: summary.deleted_at,
    lab_id: syntheticLabId,
    lab_created_by_account_id: workspaceId,
    lab_entry_kind: "unmanaged_lab",
    lab_display_name: "Synthetic Review Lab",
    lab_connection_status: "active",
    lab_caseproof_verification_status: "not_applicable",
    lab_owning_account_id: null,
    lab_linked_caseproof_account_id: null,
    lab_synthetic: true,
    lab_created_at: now,
    lab_updated_at: now,
    lab_deleted_at: null,
    ...overrides
  };
}

function joinedReviewProgressRow(
  displayOrder: number,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    workspace_count: 1,
    membership_count: 1,
    scoped_workspace_id: workspaceId,
    summary_workspace_id: workspaceId,
    summary_id: caseSummaryRow(displayOrder).summary_id,
    display_order: displayOrder,
    summary_count: 3,
    display_order_count: 3,
    minimum_display_order: 1,
    maximum_display_order: 3,
    progress_workspace_id: workspaceId,
    progress_account_kind: "demo",
    progress_synthetic: true,
    progress_user_id: actorId,
    progress_schema_version: 1,
    progress_revision: 1,
    intake_reviewed: true,
    evidence_reviewed: false,
    missing_information_reviewed: false,
    route_posture_reviewed: false,
    human_ownership_reviewed: false,
    progress_created_at: now,
    progress_updated_at: now,
    ...overrides
  };
}

function absentJoinedReviewProgressRow(displayOrder: number): Record<string, unknown> {
  return joinedReviewProgressRow(displayOrder, {
    progress_workspace_id: null,
    progress_account_kind: null,
    progress_synthetic: null,
    progress_user_id: null,
    progress_schema_version: null,
    progress_revision: null,
    intake_reviewed: null,
    evidence_reviewed: null,
    missing_information_reviewed: null,
    route_posture_reviewed: null,
    human_ownership_reviewed: null,
    progress_created_at: null,
    progress_updated_at: null
  });
}

function savedReviewProgressRow(
  displayOrder: number,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    summary_id: caseSummaryRow(displayOrder).summary_id,
    schema_version: 1,
    revision: 1,
    intake_reviewed: true,
    evidence_reviewed: false,
    missing_information_reviewed: false,
    route_posture_reviewed: false,
    human_ownership_reviewed: false,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

function participantCandidateRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return candidateRow({}, {
    membership_id: participantMembershipId,
    membership_user_id: participantActorId,
    membership_role: "operator",
    ...overrides
  });
}

function participantWorkspaceMembershipRows(): Record<string, unknown>[] {
  return [
    { id: membershipId, user_id: actorId, role: "owner" },
    { id: participantMembershipId, user_id: participantActorId, role: "operator" }
  ];
}

function acceptedParticipantInvitationRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return invitationRow({
    invitation_status: "accepted",
    accepted_by_user_id: participantActorId,
    accepted_at: now,
    ...overrides
  });
}

function participantMissingInformationReviewRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return joinedReviewProgressRow(1, {
    progress_user_id: participantActorId,
    progress_revision: 3,
    evidence_reviewed: true,
    missing_information_reviewed: true,
    ...overrides
  });
}

function missingInformationResolutionRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: participantActorId,
    summary_id: caseSummaryRow(1).summary_id,
    schema_version: 1,
    revision: 1,
    resolution_state: "recorded",
    source_review_revision: 3,
    recorded_at: now,
    ...overrides
  };
}

function productionHoldChoiceRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: participantActorId,
    summary_id: caseSummaryRow(1).summary_id,
    schema_version: 1,
    revision: 1,
    choice: "continue_human_review",
    source_review_revision: 3,
    source_resolution_revision: 1,
    recorded_at: now,
    updated_at: now,
    ...overrides
  };
}

function handoffRehearsalRow(
  displayOrder: number,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    summary_id: caseSummaryRow(displayOrder).summary_id,
    lab_directory_entry_id: syntheticLabId,
    schema_version: 1,
    revision: 1,
    state: "rehearsal_prepared",
    follow_up_required: true,
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

function handoffRehearsalEventRow(
  displayOrder: number,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    summary_id: caseSummaryRow(displayOrder).summary_id,
    lab_directory_entry_id: syntheticLabId,
    from_state: "not_started",
    to_state: "rehearsal_prepared",
    follow_up_required: true,
    attempt: 1,
    revision: 1,
    created_at: now,
    ...overrides
  };
}

function reportBackPrerequisitesRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    summary_count: 3,
    summary_order_count: 3,
    minimum_display_order: 1,
    maximum_display_order: 3,
    onboarding_count: 1,
    onboarding_complete: true,
    review_count: 3,
    review_summary_count: 3,
    review_complete: true,
    ...overrides
  };
}

function reportBackHandoffPrerequisitesRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return reportBackPrerequisitesRow({
    handoff_lab_count: 1,
    handoff_lab_exact: true,
    actor_handoff_count: 3,
    actor_handoff_summary_count: 3,
    handoff_count: 3,
    handoff_summary_count: 3,
    handoff_bound_lab_count: 1,
    handoff_recorded: true,
    ...overrides
  });
}

function reportBackRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    schema_version: 1,
    revision: 1,
    workflow_clarity: "clear",
    packet_evidence_clarity: "unanswered",
    missing_information_clarity: "needs_follow_up",
    route_owner_clarity: "clear",
    trial_readout_clarity: "unanswered",
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

function evaluationReceiptRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    user_id: actorId,
    schema_version: 1,
    evaluation_version: 1,
    status: "recorded",
    source_report_back_revision: 1,
    recorded_at: now,
    ...overrides
  };
}

function observationRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    schema_version: 1,
    observation_version: 2,
    status: "recorded",
    source_report_back_revision: 2,
    facilitated_session_context: "assisted_rehearsal",
    trial_entry_friction: true,
    workspace_setup_friction: false,
    packet_review_friction: false,
    report_back_friction: false,
    readout_next_action_friction: true,
    participant_controlled_browser: true,
    visible_guidance_only: true,
    synthetic_data_only: true,
    observation_scope: "facilitated_internal_synthetic",
    independent_human_identity: "not_proven",
    outside_lab_validation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded",
    recorded_at: now,
    ...overrides
  };
}

function followUpRetestRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workspace_id: workspaceId,
    account_kind: "demo",
    synthetic: true,
    schema_version: 1,
    retest_version: 1,
    status: "prepared",
    source_observation_version: 2,
    source_report_back_revision: 2,
    facilitated_session_context: "assisted_rehearsal",
    trial_entry_focus: true,
    workspace_setup_focus: false,
    packet_review_focus: false,
    report_back_focus: false,
    readout_next_action_focus: true,
    attempt: 2,
    attempt_limit: 2,
    observation_scope: "facilitated_internal_synthetic",
    independent_human_identity: "not_proven",
    outside_lab_validation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded",
    prepared_at: now,
    completed_at: null,
    ...overrides
  };
}

function participantReportBackProjectionRow(
  reportBackOverrides: Record<string, unknown> = {},
  receiptOverrides: Record<string, unknown> = {},
  observationOverrides?: Record<string, unknown>
): Record<string, unknown> {
  const receipt = evaluationReceiptRow(receiptOverrides);
  const currentObservation =
    observationOverrides === undefined ? null : observationRow(observationOverrides);
  return {
    ...reportBackRow(reportBackOverrides),
    ...Object.fromEntries(
      Object.entries(receipt).map(([column, value]) => [
        `evaluation_receipt_${column}`,
        value
      ])
    ),
    ...(currentObservation === null
      ? {}
      : Object.fromEntries(
          Object.entries(currentObservation).map(([column, value]) => [
            `observation_${column}`,
            value
          ])
        ))
  };
}

function normalizedSql(sql: string): string {
  return sql.replace(/\s+/gu, " ").trim();
}

describe("Postgres CaseProof synthetic trial workspace store", () => {
  it("exports the focused lifecycle surface", () => {
    expect(Object.getOwnPropertyNames(PostgresCaseProofSyntheticTrialWorkspaceStore.prototype).sort()).toEqual([
      "acceptInvitationForActor",
      "constructor",
      "createForActor",
      "createInvitationForOwnerActor",
      "getFollowUpRetestForActor",
      "getForActor",
      "getInvitationForOwnerActor",
      "getLabRouteForActor",
      "getMissingInformationResolutionForParticipantActor",
      "getOnboardingProgressForActor",
      "getParticipantReportBackForOwnerActor",
      "getProductionHoldChoiceForParticipantActor",
      "getReportBackForActor",
      "getSnapshotForActor",
      "listCaseSummariesForActor",
      "listHandoffRehearsalsForActor",
      "listReviewProgressForActor",
      "prepareFollowUpRetestForOwnerActor",
      "replacePendingInvitationForOwnerActor",
      "resetForActor",
      "revokeInvitationForOwnerActor",
      "saveEvaluationReceiptForActor",
      "saveHandoffRehearsalForActor",
      "saveMissingInformationResolutionForParticipantActor",
      "saveObservationForOwnerActor",
      "saveOnboardingProgressForActor",
      "saveProductionHoldChoiceForParticipantActor",
      "saveReportBackForActor",
      "saveReviewProgressForActor"
    ]);
  });

  it("returns one valid active synthetic demo owner or operator workspace without exposing actor data", async () => {
    const pool = new QueueingPool([
      [candidateRow()],
      [candidateRow({}, { membership_role: "operator", membership_id: participantMembershipId })]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({
      status: "ready",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    const result = await store.getForActor(actorId);
    expect(result).toEqual({
      status: "ready",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "operator"
      }
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "ready" ? result.workspace : null)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(actorId);

    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("FROM caseproof_account_memberships membership LEFT JOIN caseproof_accounts account");
    expect(query).toContain("membership.user_id = $1");
    expect(query).toContain("membership.account_kind = 'demo'");
    expect(query).toContain("membership.status = 'active'");
    expect(query).toContain("membership.deleted_at IS NULL");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([actorId]);
  });

  it("fails closed for duplicate, admin/viewer, mismatched, inactive, or malformed active demo membership state", async () => {
    const pool = new QueueingPool([
      [candidateRow(), candidateRow({ membership_id: participantMembershipId })],
      [candidateRow({}, { membership_role: "admin" })],
      [candidateRow({}, { membership_role: "viewer" })],
      [candidateRow({ account_synthetic: false })],
      [candidateRow({ account_status: "disabled" })],
      [candidateRow({ account_id: null, account_display_name: null })]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
  });

  it("returns not found without letting an unsafe actor identifier select records", async () => {
    const pool = new QueueingPool([[]]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "not_found" });
    await expect(store.getForActor("invalid actor id")).resolves.toEqual({ status: "ambiguous" });
    expect(pool.queries).toHaveLength(1);
  });

  it("distinguishes database unavailability from ambiguous membership state", async () => {
    const pool = new QueueingPool([], () => {
      throw new Error("synthetic database unavailable");
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.getForActor(actorId)).resolves.toEqual({ status: "unavailable" });
  });

  it("creates one generic synthetic demo owner workspace under a per-actor transaction lock", async () => {
    const pool = new QueueingPool([], (text, values) => {
      if (/INSERT\s+INTO\s+caseproof_accounts/iu.test(text)) {
        return [insertedAccountRow(String(values?.[0]))];
      }
      if (/INSERT\s+INTO\s+caseproof_account_memberships/iu.test(text)) {
        return [insertedMembershipRow(String(values?.[0]), String(values?.[1]))];
      }
      if (/INSERT\s+INTO\s+caseproof_synthetic_trial_case_summaries/iu.test(text)) {
        return [
          caseSummaryRow(Number(values?.[2]), {
            workspace_id: values?.[0],
            summary_id: values?.[1]
          })
        ];
      }
      return [];
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    const result = await store.createForActor(actorId);

    expect(result).toEqual({
      status: "created",
      workspace: {
        workspaceId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f-]{27}$/iu),
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "created" ? result.workspace : null)).toBe(true);
    expect(normalizedSql(pool.queries[0].text)).toBe("BEGIN");
    expect(normalizedSql(pool.queries[1].text)).toBe("SELECT pg_advisory_xact_lock(hashtext($1::text))");
    expect(pool.queries[1].values).toEqual([actorId]);
    expect(normalizedSql(pool.queries[2].text)).toContain(
      "FROM caseproof_account_memberships membership JOIN caseproof_accounts account ON membership.account_id = account.id WHERE membership.user_id = $1"
    );
    expect(normalizedSql(pool.queries[2].text)).toContain("FOR UPDATE OF membership, account");
    expect(normalizedSql(pool.queries[3].text)).toContain("INSERT INTO caseproof_accounts");
    expect(normalizedSql(pool.queries[3].text)).toContain("'demo', $2, 'demo', TRUE, 'active'");
    expect(pool.queries[3].values?.[1]).toBe("CaseProof Trial Workspace");
    expect(normalizedSql(pool.queries[4].text)).toContain("INSERT INTO caseproof_account_memberships");
    expect(normalizedSql(pool.queries[4].text)).toContain("$1, $2, 'demo', TRUE, $3, 'owner', 'active'");
    expect(pool.queries[4].values?.[2]).toBe(actorId);
    expect(pool.queries.slice(5, 8).every((query) => normalizedSql(query.text).includes(
      "INSERT INTO caseproof_synthetic_trial_case_summaries"
    ))).toBe(true);
    expect(normalizedSql(pool.queries[8].text)).toBe("COMMIT");
  });

  it("rolls back the workspace transaction when a summary insert fails", async () => {
    let summaryInsertCount = 0;
    const pool = new QueueingPool([], (text, values) => {
      if (/INSERT\s+INTO\s+caseproof_accounts/iu.test(text)) {
        return [insertedAccountRow(String(values?.[0]))];
      }
      if (/INSERT\s+INTO\s+caseproof_account_memberships/iu.test(text)) {
        return [insertedMembershipRow(String(values?.[0]), String(values?.[1]))];
      }
      if (/INSERT\s+INTO\s+caseproof_synthetic_trial_case_summaries/iu.test(text)) {
        summaryInsertCount += 1;
        if (summaryInsertCount === 3) {
          throw new Error("synthetic summary constraint failure");
        }
        return [
          caseSummaryRow(Number(values?.[2]), {
            workspace_id: values?.[0],
            summary_id: values?.[1]
          })
        ];
      }
      return [];
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    await expect(store.createForActor(actorId)).resolves.toEqual({ status: "unavailable" });
    expect(summaryInsertCount).toBe(3);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
    expect(pool.queries.some((query) => normalizedSql(query.text) === "COMMIT")).toBe(false);
  });

  it("returns an existing valid workspace and rolls back rather than creating through ambiguity", async () => {
    const existingPool = new QueueingPool([[], [], [candidateRow()], [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)], []]);
    const existingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(existingPool, {
      caseSummariesEnabled: true
    });

    await expect(existingStore.createForActor(actorId)).resolves.toEqual({
      status: "existing",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(normalizedSql(existingPool.queries[4].text)).toBe("COMMIT");

    const ambiguousPool = new QueueingPool([[], [], [candidateRow({}, { membership_role: "viewer" })], []]);
    const ambiguousStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(ambiguousPool, {
      caseSummariesEnabled: true
    });

    await expect(ambiguousStore.createForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    expect(ambiguousPool.queries).toHaveLength(4);
    expect(normalizedSql(ambiguousPool.queries[3].text)).toBe("ROLLBACK");
  });

  it("creates the opt-in synthetic manual lab route in the same transaction", async () => {
    const pool = new QueueingPool([], (text, values) => {
      if (/INSERT\s+INTO\s+caseproof_accounts/iu.test(text)) return [insertedAccountRow(String(values?.[0]))];
      if (/INSERT\s+INTO\s+caseproof_account_memberships/iu.test(text)) {
        return [insertedMembershipRow(String(values?.[0]), String(values?.[1]))];
      }
      if (/INSERT\s+INTO\s+caseproof_lab_directory_entries/iu.test(text)) {
        return [syntheticLabRow({ id: values?.[0], created_by_account_id: values?.[1] })];
      }
      return [];
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: false,
      syntheticLabRouteEnabled: true
    });

    const result = await store.createForActor(actorId);
    expect(result).toMatchObject({ status: "created" });
    expect(normalizedSql(pool.queries[5].text)).toContain("FROM caseproof_lab_directory_entries");
    expect(normalizedSql(pool.queries[6].text)).toContain("INSERT INTO caseproof_lab_directory_entries");
    expect(pool.queries[6].values?.[1]).toBe(result.status === "created" ? result.workspace.workspaceId : null);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("rolls back a newly inserted synthetic lab route when a later case-summary write fails", async () => {
    const pool = new QueueingPool([], (text, values) => {
      if (/INSERT\s+INTO\s+caseproof_accounts/iu.test(text)) {
        return [insertedAccountRow(String(values?.[0]))];
      }
      if (/INSERT\s+INTO\s+caseproof_account_memberships/iu.test(text)) {
        return [insertedMembershipRow(String(values?.[0]), String(values?.[1]))];
      }
      if (/SELECT[\s\S]+FROM\s+caseproof_lab_directory_entries/iu.test(text)) return [];
      if (/INSERT\s+INTO\s+caseproof_lab_directory_entries/iu.test(text)) {
        return [syntheticLabRow({ id: values?.[0], created_by_account_id: values?.[1] })];
      }
      if (/INSERT\s+INTO\s+caseproof_synthetic_trial_case_summaries/iu.test(text)) return [];
      return [];
    });
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      syntheticLabRouteEnabled: true
    });

    await expect(store.createForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    const labInsertIndex = pool.queries.findIndex((query) =>
      /INSERT\s+INTO\s+caseproof_lab_directory_entries/iu.test(query.text)
    );
    const summaryInsertIndex = pool.queries.findIndex((query) =>
      /INSERT\s+INTO\s+caseproof_synthetic_trial_case_summaries/iu.test(query.text)
    );
    expect(labInsertIndex).toBeGreaterThan(-1);
    expect(summaryInsertIndex).toBeGreaterThan(labInsertIndex);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("resumes only with exactly one valid opt-in synthetic manual lab route", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [syntheticLabRow()]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: false,
      syntheticLabRouteEnabled: true
    });

    await expect(store.createForActor(actorId)).resolves.toMatchObject({ status: "existing" });
    expect(pool.queries.some((query) => /INSERT\s+INTO\s+caseproof_lab_directory_entries/iu.test(query.text))).toBe(false);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("rolls back opt-in create/resume for duplicate or malformed synthetic lab routes", async () => {
    const duplicatePool = new QueueingPool([[], [], [candidateRow()], [syntheticLabRow(), syntheticLabRow({ id: "00000000-0000-4000-8000-000000000906" })]]);
    const duplicateStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(duplicatePool, {
      caseSummariesEnabled: false,
      syntheticLabRouteEnabled: true
    });
    await expect(duplicateStore.createForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(duplicatePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const malformedPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [syntheticLabRow(), syntheticLabRow({
        id: "00000000-0000-4000-8000-000000000907",
        display_name: "Unexpected Synthetic Lab"
      })]
    ]);
    const malformedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool, {
      caseSummariesEnabled: false,
      syntheticLabRouteEnabled: true
    });
    await expect(malformedStore.createForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(malformedPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("keeps workspace creation/reset owner-only and rejects already-active participants", async () => {
    const operatorCandidate = candidateRow({}, {
      membership_id: participantMembershipId,
      membership_role: "operator",
      membership_user_id: participantActorId
    });

    const createPool = new QueueingPool([[], [], [operatorCandidate], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(createPool).createForActor(participantActorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(createPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const resetPool = new QueueingPool([[], [], [operatorCandidate], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(resetPool).resetForActor(
        participantActorId,
        workspaceId
      )
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(resetPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const acceptPool = new QueueingPool([[], [], [operatorCandidate], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(acceptPool).acceptInvitationForActor(
        participantActorId,
        claimCode
      )
    ).resolves.toEqual({ status: "already_active" });
    expect(normalizedSql(acceptPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("retires the exact opt-in synthetic manual lab route during reset", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [syntheticLabRow()],
      [{ id: syntheticLabId, connection_status: "inactive", deleted_at: now }],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: workspaceId }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: false,
      syntheticLabRouteEnabled: true
    });

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });
    expect(normalizedSql(pool.queries[3].text)).toContain("FROM caseproof_lab_directory_entries");
    expect(normalizedSql(pool.queries[4].text)).toContain("UPDATE caseproof_lab_directory_entries");
    expect(pool.queries[4].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("rolls back reset when the opt-in synthetic lab route is ambiguous", async () => {
    const pool = new QueueingPool([[], [], [candidateRow()], [syntheticLabRow(), syntheticLabRow({ id: "00000000-0000-4000-8000-000000000906" })], []]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: false,
      syntheticLabRouteEnabled: true
    });

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "ambiguous" });
    expect(pool.queries.some((query) => /UPDATE\s+caseproof_lab_directory_entries/iu.test(query.text))).toBe(false);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("creates, reads, and revokes one owner invitation without passing the raw claim code to SQL", async () => {
    const createPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [],
      [invitationRow()],
      []
    ]);
    const createStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(createPool, {
      generateInvitationClaimCode: () => claimCode,
      caseSummariesEnabled: true
    });
    await expect(
      createStore.createInvitationForOwnerActor(actorId, workspaceId)
    ).resolves.toMatchObject({
      status: "created",
      claimCode,
      invitation: {
        invitationId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f-]{27}$/iu),
        workspaceId,
        status: "pending",
        participantRole: "operator",
        delivery: "manual_code_only",
        publicLink: "disabled",
        createdAt: now,
        acceptedAt: null
      }
    });
    expect(createPool.queries.flatMap((query) => query.values ?? [])).not.toContain(claimCode);
    expect(String(createPool.queries[4].values?.[2] ?? "")).toMatch(/^[0-9a-f]{64}$/iu);
    expect(normalizedSql(createPool.queries[5].text)).toBe("COMMIT");

    const lookupPool = new QueueingPool([[candidateRow()], [invitationRow()]]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(lookupPool).getInvitationForOwnerActor(actorId)
    ).resolves.toEqual({
      status: "ready",
      invitation: {
        invitationId,
        workspaceId,
        status: "pending",
        participantRole: "operator",
        delivery: "manual_code_only",
        publicLink: "disabled",
        createdAt: now,
        acceptedAt: null
      }
    });

    const revokePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [invitationRow()],
      [{ id: invitationId }],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(revokePool).revokeInvitationForOwnerActor(
        actorId,
        invitationId
      )
    ).resolves.toEqual({ status: "revoked" });
    expect(normalizedSql(revokePool.queries[4].text)).toContain(
      "UPDATE caseproof_synthetic_trial_invitations"
    );
    expect(revokePool.queries[4].values).toEqual([invitationId, workspaceId]);
  });

  it("atomically replaces one pending owner invitation without passing the raw claim code to SQL", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [invitationRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: invitationId }],
      [invitationRow({ id: replacementInvitationId })],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      generateInvitationClaimCode: () => claimCode,
      caseSummariesEnabled: true
    });

    await expect(
      store.replacePendingInvitationForOwnerActor(actorId, invitationId)
    ).resolves.toEqual({
      status: "replaced",
      claimCode,
      invitation: {
        invitationId: replacementInvitationId,
        workspaceId,
        status: "pending",
        participantRole: "operator",
        delivery: "manual_code_only",
        publicLink: "disabled",
        createdAt: now,
        acceptedAt: null
      }
    });
    expect(pool.queries.flatMap((query) => query.values ?? [])).not.toContain(claimCode);
    expect(normalizedSql(pool.queries[5].text)).toContain(
      "UPDATE caseproof_synthetic_trial_invitations"
    );
    expect(pool.queries[5].values).toEqual([invitationId, workspaceId, actorId]);
    expect(normalizedSql(pool.queries[6].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_invitations"
    );
    expect(String(pool.queries[6].values?.[2] ?? "")).toMatch(/^[0-9a-f]{64}$/iu);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("rolls back the old invitation when atomic replacement insertion fails", async () => {
    const pool = new ConnectedQueueingPool([
      [],
      [],
      [candidateRow()],
      [invitationRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: invitationId }]
    ]);
    pool.transactionClient.throwOnInvitationInsert = true;
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      generateInvitationClaimCode: () => claimCode,
      caseSummariesEnabled: true
    });

    await expect(
      store.replacePendingInvitationForOwnerActor(actorId, invitationId)
    ).resolves.toEqual({ status: "unavailable" });
    expect(
      pool.transactionClient.queries.some((query) =>
        /UPDATE\s+caseproof_synthetic_trial_invitations/iu.test(query.text)
      )
    ).toBe(true);
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
    expect(
      pool.transactionClient.queries.some((query) => normalizedSql(query.text) === "COMMIT")
    ).toBe(false);
    expect(pool.transactionClient.releaseCount).toBe(1);
  });

  it("keeps atomic replacement closed for stale, malformed, or participant-active state", async () => {
    const stalePool = new QueueingPool([[], [], [candidateRow()], [invitationRow()], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(stalePool)
        .replacePendingInvitationForOwnerActor(
          actorId,
          replacementInvitationId
        )
    ).resolves.toEqual({ status: "stale" });
    expect(
      stalePool.queries.some((query) => /UPDATE\s+caseproof_synthetic_trial_invitations/iu.test(query.text))
    ).toBe(false);

    const malformedPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [invitationRow({ claim_code_sha256: "invalid" })],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool)
        .replacePendingInvitationForOwnerActor(actorId, invitationId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(
      malformedPool.queries.some((query) => /UPDATE\s+caseproof_synthetic_trial_invitations/iu.test(query.text))
    ).toBe(false);

    const participantActivePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [invitationRow()],
      [
        { id: membershipId, user_id: actorId, role: "owner" },
        { id: participantMembershipId, user_id: participantActorId, role: "operator" }
      ],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(participantActivePool, {
        generateInvitationClaimCode: () => claimCode,
        caseSummariesEnabled: true
      }).replacePendingInvitationForOwnerActor(actorId, invitationId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(
      participantActivePool.queries.some((query) => /UPDATE\s+caseproof_synthetic_trial_invitations/iu.test(query.text))
    ).toBe(false);
  });

  it("rejects a revoked or expired invitation claim code before provisioning participant membership", async () => {
    const revokedClaimPool = new QueueingPool([[], [], [], [], []]);

    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(revokedClaimPool).acceptInvitationForActor(
        participantActorId,
        claimCode
      )
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(revokedClaimPool.queries[3].text)).toContain(
      "invitation.invitation_status = 'pending'"
    );
    expect(normalizedSql(revokedClaimPool.queries[3].text)).toContain(
      "invitation.created_at > CURRENT_TIMESTAMP - INTERVAL '7 days'"
    );
    expect(
      revokedClaimPool.queries.some((query) => /INSERT INTO caseproof_account_memberships/iu.test(query.text))
    ).toBe(false);
    expect(normalizedSql(revokedClaimPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("fails closed for malformed active owner invitation rows", async () => {
    const malformedInvitation = invitationRow({ claim_code_sha256: "not-a-valid-hash" });
    const lookupPool = new QueueingPool([[candidateRow()], [malformedInvitation]]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(lookupPool).getInvitationForOwnerActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });

    const createPool = new QueueingPool([[], [], [candidateRow()], [malformedInvitation], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(createPool).createInvitationForOwnerActor(
        actorId,
        workspaceId
      )
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(createPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
    expect(createPool.queries.some((query) => /INSERT INTO caseproof_synthetic_trial_invitations/iu.test(query.text))).toBe(false);

    const revokePool = new QueueingPool([[], [], [candidateRow()], [malformedInvitation], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(revokePool).revokeInvitationForOwnerActor(
        actorId,
        invitationId
      )
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(revokePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
    expect(revokePool.queries.some((query) => /UPDATE caseproof_synthetic_trial_invitations/iu.test(query.text))).toBe(false);
  });

  it("keeps owner invitation lookup and mutations closed to operator members", async () => {
    const operatorCandidate = candidateRow({}, {
      membership_id: participantMembershipId,
      membership_role: "operator",
      membership_user_id: participantActorId
    });
    const lookupPool = new QueueingPool([[operatorCandidate]]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(lookupPool).getInvitationForOwnerActor(participantActorId)
    ).resolves.toEqual({ status: "not_found" });
    expect(lookupPool.queries).toHaveLength(1);

    const createPool = new QueueingPool([[], [], [operatorCandidate], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(createPool).createInvitationForOwnerActor(
        participantActorId,
        workspaceId
      )
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(createPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const revokePool = new QueueingPool([[], [], [operatorCandidate], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(revokePool).revokeInvitationForOwnerActor(
        participantActorId,
        invitationId
      )
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(revokePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("accepts a pending invitation into an operator membership and rejects duplicate or malformed invitation state", async () => {
    const acceptPool = new QueueingPool([
      [],
      [],
      [],
      [pendingInvitationClaimRow()],
      [insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")],
      [invitationRow({ invitation_status: "accepted", accepted_by_user_id: participantActorId, accepted_at: now })],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(acceptPool).acceptInvitationForActor(
        participantActorId,
        claimCode
      )
    ).resolves.toEqual({
      status: "accepted",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "operator"
      }
    });
    expect(acceptPool.queries.flatMap((query) => query.values ?? [])).not.toContain(claimCode);
    expect(String(acceptPool.queries[3].values?.[0] ?? "")).toMatch(/^[0-9a-f]{64}$/iu);
    expect(normalizedSql(acceptPool.queries[3].text)).toContain("FOR UPDATE OF account");
    expect(normalizedSql(acceptPool.queries[3].text)).not.toContain("FOR UPDATE OF invitation");
    expect(normalizedSql(acceptPool.queries[4].text)).toContain(
      "$1, $2, 'demo', TRUE, $3, 'operator', 'active'"
    );
    expect(normalizedSql(acceptPool.queries[5].text)).toContain(
      "created_at > CURRENT_TIMESTAMP - INTERVAL '7 days'"
    );

    const duplicateInvitationPool = new QueueingPool([[], [], [], [pendingInvitationClaimRow(), pendingInvitationClaimRow({ membership_id: participantMembershipId })], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(duplicateInvitationPool).acceptInvitationForActor(
        participantActorId,
        claimCode
      )
    ).resolves.toEqual({ status: "ambiguous" });

    const acceptedConflictPool = new QueueingPool([
      [],
      [],
      [],
      [pendingInvitationClaimRow()],
      [insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")],
      [],
      [{ invitation_status: "accepted" }],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(acceptedConflictPool).acceptInvitationForActor(
        participantActorId,
        claimCode
      )
    ).resolves.toEqual({ status: "already_accepted" });
  });

  it("does not query or provision case summaries while their gate is disabled", async () => {
    const existingPool = new QueueingPool([[], [], [candidateRow()], []]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(existingPool);

    await expect(store.createForActor(actorId)).resolves.toEqual({
      status: "existing",
      workspace: {
        workspaceId,
        accountKind: "demo",
        environment: "demo",
        synthetic: true,
        membershipRole: "owner"
      }
    });
    expect(existingPool.queries.some((query) => query.text.includes("caseproof_synthetic_trial_case_summaries"))).toBe(false);

    const readPool = new QueueingPool();
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(readPool).listCaseSummariesForActor(actorId)
    ).resolves.toEqual({ status: "not_found" });
    expect(readPool.queries).toHaveLength(0);
  });

  it("fails closed instead of reseeding over revoked case-summary tombstones", async () => {
    const tombstones = [1, 2, 3].map((displayOrder) =>
      caseSummaryRow(displayOrder, { summary_status: "revoked", deleted_at: now })
    );
    const pool = new QueueingPool([[], [], [candidateRow()], tombstones, []]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    await expect(store.createForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    expect(pool.queries.some((query) => /INSERT\s+INTO\s+caseproof_synthetic_trial_case_summaries/iu.test(query.text))).toBe(false);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("lists only one actor-owned workspace's complete minimized summary set", async () => {
    const rows = [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)].map((row) => ({
      workspace_count: 1,
      membership_count: 1,
      scoped_workspace_id: workspaceId,
      ...row
    }));
    const pool = new QueueingPool([rows]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    const result = await store.listCaseSummariesForActor(actorId);

    expect(result).toEqual({
      status: "ready",
      workspaceId,
      summaries: [
        expect.objectContaining({ displayOrder: 1, summaryLabel: "Demo crown readiness review" }),
        expect.objectContaining({ displayOrder: 2, summaryLabel: "Demo bridge route review" }),
        expect.objectContaining({ displayOrder: 3, summaryLabel: "Completed demo reference" })
      ]
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(actorId);
    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("membership.user_id = $1");
    expect(query).toContain("membership.role IN ('owner', 'operator')");
    expect(query).toContain("COUNT(DISTINCT workspace_id)");
    expect(query).toContain("summary.workspace_id = actor_scope.workspace_id");
    expect(query).not.toMatch(/SELECT\s+\*/iu);
    expect(pool.queries[0].values).toEqual([actorId]);
  });

  it("fails closed when summary ownership or cardinality is missing, duplicate, or ambiguous", async () => {
    const pool = new QueueingPool([
      [{ workspace_count: 0, membership_count: 0, scoped_workspace_id: null }],
      [
        {
          workspace_count: 2,
          membership_count: 2,
          scoped_workspace_id: workspaceId,
          ...caseSummaryRow(1)
        }
      ],
      [
        {
          workspace_count: 1,
          membership_count: 2,
          scoped_workspace_id: workspaceId,
          ...caseSummaryRow(1)
        }
      ],
      [
        {
          workspace_count: 1,
          membership_count: 1,
          scoped_workspace_id: workspaceId,
          ...caseSummaryRow(1)
        }
      ]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    await expect(store.listCaseSummariesForActor(actorId)).resolves.toEqual({ status: "not_found" });
    await expect(store.listCaseSummariesForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.listCaseSummariesForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.listCaseSummariesForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.listCaseSummariesForActor("unsafe actor")).resolves.toEqual({ status: "ambiguous" });
    expect(pool.queries).toHaveLength(4);
  });

  it("derives one exact synthetic manual lab route and three bindings in one actor-scoped read", async () => {
    const pool = new QueueingPool([[
      joinedLabRouteRow(1),
      joinedLabRouteRow(2),
      joinedLabRouteRow(3)
    ]]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      syntheticLabRouteEnabled: true
    });

    const result = await store.getLabRouteForActor(actorId);

    expect(result).toEqual({
      status: "ready",
      workspaceId,
      labRoute: {
        labDirectoryEntryId: syntheticLabId,
        displayName: "Synthetic Review Lab",
        routeMode: "manual_review",
        manualPacketAllowed: true,
        seamlessExchangeEligible: false,
        synthetic: true
      },
      summaryBindings: [1, 2, 3].map((displayOrder) => ({
        summaryId: caseSummaryRow(displayOrder).summary_id,
        displayOrder,
        labDirectoryEntryId: syntheticLabId
      }))
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(actorId);
    expect(pool.queries).toHaveLength(1);
    expect(pool.queries[0].values).toEqual([actorId]);
    const query = normalizedSql(pool.queries[0].text);
    expect(query).toContain("FROM caseproof_account_memberships membership");
    expect(query).toContain("LEFT JOIN caseproof_accounts account");
    expect(query).toContain("LEFT JOIN caseproof_synthetic_trial_case_summaries summary");
    expect(query).toContain("LEFT JOIN caseproof_lab_directory_entries lab");
    expect(query).toContain("membership.user_id = $1");
    expect(query).toContain("lab.created_by_account_id = scoped_membership.membership_account_id");
    expect(query).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/iu);
  });

  it("does not query the lab-route projection unless both backing read capabilities are enabled", async () => {
    for (const options of [
      { caseSummariesEnabled: false, syntheticLabRouteEnabled: true },
      { caseSummariesEnabled: true, syntheticLabRouteEnabled: false }
    ]) {
      const pool = new QueueingPool();
      const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, options);
      await expect(store.getLabRouteForActor(actorId)).resolves.toEqual({ status: "not_found" });
      expect(pool.queries).toHaveLength(0);
    }

    const unsafePool = new QueueingPool();
    const unsafeStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(unsafePool, {
      caseSummariesEnabled: true,
      syntheticLabRouteEnabled: true
    });
    await expect(unsafeStore.getLabRouteForActor("unsafe actor")).resolves.toEqual({ status: "ambiguous" });
    expect(unsafePool.queries).toHaveLength(0);
  });

  it("fails the joined lab route closed for missing, duplicate, malformed, or cross-scope state", async () => {
    const secondLabId = "00000000-0000-4000-8000-000000000906";
    const pool = new QueueingPool([
      [{ workspace_count: 0, membership_count: 0 }],
      [joinedLabRouteRow(1, { workspace_count: 1, membership_count: 2 })],
      [joinedLabRouteRow(1), joinedLabRouteRow(2)],
      [1, 2, 3].map((order) => joinedLabRouteRow(order, { lab_id: null })),
      [1, 2, 3].map((order) =>
        joinedLabRouteRow(order, {
          lab_created_by_account_id: "00000000-0000-4000-8000-000000000999"
        })
      ),
      [1, 2, 3].flatMap((order) => [
        joinedLabRouteRow(order),
        joinedLabRouteRow(order, { lab_id: secondLabId })
      ]),
      [
        joinedLabRouteRow(1),
        joinedLabRouteRow(2, { summary_synthetic: false }),
        joinedLabRouteRow(3)
      ],
      [1, 2, 3].map((order) => joinedLabRouteRow(order, { membership_role: "viewer" }))
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      syntheticLabRouteEnabled: true
    });

    await expect(store.getLabRouteForActor(actorId)).resolves.toEqual({ status: "not_found" });
    for (let attempt = 0; attempt < 7; attempt += 1) {
      await expect(store.getLabRouteForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    }
    expect(pool.queries).toHaveLength(8);

    const unavailablePool = new QueueingPool([], () => {
      throw new Error("synthetic lab route read unavailable");
    });
    const unavailableStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(unavailablePool, {
      caseSummariesEnabled: true,
      syntheticLabRouteEnabled: true
    });
    await expect(unavailableStore.getLabRouteForActor(actorId)).resolves.toEqual({ status: "unavailable" });
  });

  it("resets only the exact current workspace by revoking its membership and disabling its account", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: workspaceId }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool);

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });

    expect(normalizedSql(pool.queries[1].text)).toBe("SELECT pg_advisory_xact_lock(hashtext($1::text))");
    expect(normalizedSql(pool.queries[3].text)).toContain(
      "SELECT id, user_id, role FROM caseproof_account_memberships"
    );
    expect(normalizedSql(pool.queries[6].text)).toContain(
      "DELETE FROM caseproof_synthetic_trial_onboarding_progress"
    );
    expect(normalizedSql(pool.queries[4].text)).toContain("to_regclass");
    expect(normalizedSql(pool.queries[5].text)).toContain("to_regclass");
    expect(normalizedSql(pool.queries[7].text)).toContain("to_regclass");
    const membershipUpdate = normalizedSql(pool.queries[10].text);
    expect(membershipUpdate).toContain("UPDATE caseproof_account_memberships");
    expect(membershipUpdate).toContain("SET status = 'revoked'");
    expect(membershipUpdate).toContain("WHERE account_id = $1");
    expect(membershipUpdate).toContain("role IN ('owner', 'operator')");
    expect(pool.queries[10].values).toEqual([workspaceId]);
    const accountUpdate = normalizedSql(pool.queries[11].text);
    expect(accountUpdate).toContain("UPDATE caseproof_accounts");
    expect(accountUpdate).toContain("SET status = 'disabled'");
    expect(accountUpdate).toContain("WHERE id = $1");
    expect(accountUpdate).toContain("AND kind = 'demo'");
    expect(accountUpdate).toContain("AND environment = 'demo'");
    expect(accountUpdate).toContain("AND synthetic = TRUE");
    expect(normalizedSql(pool.queries[12].text)).toBe("COMMIT");
  });

  it("deletes observations before receipts and report-back during an atomic workspace reset", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ table_exists: false }],
      [{ table_exists: true }],
      [],
      [{ workspace_id: workspaceId }],
      [{ table_exists: true }],
      [{ user_id: actorId }],
      [{ user_id: actorId }],
      [{ user_id: actorId }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: workspaceId }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: false,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    });

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });
    const retestDeleteIndex = pool.queries.findIndex((query) =>
      /DELETE FROM caseproof_synthetic_trial_follow_up_retests/iu.test(query.text)
    );
    const observationDeleteIndex = pool.queries.findIndex((query) =>
      /DELETE FROM caseproof_synthetic_trial_observations/iu.test(query.text)
    );
    const receiptDeleteIndex = pool.queries.findIndex((query) =>
      /DELETE FROM caseproof_synthetic_trial_evaluation_receipts/iu.test(query.text)
    );
    const reportBackDeleteIndex = pool.queries.findIndex((query) =>
      /DELETE FROM caseproof_synthetic_trial_report_back/iu.test(query.text)
    );
    expect(retestDeleteIndex).toBeGreaterThan(0);
    expect(observationDeleteIndex).toBeGreaterThan(retestDeleteIndex);
    expect(receiptDeleteIndex).toBeGreaterThan(observationDeleteIndex);
    expect(reportBackDeleteIndex).toBeGreaterThan(receiptDeleteIndex);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("retires exactly three active summaries during a summary-enabled reset", async () => {
    const summaryRows = [1, 2, 3].map((displayOrder) => ({
      summary_id: caseSummaryRow(displayOrder).summary_id
    }));
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      summaryRows,
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: workspaceId }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });
    const summaryUpdate = normalizedSql(pool.queries[10].text);
    expect(summaryUpdate).toContain("UPDATE caseproof_synthetic_trial_case_summaries");
    expect(summaryUpdate).toContain("SET summary_status = 'revoked'");
    expect(summaryUpdate).toContain("deleted_at = CURRENT_TIMESTAMP");
    expect(pool.queries[10].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries[13].text)).toBe("COMMIT");
  });

  it("removes participant state workspace-wide and revokes any current invitation during reset", async () => {
    const reviewRows = [1, 2].map((displayOrder) => ({
      user_id: displayOrder === 1 ? actorId : participantActorId,
      summary_id: caseSummaryRow(displayOrder).summary_id
    }));
    const summaryRows = [1, 2, 3].map((displayOrder) => ({
      summary_id: caseSummaryRow(displayOrder).summary_id
    }));
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [
        { id: membershipId, user_id: actorId, role: "owner" },
        { id: participantMembershipId, user_id: participantActorId, role: "operator" }
      ],
      [{ table_exists: true }],
      [{ table_exists: true }],
      [{ user_id: participantActorId }],
      [{ user_id: actorId }],
      [{ table_exists: true }],
      [{ table_exists: true }],
      [{ table_exists: false }],
      [{ user_id: participantActorId, summary_id: caseSummaryRow(1).summary_id }],
      reviewRows,
      summaryRows,
      [{ id: invitationId }],
      [
        { id: membershipId, user_id: actorId, role: "owner" },
        { id: participantMembershipId, user_id: participantActorId, role: "operator" }
      ],
      [{ id: workspaceId }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true
    });

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });
    expect(normalizedSql(pool.queries[6].text)).toContain(
      "DELETE FROM caseproof_synthetic_trial_report_back"
    );
    expect(pool.queries[6].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries[7].text)).toContain(
      "DELETE FROM caseproof_synthetic_trial_onboarding_progress"
    );
    expect(pool.queries[7].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries[11].text)).toContain(
      "DELETE FROM caseproof_synthetic_trial_missing_information_resolutions"
    );
    expect(pool.queries[11].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries[12].text)).toContain(
      "DELETE FROM caseproof_synthetic_trial_review_progress"
    );
    expect(pool.queries[12].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries[13].text)).toContain(
      "UPDATE caseproof_synthetic_trial_case_summaries"
    );
    expect(normalizedSql(pool.queries[14].text)).toContain(
      "UPDATE caseproof_synthetic_trial_invitations"
    );
    expect(normalizedSql(pool.queries[14].text)).toContain("accepted_by_user_id = NULL");
    expect(normalizedSql(pool.queries[14].text)).toContain("accepted_at = NULL");
    expect(normalizedSql(pool.queries[14].text)).toContain(
      "invitation_status IN ('pending', 'accepted')"
    );
    expect(pool.queries[14].values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries[15].text)).toContain(
      "UPDATE caseproof_account_memberships"
    );
    expect(normalizedSql(pool.queries[17].text)).toBe("COMMIT");
  });

  it("returns stale, not found, or ambiguous without mutating and rolls back failed connected transactions", async () => {
    const stalePool = new QueueingPool([[], [], [candidateRow()], []]);
    const staleStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(stalePool);
    await expect(staleStore.resetForActor(actorId, "00000000-0000-0000-0000-000000000999")).resolves.toEqual({
      status: "stale"
    });
    expect(stalePool.queries).toHaveLength(4);
    expect(normalizedSql(stalePool.queries[3].text)).toBe("ROLLBACK");

    const missingPool = new QueueingPool([[], [], [], []]);
    const missingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(missingPool);
    await expect(missingStore.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(missingPool.queries[3].text)).toBe("ROLLBACK");

    const connectedPool = new ConnectedQueueingPool([
      [],
      [],
      [candidateRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ table_exists: false }]
    ]);
    connectedPool.transactionClient.throwOnMembershipUpdate = true;
    const connectedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(connectedPool);
    await expect(connectedStore.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "unavailable" });
    expect(connectedPool.connectCount).toBe(1);
    expect(connectedPool.queries).toEqual([]);
    expect(connectedPool.transactionClient.releaseCount).toBe(1);
    expect(normalizedSql(connectedPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("reads only the active actor-owned workspace progress and exposes a frozen revision-zero snapshot when absent", async () => {
    const absentPool = new QueueingPool([[candidateRow()], []]);
    const absentStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(absentPool);

    await expect(absentStore.getOnboardingProgressForActor(actorId)).resolves.toEqual({
      status: "ready",
      progress: { workspaceId, completedStepIds: [], revision: 0 }
    });
    const absentResult = await absentStore.getOnboardingProgressForActor("invalid actor id");
    expect(absentResult).toEqual({ status: "ambiguous" });
    expect(absentPool.queries).toHaveLength(2);

    const completedPool = new QueueingPool([[candidateRow()], [onboardingProgressRow()]]);
    const completedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(completedPool);
    const completed = await completedStore.getOnboardingProgressForActor(actorId);
    expect(completed).toEqual({
      status: "ready",
      progress: {
        workspaceId,
        completedStepIds: [onboardingSteps[0], onboardingSteps[2]],
        revision: 1
      }
    });
    expect(Object.isFrozen(completed)).toBe(true);
    expect(Object.isFrozen(completed.status === "ready" ? completed.progress : null)).toBe(true);
    expect(Object.isFrozen(completed.status === "ready" ? completed.progress.completedStepIds : null)).toBe(true);
    expect(JSON.stringify(completed)).not.toContain(actorId);

    const progressQuery = normalizedSql(completedPool.queries[1].text);
    expect(progressQuery).toContain("FROM caseproof_synthetic_trial_onboarding_progress");
    expect(progressQuery).toContain("WHERE workspace_id = $1 AND user_id = $2");
    expect(progressQuery).not.toMatch(/SELECT\s+\*/iu);
    expect(completedPool.queries[1].values).toEqual([workspaceId, actorId]);
  });

  it("fails closed for malformed or duplicate onboarding rows and database failures", async () => {
    const malformedPool = new QueueingPool([
      [candidateRow()],
      [onboardingProgressRow({ schema_version: 2 })],
      [candidateRow()],
      [onboardingProgressRow(), onboardingProgressRow({ revision: 2 })]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool);
    await expect(store.getOnboardingProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.getOnboardingProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });

    const unavailablePool = new QueueingPool([], () => {
      throw new Error("synthetic onboarding database failure");
    });
    await expect(new PostgresCaseProofSyntheticTrialWorkspaceStore(unavailablePool).getOnboardingProgressForActor(actorId)).resolves.toEqual({
      status: "unavailable"
    });
  });

  it("inserts revision one and updates exact revisions under the per-actor transaction lock", async () => {
    const insertPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [],
      [
        onboardingProgressRow({
          review_demo_workflow: true,
          inspect_packet_readiness: false,
          review_closed_actions: false,
          identify_next_safe_action: true
        })
      ],
      []
    ]);
    const insertStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(insertPool);
    await expect(
      insertStore.saveOnboardingProgressForActor(actorId, [onboardingSteps[3], onboardingSteps[0]], workspaceId, 0)
    ).resolves.toEqual({
      status: "saved",
      progress: { workspaceId, completedStepIds: [onboardingSteps[0], onboardingSteps[3]], revision: 1 }
    });
    expect(normalizedSql(insertPool.queries[1].text)).toContain("pg_advisory_xact_lock");
    expect(insertPool.queries[1].values).toEqual([[actorId, workspaceId].sort()]);
    const insert = normalizedSql(insertPool.queries[4].text);
    expect(insert).toContain("INSERT INTO caseproof_synthetic_trial_onboarding_progress");
    expect(insert).toContain("$1, 'demo', TRUE, $2, 1, 1, $3, $4, $5, $6");
    expect(insertPool.queries[4].values).toEqual([workspaceId, actorId, true, false, false, true]);
    expect(normalizedSql(insertPool.queries[5].text)).toBe("COMMIT");

    const updatePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [onboardingProgressRow()],
      [onboardingProgressRow({ revision: 2, review_demo_workflow: false, review_closed_actions: false, identify_next_safe_action: true })],
      []
    ]);
    const updateStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(updatePool);
    await expect(updateStore.saveOnboardingProgressForActor(actorId, [onboardingSteps[3]], workspaceId, 1)).resolves.toEqual({
      status: "saved",
      progress: { workspaceId, completedStepIds: [onboardingSteps[3]], revision: 2 }
    });
    const update = normalizedSql(updatePool.queries[4].text);
    expect(update).toContain("UPDATE caseproof_synthetic_trial_onboarding_progress");
    expect(update).toContain("WHERE workspace_id = $1 AND user_id = $2 AND revision = $3");
    expect(update).toContain("AND account_kind = 'demo' AND synthetic = TRUE AND schema_version = 1");
    expect(updatePool.queries[4].values).toEqual([workspaceId, actorId, 1, false, false, false, true]);
  });

  it("rejects invalid steps and stale workspace or revision preconditions without mutating", async () => {
    const invalidPool = new QueueingPool();
    const invalidStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(invalidPool);
    await expect(
      invalidStore.saveOnboardingProgressForActor(actorId, [onboardingSteps[0], onboardingSteps[0]], workspaceId, 0)
    ).resolves.toEqual({ status: "ambiguous" });
    await expect(invalidStore.saveOnboardingProgressForActor(actorId, ["not-allowed"], workspaceId, 0)).resolves.toEqual({
      status: "ambiguous"
    });
    await expect(
      invalidStore.saveOnboardingProgressForActor(actorId, [], "not-a-workspace-id", 0)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(invalidPool.queries).toEqual([]);

    const staleWorkspacePool = new QueueingPool([[], [], [candidateRow()], []]);
    const staleWorkspaceStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(staleWorkspacePool);
    await expect(
      staleWorkspaceStore.saveOnboardingProgressForActor(actorId, [], "00000000-0000-0000-0000-000000000999", 0)
    ).resolves.toEqual({ status: "stale" });
    expect(normalizedSql(staleWorkspacePool.queries[3].text)).toBe("ROLLBACK");

    const staleRevisionPool = new QueueingPool([[], [], [candidateRow()], [onboardingProgressRow()], []]);
    const staleRevisionStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(staleRevisionPool);
    await expect(staleRevisionStore.saveOnboardingProgressForActor(actorId, [], workspaceId, 0)).resolves.toEqual({
      status: "stale"
    });
    expect(normalizedSql(staleRevisionPool.queries[4].text)).toBe("ROLLBACK");
  });

  it("rolls back ambiguous or unavailable onboarding saves without crossing actor/workspace scope", async () => {
    const ambiguousPool = new QueueingPool([[], [], [candidateRow(), candidateRow({ membership_id: "00000000-0000-0000-0000-000000000903" })], []]);
    const ambiguousStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(ambiguousPool);
    await expect(ambiguousStore.saveOnboardingProgressForActor(actorId, [], workspaceId, 0)).resolves.toEqual({
      status: "ambiguous"
    });
    expect(normalizedSql(ambiguousPool.queries[3].text)).toBe("ROLLBACK");

    const connectedPool = new ConnectedQueueingPool([[], [], [candidateRow()], []]);
    connectedPool.transactionClient.throwOnOnboardingMutation = true;
    const connectedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(connectedPool);
    await expect(connectedStore.saveOnboardingProgressForActor(actorId, [], workspaceId, 0)).resolves.toEqual({
      status: "unavailable"
    });
    expect(connectedPool.transactionClient.releaseCount).toBe(1);
    expect(normalizedSql(connectedPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("returns exact actor-scoped per-packet review progress with revision-zero defaults", async () => {
    const pool = new QueueingPool([
      [
        joinedReviewProgressRow(1),
        absentJoinedReviewProgressRow(2),
        joinedReviewProgressRow(3, {
          progress_revision: 2,
          intake_reviewed: true,
          evidence_reviewed: true,
          missing_information_reviewed: true,
          route_posture_reviewed: true,
          human_ownership_reviewed: true
        })
      ]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true
    });

    const result = await store.listReviewProgressForActor(actorId);
    expect(result).toEqual({
      status: "ready",
      workspaceId,
      progress: [
        {
          workspaceId,
          summaryId: caseSummaryRow(1).summary_id,
          displayOrder: 1,
          completedCheckpointIds: [reviewCheckpoints[0]],
          revision: 1
        },
        {
          workspaceId,
          summaryId: caseSummaryRow(2).summary_id,
          displayOrder: 2,
          completedCheckpointIds: [],
          revision: 0
        },
        {
          workspaceId,
          summaryId: caseSummaryRow(3).summary_id,
          displayOrder: 3,
          completedCheckpointIds: reviewCheckpoints,
          revision: 2
        }
      ]
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "ready" ? result.progress : null)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(actorId);
    expect(normalizedSql(pool.queries[0].text)).toContain(
      "FROM caseproof_account_memberships membership"
    );
    expect(normalizedSql(pool.queries[0].text)).toContain(
      "LEFT JOIN caseproof_synthetic_trial_review_progress progress"
    );
    expect(pool.queries[0].values).toEqual([actorId]);
  });

  it("fails closed for malformed, partial, duplicate-membership, and disabled review progress", async () => {
    const malformedPool = new QueueingPool([
      [
        joinedReviewProgressRow(1),
        absentJoinedReviewProgressRow(2),
        joinedReviewProgressRow(3, { progress_schema_version: 2 })
      ],
      [joinedReviewProgressRow(1), absentJoinedReviewProgressRow(2)],
      [
        joinedReviewProgressRow(1, { membership_count: 2 }),
        absentJoinedReviewProgressRow(2),
        absentJoinedReviewProgressRow(3)
      ]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true
    });
    await expect(store.listReviewProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.listReviewProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(store.listReviewProgressForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(new QueueingPool()).listReviewProgressForActor(actorId)
    ).resolves.toEqual({ status: "not_found" });
  });

  it("inserts and updates bounded review checkpoints under actor and revision locks", async () => {
    const summaryId = String(caseSummaryRow(1).summary_id);
    const insertPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [absentJoinedReviewProgressRow(1)],
      [savedReviewProgressRow(1, { evidence_reviewed: true })],
      []
    ]);
    const insertStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(insertPool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true
    });
    await expect(
      insertStore.saveReviewProgressForActor(
        actorId,
        summaryId,
        [reviewCheckpoints[1], reviewCheckpoints[0]],
        workspaceId,
        0
      )
    ).resolves.toEqual({
      status: "saved",
      progress: {
        workspaceId,
        summaryId,
        displayOrder: 1,
        completedCheckpointIds: [reviewCheckpoints[0], reviewCheckpoints[1]],
        revision: 1
      }
    });
    expect(normalizedSql(insertPool.queries[1].text)).toContain("pg_advisory_xact_lock");
    expect(insertPool.queries[1].values).toEqual([[actorId, workspaceId].sort()]);
    expect(normalizedSql(insertPool.queries[4].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_review_progress"
    );
    expect(insertPool.queries[4].values).toEqual([
      workspaceId,
      actorId,
      summaryId,
      true,
      true,
      false,
      false,
      false
    ]);

    const updatePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [joinedReviewProgressRow(1)],
      [savedReviewProgressRow(1, { revision: 2, route_posture_reviewed: true })],
      []
    ]);
    const updateStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(updatePool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true
    });
    await expect(
      updateStore.saveReviewProgressForActor(
        actorId,
        summaryId,
        [reviewCheckpoints[0], reviewCheckpoints[3]],
        workspaceId,
        1
      )
    ).resolves.toMatchObject({ status: "saved", progress: { revision: 2 } });
    expect(normalizedSql(updatePool.queries[4].text)).toContain(
      "UPDATE caseproof_synthetic_trial_review_progress"
    );
    expect(updatePool.queries[4].values).toEqual([
      workspaceId,
      actorId,
      summaryId,
      1,
      true,
      false,
      false,
      true,
      false
    ]);
  });

  it("rejects invalid or stale review progress without crossing packet scope", async () => {
    const summaryId = String(caseSummaryRow(1).summary_id);
    const invalidStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(new QueueingPool(), {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true
    });
    await expect(
      invalidStore.saveReviewProgressForActor(
        actorId,
        summaryId,
        [reviewCheckpoints[0], reviewCheckpoints[0]],
        workspaceId,
        0
      )
    ).resolves.toEqual({ status: "ambiguous" });
    await expect(
      invalidStore.saveReviewProgressForActor(actorId, summaryId, ["notes"], workspaceId, 0)
    ).resolves.toEqual({ status: "ambiguous" });

    const stalePool = new QueueingPool([[], [], [candidateRow()], [joinedReviewProgressRow(1)], []]);
    const staleStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(stalePool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true
    });
    await expect(
      staleStore.saveReviewProgressForActor(actorId, summaryId, [], workspaceId, 0)
    ).resolves.toEqual({ status: "stale" });
    expect(normalizedSql(stalePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const partialSummaryPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [joinedReviewProgressRow(1, { summary_count: 2, maximum_display_order: 2 })],
      []
    ]);
    const partialSummaryStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      partialSummaryPool,
      { caseSummariesEnabled: true, reviewProgressEnabled: true }
    );
    await expect(
      partialSummaryStore.saveReviewProgressForActor(
        actorId,
        summaryId,
        [reviewCheckpoints[0]],
        workspaceId,
        1
      )
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(partialSummaryPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("reads only the accepted participant's bounded missing-information resolution", async () => {
    const pool = new ConnectedQueueingPool([
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [missingInformationResolutionRow()],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true
    });

    await expect(
      store.getMissingInformationResolutionForParticipantActor(participantActorId)
    ).resolves.toEqual({
      status: "ready",
      workspaceId,
      resolution: {
        workspaceId,
        summaryId: caseSummaryRow(1).summary_id,
        displayOrder: 1,
        resolutionState: "recorded",
        revision: 1,
        sourceReviewRevision: 3
      }
    });
    expect(normalizedSql(pool.transactionClient.queries[0].text)).toBe(
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("COMMIT");
    expect(JSON.stringify(await store.getMissingInformationResolutionForParticipantActor("bad actor id")))
      .not.toContain(participantActorId);
  });

  it("fails missing-information resolution reads closed for owners and duplicate records", async () => {
    const ownerPool = new ConnectedQueueingPool([[], [candidateRow()], []]);
    const ownerStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(ownerPool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true
    });
    await expect(
      ownerStore.getMissingInformationResolutionForParticipantActor(actorId)
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(ownerPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const duplicatePool = new ConnectedQueueingPool([
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [missingInformationResolutionRow(), missingInformationResolutionRow()],
      []
    ]);
    const duplicateStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(duplicatePool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true
    });
    await expect(
      duplicateStore.getMissingInformationResolutionForParticipantActor(participantActorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(duplicatePool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("records the fixed participant resolution once and treats an exact retry as idempotent", async () => {
    const baseScopeRows = [
      [],
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()]
    ];
    const savedPool = new QueueingPool([
      ...baseScopeRows,
      [],
      [missingInformationResolutionRow()],
      []
    ]);
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true
    };
    const savedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(savedPool, options);
    await expect(
      savedStore.saveMissingInformationResolutionForParticipantActor(
        participantActorId,
        String(caseSummaryRow(1).summary_id),
        workspaceId,
        3
      )
    ).resolves.toMatchObject({
      status: "saved",
      resolution: { workspaceId, displayOrder: 1, sourceReviewRevision: 3 }
    });
    expect(normalizedSql(savedPool.queries[1].text)).toContain("pg_advisory_xact_lock");
    expect(normalizedSql(savedPool.queries[8].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_missing_information_resolutions"
    );
    expect(savedPool.queries[8].values).toEqual([
      workspaceId,
      participantActorId,
      caseSummaryRow(1).summary_id,
      3
    ]);
    expect(normalizedSql(savedPool.queries.at(-1)?.text ?? "")).toBe("COMMIT");

    const existingPool = new QueueingPool([
      ...baseScopeRows,
      [missingInformationResolutionRow()],
      []
    ]);
    const existingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(existingPool, options);
    await expect(
      existingStore.saveMissingInformationResolutionForParticipantActor(
        participantActorId,
        String(caseSummaryRow(1).summary_id),
        workspaceId,
        3
      )
    ).resolves.toMatchObject({ status: "existing" });
    expect(
      existingPool.queries.some((query) =>
        /INSERT\s+INTO\s+caseproof_synthetic_trial_missing_information_resolutions/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(existingPool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("rejects stale or premature missing-information resolution records without writing", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true
    };
    const stalePool = new QueueingPool([
      [],
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(stalePool, options)
        .saveMissingInformationResolutionForParticipantActor(
          participantActorId,
          String(caseSummaryRow(1).summary_id),
          workspaceId,
          2
        )
    ).resolves.toEqual({ status: "stale" });
    expect(normalizedSql(stalePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const prerequisitePool = new QueueingPool([
      [],
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow({ missing_information_reviewed: false })],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(prerequisitePool, options)
        .saveMissingInformationResolutionForParticipantActor(
          participantActorId,
          String(caseSummaryRow(1).summary_id),
          workspaceId,
          3
        )
    ).resolves.toEqual({ status: "prerequisite_required" });
    expect(
      prerequisitePool.queries.some((query) =>
        /INSERT\s+INTO\s+caseproof_synthetic_trial_missing_information_resolutions/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(prerequisitePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("reads only the accepted participant's bounded production-hold choice", async () => {
    const pool = new ConnectedQueueingPool([
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [productionHoldChoiceRow()],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    });

    await expect(
      store.getProductionHoldChoiceForParticipantActor(participantActorId)
    ).resolves.toEqual({
      status: "ready",
      workspaceId,
      productionHoldChoice: {
        workspaceId,
        summaryId: caseSummaryRow(1).summary_id,
        displayOrder: 1,
        choice: "continue_human_review",
        revision: 1,
        sourceReviewRevision: 3,
        sourceResolutionRevision: 1
      }
    });
    expect(normalizedSql(pool.transactionClient.queries[0].text)).toBe(
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("COMMIT");
    expect(JSON.stringify(await store.getProductionHoldChoiceForParticipantActor("bad actor id")))
      .not.toContain(participantActorId);
  });

  it("fails production-hold reads closed for owners and duplicate records", async () => {
    const ownerPool = new ConnectedQueueingPool([[], [candidateRow()], []]);
    const ownerStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(ownerPool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    });
    await expect(
      ownerStore.getProductionHoldChoiceForParticipantActor(actorId)
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(ownerPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const duplicatePool = new ConnectedQueueingPool([
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [productionHoldChoiceRow(), productionHoldChoiceRow()],
      []
    ]);
    const duplicateStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(duplicatePool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    });
    await expect(
      duplicateStore.getProductionHoldChoiceForParticipantActor(participantActorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(duplicatePool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("records a participant continue choice once and treats an exact retry as idempotent", async () => {
    const baseScopeRows = [
      [],
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [missingInformationResolutionRow()]
    ];
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    };
    const savedPool = new QueueingPool([
      ...baseScopeRows,
      [],
      [productionHoldChoiceRow()],
      []
    ]);
    const savedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(savedPool, options);
    await expect(
      savedStore.saveProductionHoldChoiceForParticipantActor(
        participantActorId,
        String(caseSummaryRow(1).summary_id),
        "continue_human_review",
        workspaceId,
        0
      )
    ).resolves.toMatchObject({
      status: "saved",
      productionHoldChoice: {
        workspaceId,
        displayOrder: 1,
        choice: "continue_human_review",
        revision: 1,
        sourceReviewRevision: 3
      }
    });
    expect(normalizedSql(savedPool.queries[1].text)).toContain("pg_advisory_xact_lock");
    expect(normalizedSql(savedPool.queries[9].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_production_hold_choices"
    );
    expect(savedPool.queries[9].values).toEqual([
      workspaceId,
      participantActorId,
      caseSummaryRow(1).summary_id,
      "continue_human_review",
      3
    ]);
    expect(normalizedSql(savedPool.queries.at(-1)?.text ?? "")).toBe("COMMIT");

    const existingPool = new QueueingPool([
      ...baseScopeRows,
      [productionHoldChoiceRow()],
      []
    ]);
    const existingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(existingPool, options);
    await expect(
      existingStore.saveProductionHoldChoiceForParticipantActor(
        participantActorId,
        String(caseSummaryRow(1).summary_id),
        "continue_human_review",
        workspaceId,
        1
      )
    ).resolves.toMatchObject({ status: "existing" });
    expect(
      existingPool.queries.some((query) =>
        /(?:INSERT\s+INTO|UPDATE)\s+caseproof_synthetic_trial_production_hold_choices/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(existingPool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("allows hold-to-continue and rejects continue-to-hold or a missing resolution", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    };
    const baseScopeRows = [
      [],
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [missingInformationResolutionRow()]
    ];
    const continuePool = new QueueingPool([
      ...baseScopeRows,
      [productionHoldChoiceRow({ choice: "hold_for_missing_information" })],
      [productionHoldChoiceRow({ choice: "continue_human_review", revision: 2 })],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(continuePool, options)
        .saveProductionHoldChoiceForParticipantActor(
          participantActorId,
          String(caseSummaryRow(1).summary_id),
          "continue_human_review",
          workspaceId,
          1
        )
    ).resolves.toMatchObject({
      status: "saved",
      productionHoldChoice: { choice: "continue_human_review", revision: 2 }
    });
    expect(normalizedSql(continuePool.queries[9].text)).toContain(
      "UPDATE caseproof_synthetic_trial_production_hold_choices"
    );
    expect(normalizedSql(continuePool.queries.at(-1)?.text ?? "")).toBe("COMMIT");

    const reversePool = new QueueingPool([
      ...baseScopeRows,
      [productionHoldChoiceRow()],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(reversePool, options)
        .saveProductionHoldChoiceForParticipantActor(
          participantActorId,
          String(caseSummaryRow(1).summary_id),
          "hold_for_missing_information",
          workspaceId,
          1
        )
    ).resolves.toEqual({ status: "invalid_transition" });
    expect(
      reversePool.queries.some((query) =>
        /UPDATE\s+caseproof_synthetic_trial_production_hold_choices/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(reversePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const prerequisitePool = new QueueingPool([
      [],
      [],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(prerequisitePool, options)
        .saveProductionHoldChoiceForParticipantActor(
          participantActorId,
          String(caseSummaryRow(1).summary_id),
          "continue_human_review",
          workspaceId,
          0
        )
    ).resolves.toEqual({ status: "prerequisite_required" });
    expect(
      prerequisitePool.queries.some((query) =>
        /INSERT\s+INTO\s+caseproof_synthetic_trial_production_hold_choices/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(prerequisitePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("keeps participant report-back closed until the missing-information resolution exists", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true
    };
    const readPool = new QueueingPool([
      [participantCandidateRow()],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(readPool, options)
        .getReportBackForActor(participantActorId)
    ).resolves.toEqual({ status: "prerequisite_required" });

    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    } as const;
    const savePool = new QueueingPool([
      [],
      [],
      [participantCandidateRow()],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(savePool, options)
        .saveReportBackForActor(participantActorId, choices, workspaceId, 0)
    ).resolves.toEqual({ status: "prerequisite_required" });
    expect(
      savePool.queries.some((query) =>
        /(?:INSERT\s+INTO|UPDATE)\s+caseproof_synthetic_trial_report_back/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(savePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("keeps participant report-back closed until continue human review is recorded", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    };
    const readPool = new QueueingPool([
      [participantCandidateRow()],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [missingInformationResolutionRow()],
      [productionHoldChoiceRow({ choice: "hold_for_missing_information" })]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(readPool, options)
        .getReportBackForActor(participantActorId)
    ).resolves.toEqual({ status: "prerequisite_required" });

    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    } as const;
    const savePool = new QueueingPool([
      [],
      [],
      [participantCandidateRow()],
      [participantCandidateRow()],
      participantWorkspaceMembershipRows(),
      [acceptedParticipantInvitationRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [participantMissingInformationReviewRow()],
      [missingInformationResolutionRow()],
      [productionHoldChoiceRow({ choice: "hold_for_missing_information" })],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(savePool, options)
        .saveReportBackForActor(participantActorId, choices, workspaceId, 0)
    ).resolves.toEqual({ status: "prerequisite_required" });
    expect(
      savePool.queries.some((query) =>
        /(?:INSERT\s+INTO|UPDATE)\s+caseproof_synthetic_trial_report_back/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(savePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("defaults absent report-back rows only after exact onboarding and review gates, then saves by revision", async () => {
    const options = { caseSummariesEnabled: true, reviewProgressEnabled: true };
    const absentPool = new QueueingPool([[candidateRow()], [reportBackPrerequisitesRow()], []]);
    const absentStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(absentPool, options);
    await expect(absentStore.getReportBackForActor(actorId)).resolves.toEqual({
      status: "ready",
      reportBack: {
        workspaceId,
        workflowClarity: "unanswered",
        packetEvidenceClarity: "unanswered",
        missingInformationClarity: "unanswered",
        routeOwnerClarity: "unanswered",
        trialReadoutClarity: "unanswered",
        revision: 0
      }
    });

    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "needs_follow_up",
      missingInformationClarity: "clear",
      routeOwnerClarity: "unanswered",
      trialReadoutClarity: "clear"
    } as const;
    const savePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [reportBackPrerequisitesRow()],
      [reportBackRow()],
      [reportBackRow({
        revision: 2,
        workflow_clarity: choices.workflowClarity,
        packet_evidence_clarity: choices.packetEvidenceClarity,
        missing_information_clarity: choices.missingInformationClarity,
        route_owner_clarity: choices.routeOwnerClarity,
        trial_readout_clarity: choices.trialReadoutClarity
      })],
      []
    ]);
    const saveStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(savePool, options);
    await expect(saveStore.saveReportBackForActor(actorId, choices, workspaceId, 1)).resolves.toMatchObject({
      status: "saved",
      reportBack: { workspaceId, ...choices, revision: 2 }
    });
    expect(normalizedSql(savePool.queries[5].text)).toContain(
      "UPDATE caseproof_synthetic_trial_report_back"
    );
    expect(savePool.queries[5].values).toEqual([workspaceId, actorId, 1, ...Object.values(choices)]);
    expect(normalizedSql(savePool.queries[6].text)).toBe("COMMIT");
  });

  it("records one idempotent evaluation receipt only after fully answered terminal prerequisites", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true
    };
    const answeredReportBack = reportBackRow({
      revision: 2,
      workflow_clarity: "clear",
      packet_evidence_clarity: "needs_follow_up",
      missing_information_clarity: "clear",
      route_owner_clarity: "clear",
      trial_readout_clarity: "clear"
    });
    const receipt = evaluationReceiptRow({ source_report_back_revision: 2 });
    const savePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow()],
      [answeredReportBack],
      [],
      [receipt],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(savePool, options);

    await expect(
      store.saveEvaluationReceiptForActor(actorId, workspaceId, 2)
    ).resolves.toEqual({
      status: "saved",
      evaluationReceipt: {
        workspaceId,
        contractVersion: 1,
        receiptType: "synthetic_trial_evaluation",
        status: "recorded",
        evaluationVersion: 1,
        synthetic: true,
        sourceReportBackRevision: 2,
        recordedAt: now,
        approval: "not_granted",
        humanVerification: "not_proven",
        staging: "not_started",
        production: "closed",
        phi: "excluded"
      }
    });
    expect(normalizedSql(savePool.queries[2].text)).toContain(
      "JOIN caseproof_accounts account ON membership.account_id = account.id"
    );
    expect(normalizedSql(savePool.queries[2].text)).not.toContain(
      "LEFT JOIN caseproof_accounts account"
    );
    expect(normalizedSql(savePool.queries[2].text)).toContain("FOR UPDATE OF membership, account");
    expect(normalizedSql(savePool.queries[8].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_evaluation_receipts"
    );
    expect(savePool.queries[8].values).toEqual([workspaceId, actorId, 2]);

    const repeatPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow()],
      [answeredReportBack],
      [receipt],
      []
    ]);
    const repeatStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(repeatPool, options);
    await expect(
      repeatStore.saveEvaluationReceiptForActor(actorId, workspaceId, 2)
    ).resolves.toMatchObject({ status: "saved", evaluationReceipt: { sourceReportBackRevision: 2 } });
    expect(
      repeatPool.queries.some((query) => /^\s*(?:INSERT|UPDATE)\s/iu.test(query.text))
    ).toBe(false);

    const unansweredPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow()],
      [reportBackRow()],
      []
    ]);
    const unansweredStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      unansweredPool,
      options
    );
    await expect(
      unansweredStore.saveEvaluationReceiptForActor(actorId, workspaceId, 1)
    ).resolves.toEqual({ status: "prerequisite_required" });
    expect(normalizedSql(unansweredPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("records one immutable owner observation after an exact participant readout", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    };
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const participantReadout = participantReportBackProjectionRow(
      {
        user_id: participantActorId,
        revision: 2,
        workflow_clarity: "clear",
        packet_evidence_clarity: "needs_follow_up",
        missing_information_clarity: "clear",
        route_owner_clarity: "clear",
        trial_readout_clarity: "clear"
      },
      { user_id: participantActorId, source_report_back_revision: 2 }
    );
    const savedObservation = observationRow();
    const savePool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackHandoffPrerequisitesRow()],
      [participantReadout],
      [],
      [],
      [savedObservation],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(savePool, options);
    const sessionConditions = {
      participantControlledBrowser: true,
      visibleGuidanceOnly: true,
      syntheticDataOnly: true
    } as const;

    await expect(
      store.saveObservationForOwnerActor(
        actorId,
        ["readout_next_action", "trial_entry"],
        "assisted_rehearsal",
        sessionConditions,
        workspaceId,
        2
      )
    ).resolves.toEqual({
      status: "saved",
      observation: {
        workspaceId,
        contractVersion: 1,
        observationVersion: 2,
        status: "recorded",
        sourceReportBackRevision: 2,
        frictionCategories: ["trial_entry", "readout_next_action"],
        facilitatedSessionContext: "assisted_rehearsal",
        sessionConditions,
        recordedAt: now,
        observationScope: "facilitated_internal_synthetic",
        independentHumanIdentity: "not_proven",
        outsideLabValidation: "not_claimed",
        approval: "not_granted",
        production: "closed",
        phi: "excluded"
      }
    });
    expect(normalizedSql(savePool.queries[2].text)).toBe(
      "SELECT pg_advisory_xact_lock(hashtext($1::text))"
    );
    expect(savePool.queries[1].values).toEqual([workspaceId]);
    expect(savePool.queries[2].values).toEqual([actorId]);
    expect(normalizedSql(savePool.queries[10].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_observations"
    );
    expect(savePool.queries[10].values).toEqual([
      workspaceId,
      2,
      "assisted_rehearsal",
      true,
      false,
      false,
      false,
      true
    ]);

    const retryPool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackHandoffPrerequisitesRow()],
      [participantReadout],
      [savedObservation],
      []
    ]);
    const retryStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(retryPool, options);
    await expect(
      retryStore.saveObservationForOwnerActor(
        actorId,
        ["trial_entry", "readout_next_action"],
        "assisted_rehearsal",
        sessionConditions,
        workspaceId,
        2
      )
    ).resolves.toMatchObject({ status: "existing" });
    expect(
      retryPool.queries.some((query) => /INSERT\s+INTO\s+caseproof_synthetic_trial_observations/iu.test(query.text))
    ).toBe(false);

    const conflictingPool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackHandoffPrerequisitesRow()],
      [participantReadout],
      [savedObservation],
      []
    ]);
    const conflictingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      conflictingPool,
      options
    );
    await expect(
      conflictingStore.saveObservationForOwnerActor(
        actorId,
        ["workspace_setup"],
        "assisted_rehearsal",
        sessionConditions,
        workspaceId,
        2
      )
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(conflictingPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("fails observation saves closed for stale, incomplete, cross-role, or ambiguous state", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    };
    const conditions = {
      participantControlledBrowser: true,
      visibleGuidanceOnly: true,
      syntheticDataOnly: true
    } as const;
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const participantReadout = participantReportBackProjectionRow(
      {
        user_id: participantActorId,
        revision: 2,
        workflow_clarity: "clear",
        packet_evidence_clarity: "clear",
        missing_information_clarity: "clear",
        route_owner_clarity: "clear",
        trial_readout_clarity: "clear"
      },
      { user_id: participantActorId, source_report_back_revision: 2 }
    );

    const staleWorkspace = "00000000-0000-4000-8000-000000000999";
    const staleStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([[], [], [], [candidateRow()], []]),
      options
    );
    await expect(
      staleStore.saveObservationForOwnerActor(
        actorId,
        [],
        "assisted_rehearsal",
        conditions,
        staleWorkspace,
        2
      )
    ).resolves.toEqual({ status: "stale" });

    const operatorCandidate = candidateRow({}, {
      membership_id: participantMembershipId,
      membership_user_id: participantActorId,
      membership_role: "operator"
    });
    const operatorStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([[], [], [], [operatorCandidate], []]),
      options
    );
    await expect(
      operatorStore.saveObservationForOwnerActor(
        participantActorId,
        [],
        "assisted_rehearsal",
        conditions,
        workspaceId,
        2
      )
    ).resolves.toEqual({ status: "not_found" });

    const incompleteStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([
        [],
        [],
        [],
        [candidateRow()],
        [invitationRow()],
        memberships,
        []
      ]),
      options
    );
    await expect(
      incompleteStore.saveObservationForOwnerActor(
        actorId,
        [],
        "assisted_rehearsal",
        conditions,
        workspaceId,
        2
      )
    ).resolves.toEqual({ status: "prerequisite_required" });

    const duplicateObservationStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([
        [],
        [],
        [],
        [candidateRow()],
        [acceptedInvitation],
        memberships,
        [reportBackHandoffPrerequisitesRow()],
        [participantReadout],
        [observationRow(), observationRow()],
        []
      ]),
      options
    );
    await expect(
      duplicateObservationStore.saveObservationForOwnerActor(
        actorId,
        ["trial_entry"],
        "assisted_rehearsal",
        conditions,
        workspaceId,
        2
      )
    ).resolves.toEqual({ status: "ambiguous" });
  });

  it("marks the bounded retest complete atomically with the second observation", async () => {
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const participantReadout = participantReportBackProjectionRow(
      {
        user_id: participantActorId,
        revision: 2,
        workflow_clarity: "clear",
        packet_evidence_clarity: "clear",
        missing_information_clarity: "clear",
        route_owner_clarity: "clear",
        trial_readout_clarity: "clear"
      },
      { user_id: participantActorId, source_report_back_revision: 2 }
    );
    const pool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackHandoffPrerequisitesRow()],
      [participantReadout],
      [],
      [followUpRetestRow()],
      [observationRow({
        source_report_back_revision: 2,
        trial_entry_friction: false,
        workspace_setup_friction: true,
        readout_next_action_friction: true
      })],
      [{ workspace_id: workspaceId, completed_at: now }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    });

    await expect(
      store.saveObservationForOwnerActor(
        actorId,
        ["workspace_setup", "readout_next_action"],
        "assisted_rehearsal",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        workspaceId,
        2
      )
    ).resolves.toMatchObject({ status: "saved" });
    const completion = pool.queries.find((query) =>
      /UPDATE\s+caseproof_synthetic_trial_follow_up_retests/iu.test(query.text)
    );
    expect(completion?.values).toEqual([workspaceId]);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("returns one bounded follow-up retest without participant or actor identity", async () => {
    const pool = new QueueingPool([[candidateRow()], [followUpRetestRow()]]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      observationEnabled: true
    });

    const result = await store.getFollowUpRetestForActor(actorId);

    expect(result).toEqual({
      status: "ready",
      followUpRetest: {
        workspaceId,
        contractVersion: 1,
        retestVersion: 1,
        status: "prepared",
        sourceReportBackRevision: 2,
        focusCategories: ["trial_entry", "readout_next_action"],
        facilitatedSessionContext: "assisted_rehearsal",
        preparedAt: now,
        attempt: 2,
        attemptLimit: 2,
        observationScope: "facilitated_internal_synthetic",
        independentHumanIdentity: "not_proven",
        outsideLabValidation: "not_claimed",
        approval: "not_granted",
        production: "closed",
        phi: "excluded"
      }
    });
    expect(JSON.stringify(result)).not.toMatch(/actorId|participantId|claimCode/iu);

    const absentStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([[candidateRow()], []]),
      { observationEnabled: true }
    );
    await expect(absentStore.getFollowUpRetestForActor(actorId)).resolves.toEqual({
      status: "ready",
      followUpRetest: null
    });

    const malformedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([[candidateRow()], [followUpRetestRow({ trial_entry_focus: false, readout_next_action_focus: false })]]),
      { observationEnabled: true }
    );
    await expect(malformedStore.getFollowUpRetestForActor(actorId)).resolves.toEqual({
      status: "ambiguous"
    });
  });

  it("prepares exactly one participant-only follow-up retest after the initial observation", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true,
      missingInformationResolutionEnabled: true,
      productionHoldChoiceEnabled: true
    };
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const participantReadout = participantReportBackProjectionRow(
      {
        user_id: participantActorId,
        revision: 2,
        workflow_clarity: "clear",
        packet_evidence_clarity: "needs_follow_up",
        missing_information_clarity: "clear",
        route_owner_clarity: "clear",
        trial_readout_clarity: "clear"
      },
      { user_id: participantActorId, source_report_back_revision: 2 }
    );
    const participantRows = [{ user_id: participantActorId }];
    const participantReviewRows = [1, 2, 3].map((displayOrder) => ({
      user_id: participantActorId,
      summary_id: caseSummaryRow(displayOrder).summary_id
    }));
    const participantHandoffRows = [1, 2, 3].map((displayOrder) => ({
      user_id: participantActorId,
      summary_id: caseSummaryRow(displayOrder).summary_id,
      lab_directory_entry_id: syntheticLabId
    }));
    const pool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [],
      [observationRow()],
      [acceptedInvitation],
      memberships,
      [reportBackHandoffPrerequisitesRow()],
      [participantReadout],
      [followUpRetestRow()],
      [{ workspace_id: workspaceId }],
      participantRows,
      participantRows,
      participantRows,
      [{ user_id: participantActorId, summary_id: caseSummaryRow(1).summary_id }],
      [{ user_id: participantActorId, summary_id: caseSummaryRow(1).summary_id }],
      participantReviewRows,
      participantHandoffRows,
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, options);

    await expect(
      store.prepareFollowUpRetestForOwnerActor(actorId, workspaceId, 2)
    ).resolves.toMatchObject({
      status: "prepared",
      followUpRetest: {
        workspaceId,
        sourceReportBackRevision: 2,
        focusCategories: ["trial_entry", "readout_next_action"],
        attempt: 2,
        attemptLimit: 2
      }
    });
    expect(normalizedSql(pool.queries[2].text)).toContain("pg_advisory_xact_lock");
    expect(pool.queries[1].values).toEqual([workspaceId]);
    expect(pool.queries[2].values).toEqual([actorId]);
    expect(normalizedSql(pool.queries[10].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_follow_up_retests"
    );
    expect(pool.queries[10].values).toEqual([
      workspaceId,
      2,
      2,
      "assisted_rehearsal",
      true,
      false,
      false,
      false,
      true
    ]);
    for (const query of pool.queries.slice(12, 19)) {
      expect(query.values).toEqual([workspaceId, participantActorId]);
      expect(normalizedSql(query.text)).toContain("user_id = $2");
    }
    expect(normalizedSql(pool.queries[15].text)).toContain(
      "caseproof_synthetic_trial_production_hold_choices"
    );
    expect(normalizedSql(pool.queries[16].text)).toContain(
      "caseproof_synthetic_trial_missing_information_resolutions"
    );
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("fails closed before preparing a retest from a legacy observation without context", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [],
      [
        observationRow({
          observation_version: 1,
          facilitated_session_context: "not_recorded"
        })
      ],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    });

    await expect(
      store.prepareFollowUpRetestForOwnerActor(actorId, workspaceId, 2)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(
      pool.queries.some((query) =>
        /INSERT\s+INTO\s+caseproof_synthetic_trial_follow_up_retests/iu.test(query.text)
      )
    ).toBe(false);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("makes follow-up preparation idempotent for the initial revision and blocks a third cycle", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    };
    const retryPool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [followUpRetestRow()],
      []
    ]);
    const retryStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(retryPool, options);
    await expect(
      retryStore.prepareFollowUpRetestForOwnerActor(actorId, workspaceId, 2)
    ).resolves.toMatchObject({ status: "existing", followUpRetest: { attemptLimit: 2 } });
    expect(retryPool.queries.some((query) => /^\s*DELETE\s/iu.test(query.text))).toBe(false);

    const thirdCyclePool = new QueueingPool([
      [],
      [],
      [],
      [candidateRow()],
      [followUpRetestRow({ completed_at: now })],
      []
    ]);
    const thirdCycleStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      thirdCyclePool,
      options
    );
    await expect(
      thirdCycleStore.prepareFollowUpRetestForOwnerActor(actorId, workspaceId, 2)
    ).resolves.toEqual({ status: "attempt_limit_reached" });
    expect(normalizedSql(thirdCyclePool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("freezes participant report-back once an owner observation exists", async () => {
    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    } as const;
    const participantCandidate = candidateRow({}, {
      membership_id: participantMembershipId,
      membership_user_id: participantActorId,
      membership_role: "operator"
    });
    const pool = new QueueingPool([
      [],
      [],
      [],
      [participantCandidate],
      [reportBackHandoffPrerequisitesRow()],
      [observationRow()],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      observationEnabled: true
    });

    await expect(
      store.saveReportBackForActor(participantActorId, choices, workspaceId, 2)
    ).resolves.toEqual({ status: "prerequisite_required" });
    expect(normalizedSql(pool.queries[2].text)).toContain("pg_advisory_xact_lock");
    expect(pool.queries[1].values).toEqual([workspaceId]);
    expect(pool.queries[2].values).toEqual([participantActorId]);
    expect(normalizedSql(pool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
  });

  it("fails closed when report-back prerequisites are incomplete or its stored row is malformed", async () => {
    const options = { caseSummariesEnabled: true, reviewProgressEnabled: true };
    const incompletePool = new QueueingPool([
      [candidateRow()],
      [reportBackPrerequisitesRow({ onboarding_complete: false })]
    ]);
    const incompleteStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(incompletePool, options);
    await expect(incompleteStore.getReportBackForActor(actorId)).resolves.toEqual({
      status: "prerequisite_required"
    });

    const malformedPool = new QueueingPool([
      [candidateRow()],
      [reportBackPrerequisitesRow()],
      [reportBackRow({ workflow_clarity: "free text" })]
    ]);
    const malformedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool, options);
    await expect(malformedStore.getReportBackForActor(actorId)).resolves.toEqual({ status: "ambiguous" });
  });

  it("projects owner-visible participant handoff state without identity or free text", async () => {
    const options = { caseSummariesEnabled: true, reviewProgressEnabled: true };
    const ownerMembership = insertedMembershipRow(membershipId, workspaceId);

    const notInvitedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new ConnectedQueueingPool([[], [candidateRow()], [], [ownerMembership], []]),
      options
    );
    await expect(notInvitedStore.getParticipantReportBackForOwnerActor(actorId)).resolves.toEqual({
      status: "ready",
      participantReportBack: {
        workspaceId,
        participantStatus: "not_invited",
        stage: "not_prepared",
        reportBack: null,
        evaluationReceipt: null,
        observation: null
      }
    });

    const pendingStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new ConnectedQueueingPool([[], [candidateRow()], [invitationRow()], [ownerMembership], []]),
      options
    );
    await expect(pendingStore.getParticipantReportBackForOwnerActor(actorId)).resolves.toEqual({
      status: "ready",
      participantReportBack: {
        workspaceId,
        participantStatus: "claim_pending",
        stage: "ready_for_tester",
        reportBack: null,
        evaluationReceipt: null,
        observation: null
      }
    });

    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      ownerMembership,
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const joinedPool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackPrerequisitesRow({ onboarding_count: 0, onboarding_complete: false, review_count: 0, review_summary_count: 0, review_complete: false })],
      [],
      []
    ]);
    const joinedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(joinedPool, options);
    const joined = await joinedStore.getParticipantReportBackForOwnerActor(actorId);
    expect(joined).toEqual({
      status: "ready",
      participantReportBack: {
        workspaceId,
        participantStatus: "joined",
        stage: "joined",
        reportBack: null,
        evaluationReceipt: null,
        observation: null
      }
    });
    expect(JSON.stringify(joined)).not.toContain(participantActorId);
    expect(joinedPool.transactionClient.queries[4].values).toEqual([workspaceId, participantActorId]);
  });

  it("returns only the accepted participant's bounded report-back to the workspace owner", async () => {
    const options = { caseSummariesEnabled: true, reviewProgressEnabled: true };
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const pool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackPrerequisitesRow()],
      [reportBackRow({ user_id: participantActorId })],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, options);

    const result = await store.getParticipantReportBackForOwnerActor(actorId);
    expect(result).toEqual({
      status: "ready",
      participantReportBack: {
        workspaceId,
        participantStatus: "joined",
        stage: "report_back",
        reportBack: {
          workspaceId,
          workflowClarity: "clear",
          packetEvidenceClarity: "unanswered",
          missingInformationClarity: "needs_follow_up",
          routeOwnerClarity: "clear",
          trialReadoutClarity: "unanswered",
          revision: 1
        },
        evaluationReceipt: null,
        observation: null
      }
    });
    expect(JSON.stringify(result)).not.toContain(participantActorId);
    expect(normalizedSql(pool.transactionClient.queries[5].text)).toContain(
      "FROM caseproof_synthetic_trial_report_back"
    );
    expect(pool.transactionClient.queries[5].values).toEqual([workspaceId, participantActorId]);
  });

  it("derives setup and review stages and rejects out-of-order participant progress", async () => {
    const options = { caseSummariesEnabled: true, reviewProgressEnabled: true };
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const stageStore = (prerequisites: Record<string, unknown>) =>
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        new ConnectedQueueingPool([
          [],
          [candidateRow()],
          [acceptedInvitation],
          memberships,
          [prerequisites],
          [],
          []
        ]),
        options
      );

    await expect(
      stageStore(
        reportBackPrerequisitesRow({
          onboarding_complete: false,
          review_count: 0,
          review_summary_count: 0,
          review_complete: false
        })
      ).getParticipantReportBackForOwnerActor(actorId)
    ).resolves.toMatchObject({
      status: "ready",
      participantReportBack: { stage: "setup", reportBack: null, evaluationReceipt: null }
    });

    await expect(
      stageStore(
        reportBackPrerequisitesRow({
          review_count: 2,
          review_summary_count: 2,
          review_complete: false
        })
      ).getParticipantReportBackForOwnerActor(actorId)
    ).resolves.toMatchObject({
      status: "ready",
      participantReportBack: { stage: "review", reportBack: null, evaluationReceipt: null }
    });

    const contradictoryStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new ConnectedQueueingPool([
        [],
        [candidateRow()],
        [acceptedInvitation],
        memberships,
        [
          reportBackPrerequisitesRow({
            onboarding_count: 0,
            onboarding_complete: false,
            review_count: 1,
            review_summary_count: 1,
            review_complete: false
          })
        ],
        []
      ]),
      options
    );
    await expect(
      contradictoryStore.getParticipantReportBackForOwnerActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });
  });

  it("returns only the accepted participant's current identity-free evaluation receipt", async () => {
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const memberships = [
      insertedMembershipRow(membershipId, workspaceId),
      insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
    ];
    const participantProjection = participantReportBackProjectionRow({
      user_id: participantActorId,
      revision: 2,
      workflow_clarity: "clear",
      packet_evidence_clarity: "needs_follow_up",
      missing_information_clarity: "clear",
      route_owner_clarity: "clear",
      trial_readout_clarity: "clear"
    }, {
      user_id: participantActorId,
      source_report_back_revision: 2
    }, {});
    const pool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [acceptedInvitation],
      memberships,
      [reportBackPrerequisitesRow()],
      [participantProjection],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      evaluationReceiptEnabled: true,
      observationEnabled: true
    });

    const result = await store.getParticipantReportBackForOwnerActor(actorId);
    expect(result).toMatchObject({
      status: "ready",
      participantReportBack: {
        workspaceId,
        participantStatus: "joined",
        stage: "readout",
        evaluationReceipt: {
          status: "recorded",
          sourceReportBackRevision: 2,
          approval: "not_granted",
          humanVerification: "not_proven"
        },
        observation: {
          status: "recorded",
          sourceReportBackRevision: 2,
          frictionCategories: ["trial_entry", "readout_next_action"],
          observationScope: "facilitated_internal_synthetic",
          independentHumanIdentity: "not_proven",
          outsideLabValidation: "not_claimed"
        }
      }
    });
    expect(JSON.stringify(result)).not.toContain(participantActorId);
    expect(normalizedSql(pool.transactionClient.queries[5].text)).toContain(
      "LEFT JOIN caseproof_synthetic_trial_evaluation_receipts evaluation_receipt"
    );
    expect(normalizedSql(pool.transactionClient.queries[5].text)).toContain(
      "LEFT JOIN caseproof_synthetic_trial_observations observation"
    );
  });

  it("fails participant report-back closed for non-owners and contradictory active state", async () => {
    const options = { caseSummariesEnabled: true, reviewProgressEnabled: true };
    const operatorStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new ConnectedQueueingPool([
        [],
        [
          candidateRow({}, {
            membership_id: participantMembershipId,
            membership_user_id: participantActorId,
            membership_role: "operator"
          })
        ],
        []
      ]),
      options
    );
    await expect(
      operatorStore.getParticipantReportBackForOwnerActor(participantActorId)
    ).resolves.toEqual({ status: "not_found" });

    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const duplicateMembershipStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new ConnectedQueueingPool([
        [],
        [candidateRow()],
        [acceptedInvitation],
        [
          insertedMembershipRow(membershipId, workspaceId),
          insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator"),
          insertedMembershipRow(
            "00000000-0000-0000-0000-000000000906",
            workspaceId,
            "synthetic_actor_03",
            "operator"
          )
        ],
        []
      ]),
      options
    );
    await expect(
      duplicateMembershipStore.getParticipantReportBackForOwnerActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });

    const malformedReportStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new ConnectedQueueingPool([
        [],
        [candidateRow()],
        [acceptedInvitation],
        [
          insertedMembershipRow(membershipId, workspaceId),
          insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
        ],
        [reportBackPrerequisitesRow()],
        [reportBackRow({ user_id: actorId })],
        []
      ]),
      options
    );
    await expect(
      malformedReportStore.getParticipantReportBackForOwnerActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });
  });

  it("projects exactly three actor-scoped handoff rehearsals with revision-zero defaults", async () => {
    const pool = new QueueingPool([
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [
        handoffRehearsalRow(1),
        handoffRehearsalRow(3, {
          revision: 2,
          state: "rehearsal_recorded",
          follow_up_required: false
        })
      ]
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    });

    await expect(store.listHandoffRehearsalsForActor(actorId)).resolves.toEqual({
      status: "ready",
      workspaceId,
      rehearsals: [
        {
          workspaceId,
          summaryId: caseSummaryRow(1).summary_id,
          displayOrder: 1,
          labDirectoryEntryId: syntheticLabId,
          state: "rehearsal_prepared",
          followUpRequired: true,
          revision: 1
        },
        {
          workspaceId,
          summaryId: caseSummaryRow(2).summary_id,
          displayOrder: 2,
          labDirectoryEntryId: syntheticLabId,
          state: "not_started",
          followUpRequired: false,
          revision: 0
        },
        {
          workspaceId,
          summaryId: caseSummaryRow(3).summary_id,
          displayOrder: 3,
          labDirectoryEntryId: syntheticLabId,
          state: "rehearsal_recorded",
          followUpRequired: false,
          revision: 2
        }
      ]
    });
    expect(normalizedSql(pool.queries[3].text)).toContain(
      "FROM caseproof_synthetic_trial_handoff_rehearsals"
    );
    expect(pool.queries[3].values).toEqual([workspaceId, actorId]);
  });

  it("persists each handoff transition and its fixed metadata event in one transaction", async () => {
    const summaryId = String(caseSummaryRow(1).summary_id);
    const completedReview = joinedReviewProgressRow(1, {
      intake_reviewed: true,
      evidence_reviewed: true,
      missing_information_reviewed: true,
      route_posture_reviewed: true,
      human_ownership_reviewed: true
    });
    const preparePool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [completedReview],
      [],
      [handoffRehearsalRow(1)],
      [handoffRehearsalEventRow(1)],
      []
    ]);
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    };
    const prepareStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(preparePool, options);
    await expect(
      prepareStore.saveHandoffRehearsalForActor(
        actorId,
        summaryId,
        "rehearsal_prepared",
        true,
        workspaceId,
        0
      )
    ).resolves.toMatchObject({
      status: "saved",
      rehearsal: { summaryId, state: "rehearsal_prepared", revision: 1 }
    });
    expect(normalizedSql(preparePool.queries[7].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_handoff_rehearsals"
    );
    expect(normalizedSql(preparePool.queries[8].text)).toContain(
      "INSERT INTO caseproof_synthetic_trial_handoff_rehearsal_events"
    );
    expect(preparePool.queries[8].values).toEqual([
      workspaceId,
      actorId,
      summaryId,
      syntheticLabId,
      "not_started",
      "rehearsal_prepared",
      true,
      1
    ]);
    expect(normalizedSql(preparePool.queries[9].text)).toBe("COMMIT");

    const recordPool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [completedReview],
      [handoffRehearsalRow(1)],
      [handoffRehearsalRow(1, { revision: 2, state: "rehearsal_recorded" })],
      [
        handoffRehearsalEventRow(1, {
          from_state: "rehearsal_prepared",
          to_state: "rehearsal_recorded",
          revision: 2
        })
      ],
      []
    ]);
    const recordStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(recordPool, options);
    await expect(
      recordStore.saveHandoffRehearsalForActor(
        actorId,
        summaryId,
        "rehearsal_recorded",
        true,
        workspaceId,
        1
      )
    ).resolves.toMatchObject({
      status: "saved",
      rehearsal: { summaryId, state: "rehearsal_recorded", revision: 2 }
    });
    expect(normalizedSql(recordPool.queries[7].text)).toContain(
      "UPDATE caseproof_synthetic_trial_handoff_rehearsals"
    );
    expect(recordPool.queries[8].values).toEqual([
      workspaceId,
      actorId,
      summaryId,
      syntheticLabId,
      "rehearsal_prepared",
      "rehearsal_recorded",
      true,
      2
    ]);
  });

  it("rejects handoff skips, incomplete review, stale revisions, and malformed packet bindings", async () => {
    const summaryId = String(caseSummaryRow(1).summary_id);
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    };
    const base = [
      [],
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()]
    ];
    const incompleteStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([...base, [joinedReviewProgressRow(1)], []]),
      options
    );
    await expect(
      incompleteStore.saveHandoffRehearsalForActor(
        actorId,
        summaryId,
        "rehearsal_prepared",
        false,
        workspaceId,
        0
      )
    ).resolves.toEqual({ status: "prerequisite_required" });

    const completedReview = joinedReviewProgressRow(1, {
      intake_reviewed: true,
      evidence_reviewed: true,
      missing_information_reviewed: true,
      route_posture_reviewed: true,
      human_ownership_reviewed: true
    });
    const skipStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([...base, [completedReview], [], []]),
      options
    );
    await expect(
      skipStore.saveHandoffRehearsalForActor(
        actorId,
        summaryId,
        "rehearsal_recorded",
        false,
        workspaceId,
        0
      )
    ).resolves.toEqual({ status: "invalid_transition" });

    const secondSummaryId = String(caseSummaryRow(2).summary_id);
    const secondCompletedReview = joinedReviewProgressRow(2, {
      intake_reviewed: true,
      evidence_reviewed: true,
      missing_information_reviewed: true,
      route_posture_reviewed: true,
      human_ownership_reviewed: true
    });
    const outOfOrderPool = new QueueingPool([
      ...base,
      [secondCompletedReview],
      [],
      []
    ]);
    const outOfOrderStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      outOfOrderPool,
      options
    );
    await expect(
      outOfOrderStore.saveHandoffRehearsalForActor(
        actorId,
        secondSummaryId,
        "rehearsal_prepared",
        false,
        workspaceId,
        0
      )
    ).resolves.toEqual({ status: "invalid_transition" });
    expect(normalizedSql(outOfOrderPool.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const staleStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([...base, [completedReview], [handoffRehearsalRow(1)], []]),
      options
    );
    await expect(
      staleStore.saveHandoffRehearsalForActor(
        actorId,
        summaryId,
        "rehearsal_recorded",
        false,
        workspaceId,
        0
      )
    ).resolves.toEqual({ status: "stale" });

    const malformedStore = new PostgresCaseProofSyntheticTrialWorkspaceStore(
      new QueueingPool([
        [candidateRow()],
        [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
        [syntheticLabRow()],
        [handoffRehearsalRow(1, { lab_directory_entry_id: invitationId })]
      ]),
      options
    );
    await expect(malformedStore.listHandoffRehearsalsForActor(actorId)).resolves.toEqual({
      status: "ambiguous"
    });
  });

  it("deletes current handoff state before retiring packets and lab while retaining events", async () => {
    const pool = new QueueingPool([
      [],
      [],
      [candidateRow()],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ table_exists: true }],
      [
        {
          user_id: actorId,
          summary_id: caseSummaryRow(1).summary_id,
          lab_directory_entry_id: syntheticLabId
        }
      ],
      [syntheticLabRow()],
      [{ id: syntheticLabId, connection_status: "inactive", deleted_at: now }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [{ table_exists: false }],
      [
        { summary_id: caseSummaryRow(1).summary_id },
        { summary_id: caseSummaryRow(2).summary_id },
        { summary_id: caseSummaryRow(3).summary_id }
      ],
      [{ id: membershipId, user_id: actorId, role: "owner" }],
      [{ id: workspaceId }],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    });

    await expect(store.resetForActor(actorId, workspaceId)).resolves.toEqual({ status: "reset" });
    const statements = pool.queries.map((query) => normalizedSql(query.text));
    const handoffDeleteIndex = statements.findIndex((sql) =>
      sql.startsWith("DELETE FROM caseproof_synthetic_trial_handoff_rehearsals")
    );
    const labRetireIndex = statements.findIndex((sql) =>
      sql.startsWith("UPDATE caseproof_lab_directory_entries")
    );
    const summaryRetireIndex = statements.findIndex((sql) =>
      sql.startsWith("UPDATE caseproof_synthetic_trial_case_summaries")
    );
    expect(handoffDeleteIndex).toBeGreaterThan(-1);
    expect(handoffDeleteIndex).toBeLessThan(labRetireIndex);
    expect(handoffDeleteIndex).toBeLessThan(summaryRetireIndex);
    expect(statements.some((sql) => /handoff_rehearsal_events/iu.test(sql))).toBe(false);
  });

  it("conditionally requires three current recorded handoff rehearsals before Report-Back", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    };
    const completePool = new QueueingPool([
      [candidateRow()],
      [reportBackHandoffPrerequisitesRow()],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        completePool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toMatchObject({ status: "ready", reportBack: { revision: 0 } });
    const prerequisiteSql = normalizedSql(completePool.queries[1].text);
    expect(prerequisiteSql).toContain(
      "FROM caseproof_synthetic_trial_handoff_rehearsals"
    );
    expect(prerequisiteSql).toContain("state = 'rehearsal_recorded' AND revision = 2");
    expect(prerequisiteSql).toContain("display_name = 'Synthetic Review Lab'");
    expect(prerequisiteSql).toContain("WHERE workspace_id = $1 AND user_id = $2");

    const contradictoryRevisionZeroPool = new QueueingPool([
      [candidateRow()],
      [reportBackHandoffPrerequisitesRow()],
      [reportBackRow({ revision: 0 })]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        contradictoryRevisionZeroPool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(prerequisiteSql).toContain("lab.id = rehearsal.lab_directory_entry_id");
    expect(prerequisiteSql).toContain("lab.exact_manual_route = TRUE");
    expect(prerequisiteSql).toContain(
      "COUNT(DISTINCT display_order)::integer FROM active_summaries"
    );

    const incompletePool = new QueueingPool([
      [candidateRow()],
      [
        reportBackHandoffPrerequisitesRow({
          actor_handoff_count: 2,
          actor_handoff_summary_count: 2,
          handoff_count: 2,
          handoff_summary_count: 2,
          handoff_recorded: false
        })
      ]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        incompletePool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "prerequisite_required" });

    const incompletePacketPool = new QueueingPool([
      [candidateRow()],
      [
        reportBackHandoffPrerequisitesRow({
          summary_count: 2,
          summary_order_count: 2,
          maximum_display_order: 2
        })
      ]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        incompletePacketPool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "prerequisite_required" });

    const duplicateOrderPool = new QueueingPool([
      [candidateRow()],
      [reportBackHandoffPrerequisitesRow({ summary_count: 2, summary_order_count: 1 })]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        duplicateOrderPool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });

    const duplicateActorBindingPool = new QueueingPool([
      [candidateRow()],
      [reportBackHandoffPrerequisitesRow({ actor_handoff_summary_count: 2 })]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        duplicateActorBindingPool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });

    const malformedLabPool = new QueueingPool([
      [candidateRow()],
      [reportBackHandoffPrerequisitesRow({ handoff_lab_exact: false })]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        malformedLabPool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });

    const historicalLabPool = new QueueingPool([
      [candidateRow()],
      [
        reportBackHandoffPrerequisitesRow({
          actor_handoff_count: 3,
          actor_handoff_summary_count: 3,
          handoff_count: 2,
          handoff_summary_count: 2
        })
      ]
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        historicalLabPool,
        options
      ).getReportBackForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });

    const historicalBehaviorPool = new QueueingPool([
      [candidateRow()],
      [reportBackPrerequisitesRow()],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(historicalBehaviorPool, {
        caseSummariesEnabled: true,
        reviewProgressEnabled: true
      }).getReportBackForActor(actorId)
    ).resolves.toMatchObject({ status: "ready" });
    expect(normalizedSql(historicalBehaviorPool.queries[1].text)).not.toContain(
      "caseproof_synthetic_trial_handoff_rehearsals"
    );
  });

  it("reads the owner snapshot from one leased repeatable-read read-only transaction", async () => {
    const pendingInvitation = invitationRow();
    const summaries = [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)];
    const reviewRows = [1, 2, 3].map((displayOrder) =>
      joinedReviewProgressRow(displayOrder, {
        evidence_reviewed: true,
        missing_information_reviewed: true,
        route_posture_reviewed: true,
        human_ownership_reviewed: true
      })
    );
    const rehearsalRows = [1, 2, 3].map((displayOrder) =>
      handoffRehearsalRow(displayOrder, {
        state: "rehearsal_recorded",
        revision: 2,
        follow_up_required: false
      })
    );
    const pool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      summaries,
      [syntheticLabRow()],
      [onboardingProgressRow({
        inspect_packet_readiness: true,
        identify_next_safe_action: true
      })],
      reviewRows,
      rehearsalRows,
      [pendingInvitation],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow()],
      [],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    });

    const result = await store.getSnapshotForActor(actorId);

    expect(result).toMatchObject({
      status: "ready",
      snapshot: {
        workspace: { workspaceId, membershipRole: "owner" },
        participantStatus: "claim_pending",
        onboardingProgress: { workspaceId, revision: 1 },
        reportBackState: "ready",
        reportBack: {
          workspaceId,
          workflowClarity: "unanswered",
          packetEvidenceClarity: "unanswered",
          missingInformationClarity: "unanswered",
          routeOwnerClarity: "unanswered",
          trialReadoutClarity: "unanswered",
          revision: 0
        }
      }
    });
    expect(result.status === "ready" ? result.snapshot.caseSummaries : []).toHaveLength(3);
    expect(result.status === "ready" ? result.snapshot.reviewProgress : []).toHaveLength(3);
    expect(result.status === "ready" ? result.snapshot.handoffRehearsals : []).toHaveLength(3);
    expect(pool.connectCount).toBe(1);
    expect(pool.queries).toEqual([]);
    expect(normalizedSql(pool.transactionClient.queries[0].text)).toBe(
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
    );
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("COMMIT");
    expect(pool.transactionClient.releaseCount).toBe(1);
  });

  it("returns a matching evaluation receipt in the atomic actor snapshot", async () => {
    const answeredReportBack = reportBackRow({
      revision: 2,
      workflow_clarity: "clear",
      packet_evidence_clarity: "needs_follow_up",
      missing_information_clarity: "clear",
      route_owner_clarity: "clear",
      trial_readout_clarity: "clear"
    });
    const pool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [
        onboardingProgressRow({
          inspect_packet_readiness: true,
          identify_next_safe_action: true
        })
      ],
      [1, 2, 3].map((displayOrder) =>
        joinedReviewProgressRow(displayOrder, {
          evidence_reviewed: true,
          missing_information_reviewed: true,
          route_posture_reviewed: true,
          human_ownership_reviewed: true
        })
      ),
      [1, 2, 3].map((displayOrder) =>
        handoffRehearsalRow(displayOrder, {
          state: "rehearsal_recorded",
          revision: 2,
          follow_up_required: false
        })
      ),
      [invitationRow()],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow()],
      [answeredReportBack],
      [evaluationReceiptRow({ source_report_back_revision: 2 })],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true,
      evaluationReceiptEnabled: true
    });

    await expect(store.getSnapshotForActor(actorId)).resolves.toMatchObject({
      status: "ready",
      snapshot: {
        reportBack: { revision: 2, trialReadoutClarity: "clear" },
        evaluationReceipt: {
          workspaceId,
          status: "recorded",
          sourceReportBackRevision: 2,
          approval: "not_granted",
          production: "closed",
          phi: "excluded"
        }
      }
    });
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("returns a joined participant snapshot only for the matching accepted invitation", async () => {
    const participantCandidate = candidateRow({}, {
      membership_id: participantMembershipId,
      membership_user_id: participantActorId,
      membership_role: "operator"
    });
    const acceptedInvitation = invitationRow({
      invitation_status: "accepted",
      accepted_by_user_id: participantActorId,
      accepted_at: now
    });
    const pool = new ConnectedQueueingPool([
      [],
      [participantCandidate],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [onboardingProgressRow({ user_id: participantActorId })],
      [1, 2, 3].map((displayOrder) =>
        joinedReviewProgressRow(displayOrder, { progress_user_id: participantActorId })
      ),
      [],
      [acceptedInvitation],
      [
        insertedMembershipRow(membershipId, workspaceId),
        insertedMembershipRow(participantMembershipId, workspaceId, participantActorId, "operator")
      ],
      [reportBackHandoffPrerequisitesRow({
        onboarding_complete: false,
        actor_handoff_count: 0,
        actor_handoff_summary_count: 0,
        handoff_count: 0,
        handoff_summary_count: 0,
        handoff_bound_lab_count: 0,
        handoff_recorded: false
      })],
      []
    ]);
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    });

    await expect(store.getSnapshotForActor(participantActorId)).resolves.toMatchObject({
      status: "ready",
      snapshot: {
        workspace: { workspaceId, membershipRole: "operator" },
        participantStatus: "joined",
        reportBackState: "locked",
        reportBack: null
      }
    });
    expect(JSON.stringify(await Promise.resolve(pool.transactionClient.queries))).not.toContain(
      "participantActorId"
    );
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("COMMIT");
  });

  it("rolls back, releases, and returns unavailable when the snapshot commit fails", async () => {
    const pool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [onboardingProgressRow()],
      [joinedReviewProgressRow(1), joinedReviewProgressRow(2), joinedReviewProgressRow(3)],
      [],
      [invitationRow()],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow({
        onboarding_complete: false,
        actor_handoff_count: 0,
        actor_handoff_summary_count: 0,
        handoff_count: 0,
        handoff_summary_count: 0,
        handoff_bound_lab_count: 0,
        handoff_recorded: false
      })],
      [],
      []
    ]);
    pool.transactionClient.throwOnCommit = true;
    const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    });

    await expect(store.getSnapshotForActor(actorId)).resolves.toEqual({ status: "unavailable" });
    expect(normalizedSql(pool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");
    expect(pool.transactionClient.releaseCount).toBe(1);
  });

  it("fails snapshot reads closed for missing, contradictory, malformed, or unleased state", async () => {
    const options = {
      caseSummariesEnabled: true,
      reviewProgressEnabled: true,
      syntheticLabRouteEnabled: true,
      handoffRehearsalEnabled: true
    };
    const missingPool = new ConnectedQueueingPool([[], [], []]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(missingPool, options).getSnapshotForActor(actorId)
    ).resolves.toEqual({ status: "not_found" });
    expect(normalizedSql(missingPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const malformedPool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2)],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(malformedPool, options).getSnapshotForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(malformedPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const contradictoryPool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [onboardingProgressRow()],
      [joinedReviewProgressRow(1), joinedReviewProgressRow(2), joinedReviewProgressRow(3)],
      [],
      [invitationRow({
        invitation_status: "accepted",
        accepted_by_user_id: participantActorId,
        accepted_at: now
      })],
      [insertedMembershipRow(membershipId, workspaceId)],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(contradictoryPool, options).getSnapshotForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(normalizedSql(contradictoryPool.transactionClient.queries.at(-1)?.text ?? "")).toBe("ROLLBACK");

    const lockedWithReportBackPool = new ConnectedQueueingPool([
      [],
      [candidateRow()],
      [caseSummaryRow(1), caseSummaryRow(2), caseSummaryRow(3)],
      [syntheticLabRow()],
      [onboardingProgressRow()],
      [joinedReviewProgressRow(1), joinedReviewProgressRow(2), joinedReviewProgressRow(3)],
      [],
      [invitationRow()],
      [insertedMembershipRow(membershipId, workspaceId)],
      [reportBackHandoffPrerequisitesRow({
        onboarding_complete: false,
        actor_handoff_count: 0,
        actor_handoff_summary_count: 0,
        handoff_count: 0,
        handoff_summary_count: 0,
        handoff_bound_lab_count: 0,
        handoff_recorded: false
      })],
      [reportBackRow()],
      []
    ]);
    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(
        lockedWithReportBackPool,
        options
      ).getSnapshotForActor(actorId)
    ).resolves.toEqual({ status: "ambiguous" });
    expect(
      normalizedSql(lockedWithReportBackPool.transactionClient.queries.at(-1)?.text ?? "")
    ).toBe("ROLLBACK");

    await expect(
      new PostgresCaseProofSyntheticTrialWorkspaceStore(new QueueingPool(), options).getSnapshotForActor(actorId)
    ).resolves.toEqual({ status: "unavailable" });
  });
});
