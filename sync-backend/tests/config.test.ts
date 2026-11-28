import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadConfig, testConfig } from "../src/config";
import { caseProofSyntheticVisionAssetManifestSha256 } from "../src/platform/caseProofSyntheticDentalEvidenceRegistry";

it("defaults the OIDC display name claim to name and accepts a configured claim", () => {
  expect(loadConfig({}).oidcDisplayNameClaim).toBe("name");
  expect(loadConfig({ OIDC_DISPLAY_NAME_CLAIM: "  staff_name " }).oidcDisplayNameClaim).toBe("staff_name");
});

describe("clinic settings sync flag", () => {
  it.each([
    [undefined, false], ["", false], ["   ", false], [" TrUe ", true],
    [" FaLsE ", false], [" 1 ", true], [" 0 ", false]
  ] as const)("parses %j as %s", (flag, expected) => {
    expect(loadConfig({ CLINIC_SETTINGS_SYNC_ENABLED: flag }).clinicSettingsSyncEnabled).toBe(expected);
  });

  it.each(["off", "enabled", "yes", "2"])("rejects %j", (flag) => {
    expect(() => loadConfig({ CLINIC_SETTINGS_SYNC_ENABLED: flag })).toThrow("CLINIC_SETTINGS_SYNC_ENABLED");
  });
});

function syntheticStagingEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "staging",
    DATABASE_URL:
      "postgresql://caseproof_synthetic_staging@caseproof-synthetic-staging-postgres:5432/caseproof_synthetic_staging",
    DEV_AUTH_ENABLED: "false",
    AUTH_MODE: "oidc",
    CORS_ORIGIN: "http://localhost:5174",
    OIDC_ISSUER: "http://localhost:8789/synthetic-oidc",
    OIDC_AUDIENCE: "ccm-caseproof-synthetic-staging-api",
    OIDC_JWKS_URL: "http://caseproof-synthetic-staging-backend:8789/synthetic-oidc/jwks",
    OIDC_MFA_CLAIM: "amr",
    OIDC_REQUIRED_MFA_VALUE: "mfa",
    SYNTHETIC_OIDC_IDP_ENABLED: "true",
    SYNTHETIC_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web",
    SYNTHETIC_OIDC_REDIRECT_URI: "http://localhost:5174/auth/callback",
    CASEPROOF_ACCOUNTS_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
    CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TRIAL_PRODUCTION_HOLD_CHOICE_ENABLED: "true",
    CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true",
    CASEPROOF_LAB_DIRECTORY_ENABLED: "true",
    CASEPROOF_SYNTHETIC_STAGING_ENABLED: "true",
    SEED_SYNTHETIC_DATA: "true",
    ...overrides
  };
}

it("accepts a support drill on the validated synthetic staging target", () => {
  expect(loadConfig(syntheticStagingEnv({ SUPPORT_FAILURE_DRILL_ENABLED: "true" })).supportFailureDrillEnabled)
    .toBe(true);
});

it.each([
  { CORS_ORIGIN: "https://www.cliniccasemanager.app." },
  { RENDER_EXTERNAL_HOSTNAME: "clinic-case-manager-sync-backend.onrender.com" },
  { RENDER_SERVICE_NAME: "clinic-case-manager-sync-backend" },
  { RENDER_SERVICE_NAME: "ccm-phi-instance" },
  { DATABASE_URL: syntheticStagingEnv().DATABASE_URL + "?host=example-phi.invalid" },
  { DATABASE_URL: syntheticStagingEnv().DATABASE_URL + "?user=ccm_sync_phi" }
])("blocks the support drill when synthetic staging points outside isolation (%j)", (overrides) => {
  expect(() => loadConfig(syntheticStagingEnv({ ...overrides, SUPPORT_FAILURE_DRILL_ENABLED: "true" })))
    .toThrow("support_drill_forbidden");
});

function hostedDatabaseUrl(
  hostname = "caseproof-synthetic-staging-db.example.invalid",
  options: { password?: boolean; query?: boolean } = {}
): string {
  const url = new URL(`postgresql://${hostname}:5432/caseproof_synthetic_staging`);
  url.username = "caseproof_synthetic_staging";
  if (options.password !== false) url.password = ["synthetic", "test", "password"].join("-");
  if (options.query) url.searchParams.set("sslmode", "require");
  return url.toString();
}

function hostedSyntheticStagingEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return syntheticStagingEnv({
    DATABASE_URL: hostedDatabaseUrl(),
    CORS_ORIGIN: "https://caseproof-synthetic-staging-web.example.invalid",
    OIDC_ISSUER: "https://identity.example.invalid/tenant/v2.0",
    OIDC_JWKS_URL: "https://identity.example.invalid/tenant/discovery/keys",
    OIDC_USER_ID_CLAIM: "sub",
    OIDC_EMAIL_CLAIM: "email",
    OIDC_ROLE_CLAIM: "ccm_role",
    OIDC_MFA_CLAIM: "amr",
    OIDC_REQUIRED_MFA_VALUE: "mfa",
    SYNTHETIC_OIDC_IDP_ENABLED: "false",
    SYNTHETIC_OIDC_CLIENT_ID: undefined,
    SYNTHETIC_OIDC_REDIRECT_URI: undefined,
    CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
    CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "true",
    CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED: "true",
    ...overrides
  });
}

