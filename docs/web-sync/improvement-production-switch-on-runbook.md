# Bounded Improvement Production Switch-On Runbook

This runbook is a plan. It is not a deployment approval by itself.

**Authorization on record.** Tina Whatley, Nov 23, 2026, 11:43 AM CT (America/Chicago): "Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)."

That decision covers writing this plan and the related draft code. It does not cover running any step. Every step marked **[TINA YES]** needs Tina's own, separate, explicit yes at the time it is run. A yes for one step does not carry over to the next step or to a later attempt.

Synthetic examples only. Do not put real names, patient identifiers, OIDC user IDs, account IDs, secret values, tokens, database URLs, raw logs, or screenshots in this file, in chat, in tickets, or in commits.

## Target

- Render service: `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`)
- Public API: `https://api.cliniccasemanager.app`
- Live commit: `bd83734ad374e3650861c6f634242e5142edf01d`, deploy `dep-da59u5qjobas73e1qi5g`, Aug 23, 2026. This comes from the Nov 23, 2026 read-only diagnosis (Render GET calls plus a `/health` probe). It is not re-read by this plan.
- `autoDeploy` is off for this service (`deploy/render/web-sync-phi-production.yaml`).
- The Render build is the `sync-backend/Dockerfile`. Its only start command is `node dist/server.js`.

## What The Code Does

The facts below are from commit `bd83734`. The improvement route, the improvement stores, migration 035, and `server.ts` are byte-identical on `main`. The relevant parts of `config.ts` and `app.ts` did not change either.

- `IMPROVEMENT_SYSTEM_ENABLED` defaults to `false`. When it is not true, an `onRequest` hook answers every `/v1/improvement/*` route with `404 {"error":"not_found"}`. This happens before authentication. When the flag is on, a caller with no token gets `401 {"error":"authentication_required"}`.
- When the flag is on, `IMPROVEMENT_HASH_SECRET` must be at least 32 characters after trimming. If it is not, `loadConfig()` throws, the process exits, and the service does not boot.
- When the flag is on and `DATABASE_URL` is set, the server builds the CaseProof account store and the Postgres improvement store. It also starts retention maintenance once right away and then every 15 minutes.
- Every improvement route needs an OIDC token with app role `viewer` or higher. It also needs exactly one active `caseproof_account_memberships` row for the token's user ID, joined to an active `caseproof_accounts` row. Zero rows, or more than one, gives `403 {"error":"exact_active_membership_required"}`. The admin candidate, release, and rollback routes also need membership role `owner` or `admin`.
- The user ID is the raw value of the claim named by `OIDC_USER_ID_CLAIM`. The Blueprint sets that to `sub`.
- One upload batch holds 1 to 100 events. If any event in a batch has `occurredAt` more than 90 days old (or more than 5 minutes in the future), the server rejects the whole batch with `400`.
- An authenticated `GET /v1/improvement/config` is not read-only on the database. The first call for an account inserts the built-in `builtin.v1` row into `improvement_workflow_configs`.

## Pre-Checks (Read-Only)

None of these needs a yes. They are unauthenticated GETs that send no data.

```sh
curl -sS -i https://api.cliniccasemanager.app/health
curl -sS -i https://api.cliniccasemanager.app/v1/improvement/config
```

Expected:

- `/health`: HTTP `200`, `ok: true`, `buildCommit` = `bd83734ad374e3650861c6f634242e5142edf01d`.
- `/v1/improvement/config`: HTTP `404` with body `{"error":"not_found"}`. This means the flag is off. An unknown route gives the same body, but the route is known to exist at `bd83734`.

If `buildCommit` is anything else, stop. This plan assumes `bd83734`.

### Migration-On-Start Flags (Confirm With Tina, Do Not Change)

Before any deploy, Tina reads these names and values in the Render dashboard Environment tab. Nobody changes them as part of this runbook.

