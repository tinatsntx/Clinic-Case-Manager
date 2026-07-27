import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const migrationPath = "sync-backend/src/db/migrations/019_caseproof_lab_directory.sql";
const boundaryDocPath = "docs/caseproof-lab-directory-schema-boundary-hardening.md";
const storeApprovalPhrase = "Approved: implement the read-only CaseProof Postgres lab directory store.";

const allowedColumns = [
  "id",
  "created_by_account_id",
  "entry_kind",
  "display_name",
  "connection_status",
  "caseproof_verification_status",
  "owning_account_id",
  "linked_caseproof_account_id",
  "synthetic",
  "created_at",
  "updated_at",
  "deleted_at"
];

const excludedSchemaTokens = [
  "patient_name",
  "full_patient_name",
  "patient_identifier",
  "patient_id",
  "date_of_birth",
  "dob",
  "ssn",
  "phone",
  "email",
  "physical_address",
  "address",
  "notes",
  "clinical_notes",
  "raw_ocr",
  "ocr_text",
  "image_base64",
  "file_bytes",
  "blob",
  "payload",
  "metadata_json",
  "public_link",
  "public_link_token",
  "access_token",
  "refresh_token",
  "password",
  "ai_prompt",
  "ai_response",
  "case_packet",
  "missing_info",
  "draft",
  "routing_decision",
  "attachment",
  "feature_flag",
  "route"
];

const runtimeTokens = [
  "caseproofPostgresLabDirectoryStore",
  "caseProofPostgresLabDirectoryStore",
  "PostgresCaseProofLabDirectoryStore",
  "PostgresLabDirectoryStore",
  "LabDirectoryStore",
  "labDirectoryStore",
  "/v1/caseproof/lab-directory",
  "caseProofLabDirectoryApi",
  "registerCaseProofLabDirectory",
  "listCaseProofLabDirectoryEntries",
  "getCaseProofLabDirectoryEntry",
  "Settings -> CaseProof lab directory",
  "labDirectoryEntries",
  "caseProofLabDirectoryEnabled"
];

type Offender = Readonly<{
  relativePath: string;
  token: string;
}>;

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx", ".mjs", ".js"]): string[] {
  const root = pathFor(relativeDir);
  const files: string[] = [];

  function visit(dir: string): void {
    for (const entry of readdirSync(dir).sort()) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        visit(fullPath);
      } else if (extensions.some((extension) => entry.endsWith(extension))) {
        files.push(relativeRepoPath(fullPath));
      }
    }
  }

  if (existsSync(root)) {
    visit(root);
  }

  return files;
}

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function createTableBody(sql: string, tableName: string): string {
  const match = new RegExp(`CREATE TABLE IF NOT EXISTS ${tableName} \\((?<body>[\\s\\S]*?)\\n\\);`, "u").exec(sql);
  expect(match?.groups?.body, `CREATE TABLE body for ${tableName}`).toBeTruthy();
  return match?.groups?.body ?? "";
}

function tableColumnNames(body: string): string[] {
  return body
    .split(/\r?\n/u)
    .map((line) => line.trim().replace(/,$/u, ""))
    .filter((line) => !/^(CONSTRAINT|FOREIGN|REFERENCES|ON|CHECK|\)|OR\b|AND\b)\b/u.test(line))
    .filter((line) => /^[a-z_]+\s+(?:uuid|text|boolean|timestamptz)\b/iu.test(line))
    .map((line) => line.split(/\s+/u)[0]);
}

