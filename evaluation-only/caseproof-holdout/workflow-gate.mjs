const EXPECTED_REPOSITORY = "tinatsntx/Clinic-Case-Manager";
const EXPECTED_ACTOR = "tinatsntx";
const SHA = /^[0-9a-f]{40}$/u;
const RUN_ID = /^[1-9][0-9]*$/u;

export function validateCaseProofHoldoutWorkflowContext(env = process.env) {
  if (env.GITHUB_ACTIONS !== "true" ||
      env.GITHUB_EVENT_NAME !== "workflow_dispatch" ||
      env.GITHUB_REPOSITORY !== EXPECTED_REPOSITORY ||
      env.GITHUB_ACTOR !== EXPECTED_ACTOR ||
      env.GITHUB_REF !== "refs/heads/main" ||
      !SHA.test(String(env.GITHUB_SHA ?? "")) ||
      !RUN_ID.test(String(env.GITHUB_RUN_ID ?? "")) ||
      env.GITHUB_RUN_ATTEMPT !== "1" ||
      env.CASEPROOF_HOLDOUT_EVALUATION_ACK !== "synthetic_holdout_only") {
    throw new Error("CaseProof holdout workflow context is not authorized.");
  }
  return Object.freeze({
    repository: EXPECTED_REPOSITORY,
    actor: EXPECTED_ACTOR,
    ref: "refs/heads/main",
    sha: env.GITHUB_SHA,
    runId: env.GITHUB_RUN_ID
  });
}
