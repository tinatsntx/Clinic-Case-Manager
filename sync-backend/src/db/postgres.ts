import { Pool } from "pg";
import type { AuditEvent, CDLCaseSyncEnvelope } from "../types";
import type { CaseStore, SaveCaseOptions } from "./types";

type CaseRow = Record<string, unknown>;
type QueryResult = { rows: CaseRow[] };

export interface QueryablePool {
  query(text: string, values?: unknown[]): Promise<QueryResult>;
  end(): Promise<void>;
}

function nullableIso(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return new Date(value as string).toISOString();
}

function rowToEnvelope(row: CaseRow): CDLCaseSyncEnvelope {
  const stableId = String(row.stable_id);
  return {
    contractVersion: 1,
    recordType: "cdlCaseLog",
    record: {
      id: stableId,
      caseDate: new Date(row.case_date as string).toISOString(),
      direction: row.direction as "Incoming" | "Outgoing",
      status: row.status as "intake" | "at-CDL" | "completed" | "rework",
      providerName: String(row.provider_name),
      patientIdentifier: String(row.patient_identifier),
      caseType: String(row.case_type),
      priority: row.priority as "routine" | "urgent" | "rush",
      labName: String(row.lab_name),
      doctorCaseId: (row.doctor_case_id as string | null) ?? null,
      product: (row.product as string | null) ?? null,
      tooth: (row.tooth as string | null) ?? null,
      shade: (row.shade as string | null) ?? null,
      requestedReturnDate: nullableIso(row.requested_return_date),
      sentToCdlAt: nullableIso(row.sent_to_cdl_at),
      receivedFromCdlAt: nullableIso(row.received_from_cdl_at),
      completedAt: nullableIso(row.completed_at),
      needsReview: Boolean(row.needs_review)
    },
    sync: {
      stableId,
      syncVersion: Number(row.sync_version),
      createdAt: new Date(row.created_at as string).toISOString(),
      updatedAt: new Date(row.updated_at as string).toISOString(),
      deletedAt: nullableIso(row.deleted_at),
      lastSyncedAt: nullableIso(row.last_synced_at),
      baseSyncVersion: row.base_sync_version === null ? null : Number(row.base_sync_version),
      updateSource: row.update_source as CDLCaseSyncEnvelope["sync"]["updateSource"],
      sourceDeviceId: (row.source_device_id as string | null) ?? null,
      updatedByUserId: (row.updated_by_user_id as string | null) ?? null,
      conflict: (row.conflict_metadata as CDLCaseSyncEnvelope["sync"]["conflict"]) ?? null
    }
  };
}

function rowToAuditEvent(row: CaseRow): AuditEvent {
  return {
    id: String(row.id),
    actorId: String(row.actor_id),
    role: row.role as AuditEvent["role"],
    action: row.action as AuditEvent["action"],
    recordId: String(row.record_id),
    sourceClient: String(row.source_client),
    timestamp: new Date(row.timestamp as string).toISOString(),
    changedFields: (row.changed_fields as string[]) ?? []
  };
}

export class PostgresCaseStore implements CaseStore {
  private readonly pool: QueryablePool;

