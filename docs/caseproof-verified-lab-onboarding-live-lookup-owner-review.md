# CaseProof Verified Lab Onboarding And Live Lookup Owner Review

Generated: 2026-06-20

Status: Review checklist only. This document does not approve live lookup, lab onboarding, lab verification, routes, UI, writes, sends, lab exchange, public links, attachments, AI, production flags, pilot start, or PHI behavior.

## Required Owner Review Fields

Before a future runtime verified-lab lookup or onboarding path can move beyond planning, the owner review package must name:

- approving owner;
- doctor-office account scope;
- active membership policy owner;
- verified CaseProof lab account owner;
- lab-directory row owner;
- connection-state owner;
- verification-state owner;
- duplicate/ambiguity failure owner;
- VA external-exchange policy owner, when any VA route is involved;
- rollback owner;
- support owner;
- audit/log review owner;
- production flag owner, if a later flag is proposed;
- PHI gate owner, if real case data is ever involved.

## Required Evidence

The future owner package must include metadata-only evidence that:

- active account scope is derived server-side;
- duplicate or ambiguous active memberships fail closed;
- client-supplied account or lab boundary fields are rejected;
- the lab row is active, not deleted, and created by the active source account;
- the CaseProof lab is verified and linked to one dental-lab account in good standing;
- pending, revoked, inactive, blocked, unmanaged, in-house, synthetic, and foreign-created rows fail closed;
- display name is not identity;
- `seamless_exchange_candidate` is not send permission, lab acceptance, or production approval;
- logs and audit events use only safe status and reason codes.

## Explicit Non-Approval

Standing implementation approval keeps the engineering loop moving, but it is not approval for real lab onboarding, live verification, PHI entry, lab exchange, sends, public/no-login links, attachments, AI, production flag enablement, or pilot start.

Do not treat this owner-review checklist as:

- lab onboarding approval;
- live lookup approval;
- production flag approval;
- PHI entry approval;
- send approval;
- lab acceptance approval;
- public-link approval;
- attachment upload/storage approval;
- AI/model approval;
- route or UI approval;
- write approval.
