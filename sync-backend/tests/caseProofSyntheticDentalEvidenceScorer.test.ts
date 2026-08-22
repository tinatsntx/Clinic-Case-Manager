import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateThreeRunReleaseGate,
  scoreDentalEvidenceRun,
  type DentalEvidenceTruth
} from "./helpers/caseProofSyntheticDentalEvidenceScorer";

const truthDocument = JSON.parse(readFileSync(
  resolve(process.cwd(), "tests", "fixtures", "caseproof-synthetic-dental-evidence-truth.v2.json"),
  "utf8"
)) as { truthVersion: string; fixtures: DentalEvidenceTruth[] };

const region = { x: 100, y: 100, width: 300, height: 300 };

function candidateFor(truth: DentalEvidenceTruth) {
  const evidence = (evidenceId = truth.sources[0].evidenceId) => [{ evidenceId, region }];
  return {
    schemaVersion: "caseproof.syntheticDentalEvidenceReview.v2",
    fixtureId: truth.fixtureId,
    caseClassification: { caseType: truth.caseType, confidenceBand: "high", evidence: evidence(truth.sources[1].evidenceId) },
    sourceClassifications: truth.sources.map((source) => ({
      ...source,
      role: "working",
      confidenceBand: "high",
      reasonCode: "visible_anatomy",
      regions: [region]
    })),
    fieldSuggestions: Object.entries(truth.fields).map(([fieldKey, valueCode]) => ({
      fieldKey,
      valueCode,
      confidenceBand: "high",
      reasonCode: "visible_text",
      evidence: evidence()
    })),
    requirements: truth.criticalFindings
      .filter((finding) => finding.kind === "requirement")
      .map((finding) => ({
        requirementKey: finding.key,
        presence: finding.acceptedStates[0],
        confidenceBand: "high",
        evidence: evidence()
      })),
    qualityFindings: truth.criticalFindings
      .filter((finding) => finding.kind === "quality")
      .map((finding) => ({
        qualityCode: finding.key,
        state: finding.acceptedStates[0],
        confidenceBand: "high",
        evidence: evidence()
      })),
    crossChecks: truth.criticalFindings
      .filter((finding) => finding.kind === "consistency")
      .map((finding) => ({
        checkKey: finding.key,
        status: finding.acceptedStates[0],
        confidenceBand: "high",
        evidence: evidence()
      })),
    review: { status: "requires_human_review" },
    autonomousApprovalAllowed: false
  };
}

describe("CaseProof synthetic dental evidence hidden evaluation gates", () => {
  it("keeps one versioned truth manifest for each opaque fixture", () => {
    expect(truthDocument.truthVersion).toBe("caseproof.syntheticDentalEvidenceTruth.v2");
    expect(truthDocument.fixtures.map((fixture) => fixture.fixtureId)).toEqual([
      "synthetic-evidence-case-01-v2",
      "synthetic-evidence-case-02-v2",
      "synthetic-evidence-case-03-v2"
    ]);
  });

  it.each(truthDocument.fixtures)("passes all three repeated release gates for $fixtureId", (truth) => {
    const scores = Array.from({ length: 3 }, () => scoreDentalEvidenceRun(truth, candidateFor(truth)));
    expect(evaluateThreeRunReleaseGate(scores)).toMatchObject({
      passed: true,
      sourceAccuracy: 1,
      fieldAccuracy: 1,
      criticalPass: true
    });
  });

  it("fails for unsupported ready claims, invalid grounding, and blockers found fewer than two times", () => {
    const truth = truthDocument.fixtures[0];
    const first = candidateFor(truth);
    const second = candidateFor(truth);
    const third = candidateFor(truth);
    first.autonomousApprovalAllowed = true;
    second.requirements = [];
    third.requirements = [];
    third.caseClassification.evidence = [{ evidenceId: "evidence:source-99", region }];
    const result = evaluateThreeRunReleaseGate([first, second, third].map((candidate) =>
      scoreDentalEvidenceRun(truth, candidate)
    ));
    expect(result.passed).toBe(false);
    expect(result.criticalPass).toBe(false);
  });

  it("fails for a wrong case family or ungrounded source classification", () => {
    const truth = truthDocument.fixtures[1];
    const wrongCase = candidateFor(truth);
    wrongCase.caseClassification.caseType = "single_crown";
    const ungrounded = candidateFor(truth);
    ungrounded.sourceClassifications[0].regions = [];
    const result = evaluateThreeRunReleaseGate([
      scoreDentalEvidenceRun(truth, wrongCase),
      scoreDentalEvidenceRun(truth, ungrounded),
      scoreDentalEvidenceRun(truth, candidateFor(truth))
    ]);
    expect(result.passed).toBe(false);
  });
});
