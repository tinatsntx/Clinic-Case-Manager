import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const driftGuardDocPath = "docs/caseproof-lab-directory-approval-phrase-drift-guard.md";
const handoffDocPath = "docs/caseproof-lab-directory-implementation-handoff.md";

const canonicalApprovalPhrases = [
  {
    label: "sql",
    phrase:
      "Approved: create the schema-only CaseProof migration 019_caseproof_lab_directory.sql for tables caseproof_lab_directory_entries, with no runtime routes, writes, UI, production enablement, or PHI behavior.",
    requiredDocs: [
      driftGuardDocPath,
      handoffDocPath,
      "docs/caseproof-lab-directory-migration-readiness.md",
      "docs/caseproof-lab-directory-migration-owner-review.md",
      "docs/caseproof-lab-directory-implementation-dependency-matrix.md"
    ]
  },
  {
    label: "flag",
    phrase: "Approved: implement the disabled CaseProof lab directory runtime flag CASEPROOF_LAB_DIRECTORY_ENABLED.",
    requiredDocs: [
      driftGuardDocPath,
      handoffDocPath,
      "docs/caseproof-lab-directory-feature-flag-plan.md",
      "docs/caseproof-lab-directory-feature-flag-owner-review.md",
      "docs/caseproof-lab-directory-implementation-dependency-matrix.md"
    ]
  },
  {
    label: "store",
    phrase: "Approved: implement the read-only CaseProof Postgres lab directory store.",
    requiredDocs: [
      driftGuardDocPath,
      handoffDocPath,
      "docs/caseproof-postgres-lab-directory-store-plan.md",
      "docs/caseproof-postgres-lab-directory-store-owner-review.md",
      "docs/caseproof-lab-directory-implementation-dependency-matrix.md"
    ]
  },
  {
    label: "api",
    phrase: "Approved: implement the read-only internal CaseProof lab directory API routes.",
    requiredDocs: [
      driftGuardDocPath,
      handoffDocPath,
      "docs/caseproof-lab-directory-api-plan.md",
      "docs/caseproof-lab-directory-api-owner-review.md",
      "docs/caseproof-lab-directory-implementation-dependency-matrix.md"
    ]
  },
  {
    label: "web",
    phrase: "Approved: implement the read-only web CaseProof lab directory display.",
    requiredDocs: [
      driftGuardDocPath,
      handoffDocPath,
      "docs/caseproof-lab-directory-web-display-plan.md",
      "docs/caseproof-lab-directory-web-display-owner-review.md",
      "docs/caseproof-lab-directory-implementation-dependency-matrix.md"
    ]
  },
  {
    label: "smoke",
    phrase: "Approved: implement the synthetic CaseProof lab directory acceptance smoke checks.",
    requiredDocs: [
      driftGuardDocPath,
      handoffDocPath,
      "docs/caseproof-lab-directory-acceptance-smoke-plan.md",
      "docs/caseproof-lab-directory-acceptance-smoke-owner-review.md"
    ]
  }
] as const;

type Offender = Readonly<{
  relativePath: string;
  phrase: string;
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

function filesUnder(relativeDir: string, extensions = [".md"]): string[] {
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

function labDirectoryDocs(): string[] {
  return filesUnder("docs").filter((relativePath) =>
    /^docs\/caseproof-(?:lab-directory|postgres-lab-directory).+\.md$/u.test(relativePath)
  );
}

function approvedPhrasesInLine(line: string): string[] {
  const phrases: string[] = [];
  let searchFrom = 0;

  while (true) {
    const index = line.indexOf("Approved:", searchFrom);
    if (index === -1) {
      break;
    }

    const rawPhrase = line
      .slice(index)
      .replace(/[`|].*$/u, "")
      .replace(/\s+/gu, " ")
      .trim();

    if (rawPhrase !== "Approved:") {
      phrases.push(rawPhrase);
    }
    searchFrom = index + "Approved:".length;
  }

  return phrases;
}

function approvalPhraseOffenders(files: string[]): Offender[] {
  const canonical = new Set(canonicalApprovalPhrases.map(({ phrase }) => phrase));
  const offenders: Offender[] = [];

  for (const relativePath of files) {
    const lines = readRepoFile(relativePath).split(/\r?\n/u);
    for (const line of lines) {
      for (const phrase of approvedPhrasesInLine(line)) {
        if (!canonical.has(phrase)) {
          offenders.push({ relativePath, phrase });
        }
      }
    }
  }

  return offenders.sort((left, right) =>
    `${left.relativePath}:${left.phrase}`.localeCompare(`${right.relativePath}:${right.phrase}`)
  );
}

describe("CaseProof lab directory approval phrase drift docs", () => {
  it("keeps the drift guard doc present and linked from the handoff", () => {
    expect(existsSync(pathFor(driftGuardDocPath))).toBe(true);

    const handoff = readRepoFile(handoffDocPath);
    expect(handoff).toContain(driftGuardDocPath);
    expect(handoff).toContain("Every executable `Approved:` phrase in lab-directory docs must match the six canonical phrases exactly.");
  });

  it("records each canonical approval phrase in its owning docs", () => {
    for (const { label, phrase, requiredDocs } of canonicalApprovalPhrases) {
      for (const docPath of requiredDocs) {
        expect(readRepoFile(docPath).includes(phrase), `${label} phrase in ${docPath}`).toBe(true);
      }
    }
  });

  it("rejects non-canonical Approved phrases in lab-directory docs", () => {
    const offenders = approvalPhraseOffenders(labDirectoryDocs());

    expect(offenders).toEqual([]);
  });

  it("documents standing approval while preserving canonical phrase anchors", () => {
    const combined = `${readRepoFile(driftGuardDocPath)}\n${readRepoFile(handoffDocPath)}`;

    for (const phrase of [
      "Tina's standing approval now unlocks continued movement without waiting on new exact phrases",
      "canonical phrases remain audit anchors",
      "do not invent near-miss historical approval text",
      "Do not treat checklist prompts that start with `Approve` as implementation approval.",
      "Do not infer production enablement, writes, lab exchange"
    ]) {
      expect(combined.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps this approval-phrase guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofLabDirectoryApprovalPhraseDriftDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
