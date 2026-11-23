# Bounded Improvement Production Switch-On Runbook

This runbook is a plan. It is not a deployment approval by itself.

**Authorization on record.** Tina Whatley, Nov 23, 2026, 11:43 AM CT (America/Chicago): "Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)."

That decision covers writing this plan and the related draft code. It does not cover running any step. Every step marked **[TINA YES]** needs Tina's own, separate, explicit yes at the time it is run. A yes for one step does not carry over to the next step or to a later attempt.

Synthetic examples only. Do not put real names, patient identifiers, OIDC user IDs, account IDs, secret values, tokens, database URLs, raw logs, or screenshots in this file, in chat, in tickets, or in commits.

## Target

- Render service: `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`)
- Public API: `https://api.cliniccasemanager.app`
- Live commit: `bd83734ad374e3650861c6f634242e5142edf01d`, deploy `dep-da59u5qjobas73e1qi5g`, Aug 23, 2026. This comes from the Nov 23, 2026 read-only diagnosis (Render GET calls plus a `/health` probe). It is not re-read by this plan.
- The Render service ID and deploy ID above are non-secret infrastructure IDs. They are kept on purpose so the target can be checked exactly. They are not secrets, account IDs, or patient data.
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

## Known Blocker: The PHI Gate Requires iPhone Sync Off [TINA YES: gate decision]

**Status: switch-on is BLOCKED before secret entry (Step 1).** Nothing in Steps 1 through 3 starts until Tina records the decision below.

Step 1A is currently **known to FAIL**:

- At `bd83734`, on `main`, and in draft (a), `scripts/web-sync-phi-production-gate.mjs` fails `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` unless it is `false`. The message is "the backend iPhone sync API is not approved for this gate."
- Production has had `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` since 2026-06-02, with the owner's explicit approval (`phi-production-runbook.md`, PHI Production Resources).
- Draft (a)'s preflight runs the same PHI gate when `IMPROVEMENT_SYSTEM_ENABLED=true`. So the same check makes **both** scripts fail.

This runbook does not change any gate. Tina chooses exactly one of:

