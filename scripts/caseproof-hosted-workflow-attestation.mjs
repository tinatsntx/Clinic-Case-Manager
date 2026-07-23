import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { verifyCaseProofHostedWorkflowAttestation } from "./caseproof-hosted-admission-receipt.mjs";

export async function main(
  argv = process.argv.slice(2),
  inputEnv = process.env,
  options = {},
  write = (value) => process.stdout.write(value)
) {
  if (argv.length || inputEnv.CASEPROOF_HOSTED_WORKFLOW_PREATTESTED) {
    write("CASEPROOF_HOSTED_WORKFLOW_ATTESTATION\nDECISION=BLOCKED\n");
    return 2;
  }
  const result = await verifyCaseProofHostedWorkflowAttestation(inputEnv, options);
  write(
    `CASEPROOF_HOSTED_WORKFLOW_ATTESTATION\nDECISION=${result.ok ? "PASS" : "BLOCKED"}\n`
  );
  return result.ok ? 0 : 2;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stderr.write(
        "CASEPROOF_HOSTED_WORKFLOW_ATTESTATION\nDECISION=BLOCKED\n"
      );
      process.exitCode = 2;
    }
  );
}
