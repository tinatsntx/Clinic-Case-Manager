import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

type BundleModule = typeof import("../../scripts/caseproof-hosted-oidc-token-bundle.mjs");
type MaterializeModule = typeof import("../../scripts/caseproof-hosted-oidc-token-bundle-materialize.mjs");
type CleanupModule = typeof import("../../scripts/caseproof-hosted-oidc-token-bundle-cleanup.mjs");

const roots: string[] = [];

function bundle(
  expiresAt = new Date(Math.floor((Date.now() + 60 * 60 * 1000) / 1000) * 1000).toISOString()
) {
  const expiresAtSeconds = Math.floor(Date.parse(expiresAt) / 1000);
  const token = (subject: string) => [
    Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: subject, exp: expiresAtSeconds })).toString("base64url"),
    Buffer.from(`signature-${subject}`).toString("base64url")
  ].join(".");
  return {
    contractVersion: 1,
    expiresAt,
    tokens: {
      viewer: token("viewer"),
      ownerOperator: token("owner-operator"),
      participantOperator: token("participant-operator"),
      admin: token("admin")
    }
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("CaseProof hosted OIDC token bundle", () => {
  it("accepts only the exact short-lived four-token contract", async () => {
    const { parseHostedOidcTokenBundle } = await import(
      "../../scripts/caseproof-hosted-oidc-token-bundle.mjs"
    ) as BundleModule;
    const nowMs = Date.now();
    expect(parseHostedOidcTokenBundle(JSON.stringify(bundle()), { nowMs }).ok).toBe(true);
    expect(parseHostedOidcTokenBundle(JSON.stringify({
      ...bundle(new Date(nowMs - 1).toISOString())
    }), { nowMs }).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_EXPIRY");
    expect(parseHostedOidcTokenBundle(JSON.stringify({
      ...bundle(),
      tokens: { ...bundle().tokens, admin: bundle().tokens.viewer }
    }), { nowMs }).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_DISTINCT_TOKENS");
    expect(parseHostedOidcTokenBundle(JSON.stringify({
      ...bundle(),
      unexpected: true
    }), { nowMs }).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_SHAPE");
    expect(parseHostedOidcTokenBundle(JSON.stringify({
      ...bundle(),
      tokens: { ...bundle().tokens, viewer: "opaque-external-viewer-token" }
    }), { nowMs }).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_VIEWER_EXPIRY");
  });

  it("fails closed for symlinked, permissive, wrong-owner, or oversized files", async () => {
    const { loadHostedOidcTokenBundle } = await import(
      "../../scripts/caseproof-hosted-oidc-token-bundle.mjs"
    ) as BundleModule;
    const path = "/home/runner/.caseproof-hosted-credentials/oidc-token-bundle-test.json";
    const metadata = (overrides: Record<string, unknown> = {}) => ({
      isFile: () => true,
      isSymbolicLink: () => false,
      size: 512,
      uid: 1000,
      mode: 0o100600,
      ...overrides
    });
    const readFile = () => JSON.stringify(bundle());

    expect(loadHostedOidcTokenBundle(
      { CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path },
      { platform: "linux", uid: 1000, lstat: () => metadata(), readFile }
    ).ok).toBe(true);
    expect(loadHostedOidcTokenBundle(
      { CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path },
      { platform: "linux", uid: 1000, lstat: () => metadata({ mode: 0o100644 }), readFile }
    ).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MODE");
    expect(loadHostedOidcTokenBundle(
      { CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path },
      { platform: "linux", uid: 1000, lstat: () => metadata({ uid: 2000 }), readFile }
    ).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_OWNER");
    expect(loadHostedOidcTokenBundle(
      { CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path },
      {
        platform: "linux",
        uid: 1000,
        lstat: () => metadata({ isSymbolicLink: () => true }),
        readFile
      }
    ).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_REGULAR_FILE");
    expect(loadHostedOidcTokenBundle(
      { CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path },
      { platform: "linux", uid: 1000, lstat: () => metadata({ size: 70 * 1024 }), readFile }
    ).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_SIZE");
  });

  it("materializes outside the checkout, exports only its path, and removes it", async () => {
    const { materializeHostedOidcTokenBundle, formatHostedOidcTokenBundleMaterialization } =
      await import("../../scripts/caseproof-hosted-oidc-token-bundle-materialize.mjs") as MaterializeModule;
    const { cleanupHostedOidcTokenBundle } = await import(
      "../../scripts/caseproof-hosted-oidc-token-bundle-cleanup.mjs"
    ) as CleanupModule;
    const home = mkdtempSync(resolve(tmpdir(), "caseproof-token-materialize-test-"));
    roots.push(home);
    const githubEnv = resolve(home, "github-env");
    writeFileSync(githubEnv, "", "utf8");
    const raw = JSON.stringify(bundle());
    const result = materializeHostedOidcTokenBundle({
      CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON: raw,
      GITHUB_ENV: githubEnv
    }, { root: home });

    expect(result.ok).toBe(true);
    expect(readFileSync(githubEnv, "utf8")).toBe(
      `CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH=${result.bundlePath}\n`
    );
    expect(readFileSync(result.bundlePath!, "utf8")).toBe(raw);
    if (process.platform === "linux") {
      expect(lstatSync(resolve(result.bundlePath!, "..")).mode & 0o777).toBe(0o700);
      expect(lstatSync(result.bundlePath!).mode & 0o777).toBe(0o600);
    }
    expect(formatHostedOidcTokenBundleMaterialization(result)).not.toContain(
      bundle().tokens.viewer
    );
    expect(cleanupHostedOidcTokenBundle({
      CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: result.bundlePath,
      RUNNER_TEMP: home
    }, { root: home })).toEqual({ ok: true, removed: true });
  });

  it("rejects checkout temp storage and scavenges only expired generated directories", async () => {
    const { materializeHostedOidcTokenBundle } = await import(
      "../../scripts/caseproof-hosted-oidc-token-bundle-materialize.mjs"
    ) as MaterializeModule;
    const { cleanupHostedOidcTokenBundle } = await import(
      "../../scripts/caseproof-hosted-oidc-token-bundle-cleanup.mjs"
    ) as CleanupModule;
    const root = mkdtempSync(resolve(tmpdir(), "caseproof-token-scavenge-test-"));
    roots.push(root);
    const githubEnv = resolve(root, "github-env");
    writeFileSync(githubEnv, "", "utf8");
    const unsafe = materializeHostedOidcTokenBundle({
      CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON: JSON.stringify(bundle()),
      GITHUB_ENV: githubEnv,
      RUNNER_TEMP: root,
      GITHUB_WORKSPACE: root
    });
    expect(unsafe).toEqual({
      ok: false,
      failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_RUNNER_TEMP"]
    });

    const staleDirectory = resolve(root, "caseproof-hosted-credentials-ABC123");
    mkdirSync(staleDirectory, { mode: 0o700 });
    writeFileSync(resolve(staleDirectory, "oidc-token-bundle.json"), "expired", { mode: 0o600 });
    const old = new Date(Date.now() - 3 * 60 * 60 * 1000);
    utimesSync(staleDirectory, old, old);
    const result = materializeHostedOidcTokenBundle({
      CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON: JSON.stringify(bundle()),
      GITHUB_ENV: githubEnv,
      RUNNER_TEMP: root
    });
    expect(result.ok).toBe(true);
    expect(existsSync(staleDirectory)).toBe(false);
    expect(cleanupHostedOidcTokenBundle({
      CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: result.bundlePath,
      RUNNER_TEMP: root
    })).toEqual({ ok: true, removed: true });
  });

  it.skipIf(process.platform !== "linux")(
    "rejects a real hosted bundle file after its mode becomes permissive",
    async () => {
      const { loadHostedOidcTokenBundle } = await import(
        "../../scripts/caseproof-hosted-oidc-token-bundle.mjs"
      ) as BundleModule;
      const root = mkdtempSync(resolve(tmpdir(), "caseproof-token-load-test-"));
      roots.push(root);
      const path = resolve(root, "oidc-token-bundle-test.json");
      writeFileSync(path, JSON.stringify(bundle()), { encoding: "utf8", mode: 0o600 });
      expect(loadHostedOidcTokenBundle({
        CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path
      }).ok).toBe(true);
      chmodSync(path, 0o644);
      expect(loadHostedOidcTokenBundle({
        CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH: path
      }).failures).toContain("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MODE");
    }
  );
});
