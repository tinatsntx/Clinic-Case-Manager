import { describe, expect, it } from "vitest";
import { loadConfig, testConfig } from "../src/config";

describe("app config", () => {
  it("defaults the CaseProof accounts runtime flag to disabled", () => {
    expect(loadConfig({}).caseProofAccountsEnabled).toBe(false);
    expect(testConfig().caseProofAccountsEnabled).toBe(false);
  });

  it("parses the CaseProof accounts runtime flag without enabling runtime behavior", () => {
    expect(loadConfig({ CASEPROOF_ACCOUNTS_ENABLED: "true" }).caseProofAccountsEnabled).toBe(true);
    expect(loadConfig({ CASEPROOF_ACCOUNTS_ENABLED: "false" }).caseProofAccountsEnabled).toBe(false);
  });
});
