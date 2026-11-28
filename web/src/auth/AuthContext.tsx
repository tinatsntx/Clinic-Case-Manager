import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { webConfig } from "../config";
import { outboxScopeKey } from "../offline/outboxScope";
import { clearSignedOutCaseDrafts, invalidateCaseDraftStores } from "../offline/caseDraftStore";
import { clearPostLogoutRedirect, POST_LOGOUT_REDIRECT_KEY, POST_LOGOUT_REDIRECT_MAX_AGE_MS } from "./postLogoutRedirect";
import { requireReauthentication } from "./reauthentication";
import { createSignOutChannel, recordSignOut, restoreWindowElapsed, signOutGeneration } from "./signOutChannel";
import type { OidcSignOutRequest } from "./oidc";
import type { Role, Session, WebAuthMode } from "../types";

export type SessionLockReason = "idle" | "deadline" | "backend-rejected" | "different-account" | "oidc-session-lost" | "staff-link-inactive";

type SessionStatus = "checking" | "restoring" | "active" | "locked";
export type SignOutStatus = "signed-out" | "signing-out" | "provider-session-may-persist" | "other-tabs-may-stay-signed-in";
type SessionStamp = { signedInAt?: number; signOutGeneration?: number };
type StoredSession = Session & SessionStamp;

export const AUTH_RETURN_PATH_KEY = "ccm.auth.return-path";

interface AuthContextValue {
  session: Session | null;
  status: SessionStatus | "signed-out";
  signedInAt: number | undefined;
  restoredFromStorage: boolean;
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
  const generation = signOutGeneration(sessionScope(session, authMode));
  const stamp = session.signOutGeneration ?? 0;
  return generation === undefined || !Number.isSafeInteger(stamp) || stamp < generation ||
    restoreWindowElapsed(session.signedInAt ?? 0);
}

function persistSession(authMode: WebAuthMode, session: Session, stamp: SessionStamp) {
  try {
    const { linkedDoctor, ...storedSession } = session;
    storageFor(authMode).setItem(storageKey(authMode), JSON.stringify({ ...storedSession, ...stamp }));
  } catch {
    // The sign-in still works for the lifetime of the tab.
  }
}

