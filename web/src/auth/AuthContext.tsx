import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { Role, Session, WebAuthMode } from "../types";

export type SessionLockReason = "deadline" | "backend-rejected" | "different-account" | "oidc-session-lost";

type SessionStatus = "checking" | "restoring" | "active" | "locked";

interface AuthContextValue {
  session: Session | null;
  status: SessionStatus | "signed-out";
  getSession(): Session | null;
  login(next: Session, restoringSession?: boolean): void;
  lockReason: SessionLockReason | null;
  lockSession(expected: Session, reason: SessionLockReason): void;
  logout(): void;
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
  onOidcLogout?: () => Promise<void>;
}) {
  const [signedIn, setSignedIn] = useState(() => {
    if (initialSession) return startSession(initialSession);

    const stored = loadStoredSession(authMode);
    // Persisted credentials are only a candidate until this mount verifies them.
    return stored ? startSession({ ...stored, backendVerified: false }, true) : null;
  });
  const session = signedIn?.session ?? null;
  const status = signedIn?.status ?? "signed-out";
  const credentials = signedIn?.credentials;
  const activeCredentials = useRef(credentials);
  const getSession = useCallback(() => credentials?.current ?? null, [credentials]);

  function revokeCredentials() {
    if (activeCredentials.current) activeCredentials.current.current = null;
    activeCredentials.current = undefined;
  }

  function storeSession(next: Session | null) {
    const storage = storageFor(authMode);
    if (next) {
      storage.setItem(storageKey(authMode), JSON.stringify(next));
    } else {
      storage.removeItem(storageKey(authMode));
    }
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      status,
      getSession,
      login(next, restore = false) {
        revokeCredentials();
        const nextSignIn = startSession(next, restore);
        activeCredentials.current = nextSignIn.credentials;
        setSignedIn(nextSignIn);
        storeSession(next);
      },
      lockReason: signedIn?.lockReason ?? null,
      lockSession(expected, reason) {
        if (activeCredentials.current?.current !== expected || !signedIn) return;
        revokeCredentials();
        setSignedIn({ ...signedIn, status: "locked", lockReason: reason });
        storeSession(null);
      },
      logout() {
        revokeCredentials();
        setSignedIn(null);
        storeSession(null);
        if (authMode === "oidc") {
          void onOidcLogout?.();
        }
      },
      updateSession(next) {
        if (!credentials || credentials !== activeCredentials.current) return;
        credentials.current = next;
        setSignedIn({ session: next, credentials, status: "active" });
        storeSession(next);
      },
      canEdit: status !== "locked" && roleAllows(session?.role, "operator"),
      canArchive: status !== "locked" && roleAllows(session?.role, "admin")
    }),
    [authMode, credentials, getSession, onOidcLogout, session, signedIn, status]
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
