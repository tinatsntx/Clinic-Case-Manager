import { z } from "zod";
import { accountKindSchema } from "./accountIsolation";
import {
  caseProofLabVerificationStatusSchema,
  labConnectionStatusSchema,
  labDirectoryEntryKindSchema
} from "./labDirectory";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe CaseProof pilot identifier.");

export const caseProofLimitedPilotGateStatusSchema = z.enum([
  "disabled_not_available",
  "blocked",
  "eligible_draft"
]);

export const caseProofLimitedPilotRouteTypeSchema = z.enum([
  "read_only_web",
  "manual_case_entry",
  "iphone_backup_import"
]);

export const caseProofLimitedPilotKillCriterionSchema = z.enum([
  "owner_pause",
  "auth_or_role_failure",
  "cross_account_access",
  "phi_log_or_payload_leak",
  "backup_or_restore_gap",
  "unexpected_write_send_or_exchange",
  "lab_scope_mismatch",
  "ai_or_attachment_runtime_enabled"
]);

export const caseProofLimitedPilotGateControlSchema = z.enum([
  "owner_go_required",
  "single_account_scope",
  "single_lab_scope",
  "single_route_type",
  "one_case_cap",
  "rollback_owner_required",
  "support_owner_required",
  "backup_owner_required",
  "log_review_owner_required",
  "baa_vendor_posture_required",
  "role_roster_required",
  "mfa_policy_required",
  "resource_gate_required",
  "final_smoke_required",
  "final_log_review_required",
  "fresh_backup_required",
  "kill_criteria_required",
  "disabled_by_default"
]);

export const caseProofLimitedPilotGateReasonCodeSchema = z.enum([
  "limited_pilot_disabled",
  "invalid_request",
  "owner_go_required",
  "pilot_scope_required",
  "single_account_required",
  "single_lab_required",
  "single_route_required",
  "one_case_cap_required",
  "doctor_office_account_required",
  "verified_caseproof_lab_required",
  "active_lab_connection_required",
  "production_scope_required",
  "client_scope_fields_forbidden",
  "seamless_candidate_not_send_permission",
  "baa_vendor_posture_required",
  "backup_owner_required",
  "log_review_owner_required",
  "rollback_owner_required",
  "support_owner_required",
  "role_roster_required",
  "mfa_policy_required",
  "resource_gate_required",
  "final_smoke_required",
  "final_log_review_required",
  "fresh_backup_required",
  "kill_criteria_required",
  "kill_criteria_incomplete",
  "pilot_start_not_allowed",
  "production_phi_entry_not_allowed",
  "writes_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "lab_exchange_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "send_forbidden"
]);

export const caseProofLimitedPilotScopeSchema = z
  .object({
    pilotLabel: boundedIdentifier,
    accountIds: z.array(boundedIdentifier).length(1),
    accountKinds: z.array(accountKindSchema).length(1),
    labEntryIds: z.array(boundedIdentifier).length(1),
    labEntryKinds: z.array(labDirectoryEntryKindSchema).length(1),
    labConnectionStatuses: z.array(labConnectionStatusSchema).length(1),
    labVerificationStatuses: z.array(caseProofLabVerificationStatusSchema).length(1),
    routeTypes: z.array(caseProofLimitedPilotRouteTypeSchema).length(1),
    maxPilotCases: z.literal(1),
    synthetic: z.literal(false),
    seamlessExchangeCandidate: z.literal(false).optional()
  })
  .strict()
  .superRefine((scope, context) => {
    if (scope.accountKinds[0] !== "doctor_office") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accountKinds"],
        message: "Limited pilot scope requires one doctor-office account."
      });
    }

    if (scope.labEntryKinds[0] !== "caseproof_lab") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["labEntryKinds"],
        message: "Limited pilot scope requires one CaseProof lab entry."
      });
    }

    if (scope.labConnectionStatuses[0] !== "active") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["labConnectionStatuses"],
        message: "Limited pilot scope requires an active lab connection."
      });
    }

    if (scope.labVerificationStatuses[0] !== "verified") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["labVerificationStatuses"],
        message: "Limited pilot scope requires a verified CaseProof lab."
      });
    }
  });

