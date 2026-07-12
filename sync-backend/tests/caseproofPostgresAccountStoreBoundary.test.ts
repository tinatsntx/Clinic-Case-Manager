import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const adapterPath = "sync-backend/src/platform/caseProofPostgresAccountStore.ts";
const allowedCaseProofTables = ["caseproof_account_memberships", "caseproof_accounts"];

type StaticPattern = {
  label: string;
  pattern: RegExp;
};

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string): string[] {
  const root = pathFor(relativeDir);
  const files: string[] = [];

  function visit(dir: string): void {
    for (const entry of readdirSync(dir).sort()) {
      const fullPath = join(dir, entry);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        visit(fullPath);
      } else if (entry.endsWith(".ts")) {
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

function appAndRouteFiles(): string[] {
  return existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"]).concat(
    sourceFilesUnder("sync-backend/src/routes")
  );
}

function runtimeSourceFiles(): string[] {
  return sourceFilesUnder("sync-backend/src");
}

function nonPlatformRuntimeSourceFiles(): string[] {
  return runtimeSourceFiles().filter((file) => !file.startsWith("sync-backend/src/platform/"));
}

function matchingFiles(files: string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file)));
}

function matchingFileTokens(files: string[], patterns: StaticPattern[]): string[] {
  return files.flatMap((file) => {
    const source = readRepoFile(file);
    return patterns
      .filter(({ pattern }) => pattern.test(source))
      .map(({ label }) => `${file} matched ${label}`);
  });
}

describe("CaseProof Postgres account store boundary", () => {
  it("keeps the read-only Postgres adapter wired only through approved account-scope app setup", () => {
    expect(existsSync(pathFor(adapterPath))).toBe(true);

    expect(
      matchingFiles(appAndRouteFiles(), /\b(?:caseProofPostgresAccountStore|PostgresCaseProofAccountStore)\b/u)
    ).toEqual(["sync-backend/src/app.ts"]);

    expect(
      matchingFiles(
        runtimeSourceFiles().filter((file) => file !== adapterPath),
        /\b(?:new\s+PostgresCaseProofAccountStore|PostgresCaseProofAccountStore\s*\()/u
      )
    ).toEqual(["sync-backend/src/app.ts"]);
  });

  it("keeps account-scope routes limited to the approved endpoint", () => {
    expect(matchingFiles(appAndRouteFiles(), /\/v1\/caseproof\/account-scopes/iu)).toEqual([
      "sync-backend/src/routes/caseProofAccountScopes.ts"
    ]);

    expect(
      matchingFileTokens(appAndRouteFiles(), [
        { label: "/v1/case-proof", pattern: /\/v1\/case-proof/iu },
        { label: "caseproof/accounts", pattern: /caseproof\/accounts/iu },
        { label: "case-proof/accounts", pattern: /case-proof\/accounts/iu }
      ])
    ).toEqual([]);
  });

  it("keeps CaseProof account runtime flags closed in config and production gates", () => {
    const configSource = readRepoFile("sync-backend/src/config.ts");
    const productionPreflightSource = readRepoFile("scripts/web-sync-production-preflight.mjs");
    const phiGateSource = readRepoFile("scripts/web-sync-phi-production-gate.mjs");

    expect(configSource).toMatch(
      /const\s+caseProofAccountsEnabled\s*=\s*boolEnv\(env\.CASEPROOF_ACCOUNTS_ENABLED,\s*false\)/u
    );
    expect(configSource).toMatch(/caseProofAccountsEnabled:\s*false/u);
    expect(productionPreflightSource).toMatch(/!isExplicitFalse\(env\.CASEPROOF_ACCOUNTS_ENABLED\)/u);
    expect(productionPreflightSource).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
    expect(phiGateSource).toMatch(
      /validateFalseFlag\(\s*env,\s*failures,\s*"CASEPROOF_ACCOUNTS_ENABLED"/u
    );
    expect(phiGateSource).toContain("Set CASEPROOF_ACCOUNTS_ENABLED=false");
    const approvedSyntheticStagingDependency =
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_ACCOUNTS_ENABLED=true.";
    expect(
      matchingFiles(runtimeSourceFiles().filter((file) => file !== "sync-backend/src/config.ts"), /CASEPROOF_ACCOUNTS_ENABLED\s*=\s*true/iu)
    ).toEqual([]);
    expect(configSource.replace(approvedSyntheticStagingDependency, "")).not.toMatch(
      /CASEPROOF_ACCOUNTS_ENABLED\s*=\s*true/iu
    );
  });

  it("keeps the Postgres adapter read-only and limited to Phase 1 account tables", () => {
    const adapterSource = readRepoFile(adapterPath);
    const writeLikeMethodNames = Array.from(
      adapterSource.matchAll(/\b(?:create|insert|update|delete|archive|softDelete|write)[A-Za-z0-9_]*\s*\(/giu)
    ).map((match) => match[0].trim());
    const caseProofTables = Array.from(new Set(adapterSource.match(/\bcaseproof_[a-z0-9_]+\b/giu) ?? [])).sort();

    expect(writeLikeMethodNames).toEqual([]);
    expect(adapterSource).not.toMatch(/\b(?:INSERT|UPDATE|DELETE|UPSERT|MERGE|ON CONFLICT)\b/iu);
    expect(adapterSource).not.toMatch(/\b(?:CREATE|ALTER|DROP|TRUNCATE)\s+(?:TABLE|INDEX|SCHEMA)\b/iu);
    expect(adapterSource).not.toMatch(/SELECT\s+\*/iu);
    expect(caseProofTables).toEqual(allowedCaseProofTables);
  });

  it("keeps the platform barrel from exporting the app-wired Postgres adapter", () => {
    const platformIndexSource = readRepoFile("sync-backend/src/platform/index.ts");

    expect(platformIndexSource).not.toMatch(/\b(?:caseProofPostgresAccountStore|PostgresCaseProofAccountStore)\b/u);
    expect(matchingFiles(nonPlatformRuntimeSourceFiles(), /\bcaseProofPostgresAccountStore\b/u)).toEqual([
      "sync-backend/src/app.ts"
    ]);
    expect(
      matchingFileTokens(nonPlatformRuntimeSourceFiles(), [
        {
          label: "platform barrel import",
          pattern: /(?:from|require|import)\s*\(?["'][^"']*platform(?:\/index)?["']/u
        }
      ])
    ).toEqual([]);
  });

  it("keeps this boundary guard static and side-effect-free", () => {
    const testSource = readRepoFile("sync-backend/tests/caseproofPostgresAccountStoreBoundary.test.ts");

    expect(testSource).not.toMatch(
      /from\s+["']\.\.\/src\/(?:app|server|routes|config|db|platform\/caseProofPostgresAccountStore)/u
    );
    expect(testSource).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
