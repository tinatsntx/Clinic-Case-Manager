import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const readinessDoc = "docs/caseproof-external-exchange-request-body-parser-readiness.md";
const ownerReviewDoc = "docs/caseproof-external-exchange-request-body-parser-readiness-owner-review.md";
const parserProofDoc = "docs/caseproof-external-exchange-request-body-parser-proof.md";
const approvedReadOnlyDraftStoreRuntimeConsumers = [
  "sync-backend/src/app.ts",
  "sync-backend/src/routes/caseProofExternalExchange.ts"
];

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
  extensions = [".ts", ".tsx", ".mjs", ".js", ".json", ".md", ".yml", ".yaml", ".swift"]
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

describe("CaseProof external exchange request-body parser readiness", () => {
  it("keeps parser-readiness documents present as non-approval guardrails", () => {
    expect(existsSync(pathFor(readinessDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
    expect(existsSync(pathFor(parserProofDoc))).toBe(true);

    const readiness = readRepoFile(readinessDoc);
    const ownerReview = readRepoFile(ownerReviewDoc);
    const parserProof = readRepoFile(parserProofDoc);

    expect(readiness).toContain("Parser readiness guard only");
    expect(readiness).toContain("Slice 104 parser proof has now satisfied this readiness guard separately");
    expect(readiness).toContain("does not approve draft persistence, dispatch, lab exchange, status-event writes, lab acceptance, API clients, UI, production flag enablement, public links, attachments, AI, writes, or PHI behavior");
    expect(ownerReview).toContain("Review checklist only");
    expect(ownerReview).toContain("does not approve parser runtime adoption");
    expect(ownerReview).toContain("reading `request.body`");
    expect(parserProof).toContain("Parser proof only");
    expect(parserProof).toContain("single route-local parser proof");
  });

  it("preserves the required parser transition evidence in the completed parser proof", () => {
    const readiness = readRepoFile(readinessDoc);
    const parserProof = readRepoFile(parserProofDoc);

    for (const required of [
      "Disabled `404` still occurs before auth and before body parsing",
      "limited to the three POST draft route candidates",
      "Query metadata still fails closed before account lookup and before any parser summary",
      "A valid metadata-only body from the wrong documented body class still fails closed for that route",
      "GET /v1/caseproof/external-exchange/drafts/:draftId` remains no-body; any body fails closed without returning a parser summary",
      "Server-derived actor, role, account scope, verified lab facts, packet-review facts, and routing facts remain authoritative",
      "Exactly one active, non-deleted account membership is still required",
      "Valid POST bodies still fail closed before parser proof when active account scope is missing, inactive, ambiguous, invalid, or below the operator role",
      "Client-provided account, actor, role, membership, lab, linked account",
      "Malformed JSON, oversized JSON, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, delivery-shaped, write-shaped, and PHI-shaped bodies fail closed",
      "malformed, oversized, unsupported content-type, risky, and PHI-shaped POST bodies fail closed across all three enabled synthetic POST draft candidates",
      "Successful parser responses",
      "exact top-level metadata",
      "draftWriteReadiness",
      "draftPreparationHandoff",
      "draftWrite",
      "terminalTransitionReadiness",
      "terminalTransition",
      "terminalTransitionWrite",
      "Unsupported external-exchange paths and unsupported methods return sanitized `404`",
      "do not echo schema versions, reviewed packet IDs, routing decision IDs, packet review versions, draft versions, idempotency keys, lab-directory entry IDs, query metadata, or raw body content",
      "POST parser proof may call the draft store create method only from the create-draft POST route after sanitized prepared-draft preflight",
      "route-level server-derived draft-write context/readiness only",
      "route-level draft-preparation handoff proof only",
      "Confirm/cancel POST routes receive the terminal write store only for sanitized terminal transition writes, derive a safe idempotency digest without returning it, and call the pure terminal transition evaluator only to produce sanitized metadata before the store call",
      "No exchange store, status-event store, lab-acceptance store, queue, delivery integration, API client, UI, production flag enablement, public/no-login link, upload/storage path, AI/model call, pilot start, broader terminal write behavior, or PHI behavior exists"
    ]) {
      expect(readiness).toContain(required);
      expect(parserProof).toContain(required);
    }
  });

  it("ties readiness to existing non-adoption and route-policy proof docs", () => {
    const nonAdoption = readRepoFile("docs/caseproof-external-exchange-request-body-runtime-non-adoption.md");
    const schemaPlan = readRepoFile("docs/caseproof-external-exchange-request-body-schema-plan.md");
    const contractDoc = readRepoFile("docs/caseproof-external-exchange-request-body-contract.md");
    const routePolicy = readRepoFile("docs/caseproof-external-exchange-route-policy-contract.md");
    const index = readRepoFile("docs/caseproof-platform-contract-index.md");

    expect(nonAdoption).toContain("Slice 104 supersedes this no-parser posture");
    expect(nonAdoption).toContain("single route-local parser-proof consumer");
    expect(schemaPlan).toContain("valid contract-shaped POST bodies return sanitized parser summaries");
    expect(contractDoc).toContain("not a backend route parser");
    expect(routePolicy).toContain("disabled 404 before auth and body parsing");
    expect(index).toContain("Request-body parser proof: complete for the three enabled synthetic POST candidates");
  });

  it("keeps the external exchange route parser proof local and hook-free", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");

    expect(routeSource).toContain("requestHasBody(request)");
    expect(routeSource).toContain("activeMemberships.length !== 1");
    expect(routeSource).toContain("activeMembershipToScope(activeMemberships[0])");
    expect(routeSource.match(/onRequest: routePolicyGate/gu)?.length).toBe(4);
    expect(routeSource.match(/requestBodyParserProofHandler/gu)?.length).toBe(4);
    expect(routeSource.match(/\brequest\.body\b/gu)?.length).toBe(1);
    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRequestBodySchema");
    expect(routeSource).toContain("requestBodyPolicyByRequest");
    expect(routeSource).not.toMatch(
      /req\.body|preValidation|preHandler|addContentTypeParser|JSON\.parse|bodySchema/u
    );
  });

  it("keeps parser adoption to the route only and runtime files free of persistence, dispatch, public-link, attachment, AI, write, and PHI switches", () => {
    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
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
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".plist", ".entitlements", ".swift"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]).filter(
        (file) => file !== "scripts/web-sync-db-restore-drill.mjs"
      ),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /evaluateCaseProofExternalExchangeRequestBodySchema/u
      )
    ).toEqual(["sync-backend/src/routes/caseProofExternalExchange.ts"]);
    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofPostgresExternalExchangeDraftStore|PostgresCaseProofExternalExchangeDraftStore/u
      )
    ).toEqual(approvedReadOnlyDraftStoreRuntimeConsumers);
    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofExternalExchangeRequestBodySchema|requestBodyParserAllowed:\s*true|routeBodyParsingAllowed:\s*true|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|publicLinkAllowed:\s*true|attachmentStorageAllowed:\s*true|aiRuntimeAllowed:\s*true|writesAllowed:\s*true|productionPhiEntryAllowed:\s*true|caseproof_exchange_drafts|caseproof_send_drafts/u
      )
    ).toEqual([]);
  });
});
