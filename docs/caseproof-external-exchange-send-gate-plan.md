# CaseProof External Exchange And Send Gate Plan

Generated: 2026-06-20

Status: Planning gate only. This document does not exchange cases with labs, send messages, create status events, accept cases, register routes, create UI, write data, change auth, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior.

## Purpose

Before any CaseProof workflow can send a packet, request missing information, or exchange structured status with a lab, the platform needs a separate external exchange and send gate. This planning slice defines the required proof without adding a dispatcher.

The future gate must answer one metadata-only question:

```text
Can this human-reviewed CaseProof action be prepared for a later explicitly confirmed external exchange or send?
```

An eligible answer would still be a draft posture. It would not send a case, email, text, portal message, public link, attachment, AI result, lab acceptance, hold, status update, production approval, pilot start, or PHI payload.

## Allowed Future Action Classes

The future gate may only plan these action classes after their prerequisite gates exist:

- CaseProof-to-CaseProof case packet submission;
- CaseProof lab missing-info request;
- CaseProof lab status event;
- CaseProof lab accept or hold response;
- unmanaged-lab manual packet handoff;
- unmanaged-lab missing-info request handoff;
- in-house lab internal status handoff.

These labels are planning labels only. They are not API route names, UI actions, feature flags, job names, queue topics, permission grants, or delivery instructions.

## Required Prerequisites

A future implementation must prove all applicable prerequisites before it can prepare an external exchange or send:

- server-derived active account scope;
- account-scoped authorization for the actor and action class;
- verified-lab onboarding/live-lookup gate for CaseProof lab exchange;
- current `seamless_exchange_candidate` routing decision for structured CaseProof exchange;
- manual-packet routing decision for unmanaged-lab handoff;
- packet review result that is human-reviewed and not autonomous;
- missing-info draft in `draft_only` state before any request is sent;
- explicit staff confirmation for each send or exchange;
- exactly one destination lab or internal lab;
- delivery channel allowlist;
- owner-approved VA external-exchange policy when the source account is a VA clinic;
- BAA/vendor posture for any external processor;
- metadata-only audit policy;
- idempotency and retry policy;
- rollback and support owner;
- kill criteria for accidental write, send, exchange, public access, attachment storage, AI call, or PHI leak.

`seamless_exchange_candidate` is not send permission. A complete packet is not send permission. A missing-info draft is not send permission. A lab-directory verified status is not send permission. A public-link eligibility result is not send permission.

## No-Autosend Rules

A future runtime gate must fail closed unless a current authenticated staff actor explicitly confirms the exact action. It must not allow:

- background automatic sends;
- scheduled sends;
- retry sends without reviewed state;
- bulk sends;
- implicit send after packet review;
- implicit send after AI review;
- implicit send after lab lookup;
- implicit send after route decision;
- implicit send from a public-link draft;
- implicit send from an attachment upload;
- implicit send from a pilot eligibility result.

Every future send or exchange must record metadata-safe confirmation and delivery state without storing raw notes, OCR text, image/file bytes, credentialed URLs, public URLs, prompts, model responses, or free-form PHI.

## Fail-Closed Rules

A future external exchange/send gate must block:

- missing authenticated actor;
- missing or ambiguous active account;
- client-supplied account, lab, actor, role, route, or send-approval boundary fields;
- unverified, inactive, blocked, pending, revoked, unmanaged, in-house, deleted, synthetic, or foreign-created lab rows when structured CaseProof exchange is requested;
- unmanaged or in-house destinations when structured CaseProof exchange is requested;
- CaseProof destinations when unmanaged public-link behavior is requested;
- VA external exchange without separate owner/legal approval;
- missing human review;
- missing explicit staff confirmation;
- missing delivery-channel allowlist;
- missing BAA/vendor posture for an external processor;
- missing idempotency key;
- stale packet, lab, route, or review version;
- public link use without a separate public-link runtime gate;
- attachment or photo use without a separate attachment/photo runtime gate;
- AI/model use without a separate AI runtime gate;
- any attempt to treat lab acceptance as office send approval or office send as lab acceptance.

Blocked results should use safe reason codes only.

## Non-PHI Result Shape

A future planning result should contain only:

- status;
- action class;
- source account ID for backend audit only;
- selected lab-directory entry ID;
- linked CaseProof lab account ID for backend policy only;
- route decision status;
- human-review status;
- delivery-channel label;
- idempotency posture;
- false operational approvals;
- safe reason codes.

It must not contain patient identifiers, case notes, OCR text, images, files, attachment names, credentialed URLs, public URLs, public-link tokens, prompt text, model responses, raw delivery payloads, raw lab responses, or free-form PHI.

## What This Slice Does Not Implement

This plan and the later disabled flag scaffold do not add:

- backend routes;
- route registration;
- API client methods;
- web UI;
- iOS runtime behavior;
- account switching;
- auth or role enforcement changes;
- database migrations;
- exchange tables;
- status-event tables;
- queue jobs;
- writes, upserts, seeds, or audit rows;
- delivery-channel integrations;
- email, SMS, portal, webhook, or EDI sends;
- lab acceptance or hold writes;
- missing-info sends;
- automatic retry behavior;
- public/no-login links;
- file upload, download, preview, or storage;
- AI/model calls;
- production flag enablement;
- pilot start;
- production PHI behavior.

## Next Gate

Slice 90 implements the pure external exchange/send non-dispatch contract. Slice 91 implements the disabled `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` config/preflight/PHI-gate scaffold. The next safe implementation candidate is external exchange/send route-manifest and disabled-route planning; that future slice must still keep every dispatch, write, route registration, send, exchange, lab acceptance, public access, attachment, AI, production flag enablement, pilot, and PHI switch false.
