import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationPath = fileURLToPath(
  new URL("../src/db/migrations/028_iphone_dashboard_snapshot_v2.sql", import.meta.url)
);

describe("iPhone dashboard snapshot v2 migration", () => {
  it("adds backward-compatible overdue details and v1/v2 schema support", () => {
    const sql = readFileSync(migrationPath, "utf8");

    expect(sql).toContain("ADD COLUMN IF NOT EXISTS overdue_details jsonb");
    expect(sql).toContain("CHECK (schema_version IN (1, 2))");
    expect(sql).toContain("WHEN schema_version = 1 THEN true");
    expect(sql).toContain("WHEN schema_version = 2");
    expect(sql).toContain("overdue_details ->> 'policyVersion' = 'ios_cdl_turnaround_v1'");
    expect(sql).toContain("jsonb_typeof(overdue_details -> 'timeZone') = 'string'");
    expect(sql).toContain("jsonb_array_length(overdue_details -> 'caseStableIds')");
    expect(sql).toContain("jsonb_typeof(counts -> 'overdueCases') = 'number'");
    expect(sql).toContain("(counts ->> 'overdueCases')::integer");
    expect(sql).toContain("ELSE false");
  });
});
