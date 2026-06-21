# CaseProof External Exchange Request Body Runtime Non-Adoption

Generated: 2026-06-21
Updated: 2026-06-21

Status: Historical runtime non-adoption proof. Slice 99 proved the route did not parse request bodies at that time. Slice 104 supersedes this no-parser posture with a single route-local parser-proof consumer for enabled synthetic POST bodies only.

## Purpose

This historical guard records the pre-parser boundary: valid contract-shaped POST bodies were rejected before account lookup and without echoing body identifiers. That evidence remains useful because the Slice 104 parser proof preserves the same disabled-before-parse, no-echo, no-write, no-send, and no-PHI guarantees while allowing one route-local parser proof.

## Current Boundary After Slice 104

The runtime route now:

- still returns disabled `404 not_found` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`;
- has a single route-local parser-proof consumer in `sync-backend/src/routes/caseProofExternalExchange.ts`;
- evaluates valid contract-shaped POST bodies only after auth, operator-or-stricter role, no query metadata, exactly one active membership, and allowed route policy;
- returns only a sanitized parser summary without echoing body identifiers;
- does not define route body schemas, content-type parser hooks, `preValidation`, `preHandler`, or `JSON.parse`;
- does not persist drafts;
- does not dispatch sends;
- does not exchange cases with labs;
- does not write status events;
- does not accept or hold lab cases;
- does not issue public links;
- does not upload or store attachments;
- does not call AI;
- does not enable production flags;
- does not create PHI behavior.

## What This Guard Still Forbids

The parser proof adds no route consumer, API client, UI, account switching, auth integration change, migration, draft table, exchange table, status-event table, queue job, write/upsert/seed/audit row, delivery integration, public/no-login link, file storage, AI/model call, production flag enablement, pilot start, or PHI behavior.
