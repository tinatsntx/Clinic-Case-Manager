import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const checklistPath = "docs/caseproof-pilot-readiness-owner-go-no-go-packet-evidence-checklist.md";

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

describe("CaseProof pilot readiness owner go/no-go packet checklist", () => {
  it("keeps the checklist present and explicitly non-runtime", () => {
    expect(existsSync(pathFor(checklistPath))).toBe(true);

    const checklist = readRepoFile(checklistPath);

    for (const phrase of [
      "Docs/static planning guard only",
      "does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, change auth, change role/MFA enforcement, provision users, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, create alerts, send notifications, schedule follow-ups, assign work, trigger escalation action, create support tickets, create incident records, run backup jobs, run restore jobs, export logs, or change production configuration",
      "The checklist is not a runtime source of truth",
      "owner-reviewed go/no-go packet evidence",
      "Standing implementation approval is not PHI owner GO",
      "A green local test, a green CI run, this checklist, or an owner go/no-go packet template alone cannot approve PHI entry",
      "After this checklist, the final pre-entry packet handoff evidence checklist is now complete as a docs/static planning guard"
    ]) {
      expect(checklist).toContain(phrase);
    }
  });

  it("ties owner go/no-go packet evidence to existing pilot, PHI, and security docs", () => {
    const checklist = readRepoFile(checklistPath);

    for (const reference of [
      "docs/caseproof-pilot-readiness-baa-vendor-posture-checklist.md",
      "docs/caseproof-pilot-readiness-backup-restore-log-review-checklist.md",
      "docs/caseproof-pilot-readiness-role-mfa-matrix-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md",
      "docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md",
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

    expect(readRepoFile("docs/caseproof-pilot-readiness-limited-pilot-one-case-scope-evidence-checklist.md")).toContain(
      checklistPath
    );
    expect(readRepoFile("docs/caseproof-pilot-readiness-final-pre-entry-packet-handoff-evidence-checklist.md")).toContain(
      checklistPath
    );
    expect(readRepoFile("docs/web-sync/phi-pilot-go-no-go.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/phi-production-runbook.md")).toContain(checklistPath);
    expect(readRepoFile("docs/web-sync/security-and-compliance-checklist.md")).toContain(
      "Review the owner go/no-go packet as metadata-only evidence before any pilot entry"
    );
  });

  it("requires explicit owner go/no-go packet fields", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "packet label",
      "owner decision authority",
      "clinical owner",
      "technical owner",
      "pilot support owner",
      "stop-entry authority",
      "rollback owner",
      "resume authority owner",
      "evidence owner",
      "decision recorder",
      "approved decision labels: `GO`, `NO-GO`, or `DEFER`",
      "final owner review date",
      "decision window",
      "approved doctor-office account label",
      "approved lab or route label",
      "approved route-type label from `docs/caseproof-limited-pilot-gate.md`",
      "one-case scope artifact label",
      "one-case cap",
      "non-synthetic scope",
      "BAA/vendor posture artifact label",
      "backup/restore and log-review artifact label",
      "role/MFA readiness artifact label",
      "support/on-call artifact label",
      "PHI production resource gate pass label",
      "final smoke evidence label",
      "fresh backup or snapshot label",
      "kill-criteria review label",
      "rollback path label",
      "resume criteria label",
      "no-go or defer reason label",
      "post-decision evidence label",
      "final owner go/no-go packet status"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires metadata-only go/no-go matrix rows", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "The owner-held go/no-go packet matrix must include one metadata-only row for each required evidence domain",
      "evidence domain label",
      "required owner role",
      "owner reviewer",
      "owner-held artifact label",
      "required freshness window",
      "review date",
      "`PASS`, `BLOCKED`, or `DEFERRED` status",
      "blocker label",
      "decision impact",
      "allowed next action label",
      "disallowed next action label",
      "rollback or stop-entry dependency",
      "final disposition",
      "must not contain the real case, patient details, lab contact details, staff roster, screenshots, raw logs, raw payloads, the owner signature, or the owner-held go/no-go packet itself"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("requires prior checklist completion, exactly-one scope, owner decision, smoke, backup, support, and PHI gate controls", () => {
    const checklist = readRepoFile(checklistPath);

    for (const required of [
      "every prior CaseProof pilot-readiness checklist is complete and owner-reviewed",
      "exactly one doctor-office account is approved for the pilot",
      "exactly one lab or route target is approved for the pilot",
      "exactly one route-type label is approved for the pilot",
      "exactly one case slot is approved for the pilot",
      "the one-case cap is explicit and owner-reviewed",
      "non-synthetic scope is explicit and owner-reviewed",
      "the approved route type is one of `read_only_web`, `manual_case_entry`, or `iphone_backup_import`",
      "BAA/vendor, backup/restore, log-review, role/MFA, support/on-call, one-case scope, final smoke, fresh backup/snapshot, and PHI production resource gate evidence are complete",
      "the PHI production resource gate pass is tied to the exact owner-reviewed environment labels",
      "the owner decision is one of `GO`, `NO-GO`, or `DEFER`",
      "the owner decision is recorded outside this repository as a metadata-only artifact label",
      "the owner can stop entry after zero or one case without waiting for a code change",
      "rollback and resume criteria are tied to owner-reviewed evidence, not staff convenience",
      "final owner go/no-go reviews the one-case scope evidence together with all CaseProof pilot-readiness checklists"
    ]) {
      expect(checklist).toContain(required);
    }
  });

  it("fails closed on ambiguous decision authority, stale evidence, unsafe scope, production drift, and PHI leakage", () => {
    const checklist = readRepoFile(checklistPath);

    for (const failClosed of [
      "owner decision authority, clinical owner, technical owner, support owner, stop-entry authority, rollback owner, resume authority, evidence owner, or decision recorder is missing",
      "any required evidence domain is missing, stale, oral-only, ambiguous, unreviewed, broader than the approved pilot scope, or stored with real identifiers in the repository",
      "account scope is missing, stale, oral-only, ambiguous, broader than one account, or stored with real identifiers in the repository",
      "lab or route scope is missing, stale, oral-only, ambiguous, broader than one lab or route, pending, revoked, blocked, or stored with real contact details in the repository",
      "more than one case, account, lab, route target, route-type label, case-intake method, active pilot window, or owner decision is approved",
      "the `GO`, `NO-GO`, or `DEFER` decision label is missing or conflicts with evidence status",
      "the PHI production resource gate has not passed for the exact owner-reviewed environment labels",
      "the target environment labels reference dev, staging, test, synthetic, rehearsal, prod-rehearsal, or any non-PHI production resource",
      "VA/commercial mixing is possible from the proposed account, lab, route, case, support, or operator scope",
      "demo/synthetic production routing is possible from the proposed scope",
      "client-supplied `accountId`, `labId`, route, or shortcut fields could override server-held scope",
      "a `seamless_exchange_candidate` label is treated as send, exchange, lab acceptance, or production approval",
      "support/on-call, role/MFA, backup/restore, log-review, BAA/vendor, one-case scope, PHI production resource gate, fresh backup/snapshot, final smoke, rollback, stop-entry, or resume evidence is incomplete",
      "the packet would require committing patient identifiers, real case details, staff rosters, screenshots, raw logs, raw payloads, tokens, credentialed URLs, database URLs, signatures, or PHI",
      "final GO depends on standing implementation approval, a green local test, a green CI run, or this checklist alone",
      "PHI owner GO would be reused to approve unrelated iPhone sync, lab row import, public/no-login links, AI review, attachment storage, live lab exchange, or broader production behavior"
    ]) {
      expect(checklist).toContain(failClosed);
    }
  });

  it("keeps the checklist from approving runtime behavior, PHI entry, pilot start, writes, sends, exports, jobs, or vendor actions", () => {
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
      "exports or production list generation",
      "uploads, downloads, previews, or attachment storage",
      "AI/model calls",
      "OCR, prompt, response, or AI-result storage",
      "runtime alert creation",
      "notification sends",
      "follow-up scheduling",
      "escalation action",
      "work assignment",
      "resolution action",
      "closure action",
      "archive action",
      "remake/rework event writes",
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

  it("keeps owner go/no-go packet planning out of runtime, config, route, client, deploy, and native surfaces", () => {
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
        /caseproof-pilot-readiness-owner-go-no-go-packet|caseProofPilotReadinessOwnerGoNoGoPacket|pilotReadinessOwnerGoNoGoPacket|CASEPROOF_PILOT_OWNER_GO_NO_GO|OWNER_GO_NO_GO_PACKET_ENABLED|pilotOwnerGoNoGoPacketAllowed:\s*true/u
      )
    ).toEqual([]);
  });

  it("records the Slice 408 planning marker in roadmap and status docs", () => {
    const roadmap = readRepoFile("docs/caseproof-platform-roadmap.md");
    const status = readRepoFile("docs/vision-goal-loop-status.md");

    expect(roadmap).toContain("Pilot Readiness owner go/no-go packet evidence checklist planning");
    expect(roadmap).toContain(checklistPath);
    expect(status).toContain("Slice 408 current local status");
    expect(status).toContain("owner go/no-go packet evidence checklist planning");
  });
});
