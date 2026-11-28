import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";

const TAB_KEY = "ccm.auth.reauthentication";
const SCOPE_KEY_PREFIX = `${TAB_KEY}:`;

export interface ReauthenticationState {
  tab: string | null;
  scopes: Record<string, string>;
}

export function requireReauthentication(scope: string) {
  const marker = crypto.getRandomValues(new Uint32Array(4)).join("-");
  try { window.sessionStorage.setItem(TAB_KEY, marker); } catch { /* Try shared storage. */ }
  try { window.localStorage.setItem(SCOPE_KEY_PREFIX + scope, marker); } catch { /* The tab can still require login. */ }
}

export function pendingReauthentication(): ReauthenticationState | undefined {
  let tab = null;
  const scopes: Record<string, string> = {};
  try { tab = window.sessionStorage.getItem(TAB_KEY); } catch { /* Check shared storage. */ }
  try {
    // Before login the actor is unknown. Include outstanding OIDC locks for this clinic.
    const prefix = SCOPE_KEY_PREFIX + outboxScopeKey(webConfig.apiBaseUrl, "oidc", "").slice(0, -2);
    const storage = window.localStorage;
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const marker = storage.getItem(key);
      if (marker) scopes[key] = marker;
    }
  } catch { /* A tab marker can still require login. */ }
  if (tab || Object.keys(scopes).length) return { tab, scopes };
}

export function completeReauthentication(attempt: ReauthenticationState) {
  try {
    if (attempt.tab && window.sessionStorage.getItem(TAB_KEY) === attempt.tab) {
      window.sessionStorage.removeItem(TAB_KEY);
    }
  } catch { /* Keep the marker if it cannot be cleared. */ }
  try {
    const storage = window.localStorage;
    for (const [key, marker] of Object.entries(attempt.scopes)) {
      if (key.startsWith(SCOPE_KEY_PREFIX) && storage.getItem(key) === marker) storage.removeItem(key);
    }
  } catch { /* Keep the marker if it cannot be cleared. */ }
}
