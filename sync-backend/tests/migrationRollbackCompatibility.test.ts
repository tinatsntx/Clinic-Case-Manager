import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { tokenizeMigrationSql } from "../src/db/migrationSql";

const knownGoodVersion = 42;
const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");
const auditExpansion = "043_cdl_case_soft_restore_audit_action.sql";

// 043 replaces the audit CHECK with a superset of the actions the known-good
// release writes (see migrationAuditActions.test.ts). Review exceptions against
// the old API and pin the exact normalized SQL so later edits need review again.
const reviewedExceptions = new Map([
  [auditExpansion, "6228bd40ca7dfc40e4bac155b006a73ea46de89884794bc7ff9fed12ecec01e9"]
]);

function alterTableActions(statement: string[]): string[] {
  const actions: string[] = [];
  let depth = 0;
  let tokens: string[] = [];
  for (const token of statement.slice(statement[1] == "FOREIGN" ? 3 : 2)) {
    if (token === "," && depth === 0) {
      actions.push(tokens.join(" "));
      tokens = [];
      continue;
    }
    if (depth === 0) tokens.push(token);
    if (token === "(") depth++;
    if (token === ")") depth--;
  }
  actions.push(tokens.join(" "));
  actions[0] = actions[0].replace(/^(?:IF EXISTS )?(?:ONLY )?[^ ]+(?: \. [^ ]+)*(?: \*)? /u, "");
  return actions;
}

function rollbackRisks(sql: string): string[] {
  const statements = tokenizeMigrationSql(sql);
  if (!statements) return ["unrecognized SQL quoting"];

  const risks = new Set<string>();
  for (const statement of statements) {
    const text = statement.join(" ");
    if (/^DROP (?:TABLE|FOREIGN TABLE)\b/u.test(text)) risks.add("DROP TABLE");
    if (/^TRUNCATE\b/u.test(text)) risks.add("TRUNCATE");
    if (/(?:^|[()] )DELETE FROM\b/u.test(text) || /^MERGE .*\bTHEN DELETE\b/u.test(text)) risks.add("DELETE");
    if (/(?:^|[()] )UPDATE\b/u.test(text)) risks.add("UPDATE");
    if (/^ALTER .*\bRENAME\b/u.test(text)) risks.add("RENAME");
    if (/^(?:DO|CALL|EXECUTE)\b/u.test(text)) risks.add("procedural SQL");
    if (/^CREATE UNIQUE INDEX\b/u.test(text)) risks.add("constraint change");
    if (!/^ALTER (?:FOREIGN )?TABLE /u.test(text)) continue;

    for (const action of alterTableActions(statement)) {
      if (/^DROP (?!CONSTRAINT\b|DEFAULT\b|EXPRESSION\b|IDENTITY\b|NOT NULL\b)/u.test(action)) {
        risks.add("DROP COLUMN");
      }
      if (/^ALTER (?:COLUMN )?\S+ (?:SET DATA )?TYPE\b/u.test(action)) risks.add("ALTER COLUMN TYPE");
      if (/^ALTER (?:COLUMN )?\S+ SET NOT NULL\b/u.test(action)) risks.add("SET NOT NULL");
      if (/^ADD\b.*\bNOT NULL\b/u.test(action) && !/\bDEFAULT\b(?! NULL\b)/u.test(action)) {
        risks.add("NOT NULL without default");
      }
      if (/^(?:ADD\b.*\b(?:CONSTRAINT|CHECK|UNIQUE|PRIMARY KEY|FOREIGN KEY|REFERENCES|EXCLUDE)|DROP CONSTRAINT|ALTER CONSTRAINT|VALIDATE CONSTRAINT)\b/u.test(action)) {
        risks.add("constraint change");
      }
    }
  }
  return [...risks];
}

describe("migration rollback compatibility after 042", () => {
  const expansionSql = readFileSync(resolve(migrationsDir, auditExpansion), "utf8");

  it("requires exact-content review for post-042 migrations with rollback risks", () => {
    const laterFiles = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql") && Number(name.slice(0, 3)) > knownGoodVersion);
    const flaggedFiles = new Set<string>();
    for (const name of laterFiles) {
      const sql = readFileSync(resolve(migrationsDir, name), "utf8").replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
      const risks = rollbackRisks(sql);
      if (!risks.length) continue;
      flaggedFiles.add(name);
      expect(createHash("sha256").update(sql).digest("hex"), `${name}: ${risks.join(", ")}`)
        .toBe(reviewedExceptions.get(name));
    }
    expect(flaggedFiles).toEqual(new Set(reviewedExceptions.keys()));
    expect(rollbackRisks(expansionSql)).toContain("constraint change");
  });

  it.each([
    ["DROP TABLE", "DROP TABLE IF EXISTS public.audit_events;"],
    ["DROP COLUMN", 'ALTER TABLE ONLY "public"."audit_events" ADD COLUMN extra text, DROP /* gap */ "action";'],
    ["ALTER COLUMN TYPE", "ALTER TABLE cdl_cases ALTER COLUMN sample SET DATA TYPE integer USING (sample::integer);"],
    ["RENAME", "ALTER TABLE cdl_cases RENAME TO renamed_cases;"],
    ["SET NOT NULL", "ALTER TABLE cdl_cases ALTER COLUMN sample SET NOT NULL;"],
    ["NOT NULL without default", "ALTER TABLE cdl_cases ADD COLUMN example text NOT NULL;"],
    ["NOT NULL without default", "ALTER TABLE cdl_cases ADD COLUMN example text NOT NULL DEFAULT NULL;"],
    ["constraint change", "ALTER TABLE audit_events ADD CHECK (action = 'create') NOT VALID;"],
    ["constraint change", "CREATE UNIQUE INDEX sample ON cdl_cases (updated_at);"],
    ["TRUNCATE", "TRUNCATE audit_events;"],
    ["DELETE", "WITH removed AS (DELETE FROM audit_events RETURNING *) SELECT * FROM removed;"],
    ["DELETE", "WITH doomed AS (SELECT id FROM audit_events) DELETE FROM audit_events WHERE id IN (SELECT id FROM doomed);"],
    ["UPDATE", "WITH selected AS (SELECT id FROM audit_events) UPDATE audit_events SET action = 'create' FROM selected;"],
    ["procedural SQL", "DO $$ BEGIN EXECUTE 'DROP TABLE audit_events'; END $$;"]
  ])("detects %s in a migration without an exception", (risk, statement) => {
    expect(rollbackRisks(statement)).toContain(risk);
  });

  it("allows additive SQL and ignores comments, identifiers and literals", () => {
    expect(rollbackRisks(`
      -- DROP TABLE cdl_cases;
      /* DELETE /* nested comment */ FROM audit_events; */
      ALTER TABLE cdl_cases
        ADD COLUMN "REFERENCES" text,
        ADD COLUMN sample text NOT NULL DEFAULT 'DROP COLUMN',
        ADD COLUMN example text DEFAULT $$TRUNCATE audit_events;$$;
      CREATE INDEX example_idx ON cdl_cases (example);
      CREATE TABLE extra (id integer PRIMARY KEY);
    `)).toEqual([]);
  });

  it("flags a narrowed CHECK and invalidates the reviewed exception", () => {
    const narrowed = expansionSql.replace("'update',", "").replace(/\r\n?/gu, "\n");
    expect(rollbackRisks(narrowed)).toContain("constraint change");
    expect(createHash("sha256").update(narrowed).digest("hex")).not.toBe(reviewedExceptions.get(auditExpansion));
  });
});
