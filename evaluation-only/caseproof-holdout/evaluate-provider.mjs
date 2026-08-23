import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { getConfig } from "../../ai-proxy/src/config.js";
import { runCaseProofHoldoutProviderEvaluation } from "./evaluator.mjs";
import { inspectTinaAcceptanceReceipt } from "./intake-receipt.mjs";

const baseDirectory = dirname(fileURLToPath(import.meta.url));
const receiptPath = resolve(baseDirectory, "receipts", "tina-acceptance.v1.json");

try {
  const inspected = await inspectTinaAcceptanceReceipt({
    sourcePath: receiptPath,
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
