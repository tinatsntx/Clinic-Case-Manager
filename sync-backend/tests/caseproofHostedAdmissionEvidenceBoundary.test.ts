import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("CaseProof hosted admission evidence boundary", () => {
  it("ships a dormant metadata-only evidence contract with no raw provider identity", () => {
    const source = readRepoFile("deploy/caseproof-hosted-admission-evidence.json");
    const evidence = JSON.parse(source);

    expect(evidence).toMatchObject({
      contractVersion: 1,
      status: "dormant",
      provider: "render",
      blueprintSha256: expect.stringMatching(/^[0-9a-f]{64}$/u),
      workspacePlan: "unverified",
      ingress: {
        control: "cidr_allowlist",
        defaultDeny: true,
        scope: "database_backend_web",
        rulesSupported: false,
        rulesApplied: false,
        operatorCidrs: [],
        capabilityEvidenceSha256: null
      },
      reviewedAt: null
    });
    expect(Object.values(evidence.providerIdentity)).toEqual([null, null, null, null]);
    expect(Object.values(evidence.resources).map((resource: any) => resource.resourceIdSha256)).toEqual([
      null,
      null,
      null
    ]);
    expect(source).not.toMatch(
      /Bearer\s+\S+|postgres(?:ql)?:\/\/|-----BEGIN [A-Z ]*PRIVATE KEY-----|github_pat_|ghp_|\beyJ[A-Za-z0-9_-]{10,}\./iu
    );
    expect(source).not.toMatch(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/iu);
    expect(source).not.toMatch(/\b\d{3}-\d{2}-\d{4}\b|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/u);
  });

  it("keeps provider identity inputs protected and evidence paths committed", () => {
    const workflow = readRepoFile(".github/workflows/caseproof-hosted-admission.yml");
    const preflight = readRepoFile("scripts/caseproof-hosted-admission-preflight.mjs");
    const runbook = readRepoFile("docs/web-sync/caseproof-hosted-admission-contract.md");
    const expectedSecrets = [
      "CASEPROOF_HOSTED_BLUEPRINT_SHA256",
      "CASEPROOF_HOSTED_CONFIGURATION_EVIDENCE_SHA256",
      "CASEPROOF_HOSTED_INGRESS_CAPABILITY_EVIDENCE_SHA256",
      "CASEPROOF_HOSTED_OIDC_AUDIENCE",
      "CASEPROOF_HOSTED_OIDC_CLIENT_ID",
      "CASEPROOF_HOSTED_OIDC_CONFIGURATION_EVIDENCE_SHA256",
      "CASEPROOF_HOSTED_OIDC_ISSUER",
      "CASEPROOF_HOSTED_OIDC_JWKS_URL",
      "CASEPROOF_HOSTED_OIDC_MFA_REQUIRED_VALUE",
      "CASEPROOF_HOSTED_OIDC_REDIRECT_URI",
      "CASEPROOF_HOSTED_OIDC_WEB_AUTHORITY",
      "CASEPROOF_HOSTED_OWNER_HELD_EVIDENCE_LABEL",
      "CASEPROOF_HOSTED_PROVIDER_BACKEND_RESOURCE_ID",
      "CASEPROOF_HOSTED_PROVIDER_DATABASE_RESOURCE_ID",
      "CASEPROOF_HOSTED_PROVIDER_ENVIRONMENT_ID",
      "CASEPROOF_HOSTED_PROVIDER_PROJECT_ID",
      "CASEPROOF_HOSTED_PROVIDER_WEB_RESOURCE_ID",
      "CASEPROOF_HOSTED_PROVIDER_WORKSPACE_ID",
      "CASEPROOF_HOSTED_SUPPORT_EVIDENCE_SHA256"
    ];
    const mappedSecrets = Array.from(
      workflow.matchAll(/\$\{\{\s*secrets\.([A-Z0-9_]+)\s*\}\}/gu),
      (match) => match[1]
    ).sort();

    expect(mappedSecrets).toEqual(expectedSecrets);
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toContain("persist-credentials: false");
    expect(workflow).not.toMatch(/CASEPROOF_HOSTED_PROVIDER_[A-Z_]+:\s*[A-Za-z0-9_-]{8,}\s*$/mu);
    expect(preflight).toContain("deploy/caseproof-hosted-admission-evidence.json");
    expect(preflight).not.toContain("CASEPROOF_HOSTED_ADMISSION_EVIDENCE_PATH_OVERRIDE");
    expect(runbook).toContain("hashed provider and resource identities");
    expect(runbook).toContain("does not call Render");
  });

  it("keeps the CI secret scanner match-scoped and self-tested", () => {
    const workflow = readRepoFile(".github/workflows/web-sync-ci.yml");

    expect(workflow).toContain("def labels_for_line(line: str) -> list[str]:");
    expect(workflow).toContain('if labels_for_line(scanner_self_test) != ["GitHub PAT"]:');
    expect(workflow).not.toContain("if any(allowed.search(line) for allowed in allowlist):");
  });
});
