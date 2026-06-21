# CaseProof External Exchange Request Body Parser Readiness Owner Review

Generated: 2026-06-21

Status: Review checklist only. This is not an idle owner-wait gate and does not approve parser runtime adoption.

## Review Question

Does the parser-readiness guard describe enough evidence for a later slice to safely consider request-body parsing without bundling draft persistence, dispatch, exchange, writes, public links, attachments, AI, production flag enablement, or PHI behavior?

## Checklist

- Disabled routes must still return `404` before auth and body parsing.
- Current runtime must remain no-parser until a separate parser slice lands.
- Valid contract-shaped POST bodies must stay rejected before account lookup until that parser slice explicitly changes the behavior.
- The parser slice must be limited to the three POST draft route candidates.
- GET draft-read must remain no-body.
- Server-derived account scope and exactly one active membership must remain prerequisites.
- Client-supplied account, actor, role, membership, lab, linked account, patient, delivery, public-link, attachment, AI, write, dispatch, status-event, lab-acceptance, and PHI fields must fail closed.
- Responses and errors must not echo body identifiers or raw body content.
- Parser results must keep draft persistence, send dispatch, lab exchange, status-event writes, lab-acceptance writes, public links, attachment storage, AI runtime, writes, production flag enablement, and production PHI entry false unless a later tracked gate separately changes scope.
- No route consumer, API client, UI, migration, queue, delivery integration, public/no-login link, upload/storage path, AI/model call, pilot start, write path, or PHI behavior may be bundled into the parser slice.

## Non-Approval

This checklist does not approve:

- reading `request.body`;
- adding `preValidation`, `preHandler`, content-type parsers, or `JSON.parse`;
- importing the pure request-body contract into runtime routes;
- persisting drafts;
- dispatching sends;
- exchanging cases with labs;
- writing status events;
- accepting or holding lab cases;
- issuing public links;
- uploading or storing attachments;
- calling AI;
- enabling production flags;
- creating PHI behavior.
