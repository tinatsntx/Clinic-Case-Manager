import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const contractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactDerivationContract.ts";
const routePath = "sync-backend/src/routes/caseProofExternalExchange.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(
  relativeDir: string,
  extensions = [".ts", ".tsx", ".mjs", ".js", ".json", ".md", ".sql", ".swift", ".yml", ".yaml"]
): string[] {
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

function matchingFiles(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file))).sort();
}

function runtimeFiles(): string[] {
  return [
    "render.yaml",
    "docker-compose.web-sync.yml",
    "sync-backend/Dockerfile",
    "web/Dockerfile",
    ...existingFiles([
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]),
    ...sourceFilesUnder("sync-backend/src/routes"),
    ...sourceFilesUnder("sync-backend/src/services"),
    ...sourceFilesUnder("sync-backend/src/auth"),
    ...sourceFilesUnder("sync-backend/src/admin"),
    ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
    ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
    ...sourceFilesUnder("Sources", [".swift"]),
    ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
    ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
    ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
  ].sort();
}

describe("CaseProof external exchange draft server fact-derivation boundary", () => {
  it("keeps the derivation contract pure and consumed only by the external-exchange route", () => {
    expect(existsSync(pathFor(contractPath))).toBe(true);

    expect(
      matchingFiles(
        runtimeFiles(),
        /caseProofExternalExchangeDraftServerFactDerivationContract|evaluateCaseProofExternalExchangeDraftServerFactDerivationContract/u
      )
    ).toEqual([routePath]);
    expect(
      matchingFiles(
        runtimeFiles(),
        /draftServerFactDerivation|serverFactDerivationAllowed|serverFactsInputReady|server_fact_sources_derived|serverFactDerivationGateEnabled|CASEPROOF_[A-Z0-9_]*FACT_DERIVATION/u
      )
    ).toEqual([routePath]);
    expect(
      sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]).filter((file) =>
        /server[_-]?fact|fact[_-]?derivation|draft[_-]?server[_-]?fact/iu.test(file)
      )
    ).toEqual([]);
  });

  it("derives only pure source facts and leaves only server-facts assembly route-consumed", () => {
    const contract = readRepoFile(contractPath);
    const route = readRepoFile(routePath);

    expect(contract).not.toMatch(
      /(?:from|require|import)\s*\(?["'][^"']*(?:\/|\b)(?:routes|app|server|config|db|database|postgres|auth|services|admin|web|storage|upload|migrations)(?:\/|["'])/iu
    );
    expect(contract).not.toMatch(
      /fetch\(|Fastify|express|router|app\.|DATABASE_URL|Pool|SELECT|INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT|randomUUID|crypto|Date\.now|new Date|localStorage|sessionStorage|window|document/u
    );
    expect(contract).not.toMatch(
      /PostgresCaseProofLabDirectoryStore|CaseProofLabDirectoryStore|getLabDirectoryEntryById|listLabDirectoryEntriesForAccount|listSelectableLabDirectoryEntriesForAccount|lookupVerifiedLab|liveLookup/u
    );
    expect(contract).not.toMatch(
      /\b(?:evaluateCaseProofExternalExchangeDraftServerFactsContract|evaluateCaseProofExternalExchangeDraftPreparationContract|evaluateCaseProofExternalExchangeDraftPreflightContract|createPreparedDraftIfAbsent)\s*\(/u
    );
    expect(contract).toMatch(/\bdecideCaseProofRouting\s*\(/u);
    expect(contract).toMatch(/\breviewCasePacketWithTemplate\s*\(/u);
    expect(contract).toMatch(/\bmapCaseProofLabDirectoryRow\s*\(/u);
    expect(contract).toMatch(/\bassertLabDirectoryRowTrustedIdentityRules\s*\(/u);
    expect(route).toMatch(
      /caseProofExternalExchangeDraftServerFactDerivationContract|evaluateCaseProofExternalExchangeDraftServerFactDerivationContract/u
    );
    expect(route).not.toMatch(
      /\b(?:decideCaseProofRouting|reviewCasePacketWithTemplate|mapCaseProofLabDirectoryRow|assertLabDirectoryRowTrustedIdentityRules|getLabDirectoryEntryById|listLabDirectoryEntriesForAccount|listSelectableLabDirectoryEntriesForAccount)\s*\(/u
    );
    expect(route).toMatch(
      /caseProofExternalExchangeDraftServerFactsContract|evaluateCaseProofExternalExchangeDraftServerFactsContract/u
    );
    expect(route).toMatch(
      /caseProofExternalExchangeDraftPreparationContract|evaluateCaseProofExternalExchangeDraftPreparationContract/u
    );
    expect(route).toMatch(
      /caseProofExternalExchangePreparedDraftPreflightContract|evaluateCaseProofExternalExchangeDraftPreflightContract/u
    );
    expect(route).toContain("createPreparedDraftIfAbsent(candidate)");
    expect(route).toContain("draftStore?: CaseProofExternalExchangeDraftWriteStore");
  });

  it("keeps operational switches, PHI-shaped behavior, and production enablement unavailable", () => {
    const contract = readRepoFile(contractPath);

    expect(contract).not.toMatch(
      /draftWritePersistenceAllowed:\s*true|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|writesAllowed:\s*true|routeEnablementAllowed:\s*true|featureFlagEnablementAllowed:\s*true|publicLinkAllowed:\s*true|attachmentStorageAllowed:\s*true|aiRuntimeAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
    );
    expect(contract).toContain("serverFactsContractCallAllowed: false");
    expect(contract).toContain("routeConsumerAllowed: false");
    expect(contract).toContain("preparationInputReady: false");
    expect(contract).toContain("metadataOnlySourceDerivation: true");
    expect(contract).toContain("rawIdempotencyKeyIncluded: false");
  });
});
