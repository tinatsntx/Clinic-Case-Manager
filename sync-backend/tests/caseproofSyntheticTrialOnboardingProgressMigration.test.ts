import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve(
  process.cwd(),
  "src",
  "db",
  "migrations",
  "022_caseproof_synthetic_trial_onboarding_progress.sql"
);

function migrationSql(): string {
  return readFileSync(migrationPath, "utf8");
}

function normalizedSql(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function tableBody(sql: string): string {
  const match = /CREATE TABLE IF NOT EXISTS caseproof_synthetic_trial_onboarding_progress \((?<body>[\s\S]*?)\n\);/u.exec(sql);
  expect(match?.groups?.body).toBeTruthy();
  return match?.groups?.body ?? "";
}

describe("CaseProof synthetic trial onboarding progress migration", () => {
  it("creates one bounded, actor/workspace-scoped synthetic demo progress table", () => {
    const sql = migrationSql();
    expect(Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/gu)).map((match) => match[1])).toEqual([
      "caseproof_synthetic_trial_onboarding_progress"
    ]);

    const body = normalizedSql(tableBody(sql));
    for (const column of [
      "workspace_id uuid NOT NULL",
      "account_kind text NOT NULL DEFAULT 'demo' CHECK (account_kind = 'demo')",
      "synthetic boolean NOT NULL DEFAULT TRUE CHECK (synthetic = TRUE)",
      "user_id text NOT NULL CHECK (length(user_id) BETWEEN 1 AND 160)",
      "schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1)",
      "revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1)",
      "review_demo_workflow boolean NOT NULL DEFAULT FALSE",
      "inspect_packet_readiness boolean NOT NULL DEFAULT FALSE",
      "review_closed_actions boolean NOT NULL DEFAULT FALSE",
      "identify_next_safe_action boolean NOT NULL DEFAULT FALSE",
      "created_at timestamptz NOT NULL",
      "updated_at timestamptz NOT NULL",
      "PRIMARY KEY (workspace_id, user_id)"
    ]) {
      expect(body).toContain(column);
    }
    expect(body).toContain(
      "FOREIGN KEY (workspace_id, account_kind, synthetic) REFERENCES caseproof_accounts (id, kind, synthetic) ON UPDATE RESTRICT ON DELETE RESTRICT"
    );
  });

  it("does not add free-text, packet, identity, approval, payload, or runtime surfaces", () => {
    const sql = migrationSql();
    const body = tableBody(sql);
    for (const excluded of [
      "notes",
      "json",
      "packet_id",
      "packet_data",
      "patient",
      "display_name",
      "email",
      "status",
      "approval",
      "payload",
      "feature_flag"
    ]) {
      expect(body.toLowerCase()).not.toContain(excluded.toLowerCase());
    }
    expect(sql).not.toMatch(/\bCASEPROOF_[A-Z0-9_]+\b/u);
    expect(sql).not.toMatch(/^\s*(?:INSERT|UPDATE|DELETE)\b/imu);
    expect(sql).not.toMatch(/\b(?:FUNCTION|TRIGGER)\b/iu);
  });
});
