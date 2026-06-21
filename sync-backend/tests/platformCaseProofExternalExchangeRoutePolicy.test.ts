import { describe, expect, it } from "vitest";
import type { AccountScope } from "../src/platform/accountIsolation";
import {
  caseProofExternalExchangeRouteBodyClassSchema,
  caseProofExternalExchangeRouteMethodSchema,
  caseProofExternalExchangeRouteOperationSchema,
  caseProofExternalExchangeRoutePolicyReasonCodeSchema,
  caseProofExternalExchangeRoutePolicyResultSchema,
  caseProofExternalExchangeRoutePolicyStatusSchema,
  evaluateCaseProofExternalExchangeRoutePolicy,
  isSafeCaseProofExternalExchangeRoutePolicyResult,
  type CaseProofExternalExchangeRouteBodyClass,
  type CaseProofExternalExchangeRouteMethod,
  type CaseProofExternalExchangeRouteOperation,
  type CaseProofExternalExchangeRoutePolicyResult
} from "../src/platform/caseProofExternalExchangeRoutePolicy";

function scope(overrides: Partial<AccountScope> = {}): AccountScope {
  return {
    accountId: "synthetic-dental-office",
    accountKind: "doctor_office",
    userId: "synthetic-user",
    membershipRole: "operator",
    ...overrides
  };
}

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    externalExchangeRoutesEnabled: true,
    authenticated: true,
    activeAccountScope: scope(),
    operation: "create_draft" satisfies CaseProofExternalExchangeRouteOperation,
    method: "POST" satisfies CaseProofExternalExchangeRouteMethod,
    bodyClass: "metadata_only_draft_request" satisfies CaseProofExternalExchangeRouteBodyClass,
    requestedDraftId: null,
    ...overrides
  };
}

function expectNoOperationalBehavior(result: CaseProofExternalExchangeRoutePolicyResult): void {
  expect(result.sendDispatchAllowed).toBe(false);
  expect(result.labExchangeAllowed).toBe(false);
  expect(result.statusEventWriteAllowed).toBe(false);
  expect(result.labAcceptanceWriteAllowed).toBe(false);
  expect(result.writesAllowed).toBe(false);
  expect(result.routeEnablementAllowed).toBe(false);
  expect(result.featureFlagEnablementAllowed).toBe(false);
  expect(result.publicLinkAllowed).toBe(false);
  expect(result.attachmentStorageAllowed).toBe(false);
  expect(result.aiRuntimeAllowed).toBe(false);
  expect(result.productionPhiEntryAllowed).toBe(false);
  expect(JSON.stringify(result)).not.toMatch(
    /patient|caseNote|ocr|image|fileBytes|credential|token|prompt|model|rawPayload|rawResponse|email|sms|webhook/iu
  );
}

