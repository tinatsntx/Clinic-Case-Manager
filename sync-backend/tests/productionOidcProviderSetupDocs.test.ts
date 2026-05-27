import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readDoc(path: string): string {
  return readFileSync(resolve(process.cwd(), "..", path), "utf8");
}

describe("production OIDC provider setup docs", () => {
  it("documents the required provider-specific production OIDC controls", () => {
    const doc = readDoc("docs/web-sync/production-oidc-provider-setup.md");

    expect(doc).toContain("AUTH_MODE=oidc");
    expect(doc).toContain("VITE_AUTH_MODE=oidc");
    expect(doc).toContain("SYNTHETIC_OIDC_IDP_ENABLED=false");
    expect(doc).toContain("ccm_role");
    expect(doc).toContain("OIDC_REQUIRED_MFA_VALUE");
    expect(doc).toContain("exactly match");
    expect(doc).toContain("/v1/me");
    expect(doc).toContain("Wrong audience");
    expect(doc).toContain("Wrong issuer");
    expect(doc).toContain("Forged `X-User-Role` and `X-User-Id`");
  });

  it("documents concrete provider paths and owner signoff requirements", () => {
    const doc = readDoc("docs/web-sync/production-oidc-provider-setup.md");

    expect(doc).toContain("Auth0 Example Mapping");
    expect(doc).toContain("Okta Example Mapping");
    expect(doc).toContain("Microsoft Entra Example Mapping");
    expect(doc).toContain("Cloudflare Access-Style Path");
    expect(doc).toContain("VITE_OIDC_SCOPE=openid profile email api://<application-id-uri>/<scope-name>");
    expect(doc).toContain("Leave `VITE_OIDC_AUDIENCE` blank for Entra");
    expect(doc).toContain("Confirm `aud` exactly matches backend `OIDC_AUDIENCE`");
    expect(doc).toContain("access token for the backend API rather than only an ID token");
    expect(doc).toContain("Provider BAA/HIPAA posture confirmed");
    expect(doc).toContain("Role roster approved for `viewer`");
    expect(doc).toContain("Role roster approved for `operator`");
    expect(doc).toContain("Role roster approved for `admin`");
    expect(doc).toContain("No iPhone sync enabled");
  });

  it("links production deployment and readiness docs to the provider setup guide", () => {
    const deployment = readDoc("docs/web-sync/production-deployment-checklist.md");
    const readiness = readDoc("docs/web-sync/production-readiness-audit.md");

    expect(deployment).toContain("docs/web-sync/production-oidc-provider-setup.md");
    expect(deployment).toContain("wrong issuer");
    expect(deployment).toContain("wrong audience");
    expect(deployment).toContain("SYNTHETIC_OIDC_IDP_ENABLED=false");
    expect(readiness).toContain("docs/web-sync/production-oidc-provider-setup.md");
  });
});
