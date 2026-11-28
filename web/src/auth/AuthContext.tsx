import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";
import { POST_LOGOUT_REDIRECT_KEY } from "./postLogoutRedirect";
import { createSignOutChannel, recordSignOut, restoreWindowElapsed, signedOutAt } from "./signOutChannel";
import type { OidcSignOutRequest } from "./oidc";
import type { Role, Session, WebAuthMode } from "../types";

export type SessionLockReason = "deadline" | "backend-rejected" | "different-account" | "oidc-session-lost";

type SessionStatus = "checking" | "restoring" | "active" | "locked";
export type SignOutStatus = "signed-out" | "signing-out" | "provider-session-may-persist";
type StoredSession = Session & { signedInAt?: number };

export const AUTH_RETURN_PATH_KEY = "ccm.auth.return-path";

interface AuthContextValue {
  session: Session | null;
  status: SessionStatus | "signed-out";
  getSession(): Session | null;
  login(next: Session, restoringSession?: boolean): void;
  lockReason: SessionLockReason | null;
  lockSession(expected: Session, reason: SessionLockReason): void;
  logout(): void;
  signOut(): void;
  signOutStatus: SignOutStatus | null;
  updateSession(next: Session): void;
  canEdit: boolean;
  canArchive: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function storageFor(authMode: WebAuthMode): Storage {
  return authMode === "oidc" ? window.sessionStorage : window.localStorage;
}

function storageKey(authMode: WebAuthMode): string {
  return `clinic-case-manager-web-${authMode}-session`;
}

function loadStoredSession(authMode: WebAuthMode): StoredSession | null {
  try {
    const raw = storageFor(authMode).getItem(storageKey(authMode));
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

function sessionScope(session: Session, authMode: WebAuthMode): string {
  return outboxScopeKey(webConfig.apiBaseUrl, session.authMode ?? authMode, session.userId);
}

function cannotRestore(session: StoredSession, authMode: WebAuthMode): boolean {
  const at = session.signedInAt ?? 0;
  return at <= signedOutAt(sessionScope(session, authMode)) || restoreWindowElapsed(at);
}

function postLogoutStatus(authMode: WebAuthMode): SignOutStatus | null {
  if (authMode !== "oidc") return null;
  const current = new URL(window.location.href);
  try {
    const pending = window.sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY);
    if (!pending) return null;
    const redirect = new URL(pending, current.origin);
    if (redirect.origin !== current.origin || redirect.pathname !== current.pathname) return null;
    return current.searchParams.has("error") ? "provider-session-may-persist" : "signed-out";
  } catch {
    return null;
  }
}

function clearReturnPath() {
  try {
    window.sessionStorage.removeItem(AUTH_RETURN_PATH_KEY);
  } catch {
    // A browser that blocks session storage cannot restore the path.
  }
  window.history.replaceState({}, "", "/");
}

export function roleAllows(role: Role | undefined, minimum: Role): boolean {
  const rank: Record<Role, number> = { caseproof_tester: 0, viewer: 1, operator: 2, admin: 3 };
  return role ? rank[role] >= rank[minimum] : false;
}

function startSession(session: Session, restoringSession = false): {
  session: Session;
  credentials: { current: Session | null };
  status: SessionStatus;
  lockReason?: SessionLockReason;
} {
  // Requests retain this object for one sign-in. Renewal updates it, and logout revokes it.
  const credentials: { current: Session | null } = { current: session };
  const status: SessionStatus = session.backendVerified ? "active" : restoringSession ? "restoring" : "checking";
  return { session, credentials, status };
}

export function AuthProvider({
  children,
  initialSession,
  authMode,
  onOidcLogout
}: {
  children: ReactNode;
  initialSession?: Session | null;
  authMode: WebAuthMode;
  onOidcLogout?: (request: OidcSignOutRequest) => Promise<void>;
}) {
  const [providerReturn] = useState(() => postLogoutStatus(authMode));
  const [signOutStatus, setSignOutStatus] = useState(providerReturn);
  const [restored] = useState(() => {
    const stored = !providerReturn && !initialSession ? loadStoredSession(authMode) : null;
    const rejected = stored !== null && cannotRestore(stored, authMode);
    return { stored: rejected ? null : stored, rejected };
  });
  const [signedIn, setSignedIn] = useState(() => {
    if (providerReturn) return null;
    if (initialSession) return startSession(initialSession);

    // Persisted credentials are only a candidate until this mount verifies them.
    return restored.stored ? startSession({ ...restored.stored, backendVerified: false }, true) : null;
  });
  const session = signedIn?.session ?? null;
  const status = signedIn?.status ?? "signed-out";
  const credentials = signedIn?.credentials;
  const activeCredentials = useRef(credentials);
  // A lock revokes request credentials while retaining the account for sign-out.
  const account = useRef(session);
  const signedInAt = useRef(restored.stored?.signedInAt ?? 0);
  const signOutAttempt = useRef(0);
  const channel = useRef<ReturnType<typeof createSignOutChannel> | null>(null);
  const getSession = useCallback(() => credentials?.current ?? null, [credentials]);

  const revokeCredentials = useCallback(() => {
    if (activeCredentials.current) activeCredentials.current.current = null;
    activeCredentials.current = undefined;
  }, []);

  const removeStoredSession = useCallback((previous: Session, cutoff = signedInAt.current) => {
    const stored = loadStoredSession(authMode);
    // Token-mode tabs share localStorage. Another account may have signed in there.
    if (!stored || (
      sessionScope(stored, authMode) === sessionScope(previous, authMode) && (stored.signedInAt ?? 0) <= cutoff
    )) {
      try {
        storageFor(authMode).removeItem(storageKey(authMode));
      } catch {
        // In-memory request credentials have already been revoked.
      }
    }
  }, [authMode]);

  const clearDeskSession = useCallback((previous: Session, cutoff?: number) => {
    revokeCredentials();
    account.current = null;
    setSignedIn(null);
    removeStoredSession(previous, cutoff);
  }, [removeStoredSession, revokeCredentials]);

  const finishSignOut = useCallback((previous: Session, peerSignOutAt?: number) => {
    const initiatedHere = peerSignOutAt === undefined;
    const attempt = ++signOutAttempt.current;
    const scope = sessionScope(previous, authMode);
    const at = peerSignOutAt ?? Math.max(Date.now(), signedInAt.current, signedOutAt(scope) + 1);
    const clear = () => {
      clearDeskSession(previous, at);
      clearReturnPath();
      setSignOutStatus(initiatedHere && authMode === "oidc" ? "signing-out" : "signed-out");
    };
    // Remove the dirty form's beforeunload guard before the browser navigates.
    if (initiatedHere) flushSync(clear);
    else clear();
    if (initiatedHere) {
      recordSignOut(scope, at);
      channel.current?.publish(scope, at);
    }
    if (authMode === "oidc") {
      void (async () => {
        try {
          await onOidcLogout?.({ session: previous, endProviderSession: initiatedHere });
          if (initiatedHere && signOutAttempt.current === attempt) setSignOutStatus("signed-out");
        } catch {
          if (initiatedHere && signOutAttempt.current === attempt) {
            setSignOutStatus("provider-session-may-persist");
          }
        }
      })();
    }
  }, [authMode, clearDeskSession, onOidcLogout]);

  useLayoutEffect(() => {
    if (!providerReturn && !restored.rejected) return;
    try {
      if (providerReturn) window.sessionStorage.removeItem(POST_LOGOUT_REDIRECT_KEY);
      const stored = loadStoredSession(authMode);
      if (providerReturn || (stored && cannotRestore(stored, authMode))) {
        storageFor(authMode).removeItem(storageKey(authMode));
      }
    } catch {
      // The post-logout screen never restores a session.
    }
    clearReturnPath();
  }, [authMode, providerReturn, restored.rejected]);

  useLayoutEffect(() => {
    const listener = createSignOutChannel((scope, at) => {
      const current = account.current;
      if (current && signedInAt.current <= at && sessionScope(current, authMode) === scope) {
        finishSignOut(current, at);
      }
    });
    const checkForMissedSignOut = (event: Event) => {
      const current = account.current;
      if (!current) return;
      const at = signedOutAt(sessionScope(current, authMode));
      const resumedFromCache = event.type === "pageshow" && (event as PageTransitionEvent).persisted;
      if (resumedFromCache && restoreWindowElapsed(signedInAt.current)) {
        finishSignOut(current, signedInAt.current);
      } else if (signedInAt.current <= at) {
        finishSignOut(current, at);
      }
    };
    channel.current = listener;
    window.addEventListener("pageshow", checkForMissedSignOut);
    document.addEventListener("visibilitychange", checkForMissedSignOut);
    return () => {
      listener.close();
      channel.current = null;
      window.removeEventListener("pageshow", checkForMissedSignOut);
      document.removeEventListener("visibilitychange", checkForMissedSignOut);
    };
  }, [authMode, finishSignOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      getSession,
      login(next, restore = false) {
        revokeCredentials();
        const nextSignIn = startSession(next, restore);
        activeCredentials.current = nextSignIn.credentials;
        account.current = next;
        // Keep the marker for old tabs. Only this fresh sign-in supersedes it.
        signedInAt.current = Math.max(Date.now(), signedOutAt(sessionScope(next, authMode)) + 1);
        signOutAttempt.current += 1;
        if (signOutStatus) clearReturnPath();
        setSignOutStatus(null);
        setSignedIn(nextSignIn);
        storageFor(authMode).setItem(storageKey(authMode), JSON.stringify({ ...next, signedInAt: signedInAt.current }));
      },
      lockReason: signedIn?.lockReason ?? null,
      lockSession(expected, reason) {
        if (activeCredentials.current?.current !== expected || !signedIn) return;
        revokeCredentials();
        setSignedIn({ ...signedIn, status: "locked", lockReason: reason });
        removeStoredSession(expected);
      },
      logout() {
        const previous = account.current;
        if (!previous) return;
        clearDeskSession(previous);
        if (authMode === "oidc") {
          void Promise.resolve(onOidcLogout?.({ session: previous, endProviderSession: false })).catch(() => {});
        }
      },
      signOut() {
        const previous = account.current;
        if (previous) finishSignOut(previous);
      },
      signOutStatus,
      updateSession(next) {
        if (!credentials || credentials !== activeCredentials.current) return;
        const previous = account.current;
        if (!previous) return;
        const at = Math.max(
          signedOutAt(sessionScope(previous, authMode)),
          signedOutAt(sessionScope(next, authMode))
        );
        if (signedInAt.current <= at) {
          finishSignOut(previous, at);
          return;
        }
        credentials.current = next;
        account.current = next;
        setSignedIn({ session: next, credentials, status: "active" });
        storageFor(authMode).setItem(storageKey(authMode), JSON.stringify({ ...next, signedInAt: signedInAt.current }));
      },
      canEdit: status !== "locked" && roleAllows(session?.role, "operator"),
      canArchive: status !== "locked" && roleAllows(session?.role, "admin")
    }),
    [authMode, clearDeskSession, credentials, finishSignOut, getSession, onOidcLogout, removeStoredSession, revokeCredentials, session, signedIn, signOutStatus, status]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
