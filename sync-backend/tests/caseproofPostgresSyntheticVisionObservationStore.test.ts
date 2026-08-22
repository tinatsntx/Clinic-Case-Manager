import { describe, expect, it } from "vitest";
import {
  PostgresCaseProofSyntheticVisionObservationStore,
  type CaseProofSyntheticVisionObservationClient
} from "../src/platform/caseProofPostgresSyntheticVisionObservationStore";
import type {
  CaseProofSyntheticVisionAssetAcceptanceInput,
  CaseProofSyntheticVisionObservationInput
} from "../src/platform/caseProofSyntheticVisionObservationStore";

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

function assetAcceptanceInput(): CaseProofSyntheticVisionAssetAcceptanceInput {
  return {
    schemaVersion: 1,
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256: "a".repeat(64),
    assetAssessmentCounts: { acceptable: 20, needsRevision: 0, notAssessed: 0 },
    ownerAttestedAssetAssessment: true
  };
}

function assetAcceptanceRow(outcome: "accepted" | "needs_revision" | "incomplete" = "accepted") {
  const counts = outcome === "accepted"
    ? [20, 0, 0]
    : outcome === "needs_revision"
      ? [19, 1, 0]
      : [19, 0, 1];
  return {
    id: "33333333-3333-4333-8333-333333333333",
    schema_version: 1,
    fixture_set_version: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    asset_manifest_sha256: "a".repeat(64),
    fixture_count: 4,
    asset_count: 20,
    asset_acceptable_count: counts[0],
    asset_needs_revision_count: counts[1],
    asset_not_assessed_count: counts[2],
    outcome,
    owner_attested_asset_assessment: true,
    acceptance_scope: "synthetic_assets_only",
    evidence_basis: "owner_attested_aggregate_manifest_bound",
    unfamiliar_user_validation: "not_claimed",
    outside_lab_validation: "not_claimed",
    production: "closed",
    phi: "excluded",
    recorded_at: "2026-08-22T11:00:00.000Z"
  };
}