  constructor(databaseUrl: string, pool?: QueryablePool) {
    this.pool = pool ?? new Pool({
      connectionString: databaseUrl,
      ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: true } : undefined
    });
  }

  async listCases(includeDeleted = false): Promise<CDLCaseSyncEnvelope[]> {
    const result = await this.pool.query(
      `SELECT * FROM cdl_cases
       WHERE ($1::boolean = true OR deleted_at IS NULL)
       ORDER BY updated_at DESC`,
      [includeDeleted]
    );
    return result.rows.map(rowToEnvelope);
  }

  async getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null> {
    const result = await this.pool.query("SELECT * FROM cdl_cases WHERE stable_id = $1", [stableId]);
    return result.rows[0] ? rowToEnvelope(result.rows[0]) : null;
  }

  async saveCase(envelope: CDLCaseSyncEnvelope, options: SaveCaseOptions = {}): Promise<CDLCaseSyncEnvelope | null> {
    const record = envelope.record;
    const sync = envelope.sync;
    const values = [
      sync.stableId,
      record.caseDate,
      record.direction,
      record.status,
      record.providerName,
      record.patientIdentifier,
      record.caseType,
      record.priority,
      record.labName,
      record.doctorCaseId,
      record.product,
      record.tooth,
      record.shade,
      record.requestedReturnDate,
      record.sentToCdlAt,
      record.receivedFromCdlAt,
      record.completedAt,
      record.needsReview,
      sync.createdAt,
      sync.updatedAt,
      sync.deletedAt,
      sync.lastSyncedAt,
      sync.syncVersion,
      sync.baseSyncVersion,
      sync.updateSource,
      sync.sourceDeviceId,
      sync.updatedByUserId,
      JSON.stringify(sync.conflict)
    ];

    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      const result = await this.pool.query(
        `UPDATE cdl_cases SET
          case_date = $2,
          direction = $3,
          status = $4,
          provider_name = $5,
          patient_identifier = $6,
          case_type = $7,
          priority = $8,
          lab_name = $9,
          doctor_case_id = $10,
          product = $11,
          tooth = $12,
          shade = $13,
          requested_return_date = $14,
          sent_to_cdl_at = $15,
          received_from_cdl_at = $16,
          completed_at = $17,
          needs_review = $18,
          created_at = $19,
          updated_at = $20,
          deleted_at = $21,
          last_synced_at = $22,
          sync_version = $23,
          base_sync_version = $24,
          update_source = $25,
          source_device_id = $26,
          updated_by_user_id = $27,
          conflict_metadata = $28
        WHERE stable_id = $1 AND sync_version = $29
        RETURNING *`,
        [...values, options.expectedSyncVersion]
      );
      return result.rows[0] ? rowToEnvelope(result.rows[0]) : null;
    }

    const conflictClause = options.allowIdempotentUpsert
      ? `ON CONFLICT (stable_id) DO UPDATE SET
        case_date = EXCLUDED.case_date,
        direction = EXCLUDED.direction,
        status = EXCLUDED.status,
        provider_name = EXCLUDED.provider_name,
        patient_identifier = EXCLUDED.patient_identifier,
        case_type = EXCLUDED.case_type,
        priority = EXCLUDED.priority,
        lab_name = EXCLUDED.lab_name,
        doctor_case_id = EXCLUDED.doctor_case_id,
        product = EXCLUDED.product,
        tooth = EXCLUDED.tooth,
        shade = EXCLUDED.shade,
        requested_return_date = EXCLUDED.requested_return_date,
        sent_to_cdl_at = EXCLUDED.sent_to_cdl_at,
        received_from_cdl_at = EXCLUDED.received_from_cdl_at,
        completed_at = EXCLUDED.completed_at,
        needs_review = EXCLUDED.needs_review,
        created_at = EXCLUDED.created_at,
        updated_at = EXCLUDED.updated_at,
        deleted_at = EXCLUDED.deleted_at,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = EXCLUDED.sync_version,
        base_sync_version = EXCLUDED.base_sync_version,
        update_source = EXCLUDED.update_source,
        source_device_id = EXCLUDED.source_device_id,
        updated_by_user_id = EXCLUDED.updated_by_user_id,
        conflict_metadata = EXCLUDED.conflict_metadata`
      : "ON CONFLICT (stable_id) DO NOTHING";

    const result = await this.pool.query(
      `INSERT INTO cdl_cases (
        stable_id, case_date, direction, status, provider_name, patient_identifier,
        case_type, priority, lab_name, doctor_case_id, product, tooth, shade,
        requested_return_date, sent_to_cdl_at, received_from_cdl_at, completed_at,
        needs_review, created_at, updated_at, deleted_at, last_synced_at,
        sync_version, base_sync_version, update_source, source_device_id,
        updated_by_user_id, conflict_metadata
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
        $19,$20,$21,$22,$23,$24,$25,$26,$27,$28
      )
      ${conflictClause}
      RETURNING *`,
      values
    );
    return result.rows[0] ? rowToEnvelope(result.rows[0]) : null;
  }

  async casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]> {
    const boundary = since ?? "1970-01-01T00:00:00.000Z";
    const result = await this.pool.query(
      `SELECT * FROM cdl_cases
       WHERE updated_at > $1 OR deleted_at > $1
       ORDER BY updated_at DESC`,
      [boundary]
    );
    return result.rows.map(rowToEnvelope);
  }

  async addAuditEvent(event: AuditEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO audit_events (
        id, actor_id, role, action, record_id, source_client, timestamp, changed_fields
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        event.id,
        event.actorId,
        event.role,
        event.action,
        event.recordId,
        event.sourceClient,
        event.timestamp,
        event.changedFields
      ]
    );
  }

  async listAuditEvents(recordId?: string): Promise<AuditEvent[]> {
    const result = await this.pool.query(
      `SELECT * FROM audit_events
       WHERE ($1::uuid IS NULL OR record_id = $1)
       ORDER BY timestamp DESC`,
      [recordId ?? null]
    );
    return result.rows.map(rowToAuditEvent);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
