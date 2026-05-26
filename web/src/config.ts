import type { WebAuthMode } from "./types";

function authModeFromEnv(value: unknown): WebAuthMode {
  return value === "oidc" ? "oidc" : "token";
}

const defaultRedirectUri =
  typeof window === "undefined" ? "/auth/callback" : `${window.location.origin}/auth/callback`;

export const webConfig = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "http://localhost:8788",
  devAuthEnabled: import.meta.env.VITE_DEV_AUTH_ENABLED !== "false",
  authMode: authModeFromEnv(import.meta.env.VITE_AUTH_MODE),
  oidc: {
    authority: import.meta.env.VITE_OIDC_AUTHORITY || "",
    clientId: import.meta.env.VITE_OIDC_CLIENT_ID || "",
    redirectUri: import.meta.env.VITE_OIDC_REDIRECT_URI || defaultRedirectUri,
    scope: import.meta.env.VITE_OIDC_SCOPE || "openid profile email",
    audience: import.meta.env.VITE_OIDC_AUDIENCE || ""
  }
};
