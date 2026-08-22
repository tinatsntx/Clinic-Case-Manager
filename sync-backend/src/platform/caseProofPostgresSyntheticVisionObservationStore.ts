import { randomUUID } from "node:crypto";
import {
  CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION,
  type CaseProofSyntheticVisionAssetAcceptanceInput,
  type CaseProofSyntheticVisionAssetAcceptanceLookupResult,
  type CaseProofSyntheticVisionAssetAcceptanceReceipt,
  type CaseProofSyntheticVisionAssetAcceptanceWriteResult,
  type CaseProofSyntheticVisionObservationInput,
  type CaseProofSyntheticVisionObservationLookupResult,
  type CaseProofSyntheticVisionObservationReceipt,
  type CaseProofSyntheticVisionObservationScopePreparationResult,
  type CaseProofSyntheticVisionObservationStore,
  type CaseProofSyntheticVisionObservationWriteResult
} from "./caseProofSyntheticVisionObservationStore";

type QueryRow = Record<string, unknown>;

export interface CaseProofSyntheticVisionObservationQueryClient {
  query(text: string, values?: unknown[]): Promise<{ rows: QueryRow[] }>;
}

interface TransactionClient extends CaseProofSyntheticVisionObservationQueryClient {
  release(): void;
}

export interface CaseProofSyntheticVisionObservationClient
  extends CaseProofSyntheticVisionObservationQueryClient {
  connect(): Promise<TransactionClient>;
}

const RECEIPT_COLUMNS = [
  "id",
  "schema_version",
  "fixture_set_version",
  "fixture_count",
  "asset_count",
  "asset_acceptable_count",
  "asset_needs_revision_count",
  "asset_not_assessed_count",
  "comprehension_demonstrated_count",
  "comprehension_needs_review_count",
  "comprehension_not_assessed_count",
  "session_context",
  "participant_controlled_browser",
  "visible_guidance_only",
  "synthetic_data_only",
  "owner_attested_observed_session",
  "status",
  "revision",
  "recorded_at",
  "closed_at",
  "observation_scope",
  "independent_human_identity",
  "outside_lab_validation",
  "approval",
  "production",
  "phi",
  "evidence_basis",
  "workflow_completion_proof"
].join(", ");

const ASSET_ACCEPTANCE_COLUMNS = [
  "id",
  "schema_version",
  "fixture_set_version",
  "asset_manifest_sha256",
  "fixture_count",
  "asset_count",
  "asset_acceptable_count",
  "asset_needs_revision_count",
  "asset_not_assessed_count",
  "outcome",
  "owner_attested_asset_assessment",
  "acceptance_scope",
  "evidence_basis",
  "unfamiliar_user_validation",
  "outside_lab_validation",
  "production",
  "phi",
  "recorded_at"
].join(", ");

