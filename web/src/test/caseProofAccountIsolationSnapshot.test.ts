import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofAccountIsolationSnapshot,
  summarizeCaseProofAccountIsolationSnapshot
} from "../domain/caseProofAccountIsolationSnapshot";

describe("CaseProof account isolation snapshot", () => {
  it("summarizes the synthetic account-boundary outcomes without runtime behavior", () => {
    const snapshot = getSyntheticCaseProofAccountIsolationSnapshot();
    const summary = summarizeCaseProofAccountIsolationSnapshot(snapshot);

    expect(snapshot).toHaveLength(4);
    expect(summary).toEqual({
      label: "Account isolation visible",
      statusLabel: "Read-only proof",
      detail: "1 allowed, 3 blocked before runtime.",
      allowed: 1,
      blocked: 3,
      total: 4,
      tone: "good"
    });
    expect(snapshot.map((item) => item.scenario)).toEqual([
      "Same-account resource check",
      "Cross-account resource check",
      "VA/commercial comparison",
      "Demo/production comparison"
    ]);
    expect(snapshot.filter((item) => item.statusLabel === "Blocked")).toHaveLength(3);
  });

  it("returns cloned rows so the synthetic source cannot be mutated by the UI", () => {
    const firstSnapshot = getSyntheticCaseProofAccountIsolationSnapshot();
    firstSnapshot[0].scenario = "Mutated";

    const secondSnapshot = getSyntheticCaseProofAccountIsolationSnapshot();

    expect(secondSnapshot[0].scenario).toBe("Same-account resource check");
  });
});