function testerAssetAcceptanceEvidence() {
  const signingKey = "synthetic-test-asset-acceptance-signing-key-v1";
  const assetManifestSha256 = caseProofSyntheticVisionAssetManifestSha256();
  const receipt = {
    receiptId: "33333333-3333-4333-8333-333333333333",
    recordedAt: "2026-08-22T11:00:00.000Z",
    fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
    assetManifestSha256,
    assetCount: 20,
    acceptableCount: 20,
    outcome: "accepted",
    ownerAttested: true,
    scope: "synthetic_assets_only"
  };
  const receiptSha256 = createHash("sha256").update(JSON.stringify(receipt), "utf8").digest("hex");
  const unsignedEvidence = {
    status: "accepted",
    fixtureSetVersion: receipt.fixtureSetVersion,
    assetManifestSha256,
    receipt,
    receiptSha256
  };
  const evidence = {
    ...unsignedEvidence,
    signatureHmacSha256: createHmac("sha256", signingKey)
      .update(JSON.stringify(unsignedEvidence), "utf8")
      .digest("hex")
  };
  return {
    assetManifestSha256,
    receiptSha256,
    signingKey,
    evidenceJson: JSON.stringify(evidence)
  };
}

const testerSubjectSha256 = createHash("sha256").update("tester-subject-001", "utf8").digest("hex");
const testerEmailSha256 = createHash("sha256").update("tester@example.invalid", "utf8").digest("hex");

