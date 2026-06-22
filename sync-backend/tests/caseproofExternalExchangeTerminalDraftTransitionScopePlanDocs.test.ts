import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const planDoc = "docs/caseproof-external-exchange-terminal-draft-transition-scope-plan.md";
const ownerReviewDoc = "docs/caseproof-external-exchange-terminal-draft-transition-scope-owner-review.md";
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

function routeRegistrationSnippet(source: string, route: string): string {
  const start = source.indexOf(`"${route}"`);
  expect(start, route).toBeGreaterThanOrEqual(0);
  const nextRoute = source.indexOf("\n  app.", start + route.length);
  return source.slice(start, nextRoute === -1 ? source.indexOf("\n}", start) : nextRoute);
}

describe("CaseProof external exchange terminal draft transition scope planning docs", () => {
  it("keeps the terminal transition scope planning and owner-review documents present", () => {
    expect(existsSync(pathFor(planDoc))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDoc))).toBe(true);
  });

  it("defines only a future metadata-only terminal transition boundary", () => {
    const plan = readRepoFile(planDoc);

    expect(plan).toContain("terminal draft transition scope plan only");
    expect(plan).toContain("existing prepared draft");
    expect(plan).toContain("getPreparedDraftById(activeAccountScope.accountId, requestedDraftId)");
    expect(plan).toContain("draft_state = prepared");
    expect(plan).toContain("transition `draft_state` from `prepared` to exactly one terminal state");
    expect(plan).toContain("`confirmed` or `cancelled`");
    expect(plan).toContain("`confirmed_at`, `cancelled_at`, and `updated_at`");
    expect(plan).toContain("must not call `createPreparedDraftIfAbsent`");
    expect(plan).toContain("separately named store method");
    expect(plan).toContain("duplicate/ambiguous active membership and draft-match fail-closed behavior");
  });

  it("pins confirmation and cancellation to the existing parser body schemas", () => {
    const plan = readRepoFile(planDoc);

    for (const required of [
      "caseproof.externalExchangeDraftConfirmation.v1",
      "caseproof.externalExchangeDraftCancellation.v1",
      "confirm_draft_only",
      "cancel_draft_only",
      "send_dispatch_forbidden",
      "production_phi_entry_not_allowed",
      "cancellationReason",
      "stale_review",
      "wrong_lab",
      "missing_required_info",
      "staff_cancelled",
      "superseded_by_new_review",
      "Confirmation is not dispatch",
      "Cancellation is not lab acceptance, lab hold, missing-info send, status-event write, or audit persistence approval"
    ]) {
      expect(plan).toContain(required);
    }
  });

  it("keeps terminal transitions out of the current runtime and no-go scopes", () => {
    const plan = readRepoFile(planDoc);
    const ownerReview = readRepoFile(ownerReviewDoc);

    for (const forbiddenScope of [
      "dispatch",
      "lab exchange",
      "status writes",
      "public links",
      "attachments",
      "AI",
      "production flag enablement",
      "broader POST route draft persistence",
      "terminal draft writes",
      "PHI behavior"
    ]) {
      expect(plan).toContain(forbiddenScope);
      expect(ownerReview).toContain(forbiddenScope);
    }

    expect(ownerReview).toContain(
      "Approved: implement the metadata-only CaseProof external-exchange terminal draft transition contract."
    );
    expect(ownerReview).toContain("not permission for confirm/cancel route writes");
  });

  it("proves confirm and cancel routes still receive no write-capable store", () => {
    const source = readRepoFile(routePath);
    const confirmSnippet = routeRegistrationSnippet(
      source,
      "/v1/caseproof/external-exchange/drafts/:draftId/confirm"
    );
    const cancelSnippet = routeRegistrationSnippet(
      source,
      "/v1/caseproof/external-exchange/drafts/:draftId/cancel"
    );

    expect(source.match(/requestBodyParserProofHandler\(draftSourceRetriever,\s*draftStore\)/gu)?.length).toBe(1);
    expect(source.match(/requestBodyParserProofHandler\(draftSourceRetriever,\s*undefined,\s*draftStore\)/gu)?.length).toBe(2);
    expect(confirmSnippet).toContain("requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)");
    expect(cancelSnippet).toContain("requestBodyParserProofHandler(draftSourceRetriever, undefined, draftStore)");

    for (const forbidden of [
      "createPreparedDraftIfAbsent",
      "draftWrite",
      "confirmed_at",
      "cancelled_at",
      "draft_state"
    ]) {
      expect(confirmSnippet).not.toContain(forbidden);
      expect(cancelSnippet).not.toContain(forbidden);
    }
  });

  it("keeps transition write methods and terminal row updates limited to the route and store", () => {
    const runtimeFiles = [
      routePath,
      draftStorePath,
      "sync-backend/src/app.ts",
      ...sourceFilesUnder("sync-backend/src/services"),
      ...sourceFilesUnder("sync-backend/src/admin"),
      ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/"))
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
    expect(outOfScopeRuntimeText).not.toMatch(/confirmPreparedDraft|cancelPreparedDraft|transitionPreparedDraft/u);
    expect(outOfScopeRuntimeText).not.toMatch(/UPDATE\s+caseproof_external_exchange_drafts/u);
    expect(outOfScopeRuntimeText).not.toMatch(/draft_state\s*=\s*['"](?:confirmed|cancelled)['"]/u);
    expect(outOfScopeRuntimeText).not.toMatch(/confirmed_at\s*=|cancelled_at\s*=/u);
    expect(runtimeText).not.toMatch(
      /sendDispatchAllowed:\s*true|labExchangeAllowed:\s*true|statusEventWriteAllowed:\s*true|labAcceptanceWriteAllowed:\s*true|publicLinkAllowed:\s*true|attachmentStorageAllowed:\s*true|aiRuntimeAllowed:\s*true|productionPhiEntryAllowed:\s*true/u
    );
  });

  it("updates coordinating docs with the terminal transition scope-plan boundary", () => {
    expect(readRepoFile("docs/caseproof-runtime-gate-plan.md")).toContain(
      "terminal draft transition scope plan"
    );
    expect(readRepoFile("docs/caseproof-platform-roadmap.md")).toContain(
      "terminal draft transition scope planning"
    );
    expect(readRepoFile("docs/vision-goal-loop-status.md")).toContain("Slice 141 status note");
    expect(readRepoFile("MASTER_GOAL_PROMPT.md")).toContain("Slice 141 update");
    expect(readRepoFile("CHATGPT_CODEX_HANDOFF.md")).toContain(
      "Slice 141 Terminal Draft Transition Scope Plan"
    );
  });
});
