# Bounded Continuous Improvement Contract

## Status

This is the authoritative contract for the approved bounded continuous improvement system across the iPhone app, Clinic Case Manager web, and CaseProof. It is an implementation direction, not evidence that the system is deployed, collecting live data, or validated by an outside lab.

M1 Capture-to-Vision engineering is versioned and locally green, but remains open until a live provider/browser proof and narration-free use by Tina plus an unfamiliar tester are complete. Local mocks, scripted rehearsal, and CI do not satisfy that gate. Hosted admission remains deferred. Improvement backend defaults stay closed: every blueprint, Compose file, and `.env.example` keeps `IMPROVEMENT_SYSTEM_ENABLED=false`. The one exception is the owner-authorized PHI production switch-on recorded under "PHI Production Switch-On Authorization" below.

## ImprovementEventEnvelopeV1

The wire schema identifier is `ccm.improvementEvent.v1`. A client event contains only the following fields:

- Required: `eventId` (UUID), `workflowRunId` (random non-identifying token), `occurredAt` (UTC timestamp), `appSurface`, `workflow`, `stage`, `eventType`, `appVersion`, `buildVersion`, and `configurationVersion`.
- Optional: `fieldKey`, `disposition`, `confidenceBand`, `outcomeCode`, `errorCode`, `count`, `durationBucket`, `promptVersion`, `parserVersion`, `modelLabel`, and `evaluatorVersion`.

Every field is an exact allowlist with bounded length and enum values. Unknown keys, duplicate event IDs, malformed versions, invalid timestamps, out-of-range counts, and unbounded strings are rejected. The client never supplies account scope, role class, actor identity, device identity, cohort identity, or a patient/case identity. The authenticated backend derives account scope and coarse role class from verified authentication and fails closed when active membership is missing, duplicated, contradictory, or ambiguous.

The contract prohibits account IDs supplied by clients, actor names, email addresses, patient or case identifiers, images, OCR, Rx contents, notes, free text, raw field values, raw AI responses, prompts, arbitrary URLs, claim codes, tokens, screenshots, traces, and arbitrary JSON. Human-readable audit logs remain separate from improvement events. No event may be used to reconstruct a person, case, image, or clinical record.

## Collection And Storage

The iPhone is the first working surface. Events are collected by allowlisted import, parser, AI-suggestion, human-correction, sync, case-status, rework, and lab-task outcomes. The protected Application Support outbox uses atomic writes and serial access, supports idempotent replay, expires events after 90 days, and is bounded at 10,000 events or 5 MB, whichever is reached first. Corrupt queues fail closed and recover without unbounded growth.

Collection is default-on with a visible opt-out. Opting out stops new collection and removes unsent events. Upload is manual or queued only after exact verified account scope; when scope is unavailable or ambiguous, events stay local. Failed uploads do not discard events. The server deduplicates by event ID and never accepts client-supplied account scope.

The backend retains immutable account-scoped events for 90 days and daily aggregate metrics for 13 months. Evaluation datasets and receipts, workflow configurations, candidate hypotheses, comparison results, releases, canary assignments, and rollback records are versioned and access-controlled. Improvement views are aggregate-only. Role breakdowns require at least five users; smaller cohorts are suppressed. Individual event listings, actor histories, patient/case drill-down, and identity reconstruction are not product features.

## Expansion Order

1. iPhone: local outbox, opt-out, upload contract, Settings readout, and import/workflow instrumentation.
2. Backend: authenticated batch ingestion, aggregate summary, active configuration, candidate/release/rollback records, retention, rate limits, isolation, and cohort suppression.
3. Web: the same allowlisted instrumentation and aggregate-only improvement readout.
4. CaseProof: minimized inference provenance and fixed human dispositions without storing images or raw model output. CaseProof readiness continues to derive from human-reviewed evidence, never directly from AI suggestions.

## Candidate Analysis And Adaptation

Opportunity snapshots are account-safe aggregates. Candidate analysis runs weekly and quality-first only after minimum sample thresholds. Each candidate records the observed problem, supporting metrics, testable hypothesis, target metric, affected surface, risk class, proposed configuration or change, baseline and candidate evaluation results, rollback target, and expiration.

Automatic adaptation is limited to exact-schema, nonclinical runtime presentation keys: layout/order, tabs, filters, sorting, optional shortcuts, and optional workflow presentation. Required steps, warnings, readiness logic, identity matching, permissions, audit, retention, PHI controls, notifications, clinical rules, and human-review requirements are structurally unavailable to automatic configuration.

Synthetic evaluation is followed by canary stages of 10%, 25%, and 100% of eligible installations. Each stage requires at least 14 days and 100 completed workflows. A stage does not advance on insufficient volume, missing receipts, ambiguous account scope, safety failure, material increase in human correction or rework, error regression, or abandonment regression. Hard-gate failure rolls back to the last known-good configuration automatically and records the rollback reason.

Prompt, model, evaluator, model-selection, and code candidates require human promotion. They are developed and tested in temporary unpushed worktrees, integrated directly to `main` only after local checks, and verified by exact-SHA CI. No pull request or automatic GitHub Code Review is part of this contract. No model fine-tuning is included.