export const caseProofLimitedPilotGateResultSchema = z
  .object({
    status: caseProofLimitedPilotGateStatusSchema,
    pilotLabel: boundedIdentifier.nullable(),
    accountId: boundedIdentifier.nullable(),
    labEntryId: boundedIdentifier.nullable(),
    routeType: caseProofLimitedPilotRouteTypeSchema.nullable(),
    maxPilotCases: z.literal(1).nullable(),
    limitedPilotGateEligible: z.boolean(),
    pilotStartAllowed: z.literal(false),
    productionPhiEntryAllowed: z.literal(false),
    writesAllowed: z.literal(false),
    routeEnablementAllowed: z.literal(false),
    featureFlagEnablementAllowed: z.literal(false),
    labExchangeAllowed: z.literal(false),
    publicLinkAllowed: z.literal(false),
    attachmentStorageAllowed: z.literal(false),
    aiRuntimeAllowed: z.literal(false),
    sendAllowed: z.literal(false),
    requiredControls: z.array(caseProofLimitedPilotGateControlSchema),
    killCriteria: z.array(caseProofLimitedPilotKillCriterionSchema),
    reasonCodes: z.array(caseProofLimitedPilotGateReasonCodeSchema)
  })
  .strict();

export type CaseProofLimitedPilotGateStatus = z.infer<typeof caseProofLimitedPilotGateStatusSchema>;
export type CaseProofLimitedPilotRouteType = z.infer<typeof caseProofLimitedPilotRouteTypeSchema>;
export type CaseProofLimitedPilotKillCriterion = z.infer<typeof caseProofLimitedPilotKillCriterionSchema>;
export type CaseProofLimitedPilotGateControl = z.infer<typeof caseProofLimitedPilotGateControlSchema>;
export type CaseProofLimitedPilotGateReasonCode = z.infer<typeof caseProofLimitedPilotGateReasonCodeSchema>;

export type CaseProofLimitedPilotGateResult = Readonly<{
  status: CaseProofLimitedPilotGateStatus;
  pilotLabel: string | null;
  accountId: string | null;
  labEntryId: string | null;
  routeType: CaseProofLimitedPilotRouteType | null;
  maxPilotCases: 1 | null;
  limitedPilotGateEligible: boolean;
  pilotStartAllowed: false;
  productionPhiEntryAllowed: false;
  writesAllowed: false;
  routeEnablementAllowed: false;
  featureFlagEnablementAllowed: false;
  labExchangeAllowed: false;
  publicLinkAllowed: false;
  attachmentStorageAllowed: false;
  aiRuntimeAllowed: false;
  sendAllowed: false;
  requiredControls: readonly CaseProofLimitedPilotGateControl[];
  killCriteria: readonly CaseProofLimitedPilotKillCriterion[];
  reasonCodes: readonly CaseProofLimitedPilotGateReasonCode[];
}>;

export interface CaseProofLimitedPilotGateInput {
  limitedPilotGateEnabled: boolean;
  ownerGoRecorded: boolean;
  scope: unknown;
  approvals: unknown;
  killCriteria: unknown;
}

const allowedInputKeys = Object.freeze([
  "approvals",
  "killCriteria",
  "limitedPilotGateEnabled",
  "ownerGoRecorded",
  "scope"
]);

const requiredControls = Object.freeze([
  "owner_go_required",
  "single_account_scope",
  "single_lab_scope",
  "single_route_type",
  "one_case_cap",
  "rollback_owner_required",
  "support_owner_required",
  "backup_owner_required",
  "log_review_owner_required",
  "baa_vendor_posture_required",
  "role_roster_required",
  "mfa_policy_required",
  "resource_gate_required",
  "final_smoke_required",
  "final_log_review_required",
  "fresh_backup_required",
  "kill_criteria_required",
  "disabled_by_default"
] satisfies CaseProofLimitedPilotGateControl[]);

const requiredKillCriteria = Object.freeze([
  "owner_pause",
  "auth_or_role_failure",
  "cross_account_access",
  "phi_log_or_payload_leak",
  "backup_or_restore_gap",
  "unexpected_write_send_or_exchange",
  "lab_scope_mismatch",
  "ai_or_attachment_runtime_enabled"
] satisfies CaseProofLimitedPilotKillCriterion[]);

const invariantReasonCodes = Object.freeze([
  "pilot_start_not_allowed",
  "production_phi_entry_not_allowed",
  "writes_forbidden",
  "route_enablement_forbidden",
  "feature_flag_enablement_forbidden",
  "lab_exchange_forbidden",
  "public_link_forbidden",
  "attachment_storage_forbidden",
  "ai_runtime_forbidden",
  "send_forbidden"
] satisfies CaseProofLimitedPilotGateReasonCode[]);

