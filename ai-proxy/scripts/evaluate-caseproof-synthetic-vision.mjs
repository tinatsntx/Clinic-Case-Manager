import {
  runCaseProofProviderEvaluation,
  runCaseProofProviderEvaluationViaProxy,
  validateProviderEvaluationEnvironment
} from "../src/caseproof-synthetic-vision-provider-evaluation.js";

const preflight = validateProviderEvaluationEnvironment();
if (!preflight.ok) {
  process.stdout.write(`${JSON.stringify({
    reportVersion: "caseproof.syntheticDentalEvidenceProviderEvaluation.v1",
    passed: false,
    syntheticOnly: true,
    outcomeCode: preflight.outcomeCode
  })}\n`);
  process.exitCode = 1;
} else {
  const report = preflight.outcomeCode === "ready_proxy"
    ? await runCaseProofProviderEvaluationViaProxy()
    : await runCaseProofProviderEvaluation();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.passed) process.exitCode = 1;
}