1. **Approve a gate change.** A separately reviewed change to the PHI gate recognizes her 2026-06-02 iPhone sync approval. Then re-run Step 1A from a checkout with that change, using the real value `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. Both scripts must report `PASS`.
2. **Waive this one check, in writing.** Tina waives only the pre-existing `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` check, for this switch-on only. Every other check must still pass. See Step 1A for what option 2 can and cannot show.

**Never substitute `false` locally.** Setting `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` in a local env file to get a `PASS` would check a configuration that is not the production one. That would make the verification invalid. Use the real value, `true`, in both options.

**This is a procedural gate.** Neither gate script runs during the Render build or deploy. The Render image is built from `rootDir: sync-backend`, so it does not include `scripts/`, and it starts with `node dist/server.js`. No `.github/workflows` file runs either script (see "What `bd83734` Contains"). A failing gate does not stop a deploy. The stop exists only because this runbook says so, which means it depends on people following it.

Record the choice (1 or 2), the date, and, for option 2, the written waiver (no values) before Step 1.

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

**Recommended:** run Step 5 (read-only) before Step 1. It does not depend on the flag, and it shows early whether 035 and the membership row exist. If 035 is missing, stop. A migration window with its own **[TINA YES: migration window]** comes first. That window is outside this runbook.

### Saving Env Changes Without A Deploy (Required Before Any Save)

On Jun 2, 2026, a saved env change on this service started a deploy of the then-current `main` (`phi-production-runbook.md`, cutover status). `main` is not the code that should run (see Step 3).

Before Tina saves **any** env change in this runbook (the secret in Step 1, the flag in Step 2, or the flag in Rollback), she first opens the Render Environment editor and confirms that it offers a save option that does not start a deploy. She confirms this before typing or pasting a value.

- If such an option is there, use only that option. Do not pick any option that saves and deploys.
- If the editor offers only save-and-deploy, **stop before saving**. Do not save. Ask Tina how to proceed. A save that deploys `main` is exactly what this runbook must avoid.
- After each save, Tina checks the service Events list. If a deploy started anyway, treat it as the wrong commit (Step 4) and ask Tina before doing anything else.

## Step 1 — Enter The Hash Secret [TINA YES: secret entry]

Prerequisite: Tina has recorded the gate decision ("Known Blocker"). Without it, stop here. Do not generate or enter the secret.

1. On her own machine, Tina generates a random secret of at least 32 characters, for example `openssl rand -base64 48`. That command prints 64 characters.
2. Tina confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If there is none, stop here.
3. In the Render dashboard, Tina adds `IMPROVEMENT_HASH_SECRET` with that value herself, using only the save-without-deploy option.
4. Never paste the value into chat, logs, tickets, docs, screenshots, or commits. Nobody else needs to see it.

**Order matters.** The secret goes in first. With the flag on and no valid secret, the service throws at boot.

**Rotating the secret later.** The server computes each contributor hash as HMAC-SHA256(secret, `improvement-v1\0` + accountId + `\0` + userId). A new secret gives the same person a new hash. As a result:

- Within the 90-day window, distinct-contributor counts count the same person twice. That can push a cohort past the five-contributor suppression threshold when it should still be suppressed.
- The canary bucket (the first 8 hex characters of the hash, mod 100) changes, so the person may move into or out of a 10% or 25% canary. Rows in `improvement_canary_assignments` under the old hash are left behind.
- Rows already stored keep their old hashes.
- Replay de-duplication is not affected. The event fingerprint does not include the hash.

Rotate only when there is a reason to, such as suspected exposure, and record the date.

## Step 1A — Gate And Preflight PASS Against The Proposed Env (Prerequisite For Step 2)

At `bd83734` and on `main`, `scripts/web-sync-phi-production-gate.mjs` and `scripts/web-sync-production-preflight.mjs` FAIL unless `IMPROVEMENT_SYSTEM_ENABLED=false`. Both are in `phi-production-runbook.md` "Required Sequence" (steps 4 and 9). Draft (a) (branch `eddie/improvement-gate-override`) changes both scripts to accept `IMPROVEMENT_SYSTEM_ENABLED=true` when `IMPROVEMENT_HASH_SECRET` is at least 32 characters after trimming. The same rule is in `config.ts`. Draft (a) keeps the PHI gate's `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` check, so against the real production env this step is **known to FAIL** until Tina makes the gate decision ("Known Blocker").

Step 2 does not start until Step 1A has a recorded result under that decision (option 1 or option 2 below), against the proposed env:

1. Tina uses a local checkout of the reviewed draft (a) commit and records that commit SHA. The scripts are not in the Render Docker image (`rootDir: sync-backend`; start command `node dist/server.js`). This check therefore does not change what is deployed. The backend stays pinned to `bd83734`.
2. On her own machine, Tina updates the two untracked gate env files that `phi-production-runbook.md` already uses: `.env.phi-production-preflight.local` (preflight) and `.env.phi-production.local` (PHI gate), at the checkout root. Both match `.env.*.local` in `.gitignore`. Each file holds the current Render values plus the proposed change: `IMPROVEMENT_SYSTEM_ENABLED=true` and the Step 1 `IMPROVEMENT_HASH_SECRET`. Tina enters the values herself. Nobody else sees them, and the files are never committed, attached, or pasted anywhere.
3. From `sync-backend/` in that checkout:

   ```sh
   npm run preflight:production -- --env-file ../.env.phi-production-preflight.local
   npm run preflight:phi-production -- --env-file ../.env.phi-production.local
   ```

   Both scripts only read the process env and the file. They import only `node:fs`, `node:path`, and `node:url`, and they make no network or database calls. Their reports print variable names, safe hostnames, and actions, never secret values. Share only `PASS`/`FAIL` and the names of any failed checks.
4. Never commit the files. `phi-production-runbook.md` says: "Do not commit tokens or env files."

The env files hold the **real** production values. That includes `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. Never change it to `false` to get a `PASS` ("Known Blocker").

**Option 1 (gate change approved).** Run from a checkout that includes draft (a) and the separately reviewed gate change, and record both SHAs. Both scripts must report `PASS`. Any `FAIL` stops Step 2, including a FAIL for a check unrelated to improvement. Resolving unrelated failures is outside this runbook. Record the date, the SHAs, and the two PASS results (no values) before Step 2.

**Option 2 (one check waived in writing).** The PHI gate's only failed check must be `IPHONE_BIDIRECTIONAL_SYNC_ENABLED`. Any other failed name stops Step 2. Before choosing option 2, Tina must know what it leaves unverified, and her written waiver must say so too:

- When the PHI gate fails, draft (a)'s preflight reports `IMPROVEMENT_SYSTEM_ENABLED` as failed ("must pass scripts/web-sync-phi-production-gate.mjs"), then returns early.
- So under option 2 the preflight never runs draft (a)'s four improvement target checks: `VITE_API_BASE_URL`, `CORS_ORIGIN`, `VITE_OIDC_REDIRECT_URI`, and `DATABASE_URL`.
- That means option 2 **cannot show** that every other check passed. The preflight's failed names must be exactly `IMPROVEMENT_SYSTEM_ENABLED`, but those four checks stay unverified.
- Option 1 does not have this gap.

Record the date, the draft (a) SHA, the waiver, and the exact failed-check names (no values) before Step 2.

This check does not need draft (a) to be merged or deployed. It needs draft (a) to be reviewed.

## Step 2 — Enable The Flag [TINA YES: env change]

Prerequisites: Step 1 is done. Step 1A recorded either `PASS` from both scripts (option 1) or the option 2 result plus Tina's written waiver, all against the proposed env with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`.

Tina first confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If the editor offers only save-and-deploy, stop before saving. Then she sets `IMPROVEMENT_SYSTEM_ENABLED=true` on the same service, using only the save-without-deploy option.

If the service is synced from a Render Blueprint, a later Blueprint sync would likely set the flag back to `"false"`, because `deploy/render/web-sync-phi-production.yaml` pins it. This plan does not verify whether Blueprint sync is used.

## Step 3 — Redeploy The Same Commit [TINA YES: deploy]