const approvalReasonCodes = Object.freeze({
  baaVendorPostureConfirmed: "baa_vendor_posture_required",
  backupOwnerAssigned: "backup_owner_required",
  logReviewOwnerAssigned: "log_review_owner_required",
  rollbackOwnerAssigned: "rollback_owner_required",
  supportOwnerAssigned: "support_owner_required",
  roleRosterApproved: "role_roster_required",
  mfaPolicyApproved: "mfa_policy_required",
  phiProductionResourceGatePassed: "resource_gate_required",
  finalSmokePassed: "final_smoke_required",
  finalLogReviewPassed: "final_log_review_required",
  freshBackupConfirmed: "fresh_backup_required"
} satisfies Record<string, CaseProofLimitedPilotGateReasonCode>);

export function evaluateCaseProofLimitedPilotGate(input: unknown): CaseProofLimitedPilotGateResult {
  if (!isRecord(input) || input.limitedPilotGateEnabled !== true) {
    return result(null, null, null, null, null, false, [], [
      "limited_pilot_disabled",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
  }

  if (hasUnexpectedKeys(input)) {
    return result(null, null, null, null, null, false, [], [
      "invalid_request",
      "pilot_start_not_allowed",
      "production_phi_entry_not_allowed"
    ]);
  }

  const scopeParse = caseProofLimitedPilotScopeSchema.safeParse(input.scope);
  const scope = scopeParse.success ? scopeParse.data : null;
  const killCriteria = parseKillCriteria(input.killCriteria);
  const blockingReasons: CaseProofLimitedPilotGateReasonCode[] = [];

  if (input.ownerGoRecorded !== true) {
    blockingReasons.push("owner_go_required");
  }

  if (!isRecord(input.scope)) {
    blockingReasons.push("pilot_scope_required");
  } else {
    if (!scopeParse.success) {
      blockingReasons.push(...scopeReasonCodes(input.scope));
    }
  }

  blockingReasons.push(...approvalReasonCodesFor(input.approvals));
  blockingReasons.push(...killCriteria.reasonCodes);

  if (blockingReasons.length > 0 || !scope || !killCriteria.valid) {
    return result(
      scope?.pilotLabel ?? null,
      scope?.accountIds[0] ?? null,
      scope?.labEntryIds[0] ?? null,
      scope?.routeTypes[0] ?? null,
      scope?.maxPilotCases ?? null,
      false,
      killCriteria.criteria,
      [...blockingReasons, "pilot_start_not_allowed", "production_phi_entry_not_allowed"]
    );
  }

  return result(
    scope.pilotLabel,
    scope.accountIds[0],
    scope.labEntryIds[0],
    scope.routeTypes[0],
    scope.maxPilotCases,
    true,
    killCriteria.criteria,
    invariantReasonCodes
  );
}

export function isSafeCaseProofLimitedPilotGateResult(
  value: unknown
): value is CaseProofLimitedPilotGateResult {
  return caseProofLimitedPilotGateResultSchema.safeParse(value).success;
}

function result(
  pilotLabel: string | null,
  accountId: string | null,
  labEntryId: string | null,
  routeType: CaseProofLimitedPilotRouteType | null,
  maxPilotCases: 1 | null,
  limitedPilotGateEligible: boolean,
  killCriteria: readonly CaseProofLimitedPilotKillCriterion[],
  reasonCodes: readonly CaseProofLimitedPilotGateReasonCode[]
): CaseProofLimitedPilotGateResult {
  return Object.freeze({
    status: statusFor(limitedPilotGateEligible, reasonCodes),
    pilotLabel,
    accountId,
    labEntryId,
    routeType,
    maxPilotCases,
    limitedPilotGateEligible,
    pilotStartAllowed: false,
    productionPhiEntryAllowed: false,
    writesAllowed: false,
    routeEnablementAllowed: false,
    featureFlagEnablementAllowed: false,
    labExchangeAllowed: false,
    publicLinkAllowed: false,
    attachmentStorageAllowed: false,
    aiRuntimeAllowed: false,
    sendAllowed: false,
    requiredControls: Object.freeze(limitedPilotGateEligible ? [...requiredControls] : []),
    killCriteria: Object.freeze(unique(killCriteria)),
    reasonCodes: Object.freeze(unique(reasonCodes))
  });
}

function statusFor(
  limitedPilotGateEligible: boolean,
  reasonCodes: readonly CaseProofLimitedPilotGateReasonCode[]
): CaseProofLimitedPilotGateStatus {
  if (limitedPilotGateEligible) return "eligible_draft";
  return reasonCodes.includes("limited_pilot_disabled") ? "disabled_not_available" : "blocked";
}

function scopeReasonCodes(scope: Record<string, unknown>): CaseProofLimitedPilotGateReasonCode[] {
  const reasons: CaseProofLimitedPilotGateReasonCode[] = [];
  const accountIds = Array.isArray(scope.accountIds) ? scope.accountIds : [];
  const accountKinds = Array.isArray(scope.accountKinds) ? scope.accountKinds : [];
  const labEntryIds = Array.isArray(scope.labEntryIds) ? scope.labEntryIds : [];
  const labEntryKinds = Array.isArray(scope.labEntryKinds) ? scope.labEntryKinds : [];
  const labConnectionStatuses = Array.isArray(scope.labConnectionStatuses) ? scope.labConnectionStatuses : [];
  const labVerificationStatuses = Array.isArray(scope.labVerificationStatuses) ? scope.labVerificationStatuses : [];
  const routeTypes = Array.isArray(scope.routeTypes) ? scope.routeTypes : [];

  if (accountIds.length !== 1) reasons.push("single_account_required");
  if (labEntryIds.length !== 1) reasons.push("single_lab_required");
  if (routeTypes.length !== 1) reasons.push("single_route_required");
  if (scope.maxPilotCases !== 1) reasons.push("one_case_cap_required");
  if (accountKinds.length !== 1 || accountKinds[0] !== "doctor_office") reasons.push("doctor_office_account_required");
  if (labEntryKinds.length !== 1 || labEntryKinds[0] !== "caseproof_lab") reasons.push("verified_caseproof_lab_required");
  if (labConnectionStatuses.length !== 1 || labConnectionStatuses[0] !== "active") {
    reasons.push("active_lab_connection_required");
  }
  if (labVerificationStatuses.length !== 1 || labVerificationStatuses[0] !== "verified") {
    reasons.push("verified_caseproof_lab_required");
  }
  if (scope.synthetic !== false) reasons.push("production_scope_required");
  if ("accountId" in scope || "labId" in scope || "clientAccountId" in scope || "clientLabId" in scope) {
    reasons.push("client_scope_fields_forbidden");
  }
  if (scope.seamlessExchangeCandidate !== undefined && scope.seamlessExchangeCandidate !== false) {
    reasons.push("seamless_candidate_not_send_permission");
  }
  if (!("pilotLabel" in scope)) reasons.push("pilot_scope_required");

  return reasons.length > 0 ? reasons : ["pilot_scope_required"];
}

function approvalReasonCodesFor(approvals: unknown): CaseProofLimitedPilotGateReasonCode[] {
  if (!isRecord(approvals)) {
    return Object.values(approvalReasonCodes);
  }

  return Object.entries(approvalReasonCodes)
    .filter(([key]) => approvals[key] !== true)
    .map(([, reason]) => reason);
}

function parseKillCriteria(value: unknown): {
  valid: boolean;
  criteria: CaseProofLimitedPilotKillCriterion[];
  reasonCodes: CaseProofLimitedPilotGateReasonCode[];
} {
  if (!Array.isArray(value)) {
    return { valid: false, criteria: [], reasonCodes: ["kill_criteria_required"] };
  }

  const criteria = value.flatMap((item) => {
    const parsed = caseProofLimitedPilotKillCriterionSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });

  if (criteria.length === 0) {
    return { valid: false, criteria: [], reasonCodes: ["kill_criteria_required"] };
  }

  const present = new Set(criteria);
  const complete = requiredKillCriteria.every((criterion) => present.has(criterion));
  return {
    valid: complete,
    criteria: unique(criteria),
    reasonCodes: complete ? [] : ["kill_criteria_incomplete"]
  };
}

function unique<T>(values: readonly T[]): T[] {
  return Array.from(new Set(values));
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function hasUnexpectedKeys(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !allowedInputKeys.includes(key));
}
