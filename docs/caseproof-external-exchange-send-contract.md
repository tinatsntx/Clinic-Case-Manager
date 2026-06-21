# CaseProof External Exchange And Send Contract

Generated: 2026-06-20

Status: Pure non-dispatch contract only. This contract does not dispatch sends, exchange cases with labs, record status events, accept or hold cases, register routes, create UI, write data, enable production flags, issue public links, upload/store attachments, call AI, start a pilot, or create PHI behavior.

## Purpose

The contract answers one future planning question without creating a send surface:

```text
Is this already-human-reviewed CaseProof action complete enough to become an eligible non-dispatch draft?
```

Even an `eligible_draft` result keeps every operational switch false:

```text
sendDispatchAllowed: false
labExchangeAllowed: false
statusEventWriteAllowed: false
labAcceptanceWriteAllowed: false
writesAllowed: false
routeEnablementAllowed: false
featureFlagEnablementAllowed: false
publicLinkAllowed: false
attachmentStorageAllowed: false
aiRuntimeAllowed: false
productionPhiEntryAllowed: false
```

## Supported Action Classes

The controlled planning labels are:

- `caseproof_packet_submission`;
- `caseproof_missing_info_request`;
- `caseproof_status_event`;
- `caseproof_lab_accept_hold_response`;
- `unmanaged_manual_packet_handoff`;
- `unmanaged_missing_info_request`;
- `in_house_status_handoff`.

They are not route names, API paths, UI actions, job names, queue topics, delivery instructions, permission grants, or production approvals.

## Required Controls

An eligible draft must require:

- server-derived active account scope;
- account authorization;
- minimized verified-lab lookup posture before CaseProof exchange;
- current routing decision;
- minimized packet-review posture;
- human review;
- explicit staff confirmation;
- delivery-channel allowlist;
- idempotency posture;
- metadata-only audit;
- no autosend;
- separate public-link gate;
- separate attachment/photo gate;
- separate AI runtime gate;
- disabled-by-default runtime posture.

The contract keeps `seamless_exchange_candidate` advisory. It is not send permission, lab acceptance, status-event permission, or production approval.

## Required Inputs

The evaluator accepts strict, already-minimized planning inputs:

- active account scope;
- controlled action class;
- controlled delivery channel;
- current routing decision;
- packet-review posture with packet ID, source account ID, target lab ID, review status, missing-info draft state, and review booleans;
- verified-lab lookup posture for CaseProof exchange actions, with selected entry ID, source account ID, target lab ID, linked CaseProof account ID, connection status, verification status, safe reason codes, and false lookup/exchange/send approvals;
- standing permission boolean;
- human review confirmation boolean;
- staff confirmation boolean;
- idempotency key;
- VA external-exchange owner-policy boolean.

It does not accept raw lab-directory rows, case packet bodies, patient data, notes, OCR, delivery payloads, public-link tokens, attachment references, AI prompts, model responses, or free-form PHI.

## Fail-Closed Rules

The evaluator returns disabled or blocked for:

- disabled exchange/send planning input;
- missing standing permission;
- invalid request shape;
- invalid account scope;
- unsupported source account kind;
- account-scope mismatch;
- invalid packet-review posture;
- packet-review scope mismatch;
- packet review not ready for the requested action class;
- invalid verified-lab lookup posture;
- verified lab lookup not found, inactive, unverified, scope-mismatched, or missing linked CaseProof account;
- invalid routing decision;
- invalid action class;
- invalid delivery channel;
- missing human review confirmation;
- missing staff confirmation;
- missing idempotency key;
- VA external exchange without owner policy approval;
- CaseProof actions without CaseProof route posture;
- missing `seamless_exchange_candidate` where structured exchange is required;
- unmanaged actions without manual-packet route posture;
- in-house actions outside in-house route posture;
- missing-info actions without a draft;
- any attempt to treat lab acceptance as office send approval.

## Non-PHI Result Shape

The result contains only:

- status;
- action class;
- source account ID;
- target lab ID;
- delivery-channel label;
- false operational switches;
- required controls;
- safe reason codes.

It does not contain patient identifiers, case notes, OCR text, images, files, attachment names, credentialed URLs, public URLs, public-link tokens, prompt text, model responses, raw delivery payloads, raw lab responses, or free-form PHI.

## What This Slice Does Not Implement

This slice adds only disabled `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` config parsing, `.env.example` documentation, and required-false production preflight/PHI gate checks. It does not add:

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

Slice 92 documents route-manifest and disabled-route expectations as docs/static guard only. Any later runtime implementation must keep `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false` in production/PHI gates until a separate reviewed slice proves route implementation behavior, account-scoped authorization, no-autosend, metadata-only audit, idempotency, retry safety, rollback, and owner review before any real exchange or send exists.
