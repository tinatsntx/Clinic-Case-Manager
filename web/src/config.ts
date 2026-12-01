import type { WebAuthMode } from "./types";
import { routeFromLocation } from "./routes/routes";

function authModeFromEnv(value: unknown): WebAuthMode {
  return value === "oidc" ? "oidc" : "token";
}

function liveRefreshIntervalFromEnv(value: unknown): number {
  if (value === false || value === "false" || value === "0") {
    return 0;
  }
  if (typeof value !== "string" && typeof value !== "number") {
    return 30_000;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30_000;
}

export function caseProofSyntheticDraftPersistenceEnabledFromEnv(
  value: unknown,
  developmentMode: boolean
): boolean {
  return developmentMode && value === "true";
}

export function caseProofBrowserDemoEnabledFromEnv(value: unknown): boolean {
  return value === "true";
}

export function caseProofSyntheticVisionDemoEnabledFromEnv(value: unknown): boolean {
  return value === "true";
}

export function caseProofSyntheticTesterHostEnabledFromEnv(value: unknown): boolean {
  return value === "true";
}

const DEFAULT_IDLE_LOCK_MINUTES = 10;

export function idleLockMinutesFromEnv(value: unknown): number {
  const minutes = typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(minutes) ? Math.min(60, Math.max(1, Math.round(minutes))) : DEFAULT_IDLE_LOCK_MINUTES;
}

const defaultRedirectUri =
  typeof window === "undefined" ? "/auth/callback" : `${window.location.origin}/auth/callback`;

const defaultPostLogoutRedirectUri =
  typeof window === "undefined" ? "/signed-out" : new URL("/signed-out", window.location.origin).href;

const redirectUri = import.meta.env.VITE_OIDC_REDIRECT_URI || defaultRedirectUri;

function postLogoutRedirectUriFromEnv(value: string | undefined): string {
  if (!value) return defaultPostLogoutRedirectUri;
  try {
    const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
    const callbackPath = new URL(redirectUri, origin).pathname.replace(/\/+$/u, "");
    const target = new URL(value, origin);
    const path = target.pathname.replace(/\/+$/u, "");
    if (target.origin === origin && path && path !== "/auth/callback" && path !== callbackPath &&
      routeFromLocation(path).name === "dashboard") return value;
  } catch {
    // Invalid configuration falls back to the dedicated signed-out route.
  }
  return defaultPostLogoutRedirectUri;
}

export const webConfig = {
  // Opt-in for new queued edits only. Previously stored edits stay held.
  offlineCaseEdits: import.meta.env.VITE_OFFLINE_CASE_EDITS === "true",
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "http://localhost:8788",
  devAuthEnabled: import.meta.env.VITE_DEV_AUTH_ENABLED !== "false",
  authMode: authModeFromEnv(import.meta.env.VITE_AUTH_MODE),
  idleLockMinutes: idleLockMinutesFromEnv(import.meta.env.VITE_IDLE_LOCK_MINUTES),
  cdlLiveRefreshIntervalMs: liveRefreshIntervalFromEnv(import.meta.env.VITE_CDL_LIVE_REFRESH_INTERVAL_MS),
  caseProofSyntheticDraftPersistenceEnabled: caseProofSyntheticDraftPersistenceEnabledFromEnv(
    import.meta.env.VITE_CASEPROOF_SYNTHETIC_DRAFT_PERSISTENCE_ENABLED,
    import.meta.env.DEV
  ),
  caseProofBrowserDemoEnabled: caseProofBrowserDemoEnabledFromEnv(
    import.meta.env.VITE_CASEPROOF_BROWSER_DEMO_ENABLED
  ),
  caseProofSyntheticVisionDemoEnabled: caseProofSyntheticVisionDemoEnabledFromEnv(
    import.meta.env.VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED
  ),
  caseProofSyntheticTesterHostEnabled: caseProofSyntheticTesterHostEnabledFromEnv(
    import.meta.env.VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED
  ),
  oidc: {
    authority: import.meta.env.VITE_OIDC_AUTHORITY || "",
    clientId: import.meta.env.VITE_OIDC_CLIENT_ID || "",
    redirectUri,
    postLogoutRedirectUri: postLogoutRedirectUriFromEnv(import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI),
    scope: import.meta.env.VITE_OIDC_SCOPE || "openid profile email",
    audience: import.meta.env.VITE_OIDC_AUDIENCE || ""
  }
};
