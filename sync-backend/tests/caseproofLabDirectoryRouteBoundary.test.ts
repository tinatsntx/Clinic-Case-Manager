import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const routeFile = "sync-backend/src/routes/caseProofLabDirectory.ts";
const appFile = "sync-backend/src/app.ts";
const dtoFile = "sync-backend/src/platform/labDirectoryApiDto.ts";
const storeFile = "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts";

type TokenGuard = {
  label: string;
  pattern: RegExp;
};

type TokenViolation = {
  file: string;
  token: string;
};

function repoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function trackedFiles(): string[] {
  return execFileSync("git", ["grep", "-Il", "-e", ".", "--", "."], {
    cwd: repoRoot,
    encoding: "utf8"
  })
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((entry) => entry.replace(/\\/gu, "/"));
}

function matchingFiles(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(repoFile(file))).sort();
}

function tokenViolations(files: readonly string[], guards: readonly TokenGuard[]): TokenViolation[] {
  return files.flatMap((file) => {
    const source = repoFile(file);
    return guards.flatMap((guard) => (guard.pattern.test(source) ? [{ file, token: guard.label }] : []));
  });
}

function sourceFilesUnder(prefix: string): string[] {
  return trackedFiles().filter(
    (file) => file.startsWith(prefix) && /\.(?:cjs|js|jsx|mjs|ts|tsx)$/u.test(file)
  );
}