describe("app config", () => {
  it("defaults the CaseProof accounts runtime flag to disabled", () => {
    expect(loadConfig({}).improvementSystemEnabled).toBe(false);
    expect(testConfig().improvementSystemEnabled).toBe(false);
    expect(loadConfig({}).improvementHashSecret).toBeUndefined();
    expect(loadConfig({}).caseProofAccountsEnabled).toBe(false);
    expect(testConfig().caseProofAccountsEnabled).toBe(false);
    expect(loadConfig({}).caseProofLabDirectoryEnabled).toBe(false);
    expect(testConfig().caseProofLabDirectoryEnabled).toBe(false);
    expect(loadConfig({}).caseProofExternalExchangeEnabled).toBe(false);
    expect(testConfig().caseProofExternalExchangeEnabled).toBe(false);
    expect(loadConfig({}).caseProofPacketReadinessEnabled).toBe(false);
    expect(testConfig().caseProofPacketReadinessEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTrialWorkspaceEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTrialWorkspaceEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticCaseSummariesEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticCaseSummariesEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTrialReviewProgressEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTrialReviewProgressEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTrialMissingInformationResolutionEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTrialMissingInformationResolutionEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTrialHandoffRehearsalEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTrialHandoffRehearsalEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticStagingEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticStagingEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticStagingProfile).toBe("exact_local");
    expect(testConfig().caseProofSyntheticStagingProfile).toBe("exact_local");
    expect(loadConfig({}).caseProofHostedHumanTrialEnabled).toBe(false);
    expect(testConfig().caseProofHostedHumanTrialEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTesterHostEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTesterHostEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTesterEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTesterEnabled).toBe(false);
  });

  it("requires a server-only HMAC secret whenever the improvement system is enabled", () => {
    expect(() => loadConfig({ IMPROVEMENT_SYSTEM_ENABLED: "true" })).toThrow(/IMPROVEMENT_HASH_SECRET/u);
    expect(() =>
      loadConfig({ IMPROVEMENT_SYSTEM_ENABLED: "true", IMPROVEMENT_HASH_SECRET: "too-short" })
    ).toThrow(/at least 32 characters/u);

    const config = loadConfig({
      IMPROVEMENT_SYSTEM_ENABLED: "true",
      IMPROVEMENT_HASH_SECRET: "synthetic-improvement-hash-secret-for-tests"
    });
    expect(config.improvementSystemEnabled).toBe(true);
    expect(config.improvementHashSecret).toBe("synthetic-improvement-hash-secret-for-tests");
  });

  describe("IMPROVEMENT_ANALYSIS_DATASET_APPROVALS", () => {
    const policy = "behavior_only_improvement_events.v1";
    const accountA = "10000000-0000-4000-8000-0000000000c1";
    const accountB = "10000000-0000-4000-8000-0000000000c2";

    it("defaults to no approvals and enables nothing", () => {
      for (const value of [undefined, "", "   "]) {
        const config = loadConfig(value === undefined ? {} : { IMPROVEMENT_ANALYSIS_DATASET_APPROVALS: value });
        expect(config.improvementAnalysisDatasetApprovals).toEqual([]);
        expect(config.improvementSystemEnabled).toBe(false);
      }
      expect(testConfig().improvementAnalysisDatasetApprovals).toEqual([]);
    });

    it("parses exact account-and-policy approvals without enabling the improvement system", () => {
      const config = loadConfig({ IMPROVEMENT_ANALYSIS_DATASET_APPROVALS: ` ${accountA}:${policy} , ${accountB}:${policy} ` });
      expect(config.improvementAnalysisDatasetApprovals).toEqual([
        { accountId: accountA, datasetPolicy: policy },
        { accountId: accountB, datasetPolicy: policy }
      ]);
      expect(Object.isFrozen(config.improvementAnalysisDatasetApprovals)).toBe(true);
      expect(config.improvementSystemEnabled).toBe(false);
    });

    it.each([
      ["a non-UUID account id", `clinic-a:${policy}`],
      ["an uppercase account id", `${accountA.toUpperCase()}:${policy}`],
      ["a braced account id", `{${accountA}}:${policy}`],
      ["a missing policy", accountA],
      ["an extra separator", `${accountA}:${policy}:extra`],
      ["an empty entry", `${accountA}:${policy},`],
      ["a wildcard account", `*:${policy}`]
    ])("refuses to boot on %s", (_label, value) => {
      expect(() => loadConfig({ IMPROVEMENT_ANALYSIS_DATASET_APPROVALS: value })).toThrow(
        /IMPROVEMENT_ANALYSIS_DATASET_APPROVALS entries must be <lowercase account UUID>:<dataset policy>/u
      );
    });

    it.each([
      ["an unknown policy", `${accountA}:all_improvement_events.v1`],
      ["an empty policy", `${accountA}:`],
      ["a future policy version", `${accountA}:behavior_only_improvement_events.v2`],
      ["a differently cased policy", `${accountA}:Behavior_Only_Improvement_Events.v1`]
    ])("refuses to boot on %s", (_label, value) => {
      expect(() => loadConfig({ IMPROVEMENT_ANALYSIS_DATASET_APPROVALS: value })).toThrow(
        /IMPROVEMENT_ANALYSIS_DATASET_APPROVALS names an unknown dataset policy/u
      );
    });

    it("refuses to boot when one account is listed twice, and never echoes the value", () => {
      expect(() =>
        loadConfig({ IMPROVEMENT_ANALYSIS_DATASET_APPROVALS: `${accountA}:${policy},${accountA}:${policy}` })
      ).toThrow(/lists the same account more than once/u);
      let message = "";
      try {
        loadConfig({ IMPROVEMENT_ANALYSIS_DATASET_APPROVALS: `${accountA}:unknown_policy` });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toContain(accountA);
      expect(message).not.toContain("unknown_policy");
    });
  });

  it("parses the CaseProof accounts runtime flag without enabling runtime behavior", () => {
    expect(loadConfig({ CASEPROOF_ACCOUNTS_ENABLED: "true" }).caseProofAccountsEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_ACCOUNTS_ENABLED: "false" }).caseProofAccountsEnabled).toBe(false);
    expect(loadConfig({ CASEPROOF_LAB_DIRECTORY_ENABLED: "true" }).caseProofLabDirectoryEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_LAB_DIRECTORY_ENABLED: "false" }).caseProofLabDirectoryEnabled).toBe(false);
    expect(loadConfig({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "true" }).caseProofExternalExchangeEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false" }).caseProofExternalExchangeEnabled).toBe(false);
    expect(loadConfig({ CASEPROOF_PACKET_READINESS_ENABLED: "true" }).caseProofPacketReadinessEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_PACKET_READINESS_ENABLED: "false" }).caseProofPacketReadinessEnabled).toBe(false);
  });

  it("permits the read-only packet-readiness gate in production", () => {
    const config = loadConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://production-placeholder",
      DEV_AUTH_ENABLED: "false",
      AUTH_MODE: "token",
      SYNC_API_TOKEN: "production-token-at-least-24-characters",
      SYNC_API_ACTOR_ID: "production-readiness-viewer",
      CORS_ORIGIN: "https://example.invalid",
      CASEPROOF_PACKET_READINESS_ENABLED: "true"
    });

    expect(config.caseProofPacketReadinessEnabled).toBe(true);
  });

  it("permits the synthetic vision demo in production only behind OIDC", () => {
    const assetAcceptance = testerAssetAcceptanceEvidence();
    const productionOidc = {
      NODE_ENV: "production",
      DATABASE_URL: "postgres://production-placeholder",
      DEV_AUTH_ENABLED: "false",
      AUTH_MODE: "oidc",
      CORS_ORIGIN: "https://example.invalid",
      OIDC_ISSUER: "https://identity.example.invalid/tenant/v2.0",
      OIDC_AUDIENCE: "clinic-case-manager-sync-api",
      OIDC_JWKS_URL: "https://identity.example.invalid/tenant/discovery/keys",
      OIDC_ROLE_CLAIM: "ccm_role",
      OIDC_MFA_CLAIM: "amr",
      OIDC_REQUIRED_MFA_VALUE: "mfa",
      CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
      AI_PROXY_URL: "https://ai.example.invalid",
      CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN: "synthetic-vision-token-at-least-32-chars"
    };
    const testerHostOidc = {
      ...productionOidc,
      DATABASE_URL: undefined,
      RENDER_GIT_COMMIT: "1".repeat(40),
      OIDC_AUDIENCE: "ccm-caseproof-synthetic-tester-api",
      CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID: "caseproof-synthetic-tester-client",
      CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256: testerSubjectSha256,
      CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256: testerEmailSha256,
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY: assetAcceptance.signingKey,
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256: assetAcceptance.assetManifestSha256,
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256: assetAcceptance.receiptSha256,
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON: assetAcceptance.evidenceJson,
      AI_PROXY_URL: "caseproof-synthetic-tester-vision-proxy:8787"
    };
    expect(loadConfig(productionOidc).caseProofSyntheticVisionDemoEnabled).toBe(true);
    expect(loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true"
    })).toMatchObject({
      caseProofSyntheticTesterEnabled: true,
      aiProxyUrl: "http://caseproof-synthetic-tester-vision-proxy:8787"
    });
    expect(() => loadConfig({ CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true" }))
      .toThrow(/requires CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED=true/i);
    for (const override of [
      { CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256: undefined },
      { CASEPROOF_SYNTHETIC_TESTER_EXPECTED_SUBJECT_SHA256: "not-a-sha" },
      { CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256: undefined },
      { CASEPROOF_SYNTHETIC_TESTER_EXPECTED_EMAIL_SHA256: "A".repeat(64) },
      { CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID: undefined },
      { CASEPROOF_SYNTHETIC_TESTER_EXPECTED_CLIENT_ID: "unsafe client id" }
    ]) {
      expect(() => loadConfig({
        ...testerHostOidc,
        CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
        CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256: undefined,
        CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256: undefined,
        CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON: undefined,
        ...override
      })).toThrow(/exact approved OIDC client.*SHA-256 commitments.*tester subject and email/i);
    }
    expect(loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "false",
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256: undefined,
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256: undefined,
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON: undefined
    }).caseProofSyntheticTesterHostEnabled).toBe(true);
    expect(() => loadConfig({
      ...testerHostOidc
    })).toThrow(/activation flags to be both false or both true/i);
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      SYNTHETIC_OIDC_IDP_ENABLED: "true",
      SYNTHETIC_OIDC_CLIENT_ID: "synthetic-browser",
      SYNTHETIC_OIDC_REDIRECT_URI: "https://example.invalid/auth/callback"
    })).toThrow(/provider-managed OIDC/i);
    expect(() => loadConfig({
      ...productionOidc,
      AUTH_MODE: "token",
      SYNC_API_TOKEN: "production-token-at-least-24-characters",
      SYNC_API_ACTOR_ID: "production-synthetic-admin"
    })).toThrow(/requires DEV_AUTH_ENABLED=false and AUTH_MODE=oidc/i);
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      PATIENT_SYNC_ENABLED: "true"
    })).toThrow(/non-vision runtime features.*PATIENT_SYNC_ENABLED/i);
    for (const override of [
      { OIDC_AUDIENCE: undefined },
      { OIDC_AUDIENCE: "clinic-case-manager-sync-api" },
      { OIDC_USER_ID_CLAIM: "oid" },
      { OIDC_EMAIL_CLAIM: "preferred_username" },
      { OIDC_ROLE_CLAIM: "roles" },
      { OIDC_MFA_CLAIM: "email" },
      { OIDC_REQUIRED_MFA_VALUE: "verified" }
    ]) {
      expect(() => loadConfig({
        ...testerHostOidc,
        CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
        ...override
      })).toThrow(/OIDC_AUDIENCE=ccm-caseproof-synthetic-tester-api.*exact sub, email, ccm_role, and amr=mfa/i);
    }
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      OIDC_JWKS_URL: "https://keys.example.invalid/tenant/discovery/keys"
    })).toThrow(/same reviewed origin/i);
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      DATABASE_URL: "postgres://must-not-exist"
    })).toThrow(/DATABASE_URL to remain unset/i);
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN: "too-short"
    })).toThrow(/at least 32 characters/i);
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY: "too-short"
    })).toThrow(/asset-acceptance signing key.*at least 32 characters/i);
    for (const override of [
      { CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256: undefined },
      { CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_MANIFEST_SHA256: "not-a-sha" },
      { CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256: undefined },
      { CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_RECEIPT_SHA256: "not-a-sha" },
      { CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON: undefined },
      { CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_EVIDENCE_JSON: "not-json" }
    ]) {
      expect(() => loadConfig({
        ...testerHostOidc,
        CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
        ...override
      })).toThrow(/accepted synthetic asset manifest.*receipt.*evidence|EVIDENCE_JSON must contain valid JSON/i);
    }
    expect(() => loadConfig({
      ...testerHostOidc,
      CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
      RENDER_GIT_COMMIT: undefined
    })).toThrow(/full build commit.*production CaseProof synthetic tester host/i);
    for (const aiProxyUrl of [
      "https://clinic-case-manager-ai-proxy.onrender.com",
      "https://caseproof-synthetic-tester-vision-proxy.onrender.com",
      "caseproof-synthetic-tester-vision-proxy-ab12:8787",
      "caseproof-synthetic-tester-vision-proxy-ab12:8788",
      "other-private-service-ab12:8787"
    ]) {
      expect(() => loadConfig({
        ...testerHostOidc,
        CASEPROOF_SYNTHETIC_TESTER_ENABLED: "true",
        AI_PROXY_URL: aiProxyUrl
      })).toThrow(/dedicated Render private proxy/i);
    }
  });

  it("permits only the fixed internal proxy in exact-local synthetic staging", () => {
    const exactLocalVision = syntheticStagingEnv({
      CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED: "true",
      AI_PROXY_URL: "http://caseproof-synthetic-staging-ai-proxy:8787",
      CASEPROOF_SYNTHETIC_VISION_PROXY_BEARER_TOKEN: "synthetic-vision-local-only-token"
    });

    expect(loadConfig(exactLocalVision).aiProxyUrl).toBe(
      "http://caseproof-synthetic-staging-ai-proxy:8787"
    );
    for (const override of [
      { AI_PROXY_URL: "http://caseproof-synthetic-staging-ai-proxy:8788" },
      { AI_PROXY_URL: "http://caseproof-synthetic-staging-proxy:8787" },
      { AI_PROXY_URL: "http://caseproof-synthetic-staging-ai-proxy:8787/review" },
      { CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic" }
    ]) {
      expect(() => loadConfig({ ...exactLocalVision, ...override })).toThrow(/AI_PROXY_URL/i);
    }
  });

  it("permits the synthetic trial-workspace runtime only with its non-production dependencies", () => {
    const enabled = loadConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://synthetic-only",
      CASEPROOF_ACCOUNTS_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true"
    });

    expect(enabled.caseProofSyntheticTrialWorkspaceEnabled).toBe(true);
    expect(
      () =>
        loadConfig({
          DATABASE_URL: "postgres://synthetic-only",
          CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true"
        })
    ).toThrow(/requires the CaseProof accounts runtime gate/i);
    expect(
      () =>
        loadConfig({
          CASEPROOF_ACCOUNTS_ENABLED: "true",
          CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true"
        })
    ).toThrow(/DATABASE_URL is required/i);
  });

  it("rejects the synthetic trial-workspace runtime in production", () => {
    for (const nodeEnv of ["production", "Production", " PRODUCTION "]) {
      expect(() =>
        loadConfig({
          NODE_ENV: nodeEnv,
          DATABASE_URL: "postgres://synthetic-only",
          AUTH_MODE: "token",
          SYNC_API_TOKEN: "synthetic-token-at-least-24-characters",
          SYNC_API_ACTOR_ID: "synthetic-owner",
          CORS_ORIGIN: "https://example.invalid",
          CASEPROOF_ACCOUNTS_ENABLED: "true",
          CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true"
        })
      ).toThrow(/must be false in production/i);
    }
  });

  it("permits synthetic case summaries only behind the non-production workspace gate", () => {
    const enabled = loadConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://synthetic-only",
      CASEPROOF_ACCOUNTS_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
      CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true"
    });
    expect(enabled.caseProofSyntheticCaseSummariesEnabled).toBe(true);

    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        DATABASE_URL: "postgres://synthetic-only",
        CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true"
      })
    ).toThrow(/requires the synthetic trial workspace runtime gate/i);
  });

  it("permits synthetic trial review progress only behind case summaries and outside production", () => {
    const enabled = loadConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://synthetic-only",
      CASEPROOF_ACCOUNTS_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
      CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true"
    });
    expect(enabled.caseProofSyntheticTrialReviewProgressEnabled).toBe(true);

    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        DATABASE_URL: "postgres://synthetic-only",
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true"
      })
    ).toThrow(/requires the synthetic case summaries runtime gate/i);

    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://synthetic-only",
        CASEPROOF_ACCOUNTS_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
        CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true"
      })
    ).toThrow(/must be false in production/i);
  });

  it("permits synthetic missing-information resolution only behind review progress and outside production", () => {
    const enabled = loadConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://synthetic-only",
      CASEPROOF_ACCOUNTS_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
      CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true"
    });
    expect(enabled.caseProofSyntheticTrialMissingInformationResolutionEnabled).toBe(true);

    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        DATABASE_URL: "postgres://synthetic-only",
        CASEPROOF_ACCOUNTS_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
        CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true"
      })
    ).toThrow(/requires the synthetic trial review progress runtime gate/i);

    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://synthetic-only",
        CASEPROOF_ACCOUNTS_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
        CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "true"
      })
    ).toThrow(/must be false in production/i);
  });

  it("permits synthetic handoff rehearsal only behind every synthetic dependency and outside production", () => {
    const enabled = loadConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://synthetic-only",
      CASEPROOF_ACCOUNTS_ENABLED: "true",
      CASEPROOF_LAB_DIRECTORY_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
      CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
      CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true"
    });
    expect(enabled.caseProofSyntheticTrialHandoffRehearsalEnabled).toBe(true);

    for (const [name, value] of [
      ["CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED", "false"],
      ["CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED", "false"],
      ["CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED", "false"],
      ["CASEPROOF_LAB_DIRECTORY_ENABLED", "false"]
    ] as const) {
      expect(() =>
        loadConfig({
          NODE_ENV: "development",
          DATABASE_URL: "postgres://synthetic-only",
          CASEPROOF_ACCOUNTS_ENABLED: "true",
          CASEPROOF_LAB_DIRECTORY_ENABLED: "true",
          CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
          CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
          CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
          CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true",
          [name]: value
        })
      ).toThrow(/requires/i);
    }

    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://synthetic-only",
        CASEPROOF_ACCOUNTS_ENABLED: "true",
        CASEPROOF_LAB_DIRECTORY_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "true",
        CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "true",
        CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "true"
      })
    ).toThrow(/must be false in production/i);
  });

  it("accepts the complete fail-closed synthetic-staging posture", () => {
    const config = loadConfig(syntheticStagingEnv());

    expect(config).toMatchObject({
      nodeEnv: "staging",
      devAuthEnabled: false,
      authMode: "oidc",
      syntheticOidcIdpEnabled: true,
      caseProofAccountsEnabled: true,
      caseProofSyntheticTrialWorkspaceEnabled: true,
      caseProofSyntheticCaseSummariesEnabled: true,
      caseProofSyntheticTrialReviewProgressEnabled: true,
      caseProofSyntheticTrialMissingInformationResolutionEnabled: true,
      caseProofSyntheticTrialHandoffRehearsalEnabled: true,
      caseProofSyntheticStagingEnabled: true,
      seedSyntheticData: true,
      iphoneBackupImportEnabled: false,
      iphoneImportSessionEnabled: false,
      iphoneBidirectionalSyncEnabled: false,
      labWorkLogSyncEnabled: false,
      labWorkLogImportEnabled: false,
      labWorkLogImportSessionEnabled: false,
      executiveReportApiEnabled: false,
      backendExportEnabled: false,
      doctorContactSyncEnabled: false,
      pendingReviewSyncEnabled: false,
      patientSyncEnabled: false,
      taskItemSyncEnabled: false,
      operationalAssetSyncEnabled: false,
      caseProofExternalExchangeEnabled: false,
      aiExtractEnabled: false
    });
  });

  it("accepts the approved hosted synthetic-staging profile", () => {
    const config = loadConfig(hostedSyntheticStagingEnv());

    expect(config.caseProofSyntheticStagingProfile).toBe("hosted_synthetic");
    expect(config.databaseUrl).toContain("caseproof_synthetic_staging");
    expect(config.syntheticOidcIdpEnabled).toBe(false);
  });

  it("permits the hosted human-trial session window only in approved hosted synthetic staging", () => {
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    expect(
      loadConfig(
        hostedSyntheticStagingEnv({
          CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true",
          CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: expiresAt
        })
      ).caseProofHostedHumanTrialEnabled
    ).toBe(true);
    expect(() =>
      loadConfig(
        hostedSyntheticStagingEnv({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true" })
      )
    ).toThrow(/CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT/i);
    expect(() =>
      loadConfig(
        hostedSyntheticStagingEnv({
          CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: expiresAt
        })
      )
    ).toThrow(/CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED=true/i);
    expect(() =>
      loadConfig(
        hostedSyntheticStagingEnv({
          CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true",
          CASEPROOF_HOSTED_HUMAN_TRIAL_WINDOW_EXPIRES_AT: new Date(
            Date.now() + 3 * 60 * 60 * 1000
          ).toISOString()
        })
      )
    ).toThrow(/no more than two hours/i);
    expect(() =>
      loadConfig({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true" })
    ).toThrow(/CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED/i);
    expect(() =>
      loadConfig(
        syntheticStagingEnv({ CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true" })
      )
    ).toThrow(/CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED/i);
  });

  it.each([
    ["an unknown profile", { CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted" }],
    ["the hosted profile without the master gate", { CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic", CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false" }]
  ])("rejects %s", (_label, overrides) => {
    expect(() => loadConfig(overrides)).toThrow(/CASEPROOF_SYNTHETIC_STAGING_PROFILE/i);
  });

  it.each([
    ["hosted approval", { CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: "false" }],
    [
      "database isolation confirmation",
      { CASEPROOF_SYNTHETIC_STAGING_DATABASE_ISOLATION_CONFIRMED: "false" }
    ]
  ])("rejects hosted synthetic staging without %s", (_label, overrides) => {
    expect(() => loadConfig(hostedSyntheticStagingEnv(overrides))).toThrow(/requires CASEPROOF_/i);
  });

  it.each([
    ["a missing database password", hostedDatabaseUrl(undefined, { password: false })],
    ["a production-looking database host", hostedDatabaseUrl("caseproof-prod-db.example.invalid")],
    ["a production database identity", hostedDatabaseUrl("api.cliniccasemanager.app")],
    ["a connection query", hostedDatabaseUrl(undefined, { query: true })]
  ])("rejects hosted synthetic staging with %s", (_label, databaseUrl) => {
    const failure = () => loadConfig(hostedSyntheticStagingEnv({ DATABASE_URL: databaseUrl }));
    expect(failure).toThrow(/isolated hosted synthetic staging database/i);
    expect(failure).not.toThrow(/synthetic-test-password|example\.invalid/i);
  });

  it.each([
    ["a non-HTTPS web origin", { CORS_ORIGIN: "http://caseproof-synthetic-staging-web.example.invalid" }],
    ["an issuer matching the web origin", { OIDC_ISSUER: "https://caseproof-synthetic-staging-web.example.invalid/tenant/v2.0", OIDC_JWKS_URL: "https://caseproof-synthetic-staging-web.example.invalid/tenant/keys" }],
    ["a production-looking identity host", { OIDC_ISSUER: "https://identity-prod.example.invalid/tenant/v2.0", OIDC_JWKS_URL: "https://identity-prod.example.invalid/tenant/keys" }],
    ["a known production web host", { CORS_ORIGIN: "https://www.cliniccasemanager.app" }],
    ["a local web host", { CORS_ORIGIN: "https://caseproof-synthetic-staging-web.local" }],
    ["a web host without staging", { CORS_ORIGIN: "https://caseproof-synthetic-web.example.invalid" }],
    ["an issuer query", { OIDC_ISSUER: "https://identity.example.invalid/tenant/v2.0?next=1" }],
    ["a synthetic issuer path", { OIDC_ISSUER: "https://identity.example.invalid/synthetic-oidc" }],
    ["a cross-origin JWKS URL", { OIDC_JWKS_URL: "https://keys.example.invalid/tenant/keys" }],
    ["the synthetic role selector", { SYNTHETIC_OIDC_IDP_ENABLED: "true" }],
    ["a stale synthetic client", { SYNTHETIC_OIDC_CLIENT_ID: "ccm-caseproof-synthetic-staging-web" }],
    ["a stale synthetic redirect", { SYNTHETIC_OIDC_REDIRECT_URI: "https://caseproof-synthetic-staging-web.example.invalid/auth/callback" }],
    ["a non-provider role claim", { OIDC_ROLE_CLAIM: "role" }],
    ["a missing MFA claim", { OIDC_MFA_CLAIM: "" }]
  ])("rejects hosted synthetic staging with %s", (_label, overrides) => {
    expect(() => loadConfig(hostedSyntheticStagingEnv(overrides))).toThrow(
      /external authenticated OIDC|SYNTHETIC_OIDC_IDP_ENABLED=false|OIDC_MFA_CLAIM/i
    );
  });

  it("always rejects the synthetic-staging master flag in production", () => {
    expect(() => loadConfig(syntheticStagingEnv({ NODE_ENV: "production" }))).toThrow(
      /CASEPROOF_SYNTHETIC_STAGING_ENABLED must be false in production/i
    );
  });

  it("always rejects the synthetic OIDC identity provider in production", () => {
    expect(() =>
      loadConfig(
        syntheticStagingEnv({
          NODE_ENV: "production",
          CASEPROOF_SYNTHETIC_STAGING_ENABLED: "false",
          CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "false",
          CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "false",
          CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "false",
          CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "false"
        })
      )
    ).toThrow(/SYNTHETIC_OIDC_IDP_ENABLED must be false in production/i);
  });

  it.each([
    ["a differently named database", "postgresql://caseproof_synthetic_staging@caseproof-synthetic-staging-postgres:5432/ccm_sync"],
    ["a shared database host", "postgresql://caseproof_synthetic_staging@shared-postgres:5432/caseproof_synthetic_staging"],
    ["a different database user", "postgresql://ccm_sync@caseproof-synthetic-staging-postgres:5432/caseproof_synthetic_staging"],
    ["a URL with connection overrides", "postgresql://caseproof_synthetic_staging@caseproof-synthetic-staging-postgres:5432/caseproof_synthetic_staging?host=shared-postgres"]
  ])("rejects synthetic staging with %s", (_label, databaseUrl) => {
    expect(() => loadConfig(syntheticStagingEnv({ DATABASE_URL: databaseUrl }))).toThrow(
      /isolated caseproof_synthetic_staging database service/i
    );
  });

  it("rejects a credential-bearing synthetic-staging database URL", () => {
    const databaseUrl = new URL(syntheticStagingEnv().DATABASE_URL!);
    databaseUrl.password = "synthetic-test-only";

    expect(() => loadConfig(syntheticStagingEnv({ DATABASE_URL: databaseUrl.toString() }))).toThrow(
      /isolated caseproof_synthetic_staging database service/i
    );
  });

  it.each([
    ["CORS_ORIGIN", { CORS_ORIGIN: "http://0.0.0.0:5174" }],
    ["OIDC_ISSUER", { OIDC_ISSUER: "https://synthetic-staging.example.invalid/synthetic-oidc" }],
    ["OIDC_AUDIENCE", { OIDC_AUDIENCE: "clinic-case-manager-sync-api" }],
    ["OIDC_JWKS_URL", { OIDC_JWKS_URL: "https://synthetic-staging.example.invalid/jwks" }],
    ["SYNTHETIC_OIDC_CLIENT_ID", { SYNTHETIC_OIDC_CLIENT_ID: "other-client" }],
    ["SYNTHETIC_OIDC_REDIRECT_URI", { SYNTHETIC_OIDC_REDIRECT_URI: "http://127.0.0.1:5174/auth/callback" }]
  ])("rejects synthetic staging with a non-isolated %s", (_name, overrides) => {
    expect(() => loadConfig(syntheticStagingEnv(overrides))).toThrow(
      /isolated localhost synthetic OIDC and web identity/i
    );
  });

  it.each([
    ["NODE_ENV=staging", { NODE_ENV: "test" }],
    ["NODE_ENV=staging", { NODE_ENV: "STAGING" }],
    ["NODE_ENV=staging", { NODE_ENV: " staging " }],
    ["DEV_AUTH_ENABLED=false", { DEV_AUTH_ENABLED: "true" }],
    ["AUTH_MODE=oidc", { AUTH_MODE: "token" }],
    ["SYNTHETIC_OIDC_IDP_ENABLED=true", { SYNTHETIC_OIDC_IDP_ENABLED: "false" }],
    ["OIDC_MFA_CLAIM", { OIDC_MFA_CLAIM: "" }],
    ["OIDC_REQUIRED_MFA_VALUE", { OIDC_REQUIRED_MFA_VALUE: "" }],
    ["CASEPROOF_ACCOUNTS_ENABLED=true", { CASEPROOF_ACCOUNTS_ENABLED: "false" }],
    [
      "CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED=true",
      { CASEPROOF_SYNTHETIC_TRIAL_WORKSPACE_ENABLED: "false" }
    ],
    [
      "CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED=true",
      { CASEPROOF_SYNTHETIC_CASE_SUMMARIES_ENABLED: "false" }
    ],
    [
      "CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED=true",
      { CASEPROOF_SYNTHETIC_TRIAL_REVIEW_PROGRESS_ENABLED: "false" }
    ],
    [
      "CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED=true",
      { CASEPROOF_SYNTHETIC_TRIAL_MISSING_INFORMATION_RESOLUTION_ENABLED: "false" }
    ],
    [
      "CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED=true",
      { CASEPROOF_SYNTHETIC_TRIAL_HANDOFF_REHEARSAL_ENABLED: "false" }
    ],
    ["CASEPROOF_LAB_DIRECTORY_ENABLED=true", { CASEPROOF_LAB_DIRECTORY_ENABLED: "false" }],
    ["SEED_SYNTHETIC_DATA=true", { SEED_SYNTHETIC_DATA: "false" }]
  ])("rejects synthetic staging unless %s", (expectedRequirement, overrides) => {
    expect(() => loadConfig(syntheticStagingEnv(overrides))).toThrow(expectedRequirement);
  });

  it.each([
    "IPHONE_BACKUP_IMPORT_ENABLED",
    "IPHONE_IMPORT_SESSION_ENABLED",
    "IPHONE_BIDIRECTIONAL_SYNC_ENABLED",
    "LAB_WORKLOG_SYNC_ENABLED",
    "LAB_WORKLOG_IMPORT_ENABLED",
    "LAB_WORKLOG_IMPORT_SESSION_ENABLED",
    "EXECUTIVE_REPORT_API_ENABLED",
    "BACKEND_EXPORT_ENABLED",
    "DOCTOR_CONTACT_SYNC_ENABLED",
    "PENDING_REVIEW_SYNC_ENABLED",
    "PATIENT_SYNC_ENABLED",
    "TASK_ITEM_SYNC_ENABLED",
    "OPERATIONAL_ASSET_SYNC_ENABLED",
    "CASEPROOF_EXTERNAL_EXCHANGE_ENABLED",
    "AI_EXTRACT_ENABLED"
  ])("rejects synthetic staging when risky runtime feature %s is enabled", (featureName) => {
    expect(() => loadConfig(syntheticStagingEnv({ [featureName]: "true" }))).toThrow(featureName);
  });
});
