import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDoc = "docs/caseproof-external-exchange-send-gate-plan.md";
const ownerReviewDoc = "docs/caseproof-external-exchange-send-gate-owner-review.md";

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

describe("CaseProof external exchange and send gate planning docs", () => {
  it("keeps the planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines the planning gate without approving exchange, sends, writes, or PHI behavior", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("Planning gate only");
    expect(plan).toContain(
      "does not exchange cases with labs, send messages, create status events, accept cases, register routes, create UI, write data, change auth, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior"
    );
    expect(plan).toContain("Can this human-reviewed CaseProof action be prepared for a later explicitly confirmed external exchange or send?");
    expect(plan).toContain("would still be a draft posture");
    expect(plan).toContain("not send a case, email, text, portal message, public link, attachment, AI result, lab acceptance, hold, status update, production approval, pilot start, or PHI payload");
  });

  it("pins allowed action classes as planning labels only", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("CaseProof-to-CaseProof case packet submission");
    expect(plan).toContain("CaseProof lab missing-info request");
    expect(plan).toContain("CaseProof lab status event");
    expect(plan).toContain("CaseProof lab accept or hold response");
    expect(plan).toContain("unmanaged-lab manual packet handoff");
    expect(plan).toContain("unmanaged-lab missing-info request handoff");
    expect(plan).toContain("in-house lab internal status handoff");
    expect(plan).toContain("These labels are planning labels only.");
    expect(plan).toContain("They are not API route names, UI actions, feature flags, job names, queue topics, permission grants, or delivery instructions.");
  });

  it("requires verified-lab lookup, human review, staff confirmation, and no-autosend controls", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("verified-lab onboarding/live-lookup gate for CaseProof lab exchange");
    expect(plan).toContain("current `seamless_exchange_candidate` routing decision");
    expect(plan).toContain("missing-info draft in `draft_only` state before any request is sent");
    expect(plan).toContain("explicit staff confirmation for each send or exchange");
    expect(plan).toContain("`seamless_exchange_candidate` is not send permission.");
    expect(plan).toContain("A complete packet is not send permission.");
    expect(plan).toContain("A missing-info draft is not send permission.");
    expect(plan).toContain("A lab-directory verified status is not send permission.");
    expect(plan).toContain("No-Autosend Rules");
    expect(plan).toContain("background automatic sends");
    expect(plan).toContain("implicit send after packet review");
    expect(plan).toContain("implicit send after AI review");
    expect(plan).toContain("implicit send after lab lookup");
    expect(plan).toContain("implicit send after route decision");
  });

  it("keeps public links, attachments, AI, lab acceptance, and VA exchange behind separate gates", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("owner-approved VA external-exchange policy when the source account is a VA clinic");
    expect(plan).toContain("public link use without a separate public-link runtime gate");
    expect(plan).toContain("attachment or photo use without a separate attachment/photo runtime gate");
    expect(plan).toContain("AI/model use without a separate AI runtime gate");
    expect(plan).toContain("any attempt to treat lab acceptance as office send approval or office send as lab acceptance");
    expect(plan).toContain("Blocked results should use safe reason codes only.");
  });

  it("keeps owner review separate from standing implementation approval", () => {
    const ownerReview = readRepoFile(ownerReviewDoc);

    expect(ownerReview).toContain("Review checklist only");
    expect(ownerReview).toContain("does not approve external exchange, sends, lab acceptance, status events, missing-info sends, routes, UI, writes, public links, attachments, AI, production flags, pilot start, or PHI behavior");
    expect(ownerReview).toContain("`seamless_exchange_candidate` is not send permission");
    expect(ownerReview).toContain("missing-info drafts remain `draft_only` until a separate staff confirmation");
    expect(ownerReview).toContain("no background, scheduled, bulk, retry, AI-triggered, lookup-triggered, route-triggered, or pilot-triggered autosend exists");
    expect(ownerReview).toContain("lab acceptance or hold is a separate lab-side action, not office send approval");
    expect(ownerReview).toContain("Standing implementation approval keeps the engineering loop moving, but it is not approval for real sends");
  });

  it("keeps external exchange and send runtime tokens out of runtime files", () => {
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
        /caseProofExternalExchangeSendGate|CASEPROOF_EXTERNAL_EXCHANGE_ENABLED|caseproof_exchange_deliveries|caseproof_status_events|externalExchangeDispatchAllowed|labAcceptanceWriteAllowed|sendDispatchAllowed|missingInfoSendAllowed/u
      )
    ).toEqual([
      "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
      "deploy/render/web-sync-caseproof-synthetic-tester.yaml",
      "deploy/render/web-sync-phi-production.yaml",
      "deploy/render/web-sync-prod-rehearsal.yaml",
      "deploy/render/web-sync-render.yaml",
      "scripts/caseproof-hosted-admission-preflight.mjs",
      "scripts/caseproof-synthetic-tester-admission-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/config.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts"
    ]);
  });

  it("does not add CaseProof delivery, public-link, attachment, AI, or write surfaces", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
      "sync-backend/src/config.ts",
      "sync-backend/.env.example",
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "project.yml",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]).filter(
        (file) =>
          file !== "scripts/web-sync-db-restore-drill.mjs" &&
          file !== "scripts/web-sync-caseproof-synthetic-staging-rollback.mjs"
      ),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /CASEPROOF_.*=true|CASEPROOF_.*EXCHANGE|caseProofExternalExchange|caseproof_exchange|caseproof_send|caseproof_delivery|caseproof_status_event|caseproof_lab_acceptance|labAcceptanceWriteAllowed|sendDispatchAllowed|missingInfoSendAllowed|externalExchangeDispatchAllowed|caseProof.*Autosend|caseProof.*PublicLink.*Exchange|caseProof.*Attachment.*Exchange|caseProof.*Ai.*Exchange/iu
      )
    ).toEqual([
      "ai-proxy/README.md",
      "deploy/render/web-sync-caseproof-synthetic-staging.yaml",
      "deploy/render/web-sync-caseproof-synthetic-tester.yaml",
      "deploy/render/web-sync-phi-production.yaml",
      "deploy/render/web-sync-prod-rehearsal.yaml",
      "deploy/render/web-sync-render.yaml",
      "scripts/caseproof-hosted-admission-preflight.mjs",
      "scripts/caseproof-synthetic-tester-admission-preflight.mjs",
      "scripts/web-sync-phi-production-gate.mjs",
      "scripts/web-sync-production-preflight.mjs",
      "sync-backend/.env.example",
      "sync-backend/src/config.ts",
      "sync-backend/src/routes/caseProofExternalExchange.ts",
      "sync-backend/src/routes/caseProofRuntimePosture.ts",
      "web/src/domain/caseProofSyntheticTrialHandoffInspection.ts"
    ]);
  });
});