Tina starts a manual deploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d`. In the dashboard that is "Deploy a specific commit". Through the API it is a deploy with `commitId` set to that SHA.

Do **not** use "Deploy latest commit". Do **not** use "Clear build cache & deploy" (it builds the latest commit). Do **not** deploy `main`.

`main` (`9f1c40e9`) is six sync-backend commits ahead of `bd83734`. It ships:

- #149 (`14a38ab7`), which changes server pull positions;
- migrations `039_cdl_case_sync_changed_at.sql` and `040_cdl_case_sync_feed_index.sql`, which add `cdl_cases.sync_xid` and a concurrent index;
- dependency and validation changes.

Code on `main` queries `cdl_cases.sync_xid` (`sync-backend/src/db/postgres.ts`). Migration 039 adds that column. If 039 has not been applied to the PHI database, those queries fail. `RUN_MIGRATIONS_ON_START=false` only says what boot will do. It does not say which migrations a separate window has already applied, and this plan has not checked whether 039 is present. With migrations on, a `main` deploy would run any pending 039 and 040 against PHI rows without their own review. Pinning `bd83734` avoids both: that code does not use `sync_xid`, and its migration set ends at `038`.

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

Tina, or someone she names, opens a `psql` session to the PHI production database and runs only the statements below. Apart from `BEGIN READ ONLY`, `SET LOCAL statement_timeout`, and `ROLLBACK`, every statement is a `SHOW` or a `SELECT`. All `SELECT`s run inside a read-only transaction that ends with `ROLLBACK`. Nothing selects account IDs, display names, or user IDs. 5f returns one boolean only.

Each run of Step 5 is its own yes. The early run before Step 1, and the repeat after Step 6, each need a fresh **[TINA YES: prod DB read]**.

### 5.0 Before Entering Any Identifier

The block needs two private values:

- `oidc_user_id`: Tina's OIDC `sub` value. That is the raw value of the claim named by `OIDC_USER_ID_CLAIM`.
- `target_account_id`: the `caseproof_accounts` ID of the account the uploads are meant to land in. It must come from a source other than this query: the account's own provisioning record, or the reviewed Step 6 change record if Step 6 created a new account after separate confirmation. If no such record exists, stop. Reading the ID off the one membership found in the database would not be independent. It is also not independent to adopt a new account ID only because 5e found no membership (Step 6). On the early run, if no target record exists yet, press Enter to leave it empty. 5f then returns `false`. That is expected on that run.

psql substitutes both values into the SQL text it sends to the server. To keep them out of history and logs:

- Enter them only with the `\prompt` lines in 5.1. psql keeps the `\prompt` line in its command history but not the typed answer. Do not use `\set` with a literal value. Do not pass them with `-v` on the command line, because the shell keeps a history.
- The terminal shows the value while it is typed. Use a private screen. Do not screen share or record.
- Start `psql` without `-a`, `-e`, `-E`, or `-L`. Do not set `ECHO` to `queries` or `all`. Any of these would print or log the substituted SQL.
- Steps 5e and 5f still send both values to the server as SQL literals. Even a successful read can be captured, by sampling, auditing, or query capture. A failed one can be captured too. So **before entering any value**, confirm the logging setup in 5.0a. If anything there is unsafe, unknown, or refused, **stop before 5.1** and ask Tina. Changing these settings is a separate database-configuration change, and it is outside this runbook.

### 5.0a Logging Check, Before Entering Values

Run these statements on their own in the same session, before 5.1. They contain no identifiers. An error here (for example "unrecognized configuration parameter" or "permission denied") cannot leak the values, because they have not been entered yet.

```sql
SHOW server_version;
SHOW log_statement;
SHOW log_min_duration_statement;
SHOW log_min_duration_sample;
SHOW log_transaction_sample_rate;
SHOW log_min_error_statement;
SHOW shared_preload_libraries;
SHOW session_preload_libraries;
SHOW local_preload_libraries;
SELECT extname FROM pg_extension WHERE extname IN ('pgaudit', 'pg_stat_statements', 'auto_explain') ORDER BY extname;
```

Continue to 5.1 only if **every** line below holds:

| Setting | Required | Why |
| --- | --- | --- |
| `log_statement` | `none`, `ddl`, or `mod` | None of these log a plain `SELECT`. `all` does. |
| `log_min_duration_statement` | `-1` | Any other value logs statements that run at least that long. `0` logs every statement. |
| `log_min_duration_sample` | `-1`, or "unrecognized" before PostgreSQL 13 | It samples completed statements over a duration. It was added in PostgreSQL 13. |
| `log_transaction_sample_rate` | `0` | Any value above `0` logs every statement of a sampled fraction of transactions, in full. |
| `log_min_error_statement` | `panic` | It logs the text of a failed statement at or above this level. The default is `error`. Statement timeouts and Ctrl-C cancels are `ERROR`-level, so with the default, the block's own `statement_timeout` could put both literals in the log. Only `panic` excludes `ERROR` and `FATAL`. |
| `shared_preload_libraries`, `session_preload_libraries`, `local_preload_libraries` | none of them lists `pgaudit`, `auto_explain`, or `pg_stat_statements` | `pgaudit` can log statement text. `auto_explain` can log query text with plans. |
| `pg_extension` query | no rows | An installed `pgaudit` or `pg_stat_statements` may be capturing statements. |
| Managed query capture | Tina confirms in the Render dashboard that no query capture or query-insight feature is on for this database | This plan has not checked what Render captures. If it is unknown, it counts as on. |

Notes:

- `SHOW` reports the effective value for this session, including any per-role or per-database overrides.
- A non-superuser may get `permission denied` on `shared_preload_libraries`. That counts as unknown: stop.
- **`pg_stat_statements` is not treated as safe.** The PostgreSQL docs say it normally replaces constants with symbols such as `$1`. The same docs also say that queries "may be observed with constant values" (for example, when entries are deallocated at a high rate). Its presence is a stop, and Tina decides.
- On a server with default settings, `log_min_error_statement` is `error`. So expect this check to **stop the run** until Tina decides how to proceed.
- If any statement in the 5.2 block errors anyway, assume the values may be in the server log, and tell Tina.

### 5.1 Enter The Two Values

Type these two lines one at a time, and answer each prompt before the next line. Do not paste them as part of the block below. `\prompt` reads its answer from the terminal, so a pasted line that follows it could be taken as the answer.

```sql
\prompt 'OIDC sub (answer is not saved in history): ' oidc_user_id
\prompt 'Target account ID, or Enter if none yet: ' target_account_id
```

These are client-side `psql` commands. Nothing is sent to the server until the block below runs.

### 5.2 The Read-Only Block

Paste this block as a whole. The `\if` guards mean a missing migration ledger or missing account tables skips only the statements that need them. Nothing errors, so the transaction is not aborted and the later checks still run.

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

-- 5b. Which later checks can run.
SELECT to_regclass('public.ccm_schema_migrations') IS NOT NULL AS has_migration_ledger,
       (to_regclass('public.caseproof_accounts') IS NOT NULL
        AND to_regclass('public.caseproof_account_memberships') IS NOT NULL) AS has_account_tables
\gset
\echo 5b has_migration_ledger = :has_migration_ledger, has_account_tables = :has_account_tables

-- 5c. Ledger receipts. Runs only if the ledger exists.
\if :has_migration_ledger
SELECT version, filename, applied_at
FROM public.ccm_schema_migrations
WHERE version IN (18, 35, 37)
ORDER BY version;
\else
\echo 5c skipped: no ccm_schema_migrations ledger.
\endif

-- 5d. Informational: migration 037 one-active-membership index.
SELECT to_regclass('public.caseproof_account_memberships_account_user_active_idx') IS NOT NULL
  AS active_scope_index_present;

\if :has_account_tables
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

-- 5f. Is the sole active membership in the intended production account? One boolean only.
SELECT COUNT(*) = 1
       AND COALESCE(bool_and(account.id::text = lower(btrim(:'target_account_id'))
                             AND account.environment = 'production'
                             AND account.synthetic = false), false)
       AS intended_production_account
FROM caseproof_account_memberships membership
INNER JOIN caseproof_accounts account
  ON membership.account_id = account.id
 AND membership.account_kind = account.kind
 AND membership.synthetic = account.synthetic
WHERE membership.user_id = :'oidc_user_id'
  AND membership.deleted_at IS NULL
  AND membership.status = 'active'
  AND account.deleted_at IS NULL
  AND account.status = 'active';
\else
\echo 5e and 5f skipped: account tables are missing, so migration 018 is not applied.
\endif

ROLLBACK;
```

