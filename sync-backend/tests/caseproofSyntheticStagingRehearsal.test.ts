import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runCaseProofSyntheticStagingRehearsal } from "../src/rehearsal/caseProofSyntheticStagingRehearsal";

const rehearsalEnv = {
  NODE_ENV: "test",
  ALLOW_CASEPROOF_SYNTHETIC_STAGING_REHEARSAL: "true",
  CASEPROOF_REHEARSAL_ENVIRONMENT_LABEL: "synthetic-staging",
  CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false"
};

function assertDeepFrozen(value: unknown): void {
  if (!value || typeof value !== "object") return;
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value)) assertDeepFrozen(child);
}

describe("CaseProof synthetic staging rehearsal", () => {
  it("requires the explicit local rehearsal allowance and rejects production", async () => {
    await expect(runCaseProofSyntheticStagingRehearsal({ NODE_ENV: "test" })).rejects.toThrow(
      "explicit_rehearsal_allowance_required"
    );
    await expect(
      runCaseProofSyntheticStagingRehearsal({
        ...rehearsalEnv,
        NODE_ENV: "production"
      })
    ).rejects.toThrow("production_environment_rejected");
  });

  it("rejects blank and unsafe rehearsal environment labels", async () => {
    await expect(
      runCaseProofSyntheticStagingRehearsal({ ...rehearsalEnv, CASEPROOF_REHEARSAL_ENVIRONMENT_LABEL: "" })
    ).rejects.toThrow("safe_rehearsal_environment_label_required");
    await expect(
      runCaseProofSyntheticStagingRehearsal({ ...rehearsalEnv, CASEPROOF_REHEARSAL_ENVIRONMENT_LABEL: "prod-staging" })
    ).rejects.toThrow("safe_rehearsal_environment_label_required");
  });

  it("runs the full isolated in-memory rehearsal and returns only frozen minimized evidence", async () => {
    const evidence = await runCaseProofSyntheticStagingRehearsal(rehearsalEnv);

    expect(Object.keys(evidence)).toEqual([
      "status",
      "mode",
      "evidenceScope",
      "environmentLabel",
      "counts",
      "checkpoints",
      "roleMfaPosture",
      "backupRestoreStatus",
      "monitoringPosture",
      "supportRole",
      "rollbackPosture",
      "killCriteria"
    ]);
    expect(Object.keys(evidence.counts)).toEqual([
      "seededCases",
      "createdWorkspaces",
      "onboardingStepsCompleted",
      "clonedCasesCreated",
      "metadataOnlyAuditEvents",
      "syntheticCaseSummariesRead",
      "syntheticLabRoutesRead",
      "packetReviewRecordsRead",
      "packetReviewCheckpointsCompleted",
      "handoffRehearsalRecordsRead",
      "handoffRehearsalTransitionsPersisted",
      "handoffRehearsalAuditEventsRetained",
      "trialReportBackFixedChoicesPersisted"
    ]);
    expect(Object.keys(evidence.checkpoints)).toEqual([
      "health",
      "syntheticSeedCases",
      "viewerWorkspaceCreateDenied",
      "multiActorWorkspaceIsolation",
      "actorScopedOnboarding",
      "actorScopedCaseSummaries",
      "actorScopedLabRoute",
      "labRouteWriteMethodsBlocked",
      "invitePreviewClosed",
      "inviteWriteMethodsBlocked",
      "persistedPacketReview",
      "stalePacketReviewWriteRejected",
      "viewerPacketReviewWriteDenied",
      "actorScopedPacketReview",
      "handoffRehearsalPrerequisiteFailure",
      "invalidHandoffRehearsalTransitionRejected",
      "persistedHandoffRehearsal",
      "staleHandoffRehearsalWriteRejected",
      "viewerHandoffRehearsalWriteDenied",
      "actorScopedHandoffRehearsal",
      "reportBackBlockedUntilHandoffRecorded",
      "handoffRehearsalResetCleanup",
      "handoffRehearsalAuditRetention",
      "trialReportBackPrerequisiteFailure",
      "exactTrialCompletion",
      "defaultTrialReportBack",
      "operatorTrialReportBackPersisted",
      "staleTrialReportBackWriteRejected",
      "viewerTrialReportBackReadPersisted",
      "viewerTrialReportBackWriteDenied",
      "actorScopedTrialReportBack",
      "syntheticCaseMetadataAudit",
      "actorScopedReset",
      "labRouteResetCleanup",
      "trialReportBackResetCleanup"
    ]);
    expect(Object.keys(evidence.roleMfaPosture)).toEqual(["roleEnforcement", "mfa"]);
    expect(evidence).toMatchObject({
      status: "passed",
      mode: "in_memory_synthetic_staging_rehearsal",
      evidenceScope: "local_in_memory_only_not_hosted_staging_readiness",
      environmentLabel: "synthetic-staging",
      counts: {
        seededCases: 3,
        createdWorkspaces: 2,
        onboardingStepsCompleted: 4,
        clonedCasesCreated: 1,
        metadataOnlyAuditEvents: 1,
        syntheticCaseSummariesRead: 6,
        syntheticLabRoutesRead: 3,
        packetReviewRecordsRead: 6,
        packetReviewCheckpointsCompleted: 15,
        handoffRehearsalRecordsRead: 6,
        handoffRehearsalTransitionsPersisted: 6,
        handoffRehearsalAuditEventsRetained: 6,
        trialReportBackFixedChoicesPersisted: 5
      },
      roleMfaPosture: {
        roleEnforcement: "dev_header_role_denial_passed",
        mfa: "required_not_exercised_for_future_oidc_staging"
      },
      backupRestoreStatus: "delegated_to_separate_drill",
      monitoringPosture: "local_health_and_fail_closed_checkpoint_evidence_only",
      supportRole: "generic_support_placeholder_not_hosted_on_call",
      rollbackPosture: "close_app_and_discard_in_memory_state"
    });
    expect(Object.values(evidence.checkpoints)).toEqual(Array(35).fill("passed"));
    expect(evidence.killCriteria).toEqual([
      "unsafe_rehearsal_environment",
      "health_check_failure",
      "unexpected_http_response",
      "non_synthetic_seed_data",
      "actor_scope_isolation_failure",
      "lab_route_scope_isolation_failure",
      "lab_route_write_method_exposed",
      "lab_route_reset_cleanup_failure",
      "closed_invite_action_exposed",
      "stale_review_write_accepted",
      "viewer_review_write_allowed",
      "review_scope_isolation_failure",
      "review_reset_cleanup_failure",
      "handoff_rehearsal_prerequisite_bypassed",
      "invalid_handoff_rehearsal_transition_accepted",
      "stale_handoff_rehearsal_write_accepted",
      "viewer_handoff_rehearsal_write_allowed",
      "handoff_rehearsal_scope_isolation_failure",
      "handoff_rehearsal_reset_cleanup_failure",
      "handoff_rehearsal_audit_retention_failure",
      "report_back_prerequisite_bypassed",
      "inexact_trial_completion_accepted",
      "non_fixed_report_back_choice_accepted",
      "report_back_default_mismatch",
      "report_back_persistence_failure",
      "stale_report_back_write_accepted",
      "viewer_report_back_write_allowed",
      "report_back_scope_isolation_failure",
      "report_back_reset_cleanup_failure",
      "audit_value_exposure",
      "backup_restore_mismatch",
      "support_ownership_unavailable"
    ]);
    assertDeepFrozen(evidence);

    const serialized = JSON.stringify(evidence);
    for (const denied of [
      "SYNTHETIC, S0000",
      "SYNTHETIC, S0303",
      "patientIdentifier",
      "workspaceId",
      "actorId",
      "00000000-0000-4000-8000-0000000000a1",
      "caseproof-rehearsal-operator-a",
      "http://",
      "https://"
    ]) {
      expect(serialized).not.toContain(denied);
    }
    expect(serialized).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu);
  });

  it("prints JSON and exits successfully only when the explicit rehearsal environment is present", () => {
    const script = resolve(process.cwd(), "src/rehearsal/runCaseProofSyntheticStagingRehearsal.ts");
    const result = spawnSync(process.execPath, ["--import", "tsx", script], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, ...rehearsalEnv }
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: "passed",
      mode: "in_memory_synthetic_staging_rehearsal",
      evidenceScope: "local_in_memory_only_not_hosted_staging_readiness",
      environmentLabel: "synthetic-staging"
    });

    const rejected = spawnSync(process.execPath, ["--import", "tsx", script], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        CASEPROOF_REHEARSAL_ENVIRONMENT_LABEL: "synthetic-staging",
        ALLOW_CASEPROOF_SYNTHETIC_STAGING_REHEARSAL: "false",
        CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false"
      }
    });
    expect(rejected.status).toBe(1);
    expect(rejected.stdout).toBe("");
    expect(rejected.stderr).toContain("explicit_rehearsal_allowance_required");
  }, 60_000);
});
