import { describe, expect, it } from "vitest";
import { loadConfig, testConfig } from "../src/config";

describe("app config", () => {
  it("defaults the CaseProof accounts runtime flag to disabled", () => {
    expect(loadConfig({}).caseProofAccountsEnabled).toBe(false);
    expect(testConfig().caseProofAccountsEnabled).toBe(false);
    expect(loadConfig({}).caseProofLabDirectoryEnabled).toBe(false);
    expect(testConfig().caseProofLabDirectoryEnabled).toBe(false);
    expect(loadConfig({}).caseProofExternalExchangeEnabled).toBe(false);
    expect(testConfig().caseProofExternalExchangeEnabled).toBe(false);
    expect(loadConfig({}).caseProofSyntheticTrialWorkspaceEnabled).toBe(false);
    expect(testConfig().caseProofSyntheticTrialWorkspaceEnabled).toBe(false);
  });

  it("parses the CaseProof accounts runtime flag without enabling runtime behavior", () => {
    expect(loadConfig({ CASEPROOF_ACCOUNTS_ENABLED: "true" }).caseProofAccountsEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_ACCOUNTS_ENABLED: "false" }).caseProofAccountsEnabled).toBe(false);
    expect(loadConfig({ CASEPROOF_LAB_DIRECTORY_ENABLED: "true" }).caseProofLabDirectoryEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_LAB_DIRECTORY_ENABLED: "false" }).caseProofLabDirectoryEnabled).toBe(false);
    expect(loadConfig({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "true" }).caseProofExternalExchangeEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false" }).caseProofExternalExchangeEnabled).toBe(false);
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
});
