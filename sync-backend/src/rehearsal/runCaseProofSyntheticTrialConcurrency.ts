import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { createPostgresPool } from "../db/pool";
import { PostgresCaseProofSyntheticVisionObservationStore } from "../platform/caseProofPostgresSyntheticVisionObservationStore";
import { PostgresCaseProofSyntheticTrialWorkspaceStore } from "../platform/caseProofPostgresSyntheticTrialWorkspaceStore";

const EXPECTED_DATABASE_URL =
  "postgresql://caseproof_synthetic_staging@caseproof-synthetic-staging-postgres:5432/caseproof_synthetic_staging";

function requireSyntheticStagingEnvironment(): string {
  if (
    process.env.NODE_ENV !== "staging" ||
    process.env.CASEPROOF_SYNTHETIC_STAGING_ENABLED !== "true" ||
    process.env.CASEPROOF_SYNTHETIC_STAGING_PROFILE !== "exact_local" ||
    process.env.DATABASE_URL !== EXPECTED_DATABASE_URL
  ) {
    throw new Error("synthetic_staging_environment_required");
  }
  return EXPECTED_DATABASE_URL;
}

function requireStatus(actual: string, expected: readonly string[], check: string): void {
  if (!expected.includes(actual)) {
    throw new Error(`${check}_${actual.replaceAll("-", "_")}_failed`);
  }
}

async function readWorkspaceInvariants(pool: Pool, workspaceId: string) {
  const result = await pool.query(
    `SELECT
       (SELECT COUNT(*)::integer
          FROM caseproof_accounts
         WHERE id = $1 AND kind = 'demo' AND environment = 'demo' AND synthetic = TRUE
           AND status = 'active' AND deleted_at IS NULL) AS active_account_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_account_memberships
         WHERE account_id = $1 AND account_kind = 'demo' AND synthetic = TRUE
           AND status = 'active' AND deleted_at IS NULL) AS active_membership_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_account_memberships
         WHERE account_id = $1 AND account_kind = 'demo' AND synthetic = TRUE
           AND role = 'operator' AND status = 'active' AND deleted_at IS NULL) AS active_operator_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_invitations
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE
           AND invitation_status = 'pending') AS pending_invitation_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_invitations
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE
           AND invitation_status = 'accepted') AS accepted_invitation_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_onboarding_progress
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS onboarding_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_review_progress
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS review_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_report_back
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS report_back_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_evaluation_receipts
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS evaluation_receipt_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_observations
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS observation_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_observations
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE
           AND NOT (
             (observation_version = 1 AND facilitated_session_context = 'not_recorded')
             OR (observation_version = 2 AND facilitated_session_context IN (
               'unfamiliar_dental_tester_observed', 'assisted_rehearsal'
             ))
           )) AS invalid_observation_context_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_follow_up_retests
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS follow_up_retest_count,
       (SELECT COUNT(*)::integer
          FROM caseproof_synthetic_trial_follow_up_retests
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE
           AND NOT (
             (source_observation_version = 1 AND facilitated_session_context = 'not_recorded')
             OR (source_observation_version = 2 AND facilitated_session_context IN (
               'unfamiliar_dental_tester_observed', 'assisted_rehearsal'
             ))
           )) AS invalid_follow_up_context_count`,
    [workspaceId]
  );
  if (result.rows.length !== 1) {
    throw new Error("workspace_invariant_cardinality_failed");
  }
  return Object.fromEntries(
    Object.entries(result.rows[0]).map(([key, value]) => [key, Number(value)])
  ) as Record<string, number>;
}

async function requireJoinedTerminal(pool: Pool, workspaceId: string): Promise<void> {
  const state = await readWorkspaceInvariants(pool, workspaceId);
  if (
    state.active_account_count !== 1 ||
    state.active_membership_count !== 2 ||
    state.active_operator_count !== 1 ||
    state.pending_invitation_count !== 0 ||
    state.accepted_invitation_count !== 1
  ) {
    throw new Error("joined_terminal_invariant_failed");
  }
}

