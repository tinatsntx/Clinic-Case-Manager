import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDoc = "docs/caseproof-verified-lab-onboarding-live-lookup-plan.md";
const ownerReviewDoc = "docs/caseproof-verified-lab-onboarding-live-lookup-owner-review.md";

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

function matchingFiles(files: readonly string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file))).sort();
}

describe("CaseProof verified-lab onboarding and live-lookup planning docs", () => {
  it("keeps the planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines the planning gate without approving runtime behavior", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("Planning gate only");
    expect(plan).toContain(
      "does not perform live lookup, onboard labs, verify labs, write data, register routes, create UI, change auth, enable production flags, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or create PHI behavior"
    );
    expect(plan).toContain("Can the active doctor-office account safely resolve this selected lab-directory entry to one verified, active, linked CaseProof lab identity?");
    expect(plan).toContain("An affirmative lookup result would still be advisory.");
    expect(plan).toContain("not be send permission, lab acceptance, public-link approval, attachment approval, AI approval, pilot start, production approval, or PHI approval");
    expect(plan).toContain("The client must not be allowed to supply:");
    expect(plan).toContain("`accountId`");
    expect(plan).toContain("`activeAccountId`");
    expect(plan).toContain("`createdByAccountId`");
    expect(plan).toContain("`linkedCaseProofAccountId`");
    expect(plan).toContain("`userId`");
  });

  it("pins verified-lab identity to active scoped rows instead of display names or cached DTOs", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("the active account is a doctor-office account");
    expect(plan).toContain("the active account has exactly one valid active actor membership");
    expect(plan).toContain("the lab row is not deleted");
    expect(plan).toContain("`created_by_account_id` matches the active account ID");
    expect(plan).toContain("`entry_kind` is `caseproof_lab`");
    expect(plan).toContain("`connection_status` is `active`");
    expect(plan).toContain("`caseproof_verification_status` is `verified`");
    expect(plan).toContain("`linked_caseproof_account_id` is present");
    expect(plan).toContain("the linked account is a dental-lab account in good standing");
    expect(plan).toContain("Display name is never identity.");
    expect(plan).toContain("The existing lab-directory DTO omits account IDs and linked lab account IDs");
  });

  it("requires fail-closed handling for ambiguity, stale state, synthetic data, and VA exchange", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("duplicate or ambiguous active memberships");
    expect(plan).toContain("invalid or client-supplied account scope");
    expect(plan).toContain("duplicate active row match");
    expect(plan).toContain("foreign-created row");
    expect(plan).toContain("pending, revoked, inactive, blocked, unmanaged, or in-house lab row");
    expect(plan).toContain("synthetic row outside demo-only proof");
    expect(plan).toContain("VA external exchange without a separate owner/legal gate");
    expect(plan).toContain("stale lookup version or connection-state mismatch");
    expect(plan).toContain("any attempt to treat `seamless_exchange_candidate` as send, acceptance, or production approval");
    expect(plan).toContain("metadata-safe reason codes");
    expect(plan).toContain("must not echo raw rows, patient data, notes, OCR text, credentialed URLs, public URLs, attachment names, prompts, model responses, or free-form PHI");
  });

  it("keeps owner review separate from standing implementation approval", () => {
    const ownerReview = readRepoFile(ownerReviewDoc);

    expect(ownerReview).toContain("Review checklist only");
    expect(ownerReview).toContain("does not approve live lookup, lab onboarding, lab verification, routes, UI, writes, sends, lab exchange, public links, attachments, AI, production flags, pilot start, or PHI behavior");
    expect(ownerReview).toContain("active account scope is derived server-side");
    expect(ownerReview).toContain("duplicate or ambiguous active memberships fail closed");
    expect(ownerReview).toContain("display name is not identity");
    expect(ownerReview).toContain("`seamless_exchange_candidate` is not send permission, lab acceptance, or production approval");
    expect(ownerReview).toContain("Standing implementation approval keeps the engineering loop moving, but it is not approval for real lab onboarding");
  });

  it("keeps verified-lab onboarding and live lookup out of runtime files", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "web/nginx.conf",
      "web/index.html",
      "web/public/sw.js",
      "web/public/manifest.webmanifest",
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "project.yml",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db"),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofVerifiedLab|VerifiedLabOnboarding|CASEPROOF_VERIFIED_LAB|caseproof_verified_lab|verified_lab_lookup|lab_onboarding_runs|liveLookupAllowed|labOnboardingAllowed/u
      )
    ).toEqual([]);
  });
});
