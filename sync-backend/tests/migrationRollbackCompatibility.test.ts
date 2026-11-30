import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { tokenizeMigrationSql } from "../src/db/migrationSql";

const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");
const auditExpansion = "043_cdl_case_soft_restore_audit_action.sql";

// These historical statements already ran on the 001–042 rollback baseline.
// Pin constraints and CHECK replacements, foreign-key tables, unique indexes,
// trigger and procedural changes, the xid default, and retention/replay changes.
// Review any later exception against the rollback target before pinning it.
const reviewedExceptions = new Map<string, string>([
  ["002_audit_import_action.sql", "a2252e3935aa8b168013ccb5989f30a497d3e3664f4158222f6a952299c133b6"],
  ["003_import_sessions.sql", "32548e7228c09da06699d0884736d4f22d74dd79b80fdde885c9df6210ff5dba"],
  ["004_iphone_sync_audit_actions.sql", "a2252e3935aa8b168013ccb5989f30a497d3e3664f4158222f6a952299c133b6"],
  ["005_cdl_case_scalar_field_parity.sql", "0f33e1c80cc9b1371e78e6798c44c51c9165b13af43d386f49df79386fa301e4"],
  ["007_cdl_follow_up_hold_fields.sql", "70e4f74e827d22337138c979bb4de8ba5cfa8c887cf338171bc33af5b33be3b6"],
  ["011_doctor_contact_display_name.sql", "40aea5f4ba8cb05ddff3a67093957b3c382f9fb56c333ebde3f3357a47e7bc52"],
  ["015_lab_work_log_audit_actions.sql", "0506d39eb217acbc25c6e34bb6a7c3e290467b87d04f29bc4e077a57b3125988"],
  ["016_ai_case_extraction_audit_action.sql", "0506d39eb217acbc25c6e34bb6a7c3e290467b87d04f29bc4e077a57b3125988"],
  ["017_patient_task_item_web_write_audit_actions.sql", "b612d0621b342185efdd636b36435ef24da458755763b3fe0464fe7a8f95b341"],
  ["018_caseproof_accounts.sql", "49e89fa54f6d11ad486e6b44c575e9907cbeb029ef2574cbb3e25cfeea3f3a49"],
  ["019_caseproof_lab_directory.sql", "19cb960631166ad4a75ec477567bbb0b7abee6afe1ad1062bf0814743bb3f703"],
  ["020_caseproof_external_exchange_drafts.sql", "1735cb1eecebf87749bef8250e8c7ca7d057f75f50450a6cc3baf37f24875856"],
  ["021_cdl_partial_return_records.sql", "df2d476ae3e5788f59231849d269e8085f56a3891db578e6ec2324f273be0729"],
  ["022_caseproof_synthetic_trial_onboarding_progress.sql", "744c53911f4ad5930ae7e52e358f69b91853018c7367db7304d0a010ccf38bf2"],
  ["023_caseproof_synthetic_trial_case_summaries.sql", "8abf8b5d714da81933d04f7fd1d749efff5b9515e721ebb412e0229a9a9966f2"],
  ["024_caseproof_synthetic_trial_review_progress.sql", "60926dd74e8e34291543d6ff79909b1e69837636c2b906f877206ab5435a5b4f"],
  ["025_caseproof_synthetic_trial_report_back.sql", "a9bf7dcd0163b6e5fc0aebbafe4d9c2228c62b634aeb58e462a42932fdd25a08"],
  ["026_caseproof_synthetic_trial_invitations.sql", "7c44bdf31aa6e82e3a4b49793638850c3f331514138365be6d651a7ad0444185"],
  ["027_caseproof_synthetic_trial_handoff_rehearsals.sql", "086c4643bfc169549c219167b9df4193dd39f2496293a4c322d8136c8e6156e2"],
  ["028_iphone_dashboard_snapshot_v2.sql", "30ea5ef1e546d1fb21d7bdd83914fa9cf8f972fe116b067b967b314d09c6cd80"],
  ["029_caseproof_synthetic_trial_evaluation_receipts.sql", "3c89cddc68500140d21b37f8bf0db3d3c624e403ca5f461d7f6070ef2dde03f7"],
  ["030_caseproof_synthetic_trial_observations.sql", "aca0ba407b164fa79399d3ea66f07b89b1c308c4224a78555232b0520b583013"],
  ["031_caseproof_synthetic_trial_follow_up_retests.sql", "19472cf08bad262f7053c1b2d24560724d2e8e01e43e8c9ea5c4cb7bbb11b390"],
  ["032_caseproof_synthetic_trial_observation_context.sql", "0b7ebf4acf37961c86dc4b7d47043f9cf766f3656923ce4aff78849fdfefbd22"],
  ["033_caseproof_synthetic_trial_missing_information_resolutions.sql", "39021afe5f005e99fc0671f8169ea791c584dcf126e887883c37e7059f3bc746"],
  ["034_caseproof_synthetic_trial_production_hold_choices.sql", "beef4ab5db5d2862d9879842dfbebd9bb0001e236b10ea1b2bb85d7b9f4488aa"],
  ["035_bounded_improvement_system.sql", "0f53cc8e7c84a661f132d0a05ad2a46d87f6a2da8fa22049ab168971ed423063"],
  ["036_caseproof_synthetic_vision_facilitated_observations.sql", "acda4a8be2f3434152968ab74c39a83a20aee2bc87eeb05af78ec6b8f6ac71a8"],
  ["037_caseproof_account_membership_active_scope.sql", "363c0ee7c3ba903814f5f18fd890b650980e822cce9c443eed541ad4336bd9b5"],
  ["038_caseproof_synthetic_vision_asset_acceptance.sql", "9b12a0be1dbea5bf6474abdeb820c6de5c4c80b8a409bbe7c6386ae64e35311f"],
  ["039_cdl_case_sync_changed_at.sql", "2f149c0abbccc4c48f95f255493b6643465d5202f73f0fd2f74f0de71387ad94"],
  ["041_improvement_event_receipt_retention.sql", "baed85386073b160c20c6daf6fb3e050dab72f66b77f115419e3e7b61b1f365b"],
  ["042_improvement_event_replay_keys.sql", "f95cfaeafb538322f154e382ac7cb0a26ed2cfecd2fa741b1516d991fbc195f3"],
  // 043 replaces the audit CHECK with a superset of the actions the old API writes.
  // migrationAuditActions.test.ts verifies the allowed actions.
  [auditExpansion, "6228bd40ca7dfc40e4bac155b006a73ea46de89884794bc7ff9fed12ecec01e9"],
  // 044 seeds a new relation and enforces append-only history with a trigger on that relation.
  // The scanner deliberately review-gates DML and triggers. Older code uses neither object.
  ["044_sync_feed_epoch.sql", "1a2c6f7717a071b918fc6dddcbc4667ef6864964fd7cfc2d7ed0242c5efa4a3c"],
  // 048 stamps only the feed xid on updates, including those from 7ce4d0bd.
  // It preserves existing feed positions and the 039 insert default.
  ["048_cdl_case_sync_xid_update_trigger.sql", "5644b26b55e617f1ef3ce4b3a42f8c8493b64e700bccf3ba974ef081a07d6c00"],
  // 049 creates a new table and expands the audit CHECK without removing old actions.
  ["049_clinic_settings.sql", "78da95a558599cc547507f9b577b3ca37afbe1cc2404afc676019626514f8050"],
  // 050 only expands the audit CHECK, retaining all actions used by earlier binaries.
  ["050_device_record_push_audit_actions.sql", "519aceb675fa07485dbd731bdf61879e5c034255a1a9b153fc29fe6bf443920a"],
  // 051 adds nullable contact fields and stamps legacy writes without changing the legacy column contract.
  ["051_doctor_contact_authority.sql", "b7496163f4ebf7f5e25a34dfb2717913afb18f385c38365c61a1982053dcb596"],
  // 052 adds a relation with an optional contact FK and expands the audit CHECK.
  // Earlier binaries retain all audit actions and can still edit or delete contacts.
  ["052_clinic_staff_links.sql", "03cfd571d12cfeb8b934910c17b4516c0a7482f8b5d05a9e57ec0bdfbb4b3f06"],
  // 053 adds private admission accounting and retains all prior audit actions.
  ["053_iphone_archive_admissions.sql", "39bfa138fc334f0d48be95e3c2b37db13dc627460220c80719966ec6c8cbea86"]
]);

