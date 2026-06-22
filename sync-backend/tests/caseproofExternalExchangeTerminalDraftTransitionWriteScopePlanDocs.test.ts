import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDoc = "docs/caseproof-external-exchange-terminal-draft-transition-write-scope-plan.md";
const ownerReviewDoc =
  "docs/caseproof-external-exchange-terminal-draft-transition-write-scope-owner-review.md";
const routePath = "sync-backend/src/routes/caseProofExternalExchange.ts";
const draftStorePath = "sync-backend/src/platform/caseProofPostgresExternalExchangeDraftStore.ts";

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx", ".mjs", ".js"]): string[] {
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

function existingFiles(relativePaths: readonly string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function routeRegistrationSnippet(source: string, route: string): string {
  const start = source.indexOf(`"${route}"`);
  expect(start, route).toBeGreaterThanOrEqual(0);
  const nextRoute = source.indexOf("\n  app.", start + route.length);
  return source.slice(start, nextRoute === -1 ? source.indexOf("\n}", start) : nextRoute);
}

describe("CaseProof external exchange terminal draft transition write-scope planning docs", () => {
  it("keeps the terminal transition write-scope planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines only the approved terminal write boundary for one existing prepared draft", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("Terminal draft transition write-scope plan plus implementation proof");
    expect(plan).toContain("Slice 146 proved confirm/cancel parser-proof routes");
    expect(plan).toContain("one existing active prepared row in `caseproof_external_exchange_drafts`");
    expect(plan).toContain("transitionPreparedDraftToTerminalState");
    expect(plan).toContain("draft_state = prepared");
    expect(plan).toContain("write exactly one terminal state: `confirmed` or `cancelled`");
    expect(plan).toContain("set only `draft_state`, the matching server timestamp");
    expect(plan).toContain("must not call `createPreparedDraftIfAbsent`");
    expect(plan).toContain("must not insert rows");
    expect(plan).toContain("must not update any table other than `caseproof_external_exchange_drafts`");
  });

  it("preserves the sanitized confirm/cancel terminal write runtime boundary", () => {
    const plan = readRepoFile(planDoc);

    for (const required of [
      "confirm and cancel routes use the parser-proof handler with terminal draft store access only for sanitized terminal transition writes",
      "getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)",
      "call the pure terminal transition evaluator only for sanitized `terminalTransition` metadata before the terminal write",
      "confirm/cancel may call `transitionPreparedDraftToTerminalState` only after an eligible sanitized terminal transition candidate",
      "route responses omit transition payloads, draft rows, draft IDs, account IDs, lab IDs, idempotency digests, raw idempotency keys, raw bodies, and PHI-shaped values",
      "the terminal store method is limited to `transitionPreparedDraftToTerminalState`",
      "no service, API client, UI, job, script, migration, config, production gate, or deployment file updates `caseproof_external_exchange_drafts` into `confirmed` or `cancelled`"
    ]) {
      expect(plan).toContain(required);
    }
  });

  it("requires terminal writes to fail closed and stay metadata-only", () => {
    const plan = readRepoFile(planDoc);

    for (const required of [
      "auth, role, or active account scope is missing, inactive, duplicated, ambiguous, below operator, or cross-account",
      "body is missing, malformed, oversized, unsupported, risky, wrong-class, or PHI-shaped",
      "requested draft is missing, foreign, deleted, already terminal, or not `prepared`",
      "duplicate or ambiguous active prepared draft matches are possible",
      "same-key retry cannot prove the same active account, draft ID, terminal state, draft version, body class, and safe digest",
      "raw request bodies, raw idempotency keys, transition payloads, notes, OCR text, patient identifiers, URLs, tokens, files, attachment names, AI prompt/response fields, delivery payloads, lab responses, public-link fields, or free-form PHI",
      "Same-key requests with different terminal state or metadata must return a safe conflict without writing, dispatching, or updating status rows"
    ]) {
      expect(plan).toContain(required);
    }
  });

  it("keeps terminal write scope out of dispatch, exchange, UI, AI, production, and PHI behavior", () => {
    const plan = readRepoFile(planDoc);
    const ownerReview = readRepoFile(ownerReviewDoc);

    for (const forbiddenScope of [
      "terminal store methods beyond `transitionPreparedDraftToTerminalState`",
      "terminal SQL updates beyond the single account-scoped",
      "route-level terminal writes beyond sanitized confirm/cancel terminal transition writes",
      "dispatch",
      "lab exchange",
      "status-event writes",
      "public/no-login links",
      "attachment upload, download, preview, or storage",
      "AI/model calls",
      "API client methods",
      "web or iOS UI",
      "production flag enablement",
      "broader POST route draft persistence",
      "PHI behavior"
    ]) {
      expect(plan).toContain(forbiddenScope);
      expect(ownerReview).toContain(forbiddenScope);
    }

    expect(ownerReview).toContain("Confirm `transitionPreparedDraftToTerminalState` is the only terminal store method");
    expect(ownerReview).toContain("Confirm the only `UPDATE caseproof_external_exchange_drafts` runtime SQL is the account-scoped terminal transition update");
    expect(ownerReview).toContain("Confirm terminal confirmation is not send dispatch");
    expect(ownerReview).toContain("Confirm terminal cancellation is not lab acceptance");
  });

  it("proves confirm and cancel routes receive only the terminal write store", () => {
    const source = readRepoFile(routePath);
    const createSnippet = routeRegistrationSnippet(
      source,
      "/v1/caseproof/external-exchange/drafts"
    );
    const confirmSnippet = routeRegistrationSnippet(
      source,
      "/v1/caseproof/external-exchange/drafts/:draftId/confirm"
    );
    const cancelSnippet = routeRegistrationSnippet(
      source,
      "/v1/caseproof/external-exchange/drafts/:draftId/cancel"
    );

    expect(createSnippet).toContain("requestBodyParserProofHandler(draftSourceRetriever, draftStore)");
    expect(confirmSnippet).toContain("requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)");
    expect(cancelSnippet).toContain("requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)");
    expect(source.match(/requestBodyParserProofHandler\(draftSourceRetriever,\s*draftStore\)/gu)?.length).toBe(1);
    expect(source.match(/requestBodyParserProofHandler\(draftSourceRetriever,\s*undefined,\s*draftStore\)/gu)?.length).toBe(2);

    for (const forbidden of [
      "terminalTransition",
      "transitionPreparedDraftToTerminalState",
      "terminalDraftStore",
      "confirmed_at",
      "cancelled_at"
    ]) {
      expect(createSnippet).not.toContain(forbidden);
    }

    expect(confirmSnippet).not.toContain("createPreparedDraftIfAbsent");
    expect(cancelSnippet).not.toContain("createPreparedDraftIfAbsent");

    for (const forbidden of [
      "draftPreflight",
      "draftWrite",
      "createPreparedDraftFromPreflight",
      "confirmPreparedDraft",
      "cancelPreparedDraft",
      "applyTerminalDraftTransition",
      "transitionPreparedDraft",
      "UPDATE caseproof_external_exchange_drafts",
      "confirmed_at",
      "cancelled_at",
      "draft_state"
    ]) {
      expect(confirmSnippet).not.toContain(forbidden);
      expect(cancelSnippet).not.toContain(forbidden);
    }
  });

  it("keeps terminal write methods and terminal row updates limited to the route and store", () => {
    const runtimeFiles = [
      ...existingFiles([
        "render.yaml",
        "docker-compose.web-sync.yml",
        "sync-backend/Dockerfile",
        "web/Dockerfile"
      ]),
      routePath,
      draftStorePath,
      "sync-backend/src/app.ts",
      "sync-backend/src/server.ts",
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/auth"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("sync-backend/src/db").filter((file) => !file.includes("/migrations/")),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/")),
      ...sourceFilesUnder("Sources", [".swift"]),
      ...sourceFilesUnder("Supporting", [".swift", ".plist", ".json", ".yml", ".yaml"]),
      ...sourceFilesUnder("scripts", [".ts", ".js", ".mjs"]),
      ...sourceFilesUnder("deploy", [".yml", ".yaml", ".json", ".ts", ".js", ".mjs"]),
      ...sourceFilesUnder(".github/workflows", [".yml", ".yaml"])
    ];

    const uniqueRuntimeFiles = runtimeFiles
      .filter((file, index, files) => files.indexOf(file) === index)
      .sort();
    const runtimeText = uniqueRuntimeFiles
      .map((file) => readRepoFile(file))
      .join("\n");
    const outOfScopeRuntimeText = uniqueRuntimeFiles
      .filter((file) => file !== routePath && file !== draftStorePath)
      .map((file) => readRepoFile(file))
      .join("\n");

    expect(runtimeText).toContain("transitionPreparedDraftToTerminalState");
    expect(runtimeText).toMatch(/UPDATE\s+caseproof_external_exchange_drafts/u);
    expect(outOfScopeRuntimeText).not.toMatch(
      /confirmPreparedDraft|cancelPreparedDraft|transitionPreparedDraft|applyTerminalDraftTransition/u
    );
    expect(outOfScopeRuntimeText).not.toMatch(/UPDATE\s+caseproof_external_exchange_drafts/u);
    expect(outOfScopeRuntimeText).not.toMatch(/draft_state\s*=\s*['"](?:confirmed|cancelled)['"]/u);
    expect(outOfScopeRuntimeText).not.toMatch(/confirmed_at\s*=|cancelled_at\s*=/u);
    expect(runtimeText).not.toMatch(
      /terminalTransitionWriteAllowed:\s*true|terminalTransitionStoreCallAllowed:\s*true|sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|publicLinkAllowed:\s*true|attachmentStorageAllowed:\s*true|aiRuntimeAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
    );
  });
});
