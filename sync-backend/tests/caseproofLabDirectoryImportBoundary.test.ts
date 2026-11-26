import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const approvedStorePath = "sync-backend/src/platform/caseProofPostgresLabDirectoryStore.ts";

const fixtureRuntimeTokens = [
  "caseproofLabDirectoryFixtures",
  "buildSyntheticUnmanagedLabRow",
  "buildSyntheticVerifiedCaseProofLabRow",
  "buildSyntheticPendingCaseProofLabRow",
  "buildSyntheticRevokedCaseProofLabRow",
  "buildSyntheticInHouseLabRow",
  "buildSyntheticDeletedLabDirectoryRow",
  "buildSyntheticInvalidLabDirectoryRows",
  "syntheticLabDirectoryAccountIds",
  "Synthetic Verified CaseProof Lab"
];

const pureLabDirectoryImportPattern =
  /(?:from|require|import)\s*\(?["'][^"']*platform\/(?:labDirectory|labDirectoryPersistenceContract|labDirectoryApiDto|labDirectoryApiPolicy)["']/u;

const platformBarrelImportPattern = /(?:from|require|import)\s*\(?["'][^"']*\/platform(?:\/index)?["']/u;

const approvedRuntimePlatformImports = [
  {
    modulePath: "./platform/caseProofAccountStoreContract",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofPostgresAccountStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofPostgresExternalExchangeDraftStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofPostgresLabDirectoryStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofPostgresSyntheticTrialWorkspaceStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofPostgresSyntheticVisionObservationStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofSyntheticTrialWorkspaceStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/caseProofSyntheticVisionObservationStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/improvementStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "./platform/postgresImprovementStore",
    relativePath: "sync-backend/src/app.ts"
  },
  {
    modulePath: "../platform/accountIsolation",
    relativePath: "sync-backend/src/routes/caseProofAccountScopes.ts"
  },
  {
    modulePath: "../platform/caseProofAccountStoreContract",
    relativePath: "sync-backend/src/routes/caseProofAccountScopes.ts"
  },
  {
    modulePath: "../platform/accountIsolation",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofAccountStoreContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftAssemblyContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftPreparationContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftPreparationHandoffContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftReadContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftServerFactDerivationContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftServerFactsContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftServerFactSourcesContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftServerFactsReadinessContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeDraftWriteReadinessContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangePreparedDraftPreflightContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeRequestBodyContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeRoutePolicy",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeTerminalDraftTransitionContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofExternalExchangeTerminalDraftTransitionReadinessContract",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/caseProofPostgresExternalExchangeDraftStore",
    relativePath: "sync-backend/src/routes/caseProofExternalExchange.ts"
  },
  {
    modulePath: "../platform/accountIsolation",
    relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts"
  },
  {
    modulePath: "../platform/caseProofAccountStoreContract",
    relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts"
  },
  {
    modulePath: "../platform/caseProofPostgresLabDirectoryStore",
    relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts"
  },
  {
    modulePath: "../platform/labDirectoryApiDto",
    relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts"
  },
  {
    modulePath: "../platform/labDirectoryApiPolicy",
    relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts"
  },
  {
    modulePath: "../platform/casePacketReadiness",
    relativePath: "sync-backend/src/routes/caseProofPacketReadiness.ts"
  },
  {
    modulePath: "../platform/caseProofSyntheticTrialWorkspaceStore.js",
    relativePath: "sync-backend/src/routes/caseProofSyntheticTrialWorkspace.ts"
  },
  {
    modulePath: "../platform/aiCasePacketReview",
    relativePath: "sync-backend/src/routes/caseProofSyntheticVision.ts"
  },
  {
    modulePath: "../platform/caseProofSyntheticDentalEvidenceRegistry",
    relativePath: "sync-backend/src/routes/caseProofSyntheticVision.ts"
  },
  {
    modulePath: "../platform/caseProofSyntheticTesterAssetAcceptanceEvidence",
    relativePath: "sync-backend/src/routes/caseProofSyntheticVision.ts"
  },
  {
    modulePath: "../platform/caseProofSyntheticVisionObservationStore",
    relativePath: "sync-backend/src/routes/caseProofSyntheticVision.ts"
  },
  {
    modulePath: "../platform/caseRequirementTemplates",
    relativePath: "sync-backend/src/routes/caseProofSyntheticVision.ts"
  },
  {
    modulePath: "../platform/accountIsolation",
    relativePath: "sync-backend/src/routes/improvement.ts"
  },
  {
    modulePath: "../platform/caseProofAccountStoreContract",
    relativePath: "sync-backend/src/routes/improvement.ts"
  },
  {
    modulePath: "../platform/improvementAnalysisRun",
    relativePath: "sync-backend/src/routes/improvement.ts"
  },
  {
    modulePath: "../platform/improvementContracts",
    relativePath: "sync-backend/src/routes/improvement.ts"
  },
  {
    modulePath: "../platform/improvementStore",
    relativePath: "sync-backend/src/routes/improvement.ts"
  }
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

function runtimeSourceFiles(): string[] {
  return [
    ...sourceFilesUnder("sync-backend/src"),
    ...sourceFilesUnder("sync-backend/scripts"),
    ...sourceFilesUnder("scripts"),
    ...sourceFilesUnder("web/src").filter(
      (relativePath) =>
        !relativePath.startsWith("web/src/test/") && !relativePath.includes(".test.")
    )
  ].sort();
}

function backendRuntimeFiles(): string[] {
  return [
    "sync-backend/src/app.ts",
    ...sourceFilesUnder("sync-backend/src/routes"),
    ...sourceFilesUnder("sync-backend/src/services"),
    "sync-backend/src/db/postgres.ts",
    "sync-backend/src/db/types.ts"
  ].filter((relativePath) => existsSync(pathFor(relativePath)));
}

function findTokenUses(files: string[], tokens: string[]): Offender[] {
  const offenders: Offender[] = [];

  for (const relativePath of files) {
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

function filesMatching(files: string[], pattern: RegExp, token: string): Offender[] {
  return files
    .filter((relativePath) => pattern.test(readRepoFile(relativePath)))
    .map((relativePath) => ({ relativePath, token }))
    .sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

function expectFileToContainToken(relativePath: string, token: string): void {
  if (!readRepoFile(relativePath).includes(token)) {
    throw new Error(`${relativePath} missing ${token}`);
  }
}

function expectFileNotToMatch(relativePath: string, pattern: RegExp, label: string): void {
  if (pattern.test(readRepoFile(relativePath))) {
    throw new Error(`${relativePath} matched ${label}`);
  }
}

function runtimePlatformImports(): Array<Readonly<{ relativePath: string; modulePath: string }>> {
  const importPattern = /(?:from|require|import)\s*\(?["']([^"']*\/platform(?:\/[^"']*)?)["']/gu;

  return backendRuntimeFiles()
    .flatMap((relativePath) =>
      Array.from(readRepoFile(relativePath).matchAll(importPattern)).map((match) => ({
        relativePath,
        modulePath: match[1] ?? ""
      }))
    )
    .sort((left, right) =>
      `${left.relativePath}:${left.modulePath}`.localeCompare(`${right.relativePath}:${right.modulePath}`)
    );
}

describe("CaseProof lab-directory import boundary", () => {
  it("keeps synthetic lab-directory fixtures test-only and out of runtime, web, script, and seed paths", () => {
    const helperPath = "sync-backend/tests/helpers/caseproofLabDirectoryFixtures.ts";

    expect(existsSync(pathFor(helperPath))).toBe(true);
    expect(findTokenUses(runtimeSourceFiles(), fixtureRuntimeTokens)).toEqual([]);
    expect(
      findTokenUses(
        [
          ...existingFiles([
            "sync-backend/src/db/seed.ts",
            "sync-backend/src/db/seedData.ts",
            "sync-backend/src/db/postgres.ts"
          ]),
          ...sourceFilesUnder("sync-backend/src/db/migrations", [".sql"])
        ],
        fixtureRuntimeTokens
      )
    ).toEqual([]);
  });

  it("keeps pure lab-directory mapper and DTO modules wired only through the approved read-only route", () => {
    expect(filesMatching(backendRuntimeFiles(), pureLabDirectoryImportPattern, "pure-lab-directory-import")).toEqual([
      {
        relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts",
        token: "pure-lab-directory-import"
      }
    ]);
  });

  it("keeps the platform barrel out of runtime code while preserving approved direct account-scope imports", () => {
    expect(filesMatching(backendRuntimeFiles(), platformBarrelImportPattern, "platform-barrel-import")).toEqual([]);
    expect(runtimePlatformImports()).toEqual(approvedRuntimePlatformImports);
  });

  it("keeps lab-directory runtime surfaces limited to the approved disabled flag, store, and read-only route", () => {
    const configAndGateFiles = existingFiles([
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]);
    const migrationFiles = sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]);
    const dbFiles = existingFiles(["sync-backend/src/db/postgres.ts", "sync-backend/src/db/types.ts"]);
    const backendRouteFiles = [
      "sync-backend/src/app.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services")
    ];
    const platformFiles = sourceFilesUnder("sync-backend/src/platform");
    const webRuntimeFiles = sourceFilesUnder("web/src").filter(
      (relativePath) =>
        !relativePath.startsWith("web/src/test/") && !relativePath.includes(".test.")
    );

    expect(migrationFiles.filter((relativePath) => /019_caseproof_lab_directory\.sql/u.test(relativePath))).toEqual([
      "sync-backend/src/db/migrations/019_caseproof_lab_directory.sql"
    ]);
    expect(findTokenUses(configAndGateFiles, ["CASEPROOF_LAB_DIRECTORY_ENABLED", "caseProofLabDirectoryEnabled"])).toEqual([
      { relativePath: "scripts/web-sync-phi-production-gate.mjs", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "scripts/web-sync-production-preflight.mjs", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "sync-backend/.env.example", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "sync-backend/src/config.ts", token: "CASEPROOF_LAB_DIRECTORY_ENABLED" },
      { relativePath: "sync-backend/src/config.ts", token: "caseProofLabDirectoryEnabled" }
    ]);
    expect(
      findTokenUses([...dbFiles, ...backendRouteFiles], [
        "caseproofPostgresLabDirectoryStore",
        "caseProofPostgresLabDirectoryStore",
        "PostgresCaseProofLabDirectoryStore",
        "PostgresLabDirectoryStore",
        "caseproof_lab_directory_entries",
        "/v1/caseproof/lab-directory",
        "caseProofLabDirectoryApi",
        "labDirectoryApiPolicy",
        "evaluateCaseProofLabDirectoryApiPolicy",
        "registerCaseProofLabDirectory"
      ])
    ).toEqual([
      { relativePath: "sync-backend/src/app.ts", token: "caseProofPostgresLabDirectoryStore" },
      { relativePath: "sync-backend/src/app.ts", token: "PostgresCaseProofLabDirectoryStore" },
      { relativePath: "sync-backend/src/app.ts", token: "PostgresLabDirectoryStore" },
      { relativePath: "sync-backend/src/app.ts", token: "registerCaseProofLabDirectory" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "/v1/caseproof/lab-directory" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "caseProofPostgresLabDirectoryStore" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "evaluateCaseProofLabDirectoryApiPolicy" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "labDirectoryApiPolicy" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "PostgresLabDirectoryStore" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "registerCaseProofLabDirectory" }
    ]);
    expect(
      findTokenUses(platformFiles, [
        "caseProofPostgresLabDirectoryStore",
        "PostgresCaseProofLabDirectoryStore",
        "caseproof_lab_directory_entries"
      ])
    ).toEqual([
      { relativePath: approvedStorePath, token: "caseproof_lab_directory_entries" },
      { relativePath: approvedStorePath, token: "PostgresCaseProofLabDirectoryStore" },
      {
        relativePath: "sync-backend/src/platform/caseProofPostgresSyntheticTrialWorkspaceStore.ts",
        token: "caseproof_lab_directory_entries"
      }
    ]);
    expect(
      findTokenUses(webRuntimeFiles, [
        "/v1/caseproof/lab-directory",
        "listCaseProofLabDirectoryEntries",
        "getCaseProofLabDirectoryEntry",
        "CaseProof dashboard summary",
        "CaseProof lab directory",
        "labDirectoryEntries",
        "seamlessExchangeEligible",
        "manualPacketAllowed"
      ])
    ).toEqual([
      { relativePath: "web/src/api/client.ts", token: "/v1/caseproof/lab-directory" },
      { relativePath: "web/src/api/client.ts", token: "listCaseProofLabDirectoryEntries" },
      { relativePath: "web/src/api/client.ts", token: "manualPacketAllowed" },
      { relativePath: "web/src/api/client.ts", token: "seamlessExchangeEligible" },
      { relativePath: "web/src/App.tsx", token: "labDirectoryEntries" },
      { relativePath: "web/src/App.tsx", token: "listCaseProofLabDirectoryEntries" },
      { relativePath: "web/src/domain/caseProofSyntheticTrialHandoffRehearsal.ts", token: "manualPacketAllowed" },
      { relativePath: "web/src/domain/caseProofSyntheticTrialHandoffRehearsal.ts", token: "seamlessExchangeEligible" },
      { relativePath: "web/src/domain/caseProofSyntheticTrialLabRoute.ts", token: "manualPacketAllowed" },
      { relativePath: "web/src/domain/caseProofSyntheticTrialLabRoute.ts", token: "seamlessExchangeEligible" },
      { relativePath: "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx", token: "labDirectoryEntries" },
      { relativePath: "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx", token: "manualPacketAllowed" },
      { relativePath: "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx", token: "seamlessExchangeEligible" },
      { relativePath: "web/src/pages/caseproof/CaseProofTypes.ts", token: "labDirectoryEntries" },
      { relativePath: "web/src/pages/SettingsPage.tsx", token: "CaseProof lab directory" },
      { relativePath: "web/src/pages/SettingsPage.tsx", token: "manualPacketAllowed" },
      { relativePath: "web/src/pages/SettingsPage.tsx", token: "seamlessExchangeEligible" },
      { relativePath: "web/src/types.ts", token: "manualPacketAllowed" },
      { relativePath: "web/src/types.ts", token: "seamlessExchangeEligible" }
    ]);
  });

  it("documents the import boundary without approving runtime implementation", () => {
    const boundaryDoc = "docs/caseproof-lab-directory-import-boundary.md";
    const existingDocs = [
      "docs/caseproof-lab-directory-synthetic-fixtures.md",
      "docs/caseproof-lab-directory-api-dto-contract.md",
      "docs/caseproof-lab-directory-api-policy-contract.md",
      "docs/caseproof-lab-directory-persistence-contract.md",
      "docs/caseproof-routing-decision-contract.md"
    ];

    expectFileToContainToken(boundaryDoc, "Fixtures are not production data");
    expectFileToContainToken(boundaryDoc, "Fixtures must never be imported by runtime or seed code");
    expectFileToContainToken(boundaryDoc, "pure DTO/mapper modules are contracts that are now consumed only by the approved internal read-only route");
    expectFileToContainToken(boundaryDoc, "explicit allowed route-policy wiring in the same owner-approved commit");
    expectFileToContainToken(boundaryDoc, "`labDirectoryApiPolicy` remains route-only");
    expectFileToContainToken(boundaryDoc, "Platform barrel is for discoverability, not runtime wiring");
    expectFileToContainToken(boundaryDoc, "account-scope endpoint exists");
    expectFileToContainToken(boundaryDoc, "lab-directory SQL exists as schema-only");
    expectFileToContainToken(boundaryDoc, "lab-directory store exists as a platform-local read-only adapter");
    expectFileToContainToken(boundaryDoc, "lab-directory API routes exist and the approved Settings web display/client is limited to explicit files");
    expectFileToContainToken(boundaryDoc, "approved Settings display/client path");
    expect(readRepoFile(boundaryDoc)).not.toContain("web display surfaces remain absent");
    expectFileToContainToken(boundaryDoc, "Future slices must intentionally update this guard");
    for (const existingDoc of existingDocs) {
      expectFileToContainToken(existingDoc, "docs/caseproof-lab-directory-import-boundary.md");
    }
  });

  it("reports static guard failures with only offending file paths and matched tokens", () => {
    const offenders = findTokenUses(["sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts"], [
      "caseproofLabDirectoryFixtures"
    ]);

    expect(offenders).toEqual([
      {
        relativePath: "sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts",
        token: "caseproofLabDirectoryFixtures"
      }
    ]);
    expect(Object.keys(offenders[0] ?? {}).sort()).toEqual(["relativePath", "token"]);
    expect(JSON.stringify(offenders[0])).not.toContain("source");
  });

  it("keeps this boundary guard static and side-effect-free", () => {
    const testPath = "sync-backend/tests/caseproofLabDirectoryImportBoundary.test.ts";

    expectFileNotToMatch(testPath, /from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u, "runtime static import");
    expectFileNotToMatch(testPath, /import\s*\(\s*["']\.\.\/src\//u, "runtime dynamic import");
  });
});
