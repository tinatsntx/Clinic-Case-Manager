# CaseProof Runtime Monitoring And Kill Criteria

Updated: 2026-07-14

Status: executable local/ephemeral synthetic monitor and future authorized hosted-synthetic monitor contract. Hosted execution, recurring scheduling, alert routing, vendor configuration, and named support ownership are not established by this document.

Published proof: commit `1ed34820d6903e93bde220e6f2bf9e36b92e4d25`; exact-SHA Web Sync CI run `29211782666` passed `web`, `backend`, `compose-config`, `security-scan`, `artifact-guard`, and the full `synthetic-staging` sequence with monitor `CONTINUE`, browser rehearsal, rollback, restored/reset smoke, privacy log review, and teardown.

## Purpose

`scripts/web-sync-caseproof-runtime-monitor.mjs` turns the existing minimized runtime posture into a deterministic operations decision without reading case rows or changing application state. It checks only:

- production-built web root availability;
- backend health with `ok: true` while discarding timestamp and other body details;
- OIDC viewer authentication through `/v1/me`;
- the exact synthetic-only CaseProof runtime posture;
- rejection of an invalid bearer token.

All application checks are `GET` with redirects disabled. Exact-local mode has one explicit authentication-bootstrap exception: it performs the isolated synthetic OIDC authorization-code exchange to obtain a viewer token. The protected hosted-acceptance path may use the same exception against the exact admitted synthetic issuer so each pre-run and post-run monitor receives a fresh in-memory 15-minute synthetic-only viewer token. The separate observer-assisted local-trial launcher receives a one-hour token only when the synthetic-staging profile is exactly `exact_local`, providing the guarded 45-minute evaluator window plus cleanup margin. Hosted synthetic and every other nonlocal profile retain the 15-minute lifetime, and application config rejects the synthetic IdP entirely in production. Discovery, authorization completion, and token exchange are pinned to the exact issuer paths, use bounded responses and request timeouts, and cannot redirect off target. This bootstrap consumes only a synthetic one-time authorization code; it does not call an application write route. The command never creates, updates, archives, resets, sends, uploads, exchanges, or stores application data.

## Exact Local Run

Start the exact isolated stack, run the monitor, then tear the stack down:

```powershell
$env:CASEPROOF_SYNTHETIC_STAGING_LABEL = "ccm-caseproof-synthetic-staging"
node scripts/web-sync-caseproof-synthetic-staging.mjs up
node scripts/web-sync-caseproof-runtime-monitor.mjs --exact-local
node scripts/web-sync-caseproof-synthetic-staging.mjs down
Remove-Item Env:CASEPROOF_SYNTHETIC_STAGING_LABEL
```

Use `--plan-only` to validate the target without network requests.

## Future Hosted Synthetic Run

Hosted mode is available for a separately authorized synthetic staging environment only. Environment values cannot authorize a target on their own. The exact environment label, web origin, and backend origin must first be added to `deploy/caseproof-runtime-monitor-approved-targets.json` in a reviewed repository change. That allowlist intentionally ships empty, so this candidate cannot send a bearer token to any hosted target. After an approved target is published, put runtime values in an untracked local env file:

```text
CASEPROOF_MONITOR_MODE=hosted_synthetic
CASEPROOF_MONITOR_HOSTED_APPROVED=true
CASEPROOF_MONITOR_ENVIRONMENT_LABEL=caseproof-synthetic-staging
CASEPROOF_MONITOR_WEB_URL=https://<approved-synthetic-staging-web-host>
CASEPROOF_MONITOR_BACKEND_URL=https://<approved-synthetic-staging-api-host>
CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN=<short-lived-viewer-token>
```

Then run from `sync-backend`:

```powershell
npm run caseproof:runtime-monitor -- --env-file ..\.env.caseproof-runtime-monitor.local
```