describe("CaseProof external exchange route policy", () => {
  it("keeps controlled operations, methods, body classes, statuses, and reason codes stable", () => {
    expect(caseProofExternalExchangeRouteOperationSchema.options).toEqual([
      "create_draft",
      "read_draft",
      "confirm_draft",
      "cancel_draft"
    ]);
    expect(caseProofExternalExchangeRouteMethodSchema.options).toEqual(["GET", "POST"]);
    expect(caseProofExternalExchangeRouteBodyClassSchema.options).toEqual([
      "none",
      "metadata_only_draft_request",
      "metadata_only_staff_confirmation",
      "metadata_only_cancellation"
    ]);
    expect(caseProofExternalExchangeRoutePolicyStatusSchema.options).toEqual([
      "disabled_not_found",
      "unauthenticated",
      "active_account_required",
      "forbidden_role",
      "invalid_request",
      "allowed_metadata_only"
    ]);
    expect(caseProofExternalExchangeRoutePolicyReasonCodeSchema.options).toContain("disabled_before_body_parse");
    expect(caseProofExternalExchangeRoutePolicyReasonCodeSchema.options).toContain("invalid_request");
    expect(caseProofExternalExchangeRoutePolicyReasonCodeSchema.options).toContain("confirm_is_not_dispatch");
    expect(caseProofExternalExchangeRoutePolicyReasonCodeSchema.options).toContain("send_dispatch_forbidden");
  });

  it("returns disabled 404 before auth, active account, route metadata, or body parsing", () => {
    const result = evaluateCaseProofExternalExchangeRoutePolicy({
      externalExchangeRoutesEnabled: false,
      authenticated: true,
      activeAccountScope: { accountId: "" },
      operation: "not_valid",
      method: "PUT",
      bodyClass: "raw_phi_payload",
      accountId: "spoofed"
    });

    expect(result).toEqual({
      status: "disabled_not_found",
      httpStatus: 404,
      operation: null,
      method: null,
      routeTemplate: null,
      bodyClass: null,
      requiredRole: "operator_or_stricter",
      routePolicyAllowed: false,
      sendDispatchAllowed: false,
      labExchangeAllowed: false,
      statusEventWriteAllowed: false,
      labAcceptanceWriteAllowed: false,
      writesAllowed: false,
      routeEnablementAllowed: false,
      featureFlagEnablementAllowed: false,
      publicLinkAllowed: false,
      attachmentStorageAllowed: false,
      aiRuntimeAllowed: false,
      productionPhiEntryAllowed: false,
      reasonCodes: [
        "external_exchange_routes_disabled",
        "disabled_before_auth",
        "disabled_before_body_parse",
        "send_dispatch_forbidden"
      ]
    });
    expectNoOperationalBehavior(result);
  });

  it("requires authentication after the disabled gate is open", () => {
    expect(evaluateCaseProofExternalExchangeRoutePolicy(input({ authenticated: false }))).toMatchObject({
      status: "unauthenticated",
      httpStatus: 401,
      routePolicyAllowed: false,
      reasonCodes: ["authentication_required", "send_dispatch_forbidden"]
    });
  });

  it("rejects client-supplied account, actor, role, and lab boundary fields", () => {
    for (const forbidden of [
      { accountId: "spoofed" },
      { activeAccountId: "spoofed" },
      { sourceAccountId: "spoofed" },
      { targetLabId: "spoofed" }
    ]) {
      expect(evaluateCaseProofExternalExchangeRoutePolicy(input(forbidden))).toMatchObject({
        status: "invalid_request",
        httpStatus: 400,
        reasonCodes: ["client_supplied_account_boundary_forbidden", "send_dispatch_forbidden"]
      });
    }

    for (const forbidden of [{ actorId: "spoofed" }, { userId: "spoofed" }, { role: "admin" }]) {
      expect(evaluateCaseProofExternalExchangeRoutePolicy(input(forbidden))).toMatchObject({
        status: "invalid_request",
        httpStatus: 400,
        reasonCodes: ["client_supplied_actor_boundary_forbidden", "send_dispatch_forbidden"]
      });
    }
  });

  it("requires a valid active account scope and operator-or-stricter membership role", () => {
    expect(evaluateCaseProofExternalExchangeRoutePolicy(input({ activeAccountScope: null }))).toMatchObject({
      status: "active_account_required",
      httpStatus: 403,
      reasonCodes: ["active_account_scope_required", "send_dispatch_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeRoutePolicy(input({ activeAccountScope: { ...scope(), extra: "bad" } }))
    ).toMatchObject({
      status: "active_account_required",
      httpStatus: 403,
      reasonCodes: ["active_account_scope_invalid", "send_dispatch_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeRoutePolicy(input({ activeAccountScope: scope({ membershipRole: "viewer" }) }))
    ).toMatchObject({
      status: "forbidden_role",
      httpStatus: 403,
      reasonCodes: ["operator_role_required", "send_dispatch_forbidden"]
    });
  });

  it("allows only the documented route manifest candidates", () => {
    const cases: Array<{
      operation: CaseProofExternalExchangeRouteOperation;
      method: CaseProofExternalExchangeRouteMethod;
      bodyClass: CaseProofExternalExchangeRouteBodyClass;
      requestedDraftId?: string | null;
      routeTemplate: string;
    }> = [
      {
        operation: "create_draft",
        method: "POST",
        bodyClass: "metadata_only_draft_request",
        requestedDraftId: null,
        routeTemplate: "/v1/caseproof/external-exchange/drafts"
      },
      {
        operation: "read_draft",
        method: "GET",
        bodyClass: "none",
        requestedDraftId: "draft:synthetic",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId"
      },
      {
        operation: "confirm_draft",
        method: "POST",
        bodyClass: "metadata_only_staff_confirmation",
        requestedDraftId: "draft:synthetic",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/confirm"
      },
      {
        operation: "cancel_draft",
        method: "POST",
        bodyClass: "metadata_only_cancellation",
        requestedDraftId: "draft:synthetic",
        routeTemplate: "/v1/caseproof/external-exchange/drafts/:draftId/cancel"
      }
    ];

    for (const routeCase of cases) {
      const { routeTemplate, ...policyInput } = routeCase;
      const result = evaluateCaseProofExternalExchangeRoutePolicy(input(policyInput));

      expect(result).toMatchObject({
        status: "allowed_metadata_only",
        httpStatus: 200,
        operation: routeCase.operation,
        method: routeCase.method,
        routeTemplate,
        bodyClass: routeCase.bodyClass,
        requiredRole: "operator_or_stricter",
        routePolicyAllowed: true
      });
      expect(result.reasonCodes).toEqual([
        "route_manifest_candidate_only",
        "active_account_id_is_boundary",
        "confirm_is_not_dispatch",
        "non_dispatch_route_policy_only",
        "send_dispatch_forbidden",
        "lab_exchange_forbidden",
        "status_event_write_forbidden",
        "lab_acceptance_write_forbidden",
        "writes_forbidden",
        "route_enablement_forbidden",
        "feature_flag_enablement_forbidden",
        "public_link_forbidden",
        "attachment_storage_forbidden",
        "ai_runtime_forbidden",
        "production_phi_entry_not_allowed"
      ]);
      expectNoOperationalBehavior(result);
    }
  });

  it("fails closed on invalid method, body class, operation, draft id, or unexpected raw body keys", () => {
    expect(evaluateCaseProofExternalExchangeRoutePolicy(input({ operation: "send_now" }))).toMatchObject({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["invalid_operation", "send_dispatch_forbidden"]
    });
    expect(evaluateCaseProofExternalExchangeRoutePolicy(input({ method: "GET" }))).toMatchObject({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["invalid_method", "send_dispatch_forbidden"]
    });
    expect(evaluateCaseProofExternalExchangeRoutePolicy(input({ bodyClass: "none" }))).toMatchObject({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["invalid_body_class", "metadata_only_body_required", "send_dispatch_forbidden"]
    });
    expect(evaluateCaseProofExternalExchangeRoutePolicy(input({ requestedDraftId: "draft:synthetic" }))).toMatchObject({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["draft_id_not_allowed_for_create", "send_dispatch_forbidden"]
    });
    expect(
      evaluateCaseProofExternalExchangeRoutePolicy(
        input({ operation: "read_draft", method: "GET", bodyClass: "none", requestedDraftId: "../bad" })
      )
    ).toMatchObject({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["draft_id_invalid", "send_dispatch_forbidden"]
    });
    const unexpectedBodyKeyResult = evaluateCaseProofExternalExchangeRoutePolicy(input({ patientName: "Synthetic Patient" }));
    expect(unexpectedBodyKeyResult).toMatchObject({
      status: "invalid_request",
      httpStatus: 400,
      reasonCodes: ["invalid_request", "send_dispatch_forbidden"]
    });
    expect(caseProofExternalExchangeRoutePolicyResultSchema.safeParse(unexpectedBodyKeyResult).success).toBe(true);
  });

  it("keeps results deterministic, schema-safe, minimized, and frozen", () => {
    const first = evaluateCaseProofExternalExchangeRoutePolicy(input());
    const second = evaluateCaseProofExternalExchangeRoutePolicy({ ...input() });

    expect(first).toEqual(second);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.reasonCodes)).toBe(true);
    expect(caseProofExternalExchangeRoutePolicyResultSchema.safeParse(first).success).toBe(true);
    expect(isSafeCaseProofExternalExchangeRoutePolicyResult(first)).toBe(true);
    expect(Object.keys(first).sort()).toEqual([
      "aiRuntimeAllowed",
      "attachmentStorageAllowed",
      "bodyClass",
      "featureFlagEnablementAllowed",
      "httpStatus",
      "labAcceptanceWriteAllowed",
      "labExchangeAllowed",
      "method",
      "operation",
      "productionPhiEntryAllowed",
      "publicLinkAllowed",
      "reasonCodes",
      "requiredRole",
      "routeEnablementAllowed",
      "routePolicyAllowed",
      "routeTemplate",
      "sendDispatchAllowed",
      "status",
      "statusEventWriteAllowed",
      "writesAllowed"
    ]);
    expect(isSafeCaseProofExternalExchangeRoutePolicyResult({ ...first, accountId: "leak" })).toBe(false);
    expect(isSafeCaseProofExternalExchangeRoutePolicyResult({ ...first, reasonCodes: ["unknown"] })).toBe(false);
  });
});
