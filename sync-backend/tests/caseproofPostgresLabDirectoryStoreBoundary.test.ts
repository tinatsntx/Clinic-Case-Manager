import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const storePath = "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts";

const expectedColumns = [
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

const deniedWriteMethodPatterns = [
  { label: "create method", pattern: /\bcreate[A-Za-z0-9_]*\s*\(/u },
  { label: "insert method", pattern: /\binsert[A-Za-z0-9_]*\s*\(/u },
  { label: "update method", pattern: /\bupdate[A-Za-z0-9_]*\s*\(/u },
  { label: "delete method", pattern: /\bdelete[A-Za-z0-9_]*\s*\(/u },
  { label: "archive method", pattern: /\barchive[A-Za-z0-9_]*\s*\(/u },
  { label: "softDelete method", pattern: /\bsoftDelete[A-Za-z0-9_]*\s*\(/u },
  { label: "upsert method", pattern: /\bupsert[A-Za-z0-9_]*\s*\(/u }
];

const deniedWriteSqlPatterns = [
  { label: "INSERT INTO", pattern: /\bINSERT\s+INTO\b/iu },
  { label: "UPDATE", pattern: /\bUPDATE\b/iu },
  { label: "DELETE FROM", pattern: /\bDELETE\s+FROM\b/iu },
  { label: "UPSERT", pattern: /\bUPSERT\b/iu },
  { label: "ON CONFLICT", pattern: /\bON\s+CONFLICT\b/iu },
  { label: "CREATE TABLE", pattern: /\bCREATE\s+TABLE\b/iu },
  { label: "ALTER TABLE", pattern: /\bALTER\s+TABLE\b/iu },
  { label: "DROP TABLE", pattern: /\bDROP\s+TABLE\b/iu },
  { label: "TRUNCATE TABLE", pattern: /\bTRUNCATE\s+TABLE\b/iu }
];

const deniedRuntimeTokens = [
  "caseProofPostgresLabDirectoryStore",
  "PostgresCaseProofLabDirectoryStore",
  "CaseProofLabDirectoryStoreQueryClient",
  "caseproof_lab_directory_entries"
];

const deniedRouteTokens = [
  "GET /v1/caseproof/lab-directory",
  "GET /v1/caseproof/lab-directory/:entryId",
  "/v1/caseproof/lab-directory",
  "registerCaseProofLabDirectory",
  "listCaseProofLabDirectoryEntries",
  "Settings -> CaseProof lab directory"
];

const deniedCaseProofTables = [
  "caseproof_case_packets",
  "caseproof_case_packet_requirements",
  "caseproof_missing_info_drafts",
  "caseproof_routing_decisions"
];

type Offender = Readonly<{
  relativePath: string;
  token: string;
}>;

type StaticPattern = Readonly<{
  label: string;
  pattern: RegExp;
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

function appRouteServiceDbAndWebFiles(): string[] {
  return [
    ...existingFiles([
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/db/postgres.ts",
      "sync-backend/src/db/types.ts"
    ]),
    ...sourceFilesUnder("sync-backend/src/routes"),
    ...sourceFilesUnder("sync-backend/src/services"),
    ...sourceFilesUnder("web/src").filter((relativePath) => !relativePath.startsWith("web/src/test/"))
  ].sort();
}

function runtimeRouteSurfaceFiles(): string[] {
  return [
    ...sourceFilesUnder("Sources", [".swift"]),
    ...sourceFilesUnder("Supporting", [".swift", ".plist", ".json", ".yml", ".yaml"]),
    ...sourceFilesUnder("sync-backend/src"),
    ...sourceFilesUnder("sync-backend/scripts"),
    ...sourceFilesUnder("scripts"),
    ...sourceFilesUnder("web/src").filter((relativePath) => !relativePath.startsWith("web/src/test/"))
  ]
    .filter((relativePath) => !relativePath.includes("/tests/"))
    .filter((relativePath) => !relativePath.endsWith(".test.ts"))
    .filter((relativePath) => !relativePath.endsWith(".test.tsx"))
    .sort();
}

function findTokenUses(files: string[], tokens: string[]): Offender[] {
  return files.flatMap((relativePath) => {
    const source = readRepoFile(relativePath);
    return tokens
      .filter((token) => source.includes(token))
      .map((token) => ({ relativePath, token }));
  }).sort((left, right) =>
    `${left.relativePath}:${left.token}`.localeCompare(`${right.relativePath}:${right.token}`)
  );
}

function findPatternUses(relativePath: string, patterns: StaticPattern[]): Offender[] {
  const source = readRepoFile(relativePath);
  return patterns
    .filter(({ pattern }) => pattern.test(source))
    .map(({ label }) => ({ relativePath, token: label }));
}

function storeColumnList(): string[] {
  const source = readRepoFile(storePath);
  const match = source.match(/const\s+LAB_DIRECTORY_COLUMNS\s*=\s*\[([\s\S]*?)\]\.join\(", "\)/u);
  if (!match?.[1]) {
    throw new Error(`${storePath} missing LAB_DIRECTORY_COLUMNS`);
  }
  return Array.from(match[1].matchAll(/"([^"]+)"/gu)).map((columnMatch) => columnMatch[1]);
}

describe("CaseProof Postgres lab directory store boundary", () => {
  it("keeps the approved store wired only through app and the read-only route", () => {
    expect(existsSync(pathFor(storePath))).toBe(true);

    expect(findTokenUses(appRouteServiceDbAndWebFiles(), deniedRuntimeTokens)).toEqual([
      { relativePath: "sync-backend/src/app.ts", token: "caseProofPostgresLabDirectoryStore" },
      { relativePath: "sync-backend/src/app.ts", token: "PostgresCaseProofLabDirectoryStore" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "caseProofPostgresLabDirectoryStore" }
    ]);
    expect(findTokenUses(runtimeRouteSurfaceFiles(), deniedRouteTokens)).toEqual([
      {
        relativePath: "scripts/web-sync-caseproof-synthetic-staging-smoke.mjs",
        token: "/v1/caseproof/lab-directory"
      },
      { relativePath: "sync-backend/src/app.ts", token: "registerCaseProofLabDirectory" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "/v1/caseproof/lab-directory" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "registerCaseProofLabDirectory" },
      { relativePath: "web/src/api/client.ts", token: "/v1/caseproof/lab-directory" },
      { relativePath: "web/src/api/client.ts", token: "listCaseProofLabDirectoryEntries" },
      { relativePath: "web/src/App.tsx", token: "listCaseProofLabDirectoryEntries" }
    ]);
  });

  it("keeps the store read-only and limited to the approved lab-directory table", () => {
    const storeSource = readRepoFile(storePath);
    const referencedCaseProofTables = Array.from(
      new Set(
        Array.from(storeSource.matchAll(/\b(?:FROM|JOIN)\s+(caseproof_[a-z0-9_]+)\b/giu))
          .map((match) => match[1])
      )
    ).sort();

    expect(findPatternUses(storePath, deniedWriteMethodPatterns)).toEqual([]);
    expect(findPatternUses(storePath, deniedWriteSqlPatterns)).toEqual([]);
    expect(storeSource).not.toMatch(/SELECT\s+\*/iu);
    expect(referencedCaseProofTables).toEqual(["caseproof_lab_directory_entries"]);
    expect(findTokenUses([storePath], deniedCaseProofTables)).toEqual([]);
  });

  it("keeps the store on explicit metadata columns and account-bound predicates", () => {
    const storeSource = readRepoFile(storePath);

    expect(storeColumnList()).toEqual(expectedColumns);
    expect(storeSource).toContain("SELECT ${LAB_DIRECTORY_COLUMNS}");
    expect(storeSource).toContain("created_by_account_id = $1");
    expect(storeSource).toContain("AND id = $2");
    expect(storeSource).toContain("deleted_at IS NULL");
    expect(storeSource).not.toMatch(/\bWHERE\s+id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\blinked_caseproof_account_id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\bowning_account_id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\bdisplay_name\s*=\s*\$/iu);
    expect(storeSource).not.toMatch(/\bcreated_by_account_id\s*=\s*\$1[\s\S]{0,120}\bOR\b/iu);
  });

  it("keeps the disabled lab-directory flag limited to approved read routes and production-disabled", () => {
    const configSource = readRepoFile("sync-backend/src/config.ts");
    const productionPreflightSource = readRepoFile("scripts/web-sync-production-preflight.mjs");
    const phiGateSource = readRepoFile("scripts/web-sync-phi-production-gate.mjs");
    const runtimeFiles = appRouteServiceDbAndWebFiles();
    const nonLabDirectoryRouteSources = runtimeFiles
      .filter(
        (relativePath) =>
          relativePath !== "sync-backend/src/app.ts" &&
          relativePath !== "sync-backend/src/routes/caseProofLabDirectory.ts" &&
          relativePath !== "sync-backend/src/routes/caseProofRuntimePosture.ts" &&
          relativePath !== "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts" &&
          relativePath !== "web/src/api/client.ts"
      )
      .map(readRepoFile)
      .join("\n");
    const runtimeSources = runtimeFiles.map(readRepoFile).join("\n");

    expect(configSource).toMatch(
      /const\s+caseProofLabDirectoryEnabled\s*=\s*boolEnv\(env\.CASEPROOF_LAB_DIRECTORY_ENABLED,\s*false\)/u
    );
    expect(configSource).toMatch(/caseProofLabDirectoryEnabled:\s*false/u);
    expect(productionPreflightSource).toContain("Set CASEPROOF_LAB_DIRECTORY_ENABLED=false");
    expect(phiGateSource).toContain("Set CASEPROOF_LAB_DIRECTORY_ENABLED=false");
    expect(nonLabDirectoryRouteSources).not.toMatch(/caseProofLabDirectoryEnabled/u);
    expect(runtimeSources).not.toMatch(/CASEPROOF_LAB_DIRECTORY_ENABLED\s*=\s*true/iu);
    expect(nonLabDirectoryRouteSources).not.toMatch(/\/v1\/caseproof\/lab-directory/iu);
  });

  it("documents the boundary and next route-gated layer", () => {
    const boundaryDoc = "docs/caseproof-postgres-lab-directory-store-boundary.md";
    const source = readRepoFile(boundaryDoc).toLowerCase();

    expect(source).toContain("store exists");
    expect(source).toContain("read-only");
    expect(source).toContain("wired only through");
    expect(source).toContain("approved disabled-by-default internal read-only backend route");
    expect(source).toContain("approved web display reaches it only through");
    expect(source).toContain("approved read-only settings web display/client");
    expect(source).toContain("dashboard may expose only the compact `open caseproof module` shortcut");
    expect(source).toContain("minimized, no-argument api client");
    expect(source).toContain("synthetic lab-directory acceptance smoke checks");
    expect(source).toContain("implemented as test-only proof");
    expect(source).toContain("exact smoke-check approval phrase as an audit anchor");
    expect(source).toContain("settings-only synthetic human-review ui proof");
    expect(source).toContain("no-login/public-link contract is implemented separately as a pure non-issuance contract");
    expect(source).toContain("attachment/photo contract is implemented separately as a pure non-storage contract");
    expect(source).toContain("ai runtime gate is implemented separately as a pure non-invocation contract");
    expect(source).toContain("next ladder item is the limited pilot gate");
    expect(source).toContain("created_by_account_id");
    expect(source).toContain("display name is not identity");
    expect(source).toContain("no writes exist");
    expect(source).toContain("no lab exchange exists");
    expect(source).toContain("no production enablement exists");
    expect(source).toContain("internal read-only api routes");
    expect(source).toContain("route-gated");
    expect(source).not.toContain("next owner-gated layer is a read-only web caseproof lab-directory display");
    expect(source).not.toContain("still blocked until tina provides the exact web-display approval phrase");
  });

  it("reports negative static guard matches as only file paths and matched tokens", () => {
    const offenders = findTokenUses([storePath], ["caseproof_lab_directory_entries"]);

    expect(offenders).toEqual([{ relativePath: storePath, token: "caseproof_lab_directory_entries" }]);
    expect(Object.keys(offenders[0] ?? {}).sort()).toEqual(["relativePath", "token"]);
    expect(JSON.stringify(offenders[0])).not.toContain("source");
  });

  it("keeps this boundary guard static and side-effect-free", () => {
    const testSource = readRepoFile("sync-backend/tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts");

    expect(testSource).not.toMatch(
      /from\s+["']\.\.\/src\/(?:app|server|routes|config|db|platform\/caseProofPostgresLabDirectoryStore)/u
    );
    expect(testSource).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
