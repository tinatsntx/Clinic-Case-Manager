# CaseProof AI Runtime Gate

Generated: 2026-06-20

Status: Pure gate only. This pure gate does not call a model, relay a prompt, persist an AI result, store a prompt or response, register a route, render UI, or accept sensitive payloads. No backend route, web client, iOS runtime behavior, config flag, migration, provider integration, AI proxy call, prompt construction, OCR execution, file upload, storage, external sharing, production enablement, or PHI behavior is implemented.

## Purpose

The gate answers one future planning question without creating an AI runtime surface:

```text
Could this metadata-only CaseProof AI review manifest become eligible for a later runtime AI review after all runtime controls exist?
```

The answer is advisory only. Even an `eligible_draft` result keeps every operational switch false:

```text
modelInvocationAllowed: false
routeAllowed: false
promptStorageAllowed: false
responseStorageAllowed: false
resultPersistenceAllowed: false
externalAiAllowed: false
autonomousApprovalAllowed: false
caseDecisionAllowed: false
sensitivePayloadAccepted: false
```

## Relationship To Existing AI Work

This is a CaseProof platform gate, not the existing CDL scan/extraction relay.

The current app already has separately gated AI/OCR surfaces for CDL extraction, including backend relay code, ai-proxy code, and iOS/web scan flows. This slice does not touch those files, endpoints, deploy configs, environment variables, prompts, proxy behavior, or production settings.

The pure gate builds on the existing metadata-only `aiCasePacketReview` contract. That contract can validate manifests and evaluate controlled observations, but it already forbids payloads and requires human review. This gate adds the later-runtime posture checklist: no model invocation yet, no route yet, no prompt/response storage, metadata-only audit, upstream-error redaction, short retention, and no autonomous or clinical decisions.

## Eligibility Inputs

The pure evaluator accepts only:

- a boolean planning input indicating AI runtime is enabled for this evaluation;
- a boolean planning input indicating standing permission has already been recorded for AI runtime behavior;
- an existing metadata-only AI case-review manifest;
- a short retention window in days;
- the `metadata_only` redaction mode.

These inputs are plain values for contract tests. They are not config flags, route parameters, prompt text, model names, provider settings, uploaded files, OCR text, image payloads, storage references, persisted records, or web client arguments.

## Required Controls

An eligible draft must still carry the controls a future implementation must satisfy:

- metadata-only manifest;
- payload minimization;
- no raw prompt storage;
- no raw response storage;
- no result persistence;
- no model invocation;
- upstream error redaction;
- metadata-only audit;
- human review required;
- retention window required;
- sensitive payload forbidden;
- disabled by default.

The current slice proves those controls as reason codes only. It does not create route middleware, prompt builders, model clients, provider calls, audit rows, result tables, retention jobs, web displays, logging changes, or production gates.

## Fail-Closed Rules

The evaluator returns `disabled_not_available` unless the pure planning input marks AI runtime enabled. It returns `blocked` for:

- missing standing permission;
- unexpected input keys;
- invalid metadata-only manifests;
- payload-bearing manifests;
- missing or invalid redaction mode;
- missing or out-of-range retention window.

All blocked and disabled results keep model invocation, routes, prompt storage, response storage, result persistence, external AI, autonomous approval, case decision, and sensitive payload acceptance false.

## Non-PHI Result Shape

The result contains only controlled status, manifest ID, review context, template key, redaction mode, retention days, boolean safety flags, required controls, and reason codes. It must not contain:

- prompt text;
- raw model output;
- OCR text;
- extracted patient details;
- images, files, bytes, or base64 strings;
- storage references, URLs, or credentialed values;
- provider request/response payloads;
- free-form explanations;
- diagnosis, treatment-plan, or clinical acceptability claims.

## What This Slice Does Not Implement

This slice does not add:

- `CASEPROOF_AI_RUNTIME_ENABLED` config parsing;
- production preflight or PHI gate changes;
- backend routes;
- web routes, buttons, panels, or API client methods;
- iOS runtime behavior;
- database tables, migrations, persistence, or retention jobs;
- AI proxy calls;
- model/provider configuration;
- prompt construction;
- raw prompt, raw response, or AI result storage;
- OCR execution;
- file upload, download, preview, or storage;
- audit rows;
- email, SMS, portal messaging, or automatic send behavior;
- lab exchange, lab acceptance, or status events;
- production flag enablement;
- PHI behavior.

## Next Gate

The next standing-approved runtime gate after this pure contract is the Limited pilot gate. Actual CaseProof AI model calls, prompt relays, response parsing, result persistence, UI display, runtime routes, production flags, or PHI handling remain later runtime implementation gates and must add disabled/default-false behavior, route manifest proof, PHI-gate proof, retention proof, redaction/logging proof, upstream-error proof, BAA/vendor posture, human-review proof, and PHI-safe tests before any CaseProof AI runtime exists.
