import { LogIn, ShieldCheck } from "lucide-react";
import type { SignOutStatus } from "../auth/AuthContext";

export function CaseProofTesterLoginPage({
  onSignIn,
  authError,
  available,
  signOutStatus
}: {
  onSignIn: () => Promise<void>;
  authError?: string | null;
  available: boolean;
  signOutStatus?: SignOutStatus | null;
}) {
  return (
    <main className="caseproof-tester-login">
      <section aria-labelledby="caseproof-tester-login-heading">
        <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
        <span className="eyebrow-label">Synthetic-only evaluation</span>
        <h1 id="caseproof-tester-login-heading">CaseProof evidence test</h1>
        <p>{available
          ? "Sign in with the invited test account to review four fictional dental packets. No clinic, patient, or real case data is available here."
          : "The isolated test host is online, but evaluator access has not been opened. No clinic, patient, or real case data is available here."}</p>
        <div className="caseproof-tester-login-boundary">
          <ShieldCheck size={20} aria-hidden="true" />
          <span>Committed synthetic fixture images are sent for AI review. No clinic data is uploaded or saved.</span>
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
        {available ? <button className="primary-button" type="button" disabled={signOutStatus === "signing-out"} onClick={() => void onSignIn()}>
          <LogIn size={18} aria-hidden="true" /> Sign in to the test
        </button> : <div className="caseproof-tester-login-closed" role="status">Evaluator access is closed</div>}
        <nav aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/security">Security</a>
        </nav>
      </section>
    </main>
  );
}