| Name | Who reads it | Effect |
| --- | --- | --- |
| `RUN_MIGRATIONS_ON_START` | The server, at boot | If `true` and `DATABASE_URL` is set, the server runs every pending migration before it listens. The Blueprint value is `"false"`. |
| `ALLOW_AUTO_MIGRATIONS` | Only `scripts/web-sync-production-preflight.mjs` | An acknowledgement for the manual preflight. It has no effect on boot. |
| `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` | Only `scripts/web-sync-phi-production-gate.mjs` | An approval marker for the manual PHI gate. It has no effect on boot. |

What this means for migration 035 (`035_bounded_improvement_system.sql`):

- **If `RUN_MIGRATIONS_ON_START=false` (expected):** the deploy does not touch the schema. Migration 035 must already be applied. Nothing checks the schema at boot, so a missing 035 does not stop the service from booting. Instead, the first retention-maintenance run logs `Bounded improvement retention maintenance failed.` right after boot, and authenticated improvement requests return `500`. Step 5 is what proves 035 is present.
- **If `RUN_MIGRATIONS_ON_START=true`:** the runner from the `bd83734` tree takes a Postgres advisory lock, checks the append-only `ccm_schema_migrations` ledger, and applies every pending migration up to `038`. That can include 035, 036, 037, and 038, not just 035. Each migration runs in its own transaction. If the ledger table does not exist yet, the first run replays the whole rerunnable sequence and records receipts. Migration 037 fails closed if any user already has more than one active membership in one account. Any failure makes the process exit, so the deploy does not go live. Running migrations against the PHI database is a separate approved migration window (`docs/caseproof-production-migration-execution-plan.md`; `phi-production-runbook.md` "Backend Env"). This runbook does not include that window. If the value is `true`, stop and ask Tina.

**Recommended:** run Step 5 (read-only) before Step 1. It does not depend on the flag, and it shows early whether 035 and the membership row exist. If 035 is missing, stop. A migration window with its own **[TINA YES]** comes first.

## Step 1 — Enter The Hash Secret [TINA YES: secret entry]

1. On her own machine, Tina generates a random secret of at least 32 characters, for example `openssl rand -base64 48`. That command prints 64 characters.
2. In the Render dashboard, Tina adds `IMPROVEMENT_HASH_SECRET` with that value herself. If Render offers to save without deploying, she chooses that.
3. Never paste the value into chat, logs, tickets, docs, screenshots, or commits. Nobody else needs to see it.

**Order matters.** The secret goes in first. With the flag on and no valid secret, the service throws at boot.

**Rotating the secret later.** The server computes each contributor hash as HMAC-SHA256(secret, `improvement-v1\0` + accountId + `\0` + userId). A new secret gives the same person a new hash. As a result:

- Within the 90-day window, distinct-contributor counts count the same person twice. That can push a cohort past the five-contributor suppression threshold when it should still be suppressed.
- The canary bucket (the first 8 hex characters of the hash, mod 100) changes, so the person may move into or out of a 10% or 25% canary. Rows in `improvement_canary_assignments` under the old hash are left behind.
- Rows already stored keep their old hashes.
- Replay de-duplication is not affected. The event fingerprint does not include the hash.

Rotate only when there is a reason to, such as suspected exposure, and record the date.

## Step 2 — Enable The Flag [TINA YES: env change]

Tina sets `IMPROVEMENT_SYSTEM_ENABLED=true` on the same service.

If Render offers to save without deploying, save only. Do not pick a save-and-deploy option. On Jun 2, 2026, a saved env change on this service started a deploy of the then-current `main` (`phi-production-runbook.md`, cutover status). Today `main` is not the code that should run (see Step 3).

If the service is synced from a Render Blueprint, a later Blueprint sync would likely set the flag back to `"false"`, because `deploy/render/web-sync-phi-production.yaml` pins it. This plan does not verify whether Blueprint sync is used.

## Step 3 — Redeploy The Same Commit [TINA YES: deploy]

