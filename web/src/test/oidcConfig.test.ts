import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it.each([
  "/",
  "/?exit=yes",
  "/auth/callback",
  "/custom-callback?exit=yes",
  "/auth/callback/",
  "/cases/fictional-case/edit",
  "/caseproof/trial/",
  "/settings?exit=yes",
  "https://external.example.invalid/signed-out",
  "/staff-signed-out"
])("resolves the post-logout URI for %s", async (uri) => {
  vi.resetModules();
  vi.stubEnv("VITE_OIDC_REDIRECT_URI", window.location.origin + "/custom-callback");
  vi.stubEnv("VITE_OIDC_POST_LOGOUT_REDIRECT_URI", uri);

  const { webConfig } = await import("../config");
  expect(webConfig.oidc.postLogoutRedirectUri).toBe(
    uri === "/staff-signed-out" ? uri : window.location.origin + "/signed-out"
  );
});
