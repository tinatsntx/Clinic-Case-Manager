import { describe, expect, it } from "vitest";
import {
  deterministicImprovementUuid,
  improvementAnalysisMaxConfigurationVersions,
  improvementAnalysisReadableEventColumns,
  planImprovementAnalysis,
  runImprovementAnalysis,
  type ImprovementAnalysisCandidateRecord,
  type ImprovementAnalysisWriteResult,
  type ImprovementOpportunitySnapshot
} from "../src/platform/improvementAnalysisRun";
import { improvementRuntimeProposalVersions } from "../src/platform/improvementCandidateAnalysis";
import { improvementAnalysisRunInputSchema, improvementSchemaVersion } from "../src/platform/improvementContracts";
import type { ImprovementAccountScope, ImprovementStore } from "../src/platform/improvementStore";
import {
  candidateVersion,
  improvedCandidate,
  lowCompletionBaseline,
  snapshot,
  snapshotRow,
  syntheticAdminScope,
  syntheticAnalysisLastEventAt,
  syntheticAnalysisNow
} from "./helpers/improvementAnalysisFixtures";

function plan(snap: ImprovementOpportunitySnapshot, scope: ImprovementAccountScope = syntheticAdminScope, now = syntheticAnalysisNow) {
  return planImprovementAnalysis(scope, snap, now);
}

function recordFrom(snap: ImprovementOpportunitySnapshot, scope: ImprovementAccountScope = syntheticAdminScope) {
  const result = plan(snap, scope);
  if (result.kind !== "record") throw new Error(`expected record, got ${result.result.status}`);
  return result;
}

