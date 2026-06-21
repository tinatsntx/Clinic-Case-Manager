# CaseProof External Exchange And Send Gate Owner Review

Generated: 2026-06-20

Status: Review checklist only. This document does not approve external exchange, sends, lab acceptance, status events, missing-info sends, routes, UI, writes, public links, attachments, AI, production flags, pilot start, or PHI behavior.

## Required Owner Review Fields

Before a future runtime exchange or send path can move beyond planning, the owner review package must name:

- approving owner;
- source account scope;
- action class;
- destination lab scope;
- active-account authorization owner;
- verified-lab lookup owner;
- human-review owner;
- staff confirmation owner;
- delivery-channel owner;
- BAA/vendor posture owner;
- idempotency/retry owner;
- audit/log review owner;
- rollback owner;
- support owner;
- VA external-exchange policy owner, when any VA route is involved;
- PHI gate owner, if real case data is ever involved.

## Required Evidence

The future owner package must include metadata-only evidence that:

- active account scope and actor role are derived server-side;
- client-supplied account, lab, role, route, and send-approval fields are rejected;
- `seamless_exchange_candidate` is not send permission;
- packet completeness is not send permission;
- missing-info drafts remain `draft_only` until a separate staff confirmation;
- each send or exchange requires a current authenticated staff actor;
- no background, scheduled, bulk, retry, AI-triggered, lookup-triggered, route-triggered, or pilot-triggered autosend exists;
- lab acceptance or hold is a separate lab-side action, not office send approval;
- public links, attachments/photos, and AI remain behind their separate runtime gates;
- logs and audit events use only safe status and reason codes.

## Explicit Non-Approval

Standing implementation approval keeps the engineering loop moving, but it is not approval for real sends, external exchange, lab acceptance, status writes, delivery-channel integration, public/no-login links, attachments, AI/model calls, production flag enablement, pilot start, or PHI entry.

Do not treat this owner-review checklist as:

- send approval;
- lab exchange approval;
- lab acceptance approval;
- status-event approval;
- missing-info send approval;
- route or UI approval;
- write approval;
- public-link approval;
- attachment upload/storage approval;
- AI/model approval;
- production flag approval;
- PHI entry approval.
