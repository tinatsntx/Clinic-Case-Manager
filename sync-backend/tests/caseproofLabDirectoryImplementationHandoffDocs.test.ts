import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const handoffDocPath = "docs/caseproof-lab-directory-implementation-handoff.md";

const exactApprovalPhrases = [
  "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.",
  "Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.",
  "Approved: implement the read-only CaseProof Postgres lab directory store.",
  "Approved: implement the read-only internal CaseProof lab directory API routes.",
  "Approved: implement the read-only web CaseProof lab directory display.",
  "Approved: implement the synthetic CaseProof lab directory acceptance smoke checks."
];

const completedAssetPhrases = [
  "lab directory pure contract",
  "lab directory persistence row contract",
  "lab directory memory proof",
  "lab directory API DTO contract",
  "lab directory API policy contract",
  "lab directory synthetic fixtures",
  "fixture adoption in persistence, memory, DTO, and routing-decision tests",
  "import-boundary guard",
  "migration readiness docs",
  "Postgres store plan",
  "API route plan",
  "web display plan",
  "feature-flag plan",
  "dependency matrix",
  "acceptance smoke plan",
  "schema-only lab-directory SQL migration",
  "metadata-only restore-drill count coverage",
  "disabled lab-directory runtime flag scaffold",
  "schema-boundary hardening guard",
  "read-only Postgres lab-directory store",
  "pure lab-directory API policy contract",
  "read-only internal lab-directory API routes",
  "read-only web lab-directory client/display"
];

const absentRuntimeSurfaces = [
  "lab exchange behavior",
  "write behavior",
  "public or no-login links",
  "PHI behavior"
];