const name = String.raw`(?:[\p{L}_][\p{L}\p{N}_$]*|<identifier>)`;
const qualifiedName = String.raw`${name}(?: \. ${name})*`;
const scalarType = [
  "TEXT", "BOOL(?:EAN)?", "SMALLINT", "INTEGER", "INT", "BIGINT", "REAL", "DOUBLE PRECISION",
  "UUID", "JSONB?", "DATE", "TIMESTAMPTZ", "TIMESTAMP(?: (?:WITH|WITHOUT) TIME ZONE)?", "BYTEA", "XID8",
  String.raw`(?:VARCHAR|CHARACTER VARYING|CHAR|CHARACTER)(?: \( \d+ \))?`,
  String.raw`(?:NUMERIC|DECIMAL)(?: \( \d+(?: , \d+)? \))?`
].join("|");
const builtinType = String.raw`(?:${scalarType})(?: \[ \])*`;
const number = String.raw`(?:[+-] )?(?:\d+(?: \. \d*)?|\. \d+)`;
const cast = String.raw`(?: : : ${builtinType})?`;
const literal = String.raw`(?:<literal>|TRUE|FALSE|${number})`;
const nonNullConstant = String.raw`(?:${literal}|\( ${literal}${cast} \))${cast}`;
const columnDefinition = String.raw`ADD (?:COLUMN )?(?:IF NOT EXISTS )?${name} ${builtinType}`;
const nullableColumn = String.raw`${columnDefinition}(?: NULL)?(?: DEFAULT (?:${nonNullConstant}|NULL${cast}))?`;
const requiredColumn = String.raw`${columnDefinition}(?: NOT NULL DEFAULT ${nonNullConstant}| DEFAULT ${nonNullConstant} NOT NULL)`;
const addColumn = String.raw`(?:${nullableColumn}|${requiredColumn})`;
const addColumns = new RegExp(String.raw`^${addColumn}(?: , ${addColumn})*$`, "u");
const alterTable = new RegExp(String.raw`^ALTER TABLE (?:IF EXISTS )?(?:ONLY )?${qualifiedName}(?: \*)? `, "u");
const createTable = new RegExp(String.raw`^CREATE TABLE (?:IF NOT EXISTS )?${qualifiedName}$`, "u");