Tina starts a manual deploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d`. In the dashboard that is "Deploy a specific commit". Through the API it is a deploy with `commitId` set to that SHA.

Do **not** use "Deploy latest commit". Do **not** use "Clear build cache & deploy" (it builds the latest commit). Do **not** deploy `main`.

`main` (`9f1c40e9`) is six sync-backend commits ahead of `bd83734`. It ships:

- #149 (`14a38ab7`), which changes server pull positions;
- migrations `039_cdl_case_sync_changed_at.sql` and `040_cdl_case_sync_feed_index.sql`, which add `cdl_cases.sync_xid` and a concurrent index;
- dependency and validation changes.

Code on `main` queries `sync_xid`. With `RUN_MIGRATIONS_ON_START=false`, that column would not exist on the PHI database. With migrations on, 039 and 040 would run against PHI rows without their own review.

## Step 4 — Verify (No Yes Needed)

These are the same unauthenticated GETs as the pre-checks.

```sh
curl -sS -i https://api.cliniccasemanager.app/health
curl -sS -i https://api.cliniccasemanager.app/v1/improvement/config
```

| Result | Meaning | Action |
| --- | --- | --- |
| `/health` `200`, `buildCommit` = `bd83734…`, and config `401 {"error":"authentication_required"}` | Flag is on, the secret is accepted, and the right code is live | Continue |
| Config `404 {"error":"not_found"}` | Flag is still off, or the deploy did not pick up the env change | Re-check Step 2 and the deploy event. Do not loop deploys without a yes. |
| `/health` fails, `5xx`, or the deploy fails to boot | Most likely the secret is missing or shorter than 32 characters | Go to Rollback |
| `buildCommit` is not `bd83734…` | The wrong commit was deployed | Go to Rollback and redeploy `bd83734` |

Optional, read-only: Tina checks the deploy logs for `Bounded improvement retention maintenance failed.` If it appears, 035 is probably missing. Go to Rollback.

A `401` only proves the gate is open. It does not prove the schema or the membership. Steps 5 and 7 do.

## Step 5 — Read-Only Account And Schema Check [TINA YES: prod DB read]

Tina, or someone she names, opens a `psql` session to the PHI production database and runs only the statements below. Every statement is a `SELECT` inside a read-only transaction that ends with `ROLLBACK`. It selects no account IDs, display names, or user IDs.

`:'oidc_user_id'` is a psql variable for Tina's OIDC `sub` value. Set it in her own session with `\set oidc_user_id '<value>'`. Never write the value here or anywhere else.

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

-- 5a. Account tables (migration 018) and improvement tables (migration 035).
SELECT t.table_name, to_regclass('public.' || t.table_name) IS NOT NULL AS present
FROM (VALUES
  ('caseproof_accounts'),
  ('caseproof_account_memberships'),
  ('improvement_events'),
  ('improvement_daily_aggregates'),
  ('improvement_safety_signals'),
  ('improvement_workflow_configs'),
  ('improvement_evaluation_datasets'),
  ('improvement_evaluation_receipts'),
  ('improvement_candidates'),
  ('improvement_releases'),
  ('improvement_canary_assignments'),
  ('improvement_rollbacks')
) AS t(table_name)
ORDER BY t.table_name;

-- 5b. Migration ledger present? (NULL means no ledger; skip 5c.)
SELECT to_regclass('public.ccm_schema_migrations') AS migration_ledger;

-- 5c. Run only if 5b is not NULL.
SELECT version, filename, applied_at
FROM public.ccm_schema_migrations
WHERE version IN (18, 35, 37)
ORDER BY version;

-- 5d. Informational: migration 037 one-active-membership index.
SELECT to_regclass('public.caseproof_account_memberships_account_user_active_idx') IS NOT NULL
  AS active_scope_index_present;

-- 5e. Active memberships for Tina's OIDC user, using the same join and filters the server uses.
SELECT membership.role,
       account.kind AS account_kind,
       account.environment,
       account.synthetic,
       COUNT(*) AS active_rows
FROM caseproof_account_memberships membership
INNER JOIN caseproof_accounts account
  ON membership.account_id = account.id
 AND membership.account_kind = account.kind
 AND membership.synthetic = account.synthetic
WHERE membership.user_id = :'oidc_user_id'
  AND membership.deleted_at IS NULL
  AND membership.status = 'active'
  AND account.deleted_at IS NULL
  AND account.status = 'active'
GROUP BY membership.role, account.kind, account.environment, account.synthetic;

ROLLBACK;
```

