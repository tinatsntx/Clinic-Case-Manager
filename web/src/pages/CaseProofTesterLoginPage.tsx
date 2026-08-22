import { LogIn, ShieldCheck } from "lucide-react";

export function CaseProofTesterLoginPage({
  onSignIn,
  authError
}: {
  onSignIn: () => Promise<void>;
  authError?: string | null;
}) {
  return (
    <main className="caseproof-tester-login">
      <section aria-labelledby="caseproof-tester-login-heading">
        <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
        <span className="eyebrow-label">Synthetic-only evaluation</span>
        <h1 id="caseproof-tester-login-heading">CaseProof evidence test</h1>
        <p>
          Sign in with the invited test account to review four fictional dental packets. No clinic,
          patient, or real case data is available here.
        </p>
        <div className="caseproof-tester-login-boundary">
          <ShieldCheck size={20} aria-hidden="true" />
          <span>Fixture images only. Human review required. Nothing is sent or saved.</span>
        </div>
        {authError ? <div className="error-banner">{authError}</div> : null}
        <button className="primary-button" type="button" onClick={() => void onSignIn()}>
          <LogIn size={18} aria-hidden="true" /> Sign in to the test
        </button>
        <nav aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/security">Security</a>
        </nav>
      </section>
    </main>
  );
}
