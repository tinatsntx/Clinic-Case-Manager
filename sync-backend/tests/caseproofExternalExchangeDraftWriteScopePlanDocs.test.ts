import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDoc = "docs/caseproof-external-exchange-draft-write-scope-plan.md";
const ownerReviewDoc = "docs/caseproof-external-exchange-draft-write-scope-owner-review.md";
const approvedReadOnlyDraftStoreRuntimeConsumers = [
  "sync-backend/src/app.ts",
  "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts",
  "sync-backend/src/routes/caseProofExternalExchange.ts"
];
const draftStorePath = "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts";
const draftPreparationHandoffContractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftPreparationHandoffContract.ts";
const draftServerFactsReadinessContractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactsReadinessContract.ts";
const draftServerFactSourcesContractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactSourcesContract.ts";
const draftServerFactDerivationContractPath =
  "sync-backend/src/platform/caseProofExternalExchangeDraftServerFactDerivationContract.ts";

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
  extensions = [".ts", ".tsx", ".mjs", ".js", ".json", ".yml", ".yaml", ".swift"]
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

describe("CaseProof external exchange draft-write scope planning docs", () => {
  it("keeps the draft-write scope planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines the store-level write proof and the narrow POST route adoption proof", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("Draft-write scope planning plus isolated store-level create proof, narrow create-draft POST adoption proof, read-only/synthetic post-write readback proof, and dedicated transaction-connection hardening");
    expect(plan).toContain("route-level server-derived draft-write context/readiness");
    expect(plan).toContain("route-level draft-preparation handoff proof");
    expect(plan).toContain("route-level draft assembly proof");
    expect(plan).toContain("route-level draft server-facts readiness proof");
    expect(plan).toContain("route-level sanitized draft server fact-derivation proof");
    expect(plan).toContain("implements `createPreparedDraftIfAbsent`");
    expect(plan).toContain("implements only the create-draft POST route write adoption proof");
    expect(plan).toContain("readback happens only through the existing read-only internal GET draft seam");
    expect(plan).toContain("calls `createPreparedDraftIfAbsent` from the create-draft POST route only after sanitized prepared-draft preflight");
    expect(plan).toContain("can be read back only through `GET /v1/caseproof/external-exchange/drafts/:draftId` as minimized `policy` plus `draftRead`");
    expect(plan).toContain("permission only for the isolated store method and the single post-preflight route call");
    expect(plan).toContain("not permission for confirm/cancel route writes");
  });

  it("pins the current one-write runtime boundary", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("disabled external-exchange routes return `404` before auth and body parsing");
    expect(plan).toContain("enabled synthetic POST create-draft requests can return one sanitized `draftWrite` result after preflight");
    expect(plan).toContain("metadata-only readiness remains separate from the later sanitized `draftWrite` result");
    expect(plan).toContain("metadata-only readiness, metadata-only draft-preparation handoff proof, metadata-only draft assembly proof, metadata-only draft server-facts readiness proof, metadata-only draft server fact-source plan proof, sanitized `draftServerFactDerivation` proof, sanitized `draftServerFacts` proof, sanitized `draftPreparation` proof, sanitized `draftPreflight` proof, and sanitized `draftWrite` proof");
    expect(plan).toContain("enabled synthetic GET draft reads are internal read-only");
    expect(plan).toContain("getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)");
    expect(plan).toContain("the Postgres draft store exposes prepared-draft lookup/list methods and the isolated `createPreparedDraftIfAbsent` method");
    expect(plan).toContain("the pure prepared-draft candidate contract is imported only by the external-exchange route for sanitized draft-preparation metadata");
    expect(plan).toContain("the pure draft-write readiness contract is imported only by the external-exchange route");
    expect(plan).toContain("the pure draft-preparation handoff contract is imported only by the external-exchange route");
    expect(plan).toContain("the pure draft assembly contract is imported only by the external-exchange route");
    expect(plan).toContain("the pure draft server-facts readiness contract is imported only by the external-exchange route");
    expect(plan).toContain("the pure draft server fact-derivation contract is imported only by the external-exchange route as sanitized source-derivation proof");
    expect(plan).toContain("`server_routing_decision`, `packet_review`, `verified_lab_lookup`, and `server_draft_context`");
    expect(plan).toContain("the pure draft server-facts contract is route-consumed only for sanitized metadata assembly");
    expect(plan).toContain("the pure draft preparation contract is route-consumed only for sanitized metadata proof");
    expect(plan).toContain("the prepared-draft preflight contract is route-consumed only for sanitized `draftPreflight` metadata");
    expect(plan).toContain("only the create-draft POST route may persist one metadata-only prepared draft row after preflight");
    expect(plan).toContain("post-write readback is limited to the existing read-only internal GET draft seam and returns only minimized `policy` plus `draftRead`");
    expect(plan).toContain("confirm and cancel POST routes remain parser-only and receive no write-capable store");
    expect(plan).toContain("no service, API client, UI, production gate, deployment file, or script calls the store write method");
  });

  it("limits the future write to one metadata-only prepared row", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("creating one metadata-only `prepared` row in `caseproof_external_exchange_drafts`");
    expect(plan).toContain("backend-authenticated request context and server-derived source account identity");
    expect(plan).toContain("exactly one active, non-deleted account membership with operator-or-stricter role");
    expect(plan).toContain("backend-derived actor/user/role metadata from that membership when audit provenance is needed");
    expect(plan).toContain("`created_by_account_id` is account provenance and must equal `source_account_id`");
    expect(plan).toContain("route-local parser proof result for `caseproof.externalExchangeDraftRequest.v1`");
    expect(plan).toContain("eligible pure external exchange/send non-dispatch result");
    expect(plan).toContain("pure prepared-draft candidate result from `evaluateCaseProofExternalExchangeDraftPreparationContract`");
    expect(plan).toContain("server-derived idempotency-key digest, never the raw idempotency key");
    expect(plan).toContain("`draft_state = prepared`, `confirmed_at = null`, `cancelled_at = null`, `deleted_at = null`, and `synthetic = true`");
  });

  it("pins the allowed future row fields to the existing metadata schema", () => {
    const plan = readRepoFile(planDoc);

    for (const field of [
      "id",
      "created_by_account_id",
      "source_account_id",
      "target_lab_id",
      "target_lab_directory_entry_id",
      "linked_caseproof_account_id",
      "reviewed_packet_id",
      "routing_decision_id",
      "routing_decision_version",
      "packet_review_version",
      "action_class",
      "delivery_channel",
      "draft_state",
      "idempotency_key_digest",
      "synthetic",
      "created_at",
      "updated_at",
      "confirmed_at",
      "cancelled_at",
      "deleted_at"
    ]) {
      expect(plan).toContain(`- \`${field}\``);
    }
  });

  it("requires duplicate, mismatch, and unsafe payload fail-closed behavior", () => {
    const plan = readRepoFile(planDoc);

    for (const required of [
      "query metadata is present",
      "request body is missing, malformed, oversized, unsupported, risky, or PHI-shaped",
      "body schema is not `caseproof.externalExchangeDraftRequest.v1`",
      "send non-dispatch result is ineligible",
      "prepared-draft candidate is blocked",
      "action class, delivery channel, lab-directory entry, linked CaseProof account, routing decision, packet review, or source account values disagree",
      "idempotency-key digest matches more than one active prepared draft",
      "existing matching active prepared draft disagrees with the new candidate metadata",
      "idempotency digest lookup cannot distinguish no active match, exactly one active match, and ambiguous active matches",
      "client-supplied account, actor, user, role, membership, or audit fields are present",
      "Identical idempotent retries must return the existing metadata-only prepared draft or a documented no-op response",
      "same-digest request with different stable metadata must return a safe blocked/conflict result",
      "raw idempotency keys, raw request bodies, raw payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI"
    ]) {
      expect(plan).toContain(required);
    }
  });

  it("keeps confirmation, cancellation, dispatch, exchange, and PHI out of scope", () => {
    const plan = readRepoFile(planDoc);
    const ownerReview = readRepoFile(ownerReviewDoc);

    for (const forbiddenScope of [
      "draft confirmation",
      "draft cancellation",
      "send dispatch",
      "lab exchange",
      "status-event write",
      "lab acceptance or hold",
      "missing-info send",
      "public/no-login link issuance",
      "attachment upload, download, preview, or storage",
      "AI/model invocation",
      "web API client behavior",
      "web UI behavior",
      "production flag enablement",
      "production PHI entry"
    ]) {
      expect(plan).toContain(forbiddenScope);
    }

    expect(ownerReview).toContain("approves only the create-draft POST route adoption proof");
    expect(ownerReview).toContain("Confirm confirm/cancel POST draft candidates remain no-write");
    expect(ownerReview).toContain("Confirm only the create-draft POST route calls `createPreparedDraftIfAbsent` after sanitized prepared-draft preflight");
    expect(ownerReview).toContain("Confirm route-level draft-write readiness is metadata-only");
    expect(ownerReview).toContain("Confirm route-level draft assembly proof is metadata-only");
    expect(ownerReview).toContain("Confirm the store write scope is limited to `caseproof_external_exchange_drafts`");
    expect(ownerReview).toContain("Confirm the store write may create only `prepared` rows at the first implementation gate");
    expect(ownerReview).toContain("Confirm identical idempotent retries return the existing metadata-only prepared draft");
    expect(ownerReview).toContain("Confirm same-digest metadata mismatches return a safe conflict");
    expect(ownerReview).toContain("unique partial index or transaction/lock concurrency strategy");
    expect(ownerReview).toContain("This review does not approve");
  });

  it("requires store-level implementation proof and keeps route adoption separate", () => {
    const plan = readRepoFile(planDoc);

    for (const required of [
      "Disabled `404` still happens before auth and body parsing",
      "Query metadata still fails before account lookup and before parser proof",
      "Active account scope still fails before parser proof",
      "Valid metadata-only bodies from the wrong documented body class still fail closed",
      "Hostile, risky, unsupported, and PHI-shaped bodies still fail closed",
      "write method reads and writes only `caseproof_external_exchange_drafts`",
      "explicit column list",
      "reuses the pure mapper",
      "Duplicate or ambiguous active prepared drafts fail closed",
      "unique partial index for one active prepared draft per `(source_account_id, idempotency_key_digest)` or a transaction/lock proof",
      "Identical retries return the existing metadata-only prepared draft",
      "No route, service, API client, UI, config, production gate, deployment file, or script gains dispatch, lab exchange, status-event write, lab-acceptance write, public link, attachment storage, AI runtime, production flag enablement, or PHI behavior"
    ]) {
      expect(plan).toContain(required);
    }
    expect(plan).toContain("`createPreparedDraftIfAbsent` satisfies the store-level portion");
    expect(plan).toContain("`caseProofExternalExchangeDraftWriteReadinessContract` satisfies only the route-level server-derived draft-write context/readiness step");
    expect(plan).toContain("`caseProofExternalExchangeDraftPreparationHandoffContract` satisfies only the route-level draft-preparation handoff proof");
    expect(plan).toContain("`caseProofExternalExchangeDraftAssemblyContract` satisfies only the route-level draft assembly proof");
    expect(plan).toContain("draft server-facts contract");
    expect(plan).toContain("The contract is consumed only by the external-exchange route for sanitized metadata assembly before the later `draftWrite` proof");
    expect(plan).toContain("`caseProofExternalExchangeDraftServerFactsReadinessContract` satisfies only the route-level source-identification step");
    expect(plan).toContain("The server-facts assembler contract is route-consumed only for metadata assembly");
    expect(plan).toContain("`caseProofExternalExchangeDraftServerFactDerivationContract` satisfies only the backend-owned source-fact derivation proof");
    expect(plan).toContain("returns minimized `draftServerFactDerivation` metadata");
    expect(plan).toContain("`caseProofExternalExchangeDraftPreparationContract` is route-consumed only after sanitized server-facts assembly");
    expect(plan).toContain("omits the prepared-draft candidate payload");
    expect(plan).toContain("the create-draft POST route may call `createPreparedDraftIfAbsent` only after sanitized prepared-draft preflight");
    expect(plan).toContain("POST route draft-write adoption is limited to sanitized prepared-row creation only");
  });

  it("updates coordinating docs with the narrow runtime write behavior", () => {
    expect(readRepoFile("docs/caseproof-runtime-gate-plan.md")).toContain(
      "store-level prepared-draft create proof"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(
      "Postgres prepared-draft create proof is complete"
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 122 status note");
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("Slice 122 update");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain("Slice 122 Prepared Draft Store Write Proof");
  });

  it("keeps prepared-draft write adoption limited to the route/store seam", () => {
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
      ...sourceFilesUnder("sync-backend/src/platform"),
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
    expect(readRepoFile(draftStorePath)).toContain("createPreparedDraftIfAbsent");
    expect(readRepoFile(draftStorePath)).toContain("INSERT INTO caseproof_external_exchange_drafts");
    expect(readRepoFile(draftStorePath)).toContain("pg_advisory_xact_lock");

    const nonStoreRuntimeFiles = runtimeFiles.filter(
      (file) =>
        file !== draftStorePath &&
        file !== draftPreparationHandoffContractPath &&
        file !== draftServerFactsReadinessContractPath &&
        file !== draftServerFactSourcesContractPath &&
        file !== draftServerFactDerivationContractPath
    );
    expect(
      matchingFiles(
        nonStoreRuntimeFiles,
        /createPreparedDraftIfAbsent|CaseProofExternalExchangeDraftWriteStore|CaseProofExternalExchangeDraftTerminalWriteStore|draftWriteStore/u
      )
    ).toEqual(["sync-backend/src/app.ts", "sync-backend/src/routes/caseProofExternalExchange.ts"]);
    expect(
      matchingFiles(
        nonStoreRuntimeFiles,
        /INSERT\s+INTO\s+caseproof_external_exchange_drafts|UPDATE\s+caseproof_external_exchange_drafts|DELETE\s+FROM\s+caseproof_external_exchange_drafts|draftWritePersistenceAllowed:\s*true|draftPersistenceAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|writesAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
      )
    ).toEqual([]);
  });
});