Expected:

- 5a: all twelve tables `present = true`. If any `improvement_*` table is missing, 035 is not applied. Stop, roll back (or keep the flag off), and plan a separate migration window.
- 5c: if the ledger exists, rows for `18` and `35`.
- 5e: exactly **one** row with `active_rows = 1` and `role` of `viewer`, `operator`, `admin`, or `owner`. The admin routes need `owner` or `admin`. For this PHI production database, expect `environment = production` and `synthetic = false`.
- 5e returns zero rows: go to Step 6.
- 5e returns more than one row, or `active_rows > 1`: stop. The server fails closed (`403`). Removing extra rows is a production write that needs its own reviewed plan.

## Step 6 — Create Account And Membership, Only If Step 5 Found None [TINA YES: prod DB write]

This step is needed only if 5e returned zero rows. Creating a `caseproof_accounts` row and a `caseproof_account_memberships` row is a production database write.

No application route or admin script in this repository creates production accounts or memberships:

- The `/v1/caseproof/account-scopes` routes are read-only.
- `scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs` inserts only `demo`/`test` synthetic rows into an isolated synthetic rehearsal database. It must not be pointed at production.

A reviewed one-off SQL change has to be drafted, reviewed, and approved separately. It must:

- run inside a single transaction, after a backup or snapshot is confirmed;
- satisfy migration 018:
  - account `kind` is one of `va_clinic`, `doctor_office`, `dental_lab`, `platform_admin`;
  - `environment = 'production'`, `synthetic = false`, `status = 'active'`;
  - `display_name` is 1 to 160 characters;
  - the membership FK on `(account_id, account_kind, synthetic)` matches the account;
- set `user_id` to the exact OIDC `sub` value;
- set the membership role to `viewer` or higher (`owner` or `admin` if the admin routes are wanted);
- leave the user with exactly one active membership across all accounts.

This runbook deliberately contains no ready-to-run `INSERT`. After the write, re-run Step 5. It is read-only.

## Step 7 — Upload From The Device (Tina Action)

On the iPhone, Tina opens **More > Improvement > Upload now**.

- Build 617 (head `2c8a0b14`) is unchanged from `main` in this path. Each tap does three things. It fetches `/v1/improvement/config`. It reserves **one** batch of up to 100 events and posts it. It acknowledges, and so deletes, those events on the device only when the receipt matches the batch. The server limit is also 100 events per batch.
- About 4,425 queued events need about **45 taps**. Each successful tap shows `Upload complete: N accepted, M already received.` Keep tapping until it shows `No queued improvement events to upload.`
- If a tap fails, the reserved batch stays on the device and is re-sent on the next tap. The server de-duplicates by event ID.
- An event right at the 90-day edge can make one batch fail with "could not be verified". The next tap prunes it and continues.
- The global rate limit defaults to 300 requests per minute, so normal tapping is fine.
- Instead of tapping, Tina can wait for a new build with batched upload, which is another worker's draft. **[TINA YES: new build]**

What the device messages mean:

| Message | Server cause | Next step |
| --- | --- | --- |
| "Improvement upload is unavailable…" | `404` (flag off), `429`, or `5xx` | Run the Step 4 probe. If config is `404`, the flag is off. If it is `5xx`, check Step 5 or roll back. |
| "…could not verify one exact account scope…" | `403` | Step 5e; Step 6 |
| "…Sign in again before uploading." | `401` with a token | Sign in again in web sync settings |

### Device Don'ts

- Do **not** turn off Collection ("Help improve import workflow"). Turning it off deletes every queued event, the active reservation, and the acknowledgement history.
- Do **not** delete or reinstall the app. The queue lives in app storage.
- Do **not** use "Disconnect and Clear Local Sync State". The diagnosis did not trace whether it touches the queue, and the upload needs the saved sign-in anyway.
- The queue holds at most 10,000 events or 5 MB, and events expire after 90 days. The oldest events keep aging out until they are uploaded.

## Rollback [TINA YES: env change + deploy]

