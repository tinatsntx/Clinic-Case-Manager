# iPhone Device Upload Smoke

This runbook is for an owner-run, non-PHI device smoke of the iPhone `Upload Backup to Web` screen added after the one-time import session bridge. It proves a real installed iPhone build can create the current local web-import metadata, preview it through a short-lived web session, commit it, and show the imported synthetic cases in the web app.

This is not live iPhone sync. It is a manual one-time upload during an approved import window. Do not use real clinic data until the separate clean PHI production stack exists, the PHI production gate passes, and the owner signs the import window.

## Before You Start

- Use only synthetic/non-PHI iPhone data.
- Confirm the target is the non-PHI prod-rehearsal stack:
  - Web: `https://www.cliniccasemanager.app`
  - API: `https://api.cliniccasemanager.app`
- Confirm the iPhone app build includes PR #72 or later. Main `8bc523473318c39dd39a3d1d42094f619e5a172e` includes the manual upload screen.
- Confirm the web app admin account can open `Import Backup` and create an `iPhone Upload Session`.
- Confirm backend logs can be reviewed after the test.
- Confirm any synthetic case imported during the smoke can be archived/soft-deleted by an admin afterward.
- Do not commit or paste session codes, tokens, backups, screenshots, OCR dumps, raw logs, or raw JSON payloads.

## Device Build Artifact

The repo has a GitHub Actions workflow named `Build iOS IPA (unsigned)`.

Use it as a build/compile artifact path:

1. Open GitHub Actions.
2. Run `Build iOS IPA (unsigned)` on the branch or main SHA being tested.
3. Wait for the workflow to pass.
4. Download the uploaded unsigned IPA artifact and diagnostics if needed.

Important limitations:

- The unsigned IPA proves the app builds and packages, but it is not a TestFlight release.
- TestFlight/App Store distribution is not configured in this repo.
- A normal physical iPhone usually needs a signed build installed through Xcode, TestFlight, Apple Configurator/MDM, or the owner-approved sideload/signing path.
- Do not treat an unsigned IPA artifact as production deployment approval.

Record:

```text
Build workflow run URL:
Branch/SHA:
Artifact name:
Install method used:
Installer/operator:
```

## Enable The Smoke Window

Enable the import/session bridge only for the non-PHI smoke window.

Backend env during the smoke:

```text
AUTH_MODE=oidc
DEV_AUTH_ENABLED=false
SYNTHETIC_OIDC_IDP_ENABLED=false
IPHONE_BACKUP_IMPORT_ENABLED=true
IPHONE_IMPORT_SESSION_ENABLED=true
IPHONE_IMPORT_SESSION_TTL_MINUTES=10
IPHONE_BACKUP_IMPORT_MAX_BYTES=5242880
REQUEST_BODY_LIMIT_BYTES=5242880
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
```

After setting the env values, redeploy the backend and confirm:

```text
https://api.cliniccasemanager.app/health
```

Expected: HTTP `200` with `ok: true`.

## Create The Web Import Session

1. Open `https://www.cliniccasemanager.app`.
2. Sign in with an approved admin-role rehearsal user.
3. Open `Import Backup`.
4. Find `iPhone Upload Session`.
5. Create a new session.
6. Click `Copy iPhone Setup`.
7. Keep the copied setup text local to the browser/iPhone workflow. It contains:
   - Backend API URL
   - Session ID
   - One-time upload code
   - Expiration timestamp

Treat the copied setup text, session ID, and one-time code as local-only smoke input. Do not paste them into ChatGPT, GitHub, docs, screenshots, or logs. The code is shown once and should be treated like a short-lived secret. If clipboard access is blocked, manually copy the backend API URL, session ID, and one-time upload code from the web page panel.

Record only safe values:

```text
Session created at:
Session TTL minutes:
Session status before phone preview:
Session setup source: Copy iPhone Setup, not recorded
```

## Run The iPhone Preview

On the iPhone:

1. Open Clinic Case Manager.
2. Go to `Settings`.
3. In `Data backup`, tap `Upload backup to web`.
4. Transfer the copied setup text to the phone using the owner-approved local path.
5. Tap `Paste Session Details`.
6. Confirm the Backend API URL, Session ID, and One-time upload code fields are filled.
7. Tap `Preview Upload`.