function sqlStatements(sql: string): string[] {
  return sql
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

function findTokenUses(files: string[], tokens: string[]): Offender[] {
  const offenders: Offender[] = [];

  for (const relativePath of Array.from(new Set(files)).sort()) {
    const source = readRepoFile(relativePath);
    for (const token of tokens) {
      if (source.includes(token)) {
        offenders.push({ relativePath, token });
      }
    }
  }

  return offenders.sort((left, right) =>
    `${left.relativePath}:${left.token}`.localeCompare(`${right.relativePath}:${right.token}`)
  );
}

function runtimeFilesForLabDirectory(): string[] {
  const webRuntimeFiles = sourceFilesUnder("web/src").filter((relativePath) => !relativePath.startsWith("web/src/test/"));

  return [
    ...sourceFilesUnder("sync-backend/src"),
    ...sourceFilesUnder("sync-backend/scripts"),
    ...sourceFilesUnder("scripts"),
    ...webRuntimeFiles,
    ...existingFiles(["sync-backend/.env.example"])
  ].sort();
}

describe("CaseProof lab-directory schema boundary hardening", () => {
  it("keeps the migration schema-only with one table and metadata indexes", () => {
    const sql = readRepoFile(migrationPath);
    const statements = sqlStatements(sql);

    expect(statements).toHaveLength(6);
    expect(statements[0]).toMatch(/^CREATE TABLE IF NOT EXISTS caseproof_lab_directory_entries \(/u);
    for (const statement of statements.slice(1)) {
      expect(statement).toMatch(
        /^CREATE INDEX IF NOT EXISTS caseproof_lab_directory_entries_[a-z_]+_idx\s+ON caseproof_lab_directory_entries\b/u
      );
    }
    expect(sql).not.toMatch(/^\s*(?:INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|GRANT|REVOKE)\b/imu);
    expect(sql).not.toMatch(/\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|TRIGGER|POLICY|VIEW|MATERIALIZED\s+VIEW|EXTENSION|ROLE|DATABASE|SCHEMA)\b/iu);
    expect(sql).not.toMatch(/\b(?:ENABLE|DISABLE)\s+ROW\s+LEVEL\s+SECURITY\b/iu);
    expect(sql).not.toMatch(/\b(?:COMMENT\s+ON|NOTIFY|LISTEN|DEFAULT)\b/iu);
  });

  it("targets only the lab-directory table and CaseProof account references", () => {
    const sql = readRepoFile(migrationPath);
    const createdTables = Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/gu)).map((match) => match[1]);
    const indexedTables = Array.from(sql.matchAll(/ON\s+(caseproof_[a-z_]+)/gu)).map((match) => match[1]);
    const referencedTables = Array.from(sql.matchAll(/REFERENCES\s+([a-z_]+)/gu)).map((match) => match[1]);

    expect(createdTables).toEqual(["caseproof_lab_directory_entries"]);
    expect(indexedTables.every((table) => table === "caseproof_lab_directory_entries")).toBe(true);
    expect(referencedTables).toEqual(["caseproof_accounts", "caseproof_accounts", "caseproof_accounts"]);
    for (const forbiddenTable of [
      "caseproof_case_packets",
      "caseproof_missing_info_drafts",
      "caseproof_routing_decisions",
      "caseproof_attachments",
      "caseproof_ai_reviews",
      "caseproof_public_links"
    ]) {
      expect(sql).not.toContain(forbiddenTable);
    }
  });

  it("pins the metadata-only columns and excludes PHI, payload, route, flag, and lab-exchange fields", () => {
    const sql = readRepoFile(migrationPath);
    const body = createTableBody(sql, "caseproof_lab_directory_entries");
    const columns = tableColumnNames(body);
    const lowerSql = sql.toLowerCase();

    expect(columns).toEqual(allowedColumns);
    for (const token of excludedSchemaTokens) {
      expect(lowerSql.includes(token), token).toBe(false);
    }
  });

  it("keeps table references inactive while limiting route and app references to the approved backend boundary", () => {
    const allowedTableReferences = new Set([
      migrationPath,
      "scripts/web-sync-db-restore-drill.mjs",
      "scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs",
      "scripts/web-sync-caseproof-synthetic-staging-rollback.mjs",
      "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts",
      "sync-backend/src/platform/caseProofPostgresSyntheticTrialWorkspaceStore.ts"
    ]);
    const runtimeFiles = runtimeFilesForLabDirectory();
    const filesToScanForTableUse = runtimeFiles.filter((relativePath) => !allowedTableReferences.has(relativePath));
    const configAndGateFiles = existingFiles([
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]);
    const runtimeImplementationFiles = runtimeFiles.filter(
      (relativePath) =>
        relativePath !== migrationPath &&
        relativePath !== "sync-backend/src/app.ts" &&
        relativePath !== "sync-backend/src/routes/caseProofLabDirectory.ts" &&
        ![
          "scripts/web-sync-caseproof-synthetic-staging-smoke.mjs",
          "sync-backend/src/platform/labDirectory.ts",
          "sync-backend/src/platform/labDirectoryApiDto.ts",
          "sync-backend/src/platform/labDirectoryApiPolicy.ts",
          "sync-backend/src/platform/labDirectoryPersistenceContract.ts",
          "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts",
          "web/src/App.tsx",
          "web/src/api/client.ts",
          "web/src/domain/caseProofSyntheticTrialHandoffRehearsal.ts",
          "web/src/pages/DashboardPage.tsx",
          "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
          "web/src/pages/caseproof/CaseProofTypes.ts",
          "web/src/pages/SettingsPage.tsx",
          "web/src/types.ts"
        ].includes(relativePath)
    );
    const implementationTokens = runtimeTokens.filter(
      (token) => token !== "caseProofLabDirectoryEnabled"
    );

    expect(findTokenUses(filesToScanForTableUse, ["caseproof_lab_directory_entries"])).toEqual([]);
    expect(findTokenUses(configAndGateFiles, ["CASEPROOF_LAB_DIRECTORY_ENABLED", "caseProofLabDirectoryEnabled"])).toEqual([
      { relativePath: "scripts/web-sync-phi-production-gate.mjs", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "scripts/web-sync-production-preflight.mjs", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "sync-backend/.env.example", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "sync-backend/src/config.ts", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "sync-backend/src/config.ts", token: "caseProofLabDirectoryEnabled" }
    ]);
    expect(findTokenUses(runtimeImplementationFiles, implementationTokens)).toEqual([]);
  });

  it("documents the schema-only, metadata-only, table-route-inactive, non-PHI boundary", () => {
    expect(existsSync(pathFor(boundaryDocPath))).toBe(true);

    const doc = readRepoFile(boundaryDocPath);
    const handoff = readRepoFile("docs/caseproof-lab-directory-implementation-handoff.md");
    const importBoundary = readRepoFile("docs/caseproof-lab-directory-import-boundary.md");
    const matrix = readRepoFile("docs/caseproof-lab-directory-implementation-dependency-matrix.md");

    for (const phrase of [
      "schema-only",
      "metadata-only",
      "table-route-inactive",
      "non-PHI",
      "019_caseproof_lab_directory.sql",
      "caseproof_lab_directory_entries",
      storeApprovalPhrase,
      "web-display approval phrase recorded in `docs/caseproof-lab-directory-implementation-handoff.md` has been used",
      "approved read-only Settings display/client",
      "exact synthetic smoke-check phrase recorded in `docs/caseproof-lab-directory-acceptance-smoke-plan.md`",
      "No additional runtime route, web client, UI, write path, seed path, production flag enablement, or PHI behavior is approved by this hardening."
    ]) {
      expect(doc.includes(phrase), phrase).toBe(true);
    }
    expect(doc).not.toContain("The next owner-gated implementation remains blocked until Tina gives the exact web-display phrase");
    expect(handoff).toContain(boundaryDocPath);
    expect(importBoundary).toContain(boundaryDocPath);
    expect(matrix).toContain(boundaryDocPath);
  });

  it("reports static guard failures with only offending paths and matched tokens", () => {
    const offenders = findTokenUses(["sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts"], [
      "caseproofLabDirectorySchemaBoundary"
    ]);

    expect(offenders).toEqual([
      {
        relativePath: "sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts",
        token: "caseproofLabDirectorySchemaBoundary"
      }
    ]);
    expect(Object.keys(offenders[0] ?? {}).sort()).toEqual(["relativePath", "token"]);
    expect(JSON.stringify(offenders[0])).not.toContain("source");
  });

  it("keeps this schema-boundary guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
