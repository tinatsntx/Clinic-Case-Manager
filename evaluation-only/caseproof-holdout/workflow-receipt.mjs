import { lstat, unlink } from "node:fs/promises";
import { isAbsolute, parse, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { installTinaAcceptanceReceiptBytes } from "./intake-receipt.mjs";
import { validateCaseProofHoldoutWorkflowContext } from "./workflow-gate.mjs";

const RECEIPT_FILE_NAME = "caseproof-holdout-tina-acceptance.v1.json";
const MAX_BASE64_CHARACTERS = 43_692;
const CANONICAL_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;

export function caseProofHoldoutWorkflowReceiptPath(environment = process.env) {
  validateCaseProofHoldoutWorkflowContext(environment);
  const runnerTemp = environment.RUNNER_TEMP;
  if (typeof runnerTemp !== "string" || !runnerTemp.trim() || !isAbsolute(runnerTemp)) {
    throw new Error("The protected runner temporary directory is unavailable.");
  }
  const resolvedRunnerTemp = resolve(runnerTemp);
  if (resolvedRunnerTemp === parse(resolvedRunnerTemp).root) {
    throw new Error("The protected runner temporary directory is unsafe.");
  }
  return resolve(resolvedRunnerTemp, RECEIPT_FILE_NAME);
}

function decodeProtectedReceipt(value) {
  if (typeof value !== "string" || value.length === 0 ||
      value.length > MAX_BASE64_CHARACTERS || !CANONICAL_BASE64.test(value)) {
    throw new Error("The protected Tina acceptance receipt is unavailable.");
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.length === 0 || bytes.toString("base64") !== value) {
    throw new Error("The protected Tina acceptance receipt is invalid.");
  }
  return bytes;
}

export async function materializeCaseProofHoldoutWorkflowReceipt({
  environment = process.env,
  now = new Date()
} = {}) {
  const targetPath = caseProofHoldoutWorkflowReceiptPath(environment);
  const result = await installTinaAcceptanceReceiptBytes({
    receiptBytes: decodeProtectedReceipt(
      environment.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_BASE64
    ),
    expectedReceiptSha256: environment.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256,
    targetPath,
    now
  });
  if (result.status !== "installed") {
    throw new Error("The protected Tina acceptance receipt was already materialized.");
  }
  return Object.freeze({ status: "materialized", syntheticOnly: true });
}

export async function cleanupCaseProofHoldoutWorkflowReceipt(environment = process.env) {
  const targetPath = caseProofHoldoutWorkflowReceiptPath(environment);
  let stat;
  try {
    stat = await lstat(targetPath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return Object.freeze({ status: "absent", syntheticOnly: true });
    }
    throw error;
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error("The protected Tina acceptance receipt cleanup target is unsafe.");
  }
  await unlink(targetPath);
  return Object.freeze({ status: "removed", syntheticOnly: true });
}

async function run(argv) {
  if (argv.length === 0) return materializeCaseProofHoldoutWorkflowReceipt();
  if (argv.length === 1 && argv[0] === "--cleanup") {
    return cleanupCaseProofHoldoutWorkflowReceipt();
  }
  throw new Error("The protected receipt workflow command is invalid.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await run(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.stdout.write('{"status":"rejected","syntheticOnly":true}\n');
    process.exitCode = 1;
  }
}