function postLogoutStatus(authMode: WebAuthMode): SignOutStatus | null {
  if (authMode !== "oidc") return null;
  const current = new URL(window.location.href);
  try {
    const pending = window.sessionStorage.getItem(POST_LOGOUT_REDIRECT_KEY);
    if (!pending) return null;
    const { redirectUri, recordedAt, signOutCouldNotBeSaved } = JSON.parse(pending);
    const age = Date.now() - recordedAt;
    if (typeof redirectUri !== "string" || !Number.isFinite(recordedAt) ||
      age < 0 || age >= POST_LOGOUT_REDIRECT_MAX_AGE_MS) return null;
    const redirect = new URL(redirectUri, current.origin);
    if (redirect.origin !== current.origin || redirect.pathname !== current.pathname) return null;
    if (signOutCouldNotBeSaved === true) return "other-tabs-may-stay-signed-in";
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
  onOidcLogout,
  onOidcClearStoredUser
}: {
  children: ReactNode;
  initialSession?: Session | null;
  authMode: WebAuthMode;
  onOidcLogout?: (request: OidcSignOutRequest) => Promise<void>;
  onOidcClearStoredUser?: () => Promise<void>;
}) {
  const [providerReturn] = useState(() => postLogoutStatus(authMode));
  const [signOutStatus, setSignOutStatus] = useState(providerReturn);
  const [restored] = useState(() => {
    const stored = !providerReturn && !initialSession ? loadStoredSession(authMode) : null;
    const rejected = stored !== null && cannotRestore(stored, authMode);
    return { stored: rejected ? null : stored, rejected: rejected ? stored : null };
  });
  const [initialStamp] = useState<SessionStamp>(() => {
    if (initialSession) return {
      signedInAt: Date.now(),
      signOutGeneration: signOutGeneration(sessionScope(initialSession, authMode))
    };
    return { signedInAt: restored.stored?.signedInAt, signOutGeneration: restored.stored?.signOutGeneration };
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
  const stamp = useRef(initialStamp);
  const restoredFromStorage = useRef(Boolean(restored.stored));
  // A fresh sign-in may carry a placeholder account (token mode) until the backend names the actor.
  const awaitingFirstVerification = useRef(false);
  const signOutAttempt = useRef(0);
  const channel = useRef<ReturnType<typeof createSignOutChannel> | null>(null);
  const isOlderGeneration = useCallback((current: Session) => {
    const generation = signOutGeneration(sessionScope(current, authMode));
    return generation !== undefined && (stamp.current.signOutGeneration ?? 0) < generation;
  }, [authMode]);
  const getSession = useCallback(() => {
    const current = credentials?.current;
    return current && !isOlderGeneration(current) ? current : null;
  }, [credentials, isOlderGeneration]);

  const revokeCredentials = useCallback(() => {
    if (activeCredentials.current) activeCredentials.current.current = null;
    activeCredentials.current = undefined;
  }, []);

  const removeStoredSession = useCallback((previous: Session, signingOut = false) => {
    const stored = loadStoredSession(authMode);
    // Token-mode tabs share localStorage. Another account may have signed in there.
    const scope = sessionScope(previous, authMode);
    if (!stored || (sessionScope(stored, authMode) === scope && (
      authMode === "oidc" || (signingOut && cannotRestore(stored, authMode)) ||
      (stored.signedInAt === stamp.current.signedInAt && stored.signOutGeneration === stamp.current.signOutGeneration)
    ))) {
      try {
        storageFor(authMode).removeItem(storageKey(authMode));
      } catch {
        // In-memory request credentials have already been revoked.
      }
    }
  }, [authMode]);

  const clearDeskSession = useCallback((previous: Session, signingOut = false) => {
    revokeCredentials();
    account.current = null;
    setSignedIn(null);
    removeStoredSession(previous, signingOut);
  }, [removeStoredSession, revokeCredentials]);

  const finishSignOut = useCallback((previous: Session, initiatedHere = false) => {
    const attempt = ++signOutAttempt.current;
    const scope = sessionScope(previous, authMode);
    invalidateCaseDraftStores(scope);
    const clear = () => {
      clearDeskSession(previous, true);
      clearReturnPath();
      setSignOutStatus(initiatedHere ? "signing-out" : "signed-out");
    };
    // Remove the dirty form's beforeunload guard before the browser navigates.
    if (initiatedHere) flushSync(clear);
    else clear();
    void (async () => {
      const saved = !initiatedHere || await recordSignOut(scope);
      if (initiatedHere) channel.current?.publish(scope);
      if (initiatedHere) await clearSignedOutCaseDrafts(scope, saved ? signOutGeneration(scope) : undefined);
      if (initiatedHere && signOutAttempt.current === attempt) removeStoredSession(previous, true);
      let finalStatus: SignOutStatus = "signed-out";
      if (authMode === "oidc" && signOutAttempt.current === attempt) {
        try {
          await onOidcLogout?.({
            session: previous,
            endProviderSession: initiatedHere,
            ...(!saved && { signOutCouldNotBeSaved: true })
          });
        } catch {
          finalStatus = "provider-session-may-persist";
        }
      }
      if (initiatedHere && signOutAttempt.current === attempt) {
        setSignOutStatus(saved ? finalStatus : "other-tabs-may-stay-signed-in");
      }
    })();
  }, [authMode, clearDeskSession, onOidcLogout, removeStoredSession]);

  const rejectedSession = useRef(restored.rejected);
  const clearOrphanedOidcUser = useRef(authMode === "oidc" && !session && !restored.rejected &&
    window.location.pathname !== "/auth/callback");
  useLayoutEffect(() => {
    if (clearOrphanedOidcUser.current) {
      clearOrphanedOidcUser.current = false;
      void onOidcClearStoredUser?.().catch(() => {});
    }
    const rejected = rejectedSession.current;
    if (!providerReturn && !rejected) return;
    rejectedSession.current = null;
    if (providerReturn) clearPostLogoutRedirect();
    try {
      const stored = loadStoredSession(authMode);
      if (providerReturn || (stored && JSON.stringify(stored) === JSON.stringify(rejected))) {
        storageFor(authMode).removeItem(storageKey(authMode));
      }
    } catch {
      // The post-logout screen never restores a session.
    }
    clearReturnPath();
    if (authMode === "oidc" && rejected) {
      void (async () => onOidcLogout?.({ session: rejected, endProviderSession: false }))().catch(() => {});
    }
  }, [authMode, onOidcClearStoredUser, onOidcLogout, providerReturn]);

  useLayoutEffect(() => {
    const listener = createSignOutChannel((scope) => {
      const current = account.current;
      if (current && sessionScope(current, authMode) === scope) {
        finishSignOut(current);
      }
    });
    const checkForMissedSignOut = (event: Event) => {
      const current = account.current;
      if (!current) return;
      const resumedFromCache = event.type === "pageshow" && (event as PageTransitionEvent).persisted;
      if (isOlderGeneration(current) || (resumedFromCache && cannotRestore({ ...current, ...stamp.current }, authMode))) {
        finishSignOut(current);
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
  }, [authMode, finishSignOut, isOlderGeneration]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      getSession,
      signedInAt: stamp.current.signedInAt,
      restoredFromStorage: restoredFromStorage.current,
      login(next, restore = false) {
        revokeCredentials();
        restoredFromStorage.current = false;
        const nextSignIn = startSession(next, restore);
        activeCredentials.current = nextSignIn.credentials;
        account.current = next;
        stamp.current = {
          signedInAt: Date.now(),
          signOutGeneration: signOutGeneration(sessionScope(next, authMode))
        };
        signOutAttempt.current += 1;
        awaitingFirstVerification.current = !restore && !next.backendVerified;
        if (authMode === "oidc") clearPostLogoutRedirect();
        if (signOutStatus) clearReturnPath();
        setSignOutStatus(null);
        setSignedIn(nextSignIn);
        if (stamp.current.signOutGeneration !== undefined) persistSession(authMode, next, stamp.current);
      },
      lockReason: signedIn?.lockReason ?? null,
      lockSession(expected, reason) {
        if (activeCredentials.current?.current !== expected || !signedIn) return;
        if (authMode === "oidc") {
          requireReauthentication(sessionScope(expected, authMode));
          clearReturnPath();
        }
        revokeCredentials();
        setSignedIn({ ...signedIn, status: "locked", lockReason: reason });
        removeStoredSession(expected);
      },
      logout() {
        const previous = account.current;
        if (!previous) return;
        clearDeskSession(previous);
        if (authMode === "oidc") {
          void (async () => onOidcLogout?.({ session: previous, endProviderSession: false }))().catch(() => {});
        }
      },
      signOut() {
        const previous = account.current;
        if (previous) finishSignOut(previous, true);
      },
      signOutStatus,
      updateSession(next) {
        if (!credentials || credentials !== activeCredentials.current) return;
        const previous = account.current;
        if (!previous) return;
        if (awaitingFirstVerification.current) {
          awaitingFirstVerification.current = false;
          const verifiedScope = sessionScope(next, authMode);
          // Only a fresh, unverified sign-in is re-stamped; restored sessions keep their stored stamp.
          if (!previous.backendVerified && sessionScope(previous, authMode) !== verifiedScope) {
            stamp.current = { ...stamp.current, signOutGeneration: signOutGeneration(verifiedScope) };
          }
        }
        if (isOlderGeneration(previous) || isOlderGeneration(next)) {
          finishSignOut(previous);
          return;
        }
        credentials.current = next;
        account.current = next;
        setSignedIn({ session: next, credentials, status: "active" });
        if (signOutGeneration(sessionScope(next, authMode)) !== undefined) persistSession(authMode, next, stamp.current);
      },
      canEdit: status !== "locked" && roleAllows(session?.role, "operator"),
      canArchive: status !== "locked" && roleAllows(session?.role, "admin")
    }),
    [authMode, clearDeskSession, credentials, finishSignOut, getSession, isOlderGeneration, onOidcLogout, removeStoredSession, revokeCredentials, session, signedIn, signOutStatus, status]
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