describe("improvement analysis planner", () => {
  it("accepts only the fixed schema version as run input", () => {
    expect(improvementAnalysisRunInputSchema.safeParse({ schemaVersion: improvementSchemaVersion }).success).toBe(true);
    for (const body of [
      {},
      { schemaVersion: improvementSchemaVersion, accountId: syntheticAdminScope.accountId },
      { schemaVersion: improvementSchemaVersion, windowDays: 7 },
      { schemaVersion: improvementSchemaVersion, minimumCompletedWorkflows: 1 }
    ]) {
      expect(improvementAnalysisRunInputSchema.safeParse(body).success).toBe(false);
    }
  });

  it("returns no_data for an empty snapshot", () => {
    const result = plan(snapshot([]));
    expect(result.kind).toBe("hold");
    expect(result.result).toMatchObject({ status: "no_data", opportunity: null, candidate: null, released: false });
  });

  it("holds under 100 completed workflows", () => {
    const result = plan(snapshot([snapshotRow("builtin.v1", { startedWorkflows: 120, completedWorkflows: 90, successfulOperations: 5 })]));
    expect(result.kind).toBe("hold");
    expect(result.result.status).toBe("low_volume_hold");
  });

  it("returns no_opportunity for healthy metrics", () => {
    const result = plan(
      snapshot([
        snapshotRow("builtin.v1", {
          startedWorkflows: 200,
          completedWorkflows: 190,
          abandonedWorkflows: 5,
          correctedWorkflows: 10,
          reworkedWorkflows: 5,
          successfulOperations: 100
        })
      ])
    );
    expect(result.kind).toBe("hold");
    expect(result.result.status).toBe("no_opportunity");
  });

  it("holds iPhone-shaped data (local-foundation-v1, no workflow lifecycle events) at low volume", () => {
    const result = plan(snapshot([snapshotRow("local-foundation-v1", { successfulOperations: 300, failedOperations: 4 })]));
    expect(result.kind).toBe("hold");
    expect(result.result.status).toBe("low_volume_hold");
  });

  it("maps an invalid aggregate to data_ambiguity_hold without a record", () => {
    const result = plan(snapshot([snapshotRow("builtin.v1", { startedWorkflows: 150, completedWorkflows: 110 })]));
    expect(result.kind).toBe("hold");
    expect(result.result.status).toBe("data_ambiguity_hold");
  });

  it("holds instead of truncating when too many configuration versions are present", () => {
    const rows = Array.from({ length: improvementAnalysisMaxConfigurationVersions + 1 }, (_, index) =>
      snapshotRow(`web.v${index}`, { startedWorkflows: 2, completedWorkflows: 2, successfulOperations: 1 })
    );
    expect(plan(snapshot(rows)).result.status).toBe("data_ambiguity_hold");
  });

  it("records a not_evaluated, unreleasable candidate when no candidate evidence exists", () => {
    const result = recordFrom(snapshot([lowCompletionBaseline]));
    expect(result.result.opportunity).toMatchObject({
      status: "opportunity",
      selectedProblem: "low_completion",
      hypothesisCode: "guided_presentation",
      targetMetric: "completion_rate",
      proposedConfigVersion: candidateVersion
    });
    expect(result.result.comparison).toMatchObject({ status: "blocked", reasonCode: "hard_gate_not_evaluated" });
    expect(result.record.candidate).toMatchObject({
      changeKind: "runtime_configuration",
      riskClass: "nonclinical_runtime",
      baselineConfigVersion: "builtin.v1",
      rollbackConfigVersion: "builtin.v1",
      candidateConfigVersion: candidateVersion,
      sampleCount: 0,
      hardGateStatus: "not_evaluated",
      dataQualityStatus: "not_evaluated",
      correctionRegressionStatus: "not_evaluated",
      reworkRegressionStatus: "not_evaluated",
      errorRegressionStatus: "not_evaluated",
      abandonmentRegressionStatus: "not_evaluated",
      proposedConfig: { workflowPresentation: "guided", optionalShortcuts: ["review_queue"] }
    });
    expect(result.record.dataset).toMatchObject({ dataPosture: "synthetic", fixtureCount: 150 });
    expect(result.record.dataset.datasetVersion).toMatch(/^analysis-v1\.[0-9a-f]{32}$/u);
    expect(result.result.released).toBe(false);
  });

  it("lumps every non-proposal configuration into the baseline and ignores other proposal versions", () => {
    const split = recordFrom(
      snapshot([
        snapshotRow("local-foundation-v1", { startedWorkflows: 50, completedWorkflows: 40, successfulOperations: 10 }),
        snapshotRow("web.local", { startedWorkflows: 100, completedWorkflows: 70, successfulOperations: 10 }),
        snapshotRow("runtime.correction-compact.v1", { startedWorkflows: 500, completedWorkflows: 500, successfulOperations: 500 })
      ])
    );
    expect(improvementRuntimeProposalVersions).toContain("runtime.correction-compact.v1");
    expect(split.record.candidate.baselineMetricBasisPoints).toBe(7333);
    expect(split.record.dataset.fixtureCount).toBe(150);
  });

  it("records a passed, releasable candidate with material candidate evidence", () => {
    const result = recordFrom(snapshot([lowCompletionBaseline, improvedCandidate]));
    expect(result.result.comparison).toEqual({
      status: "passed",
      reasonCode: "material_target_improvement",
      baselineMetricBasisPoints: 7333,
      candidateMetricBasisPoints: 9545,
      improvementBasisPoints: 2212
    });
    expect(result.record.candidate).toMatchObject({
      sampleCount: 105,
      baselineMetricBasisPoints: 7333,
      candidateMetricBasisPoints: 9545,
      hardGateStatus: "passed",
      dataQualityStatus: "clear",
      correctionRegressionStatus: "clear",
      reworkRegressionStatus: "clear",
      errorRegressionStatus: "clear",
      abandonmentRegressionStatus: "clear"
    });
  });

  it("stores a failed hard gate when every status is clear but the improvement is not material", () => {
    const result = recordFrom(
      snapshot([
        lowCompletionBaseline,
        snapshotRow(candidateVersion, { startedWorkflows: 150, completedWorkflows: 111, successfulOperations: 20 })
      ])
    );
    expect(result.result.comparison).toMatchObject({ status: "blocked", reasonCode: "no_material_improvement" });
    expect(result.record.candidate.hardGateStatus).toBe("failed");
    expect(result.record.candidate.dataQualityStatus).toBe("clear");
  });

  it.each([
    [
      "correction regression",
      [lowCompletionBaseline, { ...improvedCandidate, correctedWorkflows: 30 }],
      [],
      { correctionRegressionStatus: "regression" }
    ],
    [
      "error regression",
      [lowCompletionBaseline, { ...improvedCandidate, successfulOperations: 15, failedOperations: 5 }],
      [],
      { errorRegressionStatus: "regression" }
    ],
    [
      "safety signal",
      [lowCompletionBaseline, improvedCandidate],
      [candidateVersion],
      { hardGateStatus: "failed" }
    ],
    [
      "more than 5% inconsistent runs",
      [lowCompletionBaseline, { ...improvedCandidate, inconsistentWorkflows: 10 }],
      [],
      { dataQualityStatus: "ambiguous" }
    ]
  ] as const)("records %s as an unreleasable class", (_label, rows, safety, expected) => {
    const result = recordFrom(snapshot([...rows], [...safety]));
    expect(result.record.candidate).toMatchObject(expected);
    expect(result.result.comparison?.status).toBe("blocked");
  });

  it("marks the safety signal as a failed hard gate even without candidate evidence", () => {
    const result = recordFrom(snapshot([lowCompletionBaseline], [candidateVersion]));
    expect(result.record.candidate.hardGateStatus).toBe("failed");
  });

  it("derives identical ids and expiry from the same snapshot regardless of run time that day", () => {
    const first = recordFrom(snapshot([lowCompletionBaseline, improvedCandidate]));
    const later = planImprovementAnalysis(
      syntheticAdminScope,
      snapshot([lowCompletionBaseline, improvedCandidate]),
      new Date("2026-11-23T23:59:00.000Z")
    );
    expect(later.kind).toBe("record");
    if (later.kind !== "record") return;
    expect(later.record).toEqual(first.record);
    expect(first.record.candidate.expiresAt).toBe("2027-02-21T00:00:00.000Z");
    for (const id of [first.record.candidate.candidateId, first.record.candidate.evaluationReceiptId, first.record.dataset.datasetId]) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    }
    expect(new Set([first.record.candidate.candidateId, first.record.candidate.evaluationReceiptId, first.record.dataset.datasetId]).size).toBe(3);
  });

  it("changes ids when counts change or the account differs", () => {
    const base = recordFrom(snapshot([lowCompletionBaseline, improvedCandidate]));
    const moreEvents = recordFrom(snapshot([lowCompletionBaseline, { ...improvedCandidate, startedWorkflows: 111 }]));
    const otherAccount = recordFrom(snapshot([lowCompletionBaseline, improvedCandidate]), {
      ...syntheticAdminScope,
      accountId: "10000000-0000-4000-8000-0000000000b2"
    });
    expect(moreEvents.record.candidate.candidateId).not.toBe(base.record.candidate.candidateId);
    expect(otherAccount.record.candidate.candidateId).not.toBe(base.record.candidate.candidateId);
    expect(otherAccount.record.dataset.datasetId).not.toBe(base.record.dataset.datasetId);
  });

  it("holds stale evidence", () => {
    const staleAt = new Date(Date.parse(syntheticAnalysisLastEventAt) - 91 * 24 * 60 * 60 * 1_000).toISOString();
    const result = plan(snapshot([{ ...lowCompletionBaseline, lastEventAt: staleAt }]));
    expect(result.kind).toBe("hold");
    expect(result.result.status).toBe("stale_evidence_hold");
  });

  it("records approved_deidentified for non-synthetic accounts and can be flipped to no persistence", () => {
    const realScope: ImprovementAccountScope = { ...syntheticAdminScope, accountKind: "dental_lab", synthetic: false };
    const recorded = recordFrom(snapshot([lowCompletionBaseline]), realScope);
    expect(recorded.record.dataset.dataPosture).toBe("approved_deidentified");

    const flipped = planImprovementAnalysis(realScope, snapshot([lowCompletionBaseline]), syntheticAnalysisNow, {
      nonSyntheticDataPosture: null
    });
    expect(flipped.kind).toBe("hold");
    expect(flipped.result.status).toBe("posture_hold");
    expect(flipped.result.opportunity?.selectedProblem).toBe("low_completion");

    const syntheticStillRecords = planImprovementAnalysis(syntheticAdminScope, snapshot([lowCompletionBaseline]), syntheticAnalysisNow, {
      nonSyntheticDataPosture: null
    });
    expect(syntheticStillRecords.kind).toBe("record");
  });

  it("produces UUID-shaped deterministic ids", () => {
    expect(deterministicImprovementUuid("a", "b")).toBe(deterministicImprovementUuid("a", "b"));
    expect(deterministicImprovementUuid("a", "b")).not.toBe(deterministicImprovementUuid("ab"));
  });
});

