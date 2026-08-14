# CaseProof Hosted Admission Contract

Updated: 2026-08-13

Status: executable repository admission gate for a future isolated synthetic-only target. Render is the current hosting adapter; provider-neutral identity admission is defined separately in `caseproof-provider-neutral-oidc-admission.md`. Neither contract deploys, creates, changes, inspects, or approves a provider resource.

## Purpose

`deploy/caseproof-hosted-admission-evidence.json` binds a reviewed hosted candidate to:

- one synthetic-staging environment label and exact web/backend origins;
- the SHA-256 fingerprint of the complete Blueprint after line-ending normalization;
- a Render workspace tier that supports inbound rules for web services and static sites;
- one region and the exact database/backend/web resource names and instance plans;
- hashed provider and resource identities without committing raw provider identifiers;
- applied restricted operator CIDRs;
- fixed monitor, support, rollback, resume, and evidence-owner role labels;
- hashes of owner-held provider-configuration and support evidence;
- a review date no more than 31 days old.

`deploy/caseproof-oidc-admission-evidence.json` separately binds the external OIDC issuer, JWKS URL, web authority, client, redirect, exact audience, exact scalar role contract, and exact MFA value through protected SHA-256 evidence. The Blueprint holds those provider-specific values as `sync: false` inputs and keeps `SYNTHETIC_OIDC_IDP_ENABLED=false`; the built-in role selector is never a hosted identity authority.

Both committed contracts remain `dormant`. Provider identity hashes, owner-held evidence hashes, OIDC hashes, ingress-capability evidence, operator CIDRs, owner-role assignments, and review status remain unpopulated. The reviewed-target registry remains empty and all three Blueprint ingress lists remain deny-all.

## Dormant Gate

Web Sync CI runs:

```powershell
node scripts/caseproof-oidc-admission-preflight.mjs --expect-dormant
node scripts/caseproof-hosted-admission-preflight.mjs --expect-dormant
```

The commands require the exact dormant evidence shapes, a matching complete-Blueprint fingerprint, empty target registry, deny-all database/backend/web ingress, explicit database identity and backend binding, external OIDC inputs left uncommitted, the hosted synthetic role selector off, exact safe runtime variables, and disabled auto-deploy. They read committed local files only and emit fixed metadata.

## Reviewed Admission Gate

Before changing the evidence status to `reviewed`:

1. Confirm the provider workspace tier is `scale` or `enterprise` and supports inbound rules for both web and static resources.
2. Confirm the exact region, resource instance plans, resource identities, origins, database binding, and applied ingress.
3. Configure one external HTTPS OIDC client with the exact audience, scalar role claim, MFA claim/value, and redirect contract in `caseproof-provider-neutral-oidc-admission.md`. Keep raw values protected; commit only reviewed hashes.
4. SHA-256 hash the complete reviewed Blueprint after normalizing CRLF to LF. Commit the digest as `blueprintSha256` and store the same digest in the protected environment.
5. SHA-256 hash the exact provider workspace, project, environment, database, backend, and web resource identifiers. Commit only the lowercase hashes.
6. Keep the raw identifiers and OIDC facts in the protected `caseproof-synthetic-staging-admission` GitHub environment secrets. If hosted data-plane acceptance is separately authorized, repeat the exact same protected values in `caseproof-synthetic-staging-acceptance`; its fresh GitHub-hosted admission job may receive them only for preflight, while the dependent self-hosted data-plane job receives only the admitted commit SHA receipt and no raw provider/evidence secrets.
7. Commit the same sorted canonical public IPv4 CIDRs to the evidence contract and all three Blueprint resources.
8. Record only the fixed owner-role labels in the repository. Keep names and contact details in owner-held configuration/support artifacts, then commit only the bounded label and SHA-256 digests. Store the same label and digests in the protected environment.
9. Set `rulesSupported` and `rulesApplied` true only after owner-held provider evidence supports both claims. Bind that capability artifact through `capabilityEvidenceSha256`, and set a real current calendar date in `reviewedAt`. This hash is reviewed evidence, not a live provider query or applied-rule proof.
10. Add exactly one matching target to `deploy/caseproof-runtime-monitor-approved-targets.json`.

The protected manual workflow then runs:

```powershell
node scripts/caseproof-hosted-admission-preflight.mjs --require-admitted
```

The combined hosted command invokes the provider-neutral OIDC admitted validator. The standalone OIDC command remains available for focused contract review, but the protected workflow uses the combined command so identity, target, Blueprint, ingress, and operations evidence produce one fail-closed decision.

The manual workflow runs only from `refs/heads/main`, checks out that dispatch SHA without persisted credentials, and opens the protected environment only for that job. The raw provider IDs, protected OIDC facts, Blueprint fingerprint, owner-held evidence label, ingress capability binding, and evidence digests supplied by protected secrets must match the committed values. Missing, mismatched, short, duplicate, zero, stale, impossible-date, unreviewed, unsupported, ambiguous, structurally expanded, or fingerprint-mismatched evidence fails closed.

## Separate Hosted Acceptance Gate

