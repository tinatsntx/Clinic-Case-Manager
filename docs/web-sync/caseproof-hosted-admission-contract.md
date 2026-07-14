# CaseProof Hosted Admission Contract

Updated: 2026-07-14

Status: executable repository admission gate for a future isolated synthetic-only target. It does not deploy, create, change, inspect, or approve a provider resource.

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

The committed contract remains `dormant`. Provider identity hashes, owner-held evidence hashes, operator CIDRs, owner-role assignments, and review status remain unpopulated. The reviewed-target registry remains empty and all three Blueprint ingress lists remain deny-all.

## Dormant Gate

Web Sync CI runs:

```powershell
node scripts/caseproof-hosted-admission-preflight.mjs --expect-dormant
```

The command requires the exact dormant evidence shape, a matching complete-Blueprint fingerprint, empty target registry, deny-all database/backend/web ingress, explicit database identity and backend binding, exact safe runtime variables, and disabled auto-deploy. It reads committed local files only and emits fixed metadata.

## Reviewed Admission Gate

Before changing the evidence status to `reviewed`:

1. Confirm the provider workspace tier is `scale` or `enterprise` and supports inbound rules for both web and static resources.
2. Confirm the exact region, resource instance plans, resource identities, origins, database binding, and applied ingress.
3. SHA-256 hash the complete reviewed Blueprint after normalizing CRLF to LF. Commit the digest as `blueprintSha256` and store the same digest in the protected environment.
4. SHA-256 hash the exact provider workspace, project, environment, database, backend, and web resource identifiers. Commit only the lowercase hashes.
5. Keep the raw identifiers in the protected `caseproof-synthetic-staging-admission` GitHub environment secrets. Do not commit them.
6. Commit the same sorted canonical public IPv4 CIDRs to the evidence contract and all three Blueprint resources.
7. Record only the fixed owner-role labels in the repository. Keep names and contact details in owner-held configuration/support artifacts, then commit only the bounded label and SHA-256 digests. Store the same label and digests in the protected environment.
8. Set `rulesSupported` and `rulesApplied` true only after owner-held provider evidence supports both claims, and set a real current calendar date in `reviewedAt`.
9. Add exactly one matching target to `deploy/caseproof-runtime-monitor-approved-targets.json`.

The protected manual workflow then runs:

```powershell
node scripts/caseproof-hosted-admission-preflight.mjs --require-admitted
```

The manual workflow runs only from `refs/heads/main`, checks out that dispatch SHA without persisted credentials, and opens the protected environment only for that job. The raw provider IDs, Blueprint fingerprint, owner-held evidence label, and evidence digests supplied by protected secrets must match the committed values. Missing, mismatched, short, duplicate, zero, stale, impossible-date, unreviewed, unsupported, ambiguous, structurally expanded, or fingerprint-mismatched evidence fails closed.

## Blueprint Binding

Admitted mode requires:

- database name, database user, plan, region, ingress, and backend `DATABASE_URL.fromDatabase` reference;
- backend and web resource names, runtimes, root directories, plans, region where applicable, health/static paths, and `autoDeploy: false` with no overriding `autoDeployTrigger`;
- an exact allowlist of reviewed backend and web environment keys;
- OIDC issuer, JWKS, audience, role, MFA, redirect, CORS, and CSP origin agreement;
- authentication diagnostics off;
- synthetic migration/seed/account/workspace/summary/review/handoff/lab gates on;
- production-adjacent imports, sync, export, external exchange, and AI gates off.

## Evidence Boundary

The repository may contain the Blueprint fingerprint, evidence hashes, fixed role labels, reviewed origins, resource names, provider plan labels, regions, CIDRs, and dates. It must not contain raw provider IDs, staff names, email addresses, phone numbers, channel URLs, tokens, credentials, database URLs, support transcripts, raw logs, real identifiers, or PHI.

The preflight does not call Render, resolve DNS, inspect applied provider state, deploy, open ingress, run a monitor, create an alert, or authorize production. A pass proves only that the reviewed repository contract and protected identity inputs agree. Live provider verification, hosted browser/monitor proof, recurring operations, and production/PHI approval remain separate gates.
