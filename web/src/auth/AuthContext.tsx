import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Role, Session, WebAuthMode } from "../types";

interface AuthContextValue {
  session: Session | null;
  login(next: Session): void;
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

function roleAllows(role: Role | undefined, minimum: Role): boolean {
  const rank: Record<Role, number> = { caseproof_tester: 0, viewer: 1, operator: 2, admin: 3 };
  return role ? rank[role] >= rank[minimum] : false;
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
  const [session, setSession] = useState<Session | null>(() => initialSession ?? loadStoredSession(authMode));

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
      login(next) {
        setSession(next);
        storeSession(next);
      },
      logout() {
        setSession(null);
        storeSession(null);
        if (authMode === "oidc") {
          void onOidcLogout?.();
        }
      },
      updateSession(next) {
        setSession(next);
        storeSession(next);
      },
      canEdit: roleAllows(session?.role, "operator"),
      canArchive: roleAllows(session?.role, "admin")
    }),
    [authMode, onOidcLogout, session]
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
