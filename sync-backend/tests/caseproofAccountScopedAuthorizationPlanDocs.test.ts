import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

const planDocPath = "docs/caseproof-account-scoped-authorization-plan.md";
const ownerReviewDocPath = "docs/caseproof-account-scoped-authorization-owner-review.md";
const exactApprovalPhrase =
  "Approved: implement CaseProof account-scoped authorization runtime enforcement for the exact routes, resources, roles, disabled flags, schema prerequisites, and PHI posture documented in the implementation plan.";

type StaticPattern = {
  label: string;
  pattern: RegExp;
};

function pathFor(relativePath: string): string {
  return resolve(repoRoot, relativePath);
}

function readRepoFile(relativePath: string): string {
  return readFileSync(pathFor(relativePath), "utf8");
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx"]): string[] {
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

function existingFiles(relativePaths: string[]): string[] {
  return relativePaths.filter((relativePath) => existsSync(pathFor(relativePath)));
}

function section(source: string, heading: string, nextHeadingPattern: RegExp): string {
  const start = source.indexOf(heading);
  expect(start, `${heading} should exist`).toBeGreaterThanOrEqual(0);
  const afterStart = source.slice(start + heading.length);
  const nextHeading = afterStart.search(nextHeadingPattern);
  return nextHeading === -1 ? afterStart : afterStart.slice(0, nextHeading);
}

function likelyRuntimeFiles(): string[] {
  return Array.from(
    new Set(
      existingFiles(["sync-backend/src/app.ts", "sync-backend/src/server.ts", "web/src/App.tsx", "web/src/api/client.ts"])
        .concat(sourceFilesUnder("sync-backend/src"))
        .concat(sourceFilesUnder("web/src/pages"))
        .concat(sourceFilesUnder("web/src/routes"))
        .concat(sourceFilesUnder("web/src/domain"))
    )
  );
}

function matchingFileTokens(files: string[], patterns: StaticPattern[]): string[] {
  return Array.from(new Set(files)).flatMap((file) => {
    const source = readRepoFile(file);
    return patterns
      .filter(({ pattern }) => pattern.test(source))
      .map(({ label }) => `${file} matched ${label}`);
  });
}

describe("CaseProof account-scoped authorization planning docs", () => {
  it("keeps the account-scoped authorization plan and owner-review docs present", () => {
    expect(existsSync(pathFor(planDocPath))).toBe(true);
    expect(existsSync(pathFor(ownerReviewDocPath))).toBe(true);
  });

  it("documents design-only scope and the current non-authorizing baseline", () => {
    const source = readRepoFile(planDocPath);
    const baselineSection = section(source, "## Current Baseline", /\n## /u);
    const requiredPhrases = [
      "Status: docs and static guards only.",
      "does not implement auth integration changes",
      "The current CaseProof account-scope endpoint proves only that an authenticated actor can discover minimized active memberships.",
      "It is not authorization for cases, lab exchange, case packets, writes, platform-admin behavior, or PHI access.",
      "`GET /v1/caseproof/account-scopes` is disabled by default behind `CASEPROOF_ACCOUNTS_ENABLED`.",
      "it uses the existing authenticated actor from `requireRole(config, \"viewer\")`",
      "It lists active memberships for `request.actor!.id`.",
      "It returns only `accountId`, `accountKind`, `userId`, and `membershipRole`.",
      "The Slice 32 web helper is also not authorization.",
      "frontend account can become a future request input only after backend authorization independently proves the actor's active membership"
    ];

    for (const phrase of requiredPhrases) {
      expect(source.includes(phrase) || baselineSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents future authorization principles and spoofing boundaries", () => {
    const source = readRepoFile(planDocPath);
    const principlesSection = section(source, "## Authorization Principles", /\n## /u);
    const spoofingSection = section(source, "## Actor Identity And Spoofing Boundaries", /\n## /u);
    const requiredPrinciples = [
      "derive actor identity only from backend-verified auth",
      "use the authenticated actor user ID, never a user ID from request query, body, params, storage, or URL state",
      "require an active non-deleted membership for the requested account",
      "require the parent account to be active and non-deleted",
      "require membership `accountKind` to match parent account kind",
      "require membership synthetic/demo state to match parent account synthetic/demo state",
      "preserve Tina's VA account as `va_clinic`",
      "fail closed on missing, duplicate, ambiguous, inactive, deleted, mismatched, or invalid memberships",
      "display name as presentation only, never identity or permission input",
      "frontend active-account state as advisory request context only, never as authorization"
    ];
    const requiredSpoofing = [
      "OIDC mode must derive actor ID and role from a JWT verified against configured issuer, audience, and JWKS.",
      "Production issuer and JWKS URLs must remain HTTPS.",
      "`OIDC_MFA_CLAIM` requires an exact `OIDC_REQUIRED_MFA_VALUE` when configured.",
      "Token mode remains limited to synthetic staging or narrow service use.",
      "Dev headers such as `x-dev-user` and `x-dev-role` are not production identity.",
      "must not accept `x-user-id`, `x-account-id`, `x-caseproof-account-id`, or similar spoofable headers as authorization proof"
    ];

    for (const phrase of requiredPrinciples) {
      expect(principlesSection.includes(phrase), phrase).toBe(true);
    }
    for (const phrase of requiredSpoofing) {
      expect(spoofingSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents future membership role matrix and platform-admin limits", () => {
    const source = readRepoFile(planDocPath);
    const roleSection = section(source, "## Future Membership Role Matrix", /\n## /u);
    const platformAdminSection = section(source, "## Platform Admin Boundary", /\n## /u);
    const requiredPhrases = [
      "`viewer`",
      "`operator`",
      "`admin`",
      "`owner`",
      "No role grants public links, lab exchange, attachments, AI/model calls, automatic sending, production PHI access, or cross-account visibility by itself.",
      "`platform_admin` must be a distinct account kind and not a blanket bypass.",
      "which platform-admin membership grants access",
      "whether access is metadata-only or PHI-bearing",
      "audit metadata shape",
      "how VA account separation remains protected",
      "must not imply cross-account case access"
    ];

    for (const phrase of requiredPhrases) {
      expect(roleSection.includes(phrase) || platformAdminSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents future backend authorization plan prerequisites and case access prerequisites", () => {
    const source = readRepoFile(planDocPath);
    const backendSection = section(source, "## Future Backend Authorization Plan Prerequisites", /\n## /u);
    const caseAccessSection = section(source, "## Account-Scoped Case Access Prerequisites", /\n## /u);
    const requiredPhrases = [
      "This slice does not approve any account-scoped backend route, flag, request shape, or disabled-route behavior.",
      "later owner-approved implementation plan must name the exact routes and account-scoped resources",
      "require existing route auth first",
      "document the exact account-context input shape",
      "ignore user ID supplied by clients",
      "validate requested account ID as an account ID, not a display name",
      "call a read-only membership lookup for the authenticated actor and requested account",
      "fail closed if the lookup returns null or ambiguous data",
      "return 403 or 404 without revealing whether another user's account exists",
      "define disabled behavior and any default-false flag only in that later approved implementation plan",
      "use account-scoped database predicates before returning case/workflow data",
      "include tests proving no unscoped fallback query exists",
      "Account-scoped case visibility is not approved yet.",
      "an account boundary column or join for the relevant case records",
      "migration and backfill plan using synthetic proof first",
      "no fallback to unscoped case lists",
      "production/PHI gate review"
    ];

    for (const phrase of requiredPhrases) {
      expect(backendSection.includes(phrase) || caseAccessSection.includes(phrase), phrase).toBe(true);
    }
  });

  it("documents required future tests, non-goals, and owner approval phrase", () => {
    const docs = [readRepoFile(planDocPath), readRepoFile(ownerReviewDocPath)].join("\n");
    const requiredPhrases = [
      "OIDC actor identity is derived from verified issuer, audience, JWKS, and configured claims",
      "spoofed account/user headers are ignored or rejected",
      "client-supplied user ID is ignored",
      "display name cannot authorize access",
      "missing membership fails closed",
      "duplicate or ambiguous active memberships fail closed",
      "account-kind mismatch fails closed",
      "synthetic/demo mismatch fails closed",
      "platform-admin does not bypass account membership without a separate approved design",
      "account-scoped case queries cannot fall back to unscoped case lists",
      "no PHI, payload, raw-row, token, JWT, or credentialed values appear in logs or responses",
      "auth integration changes",
      "account-scoped authorization runtime code",
      "account-scoped case filtering",
      "backend account-scoped requests",
      "routes",
      "UI",
      "writes, creates, updates, deletes, or seeds",
      "platform-admin surfaces",
      "production flag enablement",
      "PHI behavior",
      "Approve implementing CaseProof account-scoped authorization runtime enforcement only for the exact routes, resources, roles, disabled flags, schema prerequisites, and PHI posture documented in the implementation plan?",
      exactApprovalPhrase,
      "This owner-review record does not approve implementation."
    ];

    for (const phrase of requiredPhrases) {
      expect(docs.includes(phrase), phrase).toBe(true);
    }
  });

  it("keeps likely runtime files free of new account-scoped authorization implementation", () => {
    const offenders = matchingFileTokens(likelyRuntimeFiles(), [
      {
        label: "new CaseProof account authorization helper",
        pattern:
          /caseProofAccountScopedAuthorization|accountScopedAuthorization|authorize(?:CaseProof)?Account|require(?:CaseProof)?Account(?:Access|Membership|Scope)|assert(?:CaseProof)?Account(?:Access|Membership|Scope)|canAccessCaseProofAccount|enforceAccountScope|accountScopeMiddleware/iu
      },
      {
        label: "account-scoped case route token",
        pattern:
          /accountScopedCase|caseProofAccountCase|\/v1\/caseproof\/accounts\/:accountId|\/v1\/caseproof\/account\/:accountId|\/v1\/caseproof\/account-scoped/iu
      },
      {
        label: "spoofable account/user header authorization",
        pattern:
          /(?:request\.headers|headers\.get|headers\[['"])[\s\S]{0,120}x-(?:account|caseproof-account|user)-id/iu
      },
      {
        label: "accountId cdl-cases query",
        pattern:
          /(?:\/v1\/(?:cdl-cases|sync\/cdl-cases)|listCases|listCdlCases)[\s\S]{0,220}(?:accountId|activeAccount|selectedAccount)|(?:accountId|activeAccount|selectedAccount)[\s\S]{0,220}(?:\/v1\/(?:cdl-cases|sync\/cdl-cases)|listCases|listCdlCases)/iu
      }
    ]);

    expect(offenders).toEqual([]);
  });

  it("keeps the existing CaseProof account-scope endpoint discovery-only", () => {
    const appSource = readRepoFile("sync-backend/src/app.ts");
    const routeSource = readRepoFile("sync-backend/src/routes/caseProofAccountScopes.ts");
    const webClientSource = readRepoFile("web/src/api/client.ts");

    expect(routeSource.match(/\/v1\/caseproof\//gu)).toEqual(["/v1/caseproof/"]);
    expect(routeSource).toContain('"/v1/caseproof/account-scopes"');
    expect(routeSource).toContain('preHandler: requireRole(config, "viewer")');
    expect(routeSource).toContain("listMembershipsForUser(request.actor!.id)");
    expect(routeSource).not.toMatch(/\b(?:getMembership|getMembershipForUser|getAccountById)\s*\(/u);
    expect(routeSource).not.toMatch(/accountId\s*(?:=|===|!==|in|from)\s*(?:request|params|query|body)/iu);
    expect(routeSource).not.toMatch(
      /authorize|authorization|accountScoped|case(?:Id|s)|cdlCases|lab(?:Directory|Exchange|Routing|Data)|packet|patient|PHI/iu
    );
    expect(appSource).toContain("registerCaseProofAccountScopeRoutes");
    expect(
      appSource.replace(
        /registerCaseProof(?:LabDirectory|ExternalExchange|SyntheticTrialWorkspace|SyntheticVision)Routes|registerCaseProof(?:RuntimePosture|PacketReadiness)Route/gu,
        ""
      )
    ).not.toMatch(
      /registerCaseProof(?!AccountScopeRoutes)|accountScopedAuthorization|requireCaseProofAccount/iu
    );
    expect(webClientSource).toContain("/v1/caseproof/account-scopes");
    expect(webClientSource).not.toMatch(/accountId|activeAccount|selectedAccount/u);
  });

  it("keeps this planning guard static and side-effect-free", () => {
    const source = readRepoFile("sync-backend/tests/caseproofAccountScopedAuthorizationPlanDocs.test.ts");

    expect(source).not.toMatch(/from\s+["']\.\.\/src\/(?:app|server|routes|config|db|auth)/u);
    expect(source).not.toMatch(/import\s*\(\s*["']\.\.\/src\//u);
  });
});
