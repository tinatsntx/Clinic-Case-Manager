import { ShieldCheck } from "lucide-react";

export type PublicPolicyKind = "privacy" | "terms" | "security";

const policyContent: Record<PublicPolicyKind, {
  title: string;
  summary: string;
  sections: readonly { heading: string; body: string }[];
}> = {
  privacy: {
    title: "Privacy notice",
    summary: "Draft template for owner and legal review. It does not replace a signed privacy or HIPAA agreement.",
    sections: [
      {
        heading: "What the service stores",
        body: "Clinic Case Manager stores the case, patient-display, provider, schedule, and operational fields that authorized clinic staff enter or sync. CaseProof packet readiness reads those existing fields and returns checklist metadata."
      },
      {
        heading: "What CaseProof does not do today",
        body: "CaseProof does not send cases to labs, create public submission links, or accept uploads. Its AI evidence trial is restricted to committed fictional images; real patient-case AI remains closed."
      },
      {
        heading: "Optional case-slip scan fill",
        body: "Adding a case-slip photo creates a local reference preview and does not save the photo with the case. When scan fill is enabled, choosing Scan & fill with AI sends that photo and current form values through the clinic server to OpenAI for extraction. Review the returned fields before saving and follow your organization's approved information-handling policy."
      },
      {
        heading: "Access and retention",
        body: "Access is limited to authenticated staff configured by the owner. Retention, deletion, and data-export requests must be handled under the clinic's operating policy and any signed agreements."
      },
      {
        heading: "Questions",
        body: "Contact the Clinic Case Manager owner before entering sensitive information if your organization has not completed its privacy and service review."
      }
    ]
  },
  terms: {
    title: "Terms of service",
    summary: "Draft template for owner and legal review. No commercial or clinical promise is made by this draft.",
    sections: [
      {
        heading: "Authorized use",
        body: "The service is for authorized clinic staff and approved synthetic evaluators. Users must follow their organization's privacy, security, and patient-information policies."
      },
      {
        heading: "Operational aid, not clinical judgment",
        body: "Case tracking and packet-readiness checklists support workflow. They do not diagnose, prescribe, approve treatment, or replace a clinician's or laboratory professional's review."
      },
      {
        heading: "No automatic handoff",
        body: "A readiness result does not send, release, approve, or deliver a case. Staff remain responsible for reviewing the packet and using the clinic's approved handoff process."
      },
      {
        heading: "Service changes",
        body: "Features may be disabled while they are being evaluated. Commercial pricing, support commitments, and service levels require a separate owner-approved agreement."
      }
    ]
  },
  security: {
    title: "Security at a glance",
    summary: "An honest description of current controls and known gaps. This page does not claim a certification or HIPAA compliance.",
    sections: [
      {
        heading: "Current controls",
        body: "The backend verifies staff identity and role before protected routes. Risky CaseProof capabilities are disabled by default, account boundaries are server-derived, and the synthetic trial is structurally separated from real data."
      },
      {
        heading: "Data minimization",
        body: "Operational packet readiness remains minimized. The separate synthetic AI trial returns bounded findings for committed fictional images only; it does not expose patient identifiers, real photos, OCR text, or raw model output."
      },
      {
        heading: "Known gaps before a broader pilot",
        body: "The application does not yet provide field-level encryption for stored case fields, and its audit trail does not yet record every read of sensitive data. Those items require an owner security and legal decision before broader real-data exchange."
      },
      {
        heading: "Report an issue",
        body: "Stop using the affected workflow and contact the Clinic Case Manager owner. Do not include patient information, credentials, or access tokens in the report."
      }
    ]
  }
};

export function PublicPolicyPage({ kind }: { kind: PublicPolicyKind }) {
  const content = policyContent[kind];
  return (
    <main className="public-policy-page">
      <header className="public-header">
        <a className="login-heading public-brand-link" href="/">
          <img className="brand-logo" src="/ccm-logo.png" alt="" aria-hidden="true" />
          <span>
            <strong>Clinic Case Manager</strong>
            <small>CaseProof</small>
          </span>
        </a>
        <a href="/">Back to product</a>
      </header>
      <article className="public-policy-content">
        <header>
          <ShieldCheck size={30} aria-hidden="true" />
          <span className="eyebrow-label">Template — owner/legal review required</span>
          <h1>{content.title}</h1>
          <p>{content.summary}</p>
          <small>Last updated July 26, 2026</small>
        </header>
        {content.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            <p>{section.body}</p>
          </section>
        ))}
      </article>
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
