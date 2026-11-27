import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const knownGoodVersion = 42;
const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");
const auditExpansion = "043_cdl_case_soft_restore_audit_action.sql";

// 043 replaces the audit CHECK with a superset of the actions the known-good
// release writes (see migrationAuditActions.test.ts). Require review of the exact
// normalized SQL for every later migration before it can join this allowlist.
const reviewedExpansions = new Map([
  [auditExpansion, "6228bd40ca7dfc40e4bac155b006a73ea46de89884794bc7ff9fed12ecec01e9"]
]);

function isReviewedExpansion(filename: string, sql: string): boolean {
  const normalized = sql.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
  return reviewedExpansions.get(filename) === createHash("sha256").update(normalized, "utf8").digest("hex");
}

describe("migration rollback compatibility after 042", () => {
  const expansionSql = readFileSync(resolve(migrationsDir, auditExpansion), "utf8");

  it("allows only reviewed post-042 migration contents", () => {
    const laterFiles = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql") && Number(name.slice(0, 3)) > knownGoodVersion);
    expect(laterFiles.sort()).toEqual([...reviewedExpansions.keys()].sort());
    for (const name of laterFiles) {
      expect(isReviewedExpansion(name, readFileSync(resolve(migrationsDir, name), "utf8")), name).toBe(true);
    }
  });

  it.each([
    ["DROP TABLE", "DROP TABLE audit_events;"],
    ["DROP COLUMN", "ALTER TABLE audit_events DROP COLUMN action;"],
    ["TRUNCATE", "TRUNCATE audit_events;"],
    ["destructive DML", "DELETE FROM audit_events;"]
  ])("rejects an allowlisted name with added %s", (_, statement) => {
    expect(isReviewedExpansion(auditExpansion, `${expansionSql}\n${statement}\n`)).toBe(false);
  });

  it("rejects a narrowed CHECK under the allowlisted name", () => {
    const narrowed = expansionSql.replace("'update',", "");
    expect(narrowed).not.toBe(expansionSql);
    expect(isReviewedExpansion(auditExpansion, narrowed)).toBe(false);
  });

  it("rejects an unreviewed migration even when it adds a nullable column", () => {
    expect(isReviewedExpansion("044_unreviewed.sql", "ALTER TABLE cdl_cases ADD COLUMN example text;")).toBe(false);
  });
});
