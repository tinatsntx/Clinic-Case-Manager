import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx", ".js", ".mjs", ".css"]): string[] {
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

function matchingFiles(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file))).sort();
}

describe("CaseProof human-review UI proof boundary", () => {
  it("keeps the proof bounded to Settings while web-local", () => {
    const webRuntimeFiles = sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/"));
    const backendRuntimeFiles = sourceFilesUnder("sync-backend/src");

    expect(matchingFiles(webRuntimeFiles, /CaseProof human review|caseProofHumanReview|settings-human-review/u)).toEqual([
      "web/src/domain/caseProofHumanReviewPreview.ts",
      "web/src/pages/SettingsPage.tsx",
      "web/src/pages/caseproof/CaseProofTrialWorkbench.tsx",
      "web/src/styles/app.css"
    ]);
    expect(matchingFiles(backendRuntimeFiles, /CaseProof human review|caseProofHumanReview|settings-human-review/u)).toEqual([]);
    const clientSource = readRepoFile("web/src/api/client.ts")
      .replaceAll("continue_human_review", "")
      .replaceAll("requires_human_review", "")
      .replaceAll("humanReviewRequired", "");
    expect(clientSource).not.toMatch(
      /human[-_]?review|caseProofHumanReview/iu
    );
    expect(readRepoFile("web/src/routes/routes.ts")).not.toMatch(/human[-_]?review|caseProofHumanReview/iu);
  });

  it("keeps the Settings proof local-only with no send, storage, AI, upload, or PHI-shaped fields", () => {
    const settings = readRepoFile("web/src/pages/SettingsPage.tsx");
    const start = settings.indexOf('aria-label="CaseProof human review proof"');
    const end = settings.indexOf('aria-label="About"', start);
    const section = settings.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(settings).toContain("getSyntheticCaseProofHumanReviewPreview");
    expect(settings).toContain("initialCaseProofHumanReviewDecisions");
    expect(section).toContain('aria-label="CaseProof human review detail choices"');
    expect(section).toContain("CaseProof human review choices");
    expect(section).toContain("humanReviewAttentionSummary");
    expect(section).toContain("Needs review:");
    expect(section).toContain("Collapsed by default; requirement evidence and local-only decisions");
    expect(section).toContain("radiogroup");
    expect(section).toContain("draftStateLabel");
    expect(section).toContain("exchangeLabel");
    expect(readRepoFile("web/src/domain/caseProofHumanReviewPreview.ts")).toContain("Missing-info draft only");
    expect(readRepoFile("web/src/domain/caseProofHumanReviewPreview.ts")).toContain("No exchange action");
    expect(section).not.toMatch(/\/v1\/|apiClient|fetch\(|localStorage|sessionStorage|window\.location|history\.|<button|<a\b|href=/iu);
    expect(section).not.toMatch(/send|exchangeEligible|approve|production|upload|storageRef|base64|modelCall|ocr|aiResult|diagnosis|treatment|clinical|PHI/iu);
    expect(section).not.toMatch(/patientData|caseData|attachmentData|rawDbRow|payload|credentialedUrl|token/iu);
  });

  it("keeps the view model synthetic, defensive, and payload-free", () => {
    const source = readRepoFile("web/src/domain/caseProofHumanReviewPreview.ts");

    expect(source).toContain("synthetic: true");
    expect(source).toContain("review.synthetic-settings");
    expect(source).toContain("requirements: syntheticPreview.requirements.map");
    expect(source).not.toMatch(/localStorage|sessionStorage|fetch\(|\/v1\/|upload|storageRef|base64|modelCall|ocr|aiResult|PHI/iu);
  });
});
