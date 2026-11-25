import { describe, expect, it } from "vitest";
import {
  deterministicImprovementUuid,
  improvementAnalysisMaxConfigurationVersions,
  improvementAnalysisDataPosture,
  improvementAnalysisReadableEventColumns,
  improvementAnalysisVersion,
  planImprovementAnalysis,
  runImprovementAnalysis,
  type ImprovementAnalysisCandidateRecord,
  type ImprovementAnalysisStoredCandidate,
  type ImprovementAnalysisWriteResult,
  type ImprovementOpportunitySnapshot
} from "../src/platform/improvementAnalysisRun";
import { improvementRuntimeProposalVersions } from "../src/platform/improvementCandidateAnalysis";
import {
  improvementAnalysisRunInputSchema,
  improvementAnalysisRunSchemaVersion,
  improvementSchemaVersion
} from "../src/platform/improvementContracts";
import type { ImprovementAccountScope, ImprovementAnalysisSession, ImprovementStore } from "../src/platform/improvementStore";
import { improvementAnalysisBehaviorOnlyDatasetPolicy, type ImprovementAnalysisDatasetApproval } from "../src/config";
import {
  candidateVersion,
  improvedCandidate,
  lowCompletionBaseline,
  snapshot,
  snapshotRow,
  syntheticAdminScope,
  syntheticAnalysisLastEventAt,
  syntheticAnalysisNow,
  syntheticServedReleaseStartedAt,
  unverifiedCandidate
} from "./helpers/improvementAnalysisFixtures";