class ScriptedAnalysisStore implements Pick<ImprovementStore, "getOpportunitySnapshot" | "recordAnalysisCandidate"> {
  records: ImprovementAnalysisCandidateRecord[] = [];
  constructor(
    private readonly snap: ImprovementOpportunitySnapshot,
    private readonly write: (record: ImprovementAnalysisCandidateRecord) => ImprovementAnalysisWriteResult = (record) => ({
      status: "created",
      candidateId: record.candidate.candidateId,
      revision: 1,
      candidateStatus: "evaluated"
    })
  ) {}
  async getOpportunitySnapshot() {
    return this.snap;
  }
  async recordAnalysisCandidate(_scope: ImprovementAccountScope, record: ImprovementAnalysisCandidateRecord) {
    this.records.push(record);
    return this.write(record);
  }
}

function run(store: ScriptedAnalysisStore) {
  return runImprovementAnalysis(store as unknown as ImprovementStore, syntheticAdminScope, syntheticAnalysisNow);
}

describe("improvement analysis run orchestration", () => {
  it.each(["contributor_hash", "field_key", "role_class", "disposition", "model_label"])(
    "refuses without persisting when the snapshot reads non-allowlisted column %s",
    async (column) => {
      const store = new ScriptedAnalysisStore({
        ...snapshot([lowCompletionBaseline, improvedCandidate]),
        eventColumnsRead: [...improvementAnalysisReadableEventColumns, column]
      });
      expect(await run(store)).toEqual({ status: "refused", reasonCode: "non_enum_event_field" });
      expect(store.records).toEqual([]);
    }
  );

  it("refuses without persisting when a snapshot row carries an unexpected field or malformed version", async () => {
    for (const row of [
      { ...lowCompletionBaseline, fieldKey: "patient_identifier" },
      { ...lowCompletionBaseline, configurationVersion: "free text version" },
      { ...lowCompletionBaseline, startedWorkflows: -1 }
    ]) {
      const store = new ScriptedAnalysisStore(snapshot([row as typeof lowCompletionBaseline]));
      expect(await run(store)).toEqual({ status: "refused", reasonCode: "malformed_snapshot" });
      expect(store.records).toEqual([]);
    }
  });

  it("does not write for holds", async () => {
    const store = new ScriptedAnalysisStore(snapshot([]));
    expect(await run(store)).toMatchObject({ status: "no_data", candidate: null, released: false });
    expect(store.records).toEqual([]);
  });

  it("maps created and existing writes and never reports a release", async () => {
    const created = await run(new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, improvedCandidate])));
    expect(created).toMatchObject({
      status: "candidate_created",
      released: false,
      candidate: { revision: 1, candidateConfigVersion: candidateVersion, status: "evaluated", releasable: true }
    });

    const existingId = "50000000-0000-4000-8000-0000000000c3";
    const existing = await run(
      new ScriptedAnalysisStore(snapshot([lowCompletionBaseline]), () => ({
        status: "existing_open_candidate",
        candidateId: existingId,
        revision: 1,
        candidateStatus: "released"
      }))
    );
    expect(existing).toMatchObject({
      status: "candidate_existing",
      candidate: { candidateId: existingId, status: "released", releasable: false }
    });
  });

  it("passes blocked writes through", async () => {
    const blocked = await run(
      new ScriptedAnalysisStore(snapshot([lowCompletionBaseline]), () => ({
        status: "blocked",
        candidateId: null,
        revision: null,
        candidateStatus: null
      }))
    );
    expect(blocked).toEqual({ status: "blocked" });
  });
});