`account.id` is a `uuid`. 5f compares its text form with the typed value, so a mistyped or empty value gives `false` instead of a cast error.

Why 5f is needed: on both `bd83734` and `main`, the server takes the account ID from the user's one active membership and stores uploads under it. Exactly one membership proves uniqueness. It does not prove that the membership is in the right account. Two production accounts can have the same kind, environment, and `synthetic` value.

Expected:

- 5.0a: every logging line holds, confirmed before 5.1, or stop.
- 5a: all twelve tables `present = true`. If any `improvement_*` table is missing, 035 is not applied. Stop, roll back (or keep the flag off), and plan a separate migration window.
- 5b/5c: if the ledger exists, 5c shows rows for `18` and `35`. If it does not, 5c is skipped and the other checks still run.
- 5e: exactly **one** row with `active_rows = 1` and `role` of `viewer`, `operator`, `admin`, or `owner`. The admin routes need `owner` or `admin`. For this PHI production database, expect `environment = production` and `synthetic = false`.
- 5e returns zero rows: go to Step 6. This zero-row result from 5e is the only way into Step 6. A device `403` alone is not (see Step 7). Zero rows shows only that this `sub` has no active membership. It does **not** show that the target account is missing.
- 5e returns more than one row, or `active_rows > 1`: stop. The server fails closed (`403`). Removing extra rows is a production write that needs its own reviewed plan.
- 5f: must be `true` before Step 7. That means exactly one active membership, its account ID equals the independently confirmed target, `environment = 'production'`, and `synthetic = false`. If 5f is `false` while 5e shows one row, stop. The uploads would land in an account that is not the confirmed target. Fixing that is a production write with its own reviewed plan.

## Step 6 — Provision The Membership In The Established Target, Only If Step 5 Found None [TINA YES: prod DB write]

This step is needed only if a Step 5 run returned zero rows in 5e. That zero-row 5e result is the only way into this step. A device `403` is not enough on its own, because it can also mean `insufficient_role` (Step 7). Any insert into `caseproof_account_memberships` or `caseproof_accounts` is a production database write.

**Keep the target fixed.** Zero memberships for this `sub` does not mean the intended account is missing. The account's provisioning record (5.0) may name an account that already exists in production. Before any SQL is drafted, Tina establishes the target account from that independent record. The target then stays the same through provisioning and the 5f re-check. It is never replaced by whatever ID the write produces.

Pick the path from the target record, not from 5e:

