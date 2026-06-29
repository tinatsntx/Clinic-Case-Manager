import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md";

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

describe("CaseProof pilot readiness limited-pilot one-case scope checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, run backup jobs, run restore jobs, export logs, or change production configuration",
      "The checklist is not a runtime source of truth",
      "owner-reviewed one-case scope evidence",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, or this checklist alone cannot approve PHI entry",
      "After this checklist, the pilot owner go/no-go packet evidence checklist is now complete as a docs/static planning guard"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties one-case scope evidence to existing pilot, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md",
      "docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md",
      "docs/caseproof-limited-pilot-gate.md",
      "docs/caseproof-limited-pilot-owner-review.md",
      "docs/web-sync/phi-pilot-go-no-go.md",
      "docs/web-sync/phi-production-runbook.md",
      "docs/web-sync/security-and-compliance-checklist.md",
      "docs/web-sync/risk-register.md",
      "scripts/web-sync-phi-production-gate.mjs"
    ]) {
      expect(checklist).toContain(reference);
    }

    const limitedPilotGate = readRepoFile("docs/caseproof-limited-pilot-gate.md");
    expect(limitedPilotGate).toContain("exactly one doctor-office account");
    expect(limitedPilotGate).toContain("exactly one CaseProof lab directory entry");
    expect(limitedPilotGate).toContain("exactly one route type");
    expect(limitedPilotGate).toContain("a one-case cap");
    expect(limitedPilotGate).toContain("non-synthetic scope");
    expect(limitedPilotGate).toContain("owner GO recorded as metadata");
    expect(limitedPilotGate).toContain("support owner assigned");
    expect(limitedPilotGate).toContain("`read_only_web`");
    expect(limitedPilotGate).toContain("`manual_case_entry`");
    expect(limitedPilotGate).toContain("`iphone_backup_import`");

    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Keep limited pilots scoped to one owner-approved case until go/no-go evidence is complete"
    );
  });

  it("requires explicit one-case scope evidence fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "pilot label",
      "one-case scope owner",
      "clinical owner",
      "technical owner",
      "pilot support owner",
      "stop-entry authority",
      "rollback owner",
      "resume authority owner",
      "evidence owner",
      "approved doctor-office account label",
      "approved lab or route label",
      "approved route-type label from `docs/caseproof-limited-pilot-gate.md`",
      "one-case cap",
      "non-synthetic scope",
      "owner GO recorded as metadata",
      "approved case-intake method label",
      "permitted PHI field boundary label",
      "explicitly disallowed data class labels",
      "approved start window",
      "approved end window",
      "pre-entry checklist artifact label",
      "role/MFA readiness artifact label",
      "backup/restore and log-review artifact label",
      "support/on-call artifact label",
      "BAA/vendor posture artifact label",
      "PHI production resource gate pass label",
      "final smoke evidence label",
      "fresh backup or snapshot label",
      "final pre-entry owner review date",
      "final one-case readiness status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires exactly one metadata-only case matrix row", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held one-case scope matrix must include exactly one metadata-only case row",
      "case slot label",
      "doctor-office account label",
      "lab or route label",
      "route-type label",
      "case-intake source label",
      "allowed actor role labels",
      "allowed action labels",
      "disallowed action labels",
      "allowed data-field labels",
      "excluded data-field labels",
      "required smoke check labels",
      "required log-review labels",
      "required backup or snapshot check labels",
      "stop condition",
      "rollback path label",
      "resume authority",
      "final readiness result",
      "must not contain the real case, the patient, the lab contact, the staff roster, screenshots, raw logs, or the one-case evidence packet itself"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires one-account, one-lab, one-route, one-case, smoke, backup, support, and owner-go controls", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "exactly one doctor-office account is approved for the pilot",
      "exactly one lab or route target is approved for the pilot",
      "exactly one route-type label is approved for the pilot",
      "exactly one case slot is approved for the pilot",
      "the one-case cap is explicit and owner-reviewed",
      "non-synthetic scope is explicit and owner-reviewed",
      "owner GO recorded as metadata is required before any PHI entry",
      "the approved route type is one of `read_only_web`, `manual_case_entry`, or `iphone_backup_import`",
      "the approved case-intake method is written down before any PHI entry",
      "the permitted PHI field boundary is written down without committing real PHI",
      "support/on-call, rollback, resume, backup/log, role/MFA, BAA/vendor, smoke, and PHI production gate evidence are complete before owner GO",
      "the owner can stop entry after zero or one case without waiting for a code change",
      "rollback and resume are tied to owner-reviewed evidence, not staff convenience",
      "any iPhone backup import path remains separately gated by the import runbook and owner-approved import window",
      "any manual entry path starts with one limited pilot case only",
      "final owner go/no-go reviews the one-case scope evidence together with all CaseProof pilot-readiness checklists"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on ambiguous scope, unsafe shortcuts, synthetic production routing, missing evidence, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "one-case scope owner, clinical owner, technical owner, support owner, stop-entry authority, rollback owner, resume authority, or evidence owner is missing",
      "account scope is missing, stale, oral-only, ambiguous, broader than one account, or stored with real identifiers in the repository",
      "lab or route scope is missing, stale, oral-only, ambiguous, broader than one lab or route, pending, revoked, blocked, or stored with real contact details in the repository",
      "pending/revoked/blocked labs are included in the proposed pilot scope",
      "more than one case, account, lab, route target, route-type label, case-intake method, or active pilot window is approved",
      "VA/commercial mixing is possible from the proposed account, lab, route, or case scope",
      "demo/synthetic production routing is possible from the proposed scope",
      "client-supplied accountId or labId shortcut fields would be needed to make the pilot work",
      "a `seamless_exchange_candidate` label is treated as send, exchange, lab acceptance, or production approval",
      "a future AI, attachment, delivery, public-link, or lab-exchange vendor is implied by general approval",
      "approved actors, allowed actions, disallowed actions, allowed data fields, excluded data fields, smoke checks, log-review checks, backup/snapshot checks, stop condition, rollback path, or resume authority are missing",
      "support/on-call, role/MFA, backup/restore, log-review, BAA/vendor, PHI production resource gate, fresh backup/snapshot, final smoke, or final owner GO evidence is incomplete",
      "the one-case evidence would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, tokens, credentialed URLs, database URLs, or PHI",
      "any support, admin, break-glass, import, route, or lab path could bypass owner GO, account isolation, role/MFA, backup/log review, production gates, or the one-case cap"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving runtime behavior, PHI entry, pilot start, writes, sends, jobs, exports, or vendor actions", () => {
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
      "case creation",
      "automatic sends",
      "missing-info draft sends",
      "uploads, downloads, previews, or attachment storage",
      "AI/model calls",
      "OCR, prompt, response, or AI-result storage",
      "runtime alert creation",
      "notification sends",
      "follow-up scheduling",
      "escalation action",
      "work assignment",
      "support ticket creation",
      "incident record creation",
      "backup job creation",
      "restore job execution",
      "log export or retention job execution",
      "account switching runtime",
      "account-scoped case filtering",
      "operational routing decisions",
      "paid/destructive/vendor actions"
    ]) {
      expect(checklist).toContain(forbiddenApproval);
    }
  });

  it("keeps one-case scope planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-limited-pilot-one-case-scope|caseProofPilotReadinessLimitedPilotOneCaseScope|pilotReadinessLimitedPilotOneCaseScope|CASEPROOF_PILOT_ONE_CASE_SCOPE|ONE_CASE_SCOPE_ENABLED|pilotOneCaseScopeAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 407 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness limited-pilot one-case scope evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 407 current local status");
    expect(status).toContain("limited-pilot one-case scope evidence checklist planning");
  });
});