If the clipboard is empty or contains unrelated text, the phone shows a friendly error. Copy the setup text again from the web page, or manually enter the approved backend API URL, the web-created session ID, and the web-created one-time upload code.

Expected:

- The app creates a temporary metadata-only CDL case export.
- The app uploads only `metadata.json` to the session dry-run endpoint.
- The screen shows count-only results:
  - records found
  - new cases
  - updates
  - unchanged
  - conflicts
  - skipped
- No iPhone data is deleted or modified.
- No commit happens during preview.

If the preview count is unexpected, stop before commit and troubleshoot.

## Commit The Upload

After the preview counts are acceptable:

1. Tap `Commit Upload`.
2. Wait for the upload-complete summary.
3. Confirm the one-time code field is cleared.

Expected:

- Commit succeeds once.
- The web app receives only minimal CDL case metadata needed by the import parser.
- The session cannot be reused after commit.
- The iPhone app deletes the temporary local export directory.
- The iPhone app still has its original local data.

## Check The Web App

1. Open `https://www.cliniccasemanager.app`.
2. Refresh the dashboard/case list.
3. Confirm imported synthetic cases appear as expected.
4. Open one imported case and confirm only expected case fields appear.
5. Open audit metadata for the imported case if available.

Expected:

- `/v1/me` still verifies `authMode=oidc`.
- The active case count reflects the synthetic import.
- Import audit events are metadata-only.
- No raw backup JSON, notes, OCR, attachments, screenshots, or tokens are visible.

## Cleanup

Use admin workflow only. Do not hard-delete.

1. Archive/soft-delete any synthetic cases created by the smoke.
2. Confirm active cases return to the expected count, usually `0` in prod rehearsal.
3. Confirm audit metadata exists for import and cleanup.
4. Restore backend env:

```text
AUTH_MODE=oidc
IPHONE_BACKUP_IMPORT_ENABLED=false
IPHONE_IMPORT_SESSION_ENABLED=false
OIDC_AUTH_DIAGNOSTICS_ENABLED=false
```

5. Redeploy the backend after restoring env.
6. Confirm `https://api.cliniccasemanager.app/health` returns `ok: true`.
7. Confirm invalid or old one-time codes no longer work.

## Log Review

Record the import smoke window start timestamp before enabling the import/session flags. Record the import smoke window end timestamp only after cleanup, restored-env redeploy, backend health confirmation, and invalid or old-code rejection checks are complete. Review backend logs for the full import window, from enabling the import/session flags through preview, commit, cleanup, and the final disable/redeploy confirmation. Also review at least 100 recent backend log entries after cleanup as a tail check.

While the generated one-time upload code is still visible only in the local browser/device workflow, search the import-window logs for that exact code value and record only pass/fail. Do not copy the code into docs, tickets, ChatGPT, screenshots, or saved log snippets.

Search for:

```text
Bearer
Authorization
access_token
id_token
refresh_token
eyJ
DATABASE_URL
postgres://
metadata.json payload
patientId
notes
rxInstructionsRaw
chartingNotesRaw
attachments
<exact generated one-time upload code value, local-only>
```

Expected:

- No tokens or authorization headers.
- No raw JWT-looking values.
- No database URLs or credentials.
- No one-time session code.
- No raw backup JSON or raw case payload.
- No notes, OCR/charting text, attachments, screenshots, or real patient identifiers.

Do not paste raw logs into GitHub, ChatGPT, docs, or tickets. Record only pass/fail and safe counts.

## Troubleshooting

Wrong one-time code:

- Expected result: the iPhone shows that the web backend did not accept the code.
- Create a new web session if needed.

Expired session:

- Expected result: preview or commit fails because the session is no longer available.
- Create a new session and repeat preview.

Backend URL typo:

- Use `https://api.cliniccasemanager.app`.
- The phone upload client rejects `http`, local/private/reserved hosts, redirects, and unapproved hostnames.
- Do not enter `https://www.cliniccasemanager.app`; that is the web app, not the API.
- A trailing slash on the API URL is acceptable.

Session already used:

- Expected result: reuse fails after commit.
- Create a new session for another smoke.

Import flags disabled:

