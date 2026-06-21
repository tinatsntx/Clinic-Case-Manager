# CaseProof Limited Pilot Owner Review

Generated: 2026-06-20

Status: Review checklist only. This document does not approve PHI entry, start a pilot, enable a feature flag, create a route, create UI, write data, send cases, exchange with labs, upload/store attachments, issue public links, call AI, or change production configuration.

## Required Owner Review Fields

Before any future CaseProof limited pilot can move beyond a pure draft, the owner review package must name:

- approving owner;
- pilot label;
- one doctor-office account;
- one verified active CaseProof lab;
- one route type;
- one-case cap;
- BAA/vendor posture owner;
- backup owner;
- log review owner;
- rollback owner;
- support owner;
- role roster approver;
- MFA policy approver;
- final smoke evidence owner;
- final PHI production resource-gate evidence owner;
- fresh backup/snapshot evidence owner.

## Kill Criteria

The owner review must include every kill criterion from `caseProofLimitedPilotGate`:

- owner pause;
- auth or role failure;
- cross-account access;
- PHI log or payload leak;
- backup or restore gap;
- unexpected write, send, or exchange;
- lab scope mismatch;
- AI or attachment runtime enabled unexpectedly.

## Explicit Non-Approval

Standing implementation approval keeps the engineering loop moving, but it is not PHI owner GO. A future runtime pilot must still pass the signed PHI go/no-go package, production resource gate, backup/restore/log evidence, role/MFA review, support/rollback ownership, and scope review before real PHI entry.

Do not treat this owner-review checklist as:

- production flag approval;
- PHI entry approval;
- lab exchange approval;
- public/no-login link approval;
- attachment upload/storage approval;
- AI/model approval;
- route or UI approval;
- write/send approval.