describe("CaseProof lab-directory route boundary", () => {
  it("keeps exactly the approved backend GET route strings in runtime source", () => {
    const syncBackendSource = sourceFilesUnder("sync-backend/src/");
    const routeMatches = matchingFiles(syncBackendSource, /\/v1\/caseproof\/lab-directory/u);
    const source = repoFile(routeFile);
    const appGetLabDirectoryRoutes = Array.from(
      source.matchAll(/\bapp\.get(?:<[^>]+>)?\s*\(\s*["']([^"']+)["']/gu)
    )
      .map((match) => match[1])
      .filter((route): route is string => route?.startsWith("/v1/caseproof/lab-directory") ?? false);

    expect(routeMatches).toEqual([routeFile]);
    expect(appGetLabDirectoryRoutes).toEqual([
      "/v1/caseproof/lab-directory",
      "/v1/caseproof/lab-directory/:entryId"
    ]);
    expect(source.match(/"\/v1\/caseproof\/lab-directory"/gu)?.length).toBe(1);
    expect(source.match(/"\/v1\/caseproof\/lab-directory\/:entryId"/gu)?.length).toBe(1);
    expect(source).toContain("app.get(");
  });

  it("keeps the route read-only and free of mutating handlers or SQL", () => {
    expect(
      tokenViolations([routeFile, storeFile], [
        { label: "app.post(/v1/caseproof/lab-directory)", pattern: /\bapp\.post(?:<[^>]+>)?\(\s*["']\/v1\/caseproof\/lab-directory/iu },
        { label: "app.put(/v1/caseproof/lab-directory)", pattern: /\bapp\.put(?:<[^>]+>)?\(\s*["']\/v1\/caseproof\/lab-directory/iu },
        { label: "app.patch(/v1/caseproof/lab-directory)", pattern: /\bapp\.patch(?:<[^>]+>)?\(\s*["']\/v1\/caseproof\/lab-directory/iu },
        { label: "app.delete(/v1/caseproof/lab-directory)", pattern: /\bapp\.delete(?:<[^>]+>)?\(\s*["']\/v1\/caseproof\/lab-directory/iu },
        { label: "INSERT", pattern: /\bINSERT\b/iu },
        { label: "UPDATE", pattern: /\bUPDATE\b/iu },
        { label: "DELETE", pattern: /\bDELETE\b/iu },
        { label: "UPSERT", pattern: /\bUPSERT\b/iu },
        { label: "MERGE", pattern: /\bMERGE\b/iu },
        { label: "ON CONFLICT", pattern: /\bON\s+CONFLICT\b/iu }
      ])
    ).toEqual([]);
  });

  it("constructs the Postgres lab-directory store only behind the disabled-by-default flag", () => {
    const source = repoFile(appFile);

    expect(source).toContain("config.caseProofLabDirectoryEnabled && config.databaseUrl");
    expect(source.match(/postgresCaseProofLabDirectoryStore\(config\.databaseUrl, databaseEnvironment\)/gu)?.length).toBe(1);
    expect(source).toContain(
      "registerCaseProofLabDirectoryRoutes(app, config, resolvedCaseProofAccountStore, resolvedCaseProofLabDirectoryStore)"
    );
  });

  it("derives account scope server-side and blocks request-supplied scope inputs", () => {
    const source = repoFile(routeFile);

    expect(source).toContain("listMembershipsForUser(userId)");
    expect(source).toContain("activeMemberships.length !== 1");
    expect(source).toContain("request.actor!.id");
    expect(source).toContain("listLabDirectoryEntriesForAccount(activeAccountScope!.accountId)");
    expect(source).toContain("getLabDirectoryEntryById(activeAccountScope!.accountId, entryId!)");
    expect(
      tokenViolations([routeFile], [
        { label: "request.query", pattern: /\brequest\.query\b/u },
        { label: "request.body", pattern: /\brequest\.body\b/u },
        { label: "getAccountById", pattern: /\bgetAccountById\b/u },
        { label: "getMembership(", pattern: /\bgetMembership\s*\(/u },
        { label: "getMembershipForUser", pattern: /\bgetMembershipForUser\b/u }
      ])
    ).toEqual([]);
  });

  it("keeps the API DTO minimized and non-PHI-shaped", () => {
    const dtoSource = repoFile(dtoFile);

    for (const field of [
      "id",
      "entryKind",
      "displayName",
      "connectionStatus",
      "caseProofVerificationStatus",
      "manualPacketAllowed",
      "seamlessExchangeEligible",
      "synthetic"
    ]) {
      expect(dtoSource).toContain(field);
    }
    expect(
      tokenViolations([dtoFile], [
        { label: "accountId", pattern: /\baccountId\b/u },
        { label: "userId", pattern: /\buserId\b/u },
        { label: "createdByAccountId", pattern: /\bcreatedByAccountId\b/u },
        { label: "created_by_account_id", pattern: /\bcreated_by_account_id\b/u },
        { label: "owningAccountId", pattern: /\bowningAccountId\b/u },
        { label: "linkedCaseProofAccountId", pattern: /\blinkedCaseProofAccountId\b/u },
        { label: "patient", pattern: /\bpatient\b/iu },
        { label: "casePacket", pattern: /\bcasePacket\b/u },
        { label: "missingInfo", pattern: /\bmissingInfo\b/u },
        { label: "routingDecision", pattern: /\broutingDecision\b/u },
        { label: "attachment", pattern: /\battachment\b/iu },
        { label: "ocr", pattern: /\bocr\b/iu },
        { label: "aiReview", pattern: /\baiReview\b/u },
        { label: "aiOutput", pattern: /\baiOutput\b/u },
        { label: "notes", pattern: /\bnotes\b/iu },
        { label: "payload", pattern: /\bpayload\b/iu },
        { label: "credentialedUrl", pattern: /\bcredentialedUrl\b/u },
        { label: "PHI", pattern: /\bPHI\b/u }
      ])
    ).toEqual([]);
  });

  it("keeps the Postgres store scoped to the lab-directory table and read methods", () => {
    const source = repoFile(storeFile);
    const tableRefs = Array.from(source.matchAll(/\b(?:FROM|JOIN)\s+([a-z_][a-z0-9_]*)/giu)).map(
      (match) => match[1]
    );

    expect([...new Set(tableRefs)].sort()).toEqual(["caseproof_lab_directory_entries"]);
    expect(source).toContain("listLabDirectoryEntriesForAccount");
    expect(source).toContain("getLabDirectoryEntryById");
    expect(source).toContain("WHERE created_by_account_id = $1");
    expect(source).toContain("AND id = $2");
  });

  it("limits web runtime to the approved read-only client/display and blocks public links or lab exchange", () => {
    const labDirectoryRuntimeFiles = [routeFile, dtoFile, storeFile];
    const webRuntimeFiles = sourceFilesUnder("web/src/").filter((file) => !file.startsWith("web/src/test/"));

    expect(
      tokenViolations(labDirectoryRuntimeFiles, [
        { label: "public lab directory", pattern: /\bpublic(?:LabDirectory|[-_\s]+lab[-_\s]+directory)\b/iu },
        { label: "no-login", pattern: /\bno[-_\s]?login\b/iu },
        { label: "labExchange", pattern: /\blabExchange\b/u },
        { label: "casePacket", pattern: /\bcasePacket\b/u },
        { label: "missingInfo", pattern: /\bmissingInfo\b/u },
        { label: "routingDecision", pattern: /\broutingDecision\b/u },
        { label: "upload", pattern: /\bupload\b/iu },
        { label: "storage", pattern: /\bstorage\b/iu },
        { label: "modelCall", pattern: /\bmodelCall\b/u },
        { label: "ocr", pattern: /\bocr\b/iu }
      ])
    ).toEqual([]);
    expect(
      tokenViolations(webRuntimeFiles, [
        { label: "listCaseProofLabDirectoryEntries", pattern: /\blistCaseProofLabDirectoryEntries\b/u },
        { label: "getCaseProofLabDirectoryEntry", pattern: /\bgetCaseProofLabDirectoryEntry\b/u },
        { label: "Settings -> CaseProof lab directory", pattern: /Settings\s*->\s*CaseProof lab directory/iu },
        { label: "/v1/caseproof/lab-directory in web", pattern: /\/v1\/caseproof\/lab-directory/u }
      ])
    ).toEqual([
      { file: "web/src/App.tsx", token: "listCaseProofLabDirectoryEntries" },
      { file: "web/src/api/client.ts", token: "listCaseProofLabDirectoryEntries" },
      { file: "web/src/api/client.ts", token: "/v1/caseproof/lab-directory in web" }
    ]);
  });

  it("limits lab-directory enablement to isolated synthetic staging", () => {
    const syntheticOnlyFiles = new Set([
      "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
      "docker-compose.web-sync.synthetic-staging.yml",
      "scripts/caseproof-hosted-admission-preflight.mjs",
      "sync-backend/src/config.ts",
      "sync-backend/src/rehearsal/caseProofSyntheticStagingRehearsal.ts"
    ]);
    const guardedFiles = trackedFiles().filter(
      (file) =>
        !file.startsWith("sync-backend/tests/") &&
        !file.startsWith("docs/") &&
        file !== "CHATGPT_CODEX_HANDOFF.md" &&
        file !== "MASTER_GOAL_PROMPT.md" &&
        !syntheticOnlyFiles.has(file)
    );

    expect(
      tokenViolations(guardedFiles, [
        {
          label: "CASEPROOF_LAB_DIRECTORY_ENABLED=true",
          pattern: /["']?CASEPROOF_LAB_DIRECTORY_ENABLED["']?\s*[:=]\s*["']?true["']?/iu
        },
        { label: "caseProofLabDirectoryEnabled: true", pattern: /\bcaseProofLabDirectoryEnabled\s*:\s*true\b/u }
      ])
    ).toEqual([]);

    expect(repoFile("sync-backend/src/config.ts")).toContain(
      "CASEPROOF_SYNTHETIC_STAGING_ENABLED requires CASEPROOF_LAB_DIRECTORY_ENABLED=true."
    );
    expect(repoFile("docker-compose.web-sync.synthetic-staging.yml")).toContain(
      'CASEPROOF_LAB_DIRECTORY_ENABLED: "true"'
    );
    expect(repoFile("deploy/render/web-sync-caseproof-synthetic-staging.yaml")).toMatch(
      /key:\s*CASEPROOF_LAB_DIRECTORY_ENABLED\s+value:\s*"true"/u
    );
    expect(repoFile("scripts/caseproof-hosted-admission-preflight.mjs")).toContain(
      'CASEPROOF_LAB_DIRECTORY_ENABLED: "true"'
    );
    for (const productionManifest of [
      "deploy/render/web-sync-prod-rehearsal.yaml",
      "deploy/render/web-sync-phi-production.yaml"
    ]) {
      expect(repoFile(productionManifest)).toMatch(
        /key:\s*CASEPROOF_LAB_DIRECTORY_ENABLED\s+value:\s*"false"/u
      );
    }
  });
});
