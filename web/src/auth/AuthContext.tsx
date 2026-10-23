import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Role, Session, WebAuthMode } from "../types";

interface AuthContextValue {
  session: Session | null;
  login(next: Session): void;
  logout(): void;
  updateSession(next: Session): void;
  /** Bound to this actor/session; false immediately after logout or replacement. */
  isCurrentSession(): boolean;
  isCurrentAuthBoundary(): boolean;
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

function logoutKey(authMode: WebAuthMode): string {
  return `${storageKey(authMode)}-logout-generation`;
}

function sharedGeneration(authMode: WebAuthMode): string {
  try { return window.localStorage.getItem(logoutKey(authMode)) ?? ""; } catch { return ""; }
}

function loadStoredSession(authMode: WebAuthMode): Session | null {
  try {
    const raw = storageFor(authMode).getItem(storageKey(authMode));
    const generation = storageFor(authMode).getItem(`${storageKey(authMode)}-generation`) ?? "";
    if (generation !== sharedGeneration(authMode)) return null;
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
  const [generation, setGeneration] = useState(() => sharedGeneration(authMode));
  const generationRef = useRef(generation);
  const [revision, setRevision] = useState(0);
  const revisionRef = useRef(0);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  function storeSession(next: Session | null) {
    const storage = storageFor(authMode);
    if (next) {
      storage.setItem(storageKey(authMode), JSON.stringify(next));
      storage.setItem(`${storageKey(authMode)}-generation`, generationRef.current);
    } else {
      storage.removeItem(storageKey(authMode));
      storage.removeItem(`${storageKey(authMode)}-generation`);
    }
  }

  function clearSession(nextGeneration: string) {
    revisionRef.current += 1;
    setRevision(revisionRef.current);
    generationRef.current = nextGeneration;
    sessionRef.current = null;
    setGeneration(nextGeneration);
    setSession(null);
    try { storeSession(null); } catch { /* In-memory logout must still complete. */ }
    if (authMode === "oidc") void Promise.resolve().then(() => onOidcLogout?.()).catch(() => {});
  }

  function logoutSession() {
    let nextGeneration = sharedGeneration(authMode);
    const signal = crypto.randomUUID();
    // This signal contains no token or clinical data. Keep credentials per tab.
    try {
      window.localStorage.setItem(logoutKey(authMode), signal);
      nextGeneration = signal;
    } catch { /* Local logout still succeeds; its revision invalidates old callbacks. */ }
    clearSession(nextGeneration);
  }

  useEffect(() => {
    function reconcile() {
      const nextGeneration = sharedGeneration(authMode);
      if (nextGeneration !== generationRef.current) clearSession(nextGeneration);
      else if (sessionRef.current?.expiresAt !== undefined && sessionRef.current.expiresAt <= Date.now() / 1000) logoutSession();
    }
    function onStorage(event: StorageEvent) {
      if (event.key === logoutKey(authMode)) reconcile();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", reconcile);
    window.addEventListener("focus", reconcile);
    document.addEventListener("visibilitychange", reconcile);
    reconcile();
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", reconcile);
      window.removeEventListener("focus", reconcile);
      document.removeEventListener("visibilitychange", reconcile);
    };
  }, [authMode, onOidcLogout]);

  useEffect(() => {
    if (session?.expiresAt === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    function checkExpiry() {
      if (sessionRef.current !== session) return;
      const remaining = session!.expiresAt! * 1000 - Date.now();
      if (remaining <= 0) logoutSession();
      else timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    }
    checkExpiry();
    return () => clearTimeout(timer);
  }, [session, authMode, onOidcLogout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      login(next) {
        if (revisionRef.current !== revision || generationRef.current !== generation || sharedGeneration(authMode) !== generation) return;
        revisionRef.current += 1;
        setRevision(revisionRef.current);
        sessionRef.current = next;
        setSession(next);
        storeSession(next);
      },
      logout() {
        logoutSession();
      },
      updateSession(next) {
        if (sessionRef.current !== session || generationRef.current !== generation || sharedGeneration(authMode) !== generation) return;
        revisionRef.current += 1;
        setRevision(revisionRef.current);
        sessionRef.current = next;
        setSession(next);
        storeSession(next);
      },
      isCurrentSession() {
        return session !== null && sessionRef.current === session && revisionRef.current === revision && generationRef.current === generation &&
          sharedGeneration(authMode) === generation &&
          (session.expiresAt === undefined || session.expiresAt > Date.now() / 1000);
      },
      isCurrentAuthBoundary() {
        return revisionRef.current === revision && generationRef.current === generation && sharedGeneration(authMode) === generation;
      },
      canEdit: roleAllows(session?.role, "operator"),
      canArchive: roleAllows(session?.role, "admin")
    }),
    [authMode, onOidcLogout, session, generation, revision]
  );

  return <AuthContext.Provider value={value}><Fragment key={`${generation}:${revision}`}>{children}</Fragment></AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return context;
}
