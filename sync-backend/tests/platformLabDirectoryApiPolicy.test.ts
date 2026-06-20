import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofLabDirectoryApiPolicyResultSchema,
  evaluateCaseProofLabDirectoryApiPolicy,
  isSafeCaseProofLabDirectoryApiPolicyResult
} from "../src/platform/labDirectoryApiPolicy";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const policyPath = "sync-backend/src/platform/labDirectoryApiPolicy.ts";

function scope(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct_doctor_synthetic",
    accountKind: "doctor_office",
    userId: "user_tina_synthetic",
    membershipRole: "admin",
    ...overrides
  };
}

function enabledInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    labDirectoryEnabled: true,
    authenticated: true,
    activeAccountScope: scope(),
    operation: "list",
    ...overrides
  };
}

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

function matchingFiles(files: string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readRepoFile(file))).sort();
}

function runtimeSourceFiles(): string[] {
  return [
    "sync-backend/src/app.ts",
    "sync-backend/src/server.ts",
    ...sourceFilesUnder("sync-backend/src/routes"),
    ...sourceFilesUnder("sync-backend/src/services"),
    ...sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/"))
  ].filter((file) => existsSync(pathFor(file)));
}

describe("CaseProof lab-directory API policy contract", () => {
  it("returns disabled 404 before auth, active account, operation, or entry validation", () => {
    const variants = [
      {},
      {
        labDirectoryEnabled: false,
        authenticated: true,
        activeAccountScope: scope(),
        operation: "detail",
        requestedEntryId: "lab-synthetic-entry",
        accountId: "acct_spoofed"
      },
      {
        labDirectoryEnabled: false,
        authenticated: false,
        activeAccountScope: null,
        operation: "not-valid",
        requestedEntryId: "../not-safe"
      }
    ];

    for (const input of variants) {
      expect(evaluateCaseProofLabDirectoryApiPolicy(input)).toEqual({
        status: "disabled_not_found",
        httpStatus: 404,
        reasonCodes: ["lab_directory_disabled", "disabled_before_auth"]
      });
    }
  });

  it("requires an authenticated actor only after the disabled gate is open", () => {
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(enabledInput({ authenticated: false }))
    ).toEqual({
      status: "unauthenticated",
      httpStatus: 401,
      reasonCodes: ["authentication_required"]
    });
  });

  it("fails closed when enabled without a valid active account scope", () => {
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(enabledInput({ activeAccountScope: null }))
    ).toEqual({
      status: "active_account_required",
      httpStatus: 403,
      reasonCodes: ["active_account_scope_required"]
    });
    const missingActiveAccountScope = enabledInput();
    delete missingActiveAccountScope.activeAccountScope;
    expect(evaluateCaseProofLabDirectoryApiPolicy(missingActiveAccountScope)).toEqual({
      status: "active_account_required",
      httpStatus: 403,
      reasonCodes: ["active_account_scope_required"]
    });
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(
        enabledInput({ activeAccountScope: { ...scope(), displayName: "Synthetic Display Name" } })
      )
    ).toEqual({
      status: "active_account_required",
      httpStatus: 403,
      reasonCodes: ["active_account_scope_invalid"]
    });
  });

  it("does not accept client-provided account or user boundary fields", () => {
    const spoofedInputs = [
      enabledInput({ accountId: "acct_spoofed" }),
      enabledInput({ userId: "user_spoofed" }),
      enabledInput({ activeAccountId: "acct_spoofed" }),
      enabledInput({ createdByAccountId: "acct_spoofed" }),
      enabledInput({ created_by_account_id: "acct_spoofed" })
    ];

    for (const input of spoofedInputs) {
      expect(evaluateCaseProofLabDirectoryApiPolicy(input)).toEqual({
        status: "invalid_request",
        httpStatus: 400,
        reasonCodes: ["client_supplied_account_boundary_forbidden"]
      });
    }
  });

  it("allows list requests only when no entry id is supplied", () => {
    expect(evaluateCaseProofLabDirectoryApiPolicy(enabledInput({ operation: "list" }))).toEqual({
      status: "allowed",
      httpStatus: 200,
      reasonCodes: [
        "read_only_internal_api_only",
        "active_account_id_is_boundary",
        "display_name_not_identity",
        "allowed_does_not_authorize_lab_exchange",
        "allowed_does_not_authorize_writes",
        "phi_access_not_authorized"
      ]
    });
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(enabledInput({ operation: "list", requestedEntryId: "lab-entry" }))
    ).toEqual({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["entry_id_not_allowed_for_list"]
    });
  });

  it("requires a valid entry id for detail requests", () => {
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(enabledInput({ operation: "detail", requestedEntryId: null }))
    ).toEqual({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["entry_id_required"]
    });
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(enabledInput({ operation: "detail", requestedEntryId: "../bad" }))
    ).toEqual({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["entry_id_invalid"]
    });
    expect(
      evaluateCaseProofLabDirectoryApiPolicy(
        enabledInput({ operation: "detail", requestedEntryId: "lab-synthetic-entry" })
      )
    ).toMatchObject({
      status: "allowed",
      httpStatus: 200,
      reasonCodes: expect.arrayContaining(["read_only_internal_api_only", "active_account_id_is_boundary"])
    });
  });

  it("keeps policy results deterministic, schema-safe, minimized, and frozen", () => {
    const input = enabledInput({ operation: "detail", requestedEntryId: "lab-synthetic-entry" });
    const first = evaluateCaseProofLabDirectoryApiPolicy(input);
    const second = evaluateCaseProofLabDirectoryApiPolicy({ ...input });

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(caseProofLabDirectoryApiPolicyResultSchema.safeParse(first).success).toBe(true);
    expect(isSafeCaseProofLabDirectoryApiPolicyResult(first)).toBe(true);
    expect(Object.keys(first).sort()).toEqual(["httpStatus", "reasonCodes", "status"]);
    expect(JSON.stringify(first)).not.toMatch(
      /accountId|userId|displayName|patient|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput/iu
    );
    expect(isSafeCaseProofLabDirectoryApiPolicyResult({ ...first, accountId: "acct_leak" })).toBe(false);
    expect(isSafeCaseProofLabDirectoryApiPolicyResult({ ...first, reasonCodes: ["unknown"] })).toBe(false);
  });

  it("does not turn allowed reads into lab exchange, write, public link, or PHI authorization", () => {
    const allowed = evaluateCaseProofLabDirectoryApiPolicy(enabledInput());

    expect(allowed).toMatchObject({ status: "allowed", httpStatus: 200 });
    expect(allowed.reasonCodes).toEqual([
      "read_only_internal_api_only",
      "active_account_id_is_boundary",
      "display_name_not_identity",
      "allowed_does_not_authorize_lab_exchange",
      "allowed_does_not_authorize_writes",
      "phi_access_not_authorized"
    ]);
  });

  it("stays pure and only routes through approved backend policy plus read-only web display paths", () => {
    const policySource = readRepoFile(policyPath);
    const runtimeFiles = runtimeSourceFiles();

    expect(matchingFiles(runtimeFiles, /labDirectoryApiPolicy|evaluateCaseProofLabDirectoryApiPolicy/u)).toEqual([
      "sync-backend/src/routes/caseProofLabDirectory.ts"
    ]);
    expect(matchingFiles(runtimeFiles, /\/v1\/caseproof\/lab-directory/iu)).toEqual([
      "sync-backend/src/routes/caseProofLabDirectory.ts",
      "web/src/api/client.ts"
    ]);
    expect(matchingFiles(runtimeFiles, /listCaseProofLabDirectoryEntries|Settings -> CaseProof lab directory/u)).toEqual([
      "web/src/App.tsx",
      "web/src/api/client.ts"
    ]);
    expect(policySource).not.toMatch(
      /\b(?:Fastify|express|router|app\.get|app\.post|fetch|DATABASE_URL|CASEPROOF_LAB_DIRECTORY_ENABLED|INSERT|UPDATE|DELETE|UPSERT|ON CONFLICT|localStorage|window|document)\b/iu
    );
    expect(policySource).not.toMatch(/(?:accountId|userId).*query|query.*(?:accountId|userId)/iu);
  });

  it("documents the pure policy contract without approving web, writes, or PHI behavior", () => {
    const doc = readRepoFile("docs/caseproof-lab-directory-api-policy-contract.md");

    expect(doc).toContain("not itself a route");
    expect(doc).toContain("approved route calls it before any lab-directory store read");
    expect(doc).toContain("404 before auth");
    expect(doc).toContain("authenticated actor");
    expect(doc).toContain("active account scope");
    expect(doc).toContain("client-provided accountId/userId");
    expect(doc).toContain("does not authorize lab exchange");
    expect(doc).toContain("writes");
    expect(doc).toContain("public links");
    expect(doc).toContain("PHI access");
    expect(doc).toContain("Route Adoption Gate");
  });
});
