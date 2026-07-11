import { runCaseProofSyntheticStagingRehearsal } from "./caseProofSyntheticStagingRehearsal";

async function main(): Promise<void> {
  const evidence = await runCaseProofSyntheticStagingRehearsal(process.env);
  process.stdout.write(`${JSON.stringify(evidence)}\n`);
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "CaseProof synthetic staging rehearsal failed.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