## Acceptance Checks

The implementation is not accepted until the following are proven with synthetic data and PHI-shaped negative tests:

- M1: versioned prompt/schema/model/fixture/evaluator/configuration metadata is recorded; live flag-off behavior fails closed; live provider/browser proof shows real fixture images; Tina and an unfamiliar tester can complete the causal flow without narration; reset clears session state; no result claims outside-lab or human validation until observed.
- Envelope: valid events round-trip with only allowlisted keys; unknown fields, free text, PHI-shaped strings, identifiers, malformed versions, oversized values, client scope, and ambiguous membership are rejected.
- iPhone outbox: atomic persistence, serial access, idempotent replay, offline retention, corruption recovery, 10,000-event/5 MB limits, 90-day pruning, opt-out purge, failed-upload retry, and exact-scope gating are tested.
- Backend: duplicate events are idempotent; cross-account reads/writes, client account spoofing, duplicate active memberships, insufficient roles, rate-limit overflow, retention expiry, and sub-five-user cohorts fail closed or suppress safely.
- Web and CaseProof: readouts contain only aggregates and bounded configuration state; CaseProof image provenance is minimized; raw images, OCR, Rx contents, raw model output, and identities never enter learning views; readiness remains human-derived.
- Candidates: baseline-versus-candidate scoring, minimum sample hold, hard-gate precedence, synthetic evaluation, 10/25/100 canary progression, 14-day and 100-workflow requirements, rollback, expiry, and restored last-known-good behavior are tested.
- Publication: relevant backend, web, AI-proxy, iOS, Compose, documentation/static, privacy, secret, artifact, and changed-line checks pass before any separately authorized rollout.

## PHI Production Switch-On Authorization

Owner decision, Tina Whatley, November 23, 2026, 11:43 AM CT (America/Chicago): "Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)."

