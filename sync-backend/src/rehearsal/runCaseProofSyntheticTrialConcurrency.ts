import { randomUUID } from "node:crypto";
import { Pool } from "pg";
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
         WHERE workspace_id = $1 AND account_kind = 'demo' AND synthetic = TRUE) AS report_back_count`,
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
    state.report_back_count !== 0
  ) {
    throw new Error("reset_terminal_invariant_failed");
  }
}

export async function runCaseProofSyntheticTrialConcurrency(): Promise<readonly string[]> {
  const pool = new Pool({ connectionString: requireSyntheticStagingEnvironment(), max: 12 });
  const store = new PostgresCaseProofSyntheticTrialWorkspaceStore(pool, {
    caseSummariesEnabled: true,
    reviewProgressEnabled: true,
    syntheticLabRouteEnabled: true,
    handoffRehearsalEnabled: true,
    evaluationReceiptEnabled: true
  });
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

  try {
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

    return Object.freeze([
      "concurrent claims serialize to one participant",
      "claim versus reset ends reset with no reusable code",
      "replacement versus claim ends in one valid joined state",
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
