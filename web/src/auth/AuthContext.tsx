import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";
import { createSignOutChannel } from "./signOutChannel";
import type { OidcSignOutRequest } from "./oidc";
import type { Role, Session, WebAuthMode } from "../types";

export type SessionLockReason = "deadline" | "backend-rejected" | "different-account" | "oidc-session-lost";

type SessionStatus = "checking" | "restoring" | "active" | "locked";
type SignOutStatus = "signed-out" | "signing-out" | "provider-session-may-persist";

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

function loadStoredSession(authMode: WebAuthMode): Session | null {
  try {
    const raw = storageFor(authMode).getItem(storageKey(authMode));
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function sessionScope(session: Session, authMode: WebAuthMode): string {
  return outboxScopeKey(webConfig.apiBaseUrl, session.authMode ?? authMode, session.userId);
}

function postLogoutStatus(authMode: WebAuthMode): SignOutStatus | null {
  if (authMode !== "oidc") return null;
  const current = new URL(window.location.href);
  try {
    const redirect = new URL(webConfig.oidc.postLogoutRedirectUri, current.origin);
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
  const [signOutStatus, setSignOutStatus] = useState(() => postLogoutStatus(authMode));
  const [signedIn, setSignedIn] = useState(() => {
    if (signOutStatus) return null;
    if (initialSession) return startSession(initialSession);

    const stored = loadStoredSession(authMode);
    // Persisted credentials are only a candidate until this mount verifies them.
    return stored ? startSession({ ...stored, backendVerified: false }, true) : null;
  });
  const session = signedIn?.session ?? null;
  const status = signedIn?.status ?? "signed-out";
  const credentials = signedIn?.credentials;
  const activeCredentials = useRef(credentials);
  // A lock revokes request credentials while retaining the account for sign-out.
  const account = useRef(session);
  const signOutAttempt = useRef(0);
  const channel = useRef<ReturnType<typeof createSignOutChannel> | null>(null);
  const getSession = useCallback(() => credentials?.current ?? null, [credentials]);

  const revokeCredentials = useCallback(() => {
    if (activeCredentials.current) activeCredentials.current.current = null;
    activeCredentials.current = undefined;
  }, []);

  const removeStoredSession = useCallback((previous: Session) => {
    const stored = loadStoredSession(authMode);
    // Token-mode tabs share localStorage. Another account may have signed in there.
    if (!stored || sessionScope(stored, authMode) === sessionScope(previous, authMode)) {
      try {
        storageFor(authMode).removeItem(storageKey(authMode));
      } catch {
        // In-memory request credentials have already been revoked.
      }
    }
  }, [authMode]);

  const clearDeskSession = useCallback((previous: Session) => {
    revokeCredentials();
    account.current = null;
    setSignedIn(null);
    removeStoredSession(previous);
  }, [removeStoredSession, revokeCredentials]);

  const finishSignOut = useCallback((previous: Session, initiatedHere: boolean) => {
    const attempt = ++signOutAttempt.current;
    const scope = sessionScope(previous, authMode);
    // Remove the dirty form's beforeunload guard before the browser navigates.
    flushSync(() => {
      clearDeskSession(previous);
      clearReturnPath();
      setSignOutStatus(initiatedHere && authMode === "oidc" ? "signing-out" : "signed-out");
    });
    if (initiatedHere) channel.current?.publish(scope);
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
    if (!postLogoutStatus(authMode)) return;
    try {
      storageFor(authMode).removeItem(storageKey(authMode));
    } catch {
      // The post-logout screen never restores a session.
    }
    clearReturnPath();
  }, [authMode]);

  useLayoutEffect(() => {
    const listener = createSignOutChannel((scope) => {
      const current = account.current;
      if (current && sessionScope(current, authMode) === scope) finishSignOut(current, false);
    });
    channel.current = listener;
    return () => {
      listener.close();
      channel.current = null;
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
        signOutAttempt.current += 1;
        if (signOutStatus) clearReturnPath();
        setSignOutStatus(null);
        setSignedIn(nextSignIn);
        storageFor(authMode).setItem(storageKey(authMode), JSON.stringify(next));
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
        if (previous) finishSignOut(previous, true);
      },
      signOutStatus,
      updateSession(next) {
        if (!credentials || credentials !== activeCredentials.current) return;
        credentials.current = next;
        account.current = next;
        setSignedIn({ session: next, credentials, status: "active" });
        storageFor(authMode).setItem(storageKey(authMode), JSON.stringify(next));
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
