import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(process.cwd(), "src", "db", "migrations", "035_bounded_improvement_system.sql"),
  "utf8"
);

describe("bounded improvement migration", () => {
  it("creates account-scoped event, aggregate, evaluation, config, candidate, release, canary, and rollback structures", () => {
    for (const table of [
      "improvement_events",
      "improvement_daily_aggregates",
      "improvement_safety_signals",
      "improvement_evaluation_datasets",
      "improvement_evaluation_receipts",
      "improvement_workflow_configs",
      "improvement_candidates",
      "improvement_releases",
      "improvement_canary_assignments",
      "improvement_rollbacks"
    ]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(sql).toContain("FOREIGN KEY (account_id, account_kind, synthetic)");
    expect(sql).toContain("REFERENCES caseproof_accounts (id, kind, synthetic)");
  });

  it("uses exact public version fields and fixed retention boundaries", () => {
    expect(sql).toContain("schema_version = 'ccm.improvementEvent.v1'");
    expect(sql).toContain("build_version text NOT NULL");
    expect(sql).toContain("configuration_version text NOT NULL");
    expect(sql).toContain("prompt_version text");
    expect(sql).toContain("model_label text");
    expect(sql).toContain("evaluator_version text");
    expect(sql).toContain("INTERVAL '90 days'");
    expect(sql).toContain("INTERVAL '13 months'");
    expect(sql).toContain("PRIMARY KEY (account_id, event_id)");
    expect(sql).toContain("expires_at = occurred_at + INTERVAL '90 days'");
    expect(sql).not.toContain("CURRENT_TIMESTAMP + INTERVAL '90 days'");
  });

  it("scopes evaluation datasets and receipts to an account", () => {
    const datasets = sql.slice(
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_evaluation_datasets"),
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_evaluation_receipts")
    );
    const receipts = sql.slice(
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_evaluation_receipts"),
      sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_candidates")
    );
    expect(datasets).toContain("PRIMARY KEY (account_id, dataset_id)");
    expect(datasets).toContain("UNIQUE (account_id, dataset_version)");
    expect(receipts).toContain("PRIMARY KEY (account_id, receipt_id)");
    expect(receipts).toContain("FOREIGN KEY (account_id, dataset_id)");
    expect(receipts).toContain("REFERENCES improvement_evaluation_datasets (account_id, dataset_id)");
    expect(sql).toContain("FOREIGN KEY (account_id, evaluation_receipt_id)");
    expect(sql).toContain("REFERENCES improvement_evaluation_receipts (account_id, receipt_id)");
    expect(sql).toContain("FOREIGN KEY (account_id, baseline_config_version)");
  });

  it("does not alter legacy audit or provide arbitrary payload columns", () => {
    expect(sql).not.toMatch(/\b(?:ALTER|DROP|TRUNCATE)\s+(?:TABLE\s+)?audit_events\b/iu);
    for (const forbidden of [
      "raw_payload",
      "metadata json",
      "jsonb",
      "free_text",
      "patient_name",
      "ocr_text",
      "rx_text",
      "image_data",
      "raw_output",
      "prompt_text"
    ]) {
      expect(sql.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("keeps rollback-triggering signals in a separate internal table", () => {
    const eventTable = sql.slice(sql.indexOf("CREATE TABLE IF NOT EXISTS improvement_events"), sql.indexOf("CREATE INDEX IF NOT EXISTS improvement_events_account_occurred_idx"));
    for (const signal of [
      "configuration_safety_failed",
      "data_ambiguity_detected",
      "correction_regression_detected",
      "rework_regression_detected",
      "error_regression_detected",
      "abandonment_regression_detected"
    ]) {
      expect(eventTable).not.toContain(signal);
      expect(sql).toContain(signal);
    }
    expect(sql).toContain("ccm.improvementSafetySignal.v1");
  });
});
