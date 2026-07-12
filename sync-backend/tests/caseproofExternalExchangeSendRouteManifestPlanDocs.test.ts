import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDoc = "docs/caseproof-external-exchange-send-route-manifest-plan.md";
const ownerReviewDoc = "docs/caseproof-external-exchange-send-route-manifest-owner-review.md";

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

describe("CaseProof external exchange/send route-manifest planning docs", () => {
  it("keeps the route-manifest planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines a docs/static route-manifest plan without approving runtime behavior", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("Historical docs/static route-manifest planning guard");
    expect(plan).toContain(
      "did not register routes, parse request bodies, create API clients, create UI, write data, dispatch sends, exchange cases with labs, create status events, accept or hold cases, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior"
    );
    expect(plan).toContain("The answer is not permission to implement those routes.");
    expect(plan).toContain(
      "not permission to send, exchange, write, accept, hold, create status events, call delivery integrations, enable `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED`, or process PHI"
    );
  });

  it("pins the future route manifest candidates and disabled-before-parse behavior", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("There is no direct send route in this manifest.");
    expect(plan).toContain("POST` | `/v1/caseproof/external-exchange/drafts`");
    expect(plan).toContain("GET` | `/v1/caseproof/external-exchange/drafts/:draftId`");
    expect(plan).toContain("POST` | `/v1/caseproof/external-exchange/drafts/:draftId/confirm`");
    expect(plan).toContain("POST` | `/v1/caseproof/external-exchange/drafts/:draftId/cancel`");
    expect(plan).toContain("minimized metadata-only draft request");
    expect(plan).toContain("minimized explicit staff-confirmation metadata");
    expect(plan).toContain("operator` or stricter");
    expect(plan).toContain("server-derived active account scope with exactly one active actor membership");
    expect(plan).toContain("route absent or `404` before auth and before body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`");
    expect(plan).toContain("Later disabled-route proof registered only these documented draft candidates");
    expect(plan).toContain("The future `confirm` candidate still must not dispatch a send or exchange a case.");
  });

  it("restricts future request bodies to minimized metadata and rejects client boundary fields", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("action class from the pure non-dispatch contract");
    expect(plan).toContain("reviewed packet ID or draft ID");
    expect(plan).toContain("routing decision ID or version");
    expect(plan).toContain("target lab-directory entry ID");
    expect(plan).toContain("delivery-channel label");
    expect(plan).toContain("idempotency key");
    expect(plan).toContain("explicit staff-confirmation intent");
    expect(plan).toContain("must not accept account IDs, user IDs, actor IDs, roles, membership data, raw lab rows, linked CaseProof account IDs");
    expect(plan).toContain("patient identifiers, case notes, OCR text, image/file bytes, attachment names");
    expect(plan).toContain("Client-provided boundary fields must fail closed even when they match server values.");
  });

  it("requires disabled-route tests for malformed, oversized, attachment, public-link, AI, and delivery-shaped bodies", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("every candidate path returns `404`");
    expect(plan).toContain("unauthenticated requests still return `404`, not `401` or `403`");
    expect(plan).toContain("malformed JSON returns `404` and does not expose parser errors");
    expect(plan).toContain("oversized JSON returns `404` before body parsing");
    expect(plan).toContain("multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, and raw delivery payload requests return `404` before body parsing");
    expect(plan).toContain("query-string account, user, lab, role, approval, send, exchange, public-link, attachment, AI, or PHI boundary fields are ignored and still return `404`");
    expect(plan).toContain("no audit, log, metric, queue, database, email, SMS, portal, webhook, EDI, AI, upload, storage, or public-link side effect occurs");
  });

  it("keeps future enabled-route preconditions account-scoped, no-autosend, and separate from protected gates", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("exactly one active account scope for the request");
    expect(plan).toContain("active non-deleted account membership for the actor and account");
    expect(plan).toContain("duplicate or ambiguous active memberships fail closed");
    expect(plan).toContain("membership role is `operator` or stricter");
    expect(plan).toContain("all share the server-derived active account scope");
    expect(plan).toContain("the pure external exchange/send non-dispatch contract returns only a non-dispatch draft posture");
    expect(plan).toContain("no autosend after packet review, AI review, lab lookup, route decision, public-link eligibility, attachment upload, or pilot eligibility");
    expect(plan).toContain("public-link, attachment/photo, AI runtime, lab acceptance, status-event write, delivery integration, and production PHI gates remain separate");
    expect(plan).toContain("These preconditions are not implemented by this slice.");
  });

  it("pins future response fields to metadata-safe values with false operational switches", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("draft ID");
    expect(plan).toContain("routing decision version");
    expect(plan).toContain("packet-review version");
    expect(plan).toContain("false operational switches");
    expect(plan).toContain("must not contain patient identifiers");
    expect(plan).toContain("linked CaseProof account IDs");
    expect(plan).toContain("The later pure GET draft read contract narrows the read-draft response further");
    expect(plan).toContain("sendDispatchAllowed: false");
    expect(plan).toContain("labExchangeAllowed: false");
    expect(plan).toContain("statusEventWriteAllowed: false");
    expect(plan).toContain("labAcceptanceWriteAllowed: false");
    expect(plan).toContain("writesAllowed: false");
    expect(plan).toContain("routeEnablementAllowed: false");
    expect(plan).toContain("featureFlagEnablementAllowed: false");
    expect(plan).toContain("publicLinkAllowed: false");
    expect(plan).toContain("attachmentStorageAllowed: false");
    expect(plan).toContain("aiRuntimeAllowed: false");
    expect(plan).toContain("productionPhiEntryAllowed: false");
  });

  it("keeps the owner-review checklist separate from route implementation or send approval", () => {
    const ownerReview = readRepoFile(ownerReviewDoc);

    expect(ownerReview).toContain("Historical review checklist only for docs/static route-manifest planning");
    expect(ownerReview).toContain("standing implementation approval keeps the engineering loop moving");
    expect(ownerReview).toContain("did not approve route implementation, body parsing, API clients, UI, writes, external exchange, sends, lab acceptance, status events");
    expect(ownerReview).toContain("No route was registered by this docs/static slice.");
    expect(ownerReview).toContain("future `confirm` candidate is not a send or dispatch route");
    expect(ownerReview).toContain("Confirm duplicate or ambiguous active memberships fail closed?");
    expect(ownerReview).toContain("Confirm future route roles are `operator` or stricter?");
    expect(ownerReview).toContain("The standing approval is not treated as evidence that real sends, exchange, production PHI, or production flag enablement are operationally ready.");
  });

  it("keeps external-exchange route names limited to the disabled route proof", () => {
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
      "web/src/api/client.ts",
      "web/src/routes/routes.ts",
      "project.yml",
      ...sourceFilesUnder("sync-backend/src/routes"),
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]).filter(
        (file) =>
          file !== "scripts/web-sync-db-restore-drill.mjs" &&
          file !== "scripts/web-sync-caseproof-synthetic-staging-rollback.mjs"
      )
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /\/v1\/caseproof\/external-exchange|caseproof\/external-exchange|registerCaseProofExternalExchange|caseProofExternalExchange(?:Routes|Draft|RouteManifest|RoutePolicy)|CaseProofExternalExchange(?:Routes|Draft|RouteManifest|RoutePolicy)|externalExchange(?:Draft|Confirm|Cancel|Dispatch)|caseproof_external_exchange_(?:draft|route|delivery)|caseproof_exchange_drafts|caseproof_send_drafts|sendDispatchAllowed|externalExchangeDispatchAllowed|missingInfoSendAllowed|labAcceptanceWriteAllowed/u
      )
    ).toEqual(["sync-backend/src/app.ts", "sync-backend/src/routes/caseProofExternalExchange.ts"]);
  });

  it("keeps the route-manifest slice from adding write, delivery, public-link, attachment, AI, or PHI surfaces", () => {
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
        /caseproof_exchange_drafts|caseproof_external_exchange_drafts|caseproof_send_drafts|caseproof_delivery_jobs|caseproof_status_event_writes|caseproof_lab_acceptance_writes|caseProofExternalExchangeDraftStore|caseProofExternalExchangeDelivery|caseProofExternalExchangeDispatcher|externalExchangeDispatchAllowed|externalExchangeDeliveryAllowed|externalExchangeStatusWriteAllowed|routeEnablementAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
