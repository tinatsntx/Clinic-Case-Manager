import { describe, expect, it, vi } from "vitest";
import {
  caseProofSyntheticTesterEmailSha256,
  caseProofSyntheticTesterSubjectSha256,
  matchesSha256,
  normalizeCaseProofSyntheticTesterEmail,
  normalizeCaseProofSyntheticTesterSubject
} from "../src/auth/caseProofSyntheticTesterIdentity";
import {
  buildCaseProofSyntheticTesterIdentityCommitment,
  main
} from "../src/admin/generateCaseProofSyntheticTesterIdentityCommitment";

describe("CaseProof synthetic tester identity commitment", () => {
  it("builds only bounded commitments for one exact provider identity", () => {
    const commitment = buildCaseProofSyntheticTesterIdentityCommitment(
      "provider-subject-001",
      " Tester@Example.Invalid "
    );
    expect(commitment).toEqual({
      schemaVersion: 1,
      subjectSha256: caseProofSyntheticTesterSubjectSha256("provider-subject-001"),
      emailSha256: caseProofSyntheticTesterEmailSha256("tester@example.invalid"),
      scope: "one_synthetic_tester_identity"
    });
    expect(JSON.stringify(commitment)).not.toContain("provider-subject-001");
    expect(JSON.stringify(commitment)).not.toContain("tester@example.invalid");
  });

  it.each([
    ["blank subject", "", "tester@example.invalid"],
    ["trimmed subject", " subject ", "tester@example.invalid"],
    ["control subject", "subject\nvalue", "tester@example.invalid"],
    ["long subject", "s".repeat(161), "tester@example.invalid"],
    ["blank email", "subject", ""],
    ["non-email", "subject", "tester"],
    ["control email", "subject", "tester@example.invalid\n"],
    ["long email", "subject", `${"a".repeat(310)}@example.invalid`]
  ])("rejects %s", (_label, subject, email) => {
    expect(buildCaseProofSyntheticTesterIdentityCommitment(subject, email)).toBeNull();
  });

  it("compares commitments without accepting malformed digests", () => {
    const subject = caseProofSyntheticTesterSubjectSha256("provider-subject-001");
    expect(matchesSha256(subject, subject ?? undefined)).toBe(true);
    expect(matchesSha256(subject, "A".repeat(64))).toBe(false);
    expect(matchesSha256(subject, undefined)).toBe(false);
    expect(normalizeCaseProofSyntheticTesterSubject("provider-subject-001")).toBe("provider-subject-001");
    expect(normalizeCaseProofSyntheticTesterEmail(" Tester@Example.Invalid ")).toBe("tester@example.invalid");
  });

  it("prints only a bounded pass or blocked result", () => {
    const write = vi.fn();
    expect(main({
      CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT: "provider-subject-001",
      CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL: "tester@example.invalid"
    }, write)).toBe(0);
    expect(write).toHaveBeenCalledOnce();
    expect(write.mock.calls[0][0]).not.toContain("provider-subject-001");
    expect(write.mock.calls[0][0]).not.toContain("tester@example.invalid");

    const blockedWrite = vi.fn();
    expect(main({}, blockedWrite)).toBe(2);
    expect(blockedWrite).toHaveBeenCalledWith(JSON.stringify({
      decision: "BLOCKED",
      reason: "invalid_identity_input"
    }));
  });
});
