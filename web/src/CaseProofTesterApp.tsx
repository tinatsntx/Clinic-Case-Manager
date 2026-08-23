import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { createCaseProofTesterClient, type CaseProofTesterClient } from "./api/caseProofTesterClient";
import { defaultOidcHandlers, type OidcHandlers } from "./auth/oidc";
import { CaseProofTesterShell } from "./components/CaseProofTesterShell";
import { webConfig } from "./config";
import { CaseProofTesterLoginPage } from "./pages/CaseProofTesterLoginPage";
import { PublicPolicyPage, type PublicPolicyKind } from "./pages/PublicPolicyPage";
import type { Session } from "./types";
import "./styles/app.css";
import "./styles/caseproof-viability.css";

const CaseProofSyntheticVisionDemo = lazy(async () => {
  const module = await import("./pages/caseproof/CaseProofSyntheticVisionDemo");
  return { default: module.CaseProofSyntheticVisionDemo };
});

const SESSION_KEY = "caseproof-synthetic-tester-session.v1";

function loadSession(): Session | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    const value = raw ? JSON.parse(raw) as Session : null;
    if (!value || value.role !== "caseproof_tester" || value.authMode !== "oidc" || !value.accessToken ||
      value.backendVerified !== true || (value.expiresAt && Date.now() >= value.expiresAt * 1000)) return null;
    return value;
  } catch {
    return null;
  }
}

function policyFromPath(pathname: string): PublicPolicyKind | null {
  if (pathname === "/privacy") return "privacy";
  if (pathname === "/terms") return "terms";
  if (pathname === "/security") return "security";
  return null;
}

export default function CaseProofTesterApp({
  oidcHandlers = defaultOidcHandlers,
  providedClient
}: {
  oidcHandlers?: OidcHandlers;
  providedClient?: CaseProofTesterClient;
}) {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [policy, setPolicy] = useState<PublicPolicyKind | null>(() => policyFromPath(window.location.pathname));
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(Boolean(session));
  const callbackStarted = useRef(false);
  const client = useMemo(() => providedClient ?? createCaseProofTesterClient({
    baseUrl: webConfig.apiBaseUrl,
    getAccessToken: () => sessionRef.current?.accessToken
  }), [providedClient]);

  const saveSession = (next: Session | null) => {
    sessionRef.current = next;
    setSession(next);
    if (next) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else window.sessionStorage.removeItem(SESSION_KEY);
  };

  useEffect(() => {
    const onPopState = () => setPolicy(policyFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (!session?.accessToken || window.location.pathname === "/auth/callback") return;
    let active = true;
    setVerifying(true);
    void client.verifyIdentity(session.accessToken).then((actor) => {
      if (!active) return;
      saveSession({ ...session, userId: actor.id, email: actor.email, role: actor.role, authMode: actor.authMode, backendVerified: true });
      setVerifying(false);
    }).catch(() => {
      if (!active) return;
      saveSession(null);
      setAuthError("This tester account could not be verified.");
      setVerifying(false);
    });
    return () => { active = false; };
  }, [client, session?.accessToken]);

  useEffect(() => {
    if (window.location.pathname !== "/auth/callback" || callbackStarted.current) return;
    callbackStarted.current = true;
    setVerifying(true);
    void oidcHandlers.completeSignIn().then(async (result) => {
      sessionRef.current = { userId: result.userId, role: "caseproof_tester", authMode: "oidc", accessToken: result.accessToken };
      const actor = await client.verifyIdentity(result.accessToken);
      saveSession({
        userId: actor.id,
        email: actor.email,
        role: actor.role,
        authMode: actor.authMode,
        accessToken: result.accessToken,
        expiresAt: result.expiresAt,
        backendVerified: true
      });
      window.history.replaceState({}, "", "/caseproof/internal-test");
      setPolicy(null);
      setVerifying(false);
    }).catch(() => {
      saveSession(null);
      window.history.replaceState({}, "", "/");
      setAuthError("Sign-in callback could not be verified.");
      setVerifying(false);
    });
  }, [client, oidcHandlers]);

  const openPolicy = (next: PublicPolicyKind) => {
    window.history.pushState({}, "", `/${next}`);
    setPolicy(next);
  };

  if (policy) return <PublicPolicyPage kind={policy} />;
  if (verifying) return <main className="caseproof-tester-login"><section><ShieldCheck size={28} aria-hidden="true" /><h1>Checking tester access</h1><p>Verifying the restricted synthetic session.</p></section></main>;
  if (!session) return <CaseProofTesterLoginPage
    available={webConfig.caseProofSyntheticVisionDemoEnabled}
    authError={authError}
    onSignIn={async () => {
      setAuthError(null);
      try { await oidcHandlers.signIn(); } catch { setAuthError("Sign-in could not be started."); }
    }}
  />;

  return <CaseProofTesterShell
    identity={session.email ?? "verified tester"}
    onSignOut={() => { saveSession(null); void oidcHandlers.signOut(); }}
    onOpenPrivacy={() => openPolicy("privacy")}
    onOpenTerms={() => openPolicy("terms")}
    onOpenSecurity={() => openPolicy("security")}
  >
    {webConfig.caseProofSyntheticVisionDemoEnabled ? <Suspense fallback={<div className="empty-state">Loading synthetic evidence...</div>}><CaseProofSyntheticVisionDemo client={client.vision} sessionMode="tester_controlled" /></Suspense> : <section className="caseproof-tester-unavailable" role="status"><ShieldCheck size={28} aria-hidden="true" /><span className="eyebrow-label">Synthetic-only session</span><h1>CaseProof test unavailable</h1><p>The fixture-only vision runtime is closed. No clinic data fallback is available.</p></section>}
  </CaseProofTesterShell>;
}