export class PostgresCaseProofSyntheticVisionObservationStore
  implements CaseProofSyntheticVisionObservationStore {
  constructor(private readonly client: CaseProofSyntheticVisionObservationClient) {}

  async prepareForActor(
    actorId: string
  ): Promise<CaseProofSyntheticVisionObservationScopePreparationResult> {
    return this.withTransaction<CaseProofSyntheticVisionObservationScopePreparationResult>(async (client) => {
      if (!validActorId(actorId)) return { result: { kind: "ambiguous" as const }, commit: false };
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext($1::text))",
        [actorId]
      );
      const memberships = await resolveActorDemoMemberships(client, actorId, true);
      if (memberships.kind === "ambiguous") {
        return { result: { kind: "ambiguous" as const }, commit: false };
      }
      if (memberships.memberships.length === 1) {
        return memberships.memberships[0].eligible
          ? { result: { kind: "ready" as const }, commit: true }
          : { result: { kind: "ambiguous" as const }, commit: false };
      }
      if (memberships.memberships.length > 1) {
        return { result: { kind: "ambiguous" as const }, commit: false };
      }

      const accountId = randomUUID();
      const membershipId = randomUUID();
      await client.query(
        `INSERT INTO caseproof_accounts (
           id, kind, display_name, environment, synthetic, status, created_at, updated_at
         ) VALUES ($1, 'demo', 'CaseProof Synthetic Vision Trial', 'demo', TRUE, 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [accountId]
      );
      const inserted = await client.query(
        `INSERT INTO caseproof_account_memberships (
           id, account_id, account_kind, synthetic, user_id, role, status, created_at, updated_at
         ) VALUES ($1, $2, 'demo', TRUE, $3, 'owner', 'active', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         RETURNING account_id`,
        [membershipId, accountId, actorId]
      );
      return inserted.rows.length === 1 && inserted.rows[0].account_id === accountId
        ? { result: { kind: "created" as const }, commit: true }
        : { result: { kind: "ambiguous" as const }, commit: false };
    }, { kind: "unavailable" }, "READ COMMITTED");
  }

  async getLatestForActor(actorId: string): Promise<CaseProofSyntheticVisionObservationLookupResult> {
    return this.withTransaction<CaseProofSyntheticVisionObservationLookupResult>(async (client) => {
      const account = await resolveActorAccount(client, actorId, false);
      if (account.kind !== "ready") return { result: { kind: account.kind }, commit: false };
      const result = await client.query(
        `SELECT ${RECEIPT_COLUMNS}
         FROM caseproof_synthetic_vision_facilitated_observations
         WHERE account_id = $1
           AND fixture_set_version = $2
         ORDER BY recorded_at DESC, id DESC
         LIMIT 2`,
        [account.accountId, CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION]
      );
      const receipt = result.rows.length === 0 ? null : mapReceipt(result.rows[0]);
      return receipt === undefined
        ? { result: { kind: "ambiguous" as const }, commit: false }
        : { result: { kind: "ready" as const, receipt }, commit: true };
    }, { kind: "unavailable" });
  }

  async recordForActor(
    actorId: string,
    input: CaseProofSyntheticVisionObservationInput
  ): Promise<CaseProofSyntheticVisionObservationWriteResult> {
    return this.withTransaction<CaseProofSyntheticVisionObservationWriteResult>(async (client) => {
      const account = await resolveActorAccount(client, actorId, true);
      if (account.kind !== "ready") return { result: { kind: account.kind }, commit: false };
      const existing = await client.query(
        `SELECT ${RECEIPT_COLUMNS}
         FROM caseproof_synthetic_vision_facilitated_observations
         WHERE account_id = $1
           AND fixture_set_version = $2
           AND status = 'recorded'
         ORDER BY recorded_at DESC, id DESC
         FOR UPDATE`,
        [account.accountId, input.fixtureSetVersion]
      );
      if (existing.rows.length > 1) return { result: { kind: "ambiguous" as const }, commit: false };
      if (existing.rows.length === 1) {
        const receipt = mapReceipt(existing.rows[0]);
        if (!receipt) return { result: { kind: "ambiguous" as const }, commit: false };
        return sameInput(receipt, input)
          ? { result: { kind: "existing" as const, receipt }, commit: true }
          : { result: { kind: "stale" as const }, commit: false };
      }
      const id = randomUUID();
      const inserted = await client.query(
        `INSERT INTO caseproof_synthetic_vision_facilitated_observations (
           id, account_id, schema_version, fixture_set_version,
           asset_acceptable_count, asset_needs_revision_count, asset_not_assessed_count,
           comprehension_demonstrated_count, comprehension_needs_review_count, comprehension_not_assessed_count,
           session_context, participant_controlled_browser, visible_guidance_only, synthetic_data_only,
           owner_attested_observed_session
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING ${RECEIPT_COLUMNS}`,
        [
          id,
          account.accountId,
          input.schemaVersion,
          input.fixtureSetVersion,
          input.assetAssessmentCounts.acceptable,
          input.assetAssessmentCounts.needsRevision,
          input.assetAssessmentCounts.notAssessed,
          input.comprehensionAssessmentCounts.demonstrated,
          input.comprehensionAssessmentCounts.needsReview,
          input.comprehensionAssessmentCounts.notAssessed,
          input.sessionContext,
          input.sessionConditions.participantControlledBrowser,
          input.sessionConditions.visibleGuidanceOnly,
          input.sessionConditions.syntheticDataOnly,
          input.sessionConditions.ownerAttestedObservedSession
        ]
      );
      const receipt = inserted.rows.length === 1 ? mapReceipt(inserted.rows[0]) : undefined;
      return receipt
        ? { result: { kind: "saved" as const, receipt }, commit: true }
        : { result: { kind: "ambiguous" as const }, commit: false };
    }, { kind: "unavailable" });
  }

  async getAssetAcceptanceForActor(
    actorId: string
  ): Promise<CaseProofSyntheticVisionAssetAcceptanceLookupResult> {
    return this.withTransaction<CaseProofSyntheticVisionAssetAcceptanceLookupResult>(async (client) => {
      const account = await resolveActorAccount(client, actorId, false);
      if (account.kind !== "ready") return { result: { kind: account.kind }, commit: false };
      const selected = await client.query(
        `SELECT ${ASSET_ACCEPTANCE_COLUMNS}
         FROM caseproof_synthetic_vision_asset_acceptances
         WHERE account_id = $1 AND fixture_set_version = $2
         LIMIT 2`,
        [account.accountId, CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION]
      );
      if (selected.rows.length > 1) return { result: { kind: "ambiguous" as const }, commit: false };
      const receipt = selected.rows.length === 0 ? null : mapAssetAcceptanceReceipt(selected.rows[0]);
      return receipt === undefined
        ? { result: { kind: "ambiguous" as const }, commit: false }
        : { result: { kind: "ready" as const, receipt }, commit: true };
    }, { kind: "unavailable" });
  }

  async recordAssetAcceptanceForActor(
    actorId: string,
    input: CaseProofSyntheticVisionAssetAcceptanceInput
  ): Promise<CaseProofSyntheticVisionAssetAcceptanceWriteResult> {
    return this.withTransaction<CaseProofSyntheticVisionAssetAcceptanceWriteResult>(async (client) => {
      const account = await resolveActorAccount(client, actorId, true);
      if (account.kind !== "ready") return { result: { kind: account.kind }, commit: false };
      const selected = await client.query(
        `SELECT ${ASSET_ACCEPTANCE_COLUMNS}
         FROM caseproof_synthetic_vision_asset_acceptances
         WHERE account_id = $1 AND fixture_set_version = $2
         FOR UPDATE`,
        [account.accountId, input.fixtureSetVersion]
      );
      if (selected.rows.length > 1) return { result: { kind: "ambiguous" as const }, commit: false };
      if (selected.rows.length === 1) {
        const receipt = mapAssetAcceptanceReceipt(selected.rows[0]);
        if (!receipt) return { result: { kind: "ambiguous" as const }, commit: false };
        return sameAssetAcceptanceInput(receipt, input)
          ? { result: { kind: "existing" as const, receipt }, commit: true }
          : { result: { kind: "stale" as const }, commit: false };
      }
      const outcome = assetAcceptanceOutcome(input.assetAssessmentCounts);
      const inserted = await client.query(
        `INSERT INTO caseproof_synthetic_vision_asset_acceptances (
           id, account_id, schema_version, fixture_set_version, asset_manifest_sha256,
           asset_acceptable_count, asset_needs_revision_count, asset_not_assessed_count,
           outcome, owner_attested_asset_assessment
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING ${ASSET_ACCEPTANCE_COLUMNS}`,
        [
          randomUUID(),
          account.accountId,
          input.schemaVersion,
          input.fixtureSetVersion,
          input.assetManifestSha256,
          input.assetAssessmentCounts.acceptable,
          input.assetAssessmentCounts.needsRevision,
          input.assetAssessmentCounts.notAssessed,
          outcome,
          input.ownerAttestedAssetAssessment
        ]
      );
      const receipt = inserted.rows.length === 1
        ? mapAssetAcceptanceReceipt(inserted.rows[0])
        : undefined;
      return receipt
        ? { result: { kind: "saved" as const, receipt }, commit: true }
        : { result: { kind: "ambiguous" as const }, commit: false };
    }, { kind: "unavailable" });
  }

  async closeForActor(
    actorId: string,
    receiptId: string,
    expectedRevision: number
  ): Promise<CaseProofSyntheticVisionObservationWriteResult> {
    return this.withTransaction<CaseProofSyntheticVisionObservationWriteResult>(async (client) => {
      const account = await resolveActorAccount(client, actorId, true);
      if (account.kind !== "ready") return { result: { kind: account.kind }, commit: false };
      const selected = await client.query(
        `SELECT ${RECEIPT_COLUMNS}
         FROM caseproof_synthetic_vision_facilitated_observations
         WHERE id = $1 AND account_id = $2
         FOR UPDATE`,
        [receiptId, account.accountId]
      );
      if (selected.rows.length !== 1) return { result: { kind: "not_found" as const }, commit: false };
      const current = mapReceipt(selected.rows[0]);
      if (!current) return { result: { kind: "ambiguous" as const }, commit: false };
      if (current.status === "closed_synthetic_only") {
        return expectedRevision === 1 || expectedRevision === current.revision
          ? { result: { kind: "existing" as const, receipt: current }, commit: true }
          : { result: { kind: "stale" as const }, commit: false };
      }
      if (current.revision !== expectedRevision || expectedRevision !== 1) {
        return { result: { kind: "stale" as const }, commit: false };
      }
      const updated = await client.query(
        `UPDATE caseproof_synthetic_vision_facilitated_observations
         SET status = 'closed_synthetic_only', revision = 2, closed_at = CURRENT_TIMESTAMP
         WHERE id = $1 AND account_id = $2 AND status = 'recorded' AND revision = 1
         RETURNING ${RECEIPT_COLUMNS}`,
        [receiptId, account.accountId]
      );
      const receipt = updated.rows.length === 1 ? mapReceipt(updated.rows[0]) : undefined;
      return receipt
        ? { result: { kind: "closed" as const, receipt }, commit: true }
        : { result: { kind: "stale" as const }, commit: false };
    }, { kind: "unavailable" });
  }

  private async withTransaction<T>(
    work: (client: CaseProofSyntheticVisionObservationQueryClient) => Promise<{ result: T; commit: boolean }>,
    failClosed: T,
    isolation: "READ COMMITTED" | "SERIALIZABLE" = "SERIALIZABLE"
  ): Promise<T> {
    let connection: TransactionClient | null = null;
    let started = false;
    try {
      connection = await this.client.connect();
      await connection.query(`BEGIN TRANSACTION ISOLATION LEVEL ${isolation}`);
      started = true;
      const decision = await work(connection);
      await connection.query(decision.commit ? "COMMIT" : "ROLLBACK");
      started = false;
      return decision.result;
    } catch {
      if (started && connection) {
        try { await connection.query("ROLLBACK"); } catch { /* fail closed */ }
      }
      return failClosed;
    } finally {
      connection?.release();
    }
  }
}

async function resolveActorAccount(
  client: CaseProofSyntheticVisionObservationQueryClient,
  actorId: string,
  forUpdate: boolean
): Promise<{ kind: "ready"; accountId: string } | { kind: "not_found" | "ambiguous" }> {
  if (!validActorId(actorId)) return { kind: "ambiguous" };
  const result = await resolveActorDemoMemberships(client, actorId, forUpdate);
  if (result.kind === "ambiguous") return result;
  if (result.memberships.length === 0) return { kind: "not_found" };
  if (result.memberships.length !== 1 || !result.memberships[0].eligible) return { kind: "ambiguous" };
  return { kind: "ready", accountId: result.memberships[0].accountId };
}

function validActorId(actorId: string): boolean {
  return Boolean(
    actorId &&
    actorId.length <= 160 &&
    actorId.trim() === actorId &&
    !/[\u0000-\u001f\u007f]/u.test(actorId)
  );
}

async function resolveActorDemoMemberships(
  client: CaseProofSyntheticVisionObservationQueryClient,
  actorId: string,
  forUpdate: boolean
): Promise<
  | { kind: "ready"; memberships: Array<{ accountId: string; eligible: boolean }> }
  | { kind: "ambiguous" }
> {
  const result = await client.query(
    `SELECT account.id AS account_id, membership.role
     FROM caseproof_account_memberships membership
     INNER JOIN caseproof_accounts account
       ON account.id = membership.account_id
      AND account.kind = membership.account_kind
      AND account.synthetic = membership.synthetic
     WHERE membership.user_id = $1
       AND membership.status = 'active'
       AND membership.deleted_at IS NULL
       AND account.kind = 'demo'
       AND account.synthetic = TRUE
       AND account.environment IN ('demo', 'test')
       AND account.status = 'active'
       AND account.deleted_at IS NULL
     ORDER BY account.id ASC, membership.id ASC${forUpdate ? " FOR UPDATE OF membership, account" : ""}`,
    [actorId]
  );
  if (
    result.rows.some((row) =>
      typeof row.account_id !== "string" ||
      typeof row.role !== "string" ||
      !["owner", "admin", "operator", "viewer"].includes(row.role)
    )
  ) return { kind: "ambiguous" };
  return {
    kind: "ready",
    memberships: result.rows.map((row) => ({
      accountId: row.account_id as string,
      eligible: row.role === "owner" || row.role === "admin"
    }))
  };
}

function mapReceipt(row: QueryRow): CaseProofSyntheticVisionObservationReceipt | undefined {
  const recordedAt = dateString(row.recorded_at);
  const closedAt = row.closed_at === null ? null : dateString(row.closed_at);
  const integers = [
    row.schema_version, row.fixture_count, row.asset_count, row.asset_acceptable_count,
    row.asset_needs_revision_count, row.asset_not_assessed_count,
    row.comprehension_demonstrated_count, row.comprehension_needs_review_count,
    row.comprehension_not_assessed_count, row.revision
  ].map(Number);
  if (
    typeof row.id !== "string" || !recordedAt || (row.closed_at !== null && !closedAt) ||
    integers.some((value) => !Number.isInteger(value)) ||
    row.schema_version !== 1 && Number(row.schema_version) !== 1 ||
    row.fixture_set_version !== CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION ||
    !["unfamiliar_dental_tester_observed", "assisted_rehearsal"].includes(String(row.session_context)) ||
    !["recorded", "closed_synthetic_only"].includes(String(row.status)) ||
    row.participant_controlled_browser !== true || row.visible_guidance_only !== true || row.synthetic_data_only !== true ||
    row.owner_attested_observed_session !== true ||
    row.observation_scope !== "facilitated_internal_synthetic" || row.independent_human_identity !== "not_proven" ||
    row.outside_lab_validation !== "not_claimed" || row.approval !== "not_granted" ||
    row.production !== "closed" || row.phi !== "excluded" ||
    row.evidence_basis !== "owner_attested_aggregate_only" || row.workflow_completion_proof !== "not_server_verified"
  ) return undefined;
  const [schemaVersion, fixtureCount, assetCount, acceptable, needsRevision, notAssessed,
    demonstrated, needsReview, comprehensionNotAssessed, revision] = integers;
  if (fixtureCount !== 4 || assetCount !== 20 || acceptable + needsRevision + notAssessed !== 20 ||
      demonstrated + needsReview + comprehensionNotAssessed !== 6 || ![1, 2].includes(revision)) return undefined;
  const status = row.status as "recorded" | "closed_synthetic_only";
  if ((status === "recorded" && (revision !== 1 || closedAt !== null)) ||
      (status === "closed_synthetic_only" && (revision !== 2 || closedAt === null))) return undefined;
  return {
    receiptId: row.id,
    schemaVersion: schemaVersion as 1,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION,
    fixtureCount: 4,
    assetCount: 20,
    assetAssessmentCounts: { acceptable, needsRevision, notAssessed },
    comprehensionAssessmentCounts: { demonstrated, needsReview, notAssessed: comprehensionNotAssessed },
    sessionContext: row.session_context as CaseProofSyntheticVisionObservationReceipt["sessionContext"],
    sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true },
    status,
    revision: revision as 1 | 2,
    recordedAt,
    closedAt,
    observationScope: "facilitated_internal_synthetic",
    independentHumanIdentity: "not_proven",
    outsideLabValidation: "not_claimed",
    approval: "not_granted",
    production: "closed",
    phi: "excluded",
    evidenceBasis: "owner_attested_aggregate_only",
    workflowCompletionProof: "not_server_verified"
  };
}

function dateString(value: unknown): string | null {
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  return date && Number.isFinite(date.valueOf()) ? date.toISOString() : null;
}

function sameInput(
  receipt: CaseProofSyntheticVisionObservationReceipt,
  input: CaseProofSyntheticVisionObservationInput
): boolean {
  return receipt.schemaVersion === input.schemaVersion && receipt.fixtureSetVersion === input.fixtureSetVersion &&
    receipt.sessionContext === input.sessionContext &&
    JSON.stringify(receipt.assetAssessmentCounts) === JSON.stringify(input.assetAssessmentCounts) &&
    JSON.stringify(receipt.comprehensionAssessmentCounts) === JSON.stringify(input.comprehensionAssessmentCounts) &&
    JSON.stringify(receipt.sessionConditions) === JSON.stringify(input.sessionConditions);
}

function assetAcceptanceOutcome(
  counts: CaseProofSyntheticVisionAssetAcceptanceInput["assetAssessmentCounts"]
): CaseProofSyntheticVisionAssetAcceptanceReceipt["outcome"] {
  if (counts.notAssessed > 0) return "incomplete";
  if (counts.needsRevision > 0) return "needs_revision";
  return "accepted";
}

function mapAssetAcceptanceReceipt(
  row: QueryRow
): CaseProofSyntheticVisionAssetAcceptanceReceipt | undefined {
  const recordedAt = dateString(row.recorded_at);
  const counts = [
    row.asset_acceptable_count,
    row.asset_needs_revision_count,
    row.asset_not_assessed_count
  ].map(Number);
  if (
    typeof row.id !== "string" ||
    Number(row.schema_version) !== 1 ||
    row.fixture_set_version !== CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION ||
    typeof row.asset_manifest_sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(row.asset_manifest_sha256) ||
    Number(row.fixture_count) !== 4 ||
    Number(row.asset_count) !== 20 ||
    counts.some((count) => !Number.isInteger(count) || count < 0) ||
    counts.reduce((total, count) => total + count, 0) !== 20 ||
    !["accepted", "needs_revision", "incomplete"].includes(String(row.outcome)) ||
    row.owner_attested_asset_assessment !== true ||
    row.acceptance_scope !== "synthetic_assets_only" ||
    row.evidence_basis !== "owner_attested_aggregate_manifest_bound" ||
    row.unfamiliar_user_validation !== "not_claimed" ||
    row.outside_lab_validation !== "not_claimed" ||
    row.production !== "closed" ||
    row.phi !== "excluded" ||
    !recordedAt
  ) return undefined;
  const [acceptable, needsRevision, notAssessed] = counts;
  const outcome = row.outcome as CaseProofSyntheticVisionAssetAcceptanceReceipt["outcome"];
  if (
    (outcome === "accepted" && (acceptable !== 20 || needsRevision !== 0 || notAssessed !== 0)) ||
    (outcome === "needs_revision" && (needsRevision === 0 || notAssessed !== 0)) ||
    (outcome === "incomplete" && notAssessed === 0)
  ) return undefined;
  return {
    receiptId: row.id,
    schemaVersion: 1,
    fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION,
    assetManifestSha256: row.asset_manifest_sha256 as string,
    fixtureCount: 4,
    assetCount: 20,
    assetAssessmentCounts: { acceptable, needsRevision, notAssessed },
    outcome,
    ownerAttestedAssetAssessment: true,
    acceptanceScope: "synthetic_assets_only",
    evidenceBasis: "owner_attested_aggregate_manifest_bound",
    unfamiliarUserValidation: "not_claimed",
    outsideLabValidation: "not_claimed",
    production: "closed",
    phi: "excluded",
    recordedAt
  };
}

function sameAssetAcceptanceInput(
  receipt: CaseProofSyntheticVisionAssetAcceptanceReceipt,
  input: CaseProofSyntheticVisionAssetAcceptanceInput
): boolean {
  return receipt.schemaVersion === input.schemaVersion &&
    receipt.fixtureSetVersion === input.fixtureSetVersion &&
    receipt.assetManifestSha256 === input.assetManifestSha256 &&
    receipt.ownerAttestedAssetAssessment === input.ownerAttestedAssetAssessment &&
    JSON.stringify(receipt.assetAssessmentCounts) === JSON.stringify(input.assetAssessmentCounts);
}
