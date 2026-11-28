import { CheckCircle2, LogIn, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import type { Role, Session, WebAuthMode } from "../types";

export function LoginPage({
  devAuthEnabled,
  authMode,
  onOidcSignIn,
  authError,
  onSessionSubmit,
  lockedActions
}: {
  devAuthEnabled: boolean;
  authMode: WebAuthMode;
  onOidcSignIn: () => Promise<void>;
  authError?: string | null;
  onSessionSubmit?: (session: Session) => void;
  lockedActions?: ReactNode;
}) {
  const { login, signOutStatus } = useAuth();
  const [userId, setUserId] = useState("synthetic-operator");
  const [role, setRole] = useState<Role>("operator");
  const [apiToken, setApiToken] = useState("");
  const tokenModeIsDev = devAuthEnabled;

  return (
    <main className="public-landing">
      <header className="public-header">
        <div className="login-heading">
          {lockedActions ? null : <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />}
          <div>
            <h1>Clinic Case Manager</h1>
            <p>CaseProof packet readiness</p>
          </div>
        </div>
        <a className="public-header-sign-in" href="#staff-sign-in">Staff sign in</a>
      </header>

      <section className="public-hero">
        <div className="public-hero-copy">
          <span className="eyebrow-label">Clinic-to-lab case control</span>
          <h2>Track every lab case and catch missing information before it ships.</h2>
          <p>
            Clinic Case Manager keeps CDL work visible. CaseProof adds a plain-language readiness checklist
            so staff can review the packet before handoff.
          </p>
          <div className="public-hero-actions">
            <a className="primary-button" href="#staff-sign-in"><LogIn size={18} /> Staff sign in</a>
            <a href="#how-it-works">See how it works</a>
          </div>
        </div>
        <div
          className="public-product-preview"
          role="img"
          aria-label="Sample CaseProof packet-readiness checklist using fictional data"
        >
          <div className="public-product-preview-heading">
            <div>
              <small>Sample case · fictional data</small>
              <strong>Crown · tooth 19</strong>
            </div>
            <span>2 items missing</span>
          </div>
          {[
            ["Patient and provider", true],
            ["Restoration and material", true],
            ["Shade", false],
            ["Requested return date", true],
            ["Scan or impression", false]
          ].map(([label, complete]) => (
            <div className="public-product-preview-row" key={String(label)}>
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{label}</span>
              <strong>{complete ? "Present" : "Missing"}</strong>
            </div>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="public-how-it-works" aria-labelledby="how-it-works-heading">
        <span className="eyebrow-label">How it works</span>
        <h2 id="how-it-works-heading">One check before the clinic's existing handoff</h2>
        <div>
          <article><strong>1</strong><h3>Open the CDL case</h3><p>Use the case record staff already maintain.</p></article>
          <article><strong>2</strong><h3>Review missing items</h3><p>See what is ready and what needs attention.</p></article>
          <article><strong>3</strong><h3>Print the cover sheet</h3><p>Keep the current delivery process; no automatic sending.</p></article>
        </div>
      </section>

      <section id="staff-sign-in" className="login-panel public-sign-in-panel" aria-labelledby="staff-sign-in-heading">
        <div className="login-heading">
          <ShieldCheck size={28} aria-hidden="true" />
          <div>
            <h2 id="staff-sign-in-heading">Staff sign-in</h2>
            <p>
              {authMode === "oidc"
                ? "Use your clinic account"
                : devAuthEnabled
                  ? "Local dev access"
                  : "Synthetic staging token"}
            </p>
          </div>
        </div>
        {signOutStatus ? (
          <div role="status">
            <h2>You are signed out</h2>
            {signOutStatus === "provider-session-may-persist" ? (
              <p>Your identity provider may still have you signed in.</p>
            ) : null}
            {signOutStatus === "other-tabs-may-stay-signed-in" ? (
              <p>Sign-out could not be saved. Other tabs may still have you signed in.</p>
            ) : null}
          </div>
        ) : null}
        {authError ? <div className="error-banner">{authError}</div> : null}
        {authMode === "oidc" ? (
          <button className="primary-button" disabled={signOutStatus === "signing-out"} onClick={() => void onOidcSignIn()}>
            <LogIn size={18} /> Sign in
          </button>
        ) : (
          <>
            {tokenModeIsDev ? (
              <>
                <label>
                  User
                  <input value={userId} onChange={(event) => setUserId(event.target.value)} />
                </label>
                <label>
                  Role
                  <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                    <option value="caseproof_tester">CaseProof tester</option>
                    <option value="viewer">viewer</option>
                    <option value="operator">operator</option>
                    <option value="admin">admin</option>
                  </select>
                </label>
              </>
            ) : (
              <div className="auth-note">
                <span>Actor and role are configured on the backend.</span>
              </div>
            )}
            {!devAuthEnabled ? (
              <label>
                API token
                <input type="password" value={apiToken} onChange={(event) => setApiToken(event.target.value)} />
              </label>
            ) : null}
            <button
              className="primary-button"
              disabled={signOutStatus === "signing-out"}
              onClick={() =>
                (onSessionSubmit ?? login)({
                  userId: tokenModeIsDev ? userId : "server-configured",
                  role: tokenModeIsDev ? role : "viewer",
                  apiToken: apiToken || undefined,
                  authMode: tokenModeIsDev ? "dev" : "token",
                  backendVerified: false
                })
              }
            >
              <LogIn size={18} /> Enter dashboard
            </button>
          </>
        )}
        {lockedActions}
      </section>

      <footer className="public-footer">
        <span>Clinic Case Manager</span>
        <nav aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/security">Security</a>
        </nav>
      </footer>
    </main>
  );
}