1. Tina sets `IMPROVEMENT_SYSTEM_ENABLED=false`. If Render offers to save without deploying, save only.
2. Tina manually deploys `bd83734ad374e3650861c6f634242e5142edf01d` again with "Deploy a specific commit". Never use latest or `main`.
3. Verify:
   - `/health` returns `200` with `buildCommit` = `bd83734…`;
   - `GET /v1/improvement/config` returns `404 {"error":"not_found"}`.

After rollback:

- **Rows already uploaded stay in the database.** Retention maintenance runs only while the flag is on, because the improvement store is built only when it is on. With the flag off, nothing deletes or ages out `improvement_events` (90 days after `occurredAt`) or `improvement_daily_aggregates` (13 months after the day). If the flag is turned on again, maintenance runs at boot and deletes whatever has expired. Removing rows sooner is a separately approved production write.
- **The device keeps unsent events.** A `404` makes upload stop before it reserves a batch, so nothing is dequeued or deleted. Events still expire on the device after 90 days.
- **Leaving `IMPROVEMENT_HASH_SECRET` in place is harmless.** It is read only when the flag is on. Keeping it also keeps contributor hashes stable if the flag is turned on again.

## What `bd83734` Contains And What It Still Needs

`bd83734` already contains everything the upload needs. That includes `POST /v1/improvement/events/batch`, `GET /v1/improvement/config`, `GET /v1/improvement/summary`, the `POST /v1/improvement/admin/{candidates,releases,rollbacks}` routes, and migration 035. They all came in `98bcbab6`, which is an ancestor of `bd83734`. Upload works with no new code.

It does **not** contain:

- **Draft (a), the gate/preflight override.** `scripts/web-sync-phi-production-gate.mjs` and `scripts/web-sync-production-preflight.mjs` both FAIL unless `IMPROVEMENT_SYSTEM_ENABLED=false`, at `bd83734` and on `main`. **Finding:** no deploy runs them.
  - The Render build is the Docker image from `rootDir: sync-backend`. That build context does not include `scripts/`, and the image starts with `node dist/server.js`.
  - No `.github/workflows` file runs either script.
  - They are manual: `npm run preflight:production` and `npm run preflight:phi-production`.

  So the switch-on does not need draft (a). But any later manual preflight or PHI gate run, such as steps 4 and 9 of `phi-production-runbook.md` "Required Sequence", will FAIL while the flag is on, until draft (a) lands.
- **Draft (c), the analysis-run route.** `analyzeImprovementOpportunity` and `evaluateImprovementComparison` are called only from their unit test, so the server analysis step needs (c). Shipping it means deploying a commit newer than `bd83734`. If that commit is built from `main`, it also carries #149 and migrations 039/040. There are two options, and each is its own **[TINA YES: deploy]**:
  1. Deploy #149 and 039/040 on purpose, after their own review and an approved migration window.
  2. Cut a release branch from `bd83734` plus cherry-picked (c).
- **iOS apply-config and rollback.** The app fetches the config only to validate it. Nothing on the device applies it, and there is nothing on the device to roll back. This needs a new build. **[TINA YES: new build]**

## Approval Checklist

Each line is a separate yes, given at the time of the step:

- [ ] **Secret entry** — Tina generates `IMPROVEMENT_HASH_SECRET` and enters it in the Render dashboard herself (Step 1).
- [ ] **Env change (enable)** — `IMPROVEMENT_SYSTEM_ENABLED=true`, saved without deploying (Step 2).
- [ ] **Deploy (`bd83734`)** — manual deploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d` (Step 3).
- [ ] **Prod DB read** — the read-only Step 5 SQL against the PHI production database.
- [ ] **Prod DB write (only if needed)** — a separately reviewed one-off account and membership SQL, only if Step 5e found zero rows (Step 6).
- [ ] **New build (only if wanted)** — an iOS build with batched upload and/or config apply and rollback (Step 7; "What `bd83734` Contains").
- [ ] **Rollback env change + deploy** — `IMPROVEMENT_SYSTEM_ENABLED=false` and a redeploy of `bd83734` (Rollback).
