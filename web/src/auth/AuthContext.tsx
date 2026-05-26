import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Role, Session } from "../types";

interface AuthContextValue {
  session: Session | null;
  login(next: Session): void;
  logout(): void;
  canEdit: boolean;
  canArchive: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const storageKey = "clinic-case-manager-web-session";

function loadStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function roleAllows(role: Role | undefined, minimum: Role): boolean {
  const rank: Record<Role, number> = { viewer: 1, operator: 2, admin: 3 };
  return role ? rank[role] >= rank[minimum] : false;
}

export function AuthProvider({ children, initialSession }: { children: ReactNode; initialSession?: Session | null }) {
  const [session, setSession] = useState<Session | null>(() => initialSession ?? loadStoredSession());

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      login(next) {
        setSession(next);
        localStorage.setItem(storageKey, JSON.stringify(next));
      },
      logout() {
        setSession(null);
        localStorage.removeItem(storageKey);
      },
      canEdit: roleAllows(session?.role, "operator"),
      canArchive: roleAllows(session?.role, "admin")
    }),
    [session]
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