1. **The target account exists (the default).** The provisioning record names an existing account. The reviewed change is **membership-only**: one `caseproof_account_memberships` row for this `sub` in that account. It creates no account. Nothing in this step reads or prints the account ID from the database. The record supplies it, and 5f checks it.
2. **A new account is intended.** Take this path only if Tina separately confirms, in writing, that a **new** production account is intended, and that no existing account is the target. That confirmation is part of this step's **[TINA YES: prod DB write]**, and it is recorded in the change record. Only then may the change create an account and its membership. The new account ID, recorded in the reviewed change record, becomes the target from then on.

If the target record is missing, or it is unclear whether the target account exists, stop. Do not create an account to make 5f pass. A new account would make 5f `true` against its own ID while the intended account stays without a member. Uploads would then go to a duplicate account.

No application route or admin script in this repository creates production accounts or memberships:

- The `/v1/caseproof/account-scopes` routes are read-only.
- `scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs` inserts only `demo`/`test` synthetic rows into an isolated synthetic rehearsal database. It must not be pointed at production.

A reviewed one-off SQL change has to be drafted, reviewed, and approved separately. It must:

- state which path it is (1, membership-only in the existing target; or 2, new account after separate confirmation);
- run inside a single transaction, after a backup or snapshot is confirmed;
- satisfy migration 018:
  - path 1: the target account is `environment = 'production'`, `synthetic = false`, `status = 'active'`, and not deleted. If it is not, stop. Changing the account is outside this step;
  - path 2 only: account `kind` is one of `va_clinic`, `doctor_office`, `dental_lab`, `platform_admin`; `environment = 'production'`, `synthetic = false`, `status = 'active'`; `display_name` is 1 to 160 characters;
  - the membership FK on `(account_id, account_kind, synthetic)` matches the target account;
- set `user_id` to the exact OIDC `sub` value;
- set the membership role to `viewer` or higher (`owner` or `admin` if the admin routes are wanted);
- leave the user with exactly one active membership across all accounts;
- path 1: use the target account ID from the provisioning record. Path 2: record the new account ID in the reviewed change record. Both records stay private. That record is the independent source for `target_account_id` in Step 5.

This runbook deliberately contains no ready-to-run `INSERT`. After the write, re-run Step 5. It is read-only, and it needs its own fresh **[TINA YES: prod DB read]**. Enter the same established target in 5.1. 5e must show one row, and 5f must be `true`.

## Step 7 — Upload From The Device (Tina Action)

Prerequisite: the latest Step 5 run showed exactly one 5e row and `5f intended_production_account = true`. Without that, do not upload.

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
| "…could not verify one exact account scope…" | `403`. This is either `insufficient_role` or `exact_active_membership_required`. The device shows the same message for both. | First check the app role, then membership. See below. |
| "…Sign in again before uploading." | `401` with a token | Sign in again in web sync settings |

**Diagnosing a `403`.** On both `bd83734` and `main`, every improvement route runs the app-role check (`requireRole(config, "viewer")`, which returns `403 {"error":"insufficient_role"}`) before it looks up any membership. So a `403` can mean either cause:

1. **App role first, from the device session.** The web dashboard's `/v1/me` result checks only the browser's token. It does not show the role or subject of the iPhone's token, even for the same Microsoft account and API audience. So use a backend `/v1/me` result for the **device** session:
   - On the iPhone, Tina signs in again in web sync settings with Microsoft Entra. After the device-code sign-in, the app calls the backend's `/v1/me` with the device's new token (`verifyOIDCSessionWithBackend`).
   - On success, the app shows "Microsoft Entra sign-in verified by the backend as *role*". On this host, `/v1/me` accepts only `viewer`, `operator`, or `admin`. So that message means the device token's app role is `viewer` or higher.
   - The improvement upload uses the same saved sign-in session.
   - The app also saves the backend-returned user ID (the `OIDC_USER_ID_CLAIM` value, `sub`) in the "Local account label" field. Tina privately checks that it equals the `sub` she enters in 5e. Do not screenshot, share, or copy it anywhere else.
   - That sign-in also saves the sync settings and turns sync and automatic sync back on, as every device sign-in does.
   - If the device sign-in fails with a role error, or shows a role other than those three, fix the Entra app-role assignment. That is not a membership problem, and Step 6 does not apply.
   - If the label and the 5e `sub` differ, stop. 5e and 5f checked a different user than the device.
   - **If device-session `/v1/me` evidence is not available** (Tina does not re-sign in, or the result is unclear), leave the device-role diagnosis **open**. Do not treat the role as confirmed, and do not go to Step 6 on the strength of the `403`.
