import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { getConfig } from "../../ai-proxy/src/config.js";
import { inspectTinaAcceptanceReceipt } from "./intake-receipt.mjs";
import { validateCaseProofHoldoutWorkflowContext } from "./workflow-gate.mjs";

const baseDirectory = dirname(fileURLToPath(import.meta.url));

try {
  validateCaseProofHoldoutWorkflowContext();
  await inspectTinaAcceptanceReceipt({
    sourcePath: resolve(baseDirectory, "receipts", "tina-acceptance.v1.json"),
    expectedReceiptSha256: process.env.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256
  });
  const config = getConfig();
  if (!config.openAIApiKey || config.openAIBaseUrl !== "https://api.openai.com/v1" ||
      typeof config.openAIModel !== "string" || !config.openAIModel.trim() ||
      !Number.isFinite(config.caseProofSyntheticVisionRequestDeadlineMs) ||
      config.caseProofSyntheticVisionRequestDeadlineMs <= 0 ||
      config.caseProofSyntheticVisionRequestDeadlineMs > 90_000) {
    throw new Error("CaseProof holdout provider configuration is unavailable.");
  }
  process.stdout.write('{"ready":true,"syntheticOnly":true}\n');
} catch {
  process.stdout.write('{"ready":false,"syntheticOnly":true}\n');
  process.exitCode = 1;
}