// Simple btree keys and predicates, plus the existing xid feed expression.
// Other index expressions can run code on existing rows and on future writes.
const indexKey = String.raw`(?:${name}|\( COALESCE \( SYNC_XID , <literal> : : XID8 \) \))(?: (?:ASC|DESC))?(?: NULLS (?:FIRST|LAST))?`;
const predicate = String.raw`${name} (?:IS (?:NOT )?NULL|(?:=|< >) ${nonNullConstant})`;
const createIndex = new RegExp(
  String.raw`^CREATE INDEX (?:CONCURRENTLY )?(?:IF NOT EXISTS )?(?:${name} )?ON ${qualifiedName}` +
  String.raw`(?: USING BTREE)? \( ${indexKey}(?: , ${indexKey})* \)(?: WHERE ${predicate}(?: AND ${predicate})*)?$`,
  "u"
);

const additiveStatements = [
  createIndex,
  new RegExp(String.raw`^ALTER TYPE ${qualifiedName} ADD VALUE (?:IF NOT EXISTS )?<literal>(?: (?:BEFORE|AFTER) <literal>)?$`, "u"),
  new RegExp(String.raw`^COMMENT ON (?:TABLE|COLUMN|INDEX|TYPE|VIEW|SCHEMA|SEQUENCE) ${qualifiedName} IS (?:<literal>|NULL)$`, "u"),
  /^(?:BEGIN|COMMIT)(?: WORK| TRANSACTION)?$/u,
  new RegExp(String.raw`^SET LOCAL (?:LOCK_TIMEOUT|STATEMENT_TIMEOUT|IDLE_IN_TRANSACTION_SESSION_TIMEOUT) (?:=|TO) (?:<literal>|${number})$`, "u")
];

function topLevelTokens(statement: string[]): string[] | undefined {
  let depth = 0;
  const tokens: string[] = [];
  for (const token of statement) {
    if (token === ")") depth--;
    if (depth < 0) return undefined;
    if (depth === 0) tokens.push(token);
    if (token === "(") depth++;
  }
  return depth === 0 ? tokens : undefined;
}

function isAdditive(statement: string[]): boolean {
  if (statement.includes("CASCADE")) return false;

  const sql = statement.join(" ");
  if (additiveStatements.some((pattern) => pattern.test(sql))) return true;

  const table = alterTable.exec(sql);
  if (table) return addColumns.test(sql.slice(table[0].length));

  // A standalone table definition adds a relation. CTAS, inheritance and
  // partitions go through review, as do foreign keys that can affect old writes.
  const outer = topLevelTokens(statement)?.join(" ");
  return outer?.endsWith(" ( )") === true &&
    createTable.test(outer.slice(0, -4)) &&
    !statement.includes("REFERENCES");
}