async function requireResetTerminal(pool: Pool, workspaceId: string): Promise<void> {
  const state = await readWorkspaceInvariants(pool, workspaceId);
  if (
    state.active_account_count !== 0 ||
    state.active_membership_count !== 0 ||
    state.active_operator_count !== 0 ||
    state.pending_invitation_count !== 0 ||
    state.accepted_invitation_count !== 0 ||
    state.onboarding_count !== 0 ||
    state.review_count !== 0 ||
    state.report_back_count !== 0 ||
    state.evaluation_receipt_count !== 0 ||
    state.observation_count !== 0 ||
    state.invalid_observation_context_count !== 0 ||
    state.follow_up_retest_count !== 0 ||
    state.invalid_follow_up_context_count !== 0
  ) {
    throw new Error("reset_terminal_invariant_failed");
  }
}

export async function runCaseProofSyntheticTrialConcurrency(): Promise<readonly string[]> {
  const pool = createPostgresPool({ connectionString: requireSyntheticStagingEnvironment(), max: 12 });
  const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
    caseSummariesEnabled: true,
    reviewProgressEnabled: true,
    syntheticLabRouteEnabled: true,
    handoffRehearsalEnabled: true,
    evaluationReceiptEnabled: true,
    observationEnabled: true
  });
  const visionObservationStore = new PostgresCaseProofSyntheticVisionObservationStore(pool);
  const runId = randomUUID().replaceAll("-", "").slice(0, 12);
  const actor = (scenario: string, role: string) => `concurrency:${runId}:${scenario}:${role}`;
  const cleanup: Array<{ owner: string; workspaceId: string }> = [];

  const createWorkspaceAndInvitation = async (scenario: string) => {
    const owner = actor(scenario, "owner");
    const created = await store.createForActor(owner);
    requireStatus(created.status, ["created"], `${scenario}_workspace_create`);
    if (created.status !== "created") throw new Error(`${scenario}_workspace_missing`);
    cleanup.push({ owner, workspaceId: created.workspace.workspaceId });
    const invitation = await store.createInvitationForOwnerActor(
      owner,
      created.workspace.workspaceId
    );
    requireStatus(invitation.status, ["created"], `${scenario}_invitation_create`);
    if (invitation.status !== "created") throw new Error(`${scenario}_invitation_missing`);
    return { owner, workspaceId: created.workspace.workspaceId, invitation };
  };

  const prepareCompletedTrial = async (scenario: string) => {
    const prepared = await createWorkspaceAndInvitation(scenario);
    const participant = actor(scenario, "participant");
    requireStatus(
      (await store.acceptInvitationForActor(participant, prepared.invitation.claimCode)).status,
      ["accepted"],
      `${scenario}_claim`
    );
    requireStatus(
      (
        await store.saveOnboardingProgressForActor(
          participant,
          [
            "review-demo-workflow",
            "inspect-packet-readiness",
            "review-closed-actions",
            "identify-next-safe-action"
          ],
          prepared.workspaceId,
          0
        )
      ).status,
      ["saved"],
      `${scenario}_onboarding`
    );
    const summaries = await store.listCaseSummariesForActor(participant);
    requireStatus(summaries.status, ["ready"], `${scenario}_summaries`);
    if (summaries.status !== "ready") throw new Error(`${scenario}_summaries_missing`);
    for (const summary of summaries.summaries) {
      requireStatus(
        (
          await store.saveReviewProgressForActor(
            participant,
            summary.summaryId,
            ["intake", "evidence", "missing", "route", "review"],
            prepared.workspaceId,
            0
          )
        ).status,
        ["saved"],
        `${scenario}_review`
      );
      requireStatus(
        (
          await store.saveHandoffRehearsalForActor(
            participant,
            summary.summaryId,
            "rehearsal_prepared",
            false,
            prepared.workspaceId,
            0
          )
        ).status,
        ["saved"],
        `${scenario}_handoff_prepare`
      );
      requireStatus(
        (
          await store.saveHandoffRehearsalForActor(
            participant,
            summary.summaryId,
            "rehearsal_recorded",
            false,
            prepared.workspaceId,
            1
          )
        ).status,
        ["saved"],
        `${scenario}_handoff_record`
      );
    }
    const choices = {
      workflowClarity: "clear",
      packetEvidenceClarity: "clear",
      missingInformationClarity: "clear",
      routeOwnerClarity: "clear",
      trialReadoutClarity: "clear"
    } as const;
    requireStatus(
      (
        await store.saveReportBackForActor(
          participant,
          choices,
          prepared.workspaceId,
          0
        )
      ).status,
      ["saved"],
      `${scenario}_report_back`
    );
    requireStatus(
      (
        await store.saveEvaluationReceiptForActor(
          participant,
          prepared.workspaceId,
          1
        )
      ).status,
      ["saved"],
      `${scenario}_evaluation_receipt`
    );
    return { ...prepared, participant, choices };
  };

  try {
    const sharedScopeOwner = actor("shared-scope", "owner");
    const [trialPreparation, visionPreparation] = await Promise.all([
      store.createForActor(sharedScopeOwner),
      visionObservationStore.prepareForActor(sharedScopeOwner)
    ]);
    requireStatus(trialPreparation.status, ["created", "existing"], "shared_scope_trial_prepare");
    requireStatus(visionPreparation.kind, ["created", "ready"], "shared_scope_vision_prepare");
    if (trialPreparation.status !== "created" && trialPreparation.status !== "existing") {
      throw new Error("shared_scope_workspace_missing_failed");
    }
    cleanup.push({ owner: sharedScopeOwner, workspaceId: trialPreparation.workspace.workspaceId });
    const sharedScopeRows = await pool.query(
      `SELECT COUNT(DISTINCT membership.account_id)::integer AS account_count,
              COUNT(*)::integer AS membership_count
         FROM caseproof_account_memberships membership
         INNER JOIN caseproof_accounts account ON account.id = membership.account_id
        WHERE membership.user_id = $1
          AND membership.status = 'active'
          AND membership.deleted_at IS NULL
          AND account.kind = 'demo'
          AND account.synthetic = TRUE
          AND account.environment IN ('demo', 'test')
          AND account.status = 'active'
          AND account.deleted_at IS NULL`,
      [sharedScopeOwner]
    );
    if (
      sharedScopeRows.rows.length !== 1 ||
      Number(sharedScopeRows.rows[0]?.account_count) !== 1 ||
      Number(sharedScopeRows.rows[0]?.membership_count) !== 1
    ) {
      throw new Error("shared_scope_cardinality_failed");
    }
    requireStatus(
      (await store.resetForActor(sharedScopeOwner, trialPreparation.workspace.workspaceId)).status,
      ["reset"],
      "shared_scope_cleanup"
    );
    await requireResetTerminal(pool, trialPreparation.workspace.workspaceId);

    const concurrent = await createWorkspaceAndInvitation("claims");
    const claimResults = await Promise.all([
      store.acceptInvitationForActor(actor("claims", "participant-a"), concurrent.invitation.claimCode),
      store.acceptInvitationForActor(actor("claims", "participant-b"), concurrent.invitation.claimCode)
    ]);
    const claimStatuses = claimResults.map((result) => result.status);
    if (
      claimStatuses.filter((status) => status === "accepted").length !== 1 ||
      claimStatuses.some((status) => !["accepted", "not_found", "already_accepted"].includes(status))
    ) {
      throw new Error("concurrent_claim_terminal_failed");
    }
    await requireJoinedTerminal(pool, concurrent.workspaceId);
    requireStatus(
      (await store.resetForActor(concurrent.owner, concurrent.workspaceId)).status,
      ["reset"],
      "concurrent_claim_cleanup"
    );
    await requireResetTerminal(pool, concurrent.workspaceId);

    const resetRace = await createWorkspaceAndInvitation("claim-reset");
    const [resetRaceClaim, resetRaceReset] = await Promise.all([
      store.acceptInvitationForActor(
        actor("claim-reset", "participant"),
        resetRace.invitation.claimCode
      ),
      store.resetForActor(resetRace.owner, resetRace.workspaceId)
    ]);
    requireStatus(resetRaceClaim.status, ["accepted", "not_found"], "claim_reset_claim");
    requireStatus(resetRaceReset.status, ["reset"], "claim_reset_owner_reset");
    await requireResetTerminal(pool, resetRace.workspaceId);
    requireStatus(
      (
        await store.acceptInvitationForActor(
          actor("claim-reset", "reuse-probe"),
          resetRace.invitation.claimCode
        )
      ).status,
      ["not_found"],
      "claim_reset_code_reuse"
    );

    const replaceRace = await createWorkspaceAndInvitation("replace-claim");
    const [replaceResult, replaceClaim] = await Promise.all([
      store.replacePendingInvitationForOwnerActor(
        replaceRace.owner,
        replaceRace.invitation.invitation.invitationId
      ),
      store.acceptInvitationForActor(
        actor("replace-claim", "participant"),
        replaceRace.invitation.claimCode
      )
    ]);
    const claimWon = replaceClaim.status === "accepted" && replaceResult.status === "stale";
    const replaceWon = replaceResult.status === "replaced" && replaceClaim.status === "not_found";
    if (!claimWon && !replaceWon) {
      throw new Error("replacement_claim_terminal_failed");
    }
    if (replaceResult.status === "replaced") {
      requireStatus(
        (
          await store.acceptInvitationForActor(
            actor("replace-claim", "replacement-participant"),
            replaceResult.claimCode
          )
        ).status,
        ["accepted"],
        "replacement_code_claim"
      );
    }
    await requireJoinedTerminal(pool, replaceRace.workspaceId);
    requireStatus(
      (await store.resetForActor(replaceRace.owner, replaceRace.workspaceId)).status,
      ["reset"],
      "replacement_claim_cleanup"
    );
    await requireResetTerminal(pool, replaceRace.workspaceId);

    const identicalObservation = await prepareCompletedTrial("observation-identical");
    const identicalResults = await Promise.all([
      store.saveObservationForOwnerActor(
        identicalObservation.owner,
        ["trial_entry", "readout_next_action"],
        "assisted_rehearsal",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        identicalObservation.workspaceId,
        1
      ),
      store.saveObservationForOwnerActor(
        identicalObservation.owner,
        ["readout_next_action", "trial_entry"],
        "assisted_rehearsal",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        identicalObservation.workspaceId,
        1
      )
    ]);
    const identicalStatuses = identicalResults.map((result) => result.status).sort();
    if (
      identicalStatuses.length !== 2 ||
      identicalStatuses.some((status) => !["existing", "saved"].includes(status)) ||
      identicalStatuses.filter((status) => status === "saved").length !== 1
    ) {
      throw new Error("concurrent_identical_observation_terminal_failed");
    }
    const identicalCount = await readWorkspaceInvariants(pool, identicalObservation.workspaceId);
    if (
      identicalCount.observation_count !== 1 ||
      identicalCount.invalid_observation_context_count !== 0
    ) {
      throw new Error("concurrent_identical_observation_cardinality_failed");
    }
    requireStatus(
      (await store.resetForActor(identicalObservation.owner, identicalObservation.workspaceId)).status,
      ["reset"],
      "concurrent_identical_observation_cleanup"
    );
    await requireResetTerminal(pool, identicalObservation.workspaceId);

    const conflictingObservation = await prepareCompletedTrial("observation-conflict");
    const conflictingResults = await Promise.all([
      store.saveObservationForOwnerActor(
        conflictingObservation.owner,
        ["trial_entry"],
        "assisted_rehearsal",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        conflictingObservation.workspaceId,
        1
      ),
      store.saveObservationForOwnerActor(
        conflictingObservation.owner,
        ["packet_review"],
        "unfamiliar_dental_tester_observed",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        conflictingObservation.workspaceId,
        1
      )
    ]);
    const conflictingStatuses = conflictingResults.map((result) => result.status);
    if (
      conflictingStatuses.filter((status) => status === "saved").length !== 1 ||
      conflictingStatuses.filter((status) => status === "ambiguous").length !== 1
    ) {
      throw new Error("concurrent_conflicting_observation_terminal_failed");
    }
    const conflictingCount = await readWorkspaceInvariants(pool, conflictingObservation.workspaceId);
    if (
      conflictingCount.observation_count !== 1 ||
      conflictingCount.invalid_observation_context_count !== 0
    ) {
      throw new Error("concurrent_conflicting_observation_cardinality_failed");
    }
    requireStatus(
      (await store.resetForActor(conflictingObservation.owner, conflictingObservation.workspaceId)).status,
      ["reset"],
      "concurrent_conflicting_observation_cleanup"
    );
    await requireResetTerminal(pool, conflictingObservation.workspaceId);

    const reportBackObservationRace = await prepareCompletedTrial("observation-report-back");
    const [observationRaceResult, reportBackRaceResult] = await Promise.all([
      store.saveObservationForOwnerActor(
        reportBackObservationRace.owner,
        ["report_back"],
        "assisted_rehearsal",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        reportBackObservationRace.workspaceId,
        1
      ),
      store.saveReportBackForActor(
        reportBackObservationRace.participant,
        reportBackObservationRace.choices,
        reportBackObservationRace.workspaceId,
        1
      )
    ]);
    const observationWon =
      observationRaceResult.status === "saved" &&
      reportBackRaceResult.status === "prerequisite_required";
    const reportBackWon =
      observationRaceResult.status === "stale" && reportBackRaceResult.status === "saved";
    if (!observationWon && !reportBackWon) {
      throw new Error("observation_report_back_terminal_failed");
    }
    requireStatus(
      (await store.resetForActor(reportBackObservationRace.owner, reportBackObservationRace.workspaceId)).status,
      ["reset"],
      "observation_report_back_cleanup"
    );
    await requireResetTerminal(pool, reportBackObservationRace.workspaceId);

    const observationResetRace = await prepareCompletedTrial("observation-reset");
    const [observationResetObservation, observationReset] = await Promise.all([
      store.saveObservationForOwnerActor(
        observationResetRace.owner,
        [],
        "assisted_rehearsal",
        {
          participantControlledBrowser: true,
          visibleGuidanceOnly: true,
          syntheticDataOnly: true
        },
        observationResetRace.workspaceId,
        1
      ),
      store.resetForActor(observationResetRace.owner, observationResetRace.workspaceId)
    ]);
    requireStatus(
      observationResetObservation.status,
      ["saved", "not_found", "stale"],
      "observation_reset_observation"
    );
    requireStatus(observationReset.status, ["reset"], "observation_reset");
    await requireResetTerminal(pool, observationResetRace.workspaceId);

    const concurrentRetest = await prepareCompletedTrial("retest-identical");
    requireStatus(
      (
        await store.saveObservationForOwnerActor(
          concurrentRetest.owner,
          ["trial_entry"],
          "assisted_rehearsal",
          {
            participantControlledBrowser: true,
            visibleGuidanceOnly: true,
            syntheticDataOnly: true
          },
          concurrentRetest.workspaceId,
          1
        )
      ).status,
      ["saved"],
      "retest_identical_observation"
    );
    const concurrentRetestResults = await Promise.all([
      store.prepareFollowUpRetestForOwnerActor(
        concurrentRetest.owner,
        concurrentRetest.workspaceId,
        1
      ),
      store.prepareFollowUpRetestForOwnerActor(
        concurrentRetest.owner,
        concurrentRetest.workspaceId,
        1
      )
    ]);
    const concurrentRetestStatuses = concurrentRetestResults.map((result) => result.status);
    if (
      concurrentRetestStatuses.filter((status) => status === "prepared").length !== 1 ||
      concurrentRetestStatuses.filter((status) => status === "existing").length !== 1
    ) {
      throw new Error("concurrent_retest_prepare_terminal_failed");
    }
    const concurrentRetestState = await readWorkspaceInvariants(
      pool,
      concurrentRetest.workspaceId
    );
    if (
      concurrentRetestState.follow_up_retest_count !== 1 ||
      concurrentRetestState.onboarding_count !== 0 ||
      concurrentRetestState.review_count !== 0 ||
      concurrentRetestState.report_back_count !== 0 ||
      concurrentRetestState.evaluation_receipt_count !== 0 ||
      concurrentRetestState.observation_count !== 0 ||
      concurrentRetestState.invalid_observation_context_count !== 0 ||
      concurrentRetestState.invalid_follow_up_context_count !== 0
    ) {
      throw new Error("concurrent_retest_prepare_cardinality_failed");
    }
    requireStatus(
      (await store.resetForActor(concurrentRetest.owner, concurrentRetest.workspaceId)).status,
      ["reset"],
      "concurrent_retest_cleanup"
    );
    await requireResetTerminal(pool, concurrentRetest.workspaceId);

    const retestResetRace = await prepareCompletedTrial("retest-reset");
    requireStatus(
      (
        await store.saveObservationForOwnerActor(
          retestResetRace.owner,
          ["packet_review"],
          "assisted_rehearsal",
          {
            participantControlledBrowser: true,
            visibleGuidanceOnly: true,
            syntheticDataOnly: true
          },
          retestResetRace.workspaceId,
          1
        )
      ).status,
      ["saved"],
      "retest_reset_observation"
    );
    const [retestPrepareRaceResult, retestResetResult] = await Promise.all([
      store.prepareFollowUpRetestForOwnerActor(
        retestResetRace.owner,
        retestResetRace.workspaceId,
        1
      ),
      store.resetForActor(retestResetRace.owner, retestResetRace.workspaceId)
    ]);
    requireStatus(
      retestPrepareRaceResult.status,
      ["prepared", "not_found", "stale"],
      "retest_reset_prepare"
    );
    requireStatus(retestResetResult.status, ["reset"], "retest_reset");
    await requireResetTerminal(pool, retestResetRace.workspaceId);

    return Object.freeze([
      "trial and vision preparation serialize to one shared synthetic account",
      "concurrent claims serialize to one participant",
      "claim versus reset ends reset with no reusable code",
      "replacement versus claim ends in one valid joined state",
      "identical observation saves serialize to one immutable record",
      "conflicting observation saves fail closed with one record",
      "observation versus report-back update preserves one valid revision state",
      "observation versus reset ends reset without residue",
      "concurrent follow-up prepares create exactly one bounded retest",
      "follow-up prepare versus reset ends reset without participant or retest residue",
      "all rehearsal workspaces reset without active membership or progress residue"
    ]);
  } finally {
    for (const item of cleanup.reverse()) {
      const lookup = await store.getForActor(item.owner).catch(() => ({ status: "unavailable" as const }));
      if (lookup.status === "ready") {
        await store.resetForActor(item.owner, item.workspaceId).catch(() => undefined);
      }
    }
    await pool.end();
  }
}

if (require.main === module) {
  runCaseProofSyntheticTrialConcurrency()
    .then((checks) => {
      process.stdout.write(`${JSON.stringify({ ok: true, checks })}\n`);
    })
    .catch((error: unknown) => {
      const failure =
        error instanceof Error && /^[a-z0-9_]+_failed$/u.test(error.message)
          ? error.message
          : "unclassified_failure";
      process.stderr.write(
        `CaseProof synthetic trial concurrency rehearsal failed closed: ${failure}.\n`
      );
      process.exitCode = 1;
    });
}
