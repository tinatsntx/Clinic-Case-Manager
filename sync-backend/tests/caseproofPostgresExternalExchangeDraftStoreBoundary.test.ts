import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const storePath = "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts";

const expectedColumns = [
  "id",
  "created_by_account_id",
  "source_account_id",
  "target_lab_id",
  "target_lab_directory_entry_id",
  "linked_caseproof_account_id",
  "reviewed_packet_id",
  "routing_decision_id",
  "routing_decision_version",
  "packet_review_version",
  "action_class",
  "delivery_channel",
  "draft_state",
  "idempotency_key_digest",
  "synthetic",
  "created_at",
  "updated_at",
  "confirmed_at",
  "cancelled_at",
  "deleted_at"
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

function appRouteServiceDbAndWebFiles(): string[] {
  return [
    ...existingFiles([
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      "sync-backend/src/db/postgres.ts",
      "sync-backend/src/db/types.ts"
    ]),
    ...sourceFilesUnder("sync-backend/src/routes"),
    ...sourceFilesUnder("sync-backend/src/services"),
    ...sourceFilesUnder("web/src").filter((relativePath) => !relativePath.startsWith("web/src/test/"))
  ].sort();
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

function storeColumnList(): string[] {
  const source = readRepoFile(storePath);
  const match = source.match(/const\s+EXTERNAL_EXCHANGE_DRAFT_COLUMNS\s*=\s*\[([\s\S]*?)\]\.join\(", "\)/u);
  if (!match?.[1]) {
    throw new Error(`${storePath} missing EXTERNAL_EXCHANGE_DRAFT_COLUMNS`);
  }
  return Array.from(match[1].matchAll(/"([^"]+)"/gu)).map((columnMatch) => columnMatch[1]);
}

describe("CaseProof Postgres external exchange draft store boundary", () => {
  it("keeps the draft store wired only to app startup and the GET route seam", () => {
    expect(existsSync(pathFor(storePath))).toBe(true);

    expect(
      findTokenUses(appRouteServiceDbAndWebFiles(), [
        "caseProofPostgresExternalExchangeDraftStore",
        "PostgresCaseProofExternalExchangeDraftStore",
        "CaseProofExternalExchangeDraftReadStore",
        "CaseProofExternalExchangeDraftWriteStore",
        "CaseProofExternalExchangeDraftTerminalWriteStore",
        "caseproof_external_exchange_drafts"
      ])
    ).toEqual([
      {
        relativePath: "sync-backend/src/app.ts",
        token: "CaseProofExternalExchangeDraftTerminalWriteStore"
      },
      {
        relativePath: "sync-backend/src/app.ts",
        token: "caseProofPostgresExternalExchangeDraftStore"
      },
      {
        relativePath: "sync-backend/src/app.ts",
        token: "PostgresCaseProofExternalExchangeDraftStore"
      },
      {
        relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts",
        token: "CaseProofExternalExchangeDraftReadStore"
      },
      {
        relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts",
        token: "CaseProofExternalExchangeDraftTerminalWriteStore"
      },
      {
        relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts",
        token: "CaseProofExternalExchangeDraftWriteStore"
      },
      {
        relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts",
        token: "caseProofPostgresExternalExchangeDraftStore"
      }
    ]);
  });

  it("keeps the store write-capable only for one metadata draft table", () => {
    const storeSource = readRepoFile(storePath);
    const readCaseProofTables = Array.from(
      new Set(
        Array.from(storeSource.matchAll(/\b(?:FROM|JOIN)\s+(caseproof_[a-z0-9_]+)\b/giu))
          .map((match) => match[1])
      )
    ).sort();
    const insertedCaseProofTables = Array.from(
      new Set(
        Array.from(storeSource.matchAll(/\bINSERT\s+INTO\s+(caseproof_[a-z0-9_]+)\b/giu))
          .map((match) => match[1])
      )
    ).sort();
    const updatedCaseProofTables = Array.from(
      new Set(
        Array.from(storeSource.matchAll(/\bUPDATE\s+(caseproof_[a-z0-9_]+)\b/giu)).map((match) => match[1])
      )
    ).sort();

    expect(insertedCaseProofTables).toEqual(["caseproof_external_exchange_drafts"]);
    expect(updatedCaseProofTables).toEqual(["caseproof_external_exchange_drafts"]);
    expect(storeSource.match(/\bUPDATE\s+caseproof_external_exchange_drafts\b/giu)?.length).toBe(1);
    expect(storeSource).not.toMatch(/\b(DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(storeSource).not.toMatch(/\b(CREATE|ALTER|DROP|TRUNCATE)\s+(TABLE|INDEX|SCHEMA)\b/iu);
    expect(storeSource).not.toMatch(/SELECT\s+\*/iu);
    expect(readCaseProofTables).toEqual(["caseproof_external_exchange_drafts"]);
    expect(storeSource).toContain("pg_advisory_xact_lock");
    expect(storeSource).toContain("hasConnectionProvider");
    expect(storeSource).toContain("await client.connect()");
    expect(storeSource).toContain('await queryClient.query("BEGIN")');
    expect(storeSource).toContain('await queryClient.query(decision.action === "commit" ? "COMMIT" : "ROLLBACK")');
    expect(storeSource).toContain('query("ROLLBACK")');
    expect(storeSource).toContain("transactionClient?.release()");
  });

  it("keeps the store on explicit metadata columns and account-bound predicates", () => {
    const storeSource = readRepoFile(storePath);

    expect(storeColumnList()).toEqual(expectedColumns);
    expect(storeSource).toContain("SELECT ${EXTERNAL_EXCHANGE_DRAFT_COLUMNS}");
    expect(storeSource).toContain("source_account_id = $1");
    expect(storeSource).toContain("AND id = $2");
    expect(storeSource).toContain("idempotency_key_digest = $2");
    expect(storeSource).toContain("draft_state = 'prepared'");
    expect(storeSource).toContain("deleted_at IS NULL");
    expect(storeSource).not.toMatch(/\bWHERE\s+id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\bcreated_by_account_id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\btarget_lab_id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\blinked_caseproof_account_id\s*=\s*\$1\b/iu);
    expect(storeSource).not.toMatch(/\bsource_account_id\s*=\s*\$1[\s\S]{0,120}\bOR\b/iu);
  });

  it("keeps the platform barrel pure and free of the Postgres draft store", () => {
    const platformIndex = readRepoFile("sync-backend/src/platform/index.ts");

    expect(platformIndex).toContain("./caseProofExternalExchangeDraftPersistenceContract");
    expect(platformIndex).not.toMatch(/caseProofPostgresExternalExchangeDraftStore|PostgresCaseProofExternalExchangeDraftStore/u);
  });

  it("documents the store boundary without approving exchange behavior", () => {
    const doc = readRepoFile("docs/caseproof-external-exchange-draft-persistence-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(doc).toContain("Postgres draft store");
    expect(doc).toContain("store remains wired into app startup, the internal read-only GET draft route, the create-draft POST route after sanitized prepared-draft preflight, and confirm/cancel terminal transitions only after sanitized terminal-transition metadata");
    expect(doc).toContain("single account-scoped terminal transition update");
    expect(doc).toContain("store-level prepared-draft create method");
    expect(index).toContain("Postgres external exchange draft store");
    expect(index).toContain("not exported through this pure barrel");
  });

  it("keeps this boundary guard static and side-effect-free", () => {
    const testSource = readRepoFile("sync-backend/tests/caseproofPostgresExternalExchangeDraftStoreBoundary.test.ts");

    expect(testSource).not.toMatch(
      /from\s+["']\.\.\/src\/(?:app|server|routes|config|db|platform\/caseProofPostgresExternalExchangeDraftStore)/u
    );
    expect(testSource).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