const orderedSteps = [
  "Schema-only SQL migration.",
  "Restore-drill count update.",
  "Disabled feature-flag scaffold plus production/PHI required-false gates.",
  "Read-only Postgres store.",
  "Internal read-only API routes.",
  "Read-only web client.",
  "Read-only Settings display.",
  "Hardening/static guards after every runtime step.",
  "Synthetic acceptance smoke checks."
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

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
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

function filesContaining(files: string[], pattern: RegExp, token: string): Offender[] {
  return Array.from(new Set(files))
    .filter((relativePath) => pattern.test(readRepoFile(relativePath)))
    .map((relativePath) => ({ relativePath, token }))
    .sort((left, right) => left.relativePath.localeCompare(right.relativePath));
}

describe("CaseProof lab directory implementation handoff docs", () => {
  it("keeps the consolidated handoff present and referenced by adjacent docs", () => {
    expect(existsSync(pathFor(handoffDocPath))).toBe(true);

    for (const docPath of [
      "docs/caseproof-lab-directory-import-boundary.md",
      "docs/caseproof-lab-directory-implementation-dependency-matrix.md",
      "docs/caseproof-lab-directory-acceptance-smoke-plan.md"
    ]) {
      expect(readRepoFile(docPath)).toContain(handoffDocPath);
    }
  });

  it("lists completed owner-independent assets and marks Slice 26 as complete", () => {
    const source = readRepoFile(handoffDocPath);

    for (const phrase of completedAssetPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
    expect(source).toContain("Read-only web CaseProof account-scope display is already implemented.");
    expect(source).toContain("Do not re-run Slice 26 unless tests fail.");
  });

  it("lists absent runtime surfaces and exact approval phrases", () => {
    const source = readRepoFile(handoffDocPath);

    for (const phrase of absentRuntimeSurfaces) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of exactApprovalPhrases) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
    expect(source).toContain("Tina's standing approval now unlocks continued movement without waiting on another exact phrase");
  });

  it("lists the implementation order and next-action rules", () => {
    const source = readRepoFile(handoffDocPath);
    let previousIndex = -1;

    for (const step of orderedSteps) {
      const index = source.indexOf(step);
      expect(index, `${step} should exist`).toBeGreaterThan(previousIndex);
      previousIndex = index;
    }

    for (const phrase of [
      "No API before schema + store.",
      "No web display before API + DTO.",
      "No runtime route before disabled flag scaffold.",
      "No production enablement before production/PHI gates.",
      "No lab exchange in lab-directory slices.",
      "The SQL phrase has been used for `019_caseproof_lab_directory.sql`, and restore-drill count coverage has been updated.",
      "The flag phrase has been used for `CASEPROOF_LAB_DIRECTORY_ENABLED`, and production/PHI required-false gate coverage has been updated.",
      "The store phrase has been used for the read-only Postgres lab-directory store, and the adapter is wired only through the approved disabled-by-default internal API route.",
      "The API route phrase has been used for the read-only internal lab-directory API routes.",
      "The web display phrase has been used for the read-only web CaseProof lab-directory display/client.",
      "The synthetic lab-directory acceptance smoke checks are implemented as test-only proof",
      "The human-review UI proof is implemented as a Settings-only synthetic local-state surface.",
      "The no-login/public-link contract is implemented separately as a pure non-issuance contract, the attachment/photo contract is implemented separately as a pure non-storage contract, and the AI runtime gate is implemented separately as a pure non-invocation contract; the next ladder item is the Limited pilot gate.",
      "Codex should keep moving on small verified slices instead of waiting on owner/exact-phrase approval.",
      "The implemented route adopts `evaluateCaseProofLabDirectoryApiPolicy` before any lab-directory store read and derives account scope server-side.",
      "`labDirectoryApiPolicy` must stay out of service, web client, and UI runtime paths except for the approved internal route.",
      "Do not choose unrelated Slice 26 work.",
      "Do not create duplicate verification-only commits unless tests changed or failed.",
      "Do not implement lower-layer runtime pieces out of order."
    ]) {
      expect(source.includes(phrase), phrase).toBe(true);
    }
  });

  it("records a completed and blocked scoreboard", () => {
    const source = readRepoFile(handoffDocPath);
    const requiredRows = [
      "Account scope endpoint | implemented backend-only",
      "Account scope web display | implemented Settings-only",
      "Lab directory SQL | implemented schema-only",
      "Lab directory restore-drill count | implemented metadata-only",
      "Lab directory flag | implemented disabled config-only",
      "Lab directory Postgres store | implemented read-only route-wired",
      "Lab directory API | implemented backend-only",
      "Lab directory web display | implemented Settings-only display",
      "Lab directory synthetic smoke checks | implemented test-only",
      "Lab exchange | not implemented"
    ];

    for (const row of requiredRows) {
      expect(source.includes(row), row).toBe(true);
    }
  });

  it("proves current runtime paths allow only approved lab-directory API artifacts", () => {
    const migrationFiles = sourceFilesUnder("sync-backend/src/db/migrations", [".sql"]);
    const configAndGateFiles = existingFiles([
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "scripts/web-sync-production-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs"
    ]);
    const dbFiles = existingFiles([
      "sync-backend/src/db/postgres.ts",
      "sync-backend/src/db/types.ts"
    ]);
    const backendRuntimeFiles = existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts"])
      .concat(sourceFilesUnder("sync-backend/src/routes"))
      .concat(sourceFilesUnder("sync-backend/src/services"))
      .concat(sourceFilesUnder("sync-backend/src/admin"))
      .concat(sourceFilesUnder("sync-backend/src/auth"))
      .concat(sourceFilesUnder("sync-backend/src/reporting"))
      .concat(sourceFilesUnder("sync-backend/src/validation"));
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
      filesContaining(
        dbFiles,
        /caseproof_lab_directory_entries|caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore|PostgresLabDirectoryStore|LabDirectoryStore|labDirectoryStore/iu,
        "lab-directory-db-store"
      )
    ).toEqual([]);
    expect(
      filesContaining(
        backendRuntimeFiles,
        /\/v1\/caseproof\/lab-directory|caseproof\/lab-directory|caseProofLabDirectoryApi|registerCaseProofLabDirectory|caseProofPostgresLabDirectoryStore|PostgresCaseProofLabDirectoryStore|PostgresLabDirectoryStore/iu,
        "lab-directory-backend-runtime"
      )
    ).toEqual([
      { relativePath: "sync-backend/src/app.ts", token: "lab-directory-backend-runtime" },
      { relativePath: "sync-backend/src/routes/caseProofLabDirectory.ts", token: "lab-directory-backend-runtime" }
    ]);
    expect(
      filesContaining(
        webRuntimeFiles,
        /\/v1\/caseproof\/lab-directory|listCaseProofLabDirectoryEntries|getCaseProofLabDirectoryEntry|CaseProof lab directory|labDirectoryEntries|seamlessExchangeEligible|manualPacketAllowed/iu,
        "lab-directory-web-runtime"
      )
    ).toEqual([
      { relativePath: "web/src/api/client.ts", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/App.tsx", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/domain/caseProofSyntheticTrialHandoffRehearsal.ts", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/domain/caseProofSyntheticTrialLabRoute.ts", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/pages/caseproof/CaseProofTypes.ts", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/pages/SettingsPage.tsx", token: "lab-directory-web-runtime" },
      { relativePath: "web/src/types.ts", token: "lab-directory-web-runtime" }
    ]);
  });

  it("reports negative assertion failures with only offending paths and matched tokens", () => {
    const offenders = findTokenUses(["sync-backend/tests/caseproofLabDirectoryImplementationHandoffDocs.test.ts"], [
      "caseproofLabDirectoryImplementationHandoffDocs"
    ]);

    expect(offenders).toEqual([
      {
        relativePath: "sync-backend/tests/caseproofLabDirectoryImplementationHandoffDocs.test.ts",
        token: "caseproofLabDirectoryImplementationHandoffDocs"
      }
    ]);
    expect(Object.keys(offenders[0] ?? {}).sort()).toEqual(["relativePath", "token"]);
    expect(JSON.stringify(offenders[0])).not.toContain("source");
  });

  it("keeps this handoff guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryImplementationHandoffDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