const realScope: ImprovementAccountScope = { ...syntheticAdminScope, accountKind: "dental_lab", synthetic: false };
// Two distinct synthetic-fixture ids standing in for non-synthetic accounts; no real account ids.
const approvedAccountScope: ImprovementAccountScope = { ...realScope, accountId: "10000000-0000-4000-8000-0000000000c1" };
const otherAccountScope: ImprovementAccountScope = { ...realScope, accountId: "10000000-0000-4000-8000-0000000000c2" };
const onlyAccountApproval: readonly ImprovementAnalysisDatasetApproval[] = Object.freeze([
  { accountId: approvedAccountScope.accountId, datasetPolicy: improvementAnalysisBehaviorOnlyDatasetPolicy }
]);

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

  it("does not treat iPhone-labeled data (local-foundation-v1) as builtin.v1 baseline evidence", () => {
    const result = plan(snapshot([snapshotRow("local-foundation-v1", { successfulOperations: 300, failedOperations: 4 })]));
    expect(result.kind).toBe("hold");
    expect(result.result.status).toBe("no_data");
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

  it("never pools other configurations into builtin.v1: zero builtin runs is no_data", () => {
    const withoutBuiltin = plan(
      snapshot([
        snapshotRow("local-foundation-v1", { startedWorkflows: 50, completedWorkflows: 40, successfulOperations: 10 }),
        snapshotRow("web.local", { startedWorkflows: 100, completedWorkflows: 70, successfulOperations: 10 }),
        { ...improvedCandidate }
      ])
    );
    expect(withoutBuiltin.kind).toBe("hold");
    expect(withoutBuiltin.result.status).toBe("no_data");
    expect(withoutBuiltin.result.comparison).toBeNull();
  });

  it("uses exactly the builtin.v1 row as baseline and ignores every other version", () => {
    const explicit = recordFrom(
      snapshot([
        lowCompletionBaseline,
        snapshotRow("local-foundation-v1", { startedWorkflows: 900, completedWorkflows: 900, successfulOperations: 900 }),
        snapshotRow("web.local", { startedWorkflows: 100, completedWorkflows: 10, successfulOperations: 10 }),
        snapshotRow("runtime.correction-compact.v1", {
          startedWorkflows: 500,
          completedWorkflows: 500,
          successfulOperations: 500,
          servedReleaseStartedAt: syntheticServedReleaseStartedAt
        })
      ])
    );
    expect(improvementRuntimeProposalVersions).toContain("runtime.correction-compact.v1");
    expect(explicit.record.candidate.baselineConfigVersion).toBe("builtin.v1");
    expect(explicit.record.candidate.baselineMetricBasisPoints).toBe(7333);
    expect(explicit.record.dataset.fixtureCount).toBe(150);
  });

  it("records an unreleasable not_evaluated candidate when candidate-version events have no served release", () => {
    const result = recordFrom(snapshot([lowCompletionBaseline, unverifiedCandidate]));
    expect(result.result.candidateEvidence).toEqual({
      verification: "unverified",
      servedReleaseStartedAt: null,
      verifiedCompletedWorkflows: 0,
      excludedUnverifiedWorkflows: 110
    });
    expect(result.result.comparison).toMatchObject({ status: "blocked", reasonCode: "hard_gate_not_evaluated" });
    expect(result.record.candidate).toMatchObject({ sampleCount: 0, hardGateStatus: "not_evaluated" });
  });

  it("refuses a snapshot that counts candidate runs without a served release (store contract)", () => {
    const leaked = { ...improvedCandidate, servedReleaseStartedAt: null };
    const store = new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, leaked]));
    return expect(run(store)).resolves.toEqual({ status: "refused", reasonCode: "malformed_snapshot" });
  });

  it("refuses served-release verification on a non-proposal row and duplicate version rows", async () => {
    for (const rows of [
      [{ ...lowCompletionBaseline, servedReleaseStartedAt: syntheticServedReleaseStartedAt }],
      [lowCompletionBaseline, { ...lowCompletionBaseline }]
    ]) {
      const store = new ScriptedAnalysisStore(snapshot(rows));
      expect(await run(store)).toEqual({ status: "refused", reasonCode: "malformed_snapshot" });
      expect(store.records).toEqual([]);
    }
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
        snapshotRow(candidateVersion, {
          startedWorkflows: 150,
          completedWorkflows: 111,
          successfulOperations: 20,
          servedReleaseStartedAt: syntheticServedReleaseStartedAt
        })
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

  it("derives expiry only from baseline and counted candidate evidence", () => {
    const olderBaseline = { ...lowCompletionBaseline, lastEventAt: "2026-11-01T10:00:00.000Z" };
    const withUnrelatedNewer = recordFrom(
      snapshot([
        olderBaseline,
        { ...unverifiedCandidate, lastEventAt: null },
        snapshotRow("web.local", { startedWorkflows: 5, completedWorkflows: 5, lastEventAt: "2026-11-23T17:59:00.000Z" }),
        snapshotRow("runtime.correction-compact.v1", { lastEventAt: null, excludedUnverifiedWorkflows: 3 })
      ])
    );
    expect(withUnrelatedNewer.record.candidate.expiresAt).toBe("2027-01-30T00:00:00.000Z");

    const withCountedCandidate = recordFrom(snapshot([olderBaseline, improvedCandidate]));
    expect(withCountedCandidate.record.candidate.expiresAt).toBe("2027-02-21T00:00:00.000Z");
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
    expect(first.record.candidate.candidateId).toBe(deterministicImprovementUuid("candidate", first.record.dataset.datasetId));
    expect(first.record.candidate.evaluationReceiptId).toBe(deterministicImprovementUuid("receipt", first.record.dataset.datasetId));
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

  it("holds non-synthetic accounts at posture_hold with no derived metrics when no approval is configured", () => {
    expect(improvementAnalysisDataPosture(realScope)).toBeNull();
    expect(improvementAnalysisDataPosture(realScope, [])).toBeNull();
    const held = plan(snapshot([lowCompletionBaseline, improvedCandidate]), realScope);
    expect(held.kind).toBe("hold");
    expect(held.result).toEqual({
      schemaVersion: improvementAnalysisRunSchemaVersion,
      analysisVersion: improvementAnalysisVersion,
      status: "posture_hold",
      opportunity: null,
      comparison: null,
      candidateEvidence: null,
      candidate: null,
      released: false
    });
    // The posture check precedes every evidence hold: an unapproved account never learns whether its
    // events would have been no_data, ambiguous, or stale.
    for (const rows of [[], [{ ...lowCompletionBaseline, lastEventAt: "2000-01-01T00:00:00.000Z" }]]) {
      expect(plan(snapshot(rows), realScope).result).toMatchObject({ status: "posture_hold", opportunity: null });
    }

    const syntheticStillRecords = plan(snapshot([lowCompletionBaseline]));
    expect(syntheticStillRecords.kind).toBe("record");
    if (syntheticStillRecords.kind === "record") expect(syntheticStillRecords.record.dataset.dataPosture).toBe("synthetic");
  });

  it("unset approvals: two distinct non-synthetic accounts both hold", () => {
    for (const scope of [approvedAccountScope, otherAccountScope]) {
      const held = planImprovementAnalysis(scope, snapshot([lowCompletionBaseline, improvedCandidate]), syntheticAnalysisNow);
      expect(held.kind).toBe("hold");
      expect(held.result).toMatchObject({ status: "posture_hold", candidate: null, released: false });
    }
  });

  it("approval for only one of two non-synthetic accounts: only that account records approved_deidentified", () => {
    const snap = snapshot([lowCompletionBaseline, improvedCandidate]);
    const approved = planImprovementAnalysis(approvedAccountScope, snap, syntheticAnalysisNow, onlyAccountApproval);
    const other = planImprovementAnalysis(otherAccountScope, snap, syntheticAnalysisNow, onlyAccountApproval);

    expect(other.kind).toBe("hold");
    expect(other.result).toMatchObject({ status: "posture_hold", candidate: null, released: false });
    expect(approved.kind).toBe("record");
    if (approved.kind !== "record") return;
    expect(approved.record.dataset.dataPosture).toBe("approved_deidentified");
    expect(approved.result.released).toBe(false);

    // The approval changes only the posture label: the evidence, statuses, and proposal are exactly
    // what the same snapshot produces for a synthetic account.
    const synthetic = recordFrom(snap);
    const { candidateId: _a, evaluationReceiptId: _b, ...approvedCandidate } = approved.record.candidate;
    const { candidateId: _c, evaluationReceiptId: _d, ...syntheticCandidate } = synthetic.record.candidate;
    expect(approvedCandidate).toEqual(syntheticCandidate);
    expect(approved.result).toEqual(synthetic.result);
    expect(approved.record.dataset.fixtureCount).toBe(synthetic.record.dataset.fixtureCount);
    expect(approved.record.dataset.datasetId).not.toBe(synthetic.record.dataset.datasetId);
  });

  it("an approval never lifts any other hold", () => {
    const staleAt = new Date(Date.parse(syntheticAnalysisLastEventAt) - 91 * 24 * 60 * 60 * 1_000).toISOString();
    expect(
      planImprovementAnalysis(approvedAccountScope, snapshot([]), syntheticAnalysisNow, onlyAccountApproval).result.status
    ).toBe("no_data");
    expect(
      planImprovementAnalysis(
        approvedAccountScope,
        snapshot([{ ...lowCompletionBaseline, lastEventAt: staleAt }]),
        syntheticAnalysisNow,
        onlyAccountApproval
      ).result.status
    ).toBe("stale_evidence_hold");
  });

  it("an approval naming an unknown policy at runtime does not count", () => {
    const forged = [{ accountId: approvedAccountScope.accountId, datasetPolicy: "all_improvement_events.v1" }] as unknown as
      readonly ImprovementAnalysisDatasetApproval[];
    expect(improvementAnalysisDataPosture(approvedAccountScope, forged)).toBeNull();
    const held = planImprovementAnalysis(approvedAccountScope, snapshot([lowCompletionBaseline, improvedCandidate]), syntheticAnalysisNow, forged);
    expect(held.result).toMatchObject({ status: "posture_hold", opportunity: null, comparison: null, candidateEvidence: null });
  });

  it("synthetic accounts are unaffected by approvals", () => {
    const snap = snapshot([lowCompletionBaseline, improvedCandidate]);
    const listedSynthetic = [
      { accountId: syntheticAdminScope.accountId, datasetPolicy: improvementAnalysisBehaviorOnlyDatasetPolicy }
    ] as const;
    expect(improvementAnalysisDataPosture(syntheticAdminScope)).toBe("synthetic");
    expect(improvementAnalysisDataPosture(syntheticAdminScope, listedSynthetic)).toBe("synthetic");
    const withoutApproval = recordFrom(snap);
    for (const approvals of [onlyAccountApproval, listedSynthetic]) {
      const withApproval = planImprovementAnalysis(syntheticAdminScope, snap, syntheticAnalysisNow, approvals);
      expect(withApproval).toEqual(withoutApproval);
    }
  });

  it("produces UUID-shaped deterministic ids", () => {
    expect(deterministicImprovementUuid("a", "b")).toBe(deterministicImprovementUuid("a", "b"));
    expect(deterministicImprovementUuid("a", "b")).not.toBe(deterministicImprovementUuid("ab"));
  });
});

function storedFrom(record: ImprovementAnalysisCandidateRecord, overrides: Partial<ImprovementAnalysisStoredCandidate> = {}) {
  const { candidate } = record;
  return {
    candidateId: candidate.candidateId,
    revision: 1,
    status: "evaluated",
    changeKind: candidate.changeKind,
    riskClass: candidate.riskClass,
    baselineConfigVersion: candidate.baselineConfigVersion,
    candidateConfigVersion: candidate.candidateConfigVersion,
    rollbackConfigVersion: candidate.rollbackConfigVersion,
    sampleCount: candidate.sampleCount,
    baselineMetricBasisPoints: candidate.baselineMetricBasisPoints,
    candidateMetricBasisPoints: candidate.candidateMetricBasisPoints,
    hardGateStatus: candidate.hardGateStatus,
    dataQualityStatus: candidate.dataQualityStatus,
    correctionRegressionStatus: candidate.correctionRegressionStatus,
    reworkRegressionStatus: candidate.reworkRegressionStatus,
    errorRegressionStatus: candidate.errorRegressionStatus,
    abandonmentRegressionStatus: candidate.abandonmentRegressionStatus,
    expiresAt: candidate.expiresAt,
    ...overrides
  };
}

class ScriptedAnalysisStore
  implements Pick<ImprovementStore, "getOpportunitySnapshot" | "recordAnalysisCandidate" | "withExclusiveAnalysisRun">
{
  records: ImprovementAnalysisCandidateRecord[] = [];
  constructor(
    private readonly snap: ImprovementOpportunitySnapshot,
    private readonly write: (record: ImprovementAnalysisCandidateRecord) => ImprovementAnalysisWriteResult = (record) => ({
      status: "created",
      candidate: storedFrom(record)
    })
  ) {}
  async getOpportunitySnapshot() {
    return this.snap;
  }
  async recordAnalysisCandidate(_scope: ImprovementAccountScope, record: ImprovementAnalysisCandidateRecord) {
    this.records.push(record);
    return this.write(record);
  }
  async withExclusiveAnalysisRun<T>(
    scope: ImprovementAccountScope,
    operation: (session: ImprovementAnalysisSession) => Promise<T>
  ): Promise<T> {
    return operation({
      getOpportunitySnapshot: () => this.getOpportunitySnapshot(),
      recordAnalysisCandidate: (record) => this.recordAnalysisCandidate(scope, record)
    });
  }
}

function run(store: ScriptedAnalysisStore, scope: ImprovementAccountScope = syntheticAdminScope) {
  return runImprovementAnalysis(store as unknown as ImprovementStore, scope, () => syntheticAnalysisNow);
}

describe("improvement analysis run orchestration", () => {
  it.each(["field_key", "role_class", "disposition", "model_label", "app_surface"])(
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

  it("persists only the approved non-synthetic account through the store", async () => {
    const snap = snapshot([lowCompletionBaseline, improvedCandidate]);
    const approvedStore = new ScriptedAnalysisStore(snap);
    const otherStore = new ScriptedAnalysisStore(snap);
    const unsetStore = new ScriptedAnalysisStore(snap);
    const approvedResult = await runImprovementAnalysis(
      approvedStore as unknown as ImprovementStore,
      approvedAccountScope,
      () => syntheticAnalysisNow,
      onlyAccountApproval
    );
    const otherResult = await runImprovementAnalysis(
      otherStore as unknown as ImprovementStore,
      otherAccountScope,
      () => syntheticAnalysisNow,
      onlyAccountApproval
    );
    const unsetResult = await runImprovementAnalysis(
      unsetStore as unknown as ImprovementStore,
      approvedAccountScope,
      () => syntheticAnalysisNow
    );
    expect(approvedResult).toMatchObject({ status: "candidate_created", released: false });
    expect(approvedStore.records.map((record) => record.dataset.dataPosture)).toEqual(["approved_deidentified"]);
    expect(otherResult).toMatchObject({ status: "posture_hold", candidate: null, released: false });
    expect(otherStore.records).toEqual([]);
    expect(unsetResult).toMatchObject({ status: "posture_hold", candidate: null, released: false });
    expect(unsetStore.records).toEqual([]);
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
      candidateEvidence: {
        verification: "served_release",
        servedReleaseStartedAt: syntheticServedReleaseStartedAt,
        verifiedCompletedWorkflows: 105,
        excludedUnverifiedWorkflows: 0
      },
      candidate: {
        revision: 1,
        candidateConfigVersion: candidateVersion,
        status: "evaluated",
        hardGateStatus: "passed",
        sampleCount: 105,
        releasable: true,
        notReleasableReason: null
      }
    });

    const existingId = "50000000-0000-4000-8000-0000000000c3";
    const existing = await run(
      new ScriptedAnalysisStore(snapshot([lowCompletionBaseline]), (record) => ({
        status: "existing_open_candidate",
        candidate: storedFrom(record, { candidateId: existingId, status: "released" })
      }))
    );
    expect(existing).toMatchObject({
      status: "candidate_existing",
      candidate: { candidateId: existingId, status: "released", releasable: false, notReleasableReason: "candidate_evidence_unverified" }
    });
  });

  it("returns an unreleasable candidate and says why when candidate events are unverified client claims", async () => {
    const result = await run(new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, unverifiedCandidate])));
    expect(result).toMatchObject({
      status: "candidate_created",
      released: false,
      candidateEvidence: { verification: "unverified", verifiedCompletedWorkflows: 0, excludedUnverifiedWorkflows: 110 },
      candidate: { hardGateStatus: "not_evaluated", sampleCount: 0, releasable: false, notReleasableReason: "candidate_evidence_unverified" }
    });
  });

  it("derives releasable from the stored record, not from the plan", async () => {
    const store = new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, improvedCandidate]), (record) => ({
      status: "existing_open_candidate",
      candidate: storedFrom(record, { candidateId: "50000000-0000-4000-8000-0000000000c4", riskClass: "human_promotion_required", changeKind: "prompt" })
    }));
    expect(await run(store)).toMatchObject({
      status: "candidate_existing",
      comparison: { status: "passed" },
      candidate: { candidateId: "50000000-0000-4000-8000-0000000000c4", releasable: false, notReleasableReason: "evaluation_gates_not_passed" }
    });
    const expired = new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, improvedCandidate]), (record) => ({
      status: "created",
      candidate: storedFrom(record, { expiresAt: "2026-11-01T00:00:00.000Z" })
    }));
    expect(await run(expired)).toMatchObject({ candidate: { releasable: false, notReleasableReason: "candidate_not_open" } });
  });

  it("plans with the clock read after the queued run acquires the account lock, not at request time", async () => {
    const snap = snapshot([lowCompletionBaseline, improvedCandidate]);
    // The candidate this evidence would produce expires at the UTC start of the last event's day + TTL.
    const plannedAtRequest = plan(snap);
    expect(plannedAtRequest.kind).toBe("record");
    const expiresAt =
      plannedAtRequest.kind === "record" ? Date.parse(plannedAtRequest.record.candidate.expiresAt) : Number.NaN;

    let clockMs = syntheticAnalysisNow.getTime();
    const clockReads: number[] = [];
    const clock = () => {
      clockReads.push(clockMs);
      return new Date(clockMs);
    };
    let releaseLock!: () => void;
    const lockHeldElsewhere = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const store = new ScriptedAnalysisStore(snap);
    const runWithLock = store.withExclusiveAnalysisRun.bind(store);
    store.withExclusiveAnalysisRun = async (scopeArg, operation) => {
      await lockHeldElsewhere; // queued behind another run for this account
      return runWithLock(scopeArg, operation);
    };

    const queued = runImprovementAnalysis(store as unknown as ImprovementStore, syntheticAdminScope, clock);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(clockReads).toEqual([]);
    clockMs = expiresAt; // the candidate's expiry passes while the run waits for the lock
    releaseLock();

    expect(await queued).toMatchObject({ status: "stale_evidence_hold", candidate: null, released: false });
    expect(store.records).toEqual([]);
    expect(clockReads).toEqual([expiresAt]);
  });

  it("refreshes the clock after the write for the response's releasable verdict", async () => {
    const snap = snapshot([lowCompletionBaseline, improvedCandidate]);
    let clockMs = syntheticAnalysisNow.getTime();
    const clockReads: number[] = [];
    const clock = () => {
      clockReads.push(clockMs);
      return new Date(clockMs);
    };
    const store = new ScriptedAnalysisStore(snap, (record) => {
      // The write completes only after the candidate it stored has expired.
      clockMs = Date.parse(record.candidate.expiresAt);
      return { status: "created", candidate: storedFrom(record) };
    });
    const result = await runImprovementAnalysis(store as unknown as ImprovementStore, syntheticAdminScope, clock);
    expect(result).toMatchObject({
      status: "candidate_created",
      candidate: { hardGateStatus: "passed", releasable: false, notReleasableReason: "candidate_not_open" }
    });
    expect(clockReads).toEqual([syntheticAnalysisNow.getTime(), Date.parse(store.records[0].candidate.expiresAt)]);
  });

  it("persists nothing for a non-synthetic account by default", async () => {
    const store = new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, improvedCandidate]));
    expect(await run(store, realScope)).toMatchObject({ status: "posture_hold", candidate: null, released: false });
    expect(store.records).toEqual([]);
  });

  it("never calls the store for an unapproved non-synthetic account: no lock, no snapshot, no metrics", async () => {
    const forged = [{ accountId: approvedAccountScope.accountId, datasetPolicy: "all_improvement_events.v1" }] as unknown as
      readonly ImprovementAnalysisDatasetApproval[];
    const cases: Array<[ImprovementAccountScope, readonly ImprovementAnalysisDatasetApproval[] | undefined]> = [
      [realScope, undefined],
      [approvedAccountScope, []],
      [otherAccountScope, onlyAccountApproval],
      [approvedAccountScope, forged]
    ];
    for (const [scope, approvals] of cases) {
      const calls: string[] = [];
      const clockReads: number[] = [];
      const untouchable = new Proxy({} as ImprovementStore, {
        get(_target, property) {
          calls.push(String(property));
          throw new Error(`store.${String(property)} must not be touched for an unapproved account`);
        }
      });
      const result = await runImprovementAnalysis(
        untouchable,
        scope,
        () => {
          clockReads.push(Date.now());
          return syntheticAnalysisNow;
        },
        approvals
      );
      expect(result).toEqual({
        schemaVersion: improvementAnalysisRunSchemaVersion,
        analysisVersion: improvementAnalysisVersion,
        status: "posture_hold",
        opportunity: null,
        comparison: null,
        candidateEvidence: null,
        candidate: null,
        released: false
      });
      expect(calls).toEqual([]);
      expect(clockReads).toEqual([]);
    }
  });

  it("still opens the analysis session for synthetic and approved accounts", async () => {
    for (const [scope, approvals] of [
      [syntheticAdminScope, undefined],
      [syntheticAdminScope, onlyAccountApproval],
      [approvedAccountScope, onlyAccountApproval]
    ] as const) {
      const store = new ScriptedAnalysisStore(snapshot([lowCompletionBaseline, improvedCandidate]));
      let sessions = 0;
      const openSession = store.withExclusiveAnalysisRun.bind(store);
      store.withExclusiveAnalysisRun = async (scopeArg, operation) => {
        sessions += 1;
        return openSession(scopeArg, operation);
      };
      const result = await runImprovementAnalysis(store as unknown as ImprovementStore, scope, () => syntheticAnalysisNow, approvals);
      expect(sessions).toBe(1);
      expect(result).toMatchObject({ status: "candidate_created", opportunity: { selectedProblem: "low_completion" } });
    }
  });

  it("passes blocked writes through", async () => {
    const blocked = await run(new ScriptedAnalysisStore(snapshot([lowCompletionBaseline]), () => ({ status: "blocked" })));
    expect(blocked).toEqual({ status: "blocked" });
  });
});
