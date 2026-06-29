import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md";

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

describe("CaseProof pilot readiness role/MFA matrix checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth integration, enforce MFA, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration",
      "The checklist is not a runtime source of truth",
      "backend-verified OIDC claims",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, a role matrix, an MFA policy label, or this checklist alone cannot approve PHI entry",
      "After this checklist, the next safe pilot-readiness slice should stay docs/static"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties role and MFA evidence to existing pilot, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md",
      "docs/caseproof-limited-pilot-gate.md",
      "docs/caseproof-limited-pilot-owner-review.md",
      "docs/web-sync/phi-pilot-go-no-go.md",
      "docs/web-sync/phi-production-runbook.md",
      "docs/web-sync/production-oidc-provider-setup.md",
      "docs/web-sync/security-and-compliance-checklist.md",
      "docs/web-sync/synthetic-staging-deployment-checklist.md",
      "sync-backend/src/types.ts",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(checklist).toContain(reference);
    }

    expect(readRepoFile("docs/caseproof-limited-pilot-gate.md")).toContain("role roster and MFA policy approved");
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Suggested starting roles: read-only viewer, clinic operator, admin, support/auditor"
    );
    expect(readRepoFile("docs/web-sync/production-oidc-provider-setup.md")).toContain("OIDC_ROLE_CLAIM");
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain("OIDC_MFA_CLAIM");
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain("OIDC_REQUIRED_MFA_VALUE");
  });

  it("requires explicit role roster, OIDC, MFA, onboarding, offboarding, and smoke evidence", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "access roster owner",
      "role mapping owner",
      "MFA policy owner",
      "onboarding owner",
      "offboarding owner",
      "emergency access owner",
      "identity provider tenant/app label",
      "backend OIDC issuer label",
      "backend OIDC audience label",
      "backend OIDC JWKS label",
      "configured `OIDC_ROLE_CLAIM`",
      "configured `OIDC_MFA_CLAIM`, or an explicit owner-reviewed reason why no MFA claim is used",
      "configured `OIDC_REQUIRED_MFA_VALUE` when `OIDC_MFA_CLAIM` is set",
      "exact role-claim mapping for `viewer`, `operator`, and `admin`",
      "approved pilot user roster label",
      "least-privilege role matrix",
      "MFA enrollment or conditional-access policy label",
      "onboarding checklist owner-held artifact label",
      "offboarding and revocation checklist owner-held artifact label",
      "`/v1/me` role verification result for each approved role",
      "role-limited smoke result for viewer read-only access",
      "role-limited smoke result for operator pilot-case action scope",
      "role-limited smoke result for admin pilot-support scope",
      "audit metadata verification result",
      "final role/MFA readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only matrix rows without committing the roster", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "roster row label",
      "account label",
      "auth mode, which must be `oidc` for PHI pilot access",
      "actor label",
      "assigned role, limited to `viewer`, `operator`, or `admin`",
      "access reason",
      "approved route or workflow boundary",
      "MFA policy applied",
      "role assignment source",
      "assignment reviewer",
      "onboarding status",
      "offboarding and revocation path",
      "allowed actions",
      "explicitly disallowed actions",
      "emergency or break-glass exception status",
      "access start date",
      "access end or re-review date",
      "The committed repository may record only matrix labels, role names, PASS/FAIL summaries, counts, dates, and owner-held artifact labels",
      "must not contain the roster itself"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on weak roles, missing MFA, dev auth, token mode, and unsafe access evidence", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "access roster owner, role mapping owner, MFA policy owner, onboarding owner, offboarding owner, emergency access owner, or evidence owner is missing",
      "role roster is missing, stale, oral-only, ambiguous, broader than the approved pilot scope, or stored in the repository",
      "service account, break-glass account, platform admin, support account, or shared account can reach pilot PHI without owner-reviewed evidence",
      "role claims are missing, unsupported, ambiguous, client-supplied, browser-header-derived, or mapped outside `viewer`, `operator`, and `admin`",
      "MFA evidence is missing, oral-only, not active for the approved pilot actors, or not tied to the production PHI identity provider",
      "`OIDC_MFA_CLAIM` is configured without an exact `OIDC_REQUIRED_MFA_VALUE`",
      "dev auth, token mode, synthetic IdP, or shared bearer credentials would be used for PHI pilot access",
      "viewer can write, operator can exceed the approved route/one-case cap, or admin can bypass owner GO and production gates",
      "audit metadata cannot prove actor, role, account, safe action label, timestamp, and source client without exposing PHI",
      "any evidence requires committing rosters, staff names, emails, screenshots, raw claims, raw logs, tokens, credentialed URLs, real identifiers, or PHI"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving auth changes, user provisioning, runtime behavior, jobs, exports, or PHI entry", () => {
    const checklist = readRepoFile(checklistPath);

    for (const forbiddenApproval of [
      "production flag enablement",
      "PHI entry",
      "pilot start",
      "auth integration changes",
      "role/MFA enforcement changes",
      "user provisioning",
      "Entra app assignment changes",
      "emergency access activation",
      "public/no-login links",
      "lab exchange",
      "lab acceptance",
      "status-event writes",
      "write paths",
      "automatic sends",
      "uploads, downloads, previews, or attachment storage",
      "AI/model calls",
      "OCR, prompt, response, or AI-result storage",
      "account switching runtime",
      "account-scoped case filtering",
      "operational routing decisions",
      "paid/destructive/vendor actions",
      "backup job creation",
      "restore job execution",
      "log export or retention job execution"
    ]) {
      expect(checklist).toContain(forbiddenApproval);
    }
  });

  it("keeps role/MFA planning out of runtime, config, route, client, deploy, and native surfaces", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/Dockerfile",
      "web/Dockerfile",
      "web/nginx.conf",
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db"),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /caseproof-pilot-readiness-role-mfa-matrix|caseProofPilotReadinessRoleMfaMatrix|pilotReadinessRoleMfaMatrix|CASEPROOF_PILOT_ROLE_MFA|ROLE_MFA_MATRIX_ENABLED|pilotRoleMfaAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 405 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness role/MFA matrix evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 405 previous local status");
    expect(status).toContain("role/MFA matrix evidence checklist planning");
  });
});
