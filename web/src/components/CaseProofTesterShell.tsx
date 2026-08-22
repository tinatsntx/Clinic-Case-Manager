import { LogOut, ShieldCheck } from "lucide-react";

export function CaseProofTesterShell({
  children,
  identity,
  onSignOut,
  onOpenPrivacy,
  onOpenTerms,
  onOpenSecurity
}: {
  children: React.ReactNode;
  identity: string;
  onSignOut: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenSecurity: () => void;
}) {
  return (
    <div className="caseproof-tester-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="caseproof-tester-header">
        <div className="caseproof-tester-brand">
          <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
          <span>
            <strong>CaseProof</strong>
            <small>Synthetic evidence test</small>
          </span>
        </div>
        <div className="caseproof-tester-session" role="status">
          <span><ShieldCheck size={17} aria-hidden="true" /> Synthetic only</span>
          <small>{identity}</small>
        </div>
        <button type="button" onClick={onSignOut}><LogOut size={17} /> Sign out</button>
      </header>
      <main id="main-content" className="caseproof-tester-main" tabIndex={-1}>{children}</main>
      <footer className="caseproof-tester-footer">
        <span>No clinic, patient, or case records are available in this session.</span>
        <nav aria-label="Legal">
          <button type="button" onClick={onOpenPrivacy}>Privacy</button>
          <button type="button" onClick={onOpenTerms}>Terms</button>
          <button type="button" onClick={onOpenSecurity}>Security</button>
        </nav>
      </footer>
    </div>
  );
}