Effect on the gates: `scripts/web-sync-phi-production-gate.mjs` and `scripts/web-sync-production-preflight.mjs` accept `IMPROVEMENT_SYSTEM_ENABLED=true` for PHI production only when `IMPROVEMENT_HASH_SECRET` is present and at least 32 characters after trimming, the same rule `sync-backend/src/config.ts` enforces at boot. Because the shared production preflight also serves generic and prod-rehearsal runs, it accepts `true` only when the same environment also passes the PHI production gate; generic and rehearsal runs still require `IMPROVEMENT_SYSTEM_ENABLED=false`. With the flag `true`, the preflight also binds the effective targets to the PHI declarations: `VITE_API_BASE_URL` must use the `PHI_API_ORIGIN` origin (and so the CSP connect-src must include it), `CORS_ORIGIN` must equal `PHI_WEB_ORIGIN` and `PHI_CORS_ORIGIN`, and `VITE_OIDC_REDIRECT_URI` must equal `PHI_ENTRA_REDIRECT_URI`. `DATABASE_URL` must also be the declared PHI Postgres endpoint: its effective host, port, and database name must equal the non-secret declarations `PHI_DATABASE_HOST`, `PHI_DATABASE_PORT` (optional, default `5432`), and `PHI_DATABASE_DB_NAME`. The host comparison is case-insensitive, but a trailing root dot must match too (`db.` is an absolute name, while `db` can resolve through a search suffix); the database name must match exactly. The host is compared exactly as `pg` supplies it, never decoded or stripped: it may contain only letters, digits, dots, and hyphens, or be a valid bracketed IPv6 literal, and any `%` in the `DATABASE_URL` host fails closed. When `DATABASE_URL` omits a part, the preflight resolves it as `pg` does: host from `PGHOST`, then `localhost`; port from `PGPORT`, then `5432`; role from `PGUSER`, then the OS user; database from `PGDATABASE`, then the role name. With `--env-file`, the file is the reviewed target environment: these `PG*` fallbacks are read only from the file, never from the reviewer's shell, and `pg`'s defaults are not assumed, so a host, port, user, or database that neither `DATABASE_URL` nor the file sets fails closed (when the backend uses the default port, put `:5432` in the reviewed `DATABASE_URL` or set `PGPORT=5432` in the file). With `--env-file` and the flag not `false`, both gates evaluate every check against the reviewed file alone, not only the improvement checks: `NODE_ENV=production`, the PHI owner go/no-go and every other approval or confirmation flag, the resource and URL targets, the auth settings, the secrets, and the database target; a value set only in the reviewer's shell is dropped from the evaluated target and fails with a finding that names the variable, never its value. This applies to every variable a check reads, and to any shell-only improvement-relevant variable (`IMPROVEMENT_*`, `DATABASE_URL`, `PG*`, `PHI_DATABASE_*`, and the API, web, CORS, redirect, and CSP targets) even when that gate does not read it. With an explicit `IMPROVEMENT_SYSTEM_ENABLED=false` after the merge, the documented rule still applies: file values override same-named shell values, and shell-only values count. Both gates parse `--env-file` with `sync-backend`'s own `dotenv` package, so an unquoted inline comment (`#`) is not part of the value, a quoted value keeps a literal `#`, and `IMPROVEMENT_HASH_SECRET` is measured exactly as `config.ts` reads it. The effective role must be known and must not be a non-PHI role. `DATABASE_URL` must carry no startup options: a non-empty `options` query parameter or `PGOPTIONS` (from the file with `--env-file`) fails, because a login that is a member of another role could select that role at connection startup. The preflight parses `DATABASE_URL` without its `sslcert`, `sslkey`, `sslrootcert`, and `uselibpqcompat` parameters, so it never reads certificate files and runs on a review machine without the certificate mounts. It first rejects `uselibpqcompat=true` with `sslmode=verify-ca` and no `sslrootcert`, because the installed driver refuses that URL before connecting. `PHI_DATABASE_DB_NAME` is the Postgres database name inside `DATABASE_URL`; `PHI_DATABASE_NAME` stays the Render resource name. Set the declarations from trusted deployment configuration (the Render database's connection details), not copied from `DATABASE_URL`. A missing or malformed declaration fails closed with a finding that names only that variable. `DATABASE_URL` must still be a postgres URL with no target-changing query parameters, and must not be a Unix socket, loopback, or a known non-PHI (rehearsal, synthetic, staging, test, dev, or generic) host, database, or user. Database failures report the variable name only, never the URL, host, user, password, or database name. The declarations are required only when `IMPROVEMENT_SYSTEM_ENABLED=true`. The shared preflight is the only check that reads `DATABASE_URL`; the PHI gate does not read it.

Extra preflight env for the switch-on (placeholders, not real values; keep the env file untracked):

```text
IMPROVEMENT_SYSTEM_ENABLED=true
IMPROVEMENT_HASH_SECRET=<server-only secret, at least 32 characters>
PHI_DATABASE_HOST=<effective host of the approved PHI Postgres, for example its Render internal hostname>
PHI_DATABASE_DB_NAME=<Postgres database name of the approved PHI database>
PHI_DATABASE_PORT=5432
```

Both gates reject a whitespace-padded truthy flag such as `" true "`, because `config.ts` reads it as disabled. With the flag `true`, the standalone PHI gate also requires `NODE_ENV=production` (trimmed, exact), as the preflight does, because `config.ts` boots an unset `NODE_ENV` as `development`; with `--env-file` it must be set in the reviewed file. `IMPROVEMENT_SYSTEM_ENABLED=false` still passes, an unset or unrecognized flag still fails, and the secret value is never printed.

Limits of this decision:

- It authorizes draft code and planning only. It is not a deploy approval: each deploy still goes to Tina, and every deploy, Render environment change, and production database action still needs Tina's separate yes.
- `deploy/render/web-sync-phi-production.yaml` keeps `IMPROVEMENT_SYSTEM_ENABLED` at `"false"`. The switch-on is an owner-approved Render environment change: set `IMPROVEMENT_HASH_SECRET` first, then the flag, or the backend refuses to boot. Re-syncing the service from this blueprint can reset the flag to `"false"`, which fails closed.
- Synthetic staging, synthetic tester, hosted admission, prod-rehearsal, and local Compose stay pinned to `false`.
- iPhone gate conflict (resolved): the PHI gate used to require `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false`, but production has run with `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` since the owner-approved 2026-06-02 change (`docs/web-sync/phi-production-runbook.md`). The shared production preflight inherits the PHI gate when `IMPROVEMENT_SYSTEM_ENABLED=true`, so a run against the recorded production environment failed even with a valid `IMPROVEMENT_HASH_SECRET`. This is resolved by Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey) to allow `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` in the PHI gate, recognizing her 2026-06-02 approval: `scripts/web-sync-phi-production-gate.mjs` now accepts an explicit `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` or `false`. A whitespace-padded truthy value still fails, because `config.ts` reads it as disabled, and an unset or unrecognized value still fails. The shared preflight does not check the iPhone flag itself. It applies this rule only on the verified-PHI path (`IMPROVEMENT_SYSTEM_ENABLED=true`), where the same environment must pass the PHI gate, so its generic and rehearsal behavior is unchanged. `IPHONE_SYNC_ENABLED=false` and every other gate check are unchanged. This change deploys nothing; switch-on still needs Tina's separate yes.
- `ImprovementEventEnvelopeV1`, retention, account isolation, cohort suppression, and every other boundary in this contract are unchanged. No other production flag is opened.

## Permanent Boundaries

This system does not accept or learn from PHI, real cases, patient identifiers, real photos, uploads, storage expansion, OCR persistence, Rx contents, notes, free text, public links, sending, real external lab exchange, VA or other external data sharing, clinical or diagnostic decisions, automatic approval, production enablement, deployment, vendor configuration, paid services, or destructive actions. AI case-packet review remains future, human-reviewed, non-diagnostic, gated, and never automatic approval. Security, privacy, account isolation, audit, retention, clinical, readiness, and human-review controls never self-modify. The November 23, 2026 owner authorization above is the single exception to the production-enablement boundary and changes no other item in this list.
