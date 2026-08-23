import { getConfig } from "../../ai-proxy/src/config.js";
import { runCaseProofHoldoutProviderEvaluation } from "./evaluator.mjs";
import { inspectTinaAcceptanceReceipt } from "./intake-receipt.mjs";
import { validateCaseProofHoldoutWorkflowContext } from "./workflow-gate.mjs";
import { caseProofHoldoutWorkflowReceiptPath } from "./workflow-receipt.mjs";

try {
  validateCaseProofHoldoutWorkflowContext();
  const inspected = await inspectTinaAcceptanceReceipt({
    sourcePath: caseProofHoldoutWorkflowReceiptPath(),
    expectedReceiptSha256: process.env.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256
  });
  const report = await runCaseProofHoldoutProviderEvaluation({
    receipt: inspected.receipt,
    expectedReceiptSha256: process.env.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256,
    acknowledgement: process.env.CASEPROOF_HOLDOUT_EVALUATION_ACK,
    config: getConfig()
  });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.passed) process.exitCode = 1;
} catch (error) {
  process.stdout.write(`${JSON.stringify({
    reportVersion: "caseproof.syntheticDentalEvidenceHoldoutEvaluation.v1",
    passed: false,
    syntheticOnly: true,
    outcomeCode: "holdout_evaluation_preflight_failed"
  })}\n`);
  process.exitCode = 1;
}