describe("Postgres CaseProof facilitated vision observation store", () => {
  it("records one exact manifest-bound asset acceptance and replays it idempotently", async () => {
    const savedClient = new QueueingClient([
      [{ account_id: accountId, role: "owner" }],
      [],
      [assetAcceptanceRow()]
    ]);
    const saved = await new PostgresCaseProofSyntheticVisionObservationStore(savedClient)
      .recordAssetAcceptanceForActor("owner@example.invalid", assetAcceptanceInput());
    expect(saved).toMatchObject({
      kind: "saved",
      receipt: { outcome: "accepted", acceptanceScope: "synthetic_assets_only" }
    });
    expect(savedClient.queries.some(({ text }) => text.includes("caseproof_synthetic_vision_asset_acceptances"))).toBe(true);

    const replayClient = new QueueingClient([
      [{ account_id: accountId, role: "owner" }],
      [assetAcceptanceRow()]
    ]);
    const replay = await new PostgresCaseProofSyntheticVisionObservationStore(replayClient)
      .recordAssetAcceptanceForActor("owner@example.invalid", assetAcceptanceInput());
    expect(replay.kind).toBe("existing");
  });

  it("rejects conflicting asset acceptance and fails closed on ambiguous scope", async () => {
    const conflictClient = new QueueingClient([
      [{ account_id: accountId, role: "owner" }],
      [assetAcceptanceRow()]
    ]);
    const conflict = await new PostgresCaseProofSyntheticVisionObservationStore(conflictClient)
      .recordAssetAcceptanceForActor("owner@example.invalid", {
        ...assetAcceptanceInput(),
        assetAssessmentCounts: { acceptable: 19, needsRevision: 1, notAssessed: 0 }
      });
    expect(conflict).toEqual({ kind: "stale" });
    expect(conflictClient.queries.at(-1)?.text).toBe("ROLLBACK");

    const ambiguousClient = new QueueingClient([[
      { account_id: accountId, role: "owner" },
      { account_id: "44444444-4444-4444-8444-444444444444", role: "admin" }
    ]]);
    const ambiguous = await new PostgresCaseProofSyntheticVisionObservationStore(ambiguousClient)
      .getAssetAcceptanceForActor("owner@example.invalid");
    expect(ambiguous).toEqual({ kind: "ambiguous" });
  });

  it("prepares one synthetic owner scope explicitly and idempotently", async () => {
    const createClient = new QueueingClient([[], [], []]);
    const originalQuery = createClient.query.bind(createClient);
    createClient.query = async (text, values) => {
      const result = await originalQuery(text, values);
      return text.includes("RETURNING account_id")
        ? { rows: [{ account_id: values?.[1] }] }
        : result;
    };
    const created = await new PostgresCaseProofSyntheticVisionObservationStore(createClient)
      .prepareForActor("owner@example.invalid");
    expect(created).toEqual({ kind: "created" });
    expect(createClient.queries.find(({ text }) => text.includes("pg_advisory_xact_lock"))).toEqual({
      text: "SELECT pg_advisory_xact_lock(hashtext($1::text))",
      values: ["owner@example.invalid"]
    });
    expect(createClient.queries.some(({ text }) => text.includes("INSERT INTO caseproof_accounts"))).toBe(true);
    expect(createClient.queries.some(({ text }) => text.includes("INSERT INTO caseproof_account_memberships"))).toBe(true);
    expect(createClient.queries.at(-1)?.text).toBe("COMMIT");

    const existingClient = new QueueingClient([[], [{ account_id: accountId, role: "owner" }]]);
    const existing = await new PostgresCaseProofSyntheticVisionObservationStore(existingClient)
      .prepareForActor("owner@example.invalid");
    expect(existing).toEqual({ kind: "ready" });
    expect(existingClient.queries.some(({ text }) => /^\s*INSERT\s/iu.test(text))).toBe(false);
  });

  it("fails scope preparation closed for ineligible or ambiguous membership", async () => {
    const ineligibleClient = new QueueingClient([[], [{ account_id: accountId, role: "viewer" }]]);
    const ineligible = await new PostgresCaseProofSyntheticVisionObservationStore(ineligibleClient)
      .prepareForActor("viewer@example.invalid");
    expect(ineligible).toEqual({ kind: "ambiguous" });
    expect(ineligibleClient.queries.some(({ text }) => /^\s*INSERT\s/iu.test(text))).toBe(false);
    expect(ineligibleClient.queries.at(-1)?.text).toBe("ROLLBACK");

    const ambiguousClient = new QueueingClient([[], [
      { account_id: accountId, role: "owner" },
      { account_id: "33333333-3333-4333-8333-333333333333", role: "admin" }
    ]]);
    const ambiguous = await new PostgresCaseProofSyntheticVisionObservationStore(ambiguousClient)
      .prepareForActor("owner@example.invalid");
    expect(ambiguous).toEqual({ kind: "ambiguous" });
    expect(ambiguousClient.queries.some(({ text }) => /^\s*INSERT\s/iu.test(text))).toBe(false);
  });

  it("rejects overlong actor identities before membership lookup or insert", async () => {
    const client = new QueueingClient([]);
    const result = await new PostgresCaseProofSyntheticVisionObservationStore(client)
      .prepareForActor("a".repeat(161));
    expect(result).toEqual({ kind: "ambiguous" });
    expect(client.queries.map(({ text }) => text)).toEqual([
      "BEGIN TRANSACTION ISOLATION LEVEL READ COMMITTED",
      "ROLLBACK"
    ]);
  });

  it("records under exactly one active synthetic owner account", async () => {
    const client = new QueueingClient([[{ account_id: accountId, role: "owner" }], [], [row()]]);
    const store = new PostgresCaseProofSyntheticVisionObservationStore(client);
    const result = await store.recordForActor("owner@example.invalid", input());
    expect(result).toMatchObject({ kind: "saved", receipt: { receiptId, fixtureCount: 4, assetCount: 20 } });
    expect(client.queries.some(({ text }) => text.includes("INSERT INTO caseproof_synthetic_vision_facilitated_observations"))).toBe(true);
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
    expect(client.released).toBe(true);
  });

  it("returns an exact open receipt for idempotent replay and rejects conflicting replay", async () => {
    const exactClient = new QueueingClient([[{ account_id: accountId, role: "owner" }], [row()]]);
    const exact = await new PostgresCaseProofSyntheticVisionObservationStore(exactClient)
      .recordForActor("owner@example.invalid", input());
    expect(exact.kind).toBe("existing");

    const conflictClient = new QueueingClient([[{ account_id: accountId, role: "owner" }], [row()]]);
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
      { account_id: accountId, role: "owner" },
      { account_id: "33333333-3333-4333-8333-333333333333", role: "admin" }
    ]]);
    const result = await new PostgresCaseProofSyntheticVisionObservationStore(client)
      .recordForActor("owner@example.invalid", input());
    expect(result).toEqual({ kind: "ambiguous" });
    expect(client.queries.some(({ text }) => /^\s*(?:INSERT|UPDATE)\s/iu.test(text))).toBe(false);
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("closes only an account-scoped revision-one receipt and is idempotent after close", async () => {
    const closeClient = new QueueingClient([[{ account_id: accountId, role: "owner" }], [row()], [row("closed_synthetic_only")]]);
    const closed = await new PostgresCaseProofSyntheticVisionObservationStore(closeClient)
      .closeForActor("owner@example.invalid", receiptId, 1);
    expect(closed).toMatchObject({ kind: "closed", receipt: { status: "closed_synthetic_only", revision: 2 } });

    const replayClient = new QueueingClient([[{ account_id: accountId, role: "owner" }], [row("closed_synthetic_only")]]);
    const replay = await new PostgresCaseProofSyntheticVisionObservationStore(replayClient)
      .closeForActor("owner@example.invalid", receiptId, 1);
    expect(replay.kind).toBe("existing");

    const otherAccountClient = new QueueingClient([[{ account_id: accountId, role: "owner" }], []]);
    const missing = await new PostgresCaseProofSyntheticVisionObservationStore(otherAccountClient)
      .closeForActor("owner@example.invalid", receiptId, 1);
    expect(missing).toEqual({ kind: "not_found" });
  });
});
