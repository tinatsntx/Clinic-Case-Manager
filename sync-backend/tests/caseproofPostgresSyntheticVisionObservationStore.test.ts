import { describe, expect, it } from "vitest";
import {
  PostgresCaseProofSyntheticVisionObservationStore,
  type CaseProofSyntheticVisionObservationClient
} from "../src/platform/caseProofPostgresSyntheticVisionObservationStore";
import type { CaseProofSyntheticVisionObservationInput } from "../src/platform/caseProofSyntheticVisionObservationStore";

const accountId = "11111111-1111-4111-8111-111111111111";
const receiptId = "22222222-2222-4222-8222-222222222222";

class QueueingClient implements CaseProofSyntheticVisionObservationClient {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  released = false;
  constructor(private readonly queuedRows: Array<Array<Record<string, unknown>>>) {}
  async connect() { return this; }
  release() { this.released = true; }
  async query(text: string, values?: unknown[]) {
    this.queries.push({ text, values });
    if (/^(?:BEGIN|COMMIT|ROLLBACK)/u.test(text)) return { rows: [] };
    return { rows: this.queuedRows.shift() ?? [] };
  }
}

function input(): CaseProofSyntheticVisionObservationInput {
  return {
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    sessionContext: "unfamiliar_dental_tester_observed",
    assetAssessmentCounts: { acceptable: 18, needsRevision: 1, notAssessed: 1 },
    comprehensionAssessmentCounts: { demonstrated: 5, needsReview: 1, notAssessed: 0 },
    sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true }
  };
}

function row(status: "recorded" | "closed_synthetic_only" = "recorded") {
  return {
    id: receiptId,
    schema_version: 1,
    fixture_set_version: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    fixture_count: 4,
    asset_count: 20,
    asset_acceptable_count: 18,
    asset_needs_revision_count: 1,
    asset_not_assessed_count: 1,
    comprehension_demonstrated_count: 5,
    comprehension_needs_review_count: 1,
    comprehension_not_assessed_count: 0,
    session_context: "unfamiliar_dental_tester_observed",
    participant_controlled_browser: true,
    visible_guidance_only: true,
    synthetic_data_only: true,
    owner_attested_observed_session: true,
    status,
    revision: status === "recorded" ? 1 : 2,
    recorded_at: "2026-08-22T12:00:00.000Z",
    closed_at: status === "recorded" ? null : "2026-08-22T12:05:00.000Z",
    observation_scope: "facilitated_internal_synthetic",
    independent_human_identity: "not_proven",
    outside_lab_validation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded",
    evidence_basis: "owner_attested_aggregate_only",
    workflow_completion_proof: "not_server_verified"
  };
}

describe("Postgres CaseProof facilitated vision observation store", () => {
  it("records under exactly one active synthetic owner account", async () => {
    const client = new QueueingClient([[{ account_id: accountId }], [], [row()]]);
    const store = new PostgresCaseProofSyntheticVisionObservationStore(client);
    const result = await store.recordForActor("owner@example.invalid", input());
    expect(result).toMatchObject({ kind: "saved", receipt: { receiptId, fixtureCount: 4, assetCount: 20 } });
    expect(client.queries.some(({ text }) => text.includes("INSERT INTO caseproof_synthetic_vision_facilitated_observations"))).toBe(true);
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
    expect(client.released).toBe(true);
  });

  it("returns an exact open receipt for idempotent replay and rejects conflicting replay", async () => {
    const exactClient = new QueueingClient([[{ account_id: accountId }], [row()]]);
    const exact = await new PostgresCaseProofSyntheticVisionObservationStore(exactClient)
      .recordForActor("owner@example.invalid", input());
    expect(exact.kind).toBe("existing");

    const conflictClient = new QueueingClient([[{ account_id: accountId }], [row()]]);
    const conflict = await new PostgresCaseProofSyntheticVisionObservationStore(conflictClient)
      .recordForActor("owner@example.invalid", {
        ...input(),
        assetAssessmentCounts: { acceptable: 17, needsRevision: 2, notAssessed: 1 }
      });
    expect(conflict).toEqual({ kind: "stale" });
    expect(conflictClient.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("fails closed on ambiguous membership without reading or writing receipts", async () => {
    const client = new QueueingClient([[
      { account_id: accountId },
      { account_id: "33333333-3333-4333-8333-333333333333" }
    ]]);
    const result = await new PostgresCaseProofSyntheticVisionObservationStore(client)
      .recordForActor("owner@example.invalid", input());
    expect(result).toEqual({ kind: "ambiguous" });
    expect(client.queries.some(({ text }) => /^\s*(?:INSERT|UPDATE)\s/iu.test(text))).toBe(false);
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("closes only an account-scoped revision-one receipt and is idempotent after close", async () => {
    const closeClient = new QueueingClient([[{ account_id: accountId }], [row()], [row("closed_synthetic_only")]]);
    const closed = await new PostgresCaseProofSyntheticVisionObservationStore(closeClient)
      .closeForActor("owner@example.invalid", receiptId, 1);
    expect(closed).toMatchObject({ kind: "closed", receipt: { status: "closed_synthetic_only", revision: 2 } });

    const replayClient = new QueueingClient([[{ account_id: accountId }], [row("closed_synthetic_only")]]);
    const replay = await new PostgresCaseProofSyntheticVisionObservationStore(replayClient)
      .closeForActor("owner@example.invalid", receiptId, 1);
    expect(replay.kind).toBe("existing");

    const otherAccountClient = new QueueingClient([[{ account_id: accountId }], []]);
    const missing = await new PostgresCaseProofSyntheticVisionObservationStore(otherAccountClient)
      .closeForActor("owner@example.invalid", receiptId, 1);
    expect(missing).toEqual({ kind: "not_found" });
  });
});
