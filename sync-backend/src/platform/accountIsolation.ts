import { z } from "zod";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe account or user identifier.");

export const accountKindSchema = z.enum([
  "va_clinic",
  "doctor_office",
  "dental_lab",
  "demo",
  "platform_admin"
]);

export const membershipRoleSchema = z.enum(["owner", "admin", "operator", "viewer"]);

export const accountScopeSchema = z
  .object({
    accountId: boundedIdentifier,
    accountKind: accountKindSchema,
    userId: boundedIdentifier,
    membershipRole: membershipRoleSchema
  })
  .strict();

export type AccountKind = z.infer<typeof accountKindSchema>;
export type MembershipRole = z.infer<typeof membershipRoleSchema>;
export type AccountScope = z.infer<typeof accountScopeSchema>;

export type AccountIsolationFailureCode =
  | "invalid_account_scope"
  | "cross_account_access"
  | "va_commercial_mix"
  | "demo_production_mix";

export type AccountIsolationResult =
  | { allowed: true }
  | { allowed: false; code: AccountIsolationFailureCode; reason: string };

export function validateAccountScope(input: unknown): AccountIsolationResult {
  const parsed = accountScopeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      allowed: false,
      code: "invalid_account_scope",
      reason: "Account scope requires accountId, accountKind, userId, and membershipRole."
    };
  }

  return { allowed: true };
}

export function isCommercialDoctorOfficeScope(scope: AccountScope): boolean {
  return scope.accountKind === "doctor_office";
}

export function isDemoAccountScope(scope: AccountScope): boolean {
  return scope.accountKind === "demo";
}

export function assertSameAccountAccess(scope: AccountScope, resourceAccountId: string): AccountIsolationResult {
  const parsedResourceId = boundedIdentifier.safeParse(resourceAccountId);
  if (!parsedResourceId.success) {
    return {
      allowed: false,
      code: "invalid_account_scope",
      reason: "Resource account ID is required."
    };
  }

  if (scope.accountId !== parsedResourceId.data) {
    return {
      allowed: false,
      code: "cross_account_access",
      reason: "Actor account does not match the requested resource account."
    };
  }

  return { allowed: true };
}

export function assertAccountsCanBeCompared(source: AccountScope, target: AccountScope): AccountIsolationResult {
  if (source.accountKind === "demo" || target.accountKind === "demo") {
    if (source.accountKind !== target.accountKind) {
      return {
        allowed: false,
        code: "demo_production_mix",
        reason: "Demo accounts must stay distinguishable from production account kinds."
      };
    }
  }

  if (
    (source.accountKind === "va_clinic" && target.accountKind === "doctor_office") ||
    (source.accountKind === "doctor_office" && target.accountKind === "va_clinic")
  ) {
    return {
      allowed: false,
      code: "va_commercial_mix",
      reason: "VA clinic accounts must not be treated as commercial doctor-office accounts."
    };
  }

  return { allowed: true };
}
