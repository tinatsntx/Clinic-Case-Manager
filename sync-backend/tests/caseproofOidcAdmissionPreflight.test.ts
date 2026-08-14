import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type OidcPreflightModule = typeof import("../../scripts/caseproof-oidc-admission-preflight.mjs");

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const webOrigin = "https://caseproof-synthetic-staging-web.onrender.com";
const input = {
  issuer: "https://identity.example.invalid/tenant/v2.0",
  audience: "ccm-caseproof-synthetic-staging-api",
  jwksUrl: "https://identity.example.invalid/tenant/discovery/keys",
  webAuthority: "https://identity.example.invalid/tenant/v2.0",
  clientId: "caseproof-synthetic-staging-web",
  redirectUri: `${webOrigin}/auth/callback`,
  mfaRequiredValue: "mfa",
  configurationEvidenceSha256: sha256("owner-held-external-oidc-configuration-v1")
};

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function reviewedEvidence() {
  return {
    contractVersion: 1,
    status: "reviewed",
    dataBoundary: "synthetic_only",
    auth: {
      mode: "oidc",
      devAuthEnabled: false,
      syntheticIdpEnabled: false,
      issuerSha256: sha256(input.issuer),
      audienceSha256: sha256(input.audience),
      jwksUrlSha256: sha256(input.jwksUrl),
      webAuthoritySha256: sha256(input.webAuthority),
      clientIdSha256: sha256(input.clientId),
      redirectUriSha256: sha256(input.redirectUri),
      subjectClaim: "sub",
      emailClaim: "email",
      roleClaim: "ccm_role",
      roleShape: "exactly_one_scalar",
      allowedRoles: ["viewer", "operator", "admin"],
      mfaClaim: "amr",
      mfaRequiredValueSha256: sha256(input.mfaRequiredValue),
      configurationEvidenceSha256: input.configurationEvidenceSha256
    }
  };
}

async function loadModule(): Promise<OidcPreflightModule> {
  return import("../../scripts/caseproof-oidc-admission-preflight.mjs") as Promise<OidcPreflightModule>;
}

describe("provider-neutral CaseProof OIDC admission preflight", () => {
  it("proves the committed OIDC admission evidence remains exactly dormant", async () => {
    const { validateProviderNeutralOidcAdmission } = await loadModule();
    const evidence = JSON.parse(
      readFileSync(resolve(repoRoot, "deploy/caseproof-oidc-admission-evidence.json"), "utf8")
    );

    expect(validateProviderNeutralOidcAdmission({ mode: "dormant", evidence })).toEqual({
      ok: true,
      mode: "dormant",
      failures: []
    });
  });

  it("accepts reviewed external OIDC facts bound to protected inputs", async () => {
    const { validateProviderNeutralOidcAdmission } = await loadModule();
    expect(
      validateProviderNeutralOidcAdmission({
        mode: "admitted",
        evidence: reviewedEvidence(),
        input,
        expectedWebOrigin: webOrigin
      })
    ).toEqual({ ok: true, mode: "admitted", failures: [] });
  });

  it.each([
    ["synthetic issuer", { issuer: "https://identity.example.invalid/synthetic-oidc", webAuthority: "https://identity.example.invalid/synthetic-oidc" }, "OIDC_AUTHORITY"],
    ["local issuer", { issuer: "https://localhost/tenant", webAuthority: "https://localhost/tenant", jwksUrl: "https://localhost/keys" }, "OIDC_AUTHORITY"],
    ["cross-origin JWKS", { jwksUrl: "https://keys.example.invalid/keys" }, "OIDC_AUTHORITY"],
    ["role-selector authority mismatch", { webAuthority: "https://identity.example.invalid/choose-role" }, "OIDC_AUTHORITY"],
    ["wrong audience", { audience: "other-api" }, "OIDC_CLIENT"],
    ["missing client", { clientId: "" }, "OIDC_CLIENT"],
    ["wrong redirect", { redirectUri: `${webOrigin}/other` }, "OIDC_REDIRECT"],
    ["wrong MFA value", { mfaRequiredValue: "pwd" }, "OIDC_MFA"]
  ])("blocks %s", async (_label, overrides, expectedFailure) => {
    const { validateProviderNeutralOidcAdmission } = await loadModule();
    const result = validateProviderNeutralOidcAdmission({
      mode: "admitted",
      evidence: reviewedEvidence(),
      input: { ...input, ...overrides },
      expectedWebOrigin: webOrigin
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toContain(expectedFailure);
  });

  it.each([
    ["dev authentication", { devAuthEnabled: true }],
    ["synthetic IdP", { syntheticIdpEnabled: true }],
    ["array role shape", { roleShape: "highest_array_role" }],
    ["broadened roles", { allowedRoles: ["viewer", "operator", "admin", "owner"] }],
    ["PHI boundary", { dataBoundary: "production" }]
  ])("blocks reviewed evidence with %s", async (_label, mutation) => {
    const { validateProviderNeutralOidcAdmission } = await loadModule();
    const evidence = reviewedEvidence() as Record<string, any>;
    if ("dataBoundary" in mutation) evidence.dataBoundary = mutation.dataBoundary;
    else Object.assign(evidence.auth, mutation);

    const result = validateProviderNeutralOidcAdmission({
      mode: "admitted",
      evidence,
      input,
      expectedWebOrigin: webOrigin
    });
    expect(result.ok).toBe(false);
    expect(result.failures).toContain("OIDC_ADMISSION_EVIDENCE");
  });

  it("fails closed on a mismatched protected binding without printing raw values", async () => {
    const { main } = await loadModule();
    const output: string[] = [];
    const evidence = reviewedEvidence();
    const env = {
      CASEPROOF_SYNTHETIC_STAGING_WEB_ORIGIN: webOrigin,
      CASEPROOF_HOSTED_OIDC_ISSUER: input.issuer,
      CASEPROOF_HOSTED_OIDC_AUDIENCE: input.audience,
      CASEPROOF_HOSTED_OIDC_JWKS_URL: input.jwksUrl,
      CASEPROOF_HOSTED_OIDC_WEB_AUTHORITY: input.webAuthority,
      CASEPROOF_HOSTED_OIDC_CLIENT_ID: input.clientId,
      CASEPROOF_HOSTED_OIDC_REDIRECT_URI: input.redirectUri,
      CASEPROOF_HOSTED_OIDC_MFA_REQUIRED_VALUE: input.mfaRequiredValue,
      CASEPROOF_HOSTED_OIDC_CONFIGURATION_EVIDENCE_SHA256: sha256("different")
    };

    const code = await main(["--require-admitted"], env, {
      readFile: async () => JSON.stringify(evidence),
      write: (line: string) => output.push(line)
    });

    expect(code).toBe(2);
    expect(output).toEqual([
      "CASEPROOF_OIDC_ADMISSION_PREFLIGHT",
      "MODE=ADMITTED",
      "DECISION=BLOCKED",
      "REASONS=OIDC_EVIDENCE_BINDING"
    ]);
    expect(output.join("\n")).not.toContain(input.issuer);
    expect(output.join("\n")).not.toContain(input.clientId);
  });

  it("contains no network, provider CLI, deployment, or mutation primitive", () => {
    const source = readFileSync(
      resolve(repoRoot, "scripts/caseproof-oidc-admission-preflight.mjs"),
      "utf8"
    );
    expect(source).not.toMatch(/\bfetch\s*\(|https\.request|dns\.|child_process|\bspawn\s*\(|\bexec\s*\(/u);
    expect(source).not.toMatch(/render\s+(?:deploy|services|blueprints)|kubectl|terraform|pulumi/iu);
  });
});
