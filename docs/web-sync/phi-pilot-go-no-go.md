# PHI Pilot Go/No-Go Package

Date: 2026-05-28

Final technical rehearsal main SHA: `7faec3493dd3cc69e58fa20864dd3bd7982f306c`

This package is the final owner decision checklist before any limited PHI pilot for the web sync stack. It does not approve PHI entry by itself. No real clinic data should be entered until the owner signs off on the business, vendor, access, backup, logging, and pilot-scope items below.

## Final Custom-Domain Configuration

- Production web origin: `https://www.cliniccasemanager.app`
- Production API origin: `https://api.cliniccasemanager.app`
- Microsoft Entra callback URL: `https://www.cliniccasemanager.app/auth/callback`
- Backend CORS origin: `https://www.cliniccasemanager.app`
- Web API base URL: `https://api.cliniccasemanager.app`
- Web OIDC redirect URI: `https://www.cliniccasemanager.app/auth/callback`
- Web CSP `connect-src`: `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`

The apex `https://cliniccasemanager.app` may serve the static app, but the canonical OIDC/CORS origin for the pilot is `https://www.cliniccasemanager.app`.

## Final Technical Rehearsal

The non-PHI production rehearsal is technically complete:

- OIDC login works through Microsoft Entra.
- Backend `/v1/me` verifies the signed-in actor and role from a validated token.
- Viewer, operator, and admin behavior has been proven.
- Browser create, edit, archive, conflict, and audit flows have been proven with synthetic records.
- CLI smoke runner has passed with a Microsoft Entra access token.
- Isolated Render restore evidence exists and matched source/restored counts, sample `stable_id`, and audit rows.
- Backend log reviews found no tokens, credentialed URLs, raw case payloads, or patient identifier patterns.
- Active cases returned to `0`.
- Live CSP no longer includes the old Render backend service origin.
- Live CORS is pinned to `https://www.cliniccasemanager.app`.

Final custom-domain smoke after PR #61 merge and web redeploy:

- `https://www.cliniccasemanager.app` loaded.
- `https://api.cliniccasemanager.app/health` returned `ok: true`.
- Entra login worked.
- Dashboard loaded.
- `/v1/me` succeeded.
- Case list showed `0` active cases.
- Browser console had no CSP or CORS warnings/errors.

## Explicit Safety Statements

- No PHI production deployment has happened yet.
- No PHI should be entered until this package is signed off.
- iPhone sync is not enabled.
- The iPhone app remains local-first and is the fallback workflow.
- The first PHI pilot starts with web-only controlled access.
- Any future iPhone sync must be a separate disabled-by-default PR with backup, restore, rollback, conflict, and offline-safety evidence.

## Remaining Business And Ops Signoffs

Complete each line before the owner approves PHI entry:

- BAA/HIPAA vendor posture confirmed for Render hosting and database.
- BAA/HIPAA vendor posture confirmed for Microsoft Entra/Microsoft 365 identity.
- BAA/HIPAA posture confirmed for logs, backups, monitoring, and any connected subprocessors.
- Render production plan, database backup/PITR, encryption, and access posture approved.
- Backup/restore owner assigned.
- Log retention/access owner assigned.
- Log access scope and review cadence approved.
- MFA policy approved and documented.
- User/role roster approved for `viewer`, `operator`, and `admin`.
- Staff onboarding/offboarding owner assigned.
- Emergency access process approved.
- PHI pilot scope approved, including which fields may be visible in web.
- Final pre-PHI production env preflight `PASS` recorded.
- Fresh database backup/snapshot confirmed immediately before pilot start.
- Owner go/no-go decision signed.

## Owner Go/No-Go

- Decision: `GO` / `NO-GO`
- Pilot start date/time:
- Pilot scope:
- Approved users/roles:
- Backup owner:
- Log review owner:
- Emergency rollback owner:
- Owner signature:
- Date:

## Rollback Plan

If any security, auth, data, logging, or workflow issue appears during pilot:

1. Stop web entry immediately.
2. Disable or restrict web access by removing/restricting Entra assignments.
3. Put the backend/web into read-only operational mode by role assignment if investigation can continue safely.
4. If data integrity is suspect, restore from the latest approved database backup/snapshot into an isolated database first, compare counts/audit state, then decide whether to restore production.
5. Keep the iPhone local-first workflow as the clinic fallback.
6. Review backend logs, audit events, and role assignments before re-enabling access.
7. Record the incident, decision, operator, and owner approval before resuming.

## First PHI Pilot Steps

Run these in order after owner signoff:

1. Confirm final production env preflight passes.
2. Confirm fresh database backup/snapshot exists.
3. Confirm logs are clean before PHI entry.
4. Confirm Entra `viewer`, `operator`, and `admin` assignments match the approved roster.
5. Confirm web CSP and backend CORS still match the custom-domain configuration above.
6. Enter one limited pilot case only.
7. Verify the dashboard, detail view, and role-limited actions behave as expected.
8. Verify audit metadata exists for the pilot action.
9. Review backend and web logs for PHI, tokens, credentialed URLs, raw payloads, OCR, notes, attachments, or reports.
10. Stop and execute rollback if any issue appears.

## Go Criteria

The PHI pilot may start only if all are true:

- Owner signed `GO`.
- Vendor/BAA/HIPAA posture is confirmed.
- Final production preflight passed.
- Fresh backup/snapshot is confirmed.
- Restore owner and rollback owner are assigned.
- Approved role roster is active.
- MFA policy is active.
- Logs and audit access are restricted to approved owners.
- Web custom-domain smoke is clean.
- iPhone sync remains off.

## No-Go Criteria

Do not start the PHI pilot if any are true:

- Vendor/BAA/HIPAA posture is incomplete.
- Owner has not signed off.
- Backup/snapshot or restore ownership is unclear.
- MFA, role roster, onboarding, or offboarding is unclear.
- Web CSP/CORS differs from the approved custom-domain origins.
- Logs show tokens, credentialed URLs, raw payloads, OCR, notes, attachments, reports, or patient identifiers.
- Active cases are not in the expected state before pilot start.
- iPhone sync has been enabled without a separate tested PR.