function rollbackRisks(sql: string): string[] {
  const statements = tokenizeMigrationSql(sql);
  if (!statements) return ["unrecognized SQL quoting"];
  return statements
    .filter((statement) => !isAdditive(statement))
    .map((statement) => statement.slice(0, 8).join(" "));
}

function normalizedSql(sql: string): string {
  return sql.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
}

function checksum(sql: string): string {
  return createHash("sha256").update(normalizedSql(sql)).digest("hex");
}

describe("migration rollback compatibility", () => {
  const expansionSql = readFileSync(resolve(migrationsDir, auditExpansion), "utf8");

  it("requires exact-content review for every migration outside the additive allowlist", () => {
    const flaggedFiles = new Map<string, string>();
    for (const name of readdirSync(migrationsDir).filter((name) => name.endsWith(".sql"))) {
      const sql = normalizedSql(readFileSync(resolve(migrationsDir, name), "utf8"));
      const risks = rollbackRisks(sql);
      if (!risks.length) continue;
      const actual = checksum(sql);
      expect(actual, `${name} requires review: ${risks.join("; ")}`).toBe(reviewedExceptions.get(name));
      flaggedFiles.set(name, actual);
    }
    expect(flaggedFiles).toEqual(reviewedExceptions);
  });

  it.each([
    "DROP TABLE IF EXISTS public.fictional_cases;",
    "DROP FOREIGN TABLE fictional_cases;",
    "DROP INDEX fictional_cases_idx;",
    "DROP VIEW fictional_cases;",
    "DROP MATERIALIZED VIEW fictional_cases;",
    "DROP FUNCTION fictional_function() CASCADE;",
    "DROP PROCEDURE fictional_procedure();",
    "DROP TYPE fictional_status CASCADE;",
    "DROP DOMAIN fictional_domain;",
    "DROP SCHEMA fictional_schema CASCADE;",
    "DROP SEQUENCE fictional_id_seq;",
    "DROP TRIGGER fictional_trigger ON fictional_cases;",
    "DROP RULE fictional_rule ON fictional_cases;",
    "DROP POLICY fictional_policy ON fictional_cases;",
    "DROP EXTENSION fictional_extension CASCADE;",
    "CREATE TABLE example (id uuid REFERENCES fictional_cases(id) ON DELETE CASCADE);",
    "CREATE TABLE example (id uuid REFERENCES fictional_cases(id));",
    "CREATE TABLE example (id) AS (SELECT fictional_function());",
    "CREATE TABLE example PARTITION OF fictional_cases DEFAULT;",
    "CREATE TABLE example (id uuid) INHERITS (fictional_cases);",
    'ALTER TABLE ONLY "public"."fictional_cases" ADD COLUMN extra text, DROP /* gap */ "field";',
    "ALTER TABLE fictional_cases ALTER COLUMN field SET DATA TYPE integer USING (field::integer);",
    "ALTER TABLE fictional_cases RENAME TO renamed_cases;",
    "ALTER TABLE fictional_cases SET SCHEMA archive;",
    "ALTER TABLE fictional_cases ALTER COLUMN field SET NOT NULL;",
    "ALTER TABLE fictional_cases ALTER COLUMN field DROP DEFAULT;",
    "ALTER TABLE fictional_cases ALTER COLUMN field DROP IDENTITY;",
    "ALTER TABLE fictional_cases ADD COLUMN field text NOT NULL;",
    "ALTER TABLE fictional_cases ADD COLUMN field text NOT NULL DEFAULT NULL;",
    "ALTER TABLE fictional_cases ADD COLUMN field text NOT NULL DEFAULT (NULL::text);",
    "ALTER TABLE fictional_cases ADD COLUMN field text DEFAULT fictional_function();",
    "ALTER TABLE fictional_cases ADD COLUMN field text DEFAULT 'x' || fictional_function();",
    "ALTER TABLE fictional_cases ADD COLUMN field text GENERATED ALWAYS AS (fictional_function()) STORED;",
    "ALTER TABLE fictional_cases ADD COLUMN field fictional_domain;",
    "ALTER TABLE fictional_cases ADD CHECK (action = 'create') NOT VALID;",
    "ALTER TABLE fictional_cases ENABLE ROW LEVEL SECURITY;",
    "ALTER TABLE fictional_cases FORCE ROW LEVEL SECURITY;",
    "CREATE UNIQUE INDEX example ON fictional_cases (updated_at);",
    "CREATE INDEX example ON fictional_cases (fictional_function(field));",
    "CREATE INDEX example ON fictional_cases (field) WHERE fictional_function(field);",
    "TRUNCATE fictional_cases;",
    "DELETE FROM fictional_cases;",
    "UPDATE fictional_cases SET field = 'example';",
    "INSERT INTO fictional_cases VALUES (1);",
    "INSERT INTO fictional_cases VALUES (1) ON CONFLICT (id) DO UPDATE SET id = 2;",
    "MERGE INTO fictional_cases c USING fictional_updates u ON c.id = u.id WHEN MATCHED THEN UPDATE SET field = u.field;",
    "EXPLAIN (ANALYZE TRUE) DELETE FROM fictional_cases;",
    "EXPLAIN ANALYZE DELETE FROM fictional_cases;",
    "WITH removed AS (DELETE FROM fictional_cases RETURNING *) SELECT * FROM removed;",
    "WITH selected AS (SELECT id FROM fictional_updates) UPDATE fictional_cases SET field = 'example' FROM selected;",
    "DO $$ BEGIN PERFORM fictional_function(); END $$;",
    "CALL fictional_procedure();",
    "EXECUTE fictional_statement;",
    "SELECT fictional_function();",
    "CREATE FUNCTION fictional_function() RETURNS void LANGUAGE SQL AS $$ SELECT NULL; $$;",
    "CREATE OR REPLACE FUNCTION fictional_function() RETURNS void LANGUAGE SQL AS $$ SELECT NULL; $$;",
    "CREATE OR REPLACE TRIGGER fictional_trigger BEFORE INSERT ON fictional_cases FOR EACH ROW EXECUTE FUNCTION fictional_function();",
    "CREATE OR REPLACE RULE fictional_rule AS ON INSERT TO fictional_cases DO INSTEAD NOTHING;",
    "CREATE POLICY fictional_policy ON fictional_cases USING (false);",
    "CREATE OR REPLACE POLICY fictional_policy ON fictional_cases USING (false);",
    "ALTER POLICY fictional_policy ON fictional_cases USING (false);",
    "ALTER DOMAIN fictional_domain ADD CHECK (VALUE <> 'example');",
    "REVOKE INSERT ON fictional_cases FROM fictional_writer;",
    "SET LOCAL session_replication_role = replica;",
    "COMMENT ON TABLE fictional_cases IS 'unterminated;"
  ])("requires review for %s", (statement) => {
    expect(rollbackRisks(statement)).not.toHaveLength(0);
  });

  it("allows additive shapes and ignores comments, identifiers and literals", () => {
    expect(rollbackRisks(`
      -- DROP TABLE fictional_cases;
      /* DELETE /* nested comment */ FROM fictional_cases; */
      BEGIN;
      SET LOCAL lock_timeout = '5s';
      SET LOCAL statement_timeout TO 12000;
      ALTER TABLE ONLY "public"."fictional_cases"
        ADD COLUMN "REFERENCES" text NULL,
        ADD COLUMN sample text NOT NULL DEFAULT 'DROP COLUMN',
        ADD COLUMN example text DEFAULT $$TRUNCATE fictional_cases;$$,
        ADD COLUMN extra jsonb DEFAULT '{}'::jsonb NOT NULL,
        ADD COLUMN price numeric(6, 2) NOT NULL DEFAULT (-1.25),
        ADD COLUMN note varchar(160);
      ALTER TYPE public.fictional_status ADD VALUE IF NOT EXISTS 'CASCADE' AFTER 'open';
      CREATE INDEX CONCURRENTLY IF NOT EXISTS example_idx
        ON public.fictional_cases (example DESC, id) WHERE deleted_at IS NULL;
      CREATE INDEX CONCURRENTLY IF NOT EXISTS xid_idx ON fictional_cases ((COALESCE(sync_xid, '0'::xid8)) DESC, stable_id DESC) WHERE deleted_at IS NULL;
      CREATE TABLE IF NOT EXISTS public.extra (id integer PRIMARY KEY, name text CHECK (length(name) <= 40));
      COMMENT ON COLUMN public.extra.name IS 'DROP INDEX';
      COMMIT;
    `)).toEqual([]);
  });

  it("flags a narrowed CHECK and invalidates the reviewed exception", () => {
    const narrowed = expansionSql.replace("'update',", "");
    expect(rollbackRisks(narrowed)).not.toHaveLength(0);
    expect(checksum(narrowed)).not.toBe(reviewedExceptions.get(auditExpansion));
  });
});
