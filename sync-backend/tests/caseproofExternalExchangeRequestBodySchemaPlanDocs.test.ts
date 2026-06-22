import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDoc = "docs/caseproof-external-exchange-request-body-schema-plan.md";
const ownerReviewDoc = "docs/caseproof-external-exchange-request-body-schema-owner-review.md";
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

describe("CaseProof external exchange request-body schema planning docs", () => {
  it("keeps the request-body schema planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines request-body schema planning without approving persistence or dispatch", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain(
      "pure metadata-only request-body schema contract, historical runtime non-adoption proof, parser-readiness guard, and route-local parser proof now exist"
    );
    expect(plan).toContain(
      "do not add API clients, create UI, dispatch sends, exchange cases with labs, create status events, accept or hold lab cases, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior"
    );
    expect(plan).toContain("route-local parser proof now exist");
    expect(plan).toContain("Slice 104 separately permits the sanitized parser proof");
    expect(plan).toContain("later slices narrowly added create-draft prepared-row write and readback proof only");
    expect(plan).toContain("not permission beyond the current create-draft prepared-row write/readback proof");
    expect(plan).toContain("write other draft rows, dispatch sends, exchange cases with labs");
  });

  it("pins current runtime behavior to sanitized parser proof plus the one create-draft write", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("disabled `404` before auth and before body parsing");
    expect(plan).toContain("synthetic enabled POST requests are evaluated by parser proof only after auth");
    expect(plan).toContain("create-draft path allowed to write one metadata-only prepared row only after sanitized preflight");
    expect(plan).toContain("valid contract-shaped POST bodies return sanitized parser summaries");
    expect(plan).toContain("without echoing body identifiers");
    expect(plan).toContain("any query string is rejected before account lookup without passing client query keys into policy evaluation");
    expect(plan).toContain("reads `request.body` only in the route-local parser-proof handler, does not define body schemas, and writes only the single metadata-only prepared row approved for the create-draft path after sanitized preflight");
    expect(plan).toContain("must preserve disabled `404` before body parsing while the flag is false");
  });

  it("defines only metadata-only future body schema candidates", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("caseproof.externalExchangeDraftRequest.v1");
    expect(plan).toContain("caseproof.externalExchangeDraftConfirmation.v1");
    expect(plan).toContain("caseproof.externalExchangeDraftCancellation.v1");
    expect(plan).toContain("GET /v1/caseproof/external-exchange/drafts/:draftId` | none");
    expect(plan).toContain("No request body. Any body must fail closed.");
    expect(plan).toContain("implemented by the pure contract and consumed only by the route-local parser proof");
    expect(plan).toContain("not database table names, queue topics, API client methods, UI actions, write approvals, send approvals, or production approvals");
  });

  it("requires strict allowlists and server-derived boundaries", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("unknown keys rejected");
    expect(plan).toContain("recursive client-supplied boundary fields rejected");
    expect(plan).toContain("identifiers trimmed, bounded, and limited to safe identifier characters");
    expect(plan).toContain("no free-form comments, message bodies, patient names, case notes, or lab-response text");
    expect(plan).toContain("Account, actor, role, membership, source account, target lab, linked CaseProof account");
    expect(plan).toContain("must be server-derived after authentication and active-account resolution");
    expect(plan).toContain("must fail closed even if they match the server values");
  });

  it("pins draft, confirmation, and cancellation fields to minimized metadata", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("`actionClass`: one of the pure non-dispatch contract action classes");
    expect(plan).toContain("`deliveryChannel`: one of the pure non-dispatch contract delivery-channel labels");
    expect(plan).toContain("`reviewedPacketId`: bounded safe identifier");
    expect(plan).toContain("`routingDecisionId`: bounded safe identifier");
    expect(plan).toContain("`packetReviewVersion`: bounded safe identifier");
    expect(plan).toContain("`targetLabDirectoryEntryId`: bounded safe identifier");
    expect(plan).toContain("`staffIntent`: literal `prepare_draft_only`");
    expect(plan).toContain("`staffIntent`: literal `confirm_draft_only`");
    expect(plan).toContain("`staffIntent`: literal `cancel_draft_only`");
    expect(plan).toContain("`cancellationReason`: one of `stale_review`, `wrong_lab`, `missing_required_info`, `staff_cancelled`, or `superseded_by_new_review`");
  });

  it("forbids PHI, delivery payloads, boundary identity, and operational approval fields", () => {
    const plan = readRepoFile(planDoc);

    for (const forbidden of [
      "accountId",
      "sourceAccountId",
      "targetLabId",
      "linkedCaseProofAccountId",
      "userId",
      "actorId",
      "role",
      "membership",
      "patientIdentifier",
      "caseNote",
      "ocrText",
      "attachment",
      "publicLink",
      "token",
      "credentialedUrl",
      "prompt",
      "modelResponse",
      "deliveryPayload",
      "labResponse",
      "sendNow",
      "dispatch",
      "acceptLabCase",
      "writeStatusEvent"
    ]) {
      expect(plan).toContain(forbidden);
    }

    expect(plan).toContain("Confirmation is not dispatch");
    expect(plan).toContain("Cancellation is not lab acceptance, lab hold, missing-info send, status-event write, or audit persistence approval");
  });

  it("requires later proof before any runtime parser exists", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("Before any future behavior beyond the current route-local parser proof parses or persists from these bodies, a later slice must prove");
    expect(plan).toContain("disabled `404` still happens before auth and body parsing");
    expect(plan).toContain("the completed runtime non-adoption proof remains covered or is deliberately superseded");
    expect(plan).toContain("current synthetic enabled no-body behavior remains covered until the parser slice explicitly changes it");
    expect(plan).toContain("valid contract-shaped POST bodies either continue to fail closed before account lookup");
    expect(plan).toContain("malformed JSON, oversized JSON, multipart, binary, attachment-shaped, public-link-shaped, AI-shaped, delivery-shaped, and PHI-shaped bodies fail closed");
    expect(plan).toContain("exactly one active membership is required");
    expect(plan).toContain("all non-dispatch contract operational switches remain false");
    expect(plan).toContain("POST parser proof calls the draft store create method only from the create-draft route after sanitized prepared-draft preflight");
    expect(plan).toContain("route-level server-derived draft-write context/readiness only");
    expect(plan).toContain("route-level draft-preparation handoff proof only");
    expect(plan).toContain("No confirm/cancel store write, exchange store, status-event store, lab-acceptance store, queue, delivery integration, API client, UI, production flag enablement, broader POST draft persistence, or PHI behavior exists");
  });

  it("keeps owner-review focused on checklist and non-approval", () => {
    const ownerReview = readRepoFile(ownerReviewDoc);

    expect(ownerReview).toContain("Review checklist only for docs/static request-body schema planning");
    expect(ownerReview).toContain("not an idle owner-wait gate");
    expect(ownerReview).toContain("does not approve runtime behavior beyond the current route-local parser proof, POST draft writes, send dispatch, lab exchange, status events, lab acceptance, UI, production flag enablement, or PHI behavior");
    expect(ownerReview).toContain("No API client, UI, draft-write table behavior, queue, write store, delivery integration, production flag enablement, or PHI behavior is added");
    expect(ownerReview).toContain("Confirm disabled `404` before body parsing remains mandatory");
    expect(ownerReview).toContain("This review does not approve");
  });

  it("keeps this planning and pure-contract slice from adding body parsing, stores, UI, writes, or PHI runtime surfaces", () => {
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofExternalExchange.ts");

    expect(routeSource).toContain("evaluateCaseProofExternalExchangeRequestBodySchema");
    expect(routeSource).toContain("terminalTransitionRequestFromRouteBody");
    expect(routeSource).not.toMatch(
      /caseProofExternalExchange(?:DraftRequest|DraftConfirmation|DraftCancellation)BodySchema|externalExchangeDraft(?:Request|Confirmation|Cancellation)Schema/u
    );

    const runtimeFiles = [
      "render.yaml",
      "docker-compose.web-sync.yml",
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
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.startsWith("sync-backend/src/db/migrations/")),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("ai-proxy"),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]).filter(
        (file) => file !== "scripts/web-sync-db-restore-drill.mjs"
      ),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
    ];

    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofPostgresExternalExchangeDraftStore|PostgresCaseProofExternalExchangeDraftStore/u
      )
    ).toEqual(approvedReadOnlyDraftStoreRuntimeConsumers);
    expect(
      matchingFiles(
        runtimeFiles,
        /caseProofExchangeDraftStore|caseproof_exchange_drafts|caseproof_send_drafts|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|productionPhiEntryAllowed:\s*true|publicLinkToken|signedUrl|storageRef|storageUri|attachmentBytes|rawAiResponse|modelOutput|providerPayload/u
      )
    ).toEqual([]);
  });
});
