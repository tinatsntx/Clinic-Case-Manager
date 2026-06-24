import { describe, expect, it } from "vitest";
import {
  getSyntheticCaseProofDraftGateSnapshot,
  summarizeCaseProofDraftGateSnapshot
} from "../domain/caseProofDraftGateSnapshot";

describe("CaseProof external exchange draft snapshot", () => {
  it("summarizes synthetic external-exchange draft gates without runtime behavior", () => {
    const snapshot = getSyntheticCaseProofDraftGateSnapshot();
    const summary = summarizeCaseProofDraftGateSnapshot(snapshot);

    expect(snapshot).toHaveLength(3);
    expect(summary).toEqual({
      label: "External-exchange drafts gated off",
      statusLabel: "No draft calls",
      detail: "3 safeguards visible before runtime.",
      gated: 3,
      total: 3,
      tone: "good"
    });
    expect(snapshot.map((item) => item.area)).toEqual([
      "Draft preparation",
      "Exchange runtime path",
      "Production boundary"
    ]);
    expect(snapshot.every((item) => item.statusLabel === "Gated off" || item.statusLabel === "Off")).toBe(true);
  });

  it("returns cloned rows so the synthetic source cannot be mutated by the UI", () => {
    const firstSnapshot = getSyntheticCaseProofDraftGateSnapshot();
    firstSnapshot[0].area = "Mutated";

    const secondSnapshot = getSyntheticCaseProofDraftGateSnapshot();

    expect(secondSnapshot[0].area).toBe("Draft preparation");
  });
});
