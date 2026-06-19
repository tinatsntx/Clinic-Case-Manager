import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  assertSelectedScopeMatchesAvailableScope,
  isAccountSelectionSafeForDisplay,
  listSelectableAccountScopes,
  selectAccountScope
} from "../src/platform/accountScopeSelection";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function scope(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "acct_va_synthetic",
    accountKind: "va_clinic",
    userId: "user_tina_synthetic",
    membershipRole: "operator",
    ...overrides
  };
}

function relativeRepoPath(absolutePath: string): string {
  return relative(repoRoot, absolutePath).split(sep).join("/");
}

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function sourceFilesUnder(relativeDir: string, extensions = [".ts", ".tsx"]): string[] {
  const root = resolve(repoRoot, relativeDir);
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

describe("CaseProof account-scope selection contract", () => {
  it("selects a valid requested account ID by accountId only", () => {
    const result = selectAccountScope(
      [
        scope({ accountId: "acct_doctor_synthetic", accountKind: "doctor_office", membershipRole: "admin" }),
        scope()
      ],
      "acct_va_synthetic"
    );

    expect(result).toEqual({
      status: "selected",
      selectedScope: {
        accountId: "acct_va_synthetic",
        accountKind: "va_clinic",
        userId: "user_tina_synthetic",
        membershipRole: "operator"
      },
      reasonCodes: [
        "display_name_not_identity",
        "va_scope_preserved",
        "selection_does_not_authorize_cases",
        "human_review_required_before_runtime_use"
      ]
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.selectedScope)).toBe(true);
    expect(Object.isFrozen(result.reasonCodes)).toBe(true);
  });

  it("returns no-selection when no account is requested and never defaults to the first scope", () => {
    const result = selectAccountScope(
      [
        scope({ accountId: "acct_first_synthetic", accountKind: "doctor_office" }),
        scope({ accountId: "acct_second_synthetic", accountKind: "dental_lab" })
      ],
      null
    );

    expect(result).toMatchObject({
      status: "no_selection_requested",
      selectedScope: null,
      reasonCodes: expect.arrayContaining(["no_selection_requested", "requested_account_missing"])
    });
    expect(result.selectedScope).toBeNull();
    expect(selectAccountScope([scope()], "")).toMatchObject({
      status: "no_selection_requested",
      selectedScope: null
    });
  });

  it("fails closed when the requested account is not available", () => {
    expect(selectAccountScope([scope()], "acct_missing_synthetic")).toEqual({
      status: "requested_scope_not_found",
      selectedScope: null,
      reasonCodes: [
        "requested_account_not_available",
        "selection_does_not_authorize_cases",
        "human_review_required_before_runtime_use"
      ]
    });
  });

  it("fails closed when any accountId appears more than once", () => {
    const duplicateScopes = [
      scope({ accountId: "acct_va_synthetic", membershipRole: "operator" }),
      scope({ accountId: "acct_va_synthetic", membershipRole: "viewer" })
    ];

    expect(selectAccountScope(duplicateScopes, "acct_va_synthetic")).toEqual({
      status: "ambiguous_scope",
      selectedScope: null,
      reasonCodes: ["duplicate_account_scope"]
    });
    expect(selectAccountScope([...duplicateScopes].reverse(), "acct_va_synthetic")).toEqual({
      status: "ambiguous_scope",
      selectedScope: null,
      reasonCodes: ["duplicate_account_scope"]
    });
  });

  it("fails closed for invalid or polluted scope lists", () => {
    expect(selectAccountScope([{ ...scope(), accountKind: "commercial" }], "acct_va_synthetic")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null,
      reasonCodes: ["invalid_account_scope"]
    });
    expect(selectAccountScope([{ ...scope(), displayName: "Synthetic Display Name" }], "acct_va_synthetic")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null,
      reasonCodes: ["invalid_account_scope"]
    });
    expect(selectAccountScope("not-a-list" as unknown as AccountScope[], "acct_va_synthetic")).toEqual({
      status: "invalid_scope_list",
      selectedScope: null,
      reasonCodes: ["invalid_account_scope"]
    });
  });

  it("preserves VA account identity and does not mutate it into doctor-office or commercial behavior", () => {
    const result = selectAccountScope(
      [
        scope({ accountId: "acct_doctor_synthetic", accountKind: "doctor_office" }),
        scope({ accountId: "acct_va_synthetic", accountKind: "va_clinic" })
      ],
      "acct_va_synthetic"
    );

    expect(result).toMatchObject({
      status: "selected",
      selectedScope: {
        accountId: "acct_va_synthetic",
        accountKind: "va_clinic"
      },
      reasonCodes: expect.arrayContaining(["va_scope_preserved"])
    });
    expect(result.selectedScope?.accountKind).not.toBe("doctor_office");
  });

  it("keeps doctor-office, dental-lab, demo, and platform-admin scopes separate", () => {
    const availableScopes = [
      scope({ accountId: "acct_doctor_synthetic", accountKind: "doctor_office", membershipRole: "admin" }),
      scope({ accountId: "acct_lab_synthetic", accountKind: "dental_lab", membershipRole: "viewer" }),
      scope({ accountId: "acct_demo_synthetic", accountKind: "demo", membershipRole: "operator" }),
      scope({ accountId: "acct_platform_synthetic", accountKind: "platform_admin", membershipRole: "owner" })
    ];

    expect(selectAccountScope(availableScopes, "acct_doctor_synthetic").selectedScope).toMatchObject({
      accountId: "acct_doctor_synthetic",
      accountKind: "doctor_office"
    });
    expect(selectAccountScope(availableScopes, "acct_lab_synthetic").selectedScope).toMatchObject({
      accountId: "acct_lab_synthetic",
      accountKind: "dental_lab"
    });
    expect(selectAccountScope(availableScopes, "acct_demo_synthetic")).toMatchObject({
      status: "selected",
      reasonCodes: expect.arrayContaining(["demo_scope_separate"])
    });
    expect(selectAccountScope(availableScopes, "acct_platform_synthetic").selectedScope).toMatchObject({
      accountId: "acct_platform_synthetic",
      accountKind: "platform_admin"
    });
  });

  it("returns selected scopes with the exact four minimized fields only", () => {
    const result = selectAccountScope([scope()], "acct_va_synthetic");

    expect(result.status).toBe("selected");
    expect(Object.keys(result.selectedScope ?? {}).sort()).toEqual([
      "accountId",
      "accountKind",
      "membershipRole",
      "userId"
    ]);
    expect(JSON.stringify(result.selectedScope)).not.toMatch(/"(?:displayName|synthetic|environment|status|deletedAt)"/iu);
  });

  it("does not use display names as identity", () => {
    expect(selectAccountScope([scope()], "Synthetic VA Display Name")).toMatchObject({
      status: "requested_scope_not_found",
      selectedScope: null,
      reasonCodes: expect.arrayContaining(["requested_account_not_available"])
    });
    expect(selectAccountScope([{ ...scope(), displayName: "acct_va_synthetic" }], "acct_va_synthetic")).toMatchObject({
      status: "invalid_scope_list",
      selectedScope: null
    });
  });

  it("keeps case, lab, packet, routing, OCR, AI, and PHI payload fields out of outputs", () => {
    const result = selectAccountScope([scope()], "acct_va_synthetic");

    expect(JSON.stringify(result)).not.toMatch(
      /patient|caseData|labData|casePacket|missingInfo|routingDecision|attachment|ocr|aiOutput|rawDbRow|phi/iu
    );
    expect(result.reasonCodes).toContain("selection_does_not_authorize_cases");
  });

  it("returns defensive copies that are not affected by input mutation", () => {
    const original = scope();
    const result = selectAccountScope([original], "acct_va_synthetic");

    original.accountKind = "doctor_office";
    expect(result.selectedScope).toMatchObject({
      accountId: "acct_va_synthetic",
      accountKind: "va_clinic"
    });
    expect(() => {
      (result.selectedScope as AccountScope).accountKind = "doctor_office";
    }).toThrow(TypeError);
  });

  it("is deterministic regardless of input order when account IDs are unique", () => {
    const availableScopes = [
      scope({ accountId: "acct_va_synthetic", accountKind: "va_clinic" }),
      scope({ accountId: "acct_doctor_synthetic", accountKind: "doctor_office" }),
      scope({ accountId: "acct_lab_synthetic", accountKind: "dental_lab" })
    ];

    expect(selectAccountScope(availableScopes, "acct_lab_synthetic")).toEqual(
      selectAccountScope([...availableScopes].reverse(), "acct_lab_synthetic")
    );
  });

  it("handles empty scope lists safely", () => {
    expect(selectAccountScope([], "acct_missing_synthetic")).toMatchObject({
      status: "requested_scope_not_found",
      selectedScope: null
    });
    expect(selectAccountScope([], null)).toMatchObject({
      status: "no_selection_requested",
      selectedScope: null
    });
    expect(listSelectableAccountScopes([])).toEqual([]);
  });

  it("lists selectable scopes only as safe defensive copies", () => {
    const availableScopes = [
      scope({ accountId: "acct_va_synthetic", accountKind: "va_clinic" }),
      scope({ accountId: "acct_doctor_synthetic", accountKind: "doctor_office" })
    ];
    const listedScopes = listSelectableAccountScopes(availableScopes);

    expect(listedScopes).toEqual(availableScopes);
    expect(Object.isFrozen(listedScopes)).toBe(true);
    expect(Object.isFrozen(listedScopes[0])).toBe(true);
    availableScopes[0].accountKind = "doctor_office";
    expect(listedScopes[0].accountKind).toBe("va_clinic");
    expect(listSelectableAccountScopes([{ ...scope(), displayName: "nope" }])).toEqual([]);
  });

  it("asserts an existing selected scope exactly matches an available scope", () => {
    expect(assertSelectedScopeMatchesAvailableScope(scope(), [scope()])).toMatchObject({
      status: "selected",
      selectedScope: {
        accountId: "acct_va_synthetic",
        accountKind: "va_clinic",
        userId: "user_tina_synthetic",
        membershipRole: "operator"
      }
    });
    expect(
      assertSelectedScopeMatchesAvailableScope(scope({ accountKind: "doctor_office" }), [scope()])
    ).toMatchObject({
      status: "blocked",
      selectedScope: null,
      reasonCodes: expect.arrayContaining(["requested_account_not_available"])
    });
  });

  it("identifies selection results that are safe for display only when they match the controlled result schema", () => {
    const result = selectAccountScope([scope()], "acct_va_synthetic");

    expect(isAccountSelectionSafeForDisplay(result)).toBe(true);
    expect(isAccountSelectionSafeForDisplay({ ...result, displayName: "nope" })).toBe(false);
    expect(isAccountSelectionSafeForDisplay({ ...result, reasonCodes: ["unknown_reason"] })).toBe(false);
    expect(isAccountSelectionSafeForDisplay({ ...result, selectedScope: { ...scope(), patient: "nope" } })).toBe(false);
  });

  it("keeps the pure selection contract out of runtime and web surfaces", () => {
    const backendRuntimeFiles = sourceFilesUnder("sync-backend/src").filter(
      (file) => !file.startsWith("sync-backend/src/platform/")
    );
    const webRuntimeFiles = sourceFilesUnder("web/src").filter((file) => !file.startsWith("web/src/test/"));
    const routeFiles = sourceFilesUnder("sync-backend/src/routes");
    const appSource = readRepoFile("sync-backend/src/app.ts");
    const selectionSource = readRepoFile("sync-backend/src/platform/accountScopeSelection.ts");

    expect(matchingFiles(backendRuntimeFiles, /accountScopeSelection|selectAccountScope|activeAccount|selectedAccount/u)).toEqual([]);
    expect(matchingFiles(routeFiles, /accountScopeSelection|selectAccountScope|activeAccount|selectedAccount/u)).toEqual([]);
    expect(matchingFiles(webRuntimeFiles, /accountScopeSelection|selectAccountScope|activeAccount|selectedAccount/u)).toEqual([]);
    expect(appSource).not.toMatch(/accountScopeSelection|selectAccountScope|activeAccount|selectedAccount/u);
    expect(selectionSource).not.toMatch(
      /\b(?:localStorage|sessionStorage|window|document|fetch|express|Fastify|app\.get|app\.post|router|Route|DATABASE_URL|CASEPROOF_ACCOUNTS_ENABLED)\b/u
    );
  });
});
