import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("provider-neutral CaseProof OIDC admission docs", () => {
  it("keeps identity admission provider-neutral, scalar-role, MFA-bound, and dormant", () => {
    const contract = readRepoFile("docs/web-sync/caseproof-provider-neutral-oidc-admission.md");
    const evidence = readRepoFile("deploy/caseproof-oidc-admission-evidence.json");

    expect(contract).toContain("disables the built-in synthetic role-selector IdP");
    expect(contract).toContain("exactly one scalar");
    expect(contract).toContain("token-carried value `mfa`");
    expect(contract).toContain("The committed state is dormant");
    expect(evidence).toContain('"status": "dormant"');
    expect(evidence).toContain('"roleShape": "exactly_one_scalar"');
  });

  it("does not overstate protected ingress evidence as live provider proof", () => {
    const contract = readRepoFile("docs/web-sync/caseproof-provider-neutral-oidc-admission.md");

    expect(contract).toContain("not a live provider query");
    expect(contract).toContain("does not deploy, open ingress, or prove hosted runtime behavior");
    expect(contract).toContain("PHI");
    expect(contract).toContain("paid services");
  });
});