- Preview/commit can fail if `IPHONE_BACKUP_IMPORT_ENABLED` or `IPHONE_IMPORT_SESSION_ENABLED` is `false`.
- Enable flags only for the approved smoke window, then restore them to `false`.

Network offline:

- Confirm iPhone network connectivity.
- Confirm API health from another device.

Invalid callback/auth:

- Browser OIDC login problems are separate from the one-time iPhone upload code.
- Confirm web admin login works before creating the session.

No cases in backup:

- Expected preview may show `recordsFound=0`.
- Stop and confirm the iPhone has synthetic CDL cases to import.

Preview succeeds but commit fails:

- Session may have expired between preview and commit.
- The code/session fields may have changed, which should clear preview.
- Create a new session and repeat preview before commit.

Web list does not show imported cases:

- Refresh the web app.
- Confirm the active/archived filter.
- Confirm commit summary and audit metadata.

Logs show suspicious token or payload markers:

- Stop the smoke.
- Restore import flags to disabled.
- Preserve only safe pass/fail notes.
- Escalate before any PHI use.

## Current Status - 2026-05-29

Physical iPhone upload smoke is pending owner/device availability. Codex confirmed the safe hosted baseline without opening the import window:

- Main SHA: `aa86233aa4f6593d023907a4f3062a78d337762f`.
- Web origin `https://www.cliniccasemanager.app` returned HTTP `200`.
- API health `https://api.cliniccasemanager.app/health` returned `ok: true`.
- Invalid-token `/v1/me` returned generic `401 authentication_required`.
- A session-upload probe returned `404 not_found`, which is expected while `IPHONE_BACKUP_IMPORT_ENABLED=false` and `IPHONE_IMPORT_SESSION_ENABLED=false`.
- Live web CSP `connect-src` is `'self' https://api.cliniccasemanager.app https://login.microsoftonline.com`.

Do not enable the import/session flags until the owner is ready with the physical iPhone and a non-PHI test data set. The next owner action is to start the short smoke window, create a one-time web import session, use `Copy iPhone Setup`, tap `Paste Session Details` on the iPhone upload screen, preview, commit, verify in the web app, then restore the flags to disabled.

## Result Template

```text
Run date:
Operator:
Main SHA:
iPhone build source:
Build workflow run URL:
Install method:

Target web origin: https://www.cliniccasemanager.app
Target API origin: https://api.cliniccasemanager.app

Backend smoke window:
- IPHONE_BACKUP_IMPORT_ENABLED:
- IPHONE_IMPORT_SESSION_ENABLED:
- IPHONE_IMPORT_SESSION_TTL_MINUTES:
- REQUEST_BODY_LIMIT_BYTES:

Web session:
- Session created: yes/no
- Session TTL:
- Session status before preview:
- Session ID source: web panel, not recorded

iPhone preview:
- Preview passed: yes/no
- recordsFound:
- newCases:
- updates:
- unchanged:
- conflicts:
- skipped:
- warnings count:

iPhone commit:
- Commit passed: yes/no
- one-time code cleared on phone: yes/no
- session reuse rejected: yes/no/not tested

Web verification:
- Dashboard loaded: yes/no
- /v1/me authMode=oidc: yes/no
- Imported cases visible: yes/no
- Active case count after import:
- Audit metadata checked: yes/no

Cleanup:
- Synthetic cases archived/soft-deleted: yes/no/not needed
- Active case count after cleanup:
- Backend flags restored: yes/no
- Backend health after restore: yes/no

Log review:
- Import window start/end reviewed: yes/no
- 100 recent backend entries reviewed: yes/no
- Exact local upload code value absent from logs: yes/no
- token/auth/JWT/database URL hits:
- raw payload/notes/OCR/attachment/patient identifier hits:

Safety:
- No PHI used:
- No real iPhone backup committed or pasted:
- No screenshots/raw logs/tokens committed:
- iPhone sync remained disabled:

Result:
- PASS/FAIL/BLOCKED

Blockers or follow-up:
```

## What This Does Not Prove

- It does not approve PHI production import.
- It does not prove two-way or live iPhone sync.
- It does not replace the separate clean PHI production resource gate.
- It does not replace backup/restore, log review, owner signoff, BAA/HIPAA posture, or PHI pilot scope approval.
