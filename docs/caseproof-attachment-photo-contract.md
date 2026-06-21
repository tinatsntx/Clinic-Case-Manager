# CaseProof Attachment/Photo Contract

Generated: 2026-06-20

Status: Pure contract only. This pure contract does not upload, download, persist, render, preview, transform, scan, store, or expose any attachment or photo. No route, web client, UI, config flag, migration, storage implementation, file reader, multipart parser, byte handler, public access, send path, lab exchange, production enablement, AI/model call, or PHI behavior is implemented.

## Purpose

The contract answers one future planning question without creating an attachment surface:

```text
Could this CaseProof packet requirement become eligible for future attachment/photo intake after later runtime gates exist?
```

The answer is advisory only. Even an `eligible_draft` result keeps every operational switch false:

```text
uploadAllowed: false
downloadAllowed: false
storageAllowed: false
previewAllowed: false
persistenceAllowed: false
publicAccessEnabled: false
aiProcessingAllowed: false
```

## Allowed Evidence

The contract recognizes only requirement-template evidence kinds that already exist as CaseProof packet expectations:

- `photo_expected`
- `scan_or_impression_expected`
- `document_expected`

The evaluator also requires the requested requirement key to match that evidence kind in the existing CaseProof requirement templates. It does not accept arbitrary file labels, patient labels, original filenames, object keys, URLs, hashes, captions, notes, OCR text, or payload metadata.

## Eligibility Inputs

The pure evaluator accepts only:

- a boolean planning input indicating attachment/photo behavior is enabled for this evaluation;
- a boolean planning input indicating standing permission has already been recorded for attachment/photo behavior;
- an already-validated account scope;
- a minimized packet scope containing packet ID, source account ID, target lab ID, and routing mode;
- one allowlisted evidence kind;
- one allowlisted requirement key;
- a maximum future size cap in bytes;
- a future retention window in days.

These inputs are plain values for contract tests. They are not config flags, route parameters, form fields, URL state, persisted records, generated storage keys, uploaded files, credentialed URLs, or web client arguments.

## Required Controls

An eligible draft must still carry the controls a future implementation must satisfy:

- max size cap;
- allowlisted evidence kind;
- EXIF stripping before intake;
- malware scanning before acceptance;
- encrypted storage requirement;
- retention window requirement;
- authenticated download only;
- no public URLs;
- metadata-only audit;
- no PHI in metadata;
- staff review before use;
- BAA storage posture.

The current slice proves those controls as reason codes only. It does not create enforcement middleware, headers, audit rows, file parsing, malware scanning, encryption, storage, deletion, retention jobs, download routes, previews, thumbnails, or web display behavior.

## Fail-Closed Rules

The evaluator returns `disabled_not_available` unless the pure planning input marks attachments enabled. It returns `blocked` for:

- missing standing permission;
- invalid account scope;
- account kinds that are not source case accounts;
- invalid packet scope;
- source-account mismatch between account scope and packet scope;
- unsupported evidence kind;
- invalid requirement key;
- requirement keys that are not attachment/photo evidence in the existing templates;
- missing or out-of-range size caps;
- missing or out-of-range retention windows.

All blocked and disabled results keep upload, download, storage, preview, persistence, public access, and AI processing false.

## Non-PHI Result Shape

The result contains only controlled status, evidence kind, requirement key, future size/retention caps, boolean safety flags, required controls, and reason codes. It must not contain:

- file names;
- paths;
- URLs;
- public or signed links;
- storage/object keys;
- hashes or content addresses;
- uploaded bytes;
- base64 strings;
- thumbnails or previews;
- captions, notes, OCR, AI output, or free text;
- patient identifiers beyond already-safe synthetic IDs in the caller-owned packet scope;
- contact details or raw request/response payloads.

## What This Slice Does Not Implement

This slice does not add:

- `CASEPROOF_ATTACHMENTS_ENABLED` config parsing;
- production preflight or PHI gate changes;
- backend routes;
- web routes, links, buttons, previews, thumbnails, or API client methods;
- database tables, migrations, persistence, or retention jobs;
- file upload, download, multipart parsing, byte handling, or file-system access;
- storage keys, object storage, Postgres byte storage, signed URLs, or public URLs;
- EXIF stripping, malware scanning, encryption, or thumbnail generation;
- audit rows;
- email, SMS, portal messaging, or automatic send behavior;
- lab exchange, lab acceptance, or status events;
- AI/model calls;
- production flag enablement;
- PHI behavior.

## Next Gate

The AI runtime gate after this pure contract is implemented separately as a pure non-invocation gate. The next standing-approved runtime gate is the Limited pilot gate. Actual attachment/photo upload, download, storage, preview, scan, transform, retention, or PHI handling remains a later runtime implementation gate and must add disabled/default-false behavior, route manifest proof, PHI-gate proof, no-cache/no-index download posture, auth/account authorization proof, audit/retention proof, BAA/vendor posture, and PHI-safe tests before any attachment behavior exists.