Admission is a local contract check and cannot prove the live data plane. After it passes, `.github/workflows/caseproof-hosted-acceptance.yml` provides a second manual, main-only, protected gate. Its fresh GitHub-hosted admission job receives raw owner-held evidence only for admitted preflight and emits the exact admitted commit SHA. GitHub's job dependency gates the data-plane job, which verifies a short-lived GitHub Actions OIDC token bound to the exact repository, workflow, main ref, SHA, run, protected environment, and self-hosted runner; the SHA output is a consistency check, not standalone attestation. The protected data-plane environment separately holds the short-lived external-OIDC JWT bundle. One pre-cage step validates and materializes it in randomized runner-job temp storage; the mission receives only its path, never the raw JSON. The job receives no raw provider/admission evidence and requires a single-job ephemeral self-hosted Linux x64 runner with the `caseproof-synthetic-staging-operator` and `caseproof-synthetic-staging-ephemeral` labels; its fixed public egress must already be included in the reviewed restricted CIDRs. The workflow cannot attest VM disposal or same-UID host isolation, so the operator must use one dedicated disposable host, destroy it after the job, and retain owner-held teardown evidence. Checkout and Node setup actions are commit-SHA pinned. The acceptance environment adds the separate `CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED=true` decision.

The admitted runner must use a dedicated non-root OS account with no supplementary group other than its primary group. Docker, container-runtime, hypervisor, device, privileged-log, and administrative groups are prohibited. `RUNNER_TEMP` and `GITHUB_WORKSPACE` must remain beneath the runner installation's work directory so the cage can recursively lock the complete installation, including `externals`, actions, tool cache, checkout, and command files. The original runner home is also locked read-only while a private tmpfs home/cache is supplied to the mission. Any layout mismatch, writable install/home probe, extra group, or mutable mission executable fails before browser launch.

After the GitHub-hosted preflight succeeds, the trusted acceptance shell validates the exact-SHA receipt and live workflow attestation, runs the first read-only monitor, then starts the selected mission inside the guarded namespace. The caged mission obtains fresh synthetic viewer tokens in memory and executes admitted preflight plus API/browser work without cleanup authority. Only after the cage emits fixed `SAFE` with no surviving descendant does that same trusted shell run exact-fixture cleanup and the second read-only monitor with fresh authentication. Cancellation, timeout, namespace failure, or unverifiable process inventory runs neither finalizer; the mission fails closed, the disposable runner must be destroyed, and recovery follows the separately approved manual cleanup procedure. Child output is suppressed and fixed stage metadata only is emitted. The workflow cannot deploy, call a provider API, alter ingress, change a feature flag, run a migration, enable production, or authorize PHI. The accepted target registry and ingress must remain unchanged during the run. A pass is automated hosted-synthetic evidence, not independent human completion, hosted backup/restore evidence, recurring monitoring, support ownership, production approval, or PHI approval.

The observer-assisted mission adds a third, distinct protected boundary after the data-plane job: `caseproof-synthetic-staging-observation`. Configure it with a required designated reviewer and prevent self-review enabled. The trial must be a fresh first workflow attempt. After a durable synthetic evaluation receipt, four fixed observer confirmations, cage `SAFE`, cleanup, and post-monitor, the data-plane job emits only run, receipt, and operations SHA-256 digests. The protected review job has read-only Actions permission and retrieves the exact run's GitHub approval history. It requires one unambiguous approval for the observation environment, the exact fixed `CASEPROOF OBSERVER V1: external-unfamiliar; participant-controlled; visible-guidance-only; synthetic-no-phi` comment, a GitHub user ID different from the initial dispatch actor, exact signed observation-environment OIDC context, and a run digest recomputed from the current commit/run plus the two component hashes. It receives no raw admission identifiers, application token, database value, participant identity, trial code, URL, response body, or free text. A pass is fixed protected observer attestation for that synthetic run; real-world identity and independently verifiable human facts remain explicitly unproven.

## Blueprint Binding

Admitted mode requires:

- database name, database user, plan, region, ingress, and backend `DATABASE_URL.fromDatabase` reference;
- backend and web resource names, runtimes, root directories, plans, region where applicable, health/static paths, and `autoDeploy: false` with no overriding `autoDeployTrigger`;
- an exact allowlist of reviewed backend and web environment keys;
- external `sync: false` OIDC issuer, JWKS, browser authority, and client inputs plus exact audience, scalar role, MFA, redirect, CORS, and CSP origin agreement;
- the built-in synthetic role-selector IdP disabled for hosted synthetic mode;
- authentication diagnostics off;
- synthetic migration/seed/account/workspace/summary/review/handoff/lab gates on;
- production-adjacent imports, sync, export, external exchange, and AI gates off.

## Evidence Boundary

The repository may contain the Blueprint fingerprint, evidence hashes, fixed role labels, reviewed origins, resource names, provider plan labels, regions, CIDRs, and dates. It must not contain raw provider IDs, staff names, email addresses, phone numbers, channel URLs, tokens, credentials, database URLs, support transcripts, raw logs, real identifiers, or PHI.

The preflight does not call Render, resolve DNS, inspect applied provider state, deploy, open ingress, run a monitor, create an alert, or authorize production. A pass proves only that the reviewed repository contract and protected identity inputs agree. Live provider verification, hosted browser/monitor proof, recurring operations, and production/PHI approval remain separate gates.
