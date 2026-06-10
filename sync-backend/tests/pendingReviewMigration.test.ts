import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function migrationSql(): string {
  return readFileSync(resolve(process.cwd(), "src", "db", "migrations", "010_pending_reviews.sql"), "utf8");
}

describe("PendingReview schema migration", () => {
  it("creates a pending_reviews table with the approved projection columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS pending_reviews");
    expect(sql).not.toContain("cdl_cases");

    for (const column of [
      "device_id text NOT NULL",
      "stable_id uuid NOT NULL",
      "conflicting_fields text[] NOT NULL",
      "server_sync_version integer",
      "client_base_sync_version integer",
      "reason text NOT NULL",
      "detected_at timestamptz",
      "received_at timestamptz NOT NULL"
    ]) {
      expect(sql).toContain(column);
    }
  });

  it("enforces device_id + stable_id composite primary key for idempotent replacement", () => {
    const sql = migrationSql();

    expect(sql).toContain("PRIMARY KEY (device_id, stable_id)");
  });

  it("pins choice check constraint for resolution requests", () => {
    const sql = migrationSql();

    for (const value of ["use-iphone", "use-web", "leave-unresolved"]) {
      expect(sql).toContain(`'${value}'`);
    }
  });

  it("creates the pending_review_resolution_requests table with approved columns", () => {
    const sql = migrationSql();

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS pending_review_resolution_requests");

    for (const column of [
      "stable_id uuid NOT NULL",
      "choice text NOT NULL",
      "requested_at timestamptz NOT NULL",
      "requested_by_user_id text NOT NULL",
      "acknowledged_at timestamptz"
    ]) {
      expect(sql).toContain(column);
    }
  });

  it("creates the approved indexes only for metadata-safe fields", () => {
    const sql = migrationSql();

    for (const index of [
      "pending_reviews_device_id_idx ON pending_reviews (device_id)",
      "pending_reviews_received_at_idx ON pending_reviews (received_at DESC)",
      "pending_review_resolution_requests_acknowledged_at_idx ON pending_review_resolution_requests (acknowledged_at)"
    ]) {
      expect(sql).toContain(index);
    }
  });

  it("does not store PHI-adjacent projection fields", () => {
    const sql = migrationSql();

    for (const excluded of [
      "case_display_label",
      "patient_identifier",
      "patient_display_key",
      "provider_name",
      "doctor_name",
      "field_values",
      "record_payload",
      "instruction_note",
      "handoff_note",
      "raw_scan_text",
      "ocr",
      "image",
      "available_actions"
    ]) {
      expect(sql.toLowerCase()).not.toContain(excluded);
    }
  });
});
