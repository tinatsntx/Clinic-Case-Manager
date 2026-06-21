# CaseProof Limited Pilot Gate

Generated: 2026-06-20

Status: Pure gate only. This pure gate does not start a pilot, permit PHI entry, enable a production flag, register a route, create UI, write data, send cases, exchange with labs, issue public links, upload/store attachments, call AI, or change production configuration.

## Purpose

The gate answers one future planning question without creating a runtime pilot surface:

```text
Is this metadata-only CaseProof pilot plan complete enough to become an eligible draft for later owner review?
```

Even an `eligible_draft` result keeps every operational switch false:

```text
pilotStartAllowed: false
productionPhiEntryAllowed: false
writesAllowed: false
routeEnablementAllowed: false
featureFlagEnablementAllowed: false
labExchangeAllowed: false
publicLinkAllowed: false
attachmentStorageAllowed: false
aiRuntimeAllowed: false
sendAllowed: false
```

## Required Scope

An eligible draft must stay narrow:

- one pilot label;
- exactly one doctor-office account;
- exactly one CaseProof lab directory entry;
- one active lab connection;
- one verified CaseProof lab identity;
- exactly one route type;
- a one-case cap;
- non-synthetic scope;
- owner GO recorded as metadata;
- BAA/vendor posture confirmed;
- backup owner, log-review owner, rollback owner, and support owner assigned;
- role roster and MFA policy approved;
- PHI production resource gate passed;
- final smoke passed;
- final log review passed;
- fresh backup confirmed;
- all required kill criteria present.

The supported route-type labels are planning labels only:

- `read_only_web`;
- `manual_case_entry`;
- `iphone_backup_import`.

They are not route names, API paths, UI actions, flags, or permission grants.

The scope must reject VA/commercial mixing, demo/synthetic production routing, pending/revoked/blocked labs, client-supplied `accountId` or `labId` shortcut fields, and any claim that a `seamless_exchange_candidate` is send or production approval.

## Kill Criteria

The draft must include every stop trigger:

- owner pause;
- auth or role failure;
- cross-account access;
- PHI log or payload leak;
- backup or restore gap;
- unexpected write, send, or exchange;
- lab scope mismatch;
- AI or attachment runtime enabled unexpectedly.

Any missing criterion blocks the draft. The result still does not start or approve a pilot.

## Non-PHI Result Shape

The result contains only controlled status, one safe pilot label, one account ID, one lab entry ID, one route-type label, a one-case cap, false operational flags, required controls, kill criteria, and reason codes.

It must not contain patient identifiers, case notes, OCR text, images, files, URLs, tokens, credentialed values, prompts, model responses, attachment references, free-form PHI, or raw logs.

## What This Slice Does Not Implement

This slice does not add:

- `CASEPROOF_LIMITED_PILOT_ENABLED` config parsing;
- production preflight or PHI gate changes;
- backend routes;
- web routes, buttons, panels, or API client methods;
- iOS runtime behavior;
- database tables, migrations, persistence, audit rows, or retention jobs;
- feature flag enablement;
- PHI production resource changes;
- owner GO recording in runtime storage;
- client-supplied account or lab scope;
- role roster enforcement;
- MFA enforcement;
- backup or restore jobs;
- log scanning jobs;
- case writes;
- lab exchange, lab acceptance, status events, or sends;
- public/no-login links;
- file upload, download, preview, or storage;
- AI proxy calls, model calls, prompt construction, response parsing, or result storage;
- production PHI behavior.

## Next Gate

After this pure gate, any real pilot remains blocked until the missing runtime gates are implemented separately and the PHI owner go/no-go package is signed. Slice 88 adds verified-lab onboarding and live-lookup planning as a docs/static-only gate, without enabling pilot start, real lookup, onboarding, send, exchange, or PHI behavior. The next safe implementation slice should continue with external exchange and send gate planning without enabling autosend or lab acceptance.