Hosted validation requires an exact match in the reviewed allowlist, explicit runtime approval, HTTPS, separate web/backend hosts, both `synthetic` and `staging` in each hostname and the environment label, no URL credentials/query/fragment/path, no loopback/private/local target, no production-looking name, and a short-lived viewer OIDC token. Production custom domains are rejected. Every DNS answer must resolve within a bounded setup window and be public; the accepted address is pinned into the HTTPS connection while TLS still verifies the original hostname, preventing DNS rebinding between validation and use. The token is accepted only from environment configuration and is never printed.

The protected hosted-acceptance runner instead sets `CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP=true` and omits `CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN`. Bootstrap and a supplied token are mutually exclusive. Bootstrap additionally requires the separate protected acceptance approval, the exact admitted commit-SHA consistency receipt, and a freshly requested GitHub Actions OIDC token. The token's RSA signature and exact repository/workflow/ref/SHA/run/environment/self-hosted claims are verified against GitHub's fixed issuer and JWKS before synthetic authentication; standalone callers lack GitHub's short-lived OIDC request capability and fail closed. For that exact admitted hosted-synthetic target the monitor derives the fixed issuer/client/audience contract, pins DNS and TLS, permits only the three synthetic OIDC bootstrap paths plus the five monitor requests, keeps tokens in memory, and obtains a fresh token independently for the pre-run and post-run checks. The general hosted monitor retains the explicit short-lived-token path above for owner-managed recurring operations.

## Required Runtime Posture

The monitor returns `CONTINUE` only when all of these are exact:

- contract version `1`;
- environment `synthetic_staging`;
- data boundary `synthetic_only`;
- auth mode `oidc` with MFA `verified`;
- accounts enabled;
- synthetic trial workspace enabled and reset available;
- lab-directory runtime posture enabled; the monitor does not independently prove route scope;
- external exchange disabled;
- production disabled;
- sending, uploads, and AI unavailable;
- invalid-token `/v1/me` returns `401`.

## Decisions And Exit Codes

- `0`: every check passed; decision `CONTINUE` applies only to the synthetic rehearsal window.
- `1`: a reachable target failed a runtime check; decision `KILL`.
- `2`: arguments, reviewed allowlist, target identity, approval, DNS resolution, or auth configuration were unsafe or incomplete; no monitor run is authorized.

Fixed kill reasons are:

- `target_validation_failed`;
- `web_unavailable`;
- `backend_unhealthy`;
- `authentication_failed`;
- `runtime_posture_drift`;
- `invalid_token_accepted`.

Output contains only fixed check names, `PASS`/`FAIL`, `CONTINUE`/`KILL`, profile name, setting names for invalid configuration, and fixed kill reasons. It excludes URLs, hostnames, environment-label values, actor IDs, emails, tokens, timestamps, response bodies, case/workspace identifiers, patient identifiers, and raw exceptions.

## Support Response

Any `KILL` result means:

1. stop new synthetic trial entry;
2. keep production, exchange, sending, uploads, and AI closed;
3. preserve only the sanitized monitor output and approved metadata-only platform evidence;
4. follow the owner-approved investigation and rollback path;
5. require fresh monitor, smoke, log-review, and rollback evidence before the separate resume authority considers reopening the synthetic rehearsal.

The monitor does not flip a feature flag, stop a service, roll back a deployment, reset data, send an alert, create a ticket, notify anyone, assign work, or approve resume. Those actions require the support/on-call, rollback, communications, and resume authorities described in `docs/caseproof-pilot-readiness-support-on-call-ownership-evidence-checklist.md`.

## Remaining M3 Evidence

This executable command closes the safe local implementation gap for deterministic runtime monitoring and kill evaluation. M3 still requires separately authorized hosted synthetic deployment/browser proof, hosted execution and scheduling of this monitor, approved alert/log retention routing, and an owner-held named support/on-call roster. Do not commit names, contact details, channel URLs, schedules, credentials, or support transcripts.

This monitor is not production approval, PHI readiness, real lab exchange, a production kill switch, or an owner go/no-go decision.
