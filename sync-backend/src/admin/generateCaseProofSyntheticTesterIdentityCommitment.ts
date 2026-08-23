import {
  caseProofSyntheticTesterEmailSha256,
  caseProofSyntheticTesterSubjectSha256
} from "../auth/caseProofSyntheticTesterIdentity";

export interface CaseProofSyntheticTesterIdentityCommitment {
  schemaVersion: 1;
  subjectSha256: string;
  emailSha256: string;
  scope: "one_synthetic_tester_identity";
}

export function buildCaseProofSyntheticTesterIdentityCommitment(
  subject: unknown,
  email: unknown
): CaseProofSyntheticTesterIdentityCommitment | null {
  const subjectSha256 = caseProofSyntheticTesterSubjectSha256(subject);
  const emailSha256 = caseProofSyntheticTesterEmailSha256(email);
  if (!subjectSha256 || !emailSha256) return null;
  return {
    schemaVersion: 1,
    subjectSha256,
    emailSha256,
    scope: "one_synthetic_tester_identity"
  };
}

export function main(
  env: NodeJS.ProcessEnv = process.env,
  write: (value: string) => void = (value) => process.stdout.write(`${value}\n`)
): number {
  const commitment = buildCaseProofSyntheticTesterIdentityCommitment(
    env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT,
    env.CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL
  );
  if (!commitment) {
    write(JSON.stringify({ decision: "BLOCKED", reason: "invalid_identity_input" }));
    return 2;
  }
  write(JSON.stringify({ decision: "PASS", commitment }));
  return 0;
}

if (process.argv[1]?.endsWith("generateCaseProofSyntheticTesterIdentityCommitment.ts") ||
    process.argv[1]?.endsWith("generateCaseProofSyntheticTesterIdentityCommitment.js")) {
  process.exitCode = main();
}