2. **Membership second.** Only after the device role and subject are confirmed, run Step 5 again (fresh **[TINA YES: prod DB read]**, the conditional "device `403`" box in the checklist). Go to Step 6 only if 5e returns zero rows. If 5e shows one row but 5f is `false`, stop (Step 5 "Expected").

### Device Don'ts

- Do **not** turn off Collection ("Help improve import workflow"). Turning it off deletes every queued event, the active reservation, and the acknowledgement history.
- Do **not** delete or reinstall the app. The queue lives in app storage.
- Do **not** use "Disconnect and Clear Local Sync State". The diagnosis did not trace whether it touches the queue, and the upload needs the saved sign-in anyway.
- The queue holds at most 10,000 events or 5 MB, and events expire after 90 days. The oldest events keep aging out until they are uploaded.

## Rollback [TINA YES: env change] [TINA YES: deploy]

1. Tina first confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If the editor offers only save-and-deploy, stop before saving and ask Tina. Otherwise she sets `IMPROVEMENT_SYSTEM_ENABLED=false` using only the save-without-deploy option. **[TINA YES: rollback env change]**
2. **[TINA YES: rollback deploy]** Tina manually deploys `bd83734ad374e3650861c6f634242e5142edf01d` again with "Deploy a specific commit". Never use latest or `main`.
3. Verify:
   - `/health` returns `200` with `buildCommit` = `bd83734…`;
   - `GET /v1/improvement/config` returns `404 {"error":"not_found"}`.

After rollback:

- **Rows already uploaded stay in the database.** Retention maintenance runs only while the flag is on, because the improvement store is built only when it is on. With the flag off, nothing deletes or ages out `improvement_events` (90 days after `occurredAt`) or `improvement_daily_aggregates` (13 months after the day). If the flag is turned on again, maintenance runs at boot and deletes whatever has expired. Removing rows sooner is a separately approved production write.
- **The device keeps unsent events.** A `404` makes upload stop before it reserves a batch, so nothing is dequeued or deleted. Events still expire on the device after 90 days.
- **Leaving `IMPROVEMENT_HASH_SECRET` in place is harmless.** `loadConfig()` still reads and trims it at every boot, on both `bd83734` and `main`, even with the flag off. With the flag off, the 32-character check is skipped and no contributor hash is computed, because the improvement routes answer `404` and no improvement store is built. Keeping the same value means the same person gets the same contributor hash if the flag is turned on again.

## What `bd83734` Contains And What It Still Needs

`bd83734` already contains everything the upload needs. That includes `POST /v1/improvement/events/batch`, `GET /v1/improvement/config`, `GET /v1/improvement/summary`, the `POST /v1/improvement/admin/{candidates,releases,rollbacks}` routes, and migration 035. They all came in `98bcbab6`, which is an ancestor of `bd83734`. Upload works with no new code.

It does **not** contain:

- **Draft (a), the gate/preflight override.** `scripts/web-sync-phi-production-gate.mjs` and `scripts/web-sync-production-preflight.mjs` both FAIL unless `IMPROVEMENT_SYSTEM_ENABLED=false`, at `bd83734` and on `main`. **Finding:** no deploy runs them.
  - The Render build is the Docker image from `rootDir: sync-backend`. That build context does not include `scripts/`, and the image starts with `node dist/server.js`.
  - No `.github/workflows` file runs either script.
  - They are manual: `npm run preflight:production` and `npm run preflight:phi-production`.

  So the deploy itself does not need draft (a), and the backend stays pinned to `bd83734`. But the preflight and the PHI gate are steps 4 and 9 of `phi-production-runbook.md` "Required Sequence". With the flag on, they FAIL at `bd83734` and on `main`. So this runbook makes a recorded Step 1A result a prerequisite for Step 2. Under option 1, that is a PASS from both scripts. Under option 2, it is the waived result. In both cases the scripts run from a checkout that includes reviewed draft (a), against the proposed env with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` ("Known Blocker"). That is a local script run. It is not a deploy. Any later preflight or gate run while the flag is on also needs a checkout that includes draft (a) until (a) lands on `main`.
- **Draft (c), the analysis-run route.** `analyzeImprovementOpportunity` and `evaluateImprovementComparison` are called only from their unit test, so the server analysis step needs (c). Shipping it means deploying a commit newer than `bd83734`. If that commit is built from `main`, it also carries #149 and migrations 039/040. There are two options, and each is its own **[TINA YES: deploy]**:
  1. Deploy #149 and 039/040 on purpose, after their own review and an approved migration window.
  2. Cut a release branch from `bd83734` plus cherry-picked (c).
- **iOS apply-config and rollback.** The app fetches the config only to validate it. Nothing on the device applies it, and there is nothing on the device to roll back. This needs a new build. **[TINA YES: new build]**

## Approval Checklist

Each box is a separate yes, given at the time of the step. A box marked *(if needed)* or *(if chosen)* applies only in that case. A yes for one box does not carry over to another box or to a later attempt.

Before switch-on:

- [ ] **Gate decision** — Tina chooses (1) a separately reviewed gate change that recognizes her 2026-06-02 iPhone sync approval, then Step 1A re-run with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`; or (2) a written waiver of only that pre-existing check for this switch-on, with every other check still required to pass. Never substitute `false` locally. Switch-on is blocked before secret entry until this is recorded ("Known Blocker").
- [ ] **Prod DB read (early, recommended)** — the read-only Step 5 SQL before Step 1. The 5.0a logging check must hold before any value is entered (Step 5).
- [ ] **Migration window (if needed)** — only if Step 5 shows 035 (or 018) missing. It is a separately approved window outside this runbook ("Migration-On-Start Flags").
- [ ] **Secret entry** — only after the gate decision is recorded. After confirming save-without-deploy, Tina generates `IMPROVEMENT_HASH_SECRET` and enters it in the Render dashboard herself (Step 1).
- [ ] **Gate and preflight result recorded** — against the proposed env, with the real iPhone sync value `true`. Option 1: both scripts PASS. Option 2: only the waived check fails, with the stated limits. Record the SHAs, no values (Step 1A). Step 2 does not start without this.
- [ ] **Env change (enable)** — after confirming save-without-deploy, `IMPROVEMENT_SYSTEM_ENABLED=true`, saved without deploying (Step 2).
- [ ] **Deploy (`bd83734`)** — manual deploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d` (Step 3).
- [ ] **Prod DB read** — the read-only Step 5 SQL after Step 4, if the early run was skipped or is out of date (Step 5).
- [ ] **Prod DB write (if needed)** — a separately reviewed one-off SQL, only if a Step 5 run found zero rows in 5e. It is membership-only in the independently established target account. A new account is allowed only after Tina separately confirms in writing that a new account is intended (Step 6).
- [ ] **Prod DB read (repeat, if Step 6 ran)** — a fresh yes for re-running Step 5 after the write, with the same established target. 5e must show one row, and 5f must be `true` (Step 6).

Device:

- [ ] **Upload taps** — Tina's own action, only after 5f is `true` (Step 7).
- [ ] **Prod DB read (if a device `403` occurs)** — a fresh yes for re-running Step 5, only after the device-session `/v1/me` result confirms viewer-or-higher and the same `sub`. If that evidence is missing, the diagnosis stays open (Step 7, "Diagnosing a `403`").
- [ ] **New build: batched upload (if chosen)** — an iOS build that loops upload batches (Step 7).
- [ ] **New build: config apply and rollback (if chosen)** — an iOS build that applies and rolls back the server config ("What `bd83734` Contains").

Rollback:

- [ ] **Rollback env change** — after confirming save-without-deploy, `IMPROVEMENT_SYSTEM_ENABLED=false` (Rollback step 1).
- [ ] **Rollback deploy** — manual redeploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d` (Rollback step 2).

Later, for draft (c) (choose at most one):

- [ ] **Deploy option 1 (if chosen)** — deploy `main` with #149 and migrations 039/040, after their own review, and with its own approved migration window ("What `bd83734` Contains", option 1).
- [ ] **Migration window for 039/040 (if option 1)** — a separate yes for that window.
- [ ] **Deploy option 2 (if chosen)** — deploy a reviewed release branch cut from `bd83734` plus cherry-picked (c) ("What `bd83734` Contains", option 2).
