# Bounded Improvement Production Switch-On Runbook

This runbook is a plan. It is not a deployment approval by itself.

**Authorization on record.** Tina Whatley, Nov 23, 2026, 11:43 AM CT (America/Chicago): "Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)."

**Authorization on record, Nov 24, 2026, 7:19 AM CT (America/Chicago).** Tina Whatley's own words, relayed verbatim by Casey, quoted exactly:

1. "Yes, unsent events are never deleted by age; update the privacy doc to match."
2. "Yes, do the dependency update to fix the security issues."
3. "Yes, run iOS CI once on a GitHub-hosted Mac."

What each answer covers, and what it does not:

- Answer 1 is about unsent events on the device and the privacy doc (`docs/bounded-continuous-improvement.md`, updated on the release by docs-only commit `fac09c5e`). It does **not** confirm any item of the "Tina's own-words record" box before Step 1: (a) the gate change, (b) the analysis approval, (c) the 180-day cap, and (d) server retention all stay open, and the box stays unticked.
- Answer 2 approves the dependency security update that the release carries (`905733e6`, with its review fix `8834ab00`; Release Branch Verification R2b and R4). It is not a yes for any deploy, any CI dispatch on the release, any merge, any env change, any migration, or any flag change.
- Answer 3 approves one iOS CI run on a GitHub-hosted macOS runner ("Blocked: iOS CI On The Improvement iOS Drafts"). Its result is not recorded here.
- None of the three records the release-cut decision (option A, "Blocked: Release Cut Decision"). That decision stays open, and so does every other undecided item in this plan.

**Relayed by Casey, pending Tina's own words.** Casey relayed the items below as Tina Whatley's decisions of Nov 23, 2026, 12:57 PM CT. Tina's own words for them are not on record. Until the "Tina's own-words record" box before Step 1 is recorded, do not treat the gate change or the analysis approval as owner-approved:

- Relayed: the PHI gate may accept `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`, recognizing her 2026-06-02 approval of production iPhone two-way sync. It is implemented in draft PR #164 (branch `eddie/improvement-gate-override`). Pending Tina's own words.
- Plan context: the switch-on ships from a release branch, `eddie/improvement-release-bd83734`. It is **not** a redeploy of `bd83734` and **not** a deploy of `main` (see "What `bd83734` Contains And What The Release Branch Adds").
- Relayed: analysis of behavior-only improvement events is approved (Step 6). Pending Tina's own words.

**Capture-age cap: Casey's choice, pending Tina's confirmation.** Casey chose option (b) at 9:28 PM CT on Nov 23, 2026. Tina's own words confirming it, and the retention it implies (raw events become eligible for deletion up to 270 days from capture, and replay keys and daily aggregates become eligible 13 months after the event's day; physical deletion can be delayed while the flag is off, because scheduled retention maintenance does not run then; while the flag is off there is **no upper bound** on physical retention: nothing deletes stored raw events, replay keys, or daily aggregates until the flag is on again, because retention runs only in the flag-on store, or until a separately approved production write deletes them), are not on record; the "Tina's own-words record" box before Step 1 requires them. Until then, do not treat this retention contract as owner-approved. Option (b): the server rejects events whose `occurredAt` is older than 180 days, **per item**. Such an event is acknowledged so that the deployed iOS client can clear it from its queue, and it does not fail the whole batch with `400`. A follow-up #165 push adds this cap ("What The Code Does"). Each build has its own limit (Step 8.0, Step 8.1, "Device Don'ts"): on build **617** the upload is **urgent**, because the phone prunes events 90 days old or more, including on each upload tap before the batch is reserved; on build **619** the oldest queued events reach the server's 180-day cap around **February 16, 2027**; a reviewed **#162** build stops sending an event at 179 days, around **February 15, 2027**, and keeps it on the phone unsent. **February 9, 2027** is the margin target for 619 and #162.

The release-branch head commit is written here as `RELEASE_HEAD_SHA_PLACEHOLDER`. The reviewed head commit of the #165 pull request (branch `eddie/improvement-analysis-job`) is written as `PR165_REVIEWED_SHA_PLACEHOLDER`; Release Branch Verification R3b and R3c use it as the source of the reviewed #165 diff and of the pinned #165 file blobs. The reviewed head commit of the #164 pull request (branch `eddie/improvement-gate-override`) is written as `PR164_REVIEWED_SHA_PLACEHOLDER`; R3d uses it as the source of the reviewed #164 script list, of the #164 files that #170 was reviewed on, and of the pinned test-helper blob (the gate scripts and their tests are pinned to the fixed reviewed #170 head `6239d214`). The reviewed head commit of the #166 pull request (this runbook) is written as `PR166_REVIEWED_SHA_PLACEHOLDER`; R2b uses it as the source of the pinned runbook blob that the release's copy of this file must equal at `10b3239f`, the release head before #170. Before this plan is used, the reviewer replaces every occurrence of each placeholder with the full 40-character SHA it names. If any occurrence of any of the four placeholders is still there, stop.

**Status: the release cut is BLOCKED pending a decision by Tina.** The release head needs migrations `041` and `042`, and no release that follows the current rule for the release branch ("no `main` commits, no `039`/`040`") can apply them while also leaving a migration ledger that `main` accepts. The options involve `039`, `040`, `main`'s runner change, `041`, and `042`. They are in "Blocked: Release Cut Decision". Until Tina picks one and that choice is reviewed, the Release Branch Verification below cannot be completed and nothing from Step 1 on starts. Under option A, Release Branch Verification R7 requires Web Sync CI green on the exact recut SHA, using the $BASE workflow plus only the 42-row ledger assertion ("Why R3e and R7"). The release now also carries the dependency security update Tina approved on Nov 24, 2026 (top; R2b, R4), so that R7 run covers it too. The run still needs Tina's direct yes, and it has not run. New iOS builds are blocked on iOS CI ("Blocked: iOS CI On The Improvement iOS Drafts").

None of these decisions covers running any step. They cover writing this plan and the related draft code. Every step marked **[TINA YES]** needs Tina's own, separate, explicit yes at the time it is run. A yes for one step does not carry over to the next step or to a later attempt.

Synthetic examples only. Do not put real names, patient identifiers, OIDC user IDs, account IDs, secret values, tokens, database URLs, raw logs, or screenshots in this file, in chat, in tickets, or in commits.

## Target

- Render service: `clinic-case-manager-sync-backend-phi-production`, called "the backend service" below. Its Render service ID is written here only as `BACKEND_SERVICE_ID_PRIVATE`.
- Public API: `https://api.cliniccasemanager.app`
- Live commit: `bd83734ad374e3650861c6f634242e5142edf01d`, from a deploy on Aug 23, 2026. Its Render deploy ID is written here only as `LIVE_DEPLOY_ID_PRIVATE`. This comes from the Nov 23, 2026 read-only diagnosis (Render GET calls plus a `/health` probe). It is not re-read by this plan.
- Commit to deploy: `RELEASE_HEAD_SHA_PLACEHOLDER`, the head of `eddie/improvement-release-bd83734` (Step 3).
- **No Render service or deploy IDs in this file.** `BACKEND_SERVICE_ID_PRIVATE`, `WEB_STATIC_SITE_ID_PRIVATE`, and `LIVE_DEPLOY_ID_PRIVATE` are labels, not placeholders to fill in. Unlike the SHA placeholders, nobody replaces them in this file, in chat, in tickets, or in commits. Wherever a step names one, Tina checks the target privately: on her own screen, she compares the ID that the Render dashboard shows for the service (or deploy) she has open with the approved deployment record for the PHI production service. She also checks the service name and that the custom domain `api.cliniccasemanager.app` is attached to it. She records only `match` or `no match`. `no match`, or no approved deployment record to compare with, is a stop.
- `autoDeploy` is off for this service (`deploy/render/web-sync-phi-production.yaml`).
- The Render build is the `sync-backend/Dockerfile`. Its only start command is `node dist/server.js`.

## What The Code Does

The facts below are from commit `bd83734`. The improvement route, the improvement stores, migration 035, and `server.ts` are byte-identical on `main`. The relevant parts of `config.ts` and `app.ts` did not change either. The release branch keeps every fact below. It adds one admin route, one env var, receipt-anchored event retention (migration `041`), account-scoped event replay keys (migration `042`, one new table), and one reviewed migration-runner change (dotenv loading only), listed after the bullets. Under option A of "Blocked: Release Cut Decision" it would also carry `main`'s migrations `039` and `040` and `main`'s migration-runner change (no-transaction support). The release also carries the dependency security update Tina approved on Nov 24, 2026 (`905733e6` and review fix `8834ab00`, R2b). It changes the Zod validators in `sync-backend/src`, including `improvementContracts.ts`, with the stated aim of keeping Zod 3's acceptance; R6 and the R7 Web Sync CI run check the behavior on the release tree, and R7 has not run.

- `IMPROVEMENT_SYSTEM_ENABLED` defaults to `false`. When it is not true, an `onRequest` hook answers every `/v1/improvement/*` route with `404 {"error":"not_found"}`. This happens before authentication. When the flag is on, a caller with no token gets `401 {"error":"authentication_required"}`.
- When the flag is on, `IMPROVEMENT_HASH_SECRET` must be at least 32 characters after trimming. If it is not, `loadConfig()` throws, the process exits, and the service does not boot.
- When the flag is on and `DATABASE_URL` is set, the server builds the CaseProof account store and the Postgres improvement store. It also starts retention maintenance once right away and then every 15 minutes.
- Every improvement route needs an OIDC token with app role `viewer` or higher. It also needs exactly one active `caseproof_account_memberships` row for the token's user ID, joined to an active `caseproof_accounts` row. Zero rows, or more than one, gives `403 {"error":"exact_active_membership_required"}`. The admin candidate, release, and rollback routes also need membership role `owner` or `admin`.
- The user ID is the raw value of the claim named by `OIDC_USER_ID_CLAIM`. The Blueprint sets that to `sub`.
- One upload batch holds 1 to 100 events. At `bd83734` (and on `origin/main`), if any event in a batch has `occurredAt` 90 days old or more (or more than 5 minutes in the future), `validEventWindow` fails and the server rejects the whole batch with `400` before any write. The release branch replaces that 90-day whole-batch bound with a 180-day capture-age cap that applies per event (see below).
- An authenticated `GET /v1/improvement/config` is not read-only on the database. The first call for an account inserts the built-in `builtin.v1` row into `improvement_workflow_configs`.

What the release branch adds, from the draft #165 diff (branch `eddie/improvement-analysis-job`). Re-check it on the release head ("Release Branch Verification"):

- `POST /v1/improvement/admin/analysis-runs`. It uses the same flag hook, the same `viewer` role check, the same exact-membership scope, and the same owner-or-admin check as the other admin routes. A human triggers each run. Nothing schedules it, and it never releases. For a non-synthetic account that `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` does not approve, the #165 revision being prepared for review answers `posture_hold` before any analysis query, with no metrics, and writes nothing (Step 6).
- `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`. It is empty by default. `loadConfig()` parses it at **every** boot, **even when `IMPROVEMENT_SYSTEM_ENABLED` is off**. A malformed value stops the server from booting, so the service does not go live (Step 6.2 lists the rules). At `bd83734` the variable is not read at all.
- Old behavior-only events are accepted, up to a 180-day capture-age cap. `POST /v1/improvement/events/batch` no longer rejects a batch because an event's `occurredAt` is more than 90 days old. **The 180-day cap is per item.** With the capture-age-cap follow-up to #165 (Casey's option (b), pending Tina's confirmation, "Capture-age cap" at the top), the server rejects each event whose `occurredAt` is older than 180 days on its own. That event is not stored. It is acknowledged in the batch result so that the deployed iOS client clears it from its queue, so it is gone for good. It does not fail the whole batch with `400`, and the rest of the batch is handled as below. Reviewed #165 head `87cb9996` did not have the cap: its route accepted events of any age. #165 `1712ebaf` adds it: an otherwise valid event more than 180 days old on the server clock (an event exactly 180 days old still passes) gets no raw row, no replay key, and no daily aggregate, and it is counted in the receipt's `duplicates`, so `accepted` plus `duplicates` equals the batch size and the deployed iOS client clears it after a verified `202` receipt. At `1712ebaf` the route also skips the store call entirely when **every** event of a batch is too old. The #165 follow-up `b0ecb39391e6b2bddcf546b63a4c03502e103c90` (`b0ecb393`, the reviewed source for the route and for the `appendEvents` capture-age clock) removes that skip and makes `PostgresImprovementStore.appendEvents` the single capture-age authority, judging every event of a batch on one receipt-time clock read once per batch: the route forwards every schema-valid, not-in-future event to the store, including a batch whose events are all too old, so every `202` batch runs the store transaction and its retention steps (next item). This plan describes the `b0ecb393` behavior, not the `1712ebaf` skip-store shortcut. A later docs-only #165 commit (for example a rollback or `RUN_MIGRATIONS_ON_START` note) does not change this route or store behavior. The reviewer re-checks on `PR165_REVIEWED_SHA_PLACEHOLDER` the cap, the exact age boundary and the clock it is measured on, that the route has no skip-store branch (an all-too-old batch still calls `appendEvents`), that an over-cap event is not stored or fingerprint-checked, and how the batch result counts a capped event. `PR165_REVIEWED_SHA_PLACEHOLDER` must be `b0ecb393` or a later #165 head that contains it; if #165 moves again, re-pin it before R3 and re-check these points on the new head. R3b and R3c then pin the route and store to it, and R6 runs proof step 18g on the release tree. Events up to 180 days old pass, as long as they pass the full schema validation. Three things still make the whole batch fail with `400`, checked before any write: a schema failure; an event more than 5 minutes in the future; and a schema-valid `occurredAt` that PostgreSQL cannot store as `timestamptz`, for example year `0000` (PostgreSQL has no year zero) or a UTC offset beyond `±15:59` (the schema validator allows up to `±23:59`). The #165 revision being prepared for review applies one shared timestamp bound, a length limit (64 characters in the draft) plus that PostgreSQL check, to every client timestamp that reaches SQL, including the admin candidate and release `expiresAt`, also as a `400` before any write. Re-check the bound on `PR165_REVIEWED_SHA_PLACEHOLDER`. The future-time `400` is temporary: the same event is accepted once the server clock passes it. The other two are permanent: the same batch fails the same way on every retry. The device shows the same message for these and for several unrelated outcomes, so the message alone never shows which (Step 8.1, "When a tap keeps failing"). Inside an accepted batch, each event within the 180-day cap is stored on its own: an event ID for which the account already holds a replay key (migration `042`, below), or a stored event, counts as `already received`, and the rest are inserted. If the stored key or event with the same ID as a within-cap event has a different fingerprint, the whole batch rolls back with `409 improvement_event_replay_conflict`. An over-cap event is not fingerprint-checked: one whose ID matches a stored key or event with a different fingerprint is counted in `duplicates` like any other age rejection. A batch of only over-cap events is answered `202`, its retention deletes commit, and the device clears those events after it verifies the receipt.
- Retention is anchored on server receipt. Each new event row gets `received_at` = the server's insert time and `expires_at` = the later of `occurredAt` and `received_at`, plus 90 days. So an event that waited on the phone for more than 90 days, but is not older than 180 days when it arrives (the capture-age cap, above), is kept for 90 days after it reaches the server. Before (`bd83734` and `origin/main`), such an event was never stored at all: `validEventWindow` rejected its whole batch with `400` before insertion, so none of that batch's events were stored, the device kept the batch, and every retry failed the same way. No such batch was ever partly stored on the server, so none of it is there to recover; only what is still queued on the phone can arrive now (Step 8.1).
- **An accepted upload batch deletes rows before it inserts.** The two deletes of `improvement_events` and `improvement_daily_aggregates` are unchanged from `bd83734`. Current #165 (`PostgresImprovementStore.appendEvents` at `b0ecb393`) adds replay-key writes around them (they came with `042` at `3724de55`). Each accepted batch runs in **one** database transaction (`BEGIN` … `COMMIT` on one connection). With the capture-age change at `b0ecb393` (previous item), that is every batch answered `202`, including one whose events are all over the 180-day cap (`accepted: 0`, `duplicates` = the batch size). In order, it: (1) deletes the **caller's account's** expired events (`improvement_events` where `expires_at` is at or before the transaction's start time) and, in the same statement, **carries forward** a replay key into `improvement_event_replay_keys` for each deleted row whose `occurredAt` day plus 13 months is later than `CURRENT_DATE` (`ON CONFLICT DO NOTHING`, so a key that already exists is kept as it is); (2) deletes expired daily aggregates in **every account** (`improvement_daily_aggregates` where `expires_on`, which is the aggregate day plus 13 months, is at or before today), with no account filter; (3) deletes the **caller's account's** expired replay keys, only where **both** `raw_expires_at` and `aggregate_expires_on` have passed; (4) for each event within the 180-day cap, **claims** its replay key first (inserts account ID, account kind, `synthetic`, event ID, event fingerprint, `raw_expires_at` = the event's receipt-anchored expiry, and `aggregate_expires_on` = its `occurredAt` day plus 13 months). If the key already exists with the same fingerprint, the event is `already received` and nothing else is written for it, even when its raw row has already expired. Otherwise it inserts the event; (5) adds each newly inserted event to its account's daily aggregate for the event's `occurredAt` day, **only if** that day plus 13 months is later than the database's `CURRENT_DATE`. With the 180-day cap no event that old reaches the insert, so this condition is only a defensive guard. An event over the cap skips (4) and (5): no key, no raw row, no aggregate; it is counted in `duplicates`. Steps (1) to (3) still run and commit even when every event of the batch is over the cap. If any event within the cap hits a replay conflict (a key or a stored event with the same ID and a different fingerprint), the whole transaction rolls back, deletes and key writes included, and the device gets `409 improvement_event_replay_conflict`. An over-cap event is not fingerprint-checked: a same-ID, different-fingerprint over-cap event is counted in `duplicates` like any other age rejection. If the batch has only over-cap events, it is answered `202`, steps (1) to (3) commit, and the device clears those events after verifying the receipt (`accepted` plus `duplicates` equals the batch size). A batch rejected with `400` (schema, future time, or a timestamp PostgreSQL cannot store) or `403` writes nothing. The config fetch that precedes each batch on the device is a separate request: what it already wrote (`builtin.v1`, a canary assignment) stays committed when the batch then fails (Step 8.1). Scheduled retention maintenance (at boot and every 15 minutes, while the flag is on) also deletes expired events in every account, carrying forward their replay keys the same way, deletes expired daily aggregates in every account, deletes replay keys in every account whose two expiry conditions have both passed, and marks expired releases and candidates `expired`. Step 8.1 lists what the upload yes must cover.
- **Analysis and the summary use different windows.** The summary (`GET /v1/improvement/summary`) did not move. It is an `occurredAt` view: daily aggregates for days in the last 90 days, and contributor counts from events whose `occurredAt` is in the last 90 days. The analysis snapshot **did** move. In current #165 it selects every retained event of the account, `expires_at > statement_timestamp()`, which is the retention rule itself. So a 120-day-old event received today is in the analysis snapshot for 90 days after it arrives, even though its `occurredAt` is outside the summary's 90-day window. Two later checks still limit what that old event can do: it can count only as baseline (`builtin.v1`) evidence, never as canary evidence (the served-release check compares both `occurred_at` and `received_at` with the release's stage start and the contributor's assignment); and a run whose newest counted `occurredAt` is more than 90 days old stops with `stale_evidence_hold` and persists nothing (the candidate expiry is the start of that UTC day plus 90 days). Step 8.1 gives the effect on the device backlog.
- One migration, `041_improvement_event_receipt_retention.sql`. It drops the 035 check constraint `improvement_events_expiry` (`expires_at = occurred_at + 90 days`) and adds it back with two allowed forms: the 035 form, **or** `expires_at = GREATEST(occurred_at, received_at) + 90 days`. It adds no table or column, and it rewrites or deletes no row. Rows written under 035 keep their expiry. It is additive in effect: every row valid before stays valid, and `bd83734`'s own insert (the 035 form) still passes. **The release code needs it.** Without 041, the release head's insert breaks the 035 constraint for any event whose `occurredAt` is earlier than the database transaction timestamp (`received_at`), because then `GREATEST(occurred_at, received_at)` is `received_at`, not `occurred_at`. One such event rolls back its whole batch (the device keeps the batch and retries). That covers practically every real upload, but **not every batch**: the route accepts `occurredAt` up to 5 minutes ahead of the server clock, and if every event in a batch is still ahead of the transaction timestamp, `GREATEST(…)` equals `occurred_at`, the insert satisfies the 035 form, and the batch succeeds. So a successful upload, or even a run of them, never proves that 041 is installed. Only the 1B.3 catalog post-check does, and it stays mandatory. Step 1B covers 041, and it is **blocked** today ("Blocked: Release Cut Decision").
- A second migration, `042_improvement_event_replay_keys.sql` (added to #165 at `3724de55`; described here as of current #165 head `cf3f1f8d`. `041` and `042` are unchanged since `cf4067b9`, whose `042` differs from `6f581714`'s only in comments). It creates one table, `improvement_event_replay_keys`, keyed by `(account_id, event_id)`, with a foreign key to `caseproof_accounts` on `(id, kind, synthetic)` (`ON UPDATE RESTRICT ON DELETE RESTRICT`), and one index, `improvement_event_replay_keys_retention_idx` on `(aggregate_expires_on, raw_expires_at)`. A key holds the account ID, account kind, `synthetic`, the client event ID, the enum-only event fingerprint, and the two expiry fields; no event content. Why it exists: a raw event row expires 90 days after receipt, but the daily aggregate it was counted into lives for 13 months. Without a key that outlives the raw row, a device that missed the `202` and retried after the raw row expired would be counted into the same aggregate a second time. Retention deletes a key only once **both** its raw expiry and its aggregate expiry have passed. **Backfill and coverage check, in one statement.** At `6f581714`, at `cf4067b9`, and at `cf3f1f8d` (the same `042` as `cf4067b9`), `042` backfills one key from every existing `improvement_events` row, in **every** account, synthetic ones included (account ID, kind, `synthetic`, event ID, fingerprint, `expires_at` as `raw_expires_at`, and the `occurredAt` day plus 13 months as `aggregate_expires_on`). In the **same** statement, so on the same snapshot, it compares each retained daily aggregate (`expires_on` later than `CURRENT_DATE`) with the summed `event_count` of the raw rows that cover it (same account, same `occurredAt` day, and the same seven key dimensions: `app_surface`, `workflow`, `stage`, `event_type`, `role_class`, `outcome_code`, and `error_code`). If any retained aggregate counts more events than its covering raw rows (its raw rows were already pruned, so their keys cannot be recovered), `042` raises a check violation (SQLSTATE `23514`, `migration 042 refused: N retained improvement daily aggregate row(s) …`). The message holds a row count only, no account, event, or day. The violation rolls back the whole `042` transaction: no replay-key table, no index, no keys, and no `042` ledger receipt. The runner applies each migration in its own transaction, so migrations applied earlier in the same run (`039`, `040`, `041` in Step 1B.2) stay applied. `042` does not start a new aggregate generation, and it deletes or rewrites no aggregate. **Rolling deploys on a database with prior collection.** A writer that does not use replay keys (`bd83734`, or any head without `042`'s store code) can insert raw rows and add to aggregates while, or after, `042` runs. #165, since `cf4067b9` and still at `cf3f1f8d`, carries rolling-deploy guidance for that case, in the `042` header comment and in `docs/bounded-continuous-improvement.md` ("Rolling deploys"): drain legacy ingest and retention maintenance (flag off on, or stop, every pre-`042` instance) before `042` runs, and keep them stopped until every writer uses replay keys. Re-check it on `PR165_REVIEWED_SHA_PLACEHOLDER`. This plan does not cover a database with prior collection. The first switch-on avoids the race: the flag is off in production (Pre-Checks), so the running `bd83734` serves no improvement ingest and runs no improvement maintenance; the flag stays off through Steps 2–4 (Step 2 only confirms it is still `false`), so `bd83734` never runs with it on; and the first process that runs with the flag on is the release head after the Step 4A flag-on save and redeploy, which writes replay keys. The first switch-on therefore **expects every improvement table to be empty** before `042` runs, which the 1B.1 pre-check confirms read-only. On empty tables the backfill copies nothing and the coverage check passes trivially. This plan has not reviewed `042` on non-empty production tables. Re-check `042` on `PR165_REVIEWED_SHA_PLACEHOLDER` (R3c pins it). **The release code needs it.** The pinned store names `improvement_event_replay_keys` in the first statement of every accepted upload batch and of every retention-maintenance run. Without 042 every accepted batch fails (the device keeps it), and every maintenance run logs the failure code `improvement_retention_maintenance_failure`. Unlike a missing 041, there is no batch that slips through. Only the 1B.3 catalog post-check proves 042 is installed.
- Apart from 041's constraint change, the analysis run reads and writes only tables created by migration 035. It does not touch `improvement_event_replay_keys`; the upload and retention paths do.
- One reviewed migration-runner change, in `sync-backend/src/db/migrate.ts`. It is not a migration. #165 moves dotenv loading from module scope to the migration CLI entry point. It removes the top-level `import "dotenv/config";` and adds `require("dotenv/config");` as the first line inside `if (require.main === module)`, plus four comment lines. Nothing else in that hunk changes: no SQL, no ledger, lock, or transaction logic. Why the dotenv move is safe here:
  - `npm run migrate` and `node dist/db/migrate.js` still load dotenv first, as before.
  - Importing `runMigrations` no longer reads a working-directory `.env` as a side effect. `src/server.ts` already starts with `import "dotenv/config";` at `bd83734`, so the server's boot (including `RUN_MIGRATIONS_ON_START`) loads the same env as before.
  - On Render there is no `.env` file in the image. The env comes from the service settings, so production behavior does not change either way.
- **The runner and the migration numbering decide whether 041 and 042 can be applied at all.** The runner (`sync-backend/src/db/migrate.ts`, the same sequence rules at `bd83734`, on `main`, and in #165) refuses a numbering gap, both in the migration files and in the `ccm_schema_migrations` ledger ("R4 notes"). `041` and `042` come after `main`'s `039` and `040`. So the only way to apply them and leave a gap-free ledger that `main` accepts is to apply `039` and `040` with them. And `main`'s `040` (`CREATE INDEX CONCURRENTLY`, marked `-- ccm:no-transaction`) needs `main`'s newer runner, which adds no-transaction support (73 lines added and 3 removed against `bd83734`). With `bd83734`'s runner, applying `039` and `040` fails at `040`. Both facts were verified locally on a disposable synthetic Postgres while this plan was written. That is why the release cut is blocked ("Blocked: Release Cut Decision").

## Blocked: Release Cut Decision (Tina)

**What is blocked.** The release cut itself, and with it Step 1B (migrations 041 and 042) and everything from Step 1 on. The facts:

- The release head's insert needs `041`, and its upload and retention paths need `042`'s table ("What The Code Does").
- The runner refuses a gap in the migration files. A release directory of `001`–`038` plus `041` and `042` makes it stop with `Migration sequence is missing version 039.` before it connects to any database.
- The runner also refuses a gap in the ledger. A ledger of `1..38, 41, 42` makes every later runner, including `main`'s, stop with `Migration ledger is missing version 039.` **before** it applies any pending migration. So `main` could never apply its `039` and `040` (or anything after them) on that database.
- `main`'s `040` needs `main`'s newer runner (no-transaction support). `bd83734`'s runner fails at `040`.
- The current owner rule for the release branch is "no `main` commits, no `039`/`040`". Under that rule, no release can both apply `041` and `042` and leave a gap-free ledger that `main` accepts.
- `042`'s own cutover behavior is settled in #165 at `6f581714`: it refuses, and rolls itself back, when a retained aggregate is not covered by raw rows ("What The Code Does"). That does **not** unblock the release cut. The cut still waits on Tina's separate decision on `039`/`040` and the runner, below.

**Not options.** These are excluded and are not offered on their own:

- A runner change that only allows a gap. It could apply `041` and `042` alone, but the ledger would be `1..38, 41, 42`. That fails the gap-free 1B.3 post-check, and `main`'s runner rejects that ledger before it applies anything. Any plan that changes the runner falls under option C and must pass the same checks.
- Applying the 041 or 042 SQL by hand in `psql`, with or without a hand-written ledger row ("R4 notes").
- Renumbering `041` and `042` as `039` and `040`. `main` already has a different `039` and `040`, and the runner stops on a renamed or changed version.
- Dropping `042` from the release tree to pass R3. The pinned store names `improvement_event_replay_keys` on both the upload and the retention path, so without `042` every accepted upload batch and every maintenance run fails ("What The Code Does"). R3, R3c, R4, and R6 require `042`.
- Setting `RUN_MIGRATIONS_ON_START=true`.

**The decision Tina must make.** Choosing an option is Tina's decision. It is not a yes for any action. Every later action keeps its own separate yes (Step 1B.1 read, 1B.2 write, 1B.3 read, deploy, and so on). Record the date, the option, and who reviewed it, with no values.

- **(A) Carry `main`'s `039`, `040`, and runner change on the release.** The release becomes `bd83734` plus #164, plus #165 (with its `041` and `042`), plus byte-identical copies of `main`'s `039_cdl_case_sync_changed_at.sql`, `040_cdl_case_sync_feed_index.sql`, and `main`'s `migrate.ts` (with the #165 dotenv hunk on top, so it equals the #165 file). The copies are file content in a reviewed release commit, not `main` commits, so the release still carries no #149 server code and no dependency changes from `main` (R2). It does carry its own dependency security update, which Tina approved on Nov 24, 2026 ("Authorization on record", top): `905733e6` and its review fix `8834ab00`, checked by R2b, R3, R3b, and R4. Both migrations are reviewed `main` migrations and additive: `039` adds a nullable `cdl_cases.sync_xid` column (`xid8`) whose default applies only to new rows; existing rows stay `NULL` and the table is not rewritten. `040` builds one index with `CREATE INDEX CONCURRENTLY`, outside a transaction. In one approved PHI migration window, the release head's own runner applies `039`, `040`, `041`, and `042` in order. The ledger ends at `1..42`, with the same file names and checksums as `main` plus #165. A later `main` migration then applies on top. What the review of option A must cover, because this plan has not verified it:
  - it lifts the "no `039`/`040`" rule, which is Tina's call;
  - `039` takes an `ACCESS EXCLUSIVE` lock on `cdl_cases`, a PHI table, and production case reads and writes can be blocked for longer than five seconds. Its `lock_timeout = '5s'` bounds only the wait to acquire the lock, and while `039` waits, new case reads and writes queue behind its request. Once acquired, the lock is held until the transaction commits: through both `ALTER TABLE` statements, the runner's ledger insert in the same transaction, and the `COMMIT` (`origin/main` `migrate.ts`: `BEGIN`, the migration SQL, the ledger insert, `COMMIT`). Its `statement_timeout = '30s'` bounds each statement on its own, not the whole transaction, and no setting in `039` or the runner bounds the total hold. The review must judge that blocking window for the production case traffic, and the migration window must allow for it;
  - `040` is not atomic with its ledger row. If the concurrent build fails, it can leave an invalid index and no ledger row, and a re-run then fails on the existing index name. The window's procedure needs a reviewed recovery for that;
  - the release keeps `bd83734`'s non-improvement code, which never reads `sync_xid`. That this code works with the extra column and its default is for the review to confirm;
  - `042` creates a table and backfills it from every existing `improvement_events` row in every account, in the same transaction as its ledger receipt. The first switch-on expects those tables to be empty (1B.1), and the reviewed #165 revision decides what `042` does when they are not;
  - #165 must later land on `main` with the same `041` and `042` files under the same numbers. If `main` takes `041` or `042` for anything else first, stop.

  **Local verification of option A (Nov 23, 2026; disposable synthetic Postgres; not pushed; not a release head).** A local tree of `bd83734` plus #164 (`80195638`), plus #165 (`cf4067b9`), plus `main`'s `039`, `040`, and `main`'s `migrate.ts` runner was checked on a disposable local Postgres, with synthetic data only. From a `bd83734`-schema baseline (ledger `1..38`), the tree's own runner applied `039`, `040`, `041`, and `042` cleanly; a rerun applied nothing (idempotent); the ledger ended at `42` rows. Typecheck and build passed. `npm test` showed only the known launcher failure. The synthetic end-to-end proof reported `RESULT: PASS` (62 steps). This does **not** record a decision, does not cover the review items above, and is not Release Branch Verification: that still runs on `RELEASE_HEAD_SHA_PLACEHOLDER` itself. Nothing was pushed. Those #164 and #165 heads are historical: the current reviewed heads are #164 `329ce7f4` and #165 `cf3f1f8d`. A later option A recut at `a0a7fb87` used those current heads. That recut is not the release head named by the placeholder above, and it does not record a decision. The pushed release branch has since moved past it: the approved dependency update (`905733e6`), docs-only commits (`fac09c5e`, `adebb752`), and the review fix `8834ab00`, then docs-only commits up to `10b3239f`, the #170 squash `f9bbedad`, and the recopy commit that is the release head (R2b). The cut is still blocked on Tina's decision.

  Release Branch Verification R1–R7 below is written in the option A form.
- **(B) Wait and ship from `main`.** Land #164 and #165 on `main`. A later, separately reviewed plan deploys `main` and applies `039`, `040`, `041`, and `042` with `main`'s runner in its own migration window. That also ships #149 and `main`'s dependency changes to the PHI backend, which this plan has avoided ("Why not `main`", Step 3). This plan does not cover option B. Its release-branch checks and Step 3 would be replaced, and the plan must be revised and reviewed again before use.
- **(C) Another reviewed reconciliation plan.** Any other plan must be reviewed on its own, and before use it must show all of these: the 1B.3 post-check passes (ledger without a gap, `41` and `42` receipts with the reviewed file names, the two-form constraint, the replay-key table with its retention index); on a disposable synthetic Postgres, a ledger in the resulting state is accepted by `origin/main`'s runner with #165 merged, and a later test migration (`043`) applies on top of it; and R6 passes on the plan's exact release tree, 18g and 18j included. A plan that cannot show all of these is not option C.

  **Not option C: dropping `041`.** A revised #165 without `041` and without the receipt-anchored insert still carries `042`, which creates and backfills `improvement_event_replay_keys`. The store references that table on the upload and the retention path, so this variant still needs a production schema write for `042` (and its own yes for it). Dropping `042` as well is not an option in this plan ("Not options", above: R3, R3c, R4, and R6 require `042`). The variant also has no `41` receipt and no two-form constraint, and R6 fails on it (18b and 18c: an event more than 90 days old is stored already expired, and the next upload or maintenance run deletes it, so the oldest backlog is not kept). Choosing it would **change the requirements** of this plan, not satisfy them. That needs its own decision by Tina, replacement acceptance checks written and reviewed in place of the 1B.3 post-check and R6, its own #165 revision, new pinned blobs, and its own review, all before use.

Until a choice is recorded and reviewed, stop here.

## Blocked: iOS CI On The Improvement iOS Drafts

**This is an explicit blocker. Missing iOS CI is not a pass.** On `main` (since #161), the iOS Tests workflow (`.github/workflows/ios-tests.yml`) and the Build iOS IPA (unsigned) workflow (`.github/workflows/build-ios-ipa.yml`) run only on Tina's self-hosted Mac runner (`runs-on: [self-hosted, macOS]`). That runner is offline. On Nov 23, 2026 the repository had **0 registered** self-hosted runners (read-only `gh api repos/tinatsntx/Clinic-Case-Manager/actions/runners`, `total_count` 0). So iOS CI has **not** been shown green on any improvement iOS draft head: `eddie/improvement-batched-upload`, `eddie/improvement-apply-config`, and `eddie/improvement-workflow-events`, and any session-evidence build (Step 8.0).

- A run that is missing, queued, waiting for a runner, cancelled, or never started counts as **not green**. Do not treat it as a pass, and do not substitute a run on another SHA or another branch.
- Every **[TINA YES: new build]** in this plan (Step 8.0 session evidence, batched upload, config apply and rollback) stays blocked until iOS Tests and Build iOS IPA (unsigned) are green on that build's **exact** head SHA. Even then, iOS `CI-verified` does not mean device-verified (AGENTS.md).
- The Step 8 upload with the build already installed (build 617, or build 619 from draft #168 if that is installed; Step 8.0 records which) does not depend on this blocker. The upload deadline (Step 8.1: on 617 the upload is urgent, because the 90-day device prune is still live; on 619 the 180-day cap is reached around February 16, 2027, margin target February 9, 2027) does not wait for it either.
- **Tina's answer of Nov 24, 2026, 7:19 AM CT** (her own words, relayed verbatim by Casey; "Authorization on record", top): "Yes, run iOS CI once on a GitHub-hosted Mac." This approves **one** iOS CI run on a GitHub-hosted macOS runner, and nothing else. The result of that run is not recorded here. New iOS builds stay blocked until that run is green on the build's exact head SHA and the result has been reviewed. Any edit to a workflow file or to runner configuration (runner labels, registration, or settings) that the run would need is **not** covered by this answer, and needs its own separate decision by Tina before it is made. The answer is not a yes for a second run or for any other head.
- This plan changes no workflow, runner label, runner registration, or billing setting. Apart from the one run in the bullet above, nothing here authorizes a runner change, a move back to GitHub-hosted macOS runners, or any billing change. Those are Tina's separate decisions. R4 keeps both iOS workflow files equal to `bd83734`'s on the release (the release is a backend deploy and does not build iOS).

## The iPhone Gate Conflict (Pending Tina's Own Words)

In earlier rounds of this plan, Step 1A was known to FAIL. At `bd83734` and on `main`, `scripts/web-sync-phi-production-gate.mjs` fails `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` unless it is `false`. But production has had `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` since 2026-06-02, with the owner's explicit approval (`phi-production-runbook.md`, PHI Production Resources). Two choices were offered then: a gate change, or a written waiver of the one check.

Casey relayed, as Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT, a choice in favor of the gate change. Tina's own words for it are not on record, so the gate change is not owner-approved until the "Tina's own-words record" box before Step 1 is recorded. Draft #164 changes the PHI gate as follows:

- An explicit `true` or an explicit `false` passes.
- A whitespace-padded value, an unset value, or an unrecognized value still fails.

The release branch contains #164. The earlier waiver option (a signed deviation from the gate) is withdrawn. Step 1A now requires `PASS` from both scripts, run from the release-branch head.

**Owner data-classification option (`CCM_DATA_CLASSIFICATION=owner_determined_not_phi`).** Tina Whatley typed, Nov 24, 2026, 10:14 AM CT: "CCM isn't PHI and doesn't need HIPPA workspace." Asked at 10:40 AM CT whether real patient names or identifiers are in production, she answered: "not full names and not full ids". The PHI gate can record that determination as hers. It is not a BAA and not a waiver of any other check, and both scripts must still report `PASS`. With the option set, the env file uses `CCM_DATA_CLASSIFICATION=owner_determined_not_phi`, `CCM_DATA_CLASSIFICATION_RECORD=2026-11-24:<source>`, and `CCM_PRODUCTION_RESOURCE_CONFIRMED` / `CCM_OWNER_GO_NO_GO_CONFIRMED` / `CCM_BACKUP_RESTORE_CONFIRMED` / `CCM_LOG_REVIEW_CONFIRMED` in place of `PHI_PRODUCTION_RESOURCE_CONFIRMATION`, `PHI_OWNER_GO_NO_GO_CONFIRMED`, `PHI_BACKUP_RESTORE_CONFIRMED`, and `PHI_LOG_REVIEW_CONFIRMED`; `PHI_VENDOR_BAA_CONFIRMED` stays absent or an explicit false value (`false`, `0`, `no`, or `off`; `false` is recommended); an empty or blank value fails. `CCM_DATA_CLASSIFICATION` must be exactly `owner_determined_not_phi` (no padding; any other value, including an empty one, fails and keeps the strict requirements), and a record without that exact value fails. The record is valid only at or after Nov 24, 2026, 10:40 AM CT (16:40 UTC), the later statement. Its `<source>` says only where the determination was made: 10-160 plain characters, no leading or trailing space, and no mention of a BAA, business associate, or HIPAA. The check fails closed on letters only: the source is lowercased, every character other than `a`-`z` is removed, and the source fails if what remains contains `baa`, `hipaa`, or `businessassociate` anywhere. So `B A A`, `B.A.A.s`, `BAA's`, `b-a-a-confirmed`, `Business/Associate`, and `HIPAA-covered` fail, and so does an innocent word such as `Baader` (a false positive only means rewording the note, because the source is never printed); `HIPPA`, `bazaar`, and `abacus` pass. With the improvement runtime disabled, the preflight still checks the selector and, for the exact selector, the record itself with the same rules and texts. On the enabled `--env-file` path, any `CCM_*` variable set only in the reviewer's shell (including a mistyped name) is reported by name. The gate prints only that the record is valid and its date; the source text stays in the reviewed env file and is never printed. Every other check, including the `PHI_DATABASE_*` confirmations and declarations, is unchanged.

**Never substitute `false` locally.** Setting `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` in a local env file to get a `PASS` would check a configuration that is not the production one. That would make the verification invalid. Use the real value, `true`.

**This is a procedural gate.** Neither gate script runs during the Render build or deploy. The Render image is built from `rootDir: sync-backend`, so it does not include the root `scripts/` directory. Its `tsc` build compiles only `sync-backend/src`, and the image copies only `dist/`, `node_modules/`, and one assets folder. It starts with `node dist/server.js`. No `.github/workflows` file runs either script. A failing gate does not stop a deploy. The stop exists only because this runbook says so, which means it depends on people following it.

## Pre-Checks (Read-Only)

None of these needs a yes. They are unauthenticated GETs that send no data.

```sh
curl -q -sS -i --proto '=https' --max-redirs 0 https://api.cliniccasemanager.app/health
curl -q -sS -i --proto '=https' --max-redirs 0 https://api.cliniccasemanager.app/v1/improvement/config
```

**How to read every unauthenticated `curl` in this runbook** (these two, the Step 1A CSP read, Step 4, Step 4B, Step 6.4 step 1, and the Rollback verifications):

- `-q` must be the **first** argument. It stops `curl` from reading the operator's default config file (`.curlrc` / `_curlrc`, also through `CURL_HOME` or `XDG_CONFIG_HOME`). A default config can add an `Authorization` header or a cookie, which can change the response and would no longer be an unauthenticated probe; it can also turn on redirect following (`-L`), so the status and body printed would come from another endpoint. `-q` anywhere else is ignored for this purpose.
- `--proto '=https' --max-redirs 0` keeps the request on HTTPS and on the named host. No redirect is followed.
- Judge the status line and body that `-i` prints, which are the named host's own response. Any `3xx`, or any status or body other than the one expected, is a fail. Do not follow a `Location` header by hand.
- Use only these exact commands. Do not add `-H`, `-b`, `-u`, `-K`, `-L`, `-v`, or `--trace`.

Expected:

- `/health`: HTTP `200`, `ok: true`, `buildCommit` = `bd83734ad374e3650861c6f634242e5142edf01d`.
- `/v1/improvement/config`: HTTP `404` with body `{"error":"not_found"}`. This means the flag is off. An unknown route gives the same body, but the route is known to exist at `bd83734`.

If `buildCommit` is anything else, stop. This plan assumes `bd83734` is live before Step 3.

### Release Branch Verification (Read-Only, Before Step 1)

**Blocked until the release-cut decision.** The checks below are written in the **option A** form ("Blocked: Release Cut Decision"). Under the current rule (no `039`/`040`), no release head can both pass these checks and have a migration directory its runner can apply, so stop. Under option B or C these checks do not apply as written. The plan is revised and reviewed again first.

R1–R5 (with R3b, R3c, R3d, and R3e) are local, read-only `git` checks. R3d-neg runs the release tree's own preflight tests on synthetic fixtures. R6 is a local proof on a disposable Postgres cluster that the proof starts and removes itself, with synthetic data only. R7 reads the Web Sync CI result for the exact release SHA through the read-only GitHub API (`gh run list`, `gh run view`). It triggers nothing. None of them needs a yes: no production host, database, or service is touched, and no production env file is read. Anyone can run R1–R5 and R3d-neg in any clone of `tinatsntx/Clinic-Case-Manager`. R6 needs a local Linux machine with procfs, run as a non-root user (below). They check that `RELEASE_HEAD_SHA_PLACEHOLDER` is the commit this plan describes, that its gate scripts really are the reviewed #164 as changed by the reviewed #170 (plus only the recopy's gate comment rewording), and that its upload path really is current #165. All of them, R3d and R3d-neg included, come before Step 1A, the first time either gate script sees the proposed production env.

**Shell: Bash, for R1 through R7.** Every block in this verification section is written for Bash and runs in one Bash session, from the check below through R7. zsh, the macOS default shell, is not supported: an interactive zsh has its `INTERACTIVE_COMMENTS` option off by default, so a `#` in a pasted line does not start a comment. The words after it are read as more of the command, for example the `# expect: commit` notes on the `git cat-file` lines below. Before pasting any R1–R7 block, start Bash: open a terminal whose shell is Bash, or type `bash` and press Return. Then run this check, which has no comment in it:

```bash
test -n "${BASH_VERSION:-}" && echo bash-ok || echo 'STOP: this shell is not Bash'
```

Expect `bash-ok`. Anything else is a stop: start Bash and run the check again. Then set `BASE`, `REL`, `PR165`, `PR164`, and `PR166` with the first block. A variable set in zsh does not carry over. If the Bash session closes before R7 is recorded, those variables are gone with it: start a new Bash session the same way, run the check, and start again from R1. Step 1A repeats this check in its own session. The blocks were checked locally with `bash -n` in Bash 5.2 on Linux. They have not yet been run in the macOS system Bash (`/bin/bash`, version 3.2).

```bash
git fetch origin
git fetch origin refs/pull/170/head                     # #170's reviewed head (PR170 below): the squash REL170 does
                                                        # not keep it as an ancestor, so after #170's branch is
                                                        # deleted, git fetch origin alone may not bring it
BASE=bd83734ad374e3650861c6f634242e5142edf01d
REL=RELEASE_HEAD_SHA_PLACEHOLDER
PR165=PR165_REVIEWED_SHA_PLACEHOLDER
git cat-file -t "$PR165"                                # expect: commit
M=$(git merge-base origin/main "$PR165")                # the main commit #165 was reviewed against
test "$M" != "$(git rev-parse "$PR165")" && echo pr165-not-on-main
                                                        # expect: pr165-not-on-main
PR164=PR164_REVIEWED_SHA_PLACEHOLDER
git cat-file -t "$PR164"                                # expect: commit
M164=$(git merge-base origin/main "$PR164")             # the main commit #164 was reviewed against
test "$M164" != "$(git rev-parse "$PR164")" && echo pr164-not-on-main
                                                        # expect: pr164-not-on-main
PR166=PR166_REVIEWED_SHA_PLACEHOLDER                    # the reviewed #166 head (this runbook; R2b pins its copy)
git cat-file -t "$PR166"                                # expect: commit
DEP_FROM=a0a7fb87a65892412bc696c734df412ea66edc41       # fixed, already pushed: the option A recut that the
                                                        # approved dependency patch applies to
DEP_TO=8834ab00fd817d08c0805ebc420a9de9abc4f99b         # fixed, already pushed: the final commit of the approved
                                                        # dependency patch (update 905733e6 plus its review fix)
git cat-file -t "$DEP_FROM"                             # expect: commit
git cat-file -t "$DEP_TO"                               # expect: commit
PR170=6239d214c5d837fecee97bb4357f1379f6b45466          # fixed: the reviewed #170 head (R2b, R3d)
REL170=f9bbedad096fe9197103a62ade4110a5d73cf220         # fixed, already pushed: #170's squash on the release branch
PRE170=10b3239f2c91c3c2e7977cc7694153aeb1dd4e78         # fixed, already pushed: the release head before #170
git cat-file -t "$PR170"                                # expect: commit (else stop: the fetch did not bring it)
git cat-file -t "$REL170"                               # expect: commit
git cat-file -t "$PRE170"                               # expect: commit

# R1. The SHA is a commit on the pushed release branch.
git cat-file -t "$REL"                                  # expect: commit
git branch -r --contains "$REL"                         # expect: origin/eddie/improvement-release-bd83734
git rev-parse origin/eddie/improvement-release-bd83734  # expect: equals $REL (the reviewed head)

# R2. It is bd83734 plus release commits only: no main commits, no merges.
git merge-base --is-ancestor "$BASE" "$REL" && echo base-ok
test "$(git merge-base origin/main "$REL")" = "$BASE" && echo no-main-commits
git rev-list --merges "$BASE..$REL" | wc -l             # expect: 0
git log --oneline "$BASE..$REL"                         # expect, newest first: $REL itself, the recopy (R2b: it
                                                        # changes exactly the gate script's comment, R3d, and this
                                                        # runbook); f9bbedad, the #170 squash (REL170, R2b); then
                                                        # the four docs-only commits after DEP_TO, 10b3239f
                                                        # (PRE170), 3e3323fe, ade93e4d, 6f8694aa (R2b checks each
                                                        # changes only the two pinned docs: the privacy doc and
                                                        # this runbook); then the already-pushed 8834ab00 (review fix: Zod 3 offset-datetime
                                                        # validator, tests, doc wording), adebb752 (docs only: copy of
                                                        # this runbook), fac09c5e (docs only: privacy doc), 905733e6
                                                        # (the approved dependency security update); then the reviewed
                                                        # option A commit a0a7fb87 that copies main's 039, 040,
                                                        # migrate.ts; then the #165 and #164 squash commits

# R2b. The approved dependency patch is DEP_FROM..DEP_TO (fixed, already-pushed commits, not the release head).
#      From DEP_TO to PRE170 (the release head before #170), only two paths may change, in any commit, and
#      each must equal a pinned reviewed blob: the privacy doc (fixed blob, after the release's docs-only
#      commit 6f8694aa) and this runbook (the reviewed #166 head's blob or, in a single commit, an earlier
#      #166 head's blob from the fixed R2B_PRIOR_166 list; PRE170's tree must hold the #166 head's blob).
#      After PRE170 come exactly two commits: REL170, the squash of the reviewed #170 head PR170 (same tree,
#      exactly the nine #170 paths), and REL, the recopy, which changes exactly the gate script (R3d) and
#      this runbook (a mode 100644 blob). REL's own runbook cannot pin its own blob (that would be a loop); R1 (REL is the exact
#      reviewed release head) and the reviewer's review of REL cover it. No pin names REL's runbook blob.
git merge-base --is-ancestor "$DEP_FROM" "$DEP_TO" && echo dep-from-before-dep-to
                                                        # expect: dep-from-before-dep-to
git merge-base --is-ancestor "$DEP_TO" "$REL" && echo dep-to-in-release
                                                        # expect: dep-to-in-release
git rev-list --reverse "$DEP_FROM..$DEP_TO"             # expect exactly these four lines, in this order:
                                                        # 905733e67c8f45d618d61c5f94900a5535e98867
                                                        # fac09c5e8c48e52f48216502b53094202ac6e1fd
                                                        # adebb7527d736c99b5cea0a139a45d09fd90b911
                                                        # 8834ab00fd817d08c0805ebc420a9de9abc4f99b
R2B_PRIV=docs/bounded-continuous-improvement.md
R2B_RUNBOOK=docs/web-sync/improvement-production-switch-on-runbook.md
R2B_PRIV_BLOB=cbccec70a0467304a6b9e5c7a12d3a87ab513292  # fixed: the reviewed privacy doc after 6f8694aa
git cat-file -t "$R2B_PRIV_BLOB"                        # expect: blob
R2B_PRIV_ENTRY=$(printf '100644 blob %s\t%s' "$R2B_PRIV_BLOB" "$R2B_PRIV")
R2B_RB166=$(git ls-tree "$PR166" -- "$R2B_RUNBOOK") || R2B_RB166=
case "$R2B_RB166" in "100644 blob "*) ;; *) R2B_RB166= ;; esac   # empty = no usable #166 pin: every check fails
if R2B_DIFF=$(git diff --name-only "$DEP_TO" "$PRE170"); then
  while IFS= read -r p; do
    case "$p" in "" | "$R2B_PRIV" | "$R2B_RUNBOOK") ;; *) echo "R2B-PATH-MISMATCH $p" ;; esac
  done <<< "$R2B_DIFF"
else echo R2B-DIFF-FAILED; fi
                                                        # expect: no output (no other path differs between DEP_TO
                                                        # and PRE170)
R2B_N=0
R2B_BAD=0
# Earlier #166 heads whose runbook the release already copied after DEP_TO (full SHAs). The PR166 pin covers
# the newest head. When a later #166 head is copied into the release, the #166 revision that supersedes it
# appends the superseded head (the previous PR166) here. This list is never shortened.
R2B_PRIOR_166="21c3279eb8718636e38569a0d882d7d2a6f39bd2 dabd7d7e84cf54b5beeea6436ea24d02a87d474d"
R2B_PRIOR=
for h in $R2B_PRIOR_166; do
  if R2B_E=$(git ls-tree "$h^{commit}" -- "$R2B_RUNBOOK"); then :; else R2B_E=; fi
  case "$R2B_E" in
    "100644 blob "*) R2B_PRIOR="$R2B_PRIOR$R2B_E
" ;;
    *) echo "R2B-PRIOR-MISMATCH $h"; R2B_BAD=1 ;;
  esac
done                                                    # expect: no output
if R2B_LIST=$(git rev-list "$DEP_TO..$PRE170"); then echo r2b-range-listed; else echo R2B-RANGE-FAILED; R2B_BAD=1; fi
                                                        # expect: r2b-range-listed
for c in $R2B_LIST; do
  R2B_N=$((R2B_N + 1))
  if R2B_PATHS=$(git diff-tree --no-commit-id --name-only -r "$c"); then :; else
    echo "R2B-COMMIT-MISMATCH $c: git diff-tree failed"; R2B_BAD=1; continue; fi
  while IFS= read -r p; do
    case "$p" in
      "") continue ;;
      "$R2B_PRIV") R2B_WANT=$R2B_PRIV_ENTRY ;;
      "$R2B_RUNBOOK") R2B_WANT="$R2B_RB166
$R2B_PRIOR" ;;
      *) echo "R2B-COMMIT-MISMATCH $c: $p"; R2B_BAD=1; continue ;;
    esac
    R2B_OK=0
    if R2B_GOT=$(git ls-tree "$c" -- "$p"); then
      while IFS= read -r R2B_E; do
        if test -n "$R2B_E" && test "$R2B_GOT" = "$R2B_E"; then R2B_OK=1; fi
      done <<< "$R2B_WANT"
    fi
    if test "$R2B_OK" = 0; then
      echo "R2B-COMMIT-MISMATCH $c: $p is not a pinned 100644 blob"; R2B_BAD=1; fi
  done <<< "$R2B_PATHS"
done
if test "$R2B_BAD" = 0; then echo "r2b-commits-ok $R2B_N"; fi
                                                        # expect: r2b-commits-ok 4, the four docs-only commits R2
                                                        # lists from DEP_TO to PRE170 (6f8694aa, ade93e4d, 3e3323fe,
                                                        # 10b3239f); no R2B-COMMIT-MISMATCH (merges are already 0 in
                                                        # R2). Every commit that changes one of the two docs must
                                                        # leave it equal to its pin (for this runbook: the PR166
                                                        # entry or one R2B_PRIOR_166 entry, the full ls-tree line),
                                                        # so no unreviewed version (other content, a symlink, a
                                                        # deletion) can sit in between and be restored later. A Git
                                                        # failure prints a mismatch, never ok.
if R2B_GOT=$(git ls-tree "$PRE170" -- "$R2B_PRIV") && test "$R2B_GOT" = "$R2B_PRIV_ENTRY"; then
  echo privacy-doc-pinned-ok; else echo PRIVACY-DOC-MISMATCH; fi
                                                        # expect: privacy-doc-pinned-ok (PRE170's privacy doc: mode
                                                        # 100644, pinned blob)
case "$R2B_RB166" in
  "100644 blob "*) if test "$(git ls-tree "$PRE170" -- "$R2B_RUNBOOK")" = "$R2B_RB166"; then
                     echo runbook-pinned-ok; else echo RUNBOOK-MISMATCH; fi ;;
  *) echo RUNBOOK-MISMATCH ;;
esac                                                    # expect: runbook-pinned-ok (PRE170's runbook: mode 100644, the
                                                        # #166 head's blob; an R2B_PRIOR_166 blob is a
                                                        # RUNBOOK-MISMATCH here)
# R2b, #170 and the recopy. PR170 is two commits on PRE170; REL170 is its squash on the release (same tree,
# parent PRE170); REL is exactly one commit on REL170.
git rev-list --reverse "$PRE170..$PR170"                # expect exactly these two lines, in this order:
                                                        # 0bd38ba463b11352a5d1131db504a9761f228bc7
                                                        # 6239d214c5d837fecee97bb4357f1379f6b45466
test "$(git rev-parse "$PR170~2")" = "$PRE170" && echo pr170-based-on-pre170
                                                        # expect: pr170-based-on-pre170
test "$(git rev-parse "$REL170^{tree}")" = "$(git rev-parse "$PR170^{tree}")" && echo rel170-tree-is-pr170
                                                        # expect: rel170-tree-is-pr170 (so every REL170 path equals
                                                        # its PR170 blob)
test "$(git rev-parse "$REL170^")" = "$PRE170" && echo rel170-parent-is-pre170
                                                        # expect: rel170-parent-is-pre170
test "$(git rev-parse "$REL^")" = "$REL170" && echo rel-parent-is-rel170
                                                        # expect: rel-parent-is-rel170 (REL is one commit on REL170)
git merge-base --is-ancestor "$PRE170" "$REL" && echo pre170-in-release
                                                        # expect: pre170-in-release
git merge-base --is-ancestor "$REL170" "$REL" && echo rel170-in-release
                                                        # expect: rel170-in-release
git diff -O/dev/null --name-only "$PRE170" "$PR170"     # expect exactly these nine lines (the reviewed #170 diff):
                                                        # docs/bounded-continuous-improvement.md
                                                        # docs/web-sync/improvement-production-switch-on-runbook.md
                                                        # docs/web-sync/phi-production-runbook.md
                                                        # docs/web-sync/production-deployment-checklist.md
                                                        # scripts/web-sync-phi-production-gate.mjs
                                                        # scripts/web-sync-production-preflight.mjs
                                                        # sync-backend/tests/improvementProductionGateDocs.test.ts
                                                        # sync-backend/tests/phiProductionGate.test.ts
                                                        # sync-backend/tests/productionPreflight.test.ts
git diff-tree --no-commit-id --name-only -r "$REL170"   # expect exactly the same nine lines (REL170 changes only
                                                        # the #170 paths)
R2B_RB170=$(git ls-tree "$PR170" -- "$R2B_RUNBOOK") || R2B_RB170=
case "$R2B_RB170" in
  "100644 blob "*) if test "$(git ls-tree "$REL170" -- "$R2B_RUNBOOK")" = "$R2B_RB170"; then
                     echo runbook-170-pinned-ok; else echo RUNBOOK-170-MISMATCH; fi ;;
  *) echo RUNBOOK-170-MISMATCH ;;
esac                                                    # expect: runbook-170-pinned-ok (REL170's runbook: mode 100644,
                                                        # the #170 head's blob)
R2B_RELBAD=0
R2B_RELWANT="docs
docs/web-sync
$R2B_RUNBOOK
scripts
scripts/web-sync-phi-production-gate.mjs"               # exactly the two paths and their ancestor directories, in
                                                        # git's sorted order (-t also lists changed tree entries)
if R2B_RELPATHS=$(git diff-tree --no-commit-id --name-only -r -t "$REL"); then
  while IFS= read -r p; do
    case "$p" in
      "" | docs | docs/web-sync | scripts | scripts/web-sync-phi-production-gate.mjs | "$R2B_RUNBOOK") ;;
      *) echo "R2B-REL-PATH-MISMATCH $p"; R2B_RELBAD=1 ;;
    esac
  done <<< "$R2B_RELPATHS"
  if test "$R2B_RELPATHS" != "$R2B_RELWANT"; then
    echo "R2B-REL-PATH-MISMATCH not exactly the two paths"; R2B_RELBAD=1; fi
else echo R2B-REL-DIFF-FAILED; R2B_RELBAD=1; fi
case "$(git ls-tree "$REL" -- "$R2B_RUNBOOK")" in
  "100644 blob "*) ;;
  *) echo "R2B-REL-PATH-MISMATCH $R2B_RUNBOOK is not a 100644 blob"; R2B_RELBAD=1 ;;
esac
if test "$R2B_RELBAD" = 0; then echo rel-paths-ok; fi
                                                        # expect: rel-paths-ok, no R2B-REL-PATH-MISMATCH (the recopy
                                                        # changes exactly two paths, the gate script, R3d, and this
                                                        # runbook, and REL's runbook is a mode 100644 blob; -t also
                                                        # prints the changed directories docs, docs/web-sync, and
                                                        # scripts, and nothing else; a missing or extra path, an
                                                        # added subtree (even an empty one, which -r alone does not
                                                        # list), a deletion, or a symlink is a mismatch)
for p in "$R2B_PRIV" docs/web-sync/phi-production-runbook.md docs/web-sync/production-deployment-checklist.md; do
  want=$(git ls-tree "$PR170" -- "$p") || want=
  got=$(git ls-tree "$REL" -- "$p") || got=
  case "$want" in "100644 blob "*) ;; *) want= ;; esac
  if test -n "$want" && test "$got" = "$want"; then echo "rel-doc-pinned-ok $p"; else echo "REL-DOC-MISMATCH $p"; fi
done                                                    # expect: three rel-doc-pinned-ok lines, no REL-DOC-MISMATCH
                                                        # (mode 100644, the #170 head's blob; REL's own runbook is
                                                        # not pinned, see above)
git diff --name-only "$DEP_FROM" "$DEP_TO" -- . ':(exclude)docs/'
                                                        # expect exactly these 25 lines:
                                                        # sync-backend/package-lock.json
                                                        # sync-backend/package.json
                                                        # sync-backend/src/platform/improvementContracts.ts
                                                        # sync-backend/src/routes/aiExtract.ts
                                                        # sync-backend/src/routes/caseProofPacketReadiness.ts
                                                        # sync-backend/src/routes/caseProofSyntheticVision.ts
                                                        # sync-backend/src/routes/cdlCases.ts
                                                        # sync-backend/src/routes/deviceRecords.ts
                                                        # sync-backend/src/routes/imports.ts
                                                        # sync-backend/src/routes/sync.ts
                                                        # sync-backend/src/services/cdlCaseSyncService.ts
                                                        # sync-backend/src/validation/cdlCase.ts
                                                        # sync-backend/src/validation/doctorContact.ts
                                                        # sync-backend/src/validation/labWorkLog.ts
                                                        # sync-backend/src/validation/offsetDatetime.ts
                                                        # sync-backend/src/validation/operationalAsset.ts
                                                        # sync-backend/src/validation/patient.ts
                                                        # sync-backend/src/validation/pendingReview.ts
                                                        # sync-backend/src/validation/taskItem.ts
                                                        # sync-backend/tests/cdlCaseSync.test.ts
                                                        # sync-backend/tests/helpers/zod3OffsetDatetimeCases.ts
                                                        # sync-backend/tests/improvementContracts.test.ts
                                                        # sync-backend/tests/improvementRoutes.test.ts
                                                        # web/package-lock.json
                                                        # web/package.json

# R3. Changed paths are limited to docs, the two gate scripts, improvement server files, scripts and tests,
#     the migration runner, migrations 039, 040, 041, 042, and exactly two reviewed #165 CI files: the Web Sync
#     CI workflow and the synthetic migration-upgrade script (contents checked in R3b, R3c, R3d, R3e and R4),
#     plus exactly the 25 paths of the approved dependency patch (R2b; contents checked in R3b and R4).
#     No other .github/ path and no other root scripts/ path is allowed here.
git diff --name-only "$BASE" "$REL" | grep -Ev '^(docs/|scripts/web-sync-(phi-production-gate|production-preflight|caseproof-synthetic-migration-upgrade)\.mjs$|\.github/workflows/web-sync-ci\.yml$|sync-backend/tests/|sync-backend/scripts/improvement-[a-z-]+\.(mjs|ts)$|sync-backend/\.env\.example$|sync-backend/src/config\.ts$|sync-backend/src/db/migrate\.ts$|sync-backend/src/db/migrations/(039_cdl_case_sync_changed_at|040_cdl_case_sync_feed_index|041_improvement_event_receipt_retention|042_improvement_event_replay_keys)\.sql$|sync-backend/src/routes/improvement\.ts$|sync-backend/src/platform/(improvement[A-Za-z]*|postgresImprovementStore)\.ts$)' \
  | grep -vxF -f <(git diff --name-only "$DEP_FROM" "$DEP_TO" -- . ':(exclude)docs/')
                                                        # expect: no output (the upgrade script is pinned to $PR165 in
                                                        # R3e; the workflow is $BASE plus only the 42-row assertion,
                                                        # never a copy of $PR165's workflow; everything else in
                                                        # .github/ must still equal $BASE, R4)

# R3b. Expected tree. Every sync-backend/src file and every #165 improvement script on the release
#      equals: bd83734, plus main's migrate.ts, 039 and 040 (taken from $M), plus the reviewed #165 diff,
#      plus the approved dependency patch (DEP_FROM..DEP_TO, R2b) restricted to the same paths.
#      Built in a throwaway index file. No branch, ref, index, or working-tree file of the clone is changed.
R3B_TMP=$(mktemp -d)
GIT_INDEX_FILE="$R3B_TMP/index" git read-tree "$BASE"   # expect: no output
for p in sync-backend/src/db/migrate.ts \
         sync-backend/src/db/migrations/039_cdl_case_sync_changed_at.sql \
         sync-backend/src/db/migrations/040_cdl_case_sync_feed_index.sql; do
  GIT_INDEX_FILE="$R3B_TMP/index" git update-index --add --cacheinfo "100644,$(git rev-parse "$M:$p"),$p"
done                                                    # expect: no output
git diff "$M" "$PR165" -- sync-backend/src 'sync-backend/scripts/improvement-*' \
  | GIT_INDEX_FILE="$R3B_TMP/index" git apply --cached  # expect: no output (any error is a stop)
git diff "$DEP_FROM" "$DEP_TO" -- sync-backend/src 'sync-backend/scripts/improvement-*' \
  | GIT_INDEX_FILE="$R3B_TMP/index" git apply --cached  # expect: no output (any error is a stop)
GIT_INDEX_FILE="$R3B_TMP/index" git diff-index --cached --name-status "$REL" -- sync-backend/src 'sync-backend/scripts/improvement-*'
                                                        # expect: no output
rm -rf "$R3B_TMP"

# R3c. Pinned blobs: the upload route, the store, the runner, 041 and 042 are the reviewed #165 files.
for p in sync-backend/src/routes/improvement.ts \
         sync-backend/src/platform/postgresImprovementStore.ts \
         sync-backend/src/db/migrate.ts \
         sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql \
         sync-backend/src/db/migrations/042_improvement_event_replay_keys.sql; do
  if test "$(git rev-parse "$REL:$p")" = "$(git rev-parse "$PR165:$p")"; then echo "pinned-ok $p"; else echo "PINNED-MISMATCH $p"; fi
done                                                    # expect: five pinned-ok lines, no PINNED-MISMATCH
git diff --quiet "$M" origin/main -- sync-backend/src/db/migrate.ts sync-backend/src/db/migrations/ && echo main-runner-unchanged
                                                        # expect: main-runner-unchanged (else main moved on: re-review option A)

# R3d. Gate scripts: both root gate scripts, the tests that exercise them, and the test helper those tests
#      import. At PRE170 they are exactly bd83734's files plus the reviewed #164 diff: the scripts and the two
#      gate test files are byte-identical at bd83734 and at $M164; the docs test and the helper are new in
#      #164. The reviewed #170 (R2b) then changed both scripts and the three test files, not the helper. So
#      the preflight script and the three test files must equal the reviewed #170 files, the helper must
#      equal the reviewed #164 file, and the gate script must be the reviewed #170 file plus only the
#      recopy's comment rewording (every changed line a // comment line, the fixed patch ID, and the fixed
#      blob, because the patch ID ignores whitespace). This is
#      what makes a Step 1A PASS mean the #164 and #170 checks ran, including the PHI database-target check.
#      Run it before either script sees the proposed production env.
git diff --quiet "$BASE" "$M164" -- scripts/web-sync-phi-production-gate.mjs scripts/web-sync-production-preflight.mjs \
  sync-backend/tests/phiProductionGate.test.ts sync-backend/tests/productionPreflight.test.ts && echo gate-base-match
                                                        # expect: gate-base-match (else re-describe R3d first)
H=sync-backend/tests/helpers/caseInsensitiveEnv.ts
! git cat-file -e "$BASE:$H" 2>/dev/null && ! git cat-file -e "$M164:$H" 2>/dev/null \
  && git cat-file -e "$PR164:$H" 2>/dev/null && echo gate-helper-new-in-164
                                                        # expect: gate-helper-new-in-164 (else re-describe R3d first)
                                                        # (absent at $BASE and at the merge base $M164, present at $PR164)
git diff --quiet "$PR164" "$PRE170" -- scripts/web-sync-phi-production-gate.mjs scripts/web-sync-production-preflight.mjs \
  sync-backend/tests/phiProductionGate.test.ts sync-backend/tests/productionPreflight.test.ts \
  sync-backend/tests/improvementProductionGateDocs.test.ts "$H" && echo gate-pre170-is-164
                                                        # expect: gate-pre170-is-164 (#170 was reviewed on top of the
                                                        # reviewed #164 files)
for p in scripts/web-sync-production-preflight.mjs \
         sync-backend/tests/phiProductionGate.test.ts \
         sync-backend/tests/productionPreflight.test.ts \
         sync-backend/tests/improvementProductionGateDocs.test.ts; do
  want=$(git rev-parse --verify --quiet "$PR170:$p") || want=
  got=$(git rev-parse --verify --quiet "$REL:$p") || got=
  if test -n "$want" && test "$got" = "$want"; then echo "gate-pinned-ok $p"; else echo "GATE-PINNED-MISMATCH $p"; fi
done                                                    # expect: four gate-pinned-ok lines (the #170 blobs)
want=$(git rev-parse --verify --quiet "$PR164:$H") || want=
got=$(git rev-parse --verify --quiet "$REL:$H") || got=
if test -n "$want" && test "$got" = "$want"; then echo "gate-pinned-ok $H"; else echo "GATE-PINNED-MISMATCH $H"; fi
                                                        # expect: gate-pinned-ok for the helper (the #164 blob; #170
                                                        # does not change it)
GATE=scripts/web-sync-phi-production-gate.mjs
GATE_COMMENT_PATCH_ID=879d3ca5d5639d40276cabe82efa1f190448abfb
                                                        # fixed: git patch-id --stable of the recopy's reviewed
                                                        # comment rewording of the #170 gate script (P3 F-1)
GATE_REL_BLOB=9fa6fdff9d7cccb9160df94e7207ac4d9ce7eb9d  # fixed: the recopy's reviewed gate script blob. git patch-id
                                                        # ignores whitespace, so only this pins the exact bytes. It
                                                        # names the gate script's blob, not this runbook's: no loop.
GATE_OK=0
if GATE_U0=$(git diff-tree -r -U0 "$PR170" "$REL" -- "$GATE") \
  && GATE_BODY=$(awk '/^@@ / { h = 1; next } h' <<< "$GATE_U0") && test -n "$GATE_BODY" \
  && test "$(grep -Evc '^[+-][[:space:]]*//' <<< "$GATE_BODY")" = 0; then
  echo gate-comment-only-ok; GATE_OK=1; else echo GATE-NOT-COMMENT-ONLY; fi
                                                        # expect: gate-comment-only-ok (the change is not empty, and
                                                        # every added or removed line is a // comment line)
GATE_PID=$(git diff-tree -r -p "$PR170" "$REL" -- "$GATE" | git patch-id --stable) || GATE_PID=
case "$GATE_PID" in "$GATE_COMMENT_PATCH_ID "*) ;; *) GATE_OK=0 ;; esac
case "$(git ls-tree "$REL" -- "$GATE")" in "100644 blob "*) ;; *) GATE_OK=0 ;; esac
GATE_GOT=$(git rev-parse --verify --quiet "$REL:$GATE") || GATE_GOT=
test "$GATE_GOT" = "$GATE_REL_BLOB" || GATE_OK=0
if test "$GATE_OK" = 1; then echo "gate-pinned-ok $GATE"; else echo "GATE-PINNED-MISMATCH $GATE"; fi
                                                        # expect: gate-pinned-ok for the gate script (comment-only,
                                                        # the fixed patch ID, the fixed blob, mode 100644). In all, six
                                                        # gate-pinned-ok lines and no GATE-PINNED-MISMATCH (a path
                                                        # missing on either side is a mismatch, never a match)
git diff --name-only "$M164" "$PR164" -- scripts/      # expect exactly these two lines:
                                                        # scripts/web-sync-phi-production-gate.mjs
                                                        # scripts/web-sync-production-preflight.mjs

# R3e. Web Sync CI files. Under option A the ledger ends at 42 rows, but bd83734's web-sync-ci.yml
#      asserts 38 (main's asserts 40). The reviewed #165 head carries the 42 assertion, plus the
#      synthetic migration-upgrade script and that script's test.
#      The upgrade script and its test on the release must be byte-identical to $PR165 (main's
#      no-transaction handling that 040 needs, plus #165's parser fix). #165 must change no other
#      .github/ path.
#      caseproofControlledPilotRehearsal.test.ts must also be the $PR165 file (identical to main's):
#      bd83734's copy mocks every query that contains `indexdef` with catalog rows, so the pinned
#      upgrade script's 040 replay check (`AS sync_feed_index_verified`, which calls
#      pg_get_indexdef) gets no `t` and throws
#      synthetic_migration_replay_index_mismatch:040_cdl_case_sync_feed_index.sql in the backend job.
#      The workflow on the release must NOT be a copy of $PR165's workflow: $PR165 is based on main
#      and also adds two steps that run root scripts bd83734 does not have
#      (test-case-sync-late-commit.cjs, assert-caseproof-holdout-isolation.mjs). Those steps would
#      fail on an option A tree. The release workflow is $BASE plus only the reviewed 42-row
#      ledger assertion (the if/echo/exit block that also appears once in $PR165), replacing
#      `test "$ledger_count" = "38"`. Unrelated workflow content stays equal to $BASE.
git diff --name-only "$M" "$PR165" -- .github/          # expect exactly this one line:
                                                        # .github/workflows/web-sync-ci.yml
for p in scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs \
         sync-backend/tests/caseproofSyntheticMigrationUpgrade.test.ts \
         sync-backend/tests/caseproofControlledPilotRehearsal.test.ts; do
  want=$(git rev-parse --verify --quiet "$PR165:$p") || want=
  got=$(git rev-parse --verify --quiet "$REL:$p") || got=
  if test -n "$want" && test "$got" = "$want"; then echo "ci-pinned-ok $p"; else echo "CI-PINNED-MISMATCH $p"; fi
done                                                    # expect: three ci-pinned-ok lines, no CI-PINNED-MISMATCH
                                                        # (a path missing on either side is a mismatch, never a match)
test "$(git rev-parse "$REL:.github/workflows/web-sync-ci.yml")" != "$(git rev-parse "$PR165:.github/workflows/web-sync-ci.yml")" && echo ci-workflow-not-copied-from-165
                                                        # expect: ci-workflow-not-copied-from-165
git show "$PR165:.github/workflows/web-sync-ci.yml" | grep -cF '"$ledger_count" != "42"'
                                                        # expect: 1
git show "$REL:.github/workflows/web-sync-ci.yml" | grep -cF '"$ledger_count" != "42"'
                                                        # expect: 1
git show "$REL:.github/workflows/web-sync-ci.yml" | grep -cF 'test "$ledger_count" = "38"'
                                                        # expect: 0
git show "$REL:.github/workflows/web-sync-ci.yml" | grep -cF 'test "$ledger_count" = "40"'
                                                        # expect: 0
git show "$REL:.github/workflows/web-sync-ci.yml" | grep -cF 'test-case-sync-late-commit.cjs'
                                                        # expect: 0
git show "$REL:.github/workflows/web-sync-ci.yml" | grep -cF 'assert-caseproof-holdout-isolation.mjs'
                                                        # expect: 0
git diff -U0 "$BASE" "$REL" -- .github/workflows/web-sync-ci.yml
                                                        # expect: exactly one hunk, which removes the single line
                                                        #   test "$ledger_count" = "38"
                                                        # and adds the four-line 42-count if/echo/exit block that
                                                        # also appears once in $PR165. No other added or removed
                                                        # lines (no new steps, no new path filters).

# R4. Migrations: 001..038 unchanged from bd83734, plus main's 039 and 040 byte for byte, plus the
#     reviewed #165 041 and 042 (R3c). The directory has no gap. No build or deploy-config change; the four
#     package files equal DEP_TO's (the approved dependency update, R2b); and no .github/ change other than
#     web-sync-ci.yml, which R3e requires to be $BASE plus only the 42-row assertion.
git diff --name-status "$BASE" "$REL" -- sync-backend/src/db/migrations
                                                        # expect exactly these four lines:
                                                        # A	sync-backend/src/db/migrations/039_cdl_case_sync_changed_at.sql
                                                        # A	sync-backend/src/db/migrations/040_cdl_case_sync_feed_index.sql
                                                        # A	sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql
                                                        # A	sync-backend/src/db/migrations/042_improvement_event_replay_keys.sql
git diff --quiet "$M" "$REL" -- sync-backend/src/db/migrations/039_cdl_case_sync_changed_at.sql \
  sync-backend/src/db/migrations/040_cdl_case_sync_feed_index.sql && echo main-039-040-match
                                                        # expect: main-039-040-match
git ls-tree --name-only "$REL" sync-backend/src/db/migrations/ | wc -l
                                                        # expect: 42
git ls-tree --name-only "$REL" sync-backend/src/db/migrations/ | tail -4
                                                        # expect, in this order:
                                                        # sync-backend/src/db/migrations/039_cdl_case_sync_changed_at.sql
                                                        # sync-backend/src/db/migrations/040_cdl_case_sync_feed_index.sql
                                                        # sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql
                                                        # sync-backend/src/db/migrations/042_improvement_event_replay_keys.sql
git diff --quiet "$BASE" "$REL" -- sync-backend/Dockerfile sync-backend/tsconfig.json deploy/ \
  web/ ':(exclude)web/package.json' ':(exclude)web/package-lock.json' && echo build-config-unchanged
                                                        # expect: build-config-unchanged (the backend Dockerfile, its
                                                        # tsconfig, deploy/, and all of web/ other than its two package
                                                        # files, including web/Dockerfile and web/vite.config.ts,
                                                        # equal $BASE)
git diff --quiet "$DEP_TO" "$REL" -- sync-backend/package.json sync-backend/package-lock.json \
  web/package.json web/package-lock.json && echo packages-match-approved-patch
                                                        # expect: packages-match-approved-patch
git diff -U0 "$BASE" "$DEP_TO" -- sync-backend/package.json web/package.json | grep -E '^[-+]' | grep -Ev '^(\+\+\+|---) '
                                                        # expect exactly these 16 lines (the 905733e6 version and
                                                        # override changes; sync-backend first, then web):
                                                        # -    "fastify": "^5.2.1",
                                                        # +    "fastify": "5.12.2",
                                                        # -    "zod": "^3.24.1"
                                                        # +    "zod": "4.6.6"
                                                        # +  },
                                                        # +  "overrides": {
                                                        # +    "@fastify/busboy": "3.2.2",
                                                        # +    "fast-uri": "3.1.7",
                                                        # +    "source-map-js": "1.2.2",
                                                        # +    "vite": "8.1.6"
                                                        # -    "vite": "^8.0.16"
                                                        # +    "vite": "^8.1.6"
                                                        # +  },
                                                        # +  "overrides": {
                                                        # +    "source-map-js": "1.2.2",
                                                        # +    "browserslist": "4.28.7"
git diff --quiet "$BASE" "$REL" -- .github/ ':(exclude).github/workflows/web-sync-ci.yml' && echo github-unchanged-except-web-sync-ci
                                                        # expect: github-unchanged-except-web-sync-ci
git diff --name-status "$BASE" "$REL" -- .github/       # expect exactly this one line:
                                                        # M	.github/workflows/web-sync-ci.yml

# R5. Improvement routes: the six bd83734 routes plus admin/analysis-runs, each with the flag hook.
git grep -n 'app\.\(get\|post\)("/v1/improvement' "$REL" -- sync-backend/src/routes/improvement.ts
                                                        # expect: 7 lines, each containing { onRequest

# R7. Web Sync CI is green on the exact release SHA (read-only GitHub API). This block does not trigger CI.
#     The workflow_dispatch run it reads needs Tina's direct yes; Eddie dispatches it only after that yes,
#     outside this runbook. No such run exists yet on any release head (not on a0a7fb87, not on 8834ab00).
gh run list --repo tinatsntx/Clinic-Case-Manager --workflow web-sync-ci.yml --commit "$REL" --event workflow_dispatch \
  --json databaseId,headSha,headBranch,status,conclusion \
  --jq '.[] | "\(.headSha) \(.headBranch) \(.status) \(.conclusion) \(.databaseId)"'
                                                        # expect: at least one line "$REL eddie/improvement-release-bd83734
                                                        # completed success <run id>"
gh run view RUN_ID_FROM_THE_LINE_ABOVE --repo tinatsntx/Clinic-Case-Manager --json headSha,conclusion,jobs \
  --jq '"\(.headSha) \(.conclusion)", (.jobs[] | "\(.name) \(.conclusion)")'
                                                        # expect: "$REL success", then backend, web, synthetic-staging,
                                                        # and security-scan, each "success" (no skipped or missing job)
```

R3d-neg and R6 run on one extracted copy of the exact release tree, with synthetic data only.

**R3d-neg, the negative synthetic database-target check.** It runs the pinned #170 preflight tests (R3d) against the release tree's own preflight script. One test is the positive control: synthetic `DATABASE_URL`s that match the synthetic `PHI_DATABASE_HOST`, `PHI_DATABASE_DB_NAME`, and `PHI_DATABASE_PORT` declarations pass. The other is the negative check: a synthetic `DATABASE_URL` whose host or database name differs from the declarations fails with only the `DATABASE_URL` finding, and the report holds none of the URL's parts. All values are `example.invalid` fixtures inside the test file. No env file is read, and nothing connects to any database. Both test names are in the pinned #170 `sync-backend/tests/productionPreflight.test.ts` (`6239d214`). If a later reviewed revision renames either test, the reviewer updates both names here before the run. A run that matches fewer than two tests is a stop.

**R6, the synthetic upload proof.** It uses the #165 proof script that the release itself carries (R3b checks it is the reviewed file). The script never uses a database it did not create. It **refuses to run when `DATABASE_URL` is set at all** (it prints `REFUSED` and exits non-zero before opening any connection), so leave `DATABASE_URL` unset; the `env -u` below makes sure. It starts its **own** disposable PostgreSQL cluster in a fresh private temporary directory (trust auth, no TCP listener, a private Unix socket only) from the binaries in `IMPROVEMENT_PROOF_PG_BIN`, and it stops and removes that cluster at the end, also on failure or refusal. Set `IMPROVEMENT_PROOF_PG_BIN` to the absolute path of a local directory that holds `initdb`, `pg_ctl`, and `postgres` (for example a PostgreSQL 16 `bin` directory on that Linux machine). No other database setup is needed, and no shared, staging, or production database is involved.

**Where R6 can run: local Linux with procfs, as a non-root user.** Installing PostgreSQL binaries is not enough on its own. Before it opens any connection, the #165 proof guard checks that the cluster's socket is held by the proof's own postmaster. It reads that from Linux procfs: `/proc/net/unix`, `/proc/<pid>/fd`, `/proc/<pid>/stat`, `/proc/<pid>/cwd`, and `/proc/<pid>/comm`, for processes of the current user. When it cannot read them, it prints `REFUSED: … cannot verify which process holds the proof socket (needs Linux /proc); refusing before connecting` and exits non-zero. So:

- Run R6 on a **local Linux** machine, VM, or container, with `/proc` mounted and readable for the user's own processes. macOS has no `/proc`, so a macOS reviewer cannot pass R6 on macOS itself. Use a local Linux VM or container instead. Do not use a shared host or a CI runner.
- Run it as a **non-root** user. `initdb` refuses to run as root, and the guard compares socket, directory, and process owners with the current user ID. A container that runs as root by default needs a non-root user for this step.
- The environment check in the block below must print `r6-env-ok` first. If it fails, it prints `STOP: R6 cannot run here …` and ends the whole block before the proof starts: R6 has not run, and a refusal is not a pass.

These requirements do not relax R6. It still needs exit status `0`, no `FAIL` line, no unexpected `REFUSED` line (below), `PASS` lines for 18a, 18b, 18c, 18d, 18g, and 18j, and `RESULT: PASS` as the last line.

**Expected `REFUSED:` lines.** A passing run prints a few `REFUSED:` lines of its own. They come from the guard self-checks `0b`–`0e`: the proof starts its launcher with a URL or socket that the guard must refuse (no explicit port, a TCP loopback URL, a non-proof database name, a forwarding socket), the launcher prints its `REFUSED:` reason, and the very next line is the `PASS 0b`–`PASS 0e` line that confirms the refusal happened. A run of the #165 head `5ad40444` on local Linux printed four of them, each followed by its `PASS 0…` line, and ended with `RESULT: PASS`. The proof's **own** refusal is different: it prints `REFUSED: …`, exits `2`, and prints no `RESULT` line. The block treats a `REFUSED:` line as expected only when the very next line starts `PASS 0`; any other `REFUSED:` line, a non-zero exit, or a last line other than `RESULT: PASS` is a stop.

Run the block from the clone where R1–R5 passed, in the same terminal session (so `REL` is still set). Everything between the parentheses is one subshell with `set -euo pipefail` and an explicit `|| exit 1` on every step, so the first failed step (an unset `REL`, a failed extraction, a blob mismatch, a failed `cd`, a failed `npm ci`, a failed or short test run, a failed environment check, or a failed proof) ends the block. Nothing after it runs, and in particular no test and no proof can run in whatever directory the shell happened to be in, such as a working-tree `sync-backend/`. Ending the subshell does not close the terminal. After the cleanup and the status line, the last line `(exit "$rel_rc")` makes the pasted block itself return the saved status, so a caller that checks `$?` sees a failed extraction, test, or proof as a failure rather than the success of the final `echo`; it runs in its own subshell, so it does not close the terminal either.

```bash
REL_TMP=$(mktemp -d)
rel_rc=0
( set -euo pipefail
  case "$REL_TMP" in /?*) ;; *) echo 'STOP: mktemp gave no absolute directory'; exit 1;; esac
  rel_commit=$(git rev-parse --verify --quiet "$REL^{commit}") || { echo 'STOP: REL is not a commit in this clone'; exit 1; }
  git archive "$rel_commit" sync-backend scripts | tar -x -C "$REL_TMP" || exit 1
  # The extracted files that R3d-neg and R6 run are the release blobs (an empty blob ID never matches).
  for p in scripts/web-sync-production-preflight.mjs \
           scripts/web-sync-phi-production-gate.mjs \
           sync-backend/tests/productionPreflight.test.ts \
           sync-backend/tests/phiProductionGate.test.ts \
           sync-backend/tests/helpers/caseInsensitiveEnv.ts \
           sync-backend/scripts/improvement-analysis-local-proof.mjs; do
    want=$(git rev-parse --verify --quiet "$rel_commit:$p") || { echo "EXTRACT-MISMATCH $p"; exit 1; }
    got=$(git hash-object --no-filters "$REL_TMP/$p") || { echo "EXTRACT-MISMATCH $p"; exit 1; }
    { test -n "$want" && test "$got" = "$want"; } || { echo "EXTRACT-MISMATCH $p"; exit 1; }
    echo "extract-ok $p"
  done
  cd "$REL_TMP/sync-backend" || exit 1
  npm ci || exit 1

  # R3d-neg. Mismatched PHI database target fails; matching synthetic target passes (synthetic fixtures only).
  NO_COLOR=1 npx vitest run tests/productionPreflight.test.ts \
    -t 'fails an enabled improvement runtime whose neutral-named DATABASE_URL is not the declared PHI database|accepts an enabled improvement runtime on the declared PHI targets with a PHI database' \
    2>&1 | tee "$REL_TMP/r3d-neg-named.log" || exit 1
  grep -Eq 'Tests +2 passed' "$REL_TMP/r3d-neg-named.log" || { echo 'STOP: R3d-neg did not run exactly two passing tests'; exit 1; }
  if grep -Eq '(Test Files|Tests) .*[0-9]+ failed' "$REL_TMP/r3d-neg-named.log"; then echo 'STOP: R3d-neg has a failed test'; exit 1; fi
  NO_COLOR=1 npx vitest run tests/productionPreflight.test.ts tests/phiProductionGate.test.ts \
    2>&1 | tee "$REL_TMP/r3d-neg-files.log" || exit 1
  if grep -Eq '(Test Files|Tests) .*[0-9]+ failed' "$REL_TMP/r3d-neg-files.log"; then echo 'STOP: a pinned gate test failed'; exit 1; fi
  echo r3d-neg-ok

  # R6. Synthetic upload of a 121-day-old backlog on the exact release tree (the proof's own disposable cluster).
  #     Local Linux with readable procfs, non-root user (see "Where R6 can run").
  { test "$(uname -s)" = Linux && test -r /proc/net/unix && test -r "/proc/$$/stat" && test -d "/proc/$$/fd" \
      && test "$(id -u)" != 0; } || { echo 'STOP: R6 cannot run here (needs local Linux, readable procfs, non-root)'; exit 1; }
  echo r6-env-ok
  env -u DATABASE_URL IMPROVEMENT_PROOF_PG_BIN=/abs/path/to/postgres/bin NODE_ENV=development \
    node scripts/improvement-analysis-local-proof.mjs 2>&1 | tee "$REL_TMP/r6.log" || exit 1
  if grep -Eq '^FAIL' "$REL_TMP/r6.log"; then echo 'STOP: R6 printed a FAIL line'; exit 1; fi
  # A REFUSED line counts as expected only when the very next line is the guard self-check PASS 0... line.
  awk '/^REFUSED/ { if (r) bad = 1; r = 1; next } r { if ($0 !~ /^PASS 0[a-z]* /) bad = 1; r = 0 }
       END { if (r) bad = 1; exit bad }' "$REL_TMP/r6.log" || { echo 'STOP: R6 printed an unexpected REFUSED line'; exit 1; }
  for id in 18a 18b 18c 18d 18g 18j; do
    grep -Eq "^PASS $id " "$REL_TMP/r6.log" || { echo "STOP: R6 has no PASS line for $id"; exit 1; }
  done
  # Before the cap, 18g asserted the opposite (old events stored), so its label must name the age rejection.
  grep -Eq '^PASS 18g .*age-rejected per item' "$REL_TMP/r6.log" || { echo 'STOP: R6 18g is not the capture-age rejection'; exit 1; }
  test "$(tail -n 1 "$REL_TMP/r6.log")" = 'RESULT: PASS' || { echo 'STOP: R6 did not end with RESULT: PASS'; exit 1; }
  echo r6-ok ) || rel_rc=$?
case "$REL_TMP" in /?*) rm -rf "$REL_TMP";; esac        # the proof has already removed its own cluster
echo "release-tree checks exit status: $rel_rc"
(exit "$rel_rc")                                        # the block itself returns the saved status
```

Expect, in order: six `extract-ok` lines, `npm ci` output, the named R3d-neg run with `Tests  2 passed` and no failed test, the full run of both pinned gate test files with no failed test, `r3d-neg-ok`, `r6-env-ok`, the proof output (`PASS` lines for 18a, 18b, 18c, 18d, 18g, and 18j, no line starting `FAIL`, a `REFUSED:` line only directly before a guard self-check `PASS 0…` line, and `RESULT: PASS` as its last line), `r6-ok`, and `release-tree checks exit status: 0`. R3d-neg and R6 pass only with both `r3d-neg-ok` and `r6-ok` and an exit status of `0`. Any `STOP` or `EXTRACT-MISMATCH` line, a missing marker, or a non-zero exit status is a stop. `pipefail` makes a failed `git archive`, `vitest`, or proof run fail its pipeline even though `tee` succeeds. The logs hold synthetic output only and are removed with the extraction. Edit only the `IMPROVEMENT_PROOF_PG_BIN` path.

What R6 proves on the release tree itself:

- The proof's server starts with `RUN_MIGRATIONS_ON_START=true` on the empty disposable database, so the release tree's **own runner** applies its **own** directory, `001` to `042`, including the non-transactional `040` and the replay-key table of `042`. A gap or missing runner support stops it here.
- 18a: through the real `POST /v1/improvement/events/batch` route, a batch that mixes synthetic events with `occurredAt` 121 days ago and fresh events is accepted whole (`202`, no `400` for age).
- 18b: every old row is stored with `expires_at = received_at + 90 days`, where `occurred_at + 90 days` is already past.
- 18c: the server's own expired-event retention statement keeps every one of those rows.
- 18d: an analysis run counts the old rows as baseline evidence and creates a candidate, and releases nothing.
- 18j: a retry of an already-accepted event **after its raw row has expired** and been removed by retention is answered `202` as `already received`, and the daily aggregate count does not change, because the replay key outlives the raw row. The same event ID with a changed payload gets `409`. This is the case `042` exists for. If the reviewed #165 renames 18j, the reviewer updates the label here before the run; a run with no replay-after-expiry `PASS` line is a stop.
- 18g: the 180-day capture-age cap, through the real route. One batch holds a synthetic event 400 days old, one at year `0001`, and one fresh event. It is answered `202` with `accepted` `1` and `duplicates` `2`, and the account then has exactly one raw row (retained), one replay key, and one daily aggregate (not expired): the two over-cap events are acknowledged but not stored, keyed, or aggregated. The 18a–18d events are 121 days old, so 18g is the only R6 step over the cap. As of #165 `1712ebaf` (`sync-backend/scripts/improvement-analysis-local-proof.mjs`) the label starts `18g 400-day-old and year-0001 events age-rejected per item`, and the block requires a `PASS 18g` line containing `age-rejected per item`. Before the cap (for example at `5ad40444`), 18g asserted the opposite, that such events are stored, so a bare `PASS 18g` is not enough. If the reviewed #165 renames or renumbers it, the reviewer updates the id and that text here before the run; a run with no capture-age `PASS` line is a stop. The reviewer also confirms on `PR165_REVIEWED_SHA_PLACEHOLDER` that the #165 tests cover a batch whose events are **all** over the cap reaching `appendEvents` (`202`, `accepted: 0`, retention still run), and records only `covered` or `not covered`. `not covered` is a stop.

Continue only if every line gives the expected result. Any other result means the head is not the reviewed release, so stop. In particular, any path that R3 prints, a `git apply` error or any output from `diff-index` in R3b, a `PINNED-MISMATCH` in R3c, a migration change other than the four added files, a `039` or `040` that differs from `main`, a missing `pr165-not-on-main`, `pr164-not-on-main`, `gate-base-match`, `main-runner-unchanged`, `main-039-040-match`, `build-config-unchanged`, `packages-match-approved-patch`, or `github-unchanged-except-web-sync-ci`, a `DEP_FROM` or `DEP_TO` that is not a commit, a missing `dep-from-before-dep-to` or `dep-to-in-release`, an R2b commit list other than the four named commits, a `PR166`, `PR170`, `REL170`, or `PRE170` that is not a commit, an `R2B_PRIV_BLOB` that is not a blob, any path other than the privacy doc and this runbook printed between `DEP_TO` and `PRE170`, a missing `r2b-range-listed` or `r2b-commits-ok`, an `r2b-commits-ok` count other than `4`, an `R2B-RANGE-FAILED`, `R2B-PRIOR-MISMATCH`, or `R2B-COMMIT-MISMATCH`, a `PRIVACY-DOC-MISMATCH` or `RUNBOOK-MISMATCH` (or a missing `privacy-doc-pinned-ok` or `runbook-pinned-ok`), a `PRE170`…`PR170` commit list other than the two named commits, a missing `pr170-based-on-pre170`, `rel170-tree-is-pr170`, `rel170-parent-is-pre170`, `rel-parent-is-rel170`, `pre170-in-release`, `rel170-in-release`, `runbook-170-pinned-ok`, or `rel-paths-ok`, a #170 path list (`PRE170`…`PR170`, or `REL170`'s own) other than the nine named paths, a `RUNBOOK-170-MISMATCH`, `R2B-REL-PATH-MISMATCH`, `R2B-REL-DIFF-FAILED`, or `REL-DOC-MISMATCH`, fewer than three `rel-doc-pinned-ok` lines, a dependency-patch path list other than the 25 named paths, a `$BASE`…`DEP_TO` package.json change list other than the 16 named lines, any `.github/` line in R4's name-status other than the one `M` line for `web-sync-ci.yml`, a #165 `.github/` list other than that one file, a `CI-PINNED-MISMATCH`, fewer than three `ci-pinned-ok` lines, a missing `ci-workflow-not-copied-from-165`, a leftover 38- or 40-row test or a main-only CI script in the release workflow, a `$BASE`…`$REL` workflow diff that is not the single 42-row hunk, or a ledger-assertion count other than `1` in R3e, no `workflow_dispatch` run of Web Sync CI on `$REL` that ended `completed success` with all four jobs `success` in R7, a `GATE-PINNED-MISMATCH` or `GATE-NOT-COMMENT-ONLY`, fewer than six `gate-pinned-ok` lines, a missing `gate-helper-new-in-164`, `gate-pre170-is-164`, or `gate-comment-only-ok`, or a different #164 script list in R3d, any `STOP` or `EXTRACT-MISMATCH` line, fewer than two matched tests, a failed test, or a missing `r3d-neg-ok` in R3d-neg, or a missing `r6-env-ok`, any `FAIL` line, a `REFUSED:` line that is not directly followed by a guard self-check `PASS 0…` line, a missing `PASS` line for 18a, 18b, 18c, 18d, 18g, or 18j, a `STOP: R6 18g is not the capture-age rejection`, a last line other than `RESULT: PASS`, or a missing `r6-ok` in R6, or a non-zero `release-tree checks exit status`, is a stop.

R7 only reads. The manually dispatched `workflow_dispatch` Web Sync CI run on the exact release SHA needs Tina's **direct yes**, and Eddie runs that dispatch only after that yes. This runbook does not start the run. No such run exists yet on any release head (not on the recut `a0a7fb87`, not on `8834ab00`). The release now carries the approved dependency update (R2b), so this run is also the first Web Sync CI result for that update on the release tree. Tina's Nov 24 yes for the dependency update is not a yes for this dispatch.

Why R3b and R3c compare blob IDs. R3, R4, and R5 check only paths, the SQL blob, and route declarations. A release could pass them while carrying `041` together with an **older** upload route and store. The old route still rejects every batch with an event more than 90 days old (`400`), and the old store still writes the 035 expiry. R3b compares every `sync-backend/src` file and every #165 improvement script with the expected tree, so any content or position difference shows up. R3c pins the five files the upload depends on directly to the reviewed #165 commit. (`041` and `042` are new files, and the pinned store names `042`'s table on the upload and retention paths, so a release that carried the store without `042`, or an older `042`, fails R3c and R4.) (`routes/improvement.ts` and `postgresImprovementStore.ts` are byte-identical at `bd83734` and at `$M`, so the release file must equal the #165 file exactly. `migrate.ts` under option A is `main`'s file plus the #165 hunk, which is the #165 file.) `git apply` uses the hunk context, so it places each #165 change at the same spot in the `bd83734` file even where the line numbers differ from `main` (`config.ts` and `improvementContracts.ts` also differ between `bd83734` and `main`). It refuses a hunk whose context does not match. R6 then checks the behavior, not just the bytes.

Why R3b also applies the dependency patch. The release carries the dependency security update Tina approved on Nov 24, 2026 (`905733e6`: Zod 4.6.6 with `uuid()` → `guid()` at 36 sites in `sync-backend/src`, an `aiExtract` `z.record` fix, Fastify 5.12.2, npm overrides, web Vite `^8.1.6` with overrides) and its review fix (`8834ab00`: `sync-backend/src/validation/offsetDatetime.ts`, the Zod 3.25.76 offset-datetime regex, used by `improvementContracts.ts` and `routes/sync.ts`, plus tests). That patch touches 16 `sync-backend/src` files that are not in the #165 diff. R3b therefore applies `git diff "$DEP_FROM" "$DEP_TO"`, restricted to `sync-backend/src` and the #165 improvement scripts (the patch touches no script), on top of the #165 diff in the same throwaway index. `DEP_FROM` and `DEP_TO` are fixed, already-pushed commits, not the release head, so copying this runbook into the release creates no loop. R2b pins their commit list and the patch's 25 paths. From `DEP_TO` to `PRE170` (`10b3239f`, the release head before #170) it allows only two paths to change, both in the endpoint diff and in each commit (so a change followed by a revert is caught): `docs/bounded-continuous-improvement.md`, which must equal the fixed reviewed blob `cbccec70` (mode `100644`, the privacy doc after the release's docs-only commit `6f8694aa`), and this runbook, which must equal its blob at the reviewed #166 head `PR166_REVIEWED_SHA_PLACEHOLDER` (mode `100644`). A single commit may instead leave the runbook equal to an earlier #166 head's blob listed in the fixed `R2B_PRIOR_166` list (the release's earlier copy commits `ade93e4d` and `3e3323fe` carry #166 `21c3279e` and `dabd7d7e`, and pushed history cannot change); each #166 revision that supersedes a copied head appends it, and the list is never shortened. `PRE170`'s tree must equal the #166 head's blob. After `PRE170` come exactly two commits. `REL170` (`f9bbedad`) is the squash of the reviewed #170 head `PR170` (`6239d214`, two commits on `PRE170`): the same tree, and exactly the nine #170 paths (four docs, the two gate scripts, and three gate tests), so its runbook is the #170 blob. The release head is the recopy, one commit on `REL170` that changes exactly two paths, the gate script's comment (R3d) and this runbook (a mode `100644` blob); at the release head the privacy doc and the two other #170 docs must still equal the #170 blobs. No other doc may change, including docs that tests or gates read. The release head's own runbook cannot pin its own blob (that would be a loop); R1 (the release head is the exact reviewed head) and the reviewer's review of that head cover it. Every runbook pin names a fixed commit (`PR166`, `PR170`), never the release head, so the release's byte-for-byte copy of this file (placeholder text included) stays free of a loop. R4 checks the four package files byte for byte against `DEP_TO`. The patch touches none of the five R3c files (`routes/improvement.ts`, `postgresImprovementStore.ts`, `migrate.ts`, `041`, `042`), so R3c is unchanged. R6 and R7 then check behavior on the release tree with the new dependencies.

Why R3d pins the gate scripts. R3 allows both root gate scripts to change, and R3b and R3c look only at `sync-backend/src`, the #165 scripts, and five upload files. Without R3d, a release could carry an older or partial #164 or #170 (for example one without the PHI database-target check, or without the `--env-file` rules in Step 1A) and still print `PASS` in Step 1A against the proposed production env. The gate scripts and their two #164 test files are byte-identical at `bd83734` and at `$M164` (`gate-base-match`). `improvementProductionGateDocs.test.ts` and the shared test helper `sync-backend/tests/helpers/caseInsensitiveEnv.ts` are new in #164 (`gate-helper-new-in-164` checks the helper: absent at `$BASE` and at the merge base `$M164`, present at `$PR164`). #165 touches none of them. At `PRE170` all six files equal the reviewed #164 files (`gate-pre170-is-164`). The reviewed #170 (R2b) then changed both scripts and the three test files, and not the helper. So the preflight script and the three test files must equal the reviewed #170 files exactly, and the helper must equal the reviewed #164 file. The PHI gate script differs from the #170 file only by the recopy's rewording of the owner-determination provenance comment (P3 F-1: the 10:14 AM CT statement was typed, the 10:40 AM CT answer was picked on a card). R3d requires every added or removed line of that change to be a `//` comment line (`gate-comment-only-ok`) and its `git patch-id --stable` to equal the fixed `GATE_COMMENT_PATCH_ID`, so a code change, or a different comment change, does not pass. `git patch-id` ignores whitespace, so a comment reworded from `was picked` to `waspicked` keeps the same ID. R3d therefore also pins the release's gate script to the fixed blob `GATE_REL_BLOB` (`9fa6fdff`). That pin names the gate script's blob, not this runbook's, so it is no loop. The comment and patch-ID checks read `git diff-tree`, a plumbing command: operator settings such as `diff.context`, `diff.noprefix`, `diff.mnemonicPrefix`, or `color.ui=always` change `git diff` output and its patch ID, but not `git diff-tree`'s. The helper is pinned because both gate test files import it, and it supplies the case-insensitive environment and the in-process CLI runner that several of their assertions depend on: a different helper on the release could make those assertions pass while checking something else, and R3d-neg would still report its tests as passed. R3d-neg then shows, with synthetic fixtures only, that the release tree's preflight really fails a mismatched PHI database target and passes a matching one.

**Why R3e and R7: the Web Sync CI ledger count.** The CI job "Prove migration ledger rerun and mutation guards" counts `ccm_schema_migrations` rows after startup and a rerun. At `bd83734`, `.github/workflows/web-sync-ci.yml` requires exactly **38**; on `main` (`9f1c40e9`) it requires **40**. An option A tree applies `001`–`042`, so it has **42** rows. A release that kept `bd83734`'s workflow file would therefore fail Web Sync CI on a correct tree, and R4 as written before this revision (`.github/` unchanged from `$BASE`) would fail any release that carried the fix. Reviewed #165 at `87cb9996` changes the assertion to 42. It also changes `scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs` (its synthetic upgrade rehearsal) and `sync-backend/tests/caseproofSyntheticMigrationUpgrade.test.ts`. So:

- R3 allows exactly those two non-`sync-backend/` paths (`.github/workflows/web-sync-ci.yml` and the upgrade script). The test file is under `sync-backend/tests/`, which R3 already allows.
- R3e pins the upgrade script and its test to the reviewed #165 head, `$PR165`, blob for blob (main's no-transaction handling that `040` needs, plus #165's parser fix). A missing file on either side is a mismatch. R3e pins `sync-backend/tests/caseproofControlledPilotRehearsal.test.ts` to `$PR165` the same way. That test drives the upgrade script with a mocked `psql`, and `bd83734`'s copy answers every query that contains `indexdef` with catalog rows. The pinned script's `040` replay query (`pg_catalog.pg_get_indexdef(...)`, read back as `AS sync_feed_index_verified`) must return exactly `t`, or the script throws `synthetic_migration_replay_index_mismatch:040_cdl_case_sync_feed_index.sql`. So with `bd83734`'s test the backend job of Web Sync CI fails on the recut SHA (R7). `main` (`9f1c40e9`) answers `AS sync_feed_index_verified` with `t` before the generic `indexdef` match and adds a failure-path test (46 added lines). #165 does not change the file against `main`. It also checks that #165 itself changes no other `.github/` path. The workflow on the release is **not** copied from `$PR165`: `$PR165`'s `web-sync-ci.yml` is `main`'s file plus the 42 change, and `main`'s file also adds two steps that run root scripts `bd83734` does not have (`scripts/test-case-sync-late-commit.cjs`, `scripts/assert-caseproof-holdout-isolation.mjs`). Those steps would fail on an option A tree, and R3 does not allow either script on the release. So the release workflow is `$BASE` plus only the reviewed 42-row assertion (the `if [ "$ledger_count" != "42" ]` block that also appears once in `$PR165`), replacing `test "$ledger_count" = "38"`. R3e requires `ci-workflow-not-copied-from-165`, the 42 check once, no leftover 38 or 40 test, those two main-only scripts absent, and a `$BASE`…`$REL` diff of exactly that one hunk.
- R4 still requires everything else to equal `$BASE`: `sync-backend/Dockerfile`, `sync-backend/tsconfig.json`, `deploy/`, and all of `web/` other than its two package files (`build-config-unchanged`), and every `.github/` path other than `web-sync-ci.yml` (`github-unchanged-except-web-sync-ci`, plus a name-status list of exactly one `M` line). No other workflow, runner label, or build setting can change on the release. That includes `ios-tests.yml` and `build-ios-ipa.yml`, which `main` has changed since `bd83734` (#161, self-hosted Mac runner). The four package files (`sync-backend/package.json`, `sync-backend/package-lock.json`, `web/package.json`, `web/package-lock.json`) are the one exception: they must equal `DEP_TO`'s, the approved dependency update (`packages-match-approved-patch`), and R4 prints the 16 changed `package.json` lines against `$BASE` for the reviewer to compare.
- R7 requires Web Sync CI to be green on the **exact** recut release SHA, `RELEASE_HEAD_SHA_PLACEHOLDER`. CI on `$PR165` alone does **not** count: `$PR165` is based on `main`, not on `bd83734`, so its tree is not the release tree. Only a `workflow_dispatch` run on `eddie/improvement-release-bd83734` counts. A `pull_request` run does not count, even when its `headSha` is `$REL`, because GitHub checks out a merge of the head with the pull request's base, not `$REL`'s own tree. (Web Sync CI runs on `pull_request`, on `push` to `main` only, and on `workflow_dispatch`. A push to the release branch alone starts no run.) Starting that run is an outward action with its own authorization: Tina's direct yes, after which Eddie dispatches it. This runbook does not start it, and R7 only reads the result. The placeholder stays until the recut exists.

**How the recut must treat the workflow (verified Nov 23, 2026, against `bd83734` and reviewed #165 head `87cb9996`).** Do not copy `$PR165`'s `web-sync-ci.yml` onto the release. That file is `main`'s workflow plus the 42 change, and would fail Web Sync CI on an option A tree for the two main-only steps named in R3e. The recut takes `$BASE`'s workflow and replaces only `test "$ledger_count" = "38"` with the reviewed 42-row check. The upgrade script on the release is the `$PR165` file, which includes `main`'s no-transaction handling that `040` needs. The recut also takes `$PR165`'s `sync-backend/tests/caseproofControlledPilotRehearsal.test.ts` (identical to `main`'s), blob for blob, in place of `bd83734`'s. Keeping `bd83734`'s copy fails the backend job on the recut SHA, as R3e explains. Checked Nov 24, 2026: that file is blob `621087ef` at `bd83734` and blob `0b6f9d3e` at both `main` `9f1c40e9` and #165 `cf3f1f8d`. A missing file or a blob mismatch is a stop (R3e, `CI-PINNED-MISMATCH`). `sync-backend/tests/caseproofSyntheticMigrationExecution.test.ts` is new on `main` (absent at `bd83734`) and adds more `040` coverage. The recut may carry it as optional coverage, but it is not a recut requirement, and R3e does not check it. This PR changes no workflow file. R7 then reads whether Web Sync CI is green on the exact recut SHA; it does not start that run.

R3b assumes `PR165_REVIEWED_SHA_PLACEHOLDER` is not yet on `main` (the `pr165-not-on-main` line). If it is already an ancestor of `origin/main`, its merge base is itself, the diff is empty, and R3b checks nothing. That is a stop. Re-describe the reviewed #165 base commit here before running R3b. The same holds for `PR164_REVIEWED_SHA_PLACEHOLDER` and R3d (the `pr164-not-on-main` line).

**R4 notes: why the runner decides the release cut.** The runner (`sync-backend/src/db/migrate.ts`; the same sequence rules at `bd83734`, on `main`, and in #165) has two sequence rules:

- `loadMigrationFiles` requires the migration files to be numbered `001` to N with no gap. A directory with `038` and then `041` and `042` makes it throw `Migration sequence is missing version 039.` **before it connects to any database**.
- `verifyMigrationLedger` requires the applied rows in `ccm_schema_migrations` to be `1` to N with no gap. It also requires every applied version to have the same file name and checksum in the release. It runs **before** any pending migration is applied.

So a release under the current rule (`001`–`038` plus `041` and `042`) cannot apply its own `041` and `042`:

- `npm run migrate` and `node dist/db/migrate.js` stop with that error and apply nothing.
- With `RUN_MIGRATIONS_ON_START=true`, the server stops at boot with that error, so the deploy does not go live. (With `false`, the expected value, the runner does not run at boot, so the gap does not affect boot.)
- Applying 041 and 042 some other way and adding their ledger rows by hand would leave the ledger at `1..38, 41, 42`. Every later runner, including `main`'s when it applies `039` and `040`, would then stop with `Migration ledger is missing version 039.`
- Applying 041's or 042's SQL by hand **without** a ledger row would put the schema out of step with the ledger. A later `main` runner would run it a second time.

Under option A the directory is `001` to `042` with no gap, and the runner is `main`'s with the #165 dotenv move, so it can apply `039`, `040`, `041`, and `042` in one reviewed window (Step 1B.2). Step 3 does not start until Step 1B's post-check passes.

What was checked while this plan was written (Nov 23, 2026, local clone, no network, no production access):

- Earlier, the release branch held only the #164 squash (`bbefdbc8`). Its diff against `bd83734` touched only `docs/`, the two gate scripts, and three `sync-backend/tests/` files, and no `sync-backend/src` file.
- The #165 head checked here is `3dff83c2` on `eddie/improvement-analysis-job`, based on `main` `9f1c40e9`. Its working tree had no uncommitted changes when checked. Since then #165 has moved to `df580088` and is being revised again (the shared timestamp bound, "What The Code Does"), so the blob IDs in this bullet describe `3dff83c2` only. It is **not** `PR165_REVIEWED_SHA_PLACEHOLDER`; the reviewer pins the reviewed head. At `3dff83c2` the four R3c blobs are: `routes/improvement.ts` `7a0225f6`, `platform/postgresImprovementStore.ts` `3aac8234`, `db/migrate.ts` `f92dfe73` (`main`'s `5fa8de68` plus the dotenv hunk), and `041` `3ba6af4b`. `main`'s `039` is `d17f32ca` and `040` is `63d1db49`.
- #165 local head `3724de55` (`eddie/improvement-analysis-job`, no uncommitted changes when checked) adds `042_improvement_event_replay_keys.sql`. The previous R3 pattern rejected that tree: applied to `git diff --name-only 9f1c40e9 3724de55`, it printed exactly the `042` path. The current pattern prints nothing for the same list. At `3724de55` the five R3c blobs are: `routes/improvement.ts` `0688eaa3`, `platform/postgresImprovementStore.ts` `2597af46`, `db/migrate.ts` `f92dfe73`, `041` `3ba6af4b`, and `042` `a07c8387`, and the migration directory holds 42 files. These describe `3724de55` only; `6f581714` (next bullet) supersedes them. At `3724de55`, the store's upload and retention statements name `improvement_event_replay_keys`, and the #165 proof script has case `18j` (retry after raw expiry).
- #165 head `6f581714` (`eddie/improvement-analysis-job`) resolves the `042` cutover question: `042` refuses (a check violation that rolls `042` back) when a retained aggregate is not covered by retained raw rows, and does not start a new aggregate generation ("What The Code Does"). Its `docs/bounded-continuous-improvement.md` ("Migration 042 cutover") says the same. At `6f581714` the five R3c blobs are: `routes/improvement.ts` `0688eaa3`, `platform/postgresImprovementStore.ts` `58094e8e` (the raw-event retention statement now returns one count, not the deleted event IDs), `db/migrate.ts` `f92dfe73`, `041` `3ba6af4b`, and `042` `6d5053ba`, and the migration directory holds 42 files. `db/migrate.ts` at `6f581714` runs each transactional migration and its ledger insert between one `BEGIN` and `COMMIT`, and rolls back only that migration on error, so a refused `042` leaves `039`–`041` applied. These describe `6f581714` only; `cf4067b9` (next bullet) supersedes them.
- #165 head `cf4067b9` (`eddie/improvement-analysis-job`) adds the rolling-deploy drain guidance ("What The Code Does"). Against `6f581714` it changes comments only in `042` and in `postgresImprovementStore.ts`, plus `docs/bounded-continuous-improvement.md` and two test files; no SQL statement or code line changes. At `cf4067b9` the five R3c blobs are: `routes/improvement.ts` `0688eaa3`, `platform/postgresImprovementStore.ts` `d224f647`, `db/migrate.ts` `f92dfe73`, `041` `3ba6af4b`, and `042` `febc3f47`. `042`'s coverage check joins raw rows to each aggregate on account, `occurredAt` day, and seven dimensions (`app_surface`, `workflow`, `stage`, `event_type`, `role_class`, `outcome_code`, `error_code`). These describe `cf4067b9` only; the reviewer pins the reviewed head in `PR165_REVIEWED_SHA_PLACEHOLDER`.
- The R3b expected tree was built from `bd83734`, `9f1c40e9`'s `migrate.ts`, `039`, and `040`, and the `3dff83c2` diff. `git apply` reported no error.
- Against the local release draft `ab98f77d` (#164 and an earlier #165 squashed onto `bd83734`, never pushed), R3b printed `migrate.ts`, `039`, `040`, `041`, `postgresImprovementStore.ts`, `routes/improvement.ts`, and two proof scripts. Its upload route (`1359d043`) and store (`5c191cd3`) are older than current #165, so R3c would print `PINNED-MISMATCH` for both. `ab98f77d` lacks the current receipt-anchored insert and the acceptance of events 90 days old or more. Adding only the reviewed 041 SQL to it would have passed the old R3–R5 while uploads of old batches still failed with `400`. R3b, R3c, and R6 now stop that case.
- The runner refusal in the R4 notes was reproduced locally. A copy of `ab98f77d` with the #165 `041` added gave `Migration sequence is missing version 039.` before its pool factory was reached. The same tree without `041` reached the pool factory. No database was contacted.
- On a disposable synthetic Postgres, applying `main`'s `039` and `040` with `bd83734`'s runner failed at `040`, which needs `main`'s no-transaction support.
- The #165 proof script at `df580088` (`eddie/improvement-analysis-job`; the proof scripts had no uncommitted changes) was run once with `DATABASE_URL` set to a non-existent socket path. It printed `REFUSED: DATABASE_URL is set; …` and exited with status `2` before any connection. R6 is therefore written with `DATABASE_URL` unset and `IMPROVEMENT_PROOF_PG_BIN` set.
- The two gate scripts and the two gate test files (`phiProductionGate.test.ts`, `productionPreflight.test.ts`) are byte-identical at `bd83734` and at `main` `9f1c40e9`, the base of #164 (`gate-base-match`), and #165 does not touch them. `improvementProductionGateDocs.test.ts` and `sync-backend/tests/helpers/caseInsensitiveEnv.ts` exist at neither commit. At #164 head `329ce7f4` (merge base with `main` still `9f1c40e9`), both gate test files import `caseInsensitiveEnv`, `reportFailureNames`, or `runCliInProcess` from that helper (blob `b8199b98`), so R3d pins it as its sixth file. That blob describes `329ce7f4` only. At #164 head `ebbab18f`, `git diff --name-only 9f1c40e9 ebbab18f -- scripts/` lists exactly the two gate scripts. Against the local release draft `3f7cdf44` (#164 squashed at the older `25d6eb45`), R3d would print `GATE-PINNED-MISMATCH` for the preflight script, `productionPreflight.test.ts`, and `improvementProductionGateDocs.test.ts`. #164 is being revised again (Step 1A), so the reviewer pins the reviewed head in `PR164_REVIEWED_SHA_PLACEHOLDER`.
- The two R3d-neg tests were run by name in the #164 worktree (head `ebbab18f`, with that revision's uncommitted changes in progress, so not a reviewed tree), with synthetic fixtures and no database: 2 passed.
- The fail-fast R3d-neg and R6 block was tried in two halves, because no tree yet carries both reviewed heads (Linux, non-root user, Nov 23, 2026, synthetic data only, no production access). With `REL` set to #164 head `329ce7f4` and the proof script removed from the extraction list (that head does not carry it), it printed five `extract-ok` lines, `Tests  2 passed | 90 skipped (92)` for the named run, `Tests  161 passed (161)` for both gate test files, `r3d-neg-ok`, and exit status `0`. With `REL` set to #165 head `5ad40444` and only the R6 part, it printed `r6-env-ok`, `PASS` lines for 18a, 18b, 18c, 18d, and 18j, four expected guard self-check `REFUSED:` lines (each followed by its `PASS 0b`–`PASS 0e` line), `RESULT: PASS` as the last proof line, `r6-ok`, and exit status `0`. That run predates the 180-day cap. Its proof had an 18g step with the opposite meaning (`18g 400-day-old and year-0001 events accepted with a fresh one: 3 raw events retained …`), and the block then checked no 18g marker. The block above now requires an 18g `PASS` line that names the per-item age rejection, so `5ad40444` would stop there. With `REL` unset, set to a non-commit, or set to `329ce7f4` with the full extraction list, the block stopped at the first failed step (`STOP: REL is not a commit in this clone`, or `EXTRACT-MISMATCH sync-backend/scripts/improvement-analysis-local-proof.mjs`) with exit status `1`, and ran no test and no proof. None of these is a release head, so they do not replace R3d-neg or R6 on `RELEASE_HEAD_SHA_PLACEHOLDER`.
- Nov 24, 2026, local clone after `git fetch`, read-only, no network during the run: the **round-one** R1–R5 block (before R2b gained the `PR166` pin, the two document pins, and the per-commit loop; without `git fetch` and R7) was run with `REL` = the pushed release branch head `8834ab00fd817d08c0805ebc420a9de9abc4f99b`, `PR165` = `cf3f1f8d`, `PR164` = `329ce7f4`, and the fixed `DEP_FROM` and `DEP_TO`. Every line gave its expected result: R1 (`origin/eddie/improvement-release-bd83734` equals `REL`); R2 (`base-ok`, `no-main-commits`, `0` merges, and seven commits: `8834ab00`, `adebb752`, `fac09c5e`, `905733e6`, `a0a7fb87`, `ab98f77d`, `48a8f0e4`); R2b (`dep-from-before-dep-to`, `dep-to-in-release`, the four named commits, nothing changed outside `docs/` after `DEP_TO`, and the 25 named paths); R3 and R3b no output; R3c five `pinned-ok` lines and `main-runner-unchanged`; R3d `gate-base-match`, `gate-helper-new-in-164`, six `gate-pinned-ok` lines, and the two scripts; R3e as written; R4 the four added migrations, `main-039-040-match`, `42`, `build-config-unchanged`, `packages-match-approved-patch`, the 16 named `package.json` lines, `github-unchanged-except-web-sync-ci`, and one `M` line; R5 seven routes, each with `{ onRequest`. Two negative checks: the same R3b index compared with `a0a7fb87` (the tree before the patch) printed the 17 `sync-backend/src` paths of the patch, and the full block with `REL` = `a0a7fb87` printed neither `dep-to-in-release` nor `packages-match-approved-patch`. The previous R2–R4 (before the anchors) rejected `8834ab00`: R3 printed 20 patch paths, R3b printed 17, and R4 printed no `build-unchanged`. `8834ab00` is not the final release head (docs-only commits follow), R3d-neg, R6, and R7 were not run, and this bullet does not replace any check on the final release head (next bullet). **Superseded:** an earlier revision of this bullet expected `r2b-commits-ok 0` with `REL` = `8834ab00` and `r2b-commits-ok 1` with `REL` = `6f8694aa`. That was when R2b read `DEP_TO..REL`. R2b now always reads the fixed `DEP_TO..PRE170`, whatever `REL` is. The current R1–R2b lines were run locally on Nov 24, 2026 (no network, `PR166` = `f835399f`) with each older head as `REL`. Both printed `r2b-commits-ok 4`, `privacy-doc-pinned-ok`, and `runbook-pinned-ok`. The #170 part then rejected both: no `rel-parent-is-rel170` (their parents are `adebb752` and `8834ab00`, not `REL170`), no `pre170-in-release`, `rel170-in-release`, or `rel-paths-ok` (`R2B-REL-PATH-MISMATCH` lines instead, among them `not exactly the two paths`), and three `REL-DOC-MISMATCH` lines.
- Nov 24, 2026, local clone, read-only, no network: #170 is two commits on `10b3239f` (`0bd38ba4`, then `6239d214`), so `PR170~2`, not `PR170^`, is `PRE170`. `f9bbedad`'s parent is `10b3239f` and its tree equals `6239d214`'s; both `git diff --name-only 10b3239f 6239d214` and `f9bbedad`'s own change list are the nine #170 paths. `caseInsensitiveEnv.ts` is `b8199b98` at `10b3239f`, `6239d214`, and `f9bbedad`. At `10b3239f` the six R3d files equal #164 head `329ce7f4`. Both R3d-neg test names are in `6239d214`'s `productionPreflight.test.ts`. `GATE_COMMENT_PATCH_ID` was computed from the recopy's gate script with `git diff 6239d214 -- scripts/web-sync-phi-production-gate.mjs | git patch-id --stable` (`git diff-index -p` gives the same ID). The R1–R5 block, with `PR164` = `329ce7f4`, `PR165` = `cf3f1f8d`, and `PR166` = `f835399f`, was run in a throwaway clone against an unpushed stand-in for the recopy (`f9bbedad` plus this runbook and the gate script): every line gave its expected result. Variants with a code change, an extra comment line, a whitespace-only code change, an extra changed path, or the recopy split into two commits each printed a mismatch or lost an ok line. That stand-in is not the release head and replaces no check on it. `GATE_REL_BLOB` (`9fa6fdff`) is `git rev-parse HEAD:scripts/web-sync-phi-production-gate.mjs` at the local recopy commit `1275ba1e`. With the current R1–R5 lines and `REL` = `1275ba1e`, R2b printed `rel-paths-ok` and R3d six `gate-pinned-ok` lines. Variant commits on `f9bbedad`, built only in a throwaway object directory (no ref, no push), were each rejected. A gate comment with `was picked` changed to `waspicked` kept patch ID `879d3ca5` and `gate-comment-only-ok`, but printed `GATE-PINNED-MISMATCH` for the gate script. A recopy that changes only the gate script printed `R2B-REL-PATH-MISMATCH not exactly the two paths`. A recopy whose runbook is a symlink, mode `100755`, or deleted printed `R2B-REL-PATH-MISMATCH … is not a 100644 blob`.
- No final release head exists yet. None of R1–R7 (including R3d, R3d-neg, and R3e) has been run against `RELEASE_HEAD_SHA_PLACEHOLDER`. The local option A check ("Blocked: Release Cut Decision", unpushed tree of `bd83734` + #164 `80195638` + #165 `cf4067b9` + `main`'s `039`, `040`, and runner) is not a release head and does not replace them. They must be run on the head itself.

### Migration-On-Start Flags (Confirm With Tina, Do Not Change)

Before any deploy, Tina reads these names and values in the Render dashboard Environment tab. Nobody changes them as part of this runbook.

| Name | Who reads it | Effect |
| --- | --- | --- |
| `RUN_MIGRATIONS_ON_START` | The server, at boot | If on and `DATABASE_URL` is set, the server runs every pending migration before it listens. On means `true`, `1`, `yes`, or `on` in any letter case (`boolEnv`, the same on `bd83734` and on the release branch). The Blueprint value is `"false"`. |
| `ALLOW_AUTO_MIGRATIONS` | Only `scripts/web-sync-production-preflight.mjs` | An acknowledgement for the manual preflight. It has no effect on boot. |
| `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` | Only `scripts/web-sync-phi-production-gate.mjs` | An approval marker for the manual PHI gate. It has no effect on boot. |

What this means for migration 035 (`035_bounded_improvement_system.sql`) and for `039`–`042` (option A):

- **If `RUN_MIGRATIONS_ON_START=false` (expected):** the deploy does not touch the schema. Migration 035 must already be applied. Nothing checks the schema at boot, so a missing 035 does not stop the service from booting. Instead, the first retention-maintenance run logs the failure code `improvement_retention_maintenance_failure` right after boot, and authenticated improvement requests return `500`. Step 5 is what proves 035 is present. Migrations `039`–`042` are not applied by the deploy either. They must be in place **before** Step 3, through Step 1B. Without `041`, any upload batch with an event earlier than the database transaction timestamp fails, which is practically every real batch; a batch whose events are all still a few minutes ahead can succeed, so an upload result never proves `041` is present ("What The Code Does"). Without `042`, every accepted batch and every maintenance run fails. Only the 1B.3 catalog post-check proves either.
- **The binary live now, `bd83734`, if the value is on (before Step 1B).** This is what happens at **every** boot of the current service with `DATABASE_URL` set, including a restart Render performs on its own, not only at a deploy. `bd83734` ships migration files `001`–`038` only, and its runner applies each one in its own transaction (it has no no-transaction support). Before it listens, it connects, takes the Postgres advisory lock, runs the ledger bootstrap (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION` for the append-only guard, and the two triggers if missing; this is a catalog write on every such boot even when nothing is pending), validates the ledger's shape, and checks every receipt (versions from `1` with no gap, each file present in this release, same name, same checksum). Then:
  - **Valid ledger behind version 38:** it applies **every pending migration through `038`**, in order, against the PHI database, with no reviewed window. That includes `035` if it is missing, and `037`, which fails closed if any user already has more than one active membership in one account. A failed migration rolls back only that migration, earlier ones stay applied, and the process exits without listening.
  - **Valid ledger already at 38:** it applies none (only the bootstrap statements above run) and starts normally.
  - **Ledger with any receipt above `038`** (after Step 1B.2, or after any separate window that already applied `main`'s `039`): it refuses with `Applied migration 039_… is missing from this release.` before applying any migration (the bootstrap statements above have already run), and the process exits without listening. This is the Path B rollback case (Rollback, "What Path B does and does not undo"); it is a boot failure, not a schema change.
  - An invalid ledger (a gap, a renamed file, a changed checksum, or a wrong ledger shape) also stops boot before any migration.
  The first case is a PHI schema write outside any approved window, and the second still runs the bootstrap catalog statements at every boot. So while `bd83734` is live, an on value is the same stop as below: stop and ask Tina, and do not continue to Step 1. Step 1B.1 shows, read-only, where the ledger is.
- **If `RUN_MIGRATIONS_ON_START` is on at the release head (Step 3 onward):** the release-branch runner would apply every pending migration at boot, before the server listens. Under the current rule (`001`–`038` plus `041` and `042`) it stops with `Migration sequence is missing version 039.` before it connects ("R4 notes"), so the deploy does not go live and nothing is applied. Under option A it would take a Postgres advisory lock, check the append-only `ccm_schema_migrations` ledger, and apply `039`, `040`, `041`, and `042` (with `042`'s backfill, and any of `035`–`038` that are still pending) against the PHI database during a deploy, with no reviewed window. Migration 037 fails closed if any user already has more than one active membership in one account. Neither is acceptable. Running migrations against the PHI database is a separate approved migration window (`docs/caseproof-production-migration-execution-plan.md`; `phi-production-runbook.md` "Backend Env"); Step 1B.2 is where this plan asks for one. If the value is on, stop and ask Tina. Do not set it to `true` to apply any migration.

**Recommended:** run Step 5 (read-only) before Step 1. It does not depend on the flag, and it shows early whether 035 and the membership row exist. If 035 is missing, stop. A migration window with its own **[TINA YES: migration window]** comes first. That window is outside this runbook.

### Saving Env Changes Without A Deploy (Required Before Any Save)

On Jun 2, 2026, a saved env change on this service started a deploy of the then-current `main` (`phi-production-runbook.md`, cutover status). `main` is not the code that should run (see Step 3). The service's linked branch stays `main` through this whole plan, because Step 3 deploys a specific commit and does not change the linked branch. So any deploy that an env save triggers would build `main`, not the release.

Before Tina saves **any** env change in this runbook, she first checks privately that the service she has open is the backend service named by the approved deployment record (`BACKEND_SERVICE_ID_PRIVATE`, "Target"). Then she opens the Render Environment editor and confirms that it offers a save option that does not start a deploy. She confirms this before typing or pasting a value. "Any env change" means all of these:

- the secret (Step 1);
- the flag (Step 4A; Step 2 only confirms it is still off);
- `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (Step 6.2);
- every Rollback change.

- If such an option is there, use only that option. Do not pick any option that saves and deploys.
- If the editor offers only save-and-deploy, **stop before saving**. Do not save. Ask Tina how to proceed. A save that deploys `main` is exactly what this runbook must avoid.
- After each save, Tina checks the service Events list. If a deploy started anyway, treat it as the wrong commit (Step 4) and ask Tina before doing anything else.

### Tina's Own-Words Record (Before Step 1; A Record, Not A Yes)

- [ ] **Tina's own-words record** — Tina's own words, not a relay, confirm all of: (a) the gate change that lets the PHI gate accept `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` (#164); (b) approval of analysis of behavior-only improvement events (Step 6); (c) the 180-day capture-age cap, per item; and (d) raw events become eligible for deletion up to 270 days from capture, and replay keys and daily aggregates become eligible 13 months after the event's day; physical deletion can be delayed while the flag is off, because scheduled retention maintenance does not run then, and while the flag is off there is **no upper bound** on physical retention: nothing deletes stored raw events, replay keys, or daily aggregates until the flag is on again (retention runs only in the flag-on store) or a separately approved production write deletes them. Record the date and where her words are kept, with no values. This is a record, not a yes for any production action. Until it is recorded, do not treat the gate change, the analysis approval, or this retention contract as owner-approved.

**This box is a hard stop.** It must be recorded, with all four items (a) to (d), before Step 1, Step 1A, and Step 6 (6.0 preconditions). If it is not, stop. Tina's own-words answers of Nov 24, 2026 ("Authorization on record", top) do not record it: answer 1 covers unsent events on the device and the privacy doc, not (a), (b), (c), or (d). The box stays open.

## Step 1 — Enter The Hash Secret [TINA YES: secret entry]

Prerequisite: "Release Branch Verification" passed for `RELEASE_HEAD_SHA_PLACEHOLDER`, no placeholder is left in this file, and the "Tina's Own-Words Record" box is recorded (all of its items (a) to (d)). Without all of that, stop here. Do not generate or enter the secret.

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

## Step 1A — Gate And Preflight PASS From The Release Head (Prerequisite For Step 2)

Prerequisites: the Step 1 prerequisite holds ("Release Branch Verification" passed, including R3d and R3d-neg), and the "Tina's Own-Words Record" box is recorded (all of its items (a) to (d)). If either is missing, stop. Do not run either script against the proposed production env.

**Shell: Bash, for all of Step 1A.** The same Bash rule as R1–R7 applies here, in its own session. Every Step 1A block is written for Bash and runs in one Bash session, from the check below to the end of Step 1A. zsh, the macOS default shell, is not supported: an interactive zsh has its `INTERACTIVE_COMMENTS` option off by default, so a `#` in a pasted line does not start a comment. The words after it are read as more of the command, for example as extra words of the Path B `SRC=` line (item 2). Before pasting any Step 1A block, Tina starts Bash: she opens a terminal whose shell is Bash, or types `bash` and presses Return. In that Bash session she sets `REL` again with the same `REL=` line as R1, because a variable set in the earlier shell is not passed to the new one. Then she runs this check, which has no comment in it:

```bash
test -n "${BASH_VERSION:-}" && echo bash-ok || echo 'STOP: this shell is not Bash'
```

Expect `bash-ok`. Anything else is a stop: start Bash and run the check again. If the Bash session closes before Step 1A is recorded, `GATE_TMP` is gone with it: start a new Bash session the same way, run the check, and start again from item 1. The blocks were checked locally in Bash 5.2 on Linux. They have not yet been run in the macOS system Bash (`/bin/bash`, version 3.2).

At `bd83734` and on `main`, `scripts/web-sync-phi-production-gate.mjs` and `scripts/web-sync-production-preflight.mjs` FAIL unless `IMPROVEMENT_SYSTEM_ENABLED=false`. Both are in `phi-production-runbook.md` "Required Sequence" (steps 4 and 9).

The release branch contains #164 and #170, and R3d pins both scripts to the #170 head `6239d214` (the PHI gate script plus only the recopy's comment rewording). #170 adds the owner data-classification option ("The iPhone Gate Conflict") and a preflight that reports every target finding ("Rules for this step"). It keeps these #164 changes to both scripts:

- Both accept `IMPROVEMENT_SYSTEM_ENABLED=true` when `IMPROVEMENT_HASH_SECRET` is at least 32 characters after trimming. The same rule is in `config.ts`.
- With the flag `true`, the preflight runs the PHI gate. It also runs four target checks:
  - `VITE_API_BASE_URL`, `CORS_ORIGIN`, and `VITE_OIDC_REDIRECT_URI` must match `PHI_API_ORIGIN`, `PHI_WEB_ORIGIN`/`PHI_CORS_ORIGIN`, and `PHI_ENTRA_REDIRECT_URI`.
  - The effective `DATABASE_URL` host, port, and database name must equal three non-secret declarations: `PHI_DATABASE_HOST`, `PHI_DATABASE_PORT` (optional, default `5432`), and `PHI_DATABASE_DB_NAME`. The host match ignores case, but **not** a trailing DNS root dot. The preflight keeps the root dot as spelled, because `pg` passes the host spelling to the resolver as is. So `db.example.invalid.` and `db.example.invalid` do **not** match, and the #164 regression test fails a declaration and a connection host that differ only by that dot. The declaration must use the same root-dot spelling as the host in `DATABASE_URL` (Step 1A, item 2). A missing or malformed declaration fails and names only that variable.
  - In #164, unchanged by #170, the effective host, port, user, and database are the ones `pg` would select, including the `PGHOST`, `PGPORT`, `PGUSER`, and `PGDATABASE` fallbacks when the URL leaves a part out. On the `--env-file` path, those fallbacks come only from the env file. A part that neither the URL nor the file sets fails closed. Startup options (`options` or `PGOPTIONS`) and target-changing query parameters (`host`, `hostaddr`, `port`, `user`, `database`, `dbname`, `service`, `servicefile`) also fail. Re-check this list on the R3d-pinned files: the preflight and its test at #170 `6239d214`, with the test helper from `PR164_REVIEWED_SHA_PLACEHOLDER`.
  - `DATABASE_URL` fails if it contains a raw space, a control character, or a malformed percent escape. A percent escape in its database-name part also fails, unless the database name that `pg` itself would select equals the declaration. (The preflight loads the `pg-connection-string` parser from `sync-backend/node_modules` for that check. If the parser is not installed, any `%` in the database-name part fails closed.)
  - A `DATABASE_URL` that is a Unix socket, loopback, or a known non-PHI host, user, or database still fails. Database findings name the variable only, never a value.
- The PHI gate accepts `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` or `false` (relayed by Casey as Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT; pending Tina's own words, "Tina's own-words record" before Step 1). A padded or unset value fails.

So against the real production env, both scripts are expected to `PASS`. Step 2 does not start until both have reported `PASS`:

1. **Run the gates from a fresh extraction of the verified release commit, never from a working tree.** `git rev-parse HEAD` does not cover uncommitted edits: an unstaged change to either gate script leaves `HEAD` unchanged, and the script that reads the production credentials would then not be the file R3d verified. So Tina extracts the exact release tree into a new private temporary directory, as R3d-neg does, and runs both scripts from there. In the clone where Release Branch Verification passed, with `REL` set as in R1:

   ```bash
   GATE_TMP=$(mktemp -d)                                   # a new directory that only Tina's user can read
   ( set -euo pipefail
     case "$GATE_TMP" in /?*) ;; *) echo 'STOP: mktemp gave no absolute directory'; exit 1;; esac
     rel_commit=$(git rev-parse --verify --quiet "$REL^{commit}") || { echo 'STOP: REL is not a commit in this clone'; exit 1; }
     branch_head=$(git rev-parse --verify --quiet 'origin/eddie/improvement-release-bd83734^{commit}') \
       || { echo 'STOP: release branch not fetched'; exit 1; }
     test "$branch_head" = "$rel_commit" || { echo 'STOP: release branch head is not the reviewed REL'; exit 1; }
     git archive "$rel_commit" sync-backend scripts | tar -x -C "$GATE_TMP" || exit 1
     for p in scripts/web-sync-phi-production-gate.mjs scripts/web-sync-production-preflight.mjs; do
       want=$(git rev-parse --verify --quiet "$rel_commit:$p") || { echo "EXTRACT-MISMATCH $p"; exit 1; }
       got=$(git hash-object --no-filters "$GATE_TMP/$p") || { echo "EXTRACT-MISMATCH $p"; exit 1; }
       { test -n "$want" && test "$got" = "$want"; } || { echo "EXTRACT-MISMATCH $p"; exit 1; }
       echo "extract-ok $p"
     done
     cd "$GATE_TMP/sync-backend" || exit 1
     npm ci || exit 1                                      # installs the release lockfile's dotenv and pg parser
     echo extraction-ready )
                                                           # expect: two extract-ok lines, npm ci output, then extraction-ready
   ```

   Do not use a checkout of `main`, `bd83734`, or the #164 or #170 branch alone, and do not run either gate script from any working tree, including one at the release head. Any `STOP` or `EXTRACT-MISMATCH` line, or a missing `extraction-ready`, is a stop. The block runs in a subshell with `set -euo pipefail` and an explicit `|| exit 1` on every step, so the first failed step ends the block without closing Tina's terminal, and nothing after it runs. An empty blob ID never counts as a match. Only `GATE_TMP` stays set in the session, for items 3 and later; it is not a credential. Both scripts load `dotenv` and the `pg` parser from `../sync-backend/node_modules` relative to their own location, so in the extraction they load the packages that `npm ci` just installed from the release lockfile. `npm ci` runs before any env file exists or is read. The scripts are not in the Render Docker image, so this step does not change what is deployed. When Step 1A is recorded, remove the extraction (`rm -rf "$GATE_TMP"`); it never holds an env file.
2. **Owner-only env files, outside every checkout.** The two gate env files hold the production `DATABASE_URL` (with its password) and the new `IMPROVEMENT_HASH_SECRET`. `.gitignore` only keeps a file out of ordinary Git staging. It gives no protection against other local users or processes. So the files live in their own directory, outside every Git checkout and outside any folder that syncs to a cloud service, readable and writable only by Tina's user. The names stay the ones `phi-production-runbook.md` uses:
   - `.env.phi-production-preflight.local` is for the preflight.
   - `.env.phi-production.local` is for the PHI gate.

   There are two separate paths: **creating** new files (Path A) and **migrating** a file that already exists (Path B). Use Path A only when neither file exists anywhere on the machine. If either one exists, for example from earlier `phi-production-runbook.md` work at a checkout root, use Path B for it, and never run Path A. Each block below runs in its own subshell with `set -euo pipefail` and an explicit `|| exit 1` on every step that matters, so the first failed step ends that block, prints a `STOP` or upper-case finding, and runs nothing after it, without closing Tina's terminal. Like every Step 1A block, they run in the Bash session started at the top of Step 1A, never in zsh. They print names only, never file contents.

   **Path A: creating them (before any value is typed).** On her own machine, Tina creates the directory and two empty files with owner-only permissions. `mkdir` fails if the directory already exists, and `set -C` makes `>` fail if a file already exists, so nothing existing is truncated or followed:

   ```bash
   ( set -euo pipefail
     PHI_GATE_DIR="$HOME/.ccm-phi-gate-private"
     umask 077
     mkdir "$PHI_GATE_DIR" || { echo 'STOP: the directory already exists; use Path B, not Path A'; exit 1; }
     set -C
     : > "$PHI_GATE_DIR/.env.phi-production-preflight.local" || exit 1
     : > "$PHI_GATE_DIR/.env.phi-production.local" || exit 1
     echo create-ok )                                      # expect: create-ok
   ```

   **Path B: migrating a file that already exists.** Do not copy it, and do not run Path A first: Path A would leave empty files at the destinations, and a move onto an occupied name can be skipped silently (`mv -n` on some systems), so the checks would then pass on the empty files while the credential-bearing original stayed in the checkout. Path B creates only the private directory (if it is not there yet) and never creates a destination file.

   Before the block, Tina looks at each existing file where it is now, with the same file conditions as the check below. If it is a symlink, has more than one link, is owned by another user, or carries an ACL entry that grants access (on macOS, an `allow` line under `/bin/ls -lde` on it), stop and ask Tina; do not update or move it. Removing the ACL, and deciding whether its values need rotation, is Tina's decision. If it passes every part except the mode (it is wider than `600`), Tina runs `chmod 600` on it and decides herself whether the values in it need rotation, because another local account could have read them. Then she runs this block once per existing file, editing only the `SRC` line to that file's absolute path:

   ```bash
   ( set -euo pipefail
     PHI_GATE_DIR="$HOME/.ccm-phi-gate-private"
     SRC=/absolute/path/to/the/existing/.env.phi-production.local   # edit this line only
     umask 077
     # ACL helper. The mode checks do not see ACLs: on macOS an ACL entry can still grant another user
     # traversal or read access. acl_clear passes only when no entry grants access (deny-only entries are
     # allowed) and fails whenever the ACL state cannot be read. It prints names and modes only, never contents.
     acl_clear() {
       local out first entries
       case "$(uname -s)" in
         Darwin)
           out=$(/bin/ls -lde "$1") || return 1
           first=$(head -n 1 <<<"$out") || return 1
           entries=$(sed 1d <<<"$out") || return 1
           if test -z "$entries"; then
             case "$first" in ??????????+*) return 1;; esac
             return 0
           fi
           grep -q ' allow ' <<<"$entries" && return 1
           grep -Evq '^ *[0-9]+: .* deny ' <<<"$entries" && return 1
           return 0;;
         Linux)
           out=$(ls -ld "$1") || return 1
           case "$out" in ??????????+*) return 1;; esac
           return 0;;
         *) return 1;;
       esac
     }
     case "$SRC" in /?*) ;; *) echo 'STOP: SRC is not an absolute path'; exit 1;; esac
     NAME=$(basename "$SRC") || exit 1
     case "$NAME" in .env.phi-production-preflight.local|.env.phi-production.local) ;;
       *) echo 'STOP: SRC is not one of the two gate env file names'; exit 1;; esac
     DST="$PHI_GATE_DIR/$NAME"
     # 1. The source is a regular file, owned by Tina's user, mode 600, one link (no symlink, no hard link).
     test -n "$(find "$SRC" -maxdepth 0 -type f -user "$(id -u)" -perm 600 -links 1 -print 2>/dev/null)" \
       || { echo "SOURCE-NOT-PRIVATE $NAME"; exit 1; }
     acl_clear "$SRC" || { echo "SOURCE-ACL-NOT-CLEAR $NAME"; exit 1; }   # checked before anything is moved
     # 2. Only the directory is created here, and only if nothing is at that path. Otherwise it must pass the check.
     if test ! -e "$PHI_GATE_DIR" && test ! -L "$PHI_GATE_DIR"; then mkdir "$PHI_GATE_DIR" || exit 1; fi
     test -n "$(find "$PHI_GATE_DIR" -maxdepth 0 -type d -user "$(id -u)" -perm 700 -print)" \
       || { echo DIR-NOT-PRIVATE; exit 1; }
     acl_clear "$PHI_GATE_DIR" || { echo DIR-ACL-NOT-CLEAR; exit 1; }
     # 3. The destination must be absent: no file (not even an empty one), no symlink, no directory.
     { test ! -e "$DST" && test ! -L "$DST"; } || { echo "STOP: $NAME already exists in the private directory"; exit 1; }
     # 4. Fingerprint the source in memory (never printed), move it, then prove the move really happened.
     BEFORE=$(cksum < "$SRC") || exit 1
     mv -n "$SRC" "$DST" || exit 1
     { test ! -e "$SRC" && test ! -L "$SRC"; } || { echo "MOVE-SKIPPED $NAME: the original is still in place"; exit 1; }
     test -n "$(find "$DST" -maxdepth 0 -type f -user "$(id -u)" -perm 600 -links 1 -print 2>/dev/null)" \
       || { echo "DEST-NOT-PRIVATE $NAME"; exit 1; }
     acl_clear "$DST" || { echo "DEST-ACL-NOT-CLEAR $NAME"; exit 1; }
     AFTER=$(cksum < "$DST") || exit 1
     test "$AFTER" = "$BEFORE" || { echo "DEST-NOT-THE-MOVED-FILE $NAME"; exit 1; }
     echo "migrate-ok $NAME" )                             # expect: migrate-ok and the file name
   ```

   `migrate-ok` means all of these held: the original name no longer exists, the destination is a private regular file, and its content checksum equals the checksum the source had just before the move, so it is the checked file and not an empty or substituted one. The checksum stays in a shell variable inside the subshell and is never printed. `MOVE-SKIPPED`, `DEST-NOT-PRIVATE`, or `DEST-NOT-THE-MOVED-FILE` is a stop: ask Tina, and do not edit either file. `SOURCE-ACL-NOT-CLEAR` and `DIR-ACL-NOT-CLEAR` stop the block before anything is moved, and `DEST-ACL-NOT-CLEAR` stops it after the move. Each is a stop: ask Tina. The ACL check is explained under "Checking them" below. If only one of the two files existed, Tina creates the other one afterwards, empty, with this block (it refuses an existing name and never touches the migrated file):

   ```bash
   ( set -euo pipefail
     PHI_GATE_DIR="$HOME/.ccm-phi-gate-private"
     NAME=.env.phi-production.local                        # edit: the one name that did not exist anywhere
     case "$NAME" in .env.phi-production-preflight.local|.env.phi-production.local) ;;
       *) echo 'STOP: not a gate env file name'; exit 1;; esac
     test -n "$(find "$PHI_GATE_DIR" -maxdepth 0 -type d -user "$(id -u)" -perm 700 -print)" \
       || { echo DIR-NOT-PRIVATE; exit 1; }
     umask 077
     set -C
     : > "$PHI_GATE_DIR/$NAME" || { echo "STOP: $NAME already exists"; exit 1; }
     echo "create-ok $NAME" )                              # expect: create-ok and the file name
   ```

   **Checking them (after Path A or Path B, before every update, and again before every gate run).** The check confirms that the directory is a real directory owned by Tina's user with mode `700`, that each file is a regular file (not a symlink), owned by Tina's user, mode `600`, with exactly one link, that neither the directory nor either file carries an ACL entry that grants access, and that the directory holds nothing else. The mode checks alone are not enough on macOS: `find -perm 700` and `-perm 600` read only the mode bits, so an extended ACL that still lets another user traverse the directory or read a file passes them, and that file holds the production database password and `IMPROVEMENT_HASH_SECRET`. On macOS, `acl_clear` lists the entries with `/bin/ls -lde` (the system `ls`, not a GNU `ls` earlier on `PATH`). It fails on any `allow` entry, on any line it cannot read as a `deny` entry, and on an ACL flag (`+`) with no listed entry. `deny` entries are allowed because they never grant access. On Linux it fails on the `+` that `ls` shows for any POSIX ACL. On any other system, or if `ls` fails, it fails. It prints no contents and no values. Written for the macOS `ls -e` output format; its macOS branch has not yet been run on a Mac (the Linux branch and the parsing were checked locally with synthetic files, Nov 24, 2026):

   ```bash
   ( set -euo pipefail
     PHI_GATE_DIR="$HOME/.ccm-phi-gate-private"
     # ACL helper. The mode checks do not see ACLs: on macOS an ACL entry can still grant another user
     # traversal or read access. acl_clear passes only when no entry grants access (deny-only entries are
     # allowed) and fails whenever the ACL state cannot be read. It prints names and modes only, never contents.
     acl_clear() {
       local out first entries
       case "$(uname -s)" in
         Darwin)
           out=$(/bin/ls -lde "$1") || return 1
           first=$(head -n 1 <<<"$out") || return 1
           entries=$(sed 1d <<<"$out") || return 1
           if test -z "$entries"; then
             case "$first" in ??????????+*) return 1;; esac
             return 0
           fi
           grep -q ' allow ' <<<"$entries" && return 1
           grep -Evq '^ *[0-9]+: .* deny ' <<<"$entries" && return 1
           return 0;;
         Linux)
           out=$(ls -ld "$1") || return 1
           case "$out" in ??????????+*) return 1;; esac
           return 0;;
         *) return 1;;
       esac
     }
     test -n "$(find "$PHI_GATE_DIR" -maxdepth 0 -type d -user "$(id -u)" -perm 700 -print)" \
       || { echo DIR-NOT-PRIVATE; exit 1; }
     acl_clear "$PHI_GATE_DIR" || { echo DIR-ACL-NOT-CLEAR; exit 1; }
     for f in .env.phi-production-preflight.local .env.phi-production.local; do
       test -n "$(find "$PHI_GATE_DIR/$f" -maxdepth 0 -type f -user "$(id -u)" -perm 600 -links 1 -print 2>/dev/null)" \
         || { echo "FILE-NOT-PRIVATE $f"; exit 1; }
       acl_clear "$PHI_GATE_DIR/$f" || { echo "FILE-ACL-NOT-CLEAR $f"; exit 1; }
     done
     entries=$(ls -A "$PHI_GATE_DIR" | wc -l | tr -d ' ') || exit 1
     test "$entries" = 2 || { echo 'UNEXPECTED-ENTRIES: run ls -A on the directory (names only)'; exit 1; }
     echo private-check-ok )                               # expect: private-check-ok
   ```

   Any other result, including `DIR-ACL-NOT-CLEAR` or `FILE-ACL-NOT-CLEAR`, is a stop: do not type a value into a file that fails the check. An ACL result is a stop whether an entry was found or the ACL state could not be read; ask Tina. Removing an ACL (on macOS, `chmod -N` on the path) and deciding whether values already in the file need rotation are Tina's decisions. If an editor leaves a backup or swap file in the directory, delete it, then re-run the check. An editor that saves by replacing the file can change its mode, which is why the check runs again before every gate run (item 3 runs it itself). After a Path B migration, the original location no longer holds the file; never move or copy it back.


   Each file holds the current production values from their three sources (see "Manual file-to-production match" below: the backend service env, the web static site's build env, and the deployed web CSP), plus the proposed changes: `IMPROVEMENT_SYSTEM_ENABLED=true` and the Step 1 `IMPROVEMENT_HASH_SECRET`. If Step 6 ordering B is chosen, add the proposed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` value too, so that the files match the proposed env. Tina enters the values herself. Nobody else sees them, and the files are never committed, attached, or pasted anywhere.

   **Database declarations (preflight file).** With the flag `true`, the preflight also needs the three non-secret PHI database declarations in `.env.phi-production-preflight.local`. The PHI gate does not read them. Tina reads them herself in the Render dashboard, from the **connection details of the PHI production database resource** that `PHI_DATABASE_NAME` names:

   - `PHI_DATABASE_HOST`: the bare hostname only, with no scheme, port, user, password, or path. Spell its end exactly as the host in `DATABASE_URL` ends: with a trailing root dot (`.`) only if that host has one, and without one only if it has none (normally none). Case does not matter; the dot does. If the connection-details hostname and the `DATABASE_URL` host differ only by that dot, stop and ask Tina. Do not edit `DATABASE_URL` to make them match. Render lists an **internal** and an **external** hostname for the database. Use the one that the backend's **actual** `DATABASE_URL` on the backend service (`BACKEND_SERVICE_ID_PRIVATE`, checked privately as in "Target") uses. Tina checks which one privately, by looking at the host part of that `DATABASE_URL` on her own screen. Do not assume either one. (A Blueprint `fromDatabase` connection string is normally the internal one, but that is not proof.) If the host in `DATABASE_URL` is neither of the two listed hostnames, stop: the backend is not pointed at that database resource.
   - `PHI_DATABASE_DB_NAME`: the Postgres database name, typed as plain text exactly as Render displays it in the connection details. It is **not** the Render resource name in `PHI_DATABASE_NAME`. Do not percent-encode or decode anything, and keep `DATABASE_URL` exactly as it is on the backend service. If the displayed database name itself contains a space or a `%`, stop and ask Tina.

     How the preflight treats a `%` in the database-name part of `DATABASE_URL` (#164 at `80195638`; re-check on the R3d-pinned preflight and its test at #170 `6239d214`, with the helper from `PR164_REVIEWED_SHA_PLACEHOLDER`): a raw space, a control character, or a **malformed** escape (a `%` not followed by two hex digits) anywhere in the URL fails. A **well-formed** escape passes when the database name that the installed `pg` parser resolves from the URL equals the declaration. For example, a URL that spells a hyphen as `%2D` passes against a declaration typed with a plain `-`. That is a parser-resolved match, and it is correct: it is the name the backend connects to. If the parser cannot be loaded, any `%` in the database-name part fails closed.

     **One finding name, many causes.** The preflight reports every rejected database setting as the same `DATABASE_URL` finding, by name only. A malformed escape and a target mismatch (a different host, port, or database name) are two of the causes, but not the only ones. At #164 head `446853ab`, the same finding also comes from settings that can be present even when the declarations match Render, the URL is well formed, and it points at the correct database. Examples: startup options (an `options` query parameter, or `PGOPTIONS` in the env file); `uselibpqcompat=true` together with `sslmode=verify-ca` and no `sslrootcert` (the installed `pg` refuses that before connecting); a target-changing query parameter (`host`, `hostaddr`, `port`, `user`, `database`, `dbname`, `service`, `servicefile`); an effective role that is unknown or a non-PHI role; or a host, port, user, or database that neither the URL nor the file's `PG*` variable sets. The full list of failure criteria is the action text the preflight prints on the `DATABASE_URL` line under "Failed checks". It names conditions only, never a value. Re-check it on the R3d-pinned preflight and its test at #170 `6239d214`, with the helper from `PR164_REVIEWED_SHA_PLACEHOLDER`.

     If the preflight reports the `DATABASE_URL` finding:
     1. Tina compares privately, on her own screen, the three declarations she typed with the connection details. If a declaration differs, she fixes the declaration, re-runs the item 2 check, and re-runs the gates.
     2. If the declarations match the connection details, she reads the **full** failure criteria (the printed action text) and checks privately, against the backend's actual `DATABASE_URL` and any `PG*` value in the file, which criterion it meets. Only after the other criteria are ruled out does she treat it as a malformed URL or a wrong database.
     3. Whatever the cause, stop and ask Tina before Step 2. There is no waiver path (the owner data-classification option in "The iPhone Gate Conflict" replaces only the PHI attestations named there and does not relax this check). Never edit `DATABASE_URL`, never add, remove, or change a query parameter or a `PG*` value in the file away from the backend's actual values, and never change a declaration away from what Render displays, to make the check pass. A cause that is a real production setting (for example startup options on the backend's `DATABASE_URL`) is a separate decision for Tina, outside this runbook.
   - `PHI_DATABASE_PORT`: optional. Leave it out when the port for the chosen hostname is `5432`, which is the default. Otherwise set it to the port shown for that same hostname.

   Copy these three from the connection-detail fields. Never build them by cutting pieces out of a copied `DATABASE_URL`. The full `DATABASE_URL`, with its password, goes **only** into the untracked env file, as a current backend value. It is never copied, pasted, or typed anywhere else: not into chat, a note, a ticket, a screenshot, or another file. The three declarations are not secrets, but they are still not written down outside the env file. They are gate-only declarations: they are not set on any Render service.

   **PHI gate values in the preflight file too.** With the flag `true`, the preflight runs the PHI gate itself, on the preflight file. On the enabled `--env-file` path (item 3), it reads nothing from the shell. So `.env.phi-production-preflight.local` must also hold every PHI gate attestation, approval, and owner-window marker that `.env.phi-production.local` holds, with the same values. That includes `PHI_OWNER_GO_NO_GO_CONFIRMED` and the other `PHI_*_CONFIRMED` names. Both files use the same selected path. On the owner data-classification path ("The iPhone Gate Conflict"), both files instead hold `CCM_DATA_CLASSIFICATION`, `CCM_DATA_CLASSIFICATION_RECORD`, and the four `CCM_*` confirmations (`CCM_PRODUCTION_RESOURCE_CONFIRMED`, `CCM_OWNER_GO_NO_GO_CONFIRMED`, `CCM_BACKUP_RESTORE_CONFIRMED`, `CCM_LOG_REVIEW_CONFIRMED`), with the same values, in place of `PHI_PRODUCTION_RESOURCE_CONFIRMATION`, `PHI_OWNER_GO_NO_GO_CONFIRMED`, `PHI_BACKUP_RESTORE_CONFIRMED`, and `PHI_LOG_REVIEW_CONFIRMED`, and `PHI_VENDOR_BAA_CONFIRMED` is absent or an explicit false value (`false`, `0`, `no`, or `off`; `false` is recommended) in both files (an empty or blank value fails). These `CCM_*` names are gate-only values: they are not set on any Render service. Both files must also hold `NODE_ENV=production` (the backend value, source (a) below). A gate value that is missing from a file is not filled in from anywhere: it fails, by name.
3. Run both scripts from the fresh extraction (item 1) **with a scrubbed environment**, invoking each one by its verified absolute path under `"$GATE_TMP/scripts/"` and passing each private env file by absolute path (item 2). **Verified at #164 head `446853ab`:** both CLIs send `--env-file` through the same `evaluateEnvFileTarget` function (defined in `scripts/web-sync-phi-production-gate.mjs` and imported by the preflight), and it gives the behavior in the bullets below. The PHI gate calls it with `runPhiProductionGate`. The preflight calls it with `runPreflight`, and passes the file-only view as the database fallback environment, so its `PG*` fallbacks are read from the file too. #164 has been revised since (the env-file loader; see "Parsing" below), and #170 changed both scripts again. R3d pins the release's preflight and three gate tests to the #170 head `6239d214`, its PHI gate script to the #170 file plus only the recopy's comment rewording (blob `9fa6fdff`), and the test helper to `PR164_REVIEWED_SHA_PLACEHOLDER`. So re-check all of the following on those R3d-pinned files, not only on `446853ab`:
   - **Enabled `--env-file` path: the file alone.** Unless `IMPROVEMENT_SYSTEM_ENABLED` is an explicit `false`, **every** check of both scripts is evaluated against the reviewed env file alone. That includes `NODE_ENV=production`, the auth settings, the PHI owner go/no-go flag (`PHI_OWNER_GO_NO_GO_CONFIRMED`) and every other approval, confirmation, and owner-window flag, the resource and URL targets, the `PG*` and `PHI_DATABASE_*` database target, and the secrets. The shell is not merged in.
   - **Shell-only values never pass.** A variable that a check reads and that only the invoking shell sets never satisfies that check. It is reported as its own failure, by name only, never by value, and the result is `FAIL`. The same holds for any shell-only improvement-relevant variable.
   - **The disabled path is unchanged.** With an explicit `IMPROVEMENT_SYSTEM_ENABLED=false`, the file is still merged over the shell. This step never uses that path: the files hold `true`.
   - **Parsing.** The env file is parsed with the `dotenv` package installed in `sync-backend/node_modules`, the one the backend itself loads. So an unquoted `#` starts an inline comment, a quoted `#` stays literal, and quotes, escapes, `export`, and multiline values follow `dotenv`. The scripts check the value the backend would read from the same text. If that package cannot be loaded, the script fails closed and asks for `npm ci` in `sync-backend/` (below). At #164 head `329ce7f4`, the loader rejects the whole file, naming only the variable, when a parsed value contains an embedded NUL, because the backend's `dotenv.populate` into `process.env` would truncate that value at the NUL, so the gates would check a different value than `config.ts` reads. That revision rejects only NUL: other control characters survive into `process.env` intact, so the loader keeps them. (The earlier head `446853ab` also rejected every other control character.) This loader rule does not relax the separate `DATABASE_URL` rules above: a raw space, a control character, or a malformed percent escape in `DATABASE_URL` still fails the preflight's `DATABASE_URL` check, by name only. Re-check both rules on the R3d-pinned files (the #170 `6239d214` scripts and tests, with the helper from `PR164_REVIEWED_SHA_PLACEHOLDER`); either way, the error names the variable and prints no value.

   If the R3d-pinned scripts (#170 `6239d214`) do **not** evaluate every enabled-path check against the file alone, or do not fail a shell-only value by name, stop: this plan describes a different gate, and it must be revised and reviewed again before Step 1A.

   The scrubbed run stays required anyway. It is defence in depth, and it is what lets the sanity checks below show that nothing came from the shell at all. `env -i` starts `node` with an empty environment. Only `PATH` is passed, so the shell can find `node`. Call `node` directly, not `npm run`, because npm adds its own `npm_*` variables to the environment.

   Run the block in the same terminal session as item 1 (so `REL` and `GATE_TMP` are still set), from the clone where item 1 ran. It does not matter which directory that is: every path in the block is absolute.

   ```bash
   ( set -euo pipefail
     PHI_GATE_DIR="$HOME/.ccm-phi-gate-private"
     case "$GATE_TMP" in /?*) ;; *) echo 'STOP: GATE_TMP is not an absolute path'; exit 1;; esac
     PREFLIGHT="$GATE_TMP/scripts/web-sync-production-preflight.mjs"
     PHI_GATE="$GATE_TMP/scripts/web-sync-phi-production-gate.mjs"
     # 1. Blob check of the exact files about to run. A mismatch or a lookup error ends the block here.
     for p in "$PREFLIGHT" "$PHI_GATE"; do
       rel_path="scripts/${p##*/}"
       want=$(git rev-parse --verify --quiet "$REL:$rel_path") || { echo "EXTRACT-MISMATCH $rel_path"; exit 1; }
       got=$(git hash-object --no-filters "$p") || { echo "EXTRACT-MISMATCH $rel_path"; exit 1; }
       { test -n "$want" && test "$got" = "$want"; } || { echo "EXTRACT-MISMATCH $rel_path"; exit 1; }
       echo "extract-ok $rel_path"
     done
     test -d "$GATE_TMP/sync-backend/node_modules" || { echo 'STOP: npm ci has not run in the extraction'; exit 1; }
     # 2. The item 2 private-file check. Any failure ends the block here.
     # ACL helper. The mode checks do not see ACLs: on macOS an ACL entry can still grant another user
     # traversal or read access. acl_clear passes only when no entry grants access (deny-only entries are
     # allowed) and fails whenever the ACL state cannot be read. It prints names and modes only, never contents.
     acl_clear() {
       local out first entries
       case "$(uname -s)" in
         Darwin)
           out=$(/bin/ls -lde "$1") || return 1
           first=$(head -n 1 <<<"$out") || return 1
           entries=$(sed 1d <<<"$out") || return 1
           if test -z "$entries"; then
             case "$first" in ??????????+*) return 1;; esac
             return 0
           fi
           grep -q ' allow ' <<<"$entries" && return 1
           grep -Evq '^ *[0-9]+: .* deny ' <<<"$entries" && return 1
           return 0;;
         Linux)
           out=$(ls -ld "$1") || return 1
           case "$out" in ??????????+*) return 1;; esac
           return 0;;
         *) return 1;;
       esac
     }
     test -n "$(find "$PHI_GATE_DIR" -maxdepth 0 -type d -user "$(id -u)" -perm 700 -print)" \
       || { echo DIR-NOT-PRIVATE; exit 1; }
     acl_clear "$PHI_GATE_DIR" || { echo DIR-ACL-NOT-CLEAR; exit 1; }
     for f in .env.phi-production-preflight.local .env.phi-production.local; do
       test -n "$(find "$PHI_GATE_DIR/$f" -maxdepth 0 -type f -user "$(id -u)" -perm 600 -links 1 -print 2>/dev/null)" \
         || { echo "FILE-NOT-PRIVATE $f"; exit 1; }
       acl_clear "$PHI_GATE_DIR/$f" || { echo "FILE-ACL-NOT-CLEAR $f"; exit 1; }
     done
     entries=$(ls -A "$PHI_GATE_DIR" | wc -l | tr -d ' ') || exit 1
     test "$entries" = 2 || { echo 'UNEXPECTED-ENTRIES: run ls -A on the directory (names only)'; exit 1; }
     echo private-check-ok
     # 3. Into the fresh extraction. A failed cd ends the block here.
     cd "$GATE_TMP/sync-backend" || exit 1
     # 4. Sanity check 1: names (not values) that node still sees in the scrubbed environment.
     env -i PATH="$PATH" node -e 'console.log(Object.keys(process.env).sort().join("\n"))' || exit 1
     # 5. Sanity check 2: none of those names is one the scripts read. Names only. Any name ends the block here.
     seen=$(env -i PATH="$PATH" node -e 'console.log(Object.keys(process.env).sort().join("\n"))' | sort) || exit 1
     read_names=$(grep -ohE '\b[A-Z][A-Z0-9_]{3,}\b' "$PREFLIGHT" "$PHI_GATE" | sort -u) || exit 1
     leak=$(comm -12 <(printf '%s\n' "$seen") <(printf '%s\n' "$read_names")) || exit 1
     test -z "$leak" || { printf 'STOP: the node launcher injects checked name(s):\n%s\n' "$leak"; exit 1; }
     echo scrub-ok
     # 6. The two gates, by absolute path. Each exit status is printed; a FAIL does not skip the other report.
     pre_rc=0
     env -i PATH="$PATH" node "$PREFLIGHT" --env-file "$PHI_GATE_DIR/.env.phi-production-preflight.local" || pre_rc=$?
     gate_rc=0
     env -i PATH="$PATH" node "$PHI_GATE" --env-file "$PHI_GATE_DIR/.env.phi-production.local" || gate_rc=$?
     echo "preflight exit status: $pre_rc; PHI gate exit status: $gate_rc"
     test "$pre_rc" -eq 0 && test "$gate_rc" -eq 0 )        # the block's own status agrees with the printed result
   ```

   Expect, in order: two `extract-ok` lines, `private-check-ok`, the sanity check 1 names (`PATH`, plus at most a few launcher names such as `PWD`), `scrub-ok`, the preflight report, the PHI gate report, and `preflight exit status: 0; PHI gate exit status: 0`. Step 1A passes only if both reports say `PASS` and both exit statuses are `0`. The block itself ends with status `0` only when both are `0`, and with a non-zero status otherwise, so a caller that checks the block's status sees the same result as the printed line. Both reports are still printed first.

   - **Nothing reads an env file before the checks pass.** The block runs in a subshell with `set -euo pipefail`, and every check has its own `|| exit 1`, so a failed blob check, a failed private-file check (mode, owner, link count, or ACL), a failed `cd`, or a launcher that injects a checked name ends the block before either env file is named to `node`. Any `STOP`, `EXTRACT-MISMATCH`, `DIR-NOT-PRIVATE`, `DIR-ACL-NOT-CLEAR`, `FILE-NOT-PRIVATE`, `FILE-ACL-NOT-CLEAR`, or `UNEXPECTED-ENTRIES` line is a stop. An unset `REL`, `GATE_TMP`, or `HOME` also ends it (`set -u`). Ending the subshell does not close Tina's terminal.
   - **Absolute script paths.** Both scripts are invoked as `"$GATE_TMP/scripts/…"`, the same files the blob check just verified, never as a relative `../scripts/` path. So even if the block were started from a working-tree `sync-backend/`, it could not run working-tree code with the credential files. The `cd` into the extraction is kept only so that the scripts' working directory is the extraction too.
   - The shell expands `$PHI_GATE_DIR`, `$PREFLIGHT`, and `$PHI_GATE` before `env -i` runs, so each script receives absolute paths, and none of these variables is passed to `node`.
   - The two gate runs are the only commands that open an env file, and each is allowed to fail without stopping the other, so both reports are shown. A non-zero exit status is a `FAIL` (see the rules below).

   These are the same scripts that `npm run preflight:production` and `npm run preflight:phi-production` call (`sync-backend/package.json`). Do not use the `npm run` forms for this step.

   Sanity check 1 can show a few extra names besides `PATH`, because some `node` launchers (version-manager shims or wrapper scripts) set their own variables. That is acceptable only if sanity check 2 finds none of them in the scripts (the block prints `scrub-ok`). If sanity check 2 finds any name, for example `NODE_ENV`, the block prints it after `STOP: the node launcher injects checked name(s)` and ends before either env file is opened: the launcher is injecting a value the scripts check, so use a `node` binary that does not. A `PASS` from a run that was not scrubbed does not count for Step 1A.

   This was tried while the plan was written, on a local simulation of the release head with an empty synthetic env file. Both scripts ran in this form and reported `FAIL` (for example `NODE_ENV` and `AUTH_MODE` unset), which shows that nothing leaked in from the shell. A `FAIL` that names a variable as "set only in the reviewer's shell" means the scrub did not work or the file is missing that name: add the name to the file with its production value (source (a), (b), or (c) below, or a gate-only marker), or fix the scrub. Never add it to the shell.

   The `npm ci` in item 1 is what lets the preflight load the `pg-connection-string` parser for its database-name check, and both scripts load the backend's `dotenv` parser for `--env-file`. It installs packages into the extraction on Tina's machine only. It touches no production service.

   Both scripts only read the process env and the file. They import only Node built-ins (`node:fs`, `node:module`, `node:path`, `node:url`), plus that parser and the `dotenv` package from `sync-backend/node_modules`. They make no network or database calls. Their reports print variable names, safe hostnames, and actions, never secret values. Share only `PASS`/`FAIL` and the names of any failed checks.
4. Never commit the files, and never move them into a checkout. `phi-production-runbook.md` says: "Do not commit tokens or env files."

Rules for this step:

- The env files hold the **real** production values. That includes `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`, written exactly as `true` with no padding. Never change it to `false` to get a `PASS` ("The iPhone Gate Conflict").
- Both scripts must report `PASS`. Any `FAIL` stops Step 2, including a FAIL for a check unrelated to improvement. Resolving unrelated failures is outside this runbook. There is no waiver path. The owner data-classification option ("The iPhone Gate Conflict") is not a waiver: it records Tina's own determination, is not a BAA, swaps only the four `PHI_*` attestations for their `CCM_*` counterparts with `PHI_VENDOR_BAA_CONFIRMED` left absent or set to an explicit false value (`false`, `0`, `no`, or `off`; `false` is recommended; an empty or blank value fails), and still needs `PASS` from both scripts.
- With `IMPROVEMENT_SYSTEM_ENABLED=true`, the preflight reports every target finding (`VITE_API_BASE_URL`, `CORS_ORIGIN`, `VITE_OIDC_REDIRECT_URI`, `DATABASE_URL`, and the `PHI_DATABASE_*` declarations) even when the embedded PHI gate or the hash secret fails, and lists each PHI gate failure exactly once as its own `PHI gate:` finding, even when the preflight also reports the same variable without the prefix (for example `IMPROVEMENT_HASH_SECRET`; the pair is intentional and means both checks failed). Fix every listed finding, not only the first.
- The gate scripts do not check `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`. Its format is checked by Step 6.1 and by the server at boot.

**Manual `DATABASE_URL` match (required).** The preflight now compares the effective `DATABASE_URL` host, port, and database name with `PHI_DATABASE_HOST`, `PHI_DATABASE_PORT`, and `PHI_DATABASE_DB_NAME`. That check is only as good as the declarations. The preflight cannot tie them to `PHI_DATABASE_NAME`, because that is a Render resource name. So Tina also confirms, privately, both of these:

- the three declarations were read from the connection details of the PHI production database resource that `PHI_DATABASE_NAME` names, and not from `DATABASE_URL` or from any other database;
- `PHI_DATABASE_HOST` is the hostname (internal or external) that `DATABASE_URL` on the backend service (`BACKEND_SERVICE_ID_PRIVATE`) actually uses, spelled the same way, including whether it ends in a root dot.

Record only `pass` or `fail`. If it cannot be confirmed, it is `fail`. Never write down, paste, screenshot, or read aloud any value, host, user, or database name.

**Manual file-to-production match (required, three sources).** The scrubbed run proves that nothing came from the shell. It does not prove that the files match production. A variable that is in production but missing from a file is read as unset, and an unset value can pass where the production value would fail. The scripts check values that live in three different places, so each value is compared with the place it really comes from. Comparing everything with the backend's Environment tab is **not** enough: `VITE_*` values and the CSP are not backend settings.

To get the list of names the scripts read, run this on the fresh extraction (Step 1A, item 1), so the list comes from the verified scripts. It prints names only, from the scripts' source, and touches no env file. Some entries are plain words such as `PASS` or `FAIL`. They are not in production and can be ignored.

```bash
grep -ohE '\b[A-Z][A-Z0-9_]{3,}\b' "$GATE_TMP/scripts/web-sync-production-preflight.mjs" "$GATE_TMP/scripts/web-sync-phi-production-gate.mjs" | sort -u
```

Sort each name on that list into exactly one source:

| Source | Names | Where Tina compares, privately |
| --- | --- | --- |
| **(a) Backend runtime env** | Every name that is a service env var of the backend, for example `NODE_ENV`, `AUTH_MODE`, `CORS_ORIGIN`, `DATABASE_URL`, the `OIDC_*` names, the feature flags, `IMPROVEMENT_*` | The Environment tab of the backend service `clinic-case-manager-sync-backend-phi-production` (`BACKEND_SERVICE_ID_PRIVATE`, checked privately as in "Target") |
| **(b) Web build env** | Every `VITE_*` name the scripts read: `VITE_API_BASE_URL`, `VITE_AUTH_MODE`, `VITE_DEV_AUTH_ENABLED`, `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID`, `VITE_OIDC_REDIRECT_URI`, and any other `VITE_*` name on the list | The Environment (build) settings of the deployed web static site `clinic-case-manager-web-phi-production`. Its Render ID is written here only as `WEB_STATIC_SITE_ID_PRIVATE`. Before comparing, Tina checks privately, as in "Target", that the site she has open is the one the approved deployment record names for the PHI production web origin. |
| **(c) Deployed web CSP** | `CSP_CONNECT_SRC` (use only this name; leave `WEB_CSP_CONNECT_SRC` and `RENDER_CSP_CONNECT_SRC` out of the file) | The `connect-src` directive of the `Content-Security-Policy` header that the live web origin actually serves (command below) |

Rules for each source:

- **(a) Backend.** Every name in source (a) that is set on the backend service is in the file, with the same value. Every source (a) name in the file is set on the backend with the same value. The only allowed differences are the proposed changes listed below.
- **(b) Web build.** The scripts check these values, but the backend never reads them. They are baked into the static site's JavaScript bundle **at build time**. So the file value must equal the static site's build setting, and that setting must be the one the live bundle was built with. Tina checks the static site's Events list: if any environment change was saved after the static site's currently live deploy, the live bundle may have been built with older values, and the result is `fail`. Every source (b) name that is set on the static site is in the file with the same value, and every source (b) name in the file is set there with the same value. There are no allowed differences for source (b).
- **(c) CSP.** `CSP_CONNECT_SRC` in the file must list exactly the sources of the live header's `connect-src` directive, in any order, with nothing added or left out. Read the live header with one unauthenticated, read-only request. It sends no data, and the header is public:

  ```bash
  curl -q -sS -I --proto '=https' --max-redirs 0 https://www.cliniccasemanager.app/ | grep -iE '^(HTTP/[0-9.]+ |content-security-policy:)' | grep -oiE '^HTTP/[0-9.]+ [0-9]{3}|connect-src[^;]*'
  ```

  `-q` comes first and no redirect is followed, as in "Pre-Checks". The result prints only the status line (for example `HTTP/2 200`) and the public `connect-src` origins. The status must be `200`; any other status, a `3xx` included, is `fail`, because the header would then not be the one the live origin serves for its page. If the header is missing, has no `connect-src`, or differs from the file, the result is `fail`. The static site's header setting in the dashboard is supporting evidence only. The live header is what browsers enforce.
- **Every variable in the file belongs to source (a), (b), or (c), or is a gate-only declaration or marker.** Gate-only names are not service env vars. They are:
  - the resource-name, attestation, and approval names in the template under "PHI Resource Gate Env" in `phi-production-runbook.md`, for example the `PHI_*_CONFIRMED` and `PHI_DATABASE_HAS_*` attestations, `PHI_*_SERVICE_NAME`, `PHI_DATABASE_NAME`, the `PHI_*_ORIGIN` and `PHI_ENTRA_REDIRECT_URI` targets, and the `*_OWNER_APPROVED_WINDOW` and `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` approval markers;
  - the database declarations `PHI_DATABASE_HOST`, `PHI_DATABASE_DB_NAME`, and `PHI_DATABASE_PORT`, checked by the manual `DATABASE_URL` match above.
  - on the owner data-classification path only, `CCM_DATA_CLASSIFICATION`, `CCM_DATA_CLASSIFICATION_RECORD`, `CCM_PRODUCTION_RESOURCE_CONFIRMED`, `CCM_OWNER_GO_NO_GO_CONFIRMED`, `CCM_BACKUP_RESTORE_CONFIRMED`, and `CCM_LOG_REVIEW_CONFIRMED`. They stand in for `PHI_PRODUCTION_RESOURCE_CONFIRMATION`, `PHI_OWNER_GO_NO_GO_CONFIRMED`, `PHI_BACKUP_RESTORE_CONFIRMED`, and `PHI_LOG_REVIEW_CONFIRMED`, which that path leaves out, and `PHI_VENDOR_BAA_CONFIRMED` is absent or an explicit false value (`false`, `0`, `no`, or `off`; `false` is recommended); an empty or blank value fails. They are not set on any Render service, so they are not a mismatch.

  Any other name that is in the file but in none of the three sources is a mismatch.
- **Allowed differences, source (a) only, and only these.** At this point the flag is still off on the backend (it stays off through Steps 2, 3, and 4 and is turned on only in Step 4A), so the files are expected to differ from the backend in exactly these ways:
  - `IMPROVEMENT_SYSTEM_ENABLED`: `true` in the files. On the backend it is `false` or absent.
  - `IMPROVEMENT_HASH_SECRET`: already saved on the backend by Step 1, so the file value must **equal** the backend value. It is not an allowed difference. If Step 1 has not run, Step 1A cannot start.
  - Ordering B only: `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`, with the value checked in 6.1. It is absent on the backend until Step 6.2.

  Any other difference is a `fail`.

Record one `pass` or `fail` for each source: (a) backend, (b) web build, (c) CSP. If any one cannot be confirmed, it is `fail`. All three must be `pass` before Step 2. Never write down, paste, screenshot, or read aloud any value.

Record these before Step 2, with no values:

- the date;
- `RELEASE_HEAD_SHA_PLACEHOLDER`, as the checked-out SHA;
- that both scripts ran with the scrubbed environment (sanity check 2 printed nothing);
- the two `PASS` results;
- the manual `DATABASE_URL` result;
- the three manual file-to-production results: (a) backend, (b) web build, (c) CSP.

This check does not need the release branch to be merged or deployed. It needs the release head to be reviewed.

## Step 1B — Production DB Schema Write: Migrations 039–042 (Option A) [TINA YES: prod DB read] [TINA YES: prod DB schema write] [TINA YES: prod DB read]

**Status: BLOCKED pending the release-cut decision** ("Blocked: Release Cut Decision"). Under the current rule (no `039`/`040`) there is no apply method that passes the 1B.3 post-check and leaves a ledger that `main` accepts. This step is written for option A. Under option B or C, the reviewed plan for that option replaces 1B.2 and states its own 1B.3 expectations, which must still be gap-free, with `41` and `42` receipts, the two-form constraint, and the replay-key table with its retention index. Steps 3 and later do not start until 1B.3 passes.

Why this is its own step. The release code writes the receipt-anchored expiry, and only `041` allows it. Its upload and retention paths also write `improvement_event_replay_keys`, which only `042` creates ("What The Code Does"). The deploy does not apply migrations (`RUN_MIGRATIONS_ON_START=false`), and must not be made to ("Migration-On-Start Flags"). So the schema change is a separate production write, done **before** Step 3. It can be done while `bd83734` is still live with the flag off: `bd83734`'s own insert still passes the two-form constraint, `bd83734`'s code never reads `cdl_cases.sync_xid` (that it works with the added column is an option A review item), and `bd83734` never reads or writes `improvement_event_replay_keys`. The flag must still be off at this point (Pre-Checks: config `404`), so that nothing writes the improvement tables between the 1B.1 emptiness check and the write.

These are three separate yeses: the pre-check read, the schema write, and the post-check read. A fourth, conditional read is 1B.4.

### 1B.1 Read-Only Pre-Check [TINA YES: prod DB read]

Tina, or someone she names, runs the block below against the PHI production database as **one noninteractive `psql -X -v ON_ERROR_STOP=1 -f` run of one private file** (the same invocation as Step 5, 5.0c), never pasted into an interactive session. The file is a plain private local text file holding only the block below, unchanged, with no host, URL, user name, or password in it. Use the Step 5 session rules: start `psql` with `-X` and without `-a`, `-e`, `-E`, or `-L`, and do not set `ECHO` to `queries` or `all`. Why a file: pasted lines wait in psql's input buffer, and an interactive psql that loses its connection resets it and goes on reading them, so the remaining lines could run outside `BEGIN READ ONLY`. With `ON_ERROR_STOP` and `-f`, a lost connection ends the run, and psql sends no later line of the file (5.0c). This block contains no identifiers and enters no values, so it has no `\prompt` line, no bind parameters, and no backend guard. It reads schema metadata (migration file names, version numbers, apply times, one constraint definition, one column's existence, two indexes' existence, definition, and validity, one table's existence) and one emptiness boolean per improvement table. It returns no row content and no counts from any data table. The file contents:

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

-- 1B-a. Is there a migration ledger?
SELECT to_regclass('public.ccm_schema_migrations') IS NOT NULL AS has_migration_ledger
\gset
\echo 1B-a has_migration_ledger = :has_migration_ledger

\if :has_migration_ledger
-- 1B-b. Ledger shape. With no gaps, applied_rows equals max_version.
SELECT COUNT(*) AS applied_rows, MAX(version) AS max_version
FROM public.ccm_schema_migrations;

-- 1B-c. Receipts from 035 on.
SELECT version, filename, applied_at
FROM public.ccm_schema_migrations
WHERE version >= 35
ORDER BY version;
\else
\echo 1B-b and 1B-c skipped: no ccm_schema_migrations ledger.
\endif

-- 1B-d. The current expiry constraint on improvement_events.
SELECT con.conname, pg_get_constraintdef(con.oid) AS definition
FROM pg_catalog.pg_constraint con
WHERE con.conrelid = to_regclass('public.improvement_events')
  AND con.conname = 'improvement_events_expiry';

-- 1B-e. Migration 039's column on cdl_cases. Schema metadata only.
SELECT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'cdl_cases' AND column_name = 'sync_xid'
) AS has_cdl_cases_sync_xid;

-- 1B-f. Migration 040's index, and whether it is valid. Schema metadata only.
SELECT to_regclass('public.cdl_cases_sync_feed_idx') IS NOT NULL AS has_sync_feed_index,
       COALESCE((SELECT idx.indisvalid FROM pg_catalog.pg_index idx
                 WHERE idx.indexrelid = to_regclass('public.cdl_cases_sync_feed_idx')), false)
         AS sync_feed_index_valid;

-- 1B-g. First switch-on: is every migration 035 improvement table empty? One boolean per table.
--       No counts, no rows.
SELECT to_regclass('public.improvement_events') IS NOT NULL
   AND to_regclass('public.improvement_daily_aggregates') IS NOT NULL
   AND to_regclass('public.improvement_safety_signals') IS NOT NULL
   AND to_regclass('public.improvement_workflow_configs') IS NOT NULL
   AND to_regclass('public.improvement_evaluation_datasets') IS NOT NULL
   AND to_regclass('public.improvement_evaluation_receipts') IS NOT NULL
   AND to_regclass('public.improvement_candidates') IS NOT NULL
   AND to_regclass('public.improvement_releases') IS NOT NULL
   AND to_regclass('public.improvement_canary_assignments') IS NOT NULL
   AND to_regclass('public.improvement_rollbacks') IS NOT NULL AS has_improvement_tables
\gset
\echo 1B-g has_improvement_tables = :has_improvement_tables

\if :has_improvement_tables
SELECT NOT EXISTS (SELECT 1 FROM public.improvement_events) AS events_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_daily_aggregates) AS daily_aggregates_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_safety_signals) AS safety_signals_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_workflow_configs) AS workflow_configs_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_evaluation_datasets) AS evaluation_datasets_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_evaluation_receipts) AS evaluation_receipts_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_candidates) AS candidates_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_releases) AS releases_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_canary_assignments) AS canary_assignments_empty,
       NOT EXISTS (SELECT 1 FROM public.improvement_rollbacks) AS rollbacks_empty;
\else
\echo 1B-g emptiness skipped: an improvement table is missing, so 035 is not fully applied.
\endif

-- 1B-h. Migration 042's replay-key table and its retention index. Schema metadata, then one boolean.
SELECT to_regclass('public.improvement_event_replay_keys') IS NOT NULL AS has_replay_key_table,
       to_regclass('public.improvement_event_replay_keys_retention_idx') IS NOT NULL
         AS has_replay_key_retention_index
\gset
\echo 1B-h has_replay_key_table = :has_replay_key_table, has_replay_key_retention_index = :has_replay_key_retention_index

\if :has_replay_key_table
SELECT pg_get_indexdef(idx.indexrelid) AS retention_index_definition,
       idx.indisvalid AS retention_index_valid
FROM pg_catalog.pg_index idx
WHERE idx.indexrelid = to_regclass('public.improvement_event_replay_keys_retention_idx')
  AND idx.indrelid = to_regclass('public.improvement_event_replay_keys');

SELECT NOT EXISTS (SELECT 1 FROM public.improvement_event_replay_keys) AS replay_keys_empty;
\else
\echo 1B-h index definition and replay_keys_empty skipped: no improvement_event_replay_keys table.
\endif

ROLLBACK;
```

Expected before the write:

- 1B-a: `has_migration_ledger = t`.
- 1B-b: `applied_rows = 38` and `max_version = 38`.
- 1B-c: exactly four rows, `35` to `38`, with the release file names `035_bounded_improvement_system.sql`, `036_caseproof_synthetic_vision_facilitated_observations.sql`, `037_caseproof_account_membership_active_scope.sql`, and `038_caseproof_synthetic_vision_asset_acceptance.sql`.
- 1B-d: one row, with definition `CHECK ((expires_at = (occurred_at + '90 days'::interval)))`. That is the 035 form, as PostgreSQL 16 prints it from the 035 SQL (checked on a local synthetic database).
- 1B-e: `has_cdl_cases_sync_xid = f`.
- 1B-f: `has_sync_feed_index = f` and `sync_feed_index_valid = f`.
- 1B-g: `has_improvement_tables = t`, and all ten `…_empty` booleans `t`. The flag is off now (Pre-Checks), and this plan assumes it has never been on in production, so no improvement row is expected. This boolean check is what confirms it.
- 1B-h: `has_replay_key_table = f` and `has_replay_key_retention_index = f`. The index-definition and `replay_keys_empty` reads are skipped.

Stop and ask Tina if:

- there is no ledger, or `applied_rows` differs from `max_version` (a gap), or `max_version` is below `38`. The ledger is not in the state this plan assumes;
- **any** version above `38` is in the ledger (`39`, `40`, `41`, `42`, or later). A separate window has already applied migrations after `038`. This plan has not reviewed any such state, so it needs a revision first. There is no "already applied" shortcut: a ledger ending in `38, 41` already fails the gap check above, and a gap-free ledger through `41` or `42` also holds `39` and `40`;
- 1B-d returns no row (`improvement_events` or its constraint is missing, so 035 is not applied, Step 5), or any definition other than the 035 form;
- 1B-e, 1B-f, or 1B-h shows `t` while the ledger ends at `38`. The schema is out of step with the ledger;
- 1B-g shows `has_improvement_tables = f`, or **any** `…_empty` boolean is `f`. The first switch-on expects every improvement table to be empty before `042` runs. At `6f581714`, and unchanged at current #165 head `cf3f1f8d` (`041` and `042` have not changed since `cf4067b9`, whose `042` differs from `6f581714`'s only in comments), `042` backfills replay keys from every existing event row in every account and refuses (rolling itself back) when a retained aggregate is not covered by raw rows; and a database with prior collection also needs legacy ingest and maintenance drained before `042` (the rolling-deploy guidance in #165 since `cf4067b9`, still at `cf3f1f8d`, "What The Code Does"). This plan covers neither, so any existing improvement row needs its own reviewed plan first. Do not delete rows to make this pass; that is a separate production write.

Share only `pass` or `fail` and the version numbers. The output holds no account, user, or patient data, but do not paste it anywhere either.

### 1B.2 The Schema Write [TINA YES: prod DB schema write] — BLOCKED

Under the current rule there is no method, so this stays blocked. Whatever is chosen, do **not** run any migration SQL by hand in `psql`. Do **not** insert a `ccm_schema_migrations` row by hand. Do **not** set `RUN_MIGRATIONS_ON_START=true`. Do **not** run any migration runner from a release head whose directory has a gap: it stops with `Migration sequence is missing version 039.` and applies nothing ("R4 notes").

**Option A, only after** Tina has chosen it, the option A release head has passed Release Branch Verification R1–R7, and 1B.1 has passed (including all ten 1B-g emptiness booleans `t`):

- In one separately approved PHI migration window (`docs/caseproof-production-migration-execution-plan.md`), with a backup or snapshot confirmed first, the runner from a fresh `git archive` extraction of exactly `RELEASE_HEAD_SHA_PLACEHOLDER` (as in Step 1A, item 1, never a working tree, so the code that reads `DATABASE_URL` is the verified code) applies the pending migrations. A 1B.1 ledger of `1..38` means exactly `039`, `040`, `041`, and `042` are pending, applied in that order under the runner's advisory lock. The window's reviewed procedure gives the exact command and its environment. This runbook contains no ready-to-run production command.
- `039`, in one transaction with its ledger receipt (`lock_timeout = '5s'`, `statement_timeout = '30s'`): adds the nullable column `cdl_cases.sync_xid` (`xid8`) and sets its default to `pg_current_xact_id()` for new rows. Existing rows stay `NULL`. No table rewrite. It holds an `ACCESS EXCLUSIVE` lock on `cdl_cases`, a PHI table, from its first `ALTER TABLE` until the transaction commits, which includes the ledger insert. `lock_timeout` bounds only the wait to acquire the lock (new case reads and writes queue behind that wait), and `statement_timeout` bounds each statement, not the transaction, so case reads and writes can be blocked for longer than five seconds.
- `040`, **outside** a transaction (`-- ccm:no-transaction`): `CREATE INDEX CONCURRENTLY cdl_cases_sync_feed_idx`. It does not block writes to `cdl_cases` while it builds, but it waits for transactions already running. Its ledger receipt is written after the index, not atomically with it. If the build fails or is cancelled, it can leave an invalid index and no ledger row, and a re-run then fails on the existing index name. Recovery is part of the window's reviewed procedure, not of this runbook.
- `041`, in one transaction with its ledger receipt (`lock_timeout = '5s'`, `statement_timeout = '30s'`): drops `improvement_events_expiry` and adds it back with the two allowed forms. It holds an `ACCESS EXCLUSIVE` lock on `improvement_events` for the transaction and validates with one scan. No row is rewritten or deleted.
- `042`, in one transaction with its ledger receipt (`lock_timeout = '5s'`, `statement_timeout = '60s'` at `6f581714`, at `cf4067b9`, and at current #165 head `cf3f1f8d`, whose `042` is unchanged since `cf4067b9`): creates the table `improvement_event_replay_keys` (primary key `(account_id, event_id)`, a foreign key to `caseproof_accounts` on `(id, kind, synthetic)` with `ON UPDATE RESTRICT ON DELETE RESTRICT`, and a fingerprint check) and the index `improvement_event_replay_keys_retention_idx`. **It then backfills and checks coverage, in one statement.** At `6f581714`, one statement (a data-modifying `WITH` inside a `DO` block) runs an `INSERT … SELECT … ON CONFLICT DO NOTHING` that copies, from **every** existing `improvement_events` row in **every** account (production and synthetic alike), its account ID, account kind, `synthetic`, event ID, and event fingerprint, its `expires_at` as `raw_expires_at`, and its `occurredAt` day plus 13 months as `aggregate_expires_on`, into the new table, and, on the same snapshot, counts the retained daily aggregates (`expires_on` later than `CURRENT_DATE`) whose `event_count` is higher than the summed `event_count` of their covering raw rows (same account, `occurredAt` day, and the seven key dimensions `app_surface`, `workflow`, `stage`, `event_type`, `role_class`, `outcome_code`, and `error_code`). If that count is not zero, `042` raises a check violation (SQLSTATE `23514`) whose message holds only that count. The violation rolls back all of `042`: its table, index, keys, and ledger receipt. It does not start a new aggregate generation. It reads `improvement_events` and `improvement_daily_aggregates` and writes neither; it rewrites or deletes no existing row. Those reads take only `ACCESS SHARE` on `improvement_events` and `improvement_daily_aggregates`. **Lock on `caseproof_accounts`:** creating the foreign key `REFERENCES caseproof_accounts (id, kind, synthetic)` (inside `042`'s `CREATE TABLE`) takes a `SHARE ROW EXCLUSIVE` lock on `caseproof_accounts`, the referenced table. The empty-table pre-check reduces the backfill's work, but it does not remove this lock. The lock is held from that first `CREATE TABLE` until `042`'s transaction commits, through the index creation, the backfill, the coverage check, and the runner's ledger insert (the runner sends `BEGIN`, the migration SQL, the ledger `INSERT`, then `COMMIT`). It conflicts with `ROW EXCLUSIVE`, so every account `INSERT`, `UPDATE`, and `DELETE` waits until `042` commits or rolls back, and so does any other session asking for `SHARE`, `SHARE ROW EXCLUSIVE`, or a stronger lock on that table. It does not block a plain `SELECT` on `caseproof_accounts` (`ACCESS SHARE`), a `SELECT … FOR SHARE` (`ROW SHARE`), or an insert into another table whose foreign key checks an account row. Checked locally on PostgreSQL 16.16: while a transaction held the open `CREATE TABLE … REFERENCES caseproof_accounts (id, kind, synthetic)`, `pg_locks` showed `ShareRowExclusiveLock` on `caseproof_accounts` and only `AccessShareLock` on `improvement_events` after the backfill `INSERT … SELECT`; an account `INSERT`, `UPDATE`, and `DELETE` each failed on a 1-second `lock_timeout`, while a `SELECT`, a `SELECT … FOR SHARE`, and a child-row insert that references an account went through. `lock_timeout = '5s'` bounds only the wait to acquire the lock (account writes that arrive meanwhile queue behind that wait), and `statement_timeout = '60s'` bounds each statement, not the transaction, so account writes can be blocked for longer than five seconds. The window must therefore allow for account writes being blocked as well as `039`'s block on `cdl_cases`. **Scope of the backfill in this plan:** 1B.1's 1B-g showed every improvement table empty, so the backfill copies **zero** rows, the coverage check passes trivially, and 1B.3 checks that the new table is empty afterwards. **If `042` is refused anyway:** the runner stops with `Migration 042_improvement_event_replay_keys.sql failed.` (the cause is the refusal message, a count only). `039`, `040`, and `041` are each committed with their receipts before `042` starts, so they stay applied, and the ledger ends at `41`. That is a stop: do not retry, do not delete or correct aggregate rows (a refusal on production means stop and escalate, not clean up), and do not start Step 2 or Step 3, because the release head needs `042`. Ask Tina; the next step is its own reviewed plan. **Writers during the window:** the flag is off (Pre-Checks) and stays off through Step 4; Step 4A is the first flag-on save and redeploy. So no improvement ingest or retention maintenance runs while `042` runs, and the only process that later runs with the flag on is the release head, which writes replay keys. The rolling-deploy drain that a database with prior collection needs is therefore not part of this plan; if the flag turns out to have been on, or any improvement row exists, stop at 1B.1. Re-check `042` on `PR165_REVIEWED_SHA_PLACEHOLDER` (R3c pins it) and describe the reviewed behavior in the window's procedure. If the reviewed `042` writes anything other than the new table, the new index, its backfill, and its ledger receipt, stop: this plan describes a different migration.
- `DATABASE_URL` stays in an owner-only env file (checked as in Step 1A, item 2) or the runner's environment only, never on a command line, in chat, or in a log.

**Option B or C:** the reviewed plan for that option replaces this step, and its own yes names that plan.

The yes for 1B.2 names the option, the four migrations (`039`, `040`, `041`, `042`), **`042`'s backfill and coverage check, and their scope** (every `improvement_events` row in every account into `improvement_event_replay_keys`, expected zero rows because 1B-g showed empty tables; a refusal rolls back `042` only and is a stop), the window, and the confirmed backup. A yes for 1B.1, 1B.3, or 1B.4 does not cover it, and a yes that names only `039`–`041` does not cover running the release runner, because that runner also applies `042`.

### 1B.3 Read-Only Post-Check [TINA YES: prod DB read]

After the approved write, re-run the 1B.1 file unchanged in a fresh session, as one `psql -X -v ON_ERROR_STOP=1 -f` run (1B.1), never pasted. Expected under option A:

- 1B-b: `applied_rows = 42` and `max_version = 42`, with no gap.
- 1B-c: exactly eight rows, `35` to `42`. Rows `35` to `38` are exactly as 1B.1 expected, plus `039_cdl_case_sync_changed_at.sql`, `040_cdl_case_sync_feed_index.sql`, `041_improvement_event_receipt_retention.sql`, and `042_improvement_event_replay_keys.sql`.
- 1B-d: one row, with definition
  `CHECK (((expires_at = (occurred_at + '90 days'::interval)) OR (expires_at = (GREATEST(occurred_at, received_at) + '90 days'::interval))))`.
  That is what PostgreSQL 16 prints after the reviewed 041 SQL is applied to the 035 form (checked on a local synthetic database).
- 1B-e: `t`.
- 1B-f: `has_sync_feed_index = t` and `sync_feed_index_valid = t`.
- 1B-g: `has_improvement_tables = t`, and all ten `…_empty` booleans still `t`. Nothing writes them before Step 3 while the flag is off.
- 1B-h: `has_replay_key_table = t` and `has_replay_key_retention_index = t`; one index row with `retention_index_valid = t` and definition
  `CREATE INDEX improvement_event_replay_keys_retention_idx ON public.improvement_event_replay_keys USING btree (aggregate_expires_on, raw_expires_at)`
  (as PostgreSQL 16 prints it for the `3724de55` SQL; the index statement is unchanged at `6f581714`; re-check it on `PR165_REVIEWED_SHA_PLACEHOLDER`); and `replay_keys_empty = t`, so the backfill copied nothing.

Any other result is a stop: ask Tina before Step 3. An index that is present but not valid is the `040` failure case in 1B.2. A ledger that ends at `41`, with `has_replay_key_table = f`, is the refused-`042` case in 1B.2: `039`–`041` are applied, `042` rolled back, and Step 2 and Step 3 stay blocked. A non-empty replay-key table means the backfill found rows that 1B-g did not show, so the database changed between the two reads.

Record the date, the option, and `pass`/`fail` only.

### 1B.4 Diagnostic Re-Read After An Upload Failure (Conditional) [TINA YES: prod DB read]

Only if uploads fail with "Improvement upload is unavailable…" (a `5xx`) after a completed Step 4B check returned config `401` (the flag-on rollout of Step 4A finished first), and a schema cause is suspected. A `401` in Step 4 is not this case: that is a stop and goes to Rollback. Re-run the 1B.1 file unchanged, in a fresh session, with the same session rules (one `psql -X -v ON_ERROR_STOP=1 -f` run, never pasted). It is its own fresh yes and its own checklist box; the 1B.1 and 1B.3 yeses do not cover it. Expected: exactly the 1B.3 results for 1B-a to 1B-f and for the 1B-h table, index-existence, index-definition, and index-validity rows. The 1B-g emptiness booleans and `replay_keys_empty` are informational at this point: once Step 4A has turned the flag on, flag-on activity (config fetches, uploads, retention maintenance, and any Step 6.4 analysis run) writes those tables, so they can be `f`. Before Step 4A, with the flag off through Steps 3 and 4, nothing writes them. Anything else: stop tapping, keep the queue on the device, and go to Rollback. Record the date and `pass`/`fail` only.

## Step 2 — Confirm The Flag Stays Off For The First Deploy

Prerequisites:

- Step 1 is done.
- Step 1A recorded `PASS` from both scripts, run with the scrubbed environment, plus `pass` for the manual `DATABASE_URL` match and `pass` for all three manual file-to-production matches: (a) backend env, (b) web build env, and (c) deployed CSP. They were run from a fresh `git archive` extraction of `RELEASE_HEAD_SHA_PLACEHOLDER` (two `extract-ok` lines), with both env files passing the owner-only check, against the proposed env, with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`.

If any of these is missing, or Step 1A was run from another commit, do not start Step 2.

Tina does **not** set `IMPROVEMENT_SYSTEM_ENABLED=true` in this step. She confirms it is still `false` on the backend service. Production has been running with the flag off; leave it off for the first deploy of `RELEASE_HEAD_SHA_PLACEHOLDER` (Step 3).

The first-switch-on procedure in #165 (`docs/bounded-continuous-improvement.md`, "Rolling deploys" and the first-switch-on paragraph at that head, `cf3f1f8d`) requires two deploys of the 042-aware build even when the improvement tables are empty. The first deploy runs with the flag off, so no instance starts ingest or retention before every running instance is a 042-aware build, `IMPROVEMENT_HASH_SECRET` is provisioned, and migration 042 has passed Step 1B.3. The flag is turned on only in a later deploy of the **same** SHA, and only with Tina's separate, explicit approval (Step 4A). Neither this confirmation, nor the Step 3 first-deploy yes, nor the 042 schema-write yes authorizes that flag-on deploy. Step 3 is the first deploy of `RELEASE_HEAD_SHA_PLACEHOLDER` and Step 4A the second, under either Step 6 ordering. Step 6 ordering A adds a third deploy of the same SHA (6.3) for the approvals variable only; ordering B adds none, because the Step 3 first deploy loads that variable with the flag still off.

## Step 3 — First Deploy Of The Release-Branch Head, Flag Off [TINA YES: deploy]

Prerequisites: Tina's release-cut decision is recorded (option A for this step as written), and Step 1B.3 recorded `pass` (`039`, `040`, `041`, and `042` are applied with gap-free ledger receipts, the valid index, the two-form constraint, and the replay-key table with its retention index). While the decision or Step 1B is open, Step 3 is blocked too. Without 042, the release head would boot, but every accepted upload batch and every maintenance run would fail on the missing table. Without 041, the release head would boot, but practically every upload batch would fail: any batch with an event earlier than the database transaction timestamp breaks the 035 constraint. A batch whose events are all still ahead of that timestamp (the route allows up to 5 minutes) can succeed, so a successful upload never stands in for the 1B.3 catalog post-check ("What The Code Does").

**The flag stays off.** This first-deploy yes is only for putting `RELEASE_HEAD_SHA_PLACEHOLDER` live with `IMPROVEMENT_SYSTEM_ENABLED` still `false`. If the flag is already `true` on the service, stop: do not deploy. Go back to Step 2. This yes does not cover turning the flag on, and it does not cover ingest or retention writes.

**What this first deploy does not start writing.** With the flag off, the improvement store is not built (the same rule as on `bd83734` and on the release head). This deploy does not start ingest or the 15-minute retention maintenance, and `/v1/improvement/config` stays `404`. Retention writes begin only at the Step 4A flag-on deploy, and that later yes is what covers them.

Tina deploys exactly `RELEASE_HEAD_SHA_PLACEHOLDER` from the Render dashboard:

1. Open the backend service, and check privately that its ID matches the approved deployment record (`BACKEND_SERVICE_ID_PRIVATE`, "Target"). Record `match`. `no match` is a stop.
2. Choose **Manual Deploy > Deploy a specific commit**.
3. Paste the **full** 40-character SHA, `RELEASE_HEAD_SHA_PLACEHOLDER`. Do not type a short SHA, and do not pick a commit from the branch list by its message. Before confirming, check that the SHA shown equals the one recorded in Step 1A.

Through the API, the same action is a deploy with `commitId` set to that SHA. This plan uses the dashboard.

How this deploy behaves. These are Render behaviors as described in the switch-on brief. This plan has not tested them:

- Render deploys a commit from any branch of the linked repo. The commit only has to be pushed and reachable.
- It does **not** change the service's linked branch. That stays `main`.
- A dashboard deploy of a specific commit also turns auto-deploy off. Auto-deploy is already off for this service, so nothing changes.
- If the dashboard does not accept the SHA, stop and ask Tina. Do not fall back to another deploy option.

Do **not** use "Deploy latest commit". Do **not** use "Clear build cache & deploy", because it builds the latest commit of the linked branch, `main`. Do **not** deploy `main`. Do **not** redeploy `bd83734` for the switch-on: it lacks the analysis route and the approvals variable ("What `bd83734` Contains And What The Release Branch Adds"). Redeploying `bd83734` is the full-revert path in Rollback only.

**Keep the release branch.** Do not delete `eddie/improvement-release-bd83734`, and do not force-push it, while `RELEASE_HEAD_SHA_PLACEHOLDER` is live or is the rollback target. The commit must stay reachable in the repo for rebuilds and for Rollback redeploys.

Why not `main`. `main` (`9f1c40e9`) is six sync-backend commits ahead of `bd83734`. It ships:

- #149 (`14a38ab7`), which changes server pull positions;
- migrations `039_cdl_case_sync_changed_at.sql` and `040_cdl_case_sync_feed_index.sql`, which add `cdl_cases.sync_xid` and a concurrent index;
- dependency and validation changes. (The release does not take these. It carries its own dependency security update instead, approved by Tina on Nov 24, 2026 and checked by R2b, R3b, and R4.)

Code on `main` queries `cdl_cases.sync_xid` (`sync-backend/src/db/postgres.ts`). Migration 039 adds that column. If 039 has not been applied to the PHI database, those queries fail. `RUN_MIGRATIONS_ON_START=false` only says what boot will do. It does not say which migrations a separate window has already applied, and this plan has not checked whether 039 is present. With migrations on, a `main` deploy would run any pending 039 and 040 against PHI rows without their own review. The release branch avoids the first: it contains no `main` commits and its code does not use `sync_xid` (R2, R3b). Under option A it does carry `main`'s `039` and `040` migration files, so that `041` can be applied without a ledger gap, but they are applied only in the reviewed Step 1B.2 window, never by a deploy. Getting `039`–`042` into the database is Step 1B.

**Step 6 ordering B.** If Tina chose ordering B in Step 6, `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` was saved before this deploy (Step 6.2), so this first deploy loads it together with the Step 1 secret, with the flag still **off**. The release head parses that variable at every boot, even with the flag off, so a malformed value would stop this boot (Step 4). The approval has no effect yet: with the flag off, the analysis route answers `404`. Ordering B does not move the flag into this deploy. The flag is still turned on only in Step 4A, with its own yeses, and Steps 4, 4A, and 4B must pass before the Step 6.4 analysis run.

## Step 4 — Verify The Flag-Off Fleet (No Yes Needed)

**First, the Step 3 deploy event must show the rollout finished across the fleet.** Each probe reaches one instance, and the two probes can reach different ones. While the Step 3 deploy is rolling out, `/health` can reach a release-head instance and report `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER` while `/v1/improvement/config` reaches an old flag-off `bd83734` instance and answers `404`. That pair passes even if the release-head instance already runs with the flag on and has started retention, and waiting for the rollout afterward does not make that earlier `404` valid. So before any probe below, Tina opens, in the Render dashboard, the deploy event that Step 3 started and waits until it shows the rollout complete: that deploy is live, and every running instance of this backend service is from it, with none left on `bd83734` or any other commit. If an instance is still coming up, or still shows another commit, wait. If the event shows the deploy failed or was cancelled, go to Rollback. If the dashboard cannot show that the Step 3 deploy has replaced every instance, stop and ask Tina: the probes below cannot stand in for it. A probe run before that point does not count toward a pass, but a config `401` from any probe of this deploy, before or after that point, is a stop and goes to Rollback.

Only then run the same unauthenticated GETs as the pre-checks, with `-q` first and no redirect followed ("Pre-Checks").

```sh
curl -q -sS -i --proto '=https' --max-redirs 0 https://api.cliniccasemanager.app/health
curl -q -sS -i --proto '=https' --max-redirs 0 https://api.cliniccasemanager.app/v1/improvement/config
```

| Result | Meaning | Action |
| --- | --- | --- |
| `/health` `200`, `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`, and config `404 {"error":"not_found"}` | The release head is live and the flag is still off | Continue: confirm the secret below, then Step 4A |
| Config `401 {"error":"authentication_required"}` | The flag was on during this deploy. Retention may already have started | Stop. This is not the first-switch-on procedure. Go to Rollback |
| `/health` fails, `5xx`, or the deploy fails to boot | Unexpected on a flag-off first deploy (the secret is required only when the flag is on). With ordering B, it may also be a malformed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (Step 6.3 lists the log messages). | Go to Rollback |
| `buildCommit` = `bd83734…` after the deploy | The deploy most likely failed, and the previous commit may still be serving. Check the deploy event and its log. | Do not redeploy without a yes. Go to Rollback. |
| `buildCommit` is any other value | The wrong commit was deployed | Go to Rollback |

`buildCommit` is the server's `RENDER_GIT_COMMIT`, which Render sets to the deployed commit.

Then confirm `IMPROVEMENT_HASH_SECRET` is set on the service (presence and a trimmed length of at least 32 characters only, never the value). Step 1 already stored it, and `config.ts` refuses to start with the flag on if it is missing or too short. Step 1B.3 must still be `pass`. Step 4 passes only when all of these hold, in this order: the Step 3 deploy event showed the rollout complete across the fleet, then the probes gave the first row of the table, and then the secret and Step 1B.3 checks held. Record the date and `pass`/`fail`, no values. Only after a Step 4 `pass` may Tina consider Step 4A.

## Step 4A — Enable The Flag And Redeploy The Same SHA [TINA YES: env change] [TINA YES: deploy]

Prerequisites: Step 4 recorded `pass`: the Step 3 deploy event showed every running instance of this service on `RELEASE_HEAD_SHA_PLACEHOLDER` (rollout complete) before the probes gave `/health` `200` with that `buildCommit` and config `404`; `IMPROVEMENT_HASH_SECRET` is provisioned as in Step 4; Step 1B.3 is `pass`. Tina's **separate, explicit** approval for this switch-on is required. The Step 3 first-deploy yes does not cover it, and neither does this document nor the 042 schema-write yes.

Tina first confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If the editor offers only save-and-deploy, stop before saving. Then she sets `IMPROVEMENT_SYSTEM_ENABLED=true` on the same service, using only the save-without-deploy option.

If the service is synced from a Render Blueprint, a later Blueprint sync would likely set the flag back to `"false"`, because `deploy/render/web-sync-phi-production.yaml` pins it. This plan does not verify whether Blueprint sync is used.

Then she deploys exactly the same SHA, `RELEASE_HEAD_SHA_PLACEHOLDER`, by the same method as Step 3 (Manual Deploy > Deploy a specific commit, the full 40-character SHA, after checking that the SHA shown equals the one recorded in Step 1A). Do not deploy a different commit, `main`, or `bd83734`, and do not use "Deploy latest commit" or "Clear build cache & deploy".

**What this flag-on deploy starts writing.** With the flag now on, the release head starts retention maintenance right after boot and every 15 minutes. Each run deletes expired `improvement_events` in **every** account and, in the same statement, carries forward a replay key into `improvement_event_replay_keys` for each deleted row whose aggregate day is still retained; deletes expired `improvement_daily_aggregates` in every account; deletes replay keys in every account whose raw expiry **and** aggregate expiry have both passed; and marks expired active releases and expired open candidates `expired` ("What The Code Does"). These are production database writes that begin with this flag-on deploy, and the Step 4A deploy yes covers them. The Step 3 first-deploy yes does not. They remove only rows whose stored expiry has passed. On the first switch-on the improvement tables are empty (1B.3), so the first runs find nothing to delete or carry forward.

## Step 4B — Verify The Flag-On Deploy (No Yes Needed)

**First, the Step 4A deploy event must show the rollout finished across the fleet.** Step 3 and Step 4A deploy the same SHA, so every instance from either deploy reports `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`, and the `/health` SHA cannot show which deploy an instance runs. A single config `401` comes from one instance only: it can be the first flag-on instance while other instances still run the flag-off Step 3 deploy and serve `404`. So before any probe below, Tina opens, in the Render dashboard, the deploy event that Step 4A started (the one after the Step 4A save, not the Step 3 event) and waits until it shows the rollout complete: that deploy is live, and every running instance of this backend service is from it, with none left from the Step 3 deploy. If an instance is still coming up, or still belongs to the Step 3 deploy, wait. If the event shows the deploy failed or was cancelled, go to Rollback. If the dashboard cannot show that the Step 4A deploy has replaced every instance, stop and ask Tina: the probes below cannot stand in for it.

Only then run the same unauthenticated GETs as in Step 4, with `-q` first and no redirect followed ("Pre-Checks").

| Result | Meaning | Action |
| --- | --- | --- |
| `/health` `200`, `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`, and config `401 {"error":"authentication_required"}` | Flag is on, the secret is accepted, and the release head is live | Continue |
| Config `404 {"error":"not_found"}` | Flag is still off, or the deploy did not pick up the env change | Re-check Step 4A and the deploy event. Do not loop deploys without a yes. |
| `/health` fails, `5xx`, or the deploy fails to boot | Most likely the secret is missing or shorter than 32 characters. With ordering B, it may also be a malformed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (Step 6.3 lists the log messages). | Go to Rollback |
| `buildCommit` = `bd83734…` after the deploy | The deploy most likely failed, and the previous commit may still be serving. Check the deploy event and its log. | Do not redeploy without a yes. Go to Rollback. |
| `buildCommit` is any other value | The wrong commit was deployed | Go to Rollback |

Step 4B passes only when both hold, in this order: the Step 4A deploy event showed the rollout complete across the fleet, and then the probes gave the first row of the table. Record the date and `pass`/`fail`, no values. A completed Step 4B `pass` is a prerequisite for the Step 6.4 analysis run and for every upload session (Step 8, item 1). A Rollback after it ends it: a later switch-on needs a new Step 4A and a new Step 4B.

Optional, read-only: Tina checks the deploy logs for the failure code `improvement_retention_maintenance_failure` If it appears, 035 or 042 is probably missing. Go to Rollback.

A `401` only proves the gate is open. It does not prove the schema or the membership. Steps 1B, 5, and 8 do. If uploads fail with "Improvement upload is unavailable…" after the Step 4B `401`, a missing or changed 041 or 042 is one cause. The diagnostic re-read is Step 1B.4, with its own fresh yes and its own checklist box.

## Step 5 — Read-Only Account And Schema Check [TINA YES: prod DB read]

Tina, or someone she names, runs only the statements below against the PHI production database, as one noninteractive `psql -f` run of one private file (5.0c), never pasted into an interactive session. Apart from `BEGIN READ ONLY`, `SET LOCAL statement_timeout`, and `ROLLBACK`, every statement is a `SHOW` or a `SELECT`. All `SELECT`s of 5.2 run inside a read-only transaction that ends with `ROLLBACK`. Nothing selects account IDs, display names, or user IDs. 5f returns one boolean only.

Each run of Step 5 is its own yes. The early run before Step 1, and the repeat after Step 7, each need a fresh **[TINA YES: prod DB read]**.

### 5.0 Before Entering Any Identifier

The block needs two private values:

- `oidc_user_id`: Tina's OIDC `sub` value. That is the raw value of the claim named by `OIDC_USER_ID_CLAIM`.
- `target_account_id`: the `caseproof_accounts` ID of the account the uploads are meant to land in. It must come from a source other than this query: the account's own provisioning record, or the reviewed Step 7 change record if Step 7 created a new account after separate confirmation. If no such record exists, stop. Reading the ID off the one membership found in the database would not be independent. It is also not independent to adopt a new account ID only because 5e found no membership (Step 7). On the early run, if no target record exists yet, press Enter to leave it empty. 5f then returns `false`. That is expected on that run.

**The values travel only as bind parameters, never in SQL text.** Every identifier-bearing statement in this runbook (5e and 5f here, 6a and 6b in Step 6.1, 6c and 6d in Step 6.4, and the Step 5 re-run after Step 7) is written with `$1`/`$2` placeholders in its text. It has **no semicolon** at the end. The line after it is `\bind :name …`, and the next line is `\g`. psql then uses the extended query protocol: it sends the statement text, which holds only the placeholders, and it sends the values separately, as bind parameters. So the text that the server tracks in `pg_stat_activity` (visible to monitoring roles), records in `pg_stat_statements`, and writes on any statement or error log line holds `$1`/`$2`, not the values. This was checked on a disposable local PostgreSQL 16 cluster with synthetic values, using psql 17: `pg_stat_activity.query` showed the placeholder text only.

Rules for this session:

- **psql 16 or later.** `\bind` was added in psql 16. 5.0a prints the client version first. An older psql cannot run these blocks: stop. Do not fall back to `:'name'` substitution. The server may be any version that 5.0a accepts.
- **Only the unquoted form `\bind :name`.** psql replaces `:name` in a `\bind` argument with the raw value, as one parameter, even with spaces or quotes in it (checked locally). Never write `:'name'` or `:"name"` anywhere in these blocks. In SQL text that form would put the value into the statement as a literal, which is exactly what this step must avoid. In a `\bind` argument it would send the value wrapped in extra quotes, so nothing would match.
- **No semicolon before `\bind`.** A semicolon sends the statement at once, without the parameters. The server then answers `ERROR: there is no parameter $1`. No value has been sent at that point, but the error aborts the transaction, so end the session with `ROLLBACK` and start the block again.
- **Values compared as `text` only.** Every placeholder is cast to `text` (`$1::text`), and columns of type `uuid` are compared through their text form (`account.id::text`). PostgreSQL quotes the bad input in the error message when a cast fails (checked locally: `invalid input syntax for type integer: "…"`). A failed cast of a typed value would therefore log that value. Comparing as text means a mistyped or empty value gives `false` or zero rows, never a cast error.
- **Every application table is named `public.<table>`.** The 5a and 5b presence checks look for `public.<table>`. So every statement of Steps 5 and 6 that reads an application table (`caseproof_*`, `improvement_*`, `ccm_schema_migrations`) names it `public.<table>` too, and so does every lock target. An unqualified name is looked up through the session's `search_path`. If the operator role has a table or view with the same name in a schema that comes earlier (for example its own `"$user"` schema), 5e, 5f, 6b, 6c, or 6d would read that object instead of the production table. It could report a matching membership or posture while the `public` tables hold none. The backend guards would not notice, because the backend is the same (checked locally, 5.0c). The file contains no `SET search_path`. Writing `public.` is the control. Do not remove it from any statement.
- Enter the values only with the `\prompt` lines of the step's file (5.1, 6.1, 6.4). In a `psql -f` run (5.0c), psql reads each `\prompt` answer from its standard input, never from the next line of the file (checked locally with psql 17). So standard input must be the private terminal: start the run from that terminal, with no `<`, pipe, or here-document. If standard input is at end of file, `\prompt` fails (`\prompt: could not read value for variable`) and `ON_ERROR_STOP` ends the run before anything after it is sent (checked locally: exit status 3). A `psql -f` run saves no command history, so neither the `\prompt` line nor the typed answer is kept. The file holds `\bind :name` as written, without the value. Do not use `\set` with a literal value. Do not pass the values with `-v` on the command line, because the shell keeps a history.
- The terminal shows the value while it is typed. Use a private screen. Do not screen share or record.
- **A verified direct or session-pooled connection, before 5.0a.** Connect to the direct (non-pooled) host of the PHI production database: the same host that the backend's `DATABASE_URL` uses and `PHI_DATABASE_HOST` declares (Step 1A), or, if `psql` runs outside Render's private network, the other direct hostname that the same resource's Render connection details list. Never use a pooler or "pooled connection" URL. Under **transaction or statement pooling** (for example a PgBouncer-style pooled URL), each transaction can be assigned a different PostgreSQL backend, and psql reports no reconnect. 5.0a could then pass on one backend while 5.2, 6.1, 6.4, or Step 7 sends the `sub` and the account ID to another backend whose logging and plan settings were never checked. So, after connecting and before 5.0a, confirm the mode with a check that holds no identifiers: part P1 of the step's file (5.0c) runs `SELECT pg_backend_pid()` twice, each as its own statement in psql's default autocommit mode (no `BEGIN` around them), saves the first pid as `checked_pid`, and ends the run with a `STOP:` line if the second differs. The pid must be the same each time. If it changes without a psql reconnect, this is transaction or statement pooling: stop. If you cannot tell that the connection is direct or session-pooled, stop and ask Tina. A single matching pair can coincide on a busy transaction pooler, so the direct host is the primary control. The pid check confirms the session; it does not replace using the direct host.
- **TLS authentication when the client is outside Render's private network.** libpq's default `sslmode` is `prefer`. That will encrypt if the server offers TLS, but it does not authenticate the server. A hostname in the connection options and a stable backend PID do not prove the endpoint is the Render database. An impersonating endpoint could pass P1–P4 and then receive the bound identifiers. So if `psql` (or the optional Node client below) runs outside Render's private network, the connection must use `sslmode=verify-full`, `gssencmode=disable`, a trusted CA (`sslrootcert` set to the CA that issued Render's certificate for this hostname, or a system trust store that already contains it), and the exact external direct hostname listed in that resource's Render connection details — the hostname the certificate is issued for, spelled the same way, including whether it ends in a root dot. `gssencmode=disable` is required because, on a libpq client built with GSSAPI, GSS encryption can take precedence over TLS even when `sslmode=verify-full` is set, and then the Render certificate is never checked against that CA and hostname. A missing `gssencmode=disable` is a stop in the same way as a weaker `sslmode`. `sslmode=require` is not enough (it encrypts but does not check the certificate). `sslmode=verify-ca` is not enough (it checks the CA, not the hostname). A verification error (`certificate verify failed`, `server certificate does not match host name`, or any other TLS failure), a missing CA, a weaker `sslmode`, or a hostname that is not that exact Render hostname is a stop: do not retry with a weaker mode, and do not enter values (answer anything other than `yes` at the P4 prompt). A `psql` session started from a Render shell, on the private network, to the internal direct host, is not this case; it still uses the direct host and the pid check above. Checked locally on a disposable PostgreSQL 16.16 cluster with psql 17, synthetic certificates only, never the production host: with a server certificate issued for `wrong.example.invalid`, `sslmode=prefer` (the default), `require`, and `verify-ca` (with the issuing CA) all connected; `sslmode=verify-full` with that same CA failed with `server certificate … does not match host name`. With a certificate issued for `localhost` / `127.0.0.1` and the same CA, `verify-full` connected.
- Start `psql` with **`-X -v ON_ERROR_STOP=1 -f <file>`** (5.0c), and without `-a`, `-e`, `-E`, `-L`, or `-1`. Do not set `ECHO` to `queries` or `all`. `-X` makes psql skip its startup files (`~/.psqlrc`, the file named by `PSQLRC`, and the system-wide `psqlrc`). A startup file runs before the first statement you type. It could `LOAD 'auto_explain'` and set `auto_explain.log_min_duration = 0`, which changes none of the preload lists and creates no `pg_extension` row, or it could set `ECHO` or other options. A session started without `-X` does not count for 5.0a, even if its startup file is believed to be empty.
- Do not run `LOAD` or `\c` in the session, and no `SET` other than the `SET LOCAL statement_timeout` and `SET LOCAL lock_timeout` lines that the blocks themselves contain. 5.0a checks the backend that runs the identifier-bearing statements, so those statements must run on that **same** backend. The file enforces this with a backend guard immediately before each identifier-bearing statement (5.0c). In a `psql -f` run, psql does not reconnect: a lost connection ends the run (5.0c). If psql ever reports that the connection was lost and it reconnects (for example `The connection to the server was lost. Attempting reset: Succeeded.`, which an interactive session prints), if a backend guard prints a `STOP:` line, or if the run ends with `connection to server was lost`, the new backend has not been checked, and neither has the connection mode: stop before any further identifier-bearing statement, start a new session from 5.0, verify the connection mode again (the direct host and the `pg_backend_pid()` check above), and then run the whole file again, from P1 and 5.0a.

The values still reach the server, as bind parameters. The server can write bind values to its log in three ways: as a `DETAIL: parameters: $1 = '…'` line under a logged statement, in the context of an error report, and inside a dumped plan tree when `debug_print_plan` is on (the custom plan holds each bound value as a constant). Some extensions and managed features can capture them as well. So **before entering any value**, verify the connection mode (above), run the 5.0a check, and then the 5.0b self-check. If anything there is unsafe, unknown, or refused, **stop before 5.1**: answer anything other than `yes` at the P4 prompt (5.0c), and ask Tina. Changing these settings is a separate database-configuration change, and it is outside this runbook.

A small read-only Node script that uses the `pg` package with `$1` parameters (`client.query(text, values)`, which also uses the extended protocol) can stand in for psql `\bind`. That is allowed only if the script is written, reviewed, and approved separately before use. It must be run by Tina, contain only the same `SELECT`s in a read-only transaction, and use one `pg` `Client`, not a `Pool`, connected to the same verified direct or session-pooled host. On that client it must first pass the same connection-mode check (`SELECT pg_backend_pid()` at least twice as separate autocommit queries, the same pid each time; a changed pid or an unknown mode is a stop) and then the same 5.0a and 5.0b checks, and run every identifier-bearing query on that same client. It must be started with `NODE_DEBUG` and `NODE_OPTIONS` removed from its environment (for example `env -u NODE_DEBUG -u NODE_OPTIONS -u SSLKEYLOGFILE node <script>`, or `env -i` with only the variables the review approved): `NODE_DEBUG=stream` writes the first 50 bytes of every chunk the script reads, including from its database connection, to stderr as hex, so values the server sends back can be decoded from it, and `NODE_OPTIONS` can preload code or turn on `--tls-keylog` (6.4 step 2). Immediately before each identifier-bearing query, it must re-read `pg_backend_pid()` and stop without sending that query if the pid differs from the one the connection-mode check saved (the 5.0c backend guard). If the connection is lost, the new backend is unchecked: stop and start again from 5.0. When the script runs outside Render's private network it must use the same TLS rule as `psql`: `sslmode=verify-full` and `gssencmode=disable` with that trusted CA and the exact external direct hostname (or the `pg` `Client` equivalent: TLS with `rejectUnauthorized: true`, that CA, and hostname verification against that exact hostname; if it uses libpq or a libpq connection string, also set `gssencmode=disable`). A verification failure, `rejectUnauthorized: false`, a weaker `sslmode`, or a missing `gssencmode=disable` on a libpq path is a stop before any identifier-bearing query. This runbook contains no such script.

### 5.0a Logging And Capture Check, Before Entering Values

These statements are part P2 of the step's file (5.0c), run with `psql -X -v ON_ERROR_STOP=1 -f` on a verified direct or session-pooled connection (Step 5.0), right after the connection-mode check (P1) and before 5.1. They run on the same backend that later runs the identifier-bearing statements. They contain no identifiers. An error here (for example "unrecognized configuration parameter" or "permission denied") cannot leak the values, because they have not been entered yet.

```sql
\echo psql client version :VERSION_NUM
SHOW server_version;
SHOW log_statement;
SHOW log_min_duration_statement;
SHOW log_min_duration_sample;
SHOW log_transaction_sample_rate;
SHOW log_parameter_max_length;
SHOW log_parameter_max_length_on_error;
SHOW log_min_error_statement;
SHOW debug_print_plan;
SHOW debug_print_parse;
SHOW debug_print_rewritten;
SHOW track_activities;
SHOW track_activity_query_size;
SHOW shared_preload_libraries;
SHOW session_preload_libraries;
SHOW local_preload_libraries;
SELECT extname FROM pg_extension WHERE extname IN ('pgaudit', 'pg_stat_statements', 'auto_explain') ORDER BY extname;
SELECT coalesce(current_setting('auto_explain.log_min_duration', true), 'absent') AS auto_explain_log_min_duration;
```

Continue to 5.0b only if **every** line below holds:

| Setting | Required | Why |
| --- | --- | --- |
| psql client version | `160000` or higher | `\bind` exists from psql 16 on. |
| `server_version` | 13 or later | `log_parameter_max_length` and `log_parameter_max_length_on_error` exist from PostgreSQL 13 on. On an older server they show "unrecognized", so they cannot be checked: stop. |
| `log_statement` | `none`, `ddl`, or `mod` | None of these logs a plain `SELECT`. `all` does, with a `parameters:` detail line unless `log_parameter_max_length` is `0`. |
| `log_min_duration_statement` | `-1` | Any other value logs statements that run at least that long, with their bind values. `0` logs every statement. |
| `log_min_duration_sample` | `-1` | It samples completed statements over a duration, with their bind values. |
| `log_transaction_sample_rate` | `0` | Any value above `0` logs every statement of a sampled fraction of transactions, with their bind values. |
| `log_parameter_max_length` | `0`; or, only if the four rows above all hold, any value | It decides whether a logged statement gets a `parameters: $1 = '…'` detail line. `-1`, the default, logs bind values in full, and a positive value logs that many bytes of each. With the four rows above, no statement of this step is logged at all, so there is no line for it to attach to. If any row above fails, this row does not save it. Checked locally: with `log_statement = all` and `-1`, the log held each value; with `0`, it held only the placeholder text. |
| `log_parameter_max_length_on_error` | `0` | It decides whether an error report includes the bind values. `0`, the default, shows `parameter $1 = '...'` with no value (checked locally). Any other value would log the values if a statement here fails, for example on the `statement_timeout`. |
| `log_min_error_statement` | any value, given the row above is `0` | It logs the text of a failed statement. Here that text holds only `$1`/`$2`, and the row above keeps the values out of the error report. (Earlier versions of this plan put the values in the SQL text and so needed `panic` here.) |
| `debug_print_plan` | `off` | When it is on, the server writes the full plan tree of every statement to its log at level `LOG`, and the default `log_min_messages` (`warning`) lets `LOG` lines through. For a statement sent with bind parameters, as psql's unnamed `\bind` statement is, PostgreSQL plans with the bound values and puts each into the plan tree as a constant (`:constvalue N [ … ]`, the value's bytes in decimal). Nothing in the log line names it as a parameter, and `log_parameter_max_length = 0` and the rows above do not suppress it. 5.0b checks only the statement text in `pg_stat_activity`, so it cannot see this. Checked locally on PostgreSQL 16.16: with `debug_print_plan = on`, a membership-shaped `SELECT` with two `\bind` values left both values' bytes in the log; the statement text held only `$1`/`$2`. Any value other than `off`, or unknown, is a stop. |
| `debug_print_parse`, `debug_print_rewritten` | any value; record them | They are not required to be `off`. They dump the parse tree and the rewritten tree, which PostgreSQL builds when it receives the statement text, before the values are bound. For these blocks those trees hold the placeholders as parameter nodes (`PARAM`), never the values. Checked locally on PostgreSQL 16.16 with the same statement and values as the row above: with each of them on, the log held neither value, as text or as bytes. The plan tree is the one built after the values are known, so only `debug_print_plan` is required `off`. |
| `track_activities`, `track_activity_query_size` | any value here; record them (5.0b stops if tracking is off or the limit cuts its statement) | They decide whether, and how much of, the current statement text appears in `pg_stat_activity`. That text holds only the placeholders, and 5.0b checks it on this server. If tracking is off or the text is cut short, 5.0b's third column is not `t`: a stop. |
| `shared_preload_libraries`, `session_preload_libraries`, `local_preload_libraries` | none lists `pgaudit` or `auto_explain` | `pgaudit` can log statements with their parameters (`pgaudit.log_parameter`). `auto_explain` logs query text with plans, and from PostgreSQL 16 its `auto_explain.log_parameter_max_length` logs bind values in full by default. `pg_stat_statements` in these lists is allowed (next row). |
| `pg_extension` query | no `pgaudit` row | An installed `pgaudit` may be logging statements with their parameters. A `pg_stat_statements` row is allowed: it stores the normalized statement text, and here the identifiers are bind parameters, which it never stores. The docs' warning that queries "may be observed with constant values" is about constants written in the SQL text. These blocks write no identifier as a constant. |
| `auto_explain.log_min_duration` (the `auto_explain_log_min_duration` column) | `absent` or `-1` | `auto_explain` can be loaded into a session without appearing in any preload list or in `pg_extension`: by `LOAD 'auto_explain'`, for example from a psql startup file (which `-X` skips, Step 5.0). `auto_explain` adds no `pg_extension` row in any case. Once it is loaded, `auto_explain.log_min_duration = 0` logs the plan of every statement, and a membership query sent with bind values is planned with those values as constants, so its plan can hold the identifiers even when `debug_print_plan = off`. From PostgreSQL 16 it also logs bind values in full by default (`auto_explain.log_parameter_max_length`). The check runs in the same backend that runs 5e and 5f (and 6a–6d, and the Step 7 statements). `absent` means the parameter is unrecognized because `auto_explain` is not loaded in this backend: a pass. `-1` (the module's default) means it is loaded but logs nothing: a pass. Any other value (for example `0` or `250ms`, or a value set as a placeholder without the module loaded), an error other than "unrecognized configuration parameter", or an unknown result is a stop. Checked locally on a disposable PostgreSQL 16.16 cluster with psql 17, no identifiers: a startup file holding `LOAD 'auto_explain';` and `SET auto_explain.log_min_duration = 0;` made this query print `0` while `session_preload_libraries` and `shared_preload_libraries` stayed empty and `pg_extension` had no `auto_explain` row; with `-X` the same file was skipped and the query printed `absent`; `LOAD` alone printed `-1`. |
| Managed query capture | Tina confirms in the Render dashboard that no query capture, query-insight, or statement-logging feature is on for this database | This plan has not checked what Render captures, or whether such a feature records bind values. If it is unknown, it counts as on. |

Notes:

- `SHOW` reports the effective value for this session, including any per-role or per-database overrides.
- A non-superuser may get `permission denied` on `shared_preload_libraries`. That counts as unknown: stop.
- `current_setting(name, true)` returns `NULL` instead of an error when the parameter is unrecognized, and the query turns that into `absent`. A plain `SHOW auto_explain.log_min_duration` gives `ERROR: unrecognized configuration parameter "auto_explain.log_min_duration"` in that case, which also counts as `absent` (the error comes before any value is entered). Any other error is unknown: stop.
- A server with default logging settings (`log_statement = none`, both duration settings `-1`, sample rate `0`, `log_parameter_max_length_on_error = 0`, `debug_print_plan = off`, and `auto_explain` not loaded, so `auto_explain.log_min_duration` is `absent`) passes the PostgreSQL rows. The library, extension, and managed-capture rows still have to hold.
- If any identifier-bearing statement errors anyway, tell Tina. Its logged text holds only placeholders, and with the rows above its values are not in the report, but she decides.

### 5.0b Bind Self-Check, Before Entering Values

This proves, on this server and with this psql, that a bind value reaches the server and does not appear in the statement text that `pg_stat_activity` tracks, and that the tracked text is the complete statement. It reads only the session's own `pg_stat_activity` row. The value is a fixed synthetic word, not an identifier. It is part P3 of the step's file (5.0c), copied as written:

```sql
SELECT length($1::text) = 19 AS bind_value_received,
       position($1::text IN activity.query) = 0 AS value_absent_from_tracked_text,
       position(('ccm_p3_' || 'statement_end') IN activity.query) > 0 AS complete_statement_tracked
FROM pg_stat_activity activity
WHERE activity.pid = pg_backend_pid()
  AND '' <> 'ccm_p3_statement_end'
\bind ccm-bind-self-check
\g
```

Expected: one row, all three columns `t` (checked locally on PostgreSQL 16). `ERROR: there is no parameter $1` means the block was not copied as written (for example a semicolon was added). `ON_ERROR_STOP` ends the run there, before any value is entered: fix the file and start again from 5.0. Any other result is a stop, including a third column that is `f` or empty (the tracked text did not reach the end of the statement): answer anything other than `yes` at the P4 prompt. An error saying `\bind` is unknown ends the run, and it is also a stop.

The third column is there because the second one alone cannot tell a clean statement text from a missing one. `pg_stat_activity.query` holds at most `track_activity_query_size` bytes of the statement, and nothing when `track_activities` is off. A cut-off prefix, or an empty text, does not contain the value either, so the second column would still be `t`. The marker `ccm_p3_statement_end` is a string literal in the statement's own SQL, not a `--` comment (which might be dropped before the text is tracked). It is the last thing in the statement: only its closing quote follows it. The third column looks for it, and it spells it as two pieces (`'ccm_p3_' || 'statement_end'`), so the only complete copy in the statement text is the one at the end. So the third column is `t` only if the tracked text reaches the end of the statement. The marker does not contain the bind value, so it cannot turn the second column `f`. Checked locally on a disposable PostgreSQL 16.16 cluster with psql 17, synthetic values only: with `track_activity_query_size = 1024` (the default), the block printed `t`, `t`, `t`; with `track_activity_query_size = 100` (a prefix of 99 bytes) it printed `t`, `t`, `f`; with `track_activities = off` (an empty text) it printed `t`, `t`, `f`, where the earlier two-column version of this check printed `t`, `t`. A limit that cut only the final closing quote still gave `t`; one byte more cut the marker and gave `f`.

### 5.0c One File, One Noninteractive `psql -f` Run

**Never paste a block of Step 5, 6.1, or 6.4 into an interactive `psql` session.** Pasted lines wait in psql's input buffer. An interactive psql that loses its connection resets it and goes on reading them. So if the connection drops during 5e, the already-pasted 5f can send the `sub` and the account ID to the new backend, which 5.0a never checked, before anyone can stop it (checked locally, below). The direct host and the P1 pid check verify the session that was opened. The file below is what keeps a lost session from being used.

Each of Steps 5, 6.1, and 6.4 runs as **one** noninteractive invocation of **one** private file, on the verified direct or session-pooled host:

```
psql -X -v ON_ERROR_STOP=1 -f <file>
```

The operator adds the connection options for that host the same way as for Step 5.0. This runbook gives no host, URL, user name, or password, and the file must not contain one either. Rules:

- **The file.** A plain local text file, made by copying the blocks listed below in order, unchanged, and kept somewhere private on the operator's machine. It holds no identifier, no database URL, no hostname, no user name, and no password: the identifiers are typed at its `\prompt` lines while it runs. It contains no `\c`, `\connect`, `LOAD`, `\o`, `\w`, `\!`, or `\set` with a value. (P4's `\set preflight_yes_:preflight_answer` sets no value; it only names a variable after the P4 answer.) Do not change it while it runs.
- **Standard input is the private terminal.** Start the run from that terminal, with no `<`, pipe, or here-document (5.0). psql then reads each `\prompt` answer from the terminal, never from the next line of the file. That also removes the old risk that a pasted line after a `\prompt` was taken as its answer.
- **`ON_ERROR_STOP`.** Any SQL error or failed `\prompt` ends the run at once. Nothing after it is sent. psql exits with status 3, and the open read-only transaction is rolled back when the connection closes. Do not add `-1` (`--single-transaction`): P1 must run in autocommit mode, and each block has its own `BEGIN READ ONLY` … `ROLLBACK`.
- **`\if` guards still skip, not stop.** In 5.2, a missing migration ledger or missing account tables makes `\if` skip only the statements that need them. That is not an error, so `ON_ERROR_STOP` does not end the run, and the later checks still run (checked locally, below).
- **A lost connection ends the run.** In a `psql -f` run, psql does not try to reconnect. The next statement fails with `connection to server was lost`, and psql exits with status 2. Nothing after it in the file is sent (checked locally, below).
- **The backend guard, before every identifier-bearing statement.** `ON_ERROR_STOP` alone is not enough. A session that goes on running on a different backend raises no SQL error: an auto-reconnect, or a pooler that hands the session another backend. So P1 saves the checked backend's pid as `checked_pid`. Immediately before **each** identifier-bearing statement (5e, 5f, 6a, 6b, 6c, 6d), the file runs this guard. The guard holds no identifier:

  ```sql
  SELECT pg_backend_pid() = :checked_pid AS same_backend
  \gset
  \if :same_backend
  \else
  \echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
  \quit
  \endif
  ```

  If the pid differs, the guard prints its `STOP:` line and `\quit` ends the run before the identifier-bearing statement after it is sent. If the connection is gone, the guard's own `SELECT` fails, and the run ends the same way. If `same_backend` is somehow not a boolean, `\if` treats it as false and takes the `STOP:` branch (checked locally). `:checked_pid` is the only psql variable that these blocks put into SQL text. It holds the backend pid that P1 read from the server, never an identifier.
- **After any stop**, whether a `STOP:` line, `connection to server was lost`, or any other error: do not re-run the rest of the file. Start a new session from 5.0: verify the connection mode, then run the whole file again from P1. A psql-reported reconnect is a stop in the same way.
- **The run passed only if** it printed the file's final `… complete on backend …` line and psql exited with status 0. A `STOP:` line exits with status 0 too, so the final line is what counts.
- **Stopping on purpose.** At the P4 prompt, answer anything other than exactly `yes` (P4, below: only that exact answer continues; `on`, `true`, and `1` stop too). At an identifier `\prompt`, press Ctrl-D: `\prompt` fails and the run ends (status 3), and nothing after it is sent.

**File layout.** Every Step 5, 6.1, and 6.4 file starts with the same four parts, in this order:

1. **P1**, the connection-mode check (below);
2. **P2**, the 5.0a statements (5.0a);
3. **P3**, the 5.0b self-check (5.0b);
4. **P4**, a backend guard and the go/no-go prompt (below).

Then comes the step's own part: for Step 5, the 5.1 `\prompt` lines and the 5.2 block; for Step 6.1, its `\prompt` line and its block; for Step 6.4, its two `\prompt` lines and its block.

P1:

```sql
-- P1. Connection mode (Step 5.0). Two separate autocommit statements. No identifiers.
SELECT pg_backend_pid() AS checked_pid
\gset
SELECT pg_backend_pid() = :checked_pid AS mode_check_same_pid
\gset
\echo P1 backend pid :checked_pid, same pid on a second separate statement: :mode_check_same_pid
\if :mode_check_same_pid
\else
\echo STOP: the backend pid changed between two separate statements. This is transaction or statement pooling.
\quit
\endif
```

P4:

```sql
-- P4. Still on the checked backend after 5.0a and 5.0b? Then the go/no-go. No identifier yet.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: the backend changed during 5.0a or 5.0b. No identifier was entered.
\quit
\endif
\prompt 'Type yes only if the host is direct or session-pooled, a connection from outside the private network used verify-full with gssencmode=disable against the exact Render hostname, every 5.0a row holds, and 5.0b printed three t. Anything else stops: ' preflight_answer
\set preflight_yes_:preflight_answer
\if :{?preflight_yes_yes}
\else
\echo STOP: preflight not confirmed. No identifier was entered.
\quit
\endif
```

Read the P1, P2, and P3 output on the screen before answering P4. The run goes on only if the answer is exactly `yes`: lowercase, with no spaces before or after it. The check runs entirely inside psql, and the answer is never sent to the server. `\set preflight_yes_:preflight_answer` creates an empty variable whose name ends with the answer. `\if :{?preflight_yes_yes}` is true only if that variable is `preflight_yes_yes`, which happens only when the answer was `yes`. `\if` is not given the answer as a boolean, so `on`, `true`, `1`, `y`, and `YES` do not pass. Any other answer takes one of two stops:

- **Most answers** (`no`, `on`, `true`, `1`, `YES`, an empty answer) create a differently named variable. The run takes the `STOP:` branch, prints `STOP: preflight not confirmed. No identifier was entered.`, and exits with status 0, without the final line.
- **An answer that cannot be part of a variable name** (a space, a quote, `;`, `:`, or other punctuation) makes `\set` fail with `invalid variable name`. `ON_ERROR_STOP` then ends the run with status 3.

Either way nothing after P4 is sent. This `\set` is the only one in the file, and it sets no value (5.0c, "The file").

Checked locally on Nov 23, 2026, on a disposable PostgreSQL 16.16 cluster with psql 17.12, with synthetic values and minimal synthetic account tables only. On that cluster only, `log_statement = all` and `log_parameter_max_length = -1` were set, so that any value that reached any backend would show in its log. The file was built from the P1–P4, 5.1, and 5.2 blocks of this runbook, and psql ran with standard input on a pseudo-terminal:

- **Drop between 5e and 5f.** A demo copy had one extra `\prompt` pause after 5e. During that pause, a separate session ran `pg_terminate_backend` on the checked backend. The run printed `connection to server was lost` at the `SELECT` of the guard before 5f and exited with status 2. The log showed 5e with the synthetic `sub` on the checked backend, then the termination. It showed no later statement from any client backend, no 5f, and the synthetic account ID nowhere. The same test on the 6.4 file, with the pause after 6c, ended at the guard before 6d with status 2; the log held no 6d statement and no synthetic candidate ID. The 6.1 and 6.4 files, run in full, printed their two `t` results and their `… complete on backend …` lines with status 0.
- **Changed pid.** A demo copy set `checked_pid` to a wrong pid after the 5.1 prompts. The guard before 5e printed its `STOP:` line, the run ended, and the log held neither synthetic value.
- **Contrast: the old interactive paste.** The previous 5.2 text, with a `pg_sleep(3)` added after 5e, was pasted as one buffer into an interactive psql session on the pseudo-terminal, after the two `\prompt` answers. The backend was terminated during the sleep. psql printed `The connection to the server was lost. Attempting reset: Succeeded.` and then ran the pasted 5f on the new backend. The new backend's log line showed both synthetic values as `parameters:`. That is the gap this section closes.
- **Normal runs.** The full Step 5 file printed `5.2 complete on backend …` with status 0. A matching synthetic `sub` and account gave one 5e row and 5f `t`. On a database with neither the ledger nor the account tables, 5c, 5e, and 5f were skipped with their `\echo` lines, and the run still reached `5.2 complete` with status 0.
- **Prompts.** Ctrl-D at the `sub` prompt ended the run with status 3 before `BEGIN`; the log held no synthetic value. At P4 (rechecked Nov 24, 2026, same versions, full Step 5 file), only `yes` reached the `sub` prompt and `5.2 complete`. `on`, `true`, `1`, `YES`, `y`, `no`, an empty answer, and a synthetic marker word each printed `STOP: preflight not confirmed.` and exited with status 0, before the `sub` prompt. `yes ` and ` yes` (with a space), `yes x`, `y;es`, `y'es`, and `:x` each printed `invalid variable name` and exited with status 3. The server log held neither the marker word nor any `preflight` text, so the answer stayed in psql.
- **Shadowing table names (Nov 24, 2026, same versions).** The database was built from migrations 018, 035, and 037. A non-superuser operator role, with the default `search_path` (`"$user", public`), owned a schema of its own name. That schema held views with the same names as `caseproof_accounts`, `caseproof_account_memberships`, `improvement_evaluation_datasets`, `improvement_evaluation_receipts`, and `improvement_candidates`, showing one synthetic matching account, membership, dataset, receipt, and candidate. The `public` tables were empty. Files built from the previous text, with unqualified names, printed one 5e `owner` row, 5f `t`, 6b `t`, and 6c and 6d `t`. Files built from this text, with `public.` names, printed zero 5e rows, 5f `f`, 6b `f`, and 6c and 6d `f`. Each run printed its `… complete on backend …` line with status 0. With matching synthetic rows then added to the `public` tables (and the views still in place), the current files printed one 5e row, 5f `t`, and `t` for 6a–6d. In a session whose `search_path` put that schema first, an unqualified `LOCK TABLE caseproof_account_memberships` locked the view. `LOCK TABLE public.caseproof_account_memberships` locked the `public` table.

These results are not a substitute for 5.0a on production.

### 5.1 Enter The Two Values

These two lines come right after P4 in the Step 5 file. When the run reaches each line, psql shows the prompt and waits. Type the answer and press Enter. psql reads the answer from the terminal, not from the next line of the file (5.0c).

```sql
\prompt 'OIDC sub (answer is not saved in history): ' oidc_user_id
\prompt 'Target account ID, or Enter if none yet: ' target_account_id
```

These are client-side `psql` commands. Nothing is sent to the server until the block below runs, and then only as bind parameters.

### 5.2 The Read-Only Block

This block ends the Step 5 file, right after the 5.1 lines. Never paste it into an interactive session (5.0c). The `\if` guards mean a missing migration ledger or missing account tables skips only the statements that need them. Nothing errors, so `ON_ERROR_STOP` does not end the run, the transaction is not aborted, and the later checks still run. 5e and 5f end with `\bind` and `\g`, not with a semicolon (5.0). Each of them comes right after a backend guard (5.0c).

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
WHERE version IN (18, 35, 37, 39, 40, 41, 42)
ORDER BY version;
\else
\echo 5c skipped: no ccm_schema_migrations ledger.
\endif

-- 5d. Informational: migration 037 one-active-membership index.
SELECT to_regclass('public.caseproof_account_memberships_account_user_active_idx') IS NOT NULL
  AS active_scope_index_present;

\if :has_account_tables
-- Backend guard (5.0c) before 5e.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
\quit
\endif

-- 5e. Active memberships for Tina's OIDC user, using the same join and filters the server uses.
--     $1 = oidc_user_id, sent as a bind parameter.
SELECT membership.role,
       account.kind AS account_kind,
       account.environment,
       account.synthetic,
       COUNT(*) AS active_rows
FROM public.caseproof_account_memberships membership
INNER JOIN public.caseproof_accounts account
  ON membership.account_id = account.id
 AND membership.account_kind = account.kind
 AND membership.synthetic = account.synthetic
WHERE membership.user_id = $1::text
  AND membership.deleted_at IS NULL
  AND membership.status = 'active'
  AND account.deleted_at IS NULL
  AND account.status = 'active'
GROUP BY membership.role, account.kind, account.environment, account.synthetic
\bind :oidc_user_id
\g

-- Backend guard (5.0c) before 5f.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
\quit
\endif

-- 5f. Is the sole active membership in the intended production account? One boolean only.
--     $1 = oidc_user_id, $2 = target_account_id, both sent as bind parameters.
SELECT COUNT(*) = 1
       AND COALESCE(bool_and(account.id::text = lower(btrim($2::text))
                             AND account.environment = 'production'
                             AND account.synthetic = false), false)
       AS intended_production_account
FROM public.caseproof_account_memberships membership
INNER JOIN public.caseproof_accounts account
  ON membership.account_id = account.id
 AND membership.account_kind = account.kind
 AND membership.synthetic = account.synthetic
WHERE membership.user_id = $1::text
  AND membership.deleted_at IS NULL
  AND membership.status = 'active'
  AND account.deleted_at IS NULL
  AND account.status = 'active'
\bind :oidc_user_id :target_account_id
\g
\else
\echo 5e and 5f skipped: account tables are missing, so migration 018 is not applied.
\endif

ROLLBACK;
\echo 5.2 complete on backend :checked_pid
```

`account.id` is a `uuid`. 5f compares its text form with the typed value as `text`, so a mistyped or empty value gives `false` instead of a cast error. This block was run on a disposable local PostgreSQL 16 database built from this repository's migrations, with synthetic rows only: a matching synthetic `sub` and account gave one 5e row and 5f `t`; an empty account gave 5f `f`; an unknown `sub` and a non-UUID account gave zero 5e rows and 5f `f`, with no error.

Why 5f is needed: on `bd83734`, on `main`, and on the release branch, the server takes the account ID from the user's one active membership and stores uploads under it. Exactly one membership proves uniqueness. It does not prove that the membership is in the right account. Two production accounts can have the same kind, environment, and `synthetic` value.

Expected:

- Connection mode (5.0): the direct database host, not a pooled URL, and `pg_backend_pid()` the same across at least two separate statements, before 5.0a (P1). A changed pid or an unknown mode is a stop.
- Run (5.0c): one `psql -X -v ON_ERROR_STOP=1 -f` run of the Step 5 file, with standard input on the private terminal, that printed `5.2 complete on backend …` and exited with status 0. A `STOP:` line, `connection to server was lost`, any other error, or a psql-reported reconnect is a stop: start again from 5.0 in a new session and run the whole file again.
- 5.0a: `psql` was started with `-X`, every logging and capture line holds (including `debug_print_plan = off` and `auto_explain.log_min_duration` `absent` or `-1`), and 5.0b gives three `t`, all confirmed before 5.1, or stop.
- 5a: all twelve tables `present = true`. If any `improvement_*` table is missing, 035 is not applied. Stop, roll back (or keep the flag off), and plan a separate migration window.
- 5b/5c: if the ledger exists, 5c shows rows for `18` and `35`. Rows for `39`, `40`, `41`, and `42` are expected only after Step 1B.2 (option A). On the early run they are normally absent; if any is present then, stop (Step 1B.1). If the ledger does not exist, 5c is skipped and the other checks still run.
- 5e: exactly **one** row with `active_rows = 1` and `role` of `viewer`, `operator`, `admin`, or `owner`. The admin routes need `owner` or `admin`. For this PHI production database, expect `environment = production` and `synthetic = false`.
- 5e returns zero rows: go to Step 7. This zero-row result from 5e is the only way into Step 7. A device `403` alone is not (see Step 8). Zero rows shows only that this `sub` has no active membership. It does **not** show that the target account is missing.
- 5e returns more than one row, or `active_rows > 1`: stop. The server fails closed (`403`). Removing extra rows is a production write that needs its own reviewed plan.
- 5f: must be `true` before Step 8. That means exactly one active membership, its account ID equals the independently confirmed target, `environment = 'production'`, and `synthetic = false`. If 5f is `false` while 5e shows one row, stop. The uploads would land in an account that is not the confirmed target. Fixing that is a production write with its own reviewed plan.

## Step 6 — Approve Analysis Persistence For One Account And One Dataset Policy [TINA YES: prod DB read] [TINA YES: env change] [TINA YES: deploy] [TINA YES: admin analysis run]

What this does: it lets `POST /v1/improvement/admin/analysis-runs` persist its evaluated candidate for **one** non-synthetic account, with dataset posture `approved_deidentified`, for the dataset policy `behavior_only_improvement_events.v1`. That policy is the enum-only improvement event metadata the analysis already reads. Every other non-synthetic account keeps getting `posture_hold`, which persists nothing. At current #165 head `cf3f1f8d`, an unapproved non-synthetic account gets `posture_hold` **before any analysis query**: the run reads no improvement event or aggregate, computes nothing, persists nothing, and the response carries no metrics. (At the earlier #165 head `fa12a72b`, the posture check still came after the evidence holds, so an unapproved account's events were read and its response could carry metrics. Re-check the order on `PR165_REVIEWED_SHA_PLACEHOLDER`. If the reviewed head does not return `posture_hold` before the analysis query, stop: this plan describes a different route.) For the approved account, the approval decides that the analysis runs at all, which posture label it gets, and whether the candidate is stored. It does not change any evidence rule or hold. It releases nothing; releases stay the separate human step. It does not turn on `IMPROVEMENT_SYSTEM_ENABLED`. Saving the approval is not a database write. The admin runs it enables **are** database writes: they persist a dataset, a receipt, configuration rows, and a candidate, and they can mark earlier candidates `rejected` (6.4).

Basis: Casey's relay of Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT, approving analysis of behavior-only improvement events. Tina's own words for that approval are not on record. Until the "Tina's own-words record" box before Step 1 is recorded, do not treat the analysis approval as owner-approved. This step still needs its own **[TINA YES: prod DB read]** for the 6.1 check, its own **[TINA YES: env change]** for the one account ID entered, and a deploy that loads it. The 6.4 admin run is a production database write with its own **[TINA YES: admin analysis run]**, and the 6.4 verify read has its own **[TINA YES: prod DB read]**. Each is a separate yes.

### 6.0 Choose The Ordering, Then Check Preconditions (Stop If Any Fails)

The variable can be saved before the Step 3 deploy, because only a restart loads it. Tina picks one ordering. The choice is not a yes for any action. Each action below still needs its own yes.

- **Ordering A (separate posture deploy).** Run this step after Steps 1–5, including Step 1B and the flag-on Steps 4A and 4B. 6.3 is the **third** deploy of the same release head: Step 3 is the first (flag off), Step 4A the second (flag on), and 6.3 loads only this variable, with the flag staying on.
- **Ordering B (variable loaded by the flag-off first deploy).** Run 6.1 before Step 1A, so the checked value can go into the Step 1A env files. Run 6.2 after Step 2 and before Step 3. Then the Step 3 first deploy loads this variable together with the secret, with the flag still **off**, and 6.3 is skipped. The flag is not part of the Step 3 deploy or its yes in this ordering either: it is turned on only in Step 4A, with its own separate env-change and deploy yeses, and Steps 4, 4A, and 4B must all pass before 6.4. Save the variable only after the 6.1 read-only checks pass. In this ordering, a malformed value stops the Step 3 first deploy from booting (Step 4). Recovery is the Rollback for this variable.

  The executable order for ordering B is:

  1. the recorded release-cut decision, then Release Branch Verification (read-only, plus the local synthetic R6);
  2. early Step 5 (5f `true`, role `owner` or `admin`);
  3. Step 6.1 (read-only posture pre-check);
  4. Step 1 (secret);
  5. Step 1A (both scripts `PASS`, with the 6.1-checked value in the env files);
  6. Step 1B (migrations 039–042 under option A: pre-check, the approved write, post-check `pass`; blocked pending the release-cut decision);
  7. Step 2 (confirm the flag is still off; it is not set here);
  8. Step 6.2 (save the variable);
  9. Step 3 (the first pinned deploy of `RELEASE_HEAD_SHA_PLACEHOLDER`, flag off; it loads the secret and this variable);
  10. Step 4 (the Step 3 deploy event shows the rollout complete across the fleet, then the flag-off probes; a config `401` here is a stop and goes to Rollback);
  11. Step 4A (Tina's separate flag-on env change and the second deploy of the same SHA, each with its own yes);
  12. Step 4B (the Step 4A deploy event shows the rollout complete across the fleet, then the flag-on probes);
  13. Step 6.4 (the token check, the admin analysis run, and the verify read).

  Step 1A comes **after** 6.1 and **before** 6.2. So the Step 1A `PASS` is a prerequisite for 6.2, not for 6.1 (see the 6.2 prerequisites).

Preconditions for both orderings:

- The "Tina's Own-Words Record" box is recorded (all of its items (a) to (d), including (b), the analysis approval). If it is not, stop.
- `RELEASE_HEAD_SHA_PLACEHOLDER` contains #165: the `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` parser and the analysis-run route (Release Branch Verification, R5). `bd83734` does **not** contain them, and neither does `main`. On those commits the variable is ignored, so setting it there does nothing.
- A Step 5 run returned 5f `true` for the established `target_account_id` (Step 5.0). Under ordering B, that is the early Step 5 run before Step 1. If 5e found no membership, Step 7 and its Step 5 re-run come first.
- 5e showed that Tina's sole active membership in that account has role `owner` or `admin`. The analysis route refuses other roles with `403 account_admin_required`.
- Ordering A only: Step 4B recorded `pass`: the Step 4A deploy event showed the rollout complete across the fleet, and then `GET https://api.cliniccasemanager.app/health` reported `buildCommit` equal to `RELEASE_HEAD_SHA_PLACEHOLDER` and config answered `401`.
- Ordering B only, for 6.1: the live `buildCommit` is still `bd83734…` (Pre-Checks). Step 1A has **not** run yet in this ordering, so it is not a 6.1 prerequisite. 6.1 produces the checked value that goes into the Step 1A env files.

### 6.1 Read-Only Check Before The Write [TINA YES: prod DB read]

1. **Render, names only.** Open the env-var list of the backend service, after checking privately that its ID matches the approved deployment record (`BACKEND_SERVICE_ID_PRIVATE`, "Target"). Do not reveal any value. Note whether a variable named `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` already exists.
   - Absent: expected. Continue.
   - Present: stop and ask Tina. An entry already exists, and its account list must be reviewed before anything is added. Never append blindly.
2. **Database, booleans only.** Use the same session rules as Step 5 (5.0):
   - **One file, one `psql -X -v ON_ERROR_STOP=1 -f` run (5.0c), never pasted into an interactive session.** The 6.1 file is P1–P4 (5.0c), then the `\prompt` line below, then the block below, in that order, unchanged. Use `psql` 16 or later, on the verified direct database host (Step 5.0), with standard input on the private terminal, and without `-a`, `-e`, `-E`, `-L`, or `-1`.
   - P1 verifies the connection mode (an unknown mode or a changed pid is a stop). P2 and P3 are 5.0a (the logging and capture check) and 5.0b (the bind self-check), in this same backend. 5.0a's `auto_explain.log_min_duration` row must show `absent` or `-1`. If anything is unsafe or unknown, answer anything other than `yes` at the P4 prompt.
   - Enter the ID only with `\prompt`. The ID is sent only as a bind parameter: each statement below has `$1` in its text, no semicolon, and ends with `\bind :target_account_id` and `\g`. Never use `:'target_account_id'`. A backend guard (5.0c) comes right before each of 6a and 6b.
   - Enter the same established `target_account_id` as in Step 5. Copy it from the provisioning or change record, not from the database.
   - The run passed only if it printed `6.1 complete on backend …` and exited with status 0. A `STOP:` line, `connection to server was lost`, any other error, or a psql-reported reconnect is a stop: start again from 5.0 in a new session and run the whole file again.

```sql
\prompt 'Target account ID (answer is not saved in history): ' target_account_id
```

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

-- Backend guard (5.0c) before 6a.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
\quit
\endif

-- 6a. Is the typed ID already in the exact form the server accepts (lowercase canonical UUID)?
--     $1 = target_account_id, sent as a bind parameter.
SELECT $1::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AS typed_id_is_canonical_lowercase
\bind :target_account_id
\g

-- Backend guard (5.0c) before 6b.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
\quit
\endif

-- 6b. Is it one active, non-deleted, non-synthetic PRODUCTION account? One boolean only.
--     $1 = target_account_id, sent as a bind parameter.
SELECT COUNT(*) = 1 AS approval_target_is_production_non_synthetic
FROM public.caseproof_accounts account
WHERE account.id::text = $1::text
  AND account.environment = 'production'
  AND account.synthetic = false
  AND account.status = 'active'
  AND account.deleted_at IS NULL
\bind :target_account_id
\g

ROLLBACK;
\echo 6.1 complete on backend :checked_pid
```

Continue only if the run printed `6.1 complete on backend …` and both are `true`.

- 6a `false`: the typed value is not lowercase canonical. Fix the source record's formatting and re-run. Do not hand-edit the ID in the env value.
- 6b `false`: stop. Do not adjust the query to make it pass.

### 6.2 The Write [TINA YES: env change]

Prerequisites:

- 6.1 passed (both 6a and 6b `true`) for the same `target_account_id` that goes into the value below.
- Ordering A: Step 4B recorded `pass`, so the flag-on release head is live across the fleet.
- Ordering B: Step 1A is recorded with both scripts `PASS` (scrubbed environment), the manual `DATABASE_URL` match `pass`, and all three manual file-to-production matches (backend, web build, CSP) `pass`. The env files held **this** variable's value, the one 6.1 checked. Step 2 is done, and the live `buildCommit` is still `bd83734…`. If Step 1A ran with a different value, or without this variable, re-run Step 1A first.

Follow "Saving Env Changes Without A Deploy". If the editor offers only save-and-deploy, stop and ask Tina.

Add exactly one variable:

| Name | Value |
| --- | --- |
| `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` | `<target_account_id>:behavior_only_improvement_events.v1` |

Placeholder example of the format. This is not a real account:

```
IMPROVEMENT_ANALYSIS_DATASET_APPROVALS=00000000-0000-4000-8000-000000000000:behavior_only_improvement_events.v1
```

Rules the server enforces at boot, whether or not `IMPROVEMENT_SYSTEM_ENABLED` is on:

- Entries are comma-separated, with no wildcard and no other policy name.
- An empty entry, an uppercase or braced ID, an unknown policy, or the same account twice stops the server from booting.
- The error names the variable, never its value.

One account only for this step. Do not touch `IMPROVEMENT_SYSTEM_ENABLED`, `IMPROVEMENT_HASH_SECRET`, or any other variable in this save.

### 6.3 Load It [TINA YES: deploy]

The value takes effect only when the service restarts.

- **Ordering A:** Tina manually deploys `RELEASE_HEAD_SHA_PLACEHOLDER` again, with "Deploy a specific commit" and the full SHA, exactly as in Step 3. Never use latest or `main`. This is the **third** deploy of that SHA (after the Step 3 flag-off first deploy and the Step 4A flag-on second deploy), and it needs its own yes. It loads only this variable; the flag stays on. Because the SHA is the same again, `/health` cannot show this rollout: before 6.4, wait until this deploy's own event shows the rollout complete across the fleet, as in Step 4B.
- **Ordering B:** skip this. The Step 3 first deploy, with the flag still off, loads the variable. Its yes names the two env changes it loads, the Step 1 secret and this variable, and that the flag stays off. It does not cover the flag: that is Step 4A, with its own env-change and deploy yeses, and Steps 4, 4A, and 4B must pass before 6.4.

If the deploy fails, read the deploy log for one of these messages:

- `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS entries must be …`
- `… names an unknown dataset policy …`
- `… lists the same account more than once`

Then follow Rollback for this variable. Each Rollback action needs its own yes.

### 6.4 Verify (Read-Only Except The One Admin Run)

Run this only after the variable is loaded and the flag-on fleet is verified. Under ordering A, that is after Step 4B passed and then the 6.3 third deploy's event showed the rollout complete across the fleet. Under ordering B, that is after the Step 3 first deploy loaded the variable with the flag off and Steps 4, 4A, and 4B then passed (4B including the Step 4A deploy event's rollout completion). With the flag off, the analysis route answers `404`.

1. `GET /health` returns `200` with `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`. Use the exact pre-check `/health` command (`-q` first, no redirect followed, "Pre-Checks").
2. **Token subject check, before every POST (read-only, required).** The analysis route does not take an account from the request. It takes the user ID from the bearer token's subject (`OIDC_USER_ID_CLAIM`, `sub`) and the account from that user's one active membership. So a token for another user who also has one active admin membership would write into **that** user's account. Step 5 checked only the `sub` that Tina typed. So before each POST, including every re-run, Tina proves that the token she is about to use belongs to that same `sub`:
   - In the **same** private terminal session that will send the POST, she reads the token into a shell variable without echo, and reads the Step 5 `sub` the same way. Nothing is printed, and nothing lands in shell history.
   - She calls `GET /v1/me` on the pinned production host `https://api.cliniccasemanager.app` with that **same** token variable. `/v1/me` is a read-only identity route. On `bd83734` and on the release branch it returns the backend-verified `id`, which is the same user ID the improvement routes use, plus `role`, `email`, and `authMode`. Use no other host, and do not follow redirects.
   - The comparison runs locally and prints only `match` or `no match` and the app role. It never prints the `id` or the email.

   ```bash
   set +x +v +a
   case $- in *[xva]*) echo 'shell tracing or allexport still on: stop'; exit 1;; esac
   unset CCM_TOKEN CCM_SUB CCM_RESP CCM_HTTP CCM_ME_BODY CCM_ROLE
   IFS= read -rs -p 'Bearer token (not echoed): ' CCM_TOKEN || { echo; echo 'no token read: stop'; exit 1; }; echo
   IFS= read -rs -p 'Step 5 OIDC sub (not echoed): ' CCM_SUB || { echo; echo 'no sub read: stop'; exit 1; }; echo
   test -n "$CCM_TOKEN" && test -n "$CCM_SUB" || { echo 'empty token or sub: stop'; exit 1; }
   set -o pipefail
   # 1. The transfer itself must succeed. The body and the status code stay in a shell variable, never printed.
   CCM_RESP=$(env -u SSLKEYLOGFILE curl -q -sS --proto '=https' --max-redirs 0 -w '\n%{http_code}' \
     -K <(printf 'header = "Authorization: Bearer %s"\n' "$CCM_TOKEN") \
     https://api.cliniccasemanager.app/v1/me) \
     || { unset CCM_RESP; echo 'no match (the /v1/me transfer failed): stop'; exit 1; }
   # 2. The status must be exactly 200.
   CCM_HTTP=${CCM_RESP##*$'\n'}; CCM_ME_BODY=${CCM_RESP%$'\n'*}; unset CCM_RESP
   test "$CCM_HTTP" = 200 || { unset CCM_ME_BODY; echo "no match (HTTP status $CCM_HTTP): stop"; exit 1; }
   # 3. The body's id must equal the Step 5 sub. node runs with an empty environment, exits 0, and prints only the app role on a match.
   CCM_ROLE=$(printf '%s' "$CCM_ME_BODY" | env -i PATH="$PATH" node -e '
       const sub = require("fs").readFileSync(3, "utf8");
       let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
         let b; try { b = JSON.parse(s); } catch { console.log("no match (not a /v1/me body)"); process.exitCode = 1; return; }
         const ok = b !== null && typeof b === "object" && typeof b.id === "string" && sub.length > 0 && b.id === sub;
         if (!ok) { console.log("no match"); process.exitCode = 1; return; }
         console.log(typeof b.role === "string" ? b.role : "(none)");
       });' 3< <(printf '%s' "$CCM_SUB")) \
     || { unset CCM_ME_BODY; echo "${CCM_ROLE:-no match}: stop"; exit 1; }
   unset CCM_ME_BODY CCM_HTTP
   # 4. Only now, with all three checks passed:
   echo match; echo "app role: $CCM_ROLE"
   ```

   - The block is for Bash (`IFS= read -rs -p` and `<(…)` are Bash features). `IFS=` must stay in front of each `read`. With the default `IFS`, Bash `read` strips leading and trailing spaces and tabs from the line it stores. Checked locally in Bash 5.2, synthetic values only: entering ` actor ` with plain `read -rs` stored `actor`, which then compared equal to a `/v1/me` `id` of `actor`; the same input with `IFS= read -rs` stored ` actor `, which compared equal only to ` actor ` and not to `actor`. A typo that adds a space would otherwise clear the identity gate for a different subject than the one Step 5 checked.
   - **Every failed step stops, and `match` comes last.** The block is not wrapped in a subshell, because the POST in step 3 must reuse the same `CCM_TOKEN` in the same session. So each step that can fail has its own `|| { …; exit 1; }` instead: tracing or `allexport` still on, a `read` that ends without input, an empty token or subject, a failed `curl` transfer, an HTTP status other than `200`, or a body whose `id` is not the Step 5 `sub`. `exit` ends this terminal session, which also discards every `CCM_` variable; open a clean one and start the step again. `match` is printed by the shell only on the last line, after all three checks passed: `curl` exited `0` (so the transfer completed; a truncated transfer or a TLS error is non-zero even when a complete JSON object already arrived), the status code that `-w '\n%{http_code}'` appends is exactly `200` (this is the check that rejects a redirect: with redirect following off, `curl` can exit `0` on a `3xx` response, and only the `200` check stops it), and `node` exited `0` on an `id` that equals the `sub`. Nothing streams from `curl` straight into the comparison, so a `match` can no longer be printed before the shell knows the transfer succeeded. On failure the block prints a `no match (…): stop` line with the reason (the HTTP status code, never the body) and exits. The `/v1/me` body (which holds the `id` and email) stays only in the shell variable `CCM_ME_BODY`, reaches `node` through a pipe from the `printf` built-in, and is unset right after the comparison; it is never printed or written to a file.
   - `set +x +v +a` comes **before** the token is read. With shell tracing (`set -x`, `xtrace`) on, the shell prints each command after expansion, so the `printf` line would print the expanded bearer token to the terminal or to a trace file (`BASH_XTRACEFD`). With `allexport` (`set -a`) on, every variable the shell assigns, including the two `read`s, is exported, so `CCM_TOKEN` and `CCM_SUB` would land in the environment of `curl`, `node`, and every later child process, where a crash report, a debug option, or another process's view of the environment could expose them. Turning tracing off does not turn `allexport` off; `+a` does. The `case` line stops if tracing or `allexport` is still on. If the session was started with either (for example `bash -x`, or a profile that sets `set -a`), close it and open a clean one. Do not turn either back on in this session.
   - `unset CCM_TOKEN CCM_SUB` comes after `+a` and before the `read`s. A variable inherited from the parent environment (or exported earlier in the session) keeps its export attribute when `read` assigns it, even with `allexport` off. `unset` removes the variable together with that attribute, so the values read next are plain shell variables that no child process inherits.
   - The subject reaches `node` only through file descriptor 3 (`3< <(printf '%s' "$CCM_SUB")`), the same private-pipe pattern as the header. It is not on any command line and not in `node`'s environment. `printf` is a shell built-in. An empty subject never prints `match`.
   - `env -i PATH="$PATH"` starts the comparison `node` with an empty environment; only `PATH` is passed, so the shell can find `node` (the same pattern as Step 1A). This keeps out `NODE_DEBUG`, `NODE_OPTIONS`, and every other variable the session inherited. With `NODE_DEBUG=stream`, Node writes internal debug lines to stderr, including the first 50 bytes of each chunk it reads from standard input, as hex, so the `/v1/me` body's `id` (the subject) and other fields can be decoded from the terminal or from a captured stderr. The `$(…)` captures only stdout, so those lines would not be stopped by it. `NODE_OPTIONS` could also preload code (`--require`) that reads the body and descriptor 3. `env -i` changes only the environment: the stdin pipe from `printf` and descriptor 3 still reach `node`. Do not drop `env -i` or add variables to it.
   - `env -u SSLKEYLOGFILE` starts `curl` with `SSLKEYLOGFILE` removed from its environment. When that variable is set, curl builds that support it (OpenSSL and other common TLS backends) append the TLS session secrets of every connection to the named file, and `-q` does not stop this, because it is an environment variable, not a config-file option. Anyone holding that file and a capture of the traffic (a proxy, a packet capture, a network tool) can decrypt the request and read the bearer token. `env -u` removes the variable only for this one `curl`; it changes nothing else in the session, and it does not need to know whether the variable is set.
   - `-q` must be the **first** `curl` argument: the first word after `curl` itself. The `env -u SSLKEYLOGFILE` in front is not a `curl` argument; `env` removes the variable and then starts `curl` with `-q` still first, so the two safeguards do not conflict. `-q` stops `curl` from reading the operator's default config file (`.curlrc` / `_curlrc`, also through `CURL_HOME` or `XDG_CONFIG_HOME`). A default config can carry `--trace`, `--trace-ascii`, `--verbose`, `--libcurl`, or `--output` options; a trace file would keep the request headers, including the bearer token, even though the header itself goes through a pipe. `-q` anywhere later among the `curl` arguments is ignored for this purpose. The explicit `-K <(…)` below is still read.
   - `-K <(printf …)` passes the header through a pipe, so the token is not on the `curl` command line, where other processes could see it. `printf` is a shell built-in.
   - Continue to the POST only if the block ended with `match` and `app role: …` and the session is still open. Any `no match (…): stop` line, including `HTTP status 401` or `403`, or a closed session, is a stop. Do not POST, and ask Tina. A mismatch means the token belongs to a different user than the one Step 5 checked.
   - The POST must use the **same** `CCM_TOKEN` variable, in the same session, right after the check. If Tina gets a new token for any reason (expiry, a new sign-in, a different tool), the check is redone with the new token before the POST.
   - The app role printed here is the Entra app role, not the membership role. The membership role (`owner` or `admin`) was checked by 5e.
   - Checked locally with synthetic values only (Bash, Node 24): after `set -a` and an inherited exported `CCM_TOKEN`, the three opening lines left `env` showing no `CCM_` variable, `node` saw no `CCM_` variable in `process.env`, and it read the subject from descriptor 3. With `set -a` still on, the `case` line stopped. With `curl` replaced by a synthetic stub (Bash 5, Nov 23, 2026), the block printed `match` and `app role: …` and kept the session open only for a complete transfer with status `200` and a matching `id`. A stub that delivered a complete matching JSON body but exited `18` (partial transfer) printed `no match (the /v1/me transfer failed): stop`; a `401` printed `no match (HTTP status 401): stop`; a different `id` printed `no match: stop`; a non-JSON body printed `no match (not a /v1/me body): stop`; each ended the session without printing `match`.
   - Checked locally with synthetic values only (curl 8.14.1 with OpenSSL 3.5, Node 24.22, Bash 5.2, Nov 24, 2026, against a local HTTPS stub with a self-signed test certificate, never the production host): with `SSLKEYLOGFILE` set, `curl -q` with the `-K <(printf …)` header pipe wrote five TLS secret lines (`CLIENT_TRAFFIC_SECRET_0` among them) to the named file; the same command behind `env -u SSLKEYLOGFILE`, with the variable still exported in the shell, got the same `200` and created no file. With `NODE_DEBUG=stream` exported in the parent shell, the earlier comparison (plain `node -e`) printed the role on stdout and exited `0`, but wrote 954 bytes of debug lines to stderr, including the first 50 bytes of the synthetic `/v1/me` body as hex, which held its whole synthetic `id`. The same comparison under `env -i PATH="$PATH"` printed only the role on stdout, exited `0`, and left stderr empty (0 bytes); a different `id` printed `no match` and exited `1`, also with empty stderr; and with a `NODE_OPTIONS='--require …'` also exported, it still printed only the role and left stderr empty. Separately, a `node` started with `NODE_OPTIONS=--tls-keylog=<file>` wrote five TLS secret lines for one HTTPS request to the local stub, which is why the `pg` script in 5.0 must not inherit `NODE_OPTIONS` either. The whole step 2 block above, pointed at the stub (test-only `--cacert` and `--resolve` added) with `SSLKEYLOGFILE` and `NODE_DEBUG=stream` both exported, printed `match` and `app role: …`, exited `0`, left stderr empty, and created no key-log file; with a different `id` it printed `no match: stop`. The same block without the two `env` wrappers printed `match` too, but wrote five key-log lines and the hex body chunk to stderr.
   - When she is done, she runs `unset CCM_TOKEN CCM_SUB` and closes the terminal.
**Account still the Step 5 target.** Step 2 only proves the token's subject matches the Step 5 `sub`. It does not prove the account is still the intended one. The analysis route, like the upload route, takes the account from that subject's current one active membership (reviewed #165 at `b0ecb393`). Immediately before this POST, the fresh Step 5-and-window rule in Step 8, item 2, must already hold for this POST. If the window is not in effect, or the fresh Step 5 does not still show the same established target, do not send the POST.

3. **[TINA YES: admin analysis run]** Only after step 2 printed `match` for the token she is about to use, and only after the Step 8 item 2 window-and-fresh-Step-5 rule holds for this POST, Tina, from the same private terminal session, triggers one analysis run with that token:
   - Send `POST https://api.cliniccasemanager.app/v1/improvement/admin/analysis-runs` with body `{"schemaVersion":"1.0.0"}`, using the same `CCM_TOKEN` and the same header method as step 2.
   - All three step 2 `curl` safeguards apply to the POST too, each stated here so none is left to "the same method": (1) shell tracing and `allexport` are still off (re-run the `set +x +v +a` and `case` lines just before the POST, since anything run in between could have turned either on; do **not** re-run the `unset`, which would clear the checked token); (2) `curl` is started as `env -u SSLKEYLOGFILE curl …`, so no TLS secrets of the POST connection are written to a key-log file; (3) `-q` is the **first** `curl` argument (the first word after `curl`, behind the `env -u SSLKEYLOGFILE` wrapper), followed by `--proto '=https' --max-redirs 0` and the same `-K <(printf …)` header pipe. The POST therefore starts `env -u SSLKEYLOGFILE curl -q --proto '=https' --max-redirs 0 -K <(printf 'header = "Authorization: Bearer %s"\n' "$CCM_TOKEN") …`. No `-v`, `--trace`, or `--trace-ascii`. If anything else in this session reads the POST response with `node`, start it with `env -i PATH="$PATH" node` as in step 2.
   - Never echo, log, or paste the token.
   - This is the only API write in this step, and it is a **production database write**. It never releases. See "What one admin run can write" below. The yes must cover those effects, and each re-run needs its own yes and its own step 2 `match` first.
   - `201` `candidate_created`, or `200` `candidate_existing`, with `"released": false`: the approval is in effect. Continue to 4. The response body holds `candidate.candidateId`. Tina keeps it on her own screen for 6d. She does not paste, record, or share it.
   - `200` `posture_hold`: the approval is **not** in effect for the account of this token. Stop. Check the variable name, the exact ID (6a/6b), and the deployed commit. Nothing was read for analysis or persisted, and the response holds no metrics (reviewed #165, above).
   - `200` `no_data`, `low_volume_hold`, `no_opportunity`, `data_ambiguity_hold`, or `stale_evidence_hold`: nothing was persisted. With the reviewed #165, these come only **after** the posture check passed, so for this non-synthetic account they show that the approval is in effect. The run then found too little or unsuitable evidence. Before the Step 8 uploads, `no_data` is expected, and it is enough to confirm the approval. Skip 6c/6d for these results: there is no candidate. Re-run later, once more events are uploaded, to get a candidate. Each re-run is Tina's own action again, with its own yes. (If the reviewed head still checks posture after these holds, they prove neither way; that is the stop case above.)
   - `403` or `409`: stop and ask Tina. A `409` (`improvement_transition_blocked` or `improvement_analysis_input_refused`) rolls the whole run back, so it persists nothing.

**What one admin run can write** (from the current #165 code, `runImprovementAnalysis` and `PostgresImprovementStore.recordAnalysisCandidateWithClient`; re-check on the release head). Everything below happens in one database transaction, under an account-scoped advisory lock. It touches only the caller's account, and only the 035 tables. Holds (`posture_hold`, `no_data`, and the other hold statuses) and `409` results write nothing. `posture_hold` also reads nothing for analysis (reviewed #165). A `candidate_created` or `candidate_existing` result can have written:

- the built-in `builtin.v1` row in `improvement_workflow_configs`, if the account does not have it yet;
- one **frozen** row in `improvement_evaluation_datasets`, with `data_posture = 'approved_deidentified'` and a `dataset_version` starting `analysis-v1.`;
- one row in `improvement_evaluation_receipts` that points at that dataset;
- one row in `improvement_workflow_configs` for the proposed configuration version;
- one row in `improvement_candidates` with status `evaluated`, pointing at that receipt.

The dataset, receipt, and candidate IDs are derived from the evidence. A `candidate_created` run on new evidence adds a new set of rows.

**`candidate_existing` has two causes, and one of them reuses an earlier run's rows.** `recordAnalysisCandidateWithClient` works in this order, inside the one transaction:

1. It takes the account and configuration locks, and re-checks for a safety signal.
2. It looks up the account's open (unexpired `evaluated` or `released`) candidates for the same proposed and baseline configuration.
3. **Adverse evidence check.** If this run's result is adverse (see the next paragraph), it marks earlier open, passing, analysis-generated candidates `rejected`.
4. **Equivalent-candidate return.** If one of those open candidates is an *equivalent* analysis-generated candidate (same problem, hypothesis, metric, rollback plan, posture, and result class, and the stored configuration matches the proposal), it returns that earlier candidate as `candidate_existing`. This happens **before** it inserts any dataset, receipt, configuration, or candidate, and before it adds `builtin.v1`. It happens **even when this run's planned dataset ID is different**, for example because new events arrived since the earlier run. In that case this run's planned dataset, receipt, and candidate are **never written**. The returned candidate keeps pointing at the **earlier** run's receipt and frozen dataset. (When the planned dataset ID is the same as the earlier one, the stored dataset must still match exactly, or the whole run rolls back with `409`.)
5. Only when there is no equivalent candidate does it insert the rows listed above. If those IDs already exist (a replay of unchanged evidence), `ON CONFLICT DO NOTHING` keeps the stored rows, and the run also reports `candidate_existing`.

So a `candidate_existing` result may have written nothing new at all, or only the step 3 rejections. Its candidate, receipt, and dataset may all be from an earlier run. 6d is built for that case: it follows the returned candidate's own receipt to its own dataset, whichever run wrote them. It does not prove that this run wrote anything.

**Adverse evidence also changes earlier candidates.** If a run actually evaluated the proposed configuration and the result is not releasable (any gate failed or regressed, or a safety signal was seen), it marks every **earlier, still-open, passing, analysis-generated** candidate for the same account, the same baseline configuration, and the same proposed configuration as `rejected`, and bumps its revision. "Still open" means status `evaluated` or `released` and not expired. A rejected candidate can no longer be released. This happens on `candidate_existing` too, not only on `candidate_created`: the rejections run **before** the equivalent-candidate return (step 3 above), so a run that writes no new dataset, receipt, or candidate can still reject earlier candidates. It never rejects the candidate it returns, because an equivalent candidate has the same, adverse, result class and only passing candidates are rejected. It affects only analysis-generated candidates, not manually created ones. This plan has not checked how a candidate that was already `released` and is then marked `rejected` affects a release that is active at the time. Before any re-run after a release exists, review that separately. On the first run, before any analysis candidate exists, there is nothing to reject.

4. **[TINA YES: prod DB read]** Confirm the stored posture with booleans only. Use the same session rules as 6.1: one `psql -X -v ON_ERROR_STOP=1 -f` run of one file (5.0c), never pasted into an interactive session, on a verified direct or session-pooled connection (Step 5.0), with standard input on the private terminal. The 6.4 file is P1–P4 (5.0c), then the two `\prompt` lines below, then the block below, in that order, unchanged. P1 is the connection-mode check (an unknown mode or a changed pid is a stop); P2 and P3 are 5.0a (including `auto_explain.log_min_duration` `absent` or `-1`) and 5.0b, in this same backend; `\prompt` for each value; bind parameters only (`\bind :target_account_id :candidate_id`, never `:'name'`); and a backend guard (5.0c) right before each of 6c and 6d. Enter the candidate ID from step 3 at its `\prompt` as well. The run passed only if it printed `6.4 complete on backend …` and exited with status 0; a `STOP:` line, `connection to server was lost`, any other error, or a psql-reported reconnect is a stop (5.0c).

```sql
\prompt 'Target account ID (answer is not saved in history): ' target_account_id
\prompt 'Candidate ID from this run (answer is not saved in history): ' candidate_id
```

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

-- Backend guard (5.0c) before 6c.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
\quit
\endif

-- 6c. Did the approved account persist an approved_deidentified analysis dataset? One boolean.
--     $1 = target_account_id, sent as a bind parameter.
SELECT EXISTS (
  SELECT 1 FROM public.improvement_evaluation_datasets dataset
  WHERE dataset.account_id::text = $1::text
    AND dataset.synthetic = false
    AND dataset.data_posture = 'approved_deidentified'
    AND dataset.status = 'frozen'
    AND dataset.dataset_version LIKE 'analysis-v1.%'
) AS approved_analysis_dataset_persisted
\bind :target_account_id
\g

-- Backend guard (5.0c) before 6d.
SELECT pg_backend_pid() = :checked_pid AS same_backend
\gset
\if :same_backend
\else
\echo STOP: not the backend that 5.0a checked. Nothing more is sent. Start again from 5.0 in a new session.
\quit
\endif

-- 6d. Does THIS run's candidate exist exactly once, in the intended account, and join through its
--     receipt to a frozen approved_deidentified analysis dataset in that account? One boolean.
--     $1 = target_account_id, $2 = candidate_id, both sent as bind parameters.
SELECT COUNT(*) = 1
       AND COALESCE(bool_and(candidate.account_id::text = $1::text
                             AND candidate.synthetic = false
                             AND receipt.receipt_id IS NOT NULL
                             AND dataset.dataset_id IS NOT NULL
                             AND dataset.synthetic = false
                             AND dataset.data_posture = 'approved_deidentified'
                             AND dataset.status = 'frozen'
                             AND dataset.dataset_version LIKE 'analysis-v1.%'), false)
       AS run_candidate_traces_to_approved_dataset
FROM public.improvement_candidates candidate
LEFT JOIN public.improvement_evaluation_receipts receipt
  ON receipt.account_id = candidate.account_id
 AND receipt.receipt_id = candidate.evaluation_receipt_id
LEFT JOIN public.improvement_evaluation_datasets dataset
  ON dataset.account_id = receipt.account_id
 AND dataset.dataset_id = receipt.dataset_id
WHERE candidate.candidate_id::text = lower(btrim($2::text))
\bind :target_account_id :candidate_id
\g

ROLLBACK;
\echo 6.4 complete on backend :checked_pid
```

The run must print `6.4 complete on backend …`, and both must be `true`. If either is `false`, stop and ask Tina.

- 6d checks the candidate that this run returned, whether it was `candidate_created` or `candidate_existing`. For `candidate_existing`, the returned candidate may be an earlier equivalent one. It still joins through its own receipt to its own frozen analysis dataset, which may be an earlier run's dataset and receipt ("What one admin run can write"). That is expected. 6c can likewise be `true` because of an earlier run's dataset.
- 6d does not filter by account in `WHERE`. So a candidate ID that exists in another account, or exists more than once, gives `false`.
- 6d does not look at other accounts' historical datasets. Those are not evidence about this run, and a global absence check would also miss writes to synthetic accounts.
- A mistyped or empty candidate ID matches no row and gives `false`.

## Step 7 — Provision The Membership In The Established Target, Only If Step 5 Found None [TINA YES: prod DB write]

This step is needed only if a Step 5 run returned zero rows in 5e. That zero-row 5e result is the only way into this step. A device `403` is not enough on its own, because it can also mean `insufficient_role` (Step 8). Any insert into `caseproof_account_memberships` or `caseproof_accounts` is a production database write.

**Keep the target fixed.** Zero memberships for this `sub` does not mean the intended account is missing. The account's provisioning record (5.0) may name an account that already exists in production. Before any SQL is drafted, Tina establishes the target account from that independent record. The target then stays the same through provisioning and the 5f re-check. It is never replaced by whatever ID the write produces.

Pick the path from the target record, not from 5e:

1. **The target account exists (the default).** The provisioning record names an existing account **and its expected `kind`** (one of `va_clinic`, `doctor_office`, `dental_lab`, `platform_admin`), both independently of the database. If the record does not state the kind, stop. The reviewed change is **membership-only**: one `caseproof_account_memberships` row for this `sub` in that account. It creates no account. Nothing in this step reads or prints the account ID from the database. The record supplies it, and 5f checks it.
2. **A new account is intended.** Take this path only if Tina separately confirms, in writing, that a **new** production account is intended, and that no existing account is the target. That confirmation is part of this step's **[TINA YES: prod DB write]**, and it is recorded in the change record. Only then may the change create an account and its membership. The new account ID, recorded in the reviewed change record, becomes the target from then on.

If the target record is missing, or it is unclear whether the target account exists, stop. Do not create an account to make 5f pass. A new account would make 5f `true` against its own ID while the intended account stays without a member. Uploads would then go to a duplicate account.

No application route or admin script in this repository creates production accounts or memberships:

- The `/v1/caseproof/account-scopes` routes are read-only.
- `scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs` inserts only `demo`/`test` synthetic rows into an isolated synthetic rehearsal database. It must not be pointed at production.
- Application routes do write memberships, but only synthetic `demo` ones for the signed-in actor (`caseProofPostgresSyntheticTrialWorkspaceStore.ts` and `caseProofPostgresSyntheticVisionObservationStore.ts`). Each takes a transaction-scoped advisory lock on the actor's `sub` first. Such a membership counts in 5e like any other, which is why the reviewed write below takes the same lock.

A reviewed one-off SQL change has to be drafted, reviewed, and approved separately. It must:

- state which path it is (1, membership-only in the existing target; or 2, new account after separate confirmation);
- run inside a single transaction at `READ COMMITTED` (the default; not `REPEATABLE READ` or `SERIALIZABLE`, so each statement after a lock wait sees what the other writer committed), after a backup or snapshot is confirmed. It sets `SET LOCAL lock_timeout` and `SET LOCAL statement_timeout` to a few seconds, so a lock wait ends as a stop (roll back, do not retry) and does not hold up production writers. Keep the transaction short: the locks below make other membership writes wait until it ends;
- satisfy migration 018:
  - path 1: the target account has the expected `kind` from the provisioning record, and is `environment = 'production'`, `synthetic = false`, `status = 'active'`, and not deleted. If it is not, stop. Changing the account is outside this step;
  - path 2 only: account `kind` is one of `va_clinic`, `doctor_office`, `dental_lab`, `platform_admin`; `environment = 'production'`, `synthetic = false`, `status = 'active'`; and `display_name` passes 018's exact check, `length(btrim(display_name)) BETWEEN 1 AND 160`. That is the length **after `btrim`**, not the raw length: a spaces-only name has raw length 1 or more but trimmed length 0, and it fails the database check. The reviewed SQL applies this exact expression to the proposed name in the guard of the same statement that inserts the account, so the check constraint can never be the thing that rejects it;
  - the membership FK on `(account_id, account_kind, synthetic)` matches the target account. The inserted `account_kind` is the bound expected kind, the same parameter that the row lock in item 4 compares, so the inserted FK value and the locked row agree;
- name every application table it reads, locks, or writes as `public.<table>` (Step 5.0): `LOCK TABLE public.caseproof_account_memberships …`, the cross-account re-check `FROM public.caseproof_account_memberships`, the target row lock `FROM public.caseproof_accounts … FOR SHARE`, `INSERT INTO public.caseproof_account_memberships`, and, on path 2, `INSERT INTO public.caseproof_accounts`. These are the same relations that 5a, 5b, 5e, and 5f check. The drain check matches `pg_locks.relation` against `'public.caseproof_accounts'::regclass` and `'public.caseproof_account_memberships'::regclass`. An unqualified name, or a `SET search_path`, is a review failure: under another schema earlier on `search_path`, the locks and inserts could land on a same-named object while the production tables stay unlocked and unchanged;
- set `user_id` to the exact OIDC `sub` value;
- send the OIDC `sub` and every account ID only as **bind parameters** (`$1`, `$2`, … with `\bind :name` and `\g` in psql 16 or later, or a separately reviewed `pg` script with `$1` parameters), never as literals in the SQL text and never with `:'name'` substitution, comparing and casting so that a mistyped value cannot raise a cast error that quotes it (Step 5.0);
- run only after a fresh connection-mode check, then a fresh 5.0a and 5.0b check, in the same backend: one noninteractive `psql -X -v ON_ERROR_STOP=1 -f` run of the reviewed file on a verified direct or session-pooled connection (Step 5.0), never pasted into an interactive session, with standard input on the private terminal (5.0c). The reviewed file starts with P1–P4 (5.0c) unchanged and takes every identifier with `\prompt`. It puts the 5.0c backend guard immediately before **every** statement that carries the `sub` or an account ID (the subject lock, the cross-account re-check, the target row lock, each guarded insert) and before `COMMIT`, so a lost or changed backend ends the run before the next such statement and nothing is committed. An unknown mode or a changed pid is a stop, with 5.0a's `auto_explain.log_min_duration` row `absent` or `-1`. The run counts only if it printed the file's final `… complete on backend …` line and exited with status 0; any `STOP:` line, `connection to server was lost`, other error, or psql-reported reconnect is a stop (roll back, do not retry, and re-run Step 5 in a fresh session). A write is a statement that `log_statement = mod` logs, so for the write, 5.0a's `log_statement` row is stricter: `none` or `ddl`, or else `log_parameter_max_length` must be `0`. Otherwise the log holds the `INSERT` with a `parameters:` line that carries the values;
- **exclude every concurrent membership writer for this subject, then re-check across all accounts under that protection.** Migration 037, on `bd83734` and on `origin/main`, makes active memberships unique only **within one account** (`(account_id, user_id)`). Nothing in the schema stops one `sub` from having active memberships in two accounts. Two writers that each see zero memberships for the same `sub` can insert into different accounts and both commit; no unique index and no `ON CONFLICT` catches it. Step 5 would then find more than one row after the production write, and improvement requests would return `403`. So, in this order, before any check or insert:
  1. **Subject lock.** `SELECT pg_advisory_xact_lock(hashtext($1::text))`, with the `sub` as the bind parameter. This is exactly the single-key form that every application membership writer on both revisions takes for the signed-in actor before it reads or writes memberships: `createForActor`, `acceptInvitationForActor`, and the other actor-scoped transactions in `sync-backend/src/platform/caseProofPostgresSyntheticTrialWorkspaceStore.ts`, and `prepareForActor` in `caseProofPostgresSyntheticVisionObservationStore.ts`. Those writers create synthetic `demo` memberships, which count in 5e like any other active membership. A different key (the two-argument form, another hash, or a hash of anything other than the exact `sub` text) would not exclude them. The lock is transaction-scoped; it ends at `COMMIT` or `ROLLBACK`. `pg_locks` shows only the 32-bit hash, which the application already exposes for every actor;
  2. **Table lock.** Then `LOCK TABLE public.caseproof_account_memberships IN SHARE ROW EXCLUSIVE MODE`. Ad hoc SQL, another reviewed change, or a future writer does not have to take the subject lock. This mode conflicts with itself and with the `ROW EXCLUSIVE` lock that every `INSERT`, `UPDATE`, and `DELETE` on the table takes, so no other membership write can run until this transaction ends. It does not block `SELECT`, so the server's membership reads continue. Take it **after** the subject lock, the same order the application uses (subject lock, then row writes), so the two cannot deadlock;
  3. **Cross-account re-check.** Only after both locks, count active, not-deleted memberships for this `sub` in **every** account: no `kind`, `environment`, or `synthetic` filter, and not limited to rows that join to an active account, so it is a superset of 5e. If the count is not zero, the guarded insert below inserts nothing (`INSERT 0 0`), which is a stop. The count comes from a statement that starts after the locks are held, so under `READ COMMITTED` it sees every membership committed before them, and no new one can commit until this transaction ends;
  4. **Target account row lock (path 1).** In the same transaction, lock the target account row `FOR SHARE`, selecting it by the bound account ID, **the bound expected `kind`** (from the provisioning record, as its own bind parameter, compared as `account.kind = $n::text`), **and** the path 1 conditions (`environment = 'production'`, `synthetic = false`, `status = 'active'`, `deleted_at IS NULL`), and return only a count, never the row or its ID. The `kind` comparison is required: on both revisions, migration 018 lets an active production account change `kind`, for example from `va_clinic` to `doctor_office`, while it still satisfies every other condition listed here (checked locally on PostgreSQL 16 with a synthetic account: after a committed `va_clinic` → `doctor_office` change, the lock query without the `kind` comparison counted `1`, and with the bound expected kind `va_clinic` it counted `0`). The lock is held through `COMMIT`. If the count is not `1`, insert nothing and stop. On both revisions, migration 018's membership FK references the account by `(id, kind, synthetic)`. Without this lock, another transaction could delete the account, or change its `kind` or `synthetic`, after the guard sees it and before PostgreSQL checks the FK. The insert would then fail with an FK error whose `DETAIL` holds the production account ID. `FOR SHARE` makes that concurrent `UPDATE` or `DELETE` wait until this transaction ends. Under `READ COMMITTED`, if the row was changed while the lock was awaited, PostgreSQL re-evaluates the conditions on the new row version, so a changed account gives count `0`, not a lock on a row that no longer qualifies. Path 2 needs no row lock: the account it creates in the same transaction is invisible to every other session until `COMMIT`;
- **run inside an enforced account-change window for the target account.** The `FOR SHARE` lock protects the membership insert, but it does not keep a competing account change from logging the account ID. A `kind` or `synthetic` change, or a hard `DELETE`, of the target account that arrives while the reviewed write holds the lock waits, resumes after `COMMIT`, and then fails on the new membership's FK (`ON UPDATE RESTRICT`, `ON DELETE RESTRICT`). Its error `DETAIL` holds the production account ID, in the **competing** session's server log line. Checking that no account change is *scheduled* does not exclude a writer that is already running or an ad hoc one. No application code mutates a production account on either revision (the only application `INSERT` and `UPDATE` statements on `caseproof_accounts` are for synthetic `demo` accounts), so the competing writers are outside the application: ad hoc SQL, another change, or a migration. The reviewed change must define a window that enforces all of these, and its change record names each control, who applies and lifts it, and how its effect is verified:
  - **No new mutations.** For the whole window, from before the drain check until the write has committed or rolled back, a technical control stops every path other than the reviewed write session that could `UPDATE` or `DELETE` the target `caseproof_accounts` row or write `caseproof_account_memberships`. A schedule, an announcement, or a "nothing scheduled" note is not a control. The control must stop a competing writer **before** that writer's statement is parsed or reaches the account row. A refusal after parsing (for example a permission error) logs the refused statement's text under `log_min_error_statement`, and an ad hoc statement can carry the account ID as a literal. If no control with these properties can be shown for this database, the write is not approved;
  - **Drain existing mutations.** After the control is in place and before the subject lock, a read-only check in the write session shows that no other session holds or waits for any lock on `caseproof_accounts` or `caseproof_account_memberships`. It returns counts only (from `pg_locks` joined to `pg_stat_activity`, filtered to `pid <> pg_backend_pid()`), never query text, user names, or client addresses. The change record also shows why that check covers every session the control does not stop. A non-zero count is a stop: let it clear with the control still in place and re-check, or end the window without writing;
  - **Lift only at the end.** The control is lifted only after the write has committed or rolled back. After that, any `kind` or `synthetic` change or hard `DELETE` of the account fails on the FK like it does for every account that has a member, so later account changes need their own reviewed plan;
- **never let a constraint error carry the values.** The settings above do not cover this. When a constraint fails, PostgreSQL builds the error's `DETAIL` from the row itself, not from the bind parameters, so bind parameters and `log_parameter_max_length_on_error = 0` do not suppress it, and the server logs it with the `ERROR` (`log_min_messages` and `log_min_error_statement` default to logging errors). Three failure paths apply to this write:
  - **Duplicate key.** On `bd83734` and on `origin/main`, migration 037 creates the unique index `caseproof_account_memberships_account_user_active_idx` on `(account_id, user_id)` for active, not-deleted memberships. A plain `INSERT` that meets an existing membership fails with `duplicate key value violates unique constraint`, and its `DETAIL` is `Key (account_id, user_id)=(…, …) already exists.`, which holds both the account ID and the OIDC `sub`;
  - **Foreign key.** A target mismatch on the membership FK `(account_id, account_kind, synthetic)`, or a target account deleted or changed by a concurrent transaction, gives a `DETAIL` of `Key (…)=(…) is not present in table "caseproof_accounts".`, which holds the account ID;
  - **Check or not-null constraint.** A failing check on the membership or account row (for example 018's `length(user_id) BETWEEN 1 AND 160`, the `role` list, or, on path 2, `length(btrim(display_name)) BETWEEN 1 AND 160`), or a `NULL` in a `NOT NULL` column, gives `DETAIL: Failing row contains (…)`, which holds the whole row, including `user_id`, `account_id`, and, for an account row, the proposed `display_name`.

  So the separately reviewed write must handle each of these without raising it: after the locks above, a single `INSERT … SELECT … WHERE` that inserts only when the locked target account row passes the 018 conditions and the cross-account count for this `sub` is zero (with `ON CONFLICT DO NOTHING` kept as a second guard), with `role`, `status`, and the other non-identifier values fixed in the reviewed SQL, the bound `sub` guarded in the same `WHERE` by 018's `user_id` test (not `NULL`, length 1 to 160), and, on path 2, the bound `display_name` guarded in the account insert's `WHERE` by 018's exact `length(btrim(display_name)) BETWEEN 1 AND 160` test, so no check or not-null constraint can fail. It reports only row counts (`INSERT 0 1` or `INSERT 0 0`). `INSERT 0 0` is a stop: roll back, do not retry, and re-run Step 5 in a fresh session. Do not rely on `log_error_verbosity = terse` or on any other server setting to hide `DETAIL`; changing them is outside this runbook;
- **have log-safety and race evidence before it is approved.** The reviewer runs the exact reviewed SQL against a disposable synthetic Postgres (synthetic `sub`, account, and display-name values only, never production values) with error logging on, `log_lock_waits = on`, and a `log_line_prefix` that includes the process ID, so each log line can be tied to its session. The evidence is recorded in the change record. Without it the write is not approved.
  - **Single-session paths.** Force each in turn: an existing active membership for the same `(account_id, user_id)`; an existing active membership for the same `sub` in a **different** account, including a synthetic `demo` one; a mismatched `account_kind` or `synthetic`; a target account that is not `active`, or is deleted (each fixture itself valid under 018, for example `status = 'inactive'` with `deleted_at` set for a deleted one); an empty `sub` and a 161-character `sub`; and, on path 2, a **spaces-only** display name (for example three spaces) and a name whose trimmed length is 161. Each must end with `INSERT 0 0` and no `ERROR`;
  - **Two sessions, same `sub`, different accounts.** Session A and session B each run the reviewed write for the same synthetic `sub`, each targeting a different synthetic account, interleaved so that each would have seen zero memberships (for example, pause each after `BEGIN` and start both before either commits). Expected: the second session waits on the subject lock until the first commits, then its re-check finds one membership and it reports `INSERT 0 0`. Afterwards there is exactly one active membership for the `sub` across all accounts, and neither session logged an `ERROR`;
  - **Two sessions, application-style writer.** Session B takes `pg_advisory_xact_lock(hashtext(<synthetic sub>))` the way the application does and inserts a synthetic `demo` membership for the same `sub`, holding its transaction open. Session A, the reviewed write, waits; after B commits, A reports `INSERT 0 0`. Repeat with B inserting into a different account **without** the subject lock: A waits on the table lock and, after B commits, reports `INSERT 0 0`;
  - **Valid account mutations only (applies to both orders and to the acceptance test).** Every session B change must itself satisfy migration 018's account checks, so that the only constraint it can meet is the membership FK. On `bd83734` and on `origin/main`, 018 forbids `synthetic = true` with `environment = 'production'` (`caseproof_accounts_synthetic_environment`) and forbids a non-null `deleted_at` while `status = 'active'` (`caseproof_accounts_active_deleted`). A single-column `SET synthetic = true` or `SET deleted_at = …` therefore fails 018's own check before any FK is involved, and logs `DETAIL: Failing row contains (…)`, which holds the account ID **and the display name**. That line would also invalidate the log check below. So B uses exactly these statements, each addressing the account by its bound ID:
    - **`synthetic` change:** `SET synthetic = true, environment = 'test'` together (018 allows `synthetic = true` only with `environment` `demo` or `test`);
    - **soft delete:** `SET status = 'inactive', deleted_at = now()` together (018 allows `deleted_at` only when `status` is not `active`);
    - **`status` change:** `SET status = 'inactive'` alone (`deleted_at` stays `NULL`, which 018 allows);
    - **`kind` change:** `SET kind = 'doctor_office'` alone, from `va_clinic` (both are allowed kinds for a non-synthetic production account; never `demo`, which 018 ties to `synthetic = true`);
    - **hard delete:** `DELETE` by ID.

    Use a **fresh** synthetic fixture (a new account, and for Order 2 and the acceptance test a new session A write) for each mutation, so one mutation's committed state never decides the next one's outcome. A B line with `violates check constraint` or `Failing row contains` invalidates that run: fix the mutation and repeat it on a new fixture. (Checked locally on PostgreSQL 16 with migration 018 of `origin/main` and synthetic values: the two single-column updates each failed a 018 check with a `Failing row contains (…)` line holding the synthetic display name; the paired updates passed 018; against an account with a member, the paired `synthetic` change, the `kind` change, and the hard `DELETE` each failed only on `caseproof_account_memberships_account_fk`, and the paired soft delete and the `status` change succeeded.)
  - **Two sessions, concurrent account change or deletion, without the window control (negative control).** Order 1: session B soft-deletes the target account (the paired update above), or changes its `status`, or changes `synthetic` (the paired update above), and commits before session A takes its row lock. A's row-lock count is `0`, and A inserts nothing, with no `ERROR`. Run Order 1 once more with the specific `kind` transition: the synthetic target is an active, non-synthetic `production` account of kind `va_clinic`, the change record's expected kind is `va_clinic`, and B changes it to `doctor_office` (still active, production, non-synthetic) and commits before A's row lock. A's row-lock count must be `0` and A must report `INSERT 0 0` with no `ERROR`; a count of `1` means the lock query does not compare the bound expected kind, which is a stop. Order 2: session A holds the `FOR SHARE` row lock, and session B runs the same changes (the same valid statements, plus the `kind` change), and separately a hard `DELETE`, each against its own fresh fixture. B waits (the `log_lock_waits` line shows it) until A commits. A reports `INSERT 0 1` with no FK error. After A commits, B's `status` change or paired soft delete goes through, but B's hard `DELETE` fails under the FK's `ON DELETE RESTRICT`, and the `kind` change or paired `synthetic` change fails under `ON UPDATE RESTRICT`. **B's** error is then `violates foreign key constraint "caseproof_account_memberships_account_fk"`, and its `DETAIL` (`Key (id, kind, synthetic)=(…) is still referenced …`) holds the account ID. No B line may show `violates check constraint`; if one does, the mutation was not valid and the run does not count. This run is the negative control: it shows why the enforced account-change window (above) is required, and it shows that the log check below would catch such a line. It is not the acceptance test;
  - **Two sessions, concurrent account change or deletion, with the window control in place (acceptance test).** Apply the reviewed window control to the synthetic cluster the same way it will be applied in production. Session B, outside the reviewed write session, attempts each Order 2 change, using the same valid statements (paired soft delete, `status` change, `kind` change, paired `synthetic` change, and a hard `DELETE`), each against its own fresh fixture, both while A holds its row lock and before A starts. Expected: every B attempt is stopped by the control **before** its statement reaches the account row or the FK: B never waits on A's row lock (no `log_lock_waits` line for B), no B change commits, and B gets no FK error and no check-constraint error. A reports `INSERT 0 1` with no `ERROR`. The drain check reports zero before A's subject lock. Afterwards the log search below finds no synthetic `sub`, account ID, or display name on any line from **either** session;
  - **Lock timeout.** Hold the subject lock or the table lock in session B past A's `lock_timeout`. A ends with a lock-timeout error, which is a stop. The session stops at the first error (for example psql's `ON_ERROR_STOP`), so nothing after it runs. Confirm that A's log lines hold only the placeholder statement text and no values;
  - **Log check.** After all runs, search the whole server log for every synthetic `sub`, account ID, and display name used. None may appear on any line from a reviewed-write session (A, or both sessions in the different-accounts test), and none may appear on any line from either session in the window-controlled acceptance test. The only allowed hit is the account ID in session B's FK `DETAIL` in the negative-control run, and it must be found there; if it is not, the log search is not working, and the evidence does not count. No synthetic display name may appear on any line from any session: the FK `DETAIL` holds only the ID, kind, and `synthetic` flag, so a display-name hit means some statement failed a check constraint (`Failing row contains`), and that run does not count.

  This design was checked on a disposable local PostgreSQL 16 cluster built from migrations 018 and 037 of `origin/main`, with synthetic values only. Without the locks, two overlapping writers for the same `sub` in two different accounts both inserted, leaving two active memberships. With the subject lock and the table lock, the second writer waited and reported `INSERT 0 0`, leaving one. With A holding `FOR SHARE`, a concurrent hard `DELETE` of the account waited until A committed (A: `INSERT 0 1`, no `ERROR`), then failed with a `DETAIL` in B's log line that held the account ID. An account made `inactive` before A's row lock gave count `0` and `INSERT 0 0`. A lock timeout left only placeholder statement text in the log. A spaces-only `display_name` failed 018's check with `DETAIL: Failing row contains (…)`, which held the account ID and the name. These are not a substitute for the reviewer's run of the exact reviewed SQL. No account-change window control was designed or checked while this plan was written; the reviewed change supplies it, and its acceptance test above is required;
- set the membership role to `viewer` or higher (`owner` or `admin` if the admin routes are wanted);
- leave the user with exactly one active membership across all accounts. The locks and the cross-account re-check above are what enforce this, not migration 037. The application writers listed above check only their own `demo` scope, so where those features are enabled they can still add a `demo` membership for this `sub` **after** the write commits. The Step 5 re-run catches that as more than one row, which is a stop;
- path 1: use the target account ID from the provisioning record. Path 2: record the new account ID in the reviewed change record. Both records stay private. That record is the independent source for `target_account_id` in Step 5.

This runbook deliberately contains no ready-to-run `INSERT`. After the write, re-run Step 5 in a fresh session: one `psql -X -v ON_ERROR_STOP=1 -f` run of the Step 5 file (5.0c) on a verified direct or session-pooled connection (Step 5.0), with its connection-mode check (P1), its 5.0a and 5.0b checks (`auto_explain.log_min_duration` `absent` or `-1` included), its backend guards, and bind parameters only. It is read-only, and it needs its own fresh **[TINA YES: prod DB read]**. Enter the same established target in 5.1. 5e must show one row, and 5f must be `true`.

## Step 8 — Upload From The Device (Tina Action)

Prerequisites, all three required before the **first** upload tap:

1. **#165 deployed, and the flag-on rollout finished.** The production backend is the reviewed release head that includes #165, `RELEASE_HEAD_SHA_PLACEHOLDER` (the reviewed #165 head plus the capture-age-cap follow-up, pinned as `PR165_REVIEWED_SHA_PLACEHOLDER`), deployed with the flag off in Step 3, checked in Step 4, redeployed with the flag on in Step 4A, and checked by a **completed Step 4B**: the Step 4A deploy event showed the rollout complete across the fleet, and only then did the probes show `/health` `200` with `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER` and config `401`. The backend is **not** `bd83734`. That recorded Step 4B `pass` is required before the first tap, **in addition to** the per-session SHA check below. The SHA check cannot replace it: Step 3 and Step 4A deploy the same SHA, so `/health` shows the same `buildCommit` whether or not the flag-on rollout finished. A Rollback since that Step 4B ends it: a new Step 4A and a new completed Step 4B come first. Right before the first tap of each upload session, run the exact `/health` pre-check command (`-q` first, no redirect followed, "Pre-Checks"). It must show `200`, `ok: true`, and `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`. Any other `buildCommit` (`bd83734…` included), or any other result, is a stop. Why: only the #165 server accepts events 90 days old or more, stores them with receipt-anchored expiry, applies the 180-day cap per item, and writes replay keys. If collection or upload is turned on against `bd83734`, every batch that holds an event 90 days old or more fails whole with `400`, and it fails the same way on every retry. The queue then cannot drain, and build 617 deletes those events on the phone once they are 90 days old (build 619 keeps them; Step 8.0).
2. **Fresh Step 5 inside a membership-stability window, or the uploads stay blocked.** The latest Step 5 result is not enough by itself, even if it showed exactly one 5e row and `5f intended_production_account = true`. At `b0ecb393` (and on the release head that carries it), the upload route looks up the subject's one active membership again on **each request**. If the same `sub` is moved from the intended account to another account after that Step 5 run, Step 8.0 can still pass (it checks the device subject, not the account), and a tap can return `202` after writing to the new account. The receipt holds only counts, so it does not show which account was written. The same gap applies to the Step 6.4 analysis POST. So, immediately before the first tap of each upload session, and immediately before each 6.4 POST, Tina runs a fresh Step 5 (its own **[TINA YES: prod DB read]**) that still shows one 5e row for the same established target and `5f = true`. That fresh check counts only if an **enforced account-change window** of the same kind as Step 7 — a named technical control that stops every other account or membership mutation for this subject before it is parsed — is already in effect when that Step 5 runs and remains in effect until the final tap's `/v1/improvement/config` fetch and **all** batch POSTs that tap started have finished, or until the 6.4 POST has returned. The tap only starts the upload: that config fetch and each batch POST resolve membership separately, and a looping build can send more than one batch after one tap. If a connection drops and it is unknown whether those requests have finished, do not lift the window until it is confirmed that no request from that tap is still in flight. A note that no change is scheduled does not count. If that window cannot be put in place and kept in effect for the interval, do not tap Upload and do not send the 6.4 POST: those writes stay blocked pending a reviewed server-side check that the request will use the expected account. This docs-only runbook does not add that server check.
3. Step 8.0 below passed: backend-verified evidence shows that the device's current sign-in session is the same user as the Step 5 `sub`.

Without all three, do not tap Upload. Leave the queue untouched.

### 8.0 Device Session Matches The Step 5 Subject (Before The First Tap)

**Installed build, recorded first.** Tina records whether the installed build is **617** or **619**: the date and the build number only, no other values. Build 619 is the Build iOS IPA run #619 on commit `7672e4ea` (draft #168, branch `eddie/hotfix-617-no-prune`). Against build 617 (head `2c8a0b14`) it changes only `ImprovementEventOutbox.swift` and its test: it makes the 90-day device prune a no-op. So the other build 617 statements in this runbook (session evidence below, upload messages, re-sign-in) also hold for 619. The upload deadline and the device aging rules in Step 8.1 depend on this record:

- **Build 617:** `ImprovementEventOutbox.pruneExpiredEvents` still deletes every queued event whose `occurredAt` is 90 days old or more, including on each upload tap before the batch is reserved, so the backlog is already aging out on the phone. The upload is **urgent** on 617; the 619 and #162 dates below do not apply to it.
- **Build 619:** the device prune is a no-op, so queued events no longer expire on the device because of age; turning off Collection still clears the queue. **February 16, 2027** is the hard deadline (the oldest queued events reach the server's 180-day cap around then). Upload target, with margin: **February 9, 2027**. (A reviewed #162 build, which this step does not cover, has its own limit: it stops sending an event at 179 days, around February 15, 2027, and keeps it unsent; the same February 9 margin target applies. Step 8.1.)
- Any other answer, or a build that cannot be confirmed: ask Tina. This runbook covers only 617 and 619.

**Why this comes first.** Step 5 checks the `sub` that Tina typed. The upload uses the `sub` in the **device's** token. On `bd83734`, on `main`, and on the release branch, the server takes the account from that token user's one active membership. So if the iPhone is signed in as a different user who has one active membership, the upload succeeds and lands in **that user's** account. No `403` occurs, so the `403` diagnosis below would never run. The match must be shown before any tap.

**What counts as evidence.** Only existing, backend-verified evidence from the device's current sign-in session counts. In build 617 (head `2c8a0b14`; `Sources/` unchanged on `main`), both pieces come from `verifyOIDCSessionWithBackend()`, which calls the backend's `/v1/me` with the device's token:

- **Role:** the message "Microsoft Entra sign-in verified by the backend as *role*" from that sign-in, where *role* is `viewer`, `operator`, or `admin`.
- **Subject:** the backend-returned user ID (the `OIDC_USER_ID_CLAIM` value, `sub`). The app saves it as the "Local account label" (`accountIdentifier`). Tina compares it privately, on her own screen, with the `sub` she entered in Step 5.1. She does not screenshot, copy, share, or read it aloud. She records only `match` or `no match`.

**What build 617 actually shows (verified read-only in iOS source).** The evidence above may not be visible on a device that is already signed in:

- The role message is temporary view state (`@State statusMessage` in `WebCDLSyncSettingsView.swift`). It is set only when sign-in completes, and it is not saved. After the settings screen closes, it is gone.
- The "Local account label" field is shown only when the device has **no** refreshable Microsoft session. With a refreshable session, the Connection section shows "Microsoft sync session: Signed in" instead, and the label is not displayed.

So on a typical signed-in iPhone, build 617 is **expected not to show** this evidence.

**If either piece is unavailable, unclear, or does not match:**

- Do not tap Upload. Leave the queue untouched. Do not turn off Collection, and do not disconnect (see "Device Don'ts").
- Do **not** sign in again on the device to produce the evidence. A re-sign-in uploads a dashboard snapshot and changes sync settings before it shows anything ("Re-Signing In On The Device").
- If the subject does not match, stop. Step 5 checked a different user than the device.
- Step 8 stays blocked until Tina chooses a way to get the evidence. One way is a reviewed build that shows the backend-verified role and subject without uploading anything. That build is another worker's iOS scope and needs its own **[TINA YES: new build]**.

Record the date and `match`/`no match` (or `unavailable`). Record no values.

### 8.1 Upload Taps

**What each upload tap writes in production.** The upload yes ("Upload taps" in the checklist) covers all of this, for every tap. From #165 at `b0ecb39391e6b2bddcf546b63a4c03502e103c90` (`b0ecb393`; `routes/improvement.ts` and `PostgresImprovementStore.appendEvents`, including the single receipt-time capture-age clock; the two `improvement_events` and `improvement_daily_aggregates` deletes are also in `bd83734`, the replay-key writes are new with `042`, added at `3724de55`). Re-check on the release head (R3c pins both files):

- `GET /v1/improvement/config`: on the first call for the account, it inserts the built-in `builtin.v1` row into `improvement_workflow_configs`. If a release is being served, it can also record the contributor's canary assignment in `improvement_canary_assignments`. These writes are committed by the config request itself, **before** the batch is posted. They are **not** part of the batch transaction below, so a later `409`, `400`, `403`, or `5xx` on the batch does not undo them. After a failed tap, the `builtin.v1` row and any canary assignment the config fetch wrote stay in production.
- `POST /v1/improvement/events/batch`, when the batch passes validation (no `400`) and the scope check (no `403`), runs **one** database transaction, in this order. At #165 `b0ecb393` ("What The Code Does"; re-check on `PR165_REVIEWED_SHA_PLACEHOLDER`), `appendEvents` is the single capture-age authority, on one receipt-time clock read once per batch, and the route calls it for every such batch, including one whose events are **all** older than 180 days. (At `1712ebaf` the route skipped the store for such a batch; that is not the reviewed behavior.)
  1. **Delete** the caller's account's expired event rows: `improvement_events` where `expires_at` is at or before the transaction's start time. Only that one account. In the same statement, **carry forward** a replay key into `improvement_event_replay_keys` for each deleted row whose `occurredAt` day plus 13 months is later than `CURRENT_DATE` (account ID, account kind, `synthetic`, event ID, fingerprint, the row's `expires_at` as `raw_expires_at`, and the `occurredAt` day plus 13 months as `aggregate_expires_on`). `ON CONFLICT DO NOTHING`: a key that already exists, which is every key this release wrote at ingest, is left as it is. The carry-forward covers rows that an older server version stored without a key.
  2. **Delete** expired daily aggregates in **every** account: `improvement_daily_aggregates` where `expires_on` (aggregate day plus 13 months) is at or before today. There is no account filter. This can remove other accounts' rows, synthetic ones included.
  3. **Delete** the caller's account's expired replay keys: `improvement_event_replay_keys` rows of that one account where **both** `raw_expires_at` is at or before the transaction's start time **and** `aggregate_expires_on` is at or before today.
  4. For each event **older than 180 days** on that receipt-time clock: nothing is written and nothing is checked. It gets no replay key, no raw row, no daily aggregate, and no fingerprint check, and it is counted in the receipt's `duplicates`. For each other event, **claim its replay key first**: insert one `improvement_event_replay_keys` row (account ID, account kind, `synthetic`, event ID, event fingerprint, `raw_expires_at` = (the later of `occurredAt` and the transaction time) plus 90 days, the same value as the event's `expires_at`, `aggregate_expires_on` = the `occurredAt` day plus 13 months). If the key already exists with the same fingerprint, the event counts as `already received`, and nothing else is written for it, **even when its raw row has already expired and been deleted**. Otherwise, insert the event (a raw row already stored by an older server version, with the same fingerprint, also counts as `already received`; its key was just written).
  5. Add each newly inserted event to its account's daily aggregate for its `occurredAt` day (insert, or add to the existing count), **only if** that day plus 13 months is later than the database's `CURRENT_DATE`. No event that old is stored: it is far over the 180-day cap, so step 4 already skipped it. This condition is only a defensive guard.
  6. Commit. If any event **within the 180-day cap** has the same ID as a stored key or event but a different fingerprint, the whole transaction rolls back, **including all three deletes, the carried-forward keys, and the claimed keys**, and the device gets `409 improvement_event_replay_conflict`. The rollback covers only this batch transaction, not the config fetch's writes above. An over-cap event is not fingerprint-checked (step 4): one with the same ID as a stored key or event and a different fingerprint is counted in `duplicates` like any other age rejection and causes no `409`. If the batch has only over-cap events, the response is `202`, steps 1 to 3 commit, and the device clears those events after it verifies the receipt (`accepted` plus `duplicates` equals the batch size).
- All three deletes and the carry-forward run on every accepted batch, even one where every event is `already received`, and even one where every event is over the 180-day cap (`accepted: 0`, `duplicates` = the batch size). They remove only rows whose stored expiry has passed, which scheduled maintenance would delete within 15 minutes anyway. They run before the inserts, so they never remove an event or key that this batch writes.
- **A replay key outlives its event.** Each key claimed by an upload stays in production after its raw event row is deleted, until **both** its raw expiry (90 days after receipt, or after `occurredAt` if later) and its aggregate expiry (the `occurredAt` day plus 13 months) have passed. For the backlog (oldest events from about Aug 21, 2026), that is about 13 months after each event's day: about Sep 21, 2027 for the oldest. A key holds only the account and event IDs, the account kind, `synthetic`, the enum-only fingerprint, and the two expiry fields. The upload yes covers these keys and their retention. While any key of an account remains, its FK keeps that account from being deleted or changing its `kind` or `synthetic` (`ON UPDATE RESTRICT ON DELETE RESTRICT`).
- A `400` or `403` on the batch writes nothing **in the batch request**. The config fetch of the same tap may already have written (above). With the flag off (`404`), neither request writes anything.

On the iPhone, Tina opens **More > Improvement > Upload now**.

- Build 617 (head `2c8a0b14`) is unchanged from `main` in this path. Build 619 (`7672e4ea`) differs only in that its device prune is a no-op (Step 8.0). Each tap does three things. It fetches `/v1/improvement/config`. It reserves **one** batch of up to 100 events and posts it. It acknowledges, and so deletes, those events on the device only when the receipt matches the batch. The server limit is also 100 events per batch.
- About 4,425 queued events need about **45 taps**. Each successful tap shows `Upload complete: N accepted, M already received.` Keep tapping until it shows `No queued improvement events to upload.`
- If a tap fails, the reserved batch stays on the device and is re-sent on the next tap. The server de-duplicates by event ID.
- **Old events: what the server does.** With #165 and migrations 041 and 042 in place (Step 1B), the release head accepts behavior-only events up to 180 days old (the reviewed #165 head plus the capture-age-cap follow-up, pinned as `PR165_REVIEWED_SHA_PLACEHOLDER`). An old event no longer makes a whole batch fail with `400`. An otherwise valid event **older than 180 days** is rejected on its own, per item: it creates no raw row, no replay key, and no daily aggregate, and it is counted in the receipt's `duplicates`. So the device shows it as `already received`, and after the verified `202` receipt (`accepted` plus `duplicates` = the batch size) it clears it from the queue. That event is lost, and no later step can recover it. The batch still runs the retention deletes and replay-key carry-forward above, even when all its events are over the cap. Only three causes still do: a schema failure, an event more than 5 minutes in the future, or a schema-valid timestamp PostgreSQL cannot store (for example year `0000` or a UTC offset beyond `±15:59`; in the #165 revision under review, also a timestamp longer than the shared length bound). See "When a tap keeps failing" below. Each event in an accepted batch is stored on its own, and an event ID the server already has, with the same content, counts as `already received`. Each stored event is kept for **90 days from when the server receives it**, not 90 days from `occurredAt`. So the phone's backlog, with the oldest queued events from about Aug 21, 2026, is accepted and kept if it arrives before those events are more than 180 days old. **Upload deadline (by the Step 8.0 installed-build record), one limit per build:** **Build 617:** urgent. The device's own 90-day prune deletes queued events 90 days old or more on the phone, including on each upload tap before the batch is reserved (below); no date applies. **Build 619:** Tina's oldest queued events reach the server's 180-day cap around **February 16, 2027**; anything still on the phone must be uploaded before it reaches that age. After that date the oldest events are cleared without being stored, and each day after that clears another day's worth of the backlog. Treat the date as a hard limit, not a target. **Reviewed #162 build:** it stops sending an event at 179 days, around **February 15, 2027**, and keeps it on the phone unsent (below). **February 9, 2027** is the margin target for 619 and #162. Waiting for a new iOS build does not move any of these limits. (At `bd83734`, any event 90 days old or more made the server reject the whole batch with `400` before insertion, so none of that batch's events were stored and nothing from those attempts is on the server to recover. Without 041, the release head's insert fails for any batch with an event earlier than the database transaction timestamp, which is every backlog batch; only a batch whose events are all a few minutes ahead could pass. That is why the 1B.3 catalog post-check, not an upload result, proves 041.)
- **Old events: what analysis and the summary count.** The two use different windows ("What The Code Does"):
  - **Analysis snapshot (Step 6).** Current #165 selects every **retained** event of the account (`expires_at > statement_timestamp()`). So every accepted backlog event is in the snapshot for 90 days after it reaches the server, whatever its `occurredAt` (only events up to 180 days old are accepted). On Nov 23, 2026, the events from about Aug 21 to Aug 24 are outside the 90-day `occurredAt` window, but after upload they are still in the snapshot.
  - **What the snapshot's events can do.** Inclusion in the snapshot is not the last check. An old event can count only as baseline (`builtin.v1`) evidence. It can never count as canary evidence, because the served-release check compares both `occurred_at` and `received_at` with the release's stage start and the contributor's assignment. And the run stops with `stale_evidence_hold`, persisting nothing, when its newest counted `occurredAt` is more than 90 days old (the candidate would already be expired). So a snapshot that holds **only** old events gives `stale_evidence_hold`. A snapshot with recent events too counts the old ones as baseline runs, and the candidate expires 90 days after the newest event's day.
  - **Summary (`GET /v1/improvement/summary`).** It stays an `occurredAt` view: daily aggregates for the last 90 days and contributor counts from events whose `occurredAt` is in the last 90 days. On Nov 23, 2026 that window starts about Aug 25, so events from about Aug 21 to Aug 24 are stored and analyzed, but not in the summary totals. The window moves forward one day for each day the upload waits. Daily aggregates are written only for events whose `occurredAt` day plus 13 months is later than the upload day (step 4 above). For this backlog that is every event: the oldest, from about Aug 21, 2026, stay inside 13 months until about Sep 21, 2027. So after the upload, every accepted backlog event's enum-only count is in its day's aggregate, which is kept for 13 months, and the Aug 21–24 days are simply outside the summary's 90-day window. An event with an `occurredAt` more than 13 months before the upload day (before about Oct 23, 2025, for an upload on Nov 23, 2026) is not stored at all: it is older than 180 days, so it is rejected per item (counted in `duplicates`, no raw row, key, or aggregate). The store's 13-month aggregate rule never has to skip an event that came through the release head's upload route.
- **What Tina should expect: one larger first upload.** The whole backlog goes up on the first upload, about 4,425 events, in batches of 100. Later uploads hold only the events recorded since then, so they are small. With build 617 or 619, that first upload is about **45 taps**, as described above. With a build that loops batches (another worker's iOS draft, **[TINA YES: new build]**), it is **one** tap that runs about 45 batches in a row, so it takes noticeably longer than later uploads and ends with one combined result. A failure stops the run with the current batch kept on the phone, and the next tap resumes it.
- **What the device itself does with old events (verified read-only in iOS source). This decides whether the oldest events are sent at all.**
  - Build 617 has its own 90-day expiry on the phone. `ImprovementEventOutbox.pruneExpiredEvents` deletes every queued event whose `occurredAt` is 90 days old or more. It runs when the outbox loads at app launch, when an event is recorded, and on every upload tap before the batch is reserved. So with build 617, events more than 90 days old are deleted on the phone before they are sent, and the server's acceptance of old events cannot bring them back. On Nov 23, 2026, events from about Aug 21 are already more than 90 days old. Whether any of them are still queued depends on when the app last ran. Build 619 (`7672e4ea`, draft #168) makes this prune a no-op, so on 619 queued events no longer expire on the device because of age (turning off Collection still clears the queue), and the 180-day server cap is the limit on 619 (hard deadline February 16, 2027; margin target February 9, 2027; Step 8.0).
  - The iOS batched-upload draft #162 (branch `eddie/improvement-batched-upload`), as reviewed at `8687cef5` (`8687cef5313b0568a0efe1f2dc547dd900877829`), removes that device expiry and never deletes queued events for age. It uploads only events newer than 179 days (`clientMaximumAge` is 180 days minus a 1-day clock margin; `ImprovementEventOutbox.swift`, about line 1175, and `ImprovementUploadRun.swift`, about lines 135–137) and no more than 5 minutes in the future, one day inside the 180-day capture-age cap of #165 (matching head `cf3f1f8d`). It holds every other event on the phone unsent, and never deletes it for age. (At the earlier head `e15e50c1` it held back events more than 90 days old, to match `bd83734`; that is no longer the case.) **Effective upload deadline by build:** on a #162 build, the phone stops sending an event once it is 179 days old, so for the earliest possible event the deadline is about **February 15, 2027** (about 10 PM CST), and the event stays on the phone unsent. Build 619 has no client age window, so the server's 180-day cap decides (**February 16, 2027**). The **February 9, 2027** margin target covers 619 and #162. Build 617 has no date: its 90-day device prune makes the upload urgent (above). Either way, an event older than 180 days is never stored: #162 keeps it on the phone unsent, and a build that does send it gets it rejected per item and acknowledged by the release head, so that build clears it. Building and installing it is the iOS worker's scope and its own **[TINA YES: new build]**, not this runbook's.
  - So "the whole backlog on the first upload" holds only for a device build that keeps old events **and** sends them. Before relying on it, the iOS reviewer confirms that for the exact build being installed.
- The global rate limit defaults to 300 requests per minute, so normal tapping is fine.
- Instead of tapping, Tina can wait for a new build with batched upload, which is another worker's draft. **[TINA YES: new build]** See "one larger first upload" above for what that build changes.

What the device messages mean:

| Message | Server cause | Next step |
| --- | --- | --- |
| "Improvement upload is unavailable…" | `404` (flag off), `429`, or `5xx` | Run the Step 4B probe. If config is `404`, the flag is off. If it is `5xx`, check Step 5 or roll back. |
| "…could not verify one exact account scope…" | `403`. This is either `insufficient_role` or `exact_active_membership_required`. The device shows the same message for both. | First check the app role, then membership. See below. |
| "The upload result could not be verified. Queued events remain on this device." | **Cause and commit status unknown.** `uploadNow()` (the same on `bd83734`, in build 617, and on `origin/main`) returns this one message for many different outcomes, before and after the batch POST (list below). It does not say which one happened, or whether the server committed the batch. | See "When a tap keeps failing" below. |
| "…Sign in again before uploading." | `401` with a token | Stop tapping. A sign-in needs its own separate yes, because it uploads a dashboard snapshot and changes sync settings first ("Re-Signing In On The Device"). After any sign-in, redo Step 8.0 before the next tap. |

**When a tap keeps failing ("The upload result could not be verified…").** This message proves neither that the batch is invalid nor that the batch POST failed. Read-only in iOS source, `ImprovementEventUploadService.uploadNow()` and its error mapping (the same on `bd83734`, in build 617, and on `origin/main`) return it for all of these:

- **Before any batch POST:**
  - `GET /v1/improvement/config` answered, but the response is not a valid exact-scope config. No batch is reserved or posted in that tap.
  - a local error while reserving or encoding the batch on the device.
- **The batch POST was rejected or unreadable:**
  - `400` (`invalid_improvement_event_batch`): a schema failure, an event more than 5 minutes in the future, or a timestamp PostgreSQL cannot store (or, in the #165 revision under review, one longer than the shared length bound);
  - `409` replay conflict (only from an event within the 180-day cap; Step 8.1, item 6);
  - `413`;
  - a response the app cannot read.
- **After the server may have committed the batch:**
  - the `202` receipt does not match the batch's event count;
  - the local acknowledgement fails after the server accepted the batch.

So the same message can mean that nothing was sent, that the server rejected the batch, or that the server **stored** the batch and only the device did not record it. Some of these clear on a later tap: for example, a batch the server already stored is re-sent and counted as `already received`. Some do not. The message alone cannot tell them apart, and neither can repeating it.

What to do:

1. **One harmless check first: the device clock.** Check that the iPhone uses automatic date and time. If it does not, set it to automatic. Then wait at least as long as the clock was ahead (if unknown, wait a few hours) and tap once more. If that tap succeeds, continue. This tap is covered by the upload yes like any other.
2. **If the same message appears again, stop.** Record only `upload blocked: same message after clock check; cause and commit status unknown`, with the date, and no values. Do **not** record or treat the batch as invalid, rejected, or uncommitted. Nobody knows that yet.
3. **Preserve the queue.** Stop tapping. Leave the queue untouched. Do not turn off Collection, disconnect, reinstall, or delete app data (see "Device Don'ts").
4. **No queue repair without independent confirmation.** Before any change that drops, repairs, or re-sends queue content is proposed, the **specific** failure, and whether the server committed the batch, must be confirmed from evidence other than this message. Examples: the HTTP status codes of that tap's config and batch requests, read privately by Tina from the backend's request logs (status codes and paths only, no bodies, under its own yes); or a reviewed iOS build that reports the specific outcome without uploading anything (another worker's scope, **[TINA YES: new build]**). This runbook prescribes no queue repair, and no repair is reviewed on the strength of the message alone.

Nothing in production needs undoing in either case. A batch the server committed is the intended write, and a re-send of it counts as `already received`. A rejected batch wrote nothing in the batch request (the config fetch of the same tap may have written, above). This message is not the `5xx` case of Step 1B.4: do not run Step 1B.4 for it, and do not change server settings to make an upload pass.

**Diagnosing a `403`.** On `bd83734`, on `main`, and on the release branch, every improvement route runs the app-role check (`requireRole(config, "viewer")`, which returns `403 {"error":"insufficient_role"}`) before it looks up any membership. So a `403` can mean either cause:

1. **App role first, from existing device-session evidence only.** The web dashboard's `/v1/me` result checks only the browser's token. It does not show the role or subject of the iPhone's token, even for the same Microsoft account and API audience. Use only the evidence described in Step 8.0, from the device's **existing** sign-in session:
   - On this host, `/v1/me` accepts only `viewer`, `operator`, or `admin`. So a "verified by the backend as *role*" message with one of those roles means the device token's app role was `viewer` or higher when the device signed in. The improvement upload uses the same saved sign-in session.
   - The "Local account label" must still equal the Step 5 `sub`, compared privately (Step 8.0).
   - If the existing evidence shows a role error or a role other than those three, fix the Entra app-role assignment. That is not a membership problem, and Step 7 does not apply.
   - If the label and the Step 5 `sub` differ, stop. Step 5 checked a different user than the device.
   - **Do not sign in again on the device to diagnose the `403`.** A re-sign-in uploads a dashboard snapshot and changes sync settings before it shows the role ("Re-Signing In On The Device").
   - **If existing device-session evidence is not available, or does not reflect the current session**, leave the diagnosis **open**. Do not treat the role as confirmed, do not go to Step 7 on the strength of the `403`, and leave the queue untouched.
2. **Membership second.** Only after the device role and subject are confirmed from existing evidence, run Step 5 again (fresh **[TINA YES: prod DB read]**, the conditional "device `403`" box in the checklist). Go to Step 7 only if 5e returns zero rows. If 5e shows one row but 5f is `false`, stop (Step 5 "Expected").

### Re-Signing In On The Device (Only If Separately Chosen) [TINA YES: device re-sign-in]

This runbook does not use a device re-sign-in, either for Step 8.0 evidence or for `403` diagnosis. If Tina ever chooses one, it needs its own separate **[TINA YES: device re-sign-in]**, given before the sign-in starts. Before that yes, she must be told what a re-sign-in does in build 617 (verified read-only in iOS source). `completeOIDCSignIn()` in `WebCDLSyncSettingsView.swift` runs these steps in this order:

1. It saves the new Microsoft session.
2. It calls `verifyOIDCSessionWithBackend()` (`WebCDLSyncConnectionSettings.swift`). That call:
   - replaces the "Local account label" with the backend-returned user ID;
   - saves the sync settings;
   - approves complete snapshot sync for this backend;
   - resumes sync if it was paused, and clears the stored sync status;
   - turns on foreground automatic sync, background pull refresh, and background upload retry.
3. It calls `uploadDashboardSnapshotAfterOIDCVerification()`. That **uploads a dashboard snapshot from the device's local case data to the production backend** (`WebCDLSyncManualActionRunner.uploadDashboardSnapshot`). This is a production data upload, separate from the improvement upload.
4. Only then does it show "verified by the backend as *role*".

So the snapshot upload and the sync changes happen **before** Tina can see the role or compare the subject, even when the diagnosis is the only goal. After the re-sign-in, a device with a refreshable session still does not show the "Local account label" (Step 8.0). So a re-sign-in may show the role but still not show the subject.

The separate yes must name the snapshot upload and the sync changes. A yes for upload taps, a DB read, or any other box does not cover a re-sign-in.

### Device Don'ts

- Do **not** turn off Collection ("Help improve import workflow"). Turning it off deletes every queued event, the active reservation, and the acknowledgement history.
- Do **not** delete or reinstall the app. The queue lives in app storage.
- Do **not** use "Disconnect and Clear Local Sync State". The diagnosis did not trace whether it touches the queue, and the upload needs the saved sign-in anyway.
- The queue holds at most 10,000 events or 5 MB. In build 617, events also expire on the device after 90 days, so the oldest events keep aging out until they are uploaded, even though the release head would accept and keep them (Step 8.1). Build 619 does not prune them (Step 8.0).
- Do **not** let queued events pass 180 days. With the capture-age-cap follow-up to #165, the release head rejects each event older than 180 days, per item, and acknowledges it, so the device clears it without it ever being stored. Each build has its own limit (Step 8.0; Step 8.1, "Upload deadline"): on build **617** the upload is **urgent**, because the phone prunes events 90 days old or more, including on each upload tap before the batch is reserved; on build **619** the oldest queued events reach the 180-day cap around **February 16, 2027** (hard deadline); a reviewed **#162** build stops sending an event at 179 days, around **February 15, 2027**, and keeps it unsent. **February 9, 2027** is the margin target for 619 and #162. Waiting for a new iOS build does not move any of these limits.
- Do **not** tap Upload, or install a build that uploads on its own, while the production backend is `bd83734` or anything other than `RELEASE_HEAD_SHA_PLACEHOLDER` (Step 8, prerequisite 1). Against `bd83734`, a batch with an event 90 days old or more fails whole with `400` on every retry.

## Rollback [TINA YES: env change] [TINA YES: deploy]

Each numbered action is its own yes. Pick the smallest path that fixes the problem.

**Path A: turn improvement off and keep the release head (default).**

1. **[TINA YES: rollback env change]** Tina first confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If the editor offers only save-and-deploy, stop before saving and ask Tina. Otherwise she sets `IMPROVEMENT_SYSTEM_ENABLED=false` using only the save-without-deploy option.
2. **[TINA YES: rollback env change — approvals variable] (if needed)** Do this if a deploy failed on an `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` boot error (Step 6.3), or if Tina withdraws the Step 6 approval. Using save-without-deploy, Tina deletes `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`. Turning the flag off is **not** enough for a boot error, because the release head parses this variable at every boot, even with the flag off. Do not try to fix the value in place under this yes; a corrected value is a new Step 6 with new yeses.
3. **[TINA YES: rollback deploy]** Tina manually deploys `RELEASE_HEAD_SHA_PLACEHOLDER` again, with "Deploy a specific commit" and the full SHA. Never use latest or `main`. One deploy loads both env changes above.
4. Verify. First, as in Step 4B, wait until this rollback deploy's own event shows the rollout complete across the fleet: the SHA is the same as before, so `/health` cannot show which deploy an instance runs, and one `404` can come from the first flag-off instance while others still serve `401`. Then run the two exact pre-check commands (`-q` first, no redirect followed, "Pre-Checks"):
   - `/health` returns `200` with `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`;
   - `GET /v1/improvement/config` returns `404 {"error":"not_found"}`.

**Path B: full revert to `bd83734` (only if separately chosen).**

1. Do Path A step 1 first, so the flag is off.
2. **[TINA YES: full-revert deploy]** **Migration guard first.** Before Tina confirms this deploy, she checks two settings privately in the Render dashboard, on the backend service (`BACKEND_SERVICE_ID_PRIVATE`, "Target"), and records each as `pass` or `fail`, no values. `RUN_MIGRATIONS_ON_START=false` controls only what the server does at boot. A deploy-time migration command is separate. If any deploy runs `npm run migrate`, `node dist/db/migrate.js`, or another migration runner (for example as a pre-deploy command or in a start-command override), that command runs `bd83734`'s runner against the PHI database. The runner runs its ledger bootstrap catalog statements, then refuses the `039` receipt (`Applied migration 039_… is missing from this release.`), because `bd83734` ships migration files only through `038` ("Migration-On-Start Flags"). The #165 rollback rule at `cf3f1f8d` (`docs/bounded-continuous-improvement.md`, "Rolling deploys", step 4) requires both checks before a pre-042 binary starts against this database:
   - (a) startup migrations are off: `RUN_MIGRATIONS_ON_START` is unset or `false`, not an on value (`true`, `1`, `yes`, or `on` in any letter case);
   - (b) the effective deploy command skips migrations: no pre-deploy command and no start-command override runs `npm run migrate`, `node dist/db/migrate.js`, or any other migration runner, so the deploy starts only the Dockerfile's `node dist/server.js`.

   If either check is `fail`, or cannot be confirmed, stop and ask Tina. Do not deploy `bd83734`. Changing either setting is not part of this runbook, and no yes here covers it. Keep the applied ledger intact: do not delete the `039`–`042` ledger rows or migration files as part of the rollback. Only after both checks are `pass`, Tina manually deploys `bd83734ad374e3650861c6f634242e5142edf01d` with "Deploy a specific commit". Never use latest or `main`.
3. Verify. First, wait until this full-revert deploy's own event shows the rollout complete across the fleet: that deploy is live, and every running instance of this backend service is from it, with none left from a release-head deploy. Each probe reaches one instance, so the expected `bd83734` SHA and the `404` can both come from the first reverted instance while release-head instances still serve with the flag on. If an instance is still coming up, or still shows the release head, wait. If the event shows the deploy failed or was cancelled, stop and ask Tina: the release-head instances it was replacing may still be serving with the flag on, and Path A steps 3–4 (with their own yes) are the way back to a flag-off fleet. If the dashboard cannot show that this deploy replaced every release-head instance, stop and ask Tina: the probes cannot stand in for it. Only then run the two exact pre-check commands (`-q` first, no redirect followed, "Pre-Checks"): `/health` returns `200` with `buildCommit` = `bd83734…`, and `GET /v1/improvement/config` returns `404 {"error":"not_found"}`. The full revert is verified only when both hold, in this order.
4. **Keep the flag off for as long as `bd83734` is live.** Path B is a revert to no improvement collection, not a return to collection on the old code. Turning `IMPROVEMENT_SYSTEM_ENABLED` on again under `bd83734` ("legacy collection") is outside this plan and needs its own reviewed plan and yes. If legacy collection does resume, the release head (or any later head with #165) must not run with the flag on again until a separate, reviewed reconciliation has passed ("After a Path B revert with the flag turned on again", below).

What Path B does and does not undo (option A release). Only what R3, R3b, R3c, and R4 can verify is claimed here:

- It removes exactly the release diff. Release Branch Verification R3 limits that diff to `docs/`, the two root gate scripts, the two R3e-pinned #165 CI files (`.github/workflows/web-sync-ci.yml` and `scripts/web-sync-caseproof-synthetic-migration-upgrade.mjs`, neither of which the server image contains), `sync-backend/tests/`, `sync-backend/scripts/improvement-*`, `sync-backend/.env.example`, the `sync-backend/src` files of the improvement work (`config.ts`, `db/migrate.ts`, migrations `039`–`042`, `routes/improvement.ts`, and the `platform/improvement*` and `postgresImprovementStore` files), and the paths of the approved dependency patch (`DEP_FROM..DEP_TO`, R2b). R3b shows that every one of those `src` files is `bd83734` plus `main`'s `migrate.ts`, `039`, and `040`, plus the reviewed #165 diff, plus that patch. So `db/migrate.ts` on the release is `main`'s runner (with no-transaction support) plus the #165 dotenv move. R4 shows that the four package files equal `DEP_TO`'s (`packages-match-approved-patch`), and that the Dockerfile, `tsconfig.json`, `deploy/`, and every `.github/` path except the R3e-pinned `web-sync-ci.yml` are unchanged. So the built server differs from `bd83734` in those improvement `src` files, the four migration files (which the server does not run at boot while `RUN_MIGRATIONS_ON_START=false`), and the dependency patch. **Reverting to `bd83734` also removes the dependency security update (`905733e6`) and its Zod timestamp-validation fix (`8834ab00`), including in routes outside the improvement work: sync, imports (multipart upload), AI extraction, and the case and device-record routes.** The `npm audit` high findings that `905733e6` cleared (for example the `@fastify/busboy` multipart crash and denial of service, and the `zod`, `fastify`, and `fast-uri` findings) come back on the live PHI backend. Turning the improvement flag off does not isolate those routes. Reverting puts `bd83734`'s runner back. That runner would refuse the ledger after Step 1B (`Applied migration 039_… is missing from this release.`) if it ever ran (before Step 1B the same binary would instead apply any pending migration through `038`; "Migration-On-Start Flags"), so after a Path B revert `RUN_MIGRATIONS_ON_START` must stay `false`, as it already must, and no deploy-time migration command may run (Path B step 2). Path B does not revert `039`–`042` in the database (see "Migrations 039–042 stay" below).
- This plan does not claim that the non-improvement behavior is identical beyond that. `config.ts` is shared, and the release adds one variable parse to it. `db/migrate.ts` is shared too; the release carries `main`'s runner plus the dotenv move, and it runs only for migrations, never at boot while `RUN_MIGRATIONS_ON_START=false`. Nothing here was tested by running both builds.
- `bd83734` does not read `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`, so a value left in place is ignored there.
- Rows that analysis runs stored (Step 6.4: datasets, receipts, workflow configurations, candidates, and any earlier candidates they marked `rejected`) stay in the 035 tables. Neither path undoes them. This plan has not checked how `bd83734`'s admin candidate and release routes treat those rows. Do not use those routes after a Path B revert without a separate review.

After either path:

- **Migrations 039–042 stay.** Neither path reverts them, and no rollback step here does. The runner has no down-migrations, and the ledger is append-only. 041 is additive in effect: both forms of `expires_at` stay allowed, and `bd83734`'s insert (the 035 form) passes it. `039`'s column and `040`'s index are not read by `bd83734`'s code or by the release code. `042`'s table is not read or written by `bd83734`'s code. So a Path A or Path B deploy needs no schema change. Undoing any of them would be its own reviewed migration with its own yes. Undoing 041 would also first need every row stored with a receipt-anchored expiry to be deleted or rewritten, because the 035 constraint would reject them. That is a production write too. Undoing 042 would drop the replay keys, which lets a late retry count an event into its daily aggregate a second time once its raw row has expired; that is a production write with its own review too.
- **Rows already uploaded stay in the database.** Retention maintenance runs only while the flag is on, because the improvement store is built only when it is on. With the flag off, nothing deletes or ages out `improvement_events` or `improvement_daily_aggregates` (13 months after the day). Each event row keeps the expiry it was stored with: 90 days after `occurredAt` for rows stored by `bd83734`, and 90 days after the later of `occurredAt` and server receipt for rows stored by the release head. If the flag is turned on again, maintenance runs at boot and deletes whatever has expired by then. Removing rows sooner is a separately approved production write.
- **Replay keys stay too, and only the release head ever deletes them.** Every key that uploads claimed (Step 8.1), and every key that retention carried forward, stays in `improvement_event_replay_keys` after the flag is turned off: with the flag off no improvement store is built, so nothing deletes them. When the release head runs again with the flag on, its maintenance (at boot and every 15 minutes) and each accepted upload delete a key only after **both** its `raw_expires_at` and its `aggregate_expires_on` have passed, which for the backlog is about 13 months after each event's day (Step 8.1). The keys hold no event content, but they are production rows, and while any key of an account remains, that account cannot be deleted or have its `kind` or `synthetic` changed (FK `RESTRICT`). Removing them sooner is a separately approved production write.
- **After a Path B revert with the flag turned on again,** `bd83734` behaves as before 041: it rejects any batch with an event 90 days old or more, it writes the 035 expiry, and each accepted upload batch first deletes the account's expired events and the expired daily aggregates of every account (the same deletes as the release head, Step 8.1). Rows the release head stored keep their receipt-anchored expiry until maintenance or that cleanup removes them. **`bd83734` has no cleanup for `improvement_event_replay_keys`.** Its code never reads, writes, or deletes that table, even with its flag re-enabled. So after a Path B revert every key stays, whatever its expiry, until the release head (or a later `main` with #165) runs with the flag on again, or a separately approved production write removes them. Under `bd83734`, uploads also ignore the keys, but a retry after its raw row has expired is not stored or counted again: a raw row expires no earlier than 90 days after its `occurredAt`, and `bd83734`'s upload route rejects the whole batch with `400 invalid_improvement_event_batch` once any event's `occurredAt` is 90 days old or more, before it calls the store. So such a retry, **sent to `bd83734`**, is rejected as expired, which is `bd83734`'s existing behavior; the replay keys play no part in that. Rows that `bd83734` stores get no key. If the release head runs again with the flag on while such a raw row still exists, its retention carries a key forward for that row when it deletes it. **But `bd83734` also deletes raw rows itself, and saves no key when it does:** its retention maintenance (every account) and its per-batch cleanup (the caller's account) delete each `improvement_events` row whose `expires_at` has passed, while the daily aggregate that row was counted into stays for 13 months after the event's day. That leaves a retained aggregate with no raw row and no replay key behind it. `042` cannot repair this when the release head returns: `042` is already in the ledger, so the runner never runs its backfill or its coverage check again, and nothing at boot or at upload compares aggregates with keys. A device retry of such an event **sent to the release head** (which, unlike `bd83734`, accepts events from 90 up to 180 days old, all of them inside the 13-month aggregate retention) finds neither a key nor a raw row, is accepted, and adds its count to that retained aggregate a second time. So: **Path B keeps the flag off** (Path B step 4). If legacy collection under `bd83734` resumes anyway, then before the release head, or any later head with #165, runs with the flag on again (Step 4A), a separate reviewed reconciliation with its own **[TINA YES]** must pass first. At minimum, it establishes read-only which still-retained daily aggregates count events whose raw rows `bd83734` pruned without a key, and it has a reviewed decision for each such aggregate row (for example, the options in `docs/bounded-continuous-improvement.md`, "Migration 042 cutover"). A replay key holds only an event ID and a fingerprint hash, no readable dimensions and no count, so `042`'s raw-row coverage check cannot simply be re-run against keys; how to identify those rows is part of that review. This plan does not provide that reconciliation, and the 1B.1/1B.3 checks do not replace it. Its own conditional box in the Approval Checklist ("Legacy-collection reconciliation before re-enabling a #165-capable head") records the yes and that the reconciliation passed; the full-revert box does not cover it.
- **The device keeps unsent events.** A `404` makes upload stop before it reserves a batch, so nothing is dequeued or deleted. In build 617, events still expire on the device after 90 days; build 619 does not prune them (Step 8.0).
- **Leaving `IMPROVEMENT_HASH_SECRET` in place is harmless.** `loadConfig()` still reads and trims it at every boot, on `bd83734`, on `main`, and on the release branch, even with the flag off. With the flag off, the 32-character check is skipped and no contributor hash is computed, because the improvement routes answer `404` and no improvement store is built. Keeping the same value means the same person gets the same contributor hash if the flag is turned on again.
- **A well-formed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` left in place is inert while the flag is off.** The analysis route answers `404` too. A malformed one still blocks boot on the release head (Path A step 2).
- **Keep the release branch** while `RELEASE_HEAD_SHA_PLACEHOLDER` is live or may be redeployed (Step 3).

## What `bd83734` Contains And What The Release Branch Adds

`bd83734` already contains everything the upload needs. That includes `POST /v1/improvement/events/batch`, `GET /v1/improvement/config`, `GET /v1/improvement/summary`, the `POST /v1/improvement/admin/{candidates,releases,rollbacks}` routes, and migration 035. They all came in `98bcbab6`, which is an ancestor of `bd83734`.

It does **not** contain the two server changes this switch-on needs. Those two changes ship on the release branch `eddie/improvement-release-bd83734`. That branch is the chosen path, per Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT, relayed by Casey. The branch is `bd83734` plus only these squashed commits (and, under option A of "Blocked: Release Cut Decision", one reviewed commit that copies `main`'s `039`, `040`, and runner; then the approved dependency security update `905733e6`, its review fix `8834ab00`, docs-only commits, the #170 squash `f9bbedad` (the PHI gate's owner data-classification option and the preflight's full target findings: docs, both gate scripts, and their tests), and the recopy commit (the gate script's comment and this runbook), R2 and R2b):

- **#164, the gate/preflight change** (branch `eddie/improvement-gate-override`). It lets both scripts accept `IMPROVEMENT_SYSTEM_ENABLED=true` with a valid secret and adds the four improvement target checks. It also lets the PHI gate accept `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. It touches only `docs/`, the two root `scripts/`, and `sync-backend/tests/`.
  - **Finding:** no deploy runs these scripts. The Render build is the Docker image from `rootDir: sync-backend`, which does not include the root `scripts/`. No `.github/workflows` file runs either script. They are manual: `npm run preflight:production` and `npm run preflight:phi-production`.
  - So #164 does not change the server. It is on the release branch so that Step 1A runs from the same commit that is deployed. Any later preflight or gate run while the flag is on also needs a tree that includes #164 until it lands on `main`, run the Step 1A way: a fresh `git archive` extraction of a verified commit, with the env files in the owner-only directory.
- **#165, the analysis-run job** (branch `eddie/improvement-analysis-job`). It adds `POST /v1/improvement/admin/analysis-runs` and `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` ("What The Code Does"). Before #165, `analyzeImprovementOpportunity` and `evaluateImprovementComparison` are called only from their unit test. It also accepts old events, with receipt-anchored retention and migration `041`, and adds account-scoped event replay keys with migration `042` ("What The Code Does", Step 1B). It changes one migration-runner line: dotenv loads at the CLI entry of `sync-backend/src/db/migrate.ts` instead of at module scope (R3b).

The release branch contains **no** `main` commits. So it carries no #149 server code and no dependency changes from `main`. It does carry its own dependency security update, which Tina approved in her own words on Nov 24, 2026 ("Yes, do the dependency update to fix the security issues."; "Authorization on record", top): `905733e6` (Zod 4.6.6 with `uuid()` → `guid()` in `sync-backend/src`, an `aiExtract` `z.record` fix, Fastify 5.12.2, npm overrides; web Vite `^8.1.6` with overrides) and the review fix `8834ab00` (`sync-backend/src/validation/offsetDatetime.ts`, which keeps Zod 3.25.76's timestamp acceptance in `improvementContracts.ts` and `routes/sync.ts`, plus tests). R2b, R3, R3b, and R4 check it. It needs the R7 Web Sync CI run on the exact release SHA, which still needs Tina's direct yes and has not run. Her yes for the update is not a yes for that dispatch, a deploy, a merge, an env change, a migration, or a flag change. Under the current rule it would add exactly two migrations, `041` and `042`, after `038`. That leaves a gap that its own runner refuses (R4 notes), which is why the release cut and Step 1B are blocked ("Blocked: Release Cut Decision"). Under option A it also carries byte-identical copies of `main`'s `039`, `040`, and `migrate.ts` runner (with the #165 dotenv move), as file content in a reviewed release commit, not as `main` commits. Release Branch Verification R1–R7 checks the option A form on `RELEASE_HEAD_SHA_PLACEHOLDER`.

The Step 4, Step 4B, and Step 5 claims hold for the release branch. These were checked on the #165 diff and must be re-checked on the head (R3b, R3c, R5, R6):

- Every improvement route, including the new one, uses the same flag `onRequest` hook. So flag off still gives `404 {"error":"not_found"}` before auth, and flag on with no token still gives `401`.
- The route still takes the account from the token user's one active membership, unchanged from `bd83734`. Step 5's 5e/5f queries still describe what the server checks.
- The tables Step 5 lists are the migration 035 improvement tables. #165 adds one more, `improvement_event_replay_keys` (migration `042`), which the server never uses for account scope; Step 1B checks it, not Step 5. Its migration 041 changes only the `improvement_events_expiry` constraint. Option A's `039` and `040` change only `cdl_cases` (Step 1B).

Deploying `main` (with #149 and `039`/`040`) is option B of "Blocked: Release Cut Decision". This plan does not cover it. If it is chosen, it needs its own reviewed plan, its own migration window, and its own yes.

Still not covered by any server change:

- **iOS apply-config and rollback.** The app fetches the config only to validate it. Nothing on the device applies it, and there is nothing on the device to roll back. This needs a new build. **[TINA YES: new build]**

## Approval Checklist

Each box is a separate yes, given at the time of the step. A box marked *(if needed)* or *(if chosen)* applies only in that case. A yes for one box does not carry over to another box or to a later attempt.

Records that must exist first. These are not yeses, and no production action is involved:

- [ ] **Release-cut decision** — **BLOCKED until Tina decides.** Option (A) carry `main`'s `039`, `040`, and runner change on the release, together with #165's `041` and `042`; (B) wait and ship from `main` under a separately reviewed plan; or (C) another reviewed reconciliation plan that passes the gap-free 1B.3 post-check (through `42`, with the replay-key table and its retention index), leaves a ledger on which a later `main` test migration (`043`) applies, and passes R6 including 18g and 18j. Record the date, the option, and the reviewer. This is a decision, not a yes for any action ("Blocked: Release Cut Decision").
- [ ] **Release Branch Verification** — R1–R7 pass for `RELEASE_HEAD_SHA_PLACEHOLDER` in the option A form: R2b (the fixed `DEP_FROM` `a0a7fb87` and `DEP_TO` `8834ab00` anchors: `dep-from-before-dep-to`, `dep-to-in-release`, the four named commits, the 25 named dependency-patch paths, and from `DEP_TO` to the fixed `PRE170` `10b3239f` no change to any path other than the privacy doc and this runbook, in the endpoint diff and in each commit (`r2b-commits-ok 4`; a commit's runbook may also be an earlier #166 head's blob from the fixed `R2B_PRIOR_166` list, with no `R2B-PRIOR-MISMATCH`), with `privacy-doc-pinned-ok` (fixed blob `cbccec70`, mode `100644`) and `runbook-pinned-ok` (the blob at `PR166_REVIEWED_SHA_PLACEHOLDER`, mode `100644`) at `PRE170`; then the fixed #170 anchors `PR170` `6239d214` and `REL170` `f9bbedad`: the two named #170 commits, `pr170-based-on-pre170`, `rel170-tree-is-pr170`, `rel170-parent-is-pre170`, `pre170-in-release`, `rel170-in-release`, the nine named #170 paths (from `PRE170` to `PR170`, and in `REL170`), and `runbook-170-pinned-ok`; and the release head is exactly one commit on `REL170` (`rel-parent-is-rel170`) that changes exactly the gate script and this runbook, its runbook a mode `100644` blob (`rel-paths-ok`), with three `rel-doc-pinned-ok` lines; the release head's own runbook blob is not pinned, R1 and the review of that head cover it), R3 (with exactly the dependency-patch paths also allowed), R3b (every `sync-backend/src` file and #165 improvement script equals `bd83734` plus `main`'s `migrate.ts`, `039`, `040`, plus the reviewed `PR165_REVIEWED_SHA_PLACEHOLDER` diff, plus the approved dependency patch restricted to those paths), R3c (`routes/improvement.ts`, `postgresImprovementStore.ts`, `migrate.ts`, `041`, and `042` equal the pinned #165 blobs), R3d (the preflight script and the three gate test files equal the pinned #170 `6239d214` blobs, the shared test helper `sync-backend/tests/helpers/caseInsensitiveEnv.ts` equals the pinned `PR164_REVIEWED_SHA_PLACEHOLDER` blob, and the PHI gate script is the #170 file plus only the recopy's comment rewording (`gate-comment-only-ok`, the fixed `GATE_COMMENT_PATCH_ID`, and the fixed blob `GATE_REL_BLOB` `9fa6fdff`): six `gate-pinned-ok` lines, plus `gate-base-match`, `gate-helper-new-in-164`, and `gate-pre170-is-164`), R3d-neg (on the release tree, with synthetic fixtures only, a mismatched PHI database target fails and a matching one passes: `r3d-neg-ok`), R3e (the upgrade script, its test, and `caseproofControlledPilotRehearsal.test.ts` equal the pinned `PR165_REVIEWED_SHA_PLACEHOLDER` blobs: three `ci-pinned-ok` lines; the workflow is `$BASE` plus only the 42-row assertion, `ci-workflow-not-copied-from-165`, and the `$BASE`…release diff is that one hunk), R4 (migrations `001`–`038` unchanged, plus `main`'s `039`/`040` byte for byte, plus the reviewed `041` and `042`, 42 files, no gap; `build-config-unchanged`; `packages-match-approved-patch` and the 16 named `package.json` lines; `github-unchanged-except-web-sync-ci`, so no other workflow, runner, or `.github/` change), R7 (a `workflow_dispatch` run of Web Sync CI on exactly `RELEASE_HEAD_SHA_PLACEHOLDER` ended `completed success`, with `backend`, `web`, `synthetic-staging`, and `security-scan` each `success`; CI on `PR165_REVIEWED_SHA_PLACEHOLDER` or a `pull_request` merge run does not count; R7 is not replaced by CI on `PR165_REVIEWED_SHA_PLACEHOLDER`; the dispatch needs Tina's direct yes before Eddie runs it, and R7 only reads), and R6 (the synthetic 121-day-old upload proof passes on the exact release tree, on local Linux with readable procfs as a non-root user (`r6-env-ok`), with `DATABASE_URL` unset and the proof's own disposable cluster from `IMPROVEMENT_PROOF_PG_BIN`: exit status `0`, `PASS` for 18a–18d, 18g (a 400-day-old and a year-`0001` event in one batch with a fresh one: `202`, `accepted` `1`, `duplicates` `2`, exactly one raw row, one replay key, and one aggregate), and 18j (retry after raw-event expiry), `RESULT: PASS`, `r6-ok`; plus the reviewer's `covered` for an all-over-cap batch reaching `appendEvents`). R3d-neg and R6 count only from the one fail-fast block on a fresh extraction of the release tree (six `extract-ok` lines, `release-tree checks exit status: 0`), never from a working tree. R3d and R3d-neg are recorded before Step 1A runs either script with the proposed production env. No occurrence of any of the four placeholders is left in the copy of this plan in use. Under option B or C, the revised plan's checks replace this box.
- [ ] **Step 1A result** — only after the Release Branch Verification box (R3d and R3d-neg included) is recorded; from a fresh `git archive` extraction of `RELEASE_HEAD_SHA_PLACEHOLDER` (two `extract-ok` lines, never a working tree), with both env files in the owner-only directory passing the private-file check (`private-check-ok`, printed only after the directory, both files, their ACL checks, and the two-entry count pass), against the proposed env with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`: both scripts `PASS` under `env -i PATH="$PATH"` (no `npm run`, no inherited shell env), the manual `DATABASE_URL` match is `pass` (the `PHI_DATABASE_HOST`/`PHI_DATABASE_DB_NAME`/`PHI_DATABASE_PORT` declarations come from the PHI database's connection details, and the host is the one `DATABASE_URL` actually uses), and all three manual file-to-production matches are `pass`: (a) backend values against the backend service, (b) `VITE_*` values against the deployed web static site's build settings, with no env change saved after its live deploy, and (c) `CSP_CONNECT_SRC` against the live `connect-src` header. Record the date, the SHA, and the results only, no values. This record must exist before the flag box.
- [ ] **Gate decision** — **not resolved.** Casey relayed Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT in favor of the gate change, which #164 implements, but Tina's own words for it are not on record. It stays open until the "Tina's own-words record" box below is recorded ("The iPhone Gate Conflict").
- [ ] **Tina's own-words record (before Step 1)** — Tina's own words, not a relay, confirm all of: (a) the gate change that lets the PHI gate accept `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` (#164); (b) approval of analysis of behavior-only improvement events (Step 6); (c) the 180-day capture-age cap, per item; and (d) raw events become eligible for deletion up to 270 days from capture, and replay keys and daily aggregates become eligible 13 months after the event's day; physical deletion can be delayed while the flag is off, because scheduled retention maintenance does not run then, and while the flag is off there is no upper bound on physical retention: nothing deletes stored raw events, replay keys, or daily aggregates until the flag is on again (retention runs only in the flag-on store) or a separately approved production write deletes them. Record the date and where her words are kept, with no values. This is a record, not a yes for any production action. Until it is recorded, do not treat the gate change, the analysis approval, or this retention contract as owner-approved, and stop before Step 1, Step 1A, and Step 6 ("Tina's Own-Words Record"). Tina's own-words answers of Nov 24, 2026 (top) do not record this box.
- [ ] **Step 6 ordering** — A (separate posture deploy: 6.3 is the third deploy of `RELEASE_HEAD_SHA_PLACEHOLDER`, after the Step 3 flag-off first deploy and the Step 4A flag-on second deploy) or B (the Step 3 flag-off first deploy also loads the posture variable, so 6.3 is skipped; the flag still comes only in Step 4A, and Steps 4, 4A, and 4B still come before 6.4). This is a choice, not a yes for any action.

Before switch-on:

- [ ] **Prod DB read: membership and account check** — the read-only Step 5 SQL, early, before Step 1 (recommended), in psql 16 or later, started with `-X` (no startup file), as one `psql -X -v ON_ERROR_STOP=1 -f` run of the step's file with standard input on the private terminal, never pasted into an interactive session, with the backend guard (`pg_backend_pid()` equal to P1's `checked_pid`) right before every identifier-bearing statement; a `STOP:` line, a lost connection, or a missing final `… complete` line is a stop (Step 5.0c), on a verified direct or session-pooled connection to the direct database host, never a pooled URL: `pg_backend_pid()` the same across at least two separate statements before 5.0a, and an unknown mode is a stop (Step 5.0). A client outside Render's private network must use `sslmode=verify-full` and `gssencmode=disable` with a trusted CA and the exact external Render hostname; a weaker mode, a missing `gssencmode=disable`, or a verification failure is a stop before any value is entered. The 5.0a logging and capture check must hold in that same backend, including `debug_print_plan = off` (a plan-tree dump would log the bound values as constants) and `auto_explain.log_min_duration` `absent` or `-1` (a session-loaded `auto_explain`, for example from a startup file, would log the plan with the bound values even with `debug_print_plan = off`), and the 5.0b bind self-check must give three `t` (a missing end-of-statement marker is a stop at P4), before any value is entered. The `sub` and account ID travel only as bind parameters (`\bind :name`, then `\g`), never as SQL literals (Step 5).
- [ ] **Migration window (if needed)** — only if Step 5 shows 035 (or 018) missing. It is a separately approved window outside this runbook ("Migration-On-Start Flags").
- [ ] **Prod DB write: membership (only if needed)** — a separately reviewed one-off SQL, only if a Step 5 run found zero rows in 5e. Identifiers only as bind parameters, as one `psql -X -v ON_ERROR_STOP=1 -f` run of the reviewed file with standard input on the private terminal, never pasted into an interactive session, with the backend guard (`pg_backend_pid()` equal to P1's `checked_pid`) right before every identifier-bearing statement; a `STOP:` line, a lost connection, or a missing final `… complete` line is a stop (Step 5.0c), on a verified direct or session-pooled connection (Step 5.0), after a fresh connection-mode check and a fresh 5.0a/5.0b check in that same backend (`auto_explain.log_min_duration` `absent` or `-1`) with the stricter write rule for `log_statement` (Step 7). It takes the subject advisory lock and the `SHARE ROW EXCLUSIVE` table lock, re-checks memberships across all accounts under them, and holds the target account row `FOR SHARE` through commit, selected by the bound account ID **and the bound expected `kind`** from the provisioning record. It runs inside an **enforced account-change window**: a named technical control stops every other account or membership mutation before it is parsed, and a counts-only drain check shows no other session holding or awaiting a lock on either table before the subject lock. A note that no change is scheduled does not count. Its change record holds the synthetic single-session, two-session race, and log-safety evidence, including a spaces-only display name on path 2, a committed `va_clinic` → `doctor_office` change that gives row-lock count `0`, and the window acceptance test, in which a competing account change is stopped before it reaches the FK and neither session logs an identifier (Step 7). It is membership-only in the independently established target account. A new account is allowed only after Tina separately confirms in writing that a new account is intended (Step 7).
- [ ] **Prod DB read: membership re-check (if Step 7 ran)** — a fresh yes for re-running Step 5 after the write, with the same established target, in a fresh session, as one `psql -X -v ON_ERROR_STOP=1 -f` run of the Step 5 file with standard input on the private terminal, never pasted into an interactive session, with the backend guard (`pg_backend_pid()` equal to P1's `checked_pid`) right before every identifier-bearing statement; a `STOP:` line, a lost connection, or a missing final `… complete` line is a stop (Step 5.0c), on a verified direct or session-pooled connection (Step 5.0), with the connection-mode check, then 5.0a (`auto_explain.log_min_duration` `absent` or `-1`) and 5.0b first. 5e must show one row, and 5f must be `true` (Step 7).
- [ ] **Secret entry: `IMPROVEMENT_HASH_SECRET`** — after Release Branch Verification passes and save-without-deploy is confirmed, Tina generates the secret and enters it in the Render dashboard herself (Step 1).
- [ ] **Prod DB read: migrations 039–042 pre-check** — the read-only Step 1B.1 block, as one `psql -X -v ON_ERROR_STOP=1 -f` run of one private file, never pasted into an interactive session: ledger shape, receipts from `035` on, the `improvement_events_expiry` definition, the `cdl_cases.sync_xid` column, the `cdl_cases_sync_feed_idx` index, one emptiness boolean for each of the ten 035 improvement tables, and whether the `improvement_event_replay_keys` table and its retention index exist. No values are entered, and no row content or count is returned. Any ledger version above `38`, an existing replay-key table or index, or any non-empty improvement table is a stop (Step 1B.1).
- [ ] **Prod DB schema write: migrations 039–042** — **BLOCKED** until the release-cut decision. Under option A: in one approved PHI migration window with a confirmed backup, the release head's runner applies `039` (nullable `cdl_cases.sync_xid`; an `ACCESS EXCLUSIVE` lock on `cdl_cases` held from its first `ALTER TABLE` through the ledger insert and `COMMIT`; `lock_timeout = '5s'` bounds only the acquire wait and `statement_timeout = '30s'` only each statement, so production case reads and writes can be blocked for longer than five seconds and the window must allow for that), `040` (concurrent index, outside a transaction, with a reviewed recovery for an invalid index), `041` (two-form constraint), and `042` (the `improvement_event_replay_keys` table, its FK to `caseproof_accounts`, which takes a `SHARE ROW EXCLUSIVE` lock on `caseproof_accounts` from `042`'s `CREATE TABLE` through the backfill, the coverage check, the ledger insert, and `COMMIT`, so every account insert, update, and delete waits for that whole time while plain `SELECT`s on accounts still run, and the window must allow for account writes being blocked too; `lock_timeout = '5s'` again bounds only the acquire wait; its retention index; and a **backfill** of one key from every existing `improvement_events` row in every account, in one statement with a coverage check that refuses and rolls back `042` alone if a retained aggregate is not covered by raw rows; expected zero rows and a passing check because the 1B.1 emptiness check passed; a refusal is a stop). The current release runner applies all four, so a yes that names only `039`–`041` does not cover running it. The yes names the option, the four migrations, `042`'s backfill and coverage check and their scope, the window, and the backup. Never by hand in `psql`, never by a hand-written ledger row, never through `RUN_MIGRATIONS_ON_START=true` (Step 1B.2).
- [ ] **Prod DB read: migrations 039–042 post-check** — the same Step 1B.1 file after the write, as one fresh `psql -X -v ON_ERROR_STOP=1 -f` run, never pasted: ledger `1..42` without gaps, receipts for `039`, `040`, `041`, and `042` with the reviewed file names, the two-form constraint definition, the column present, the `040` index present and valid, the replay-key table and its retention index present with the expected definition and valid, the replay-key table empty, and all ten improvement tables still empty. This must be `pass` before the deploy box (Step 1B.3).
- [ ] **Confirm the flag is still off** — `IMPROVEMENT_SYSTEM_ENABLED` is still `false` on the backend service before the first deploy. Do not set it to `true` here (Step 2).
- [ ] **Prod DB read: posture pre-check** — Step 6.1 (Render names-only check, plus 6a/6b booleans, as one `psql -X -v ON_ERROR_STOP=1 -f` run of the 6.1 file with standard input on the private terminal, never pasted into an interactive session, with the backend guard (`pg_backend_pid()` equal to P1's `checked_pid`) right before every identifier-bearing statement; a `STOP:` line, a lost connection, or a missing final `… complete` line is a stop (Step 5.0c), on a verified direct or session-pooled connection (Step 5.0), after the connection-mode check, 5.0a (`auto_explain.log_min_duration` `absent` or `-1`) and 5.0b in the same session, with the account ID as a bind parameter only). Under ordering B, run it before Step 1A; under ordering A, run it after Step 5.
- [ ] **Env: `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (posture write)** — exactly one `<target_account_id>:behavior_only_improvement_events.v1` entry, saved without deploying, only after 6.1 passes (Step 6.2). Under ordering B, this is saved before the Step 3 flag-off first deploy below, which loads it.
- [ ] **First deploy of `RELEASE_HEAD_SHA_PLACEHOLDER`, flag off** — only after the release-cut decision is recorded, the migrations post-check is `pass`, and Step 2 confirmed the flag is still `false`. Manual Deploy > Deploy a specific commit, with the full SHA. Never latest, `main`, or `bd83734`. This yes does **not** cover turning the flag on or retention writes (Step 3). Step 4 (no yes) runs its probes only after this deploy's event shows the rollout complete across the fleet; a config `401` in Step 4 is a stop and goes to Rollback. Under ordering B, the yes names the two env changes this first deploy loads, the Step 1 secret and `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`, and that the flag stays off; it still does not cover the flag (the flag box below).
- [ ] **Env flag: `IMPROVEMENT_SYSTEM_ENABLED=true`, then redeploy the same SHA** — only after Step 4 recorded `pass` (the Step 3 deploy event showed the rollout complete across the fleet before the probes showed the flag-off release head on `RELEASE_HEAD_SHA_PLACEHOLDER`), the secret provisioned, and Step 1B.3 `pass`. Saved without deploying, then a second Manual Deploy of the same full SHA. The Step 3 first-deploy yes does not cover this. This yes covers retention maintenance, which starts at boot and every 15 minutes deletes expired improvement events in every account (carrying forward their replay keys into `improvement_event_replay_keys` while the aggregate day is retained), deletes expired daily aggregates in every account, deletes replay keys in every account once both their raw and aggregate expiry have passed, and marks expired releases and candidates `expired` (Step 4A). Step 4B (no yes) then waits for the Step 4A deploy event to show the rollout complete across the fleet before its probes; a config `401` counts only after that, and that completed Step 4B `pass` is a prerequisite for the Step 6.4 analysis run and for every upload session (Step 4B; Step 8, item 1).
- [ ] **Prod DB read: membership and account check, after deploy** — the read-only Step 5 SQL after Step 4, if the early run was skipped or is out of date (Step 5).
- [ ] **Third deploy of `RELEASE_HEAD_SHA_PLACEHOLDER` to load the posture variable (ordering A only)** — only after Step 4B recorded `pass`. The same SHA, the same method, after the Step 3 flag-off first deploy and the Step 4A flag-on second deploy; the flag stays on. Before 6.4, this deploy's own event shows the rollout complete across the fleet, because `/health` shows the same SHA either way (Step 6.3).
- [ ] **Admin analysis run (production DB write)** — Tina's own `POST /v1/improvement/admin/analysis-runs` from a private terminal, only after Step 4B recorded `pass` and the posture variable is loaded (under ordering A, after the 6.3 third deploy's rollout completed; under ordering B, by the Step 3 first deploy) (Step 6.4). **Also before every POST:** a fresh Step 5 under an enforced account-change window as in Step 8, item 2, still showing the same established target; if that window is not in effect, the POST stays blocked. **Prerequisite, before every POST including each re-run:** in the same terminal session, `GET https://api.cliniccasemanager.app/v1/me` with the **same** bearer token printed `match`, meaning its backend-returned `id` equals the Step 5 `sub`, compared privately without printing either value, with `env -u SSLKEYLOGFILE curl -q` for both the `/v1/me` check and the POST and the comparison under `env -i PATH="$PATH" node`. `no match`, an error, or a new token without a fresh check is a stop (Step 6.4 step 2). It never releases. In one transaction, a `candidate_created`/`candidate_existing` run can write a frozen `approved_deidentified` evaluation dataset, an evaluation receipt, workflow configuration rows (the proposed version, and `builtin.v1` if missing), and an `evaluated` candidate. If its evidence is adverse, it also marks earlier still-open passing analysis candidates for the same account and configuration `rejected`, so they can no longer be released, including on `candidate_existing`. A `candidate_existing` result can instead return an earlier equivalent candidate before inserting anything, even when this run's planned dataset differs. It then reuses the earlier run's dataset and receipt, and the rejections can still have happened before that return. Holds and `409` write nothing. `posture_hold` (approval not in effect) comes before any analysis query and carries no metrics; with the reviewed #165, any other hold means the approval is in effect. The same effects apply to **every re-run**, and each re-run is its own yes (Step 6.4, "What one admin run can write").
- [ ] **Prod DB read: posture verify** — the 6c/6d booleans after a `201`/`200 candidate_*` result, as one `psql -X -v ON_ERROR_STOP=1 -f` run of the 6.4 file with standard input on the private terminal, never pasted into an interactive session, with the backend guard (`pg_backend_pid()` equal to P1's `checked_pid`) right before every identifier-bearing statement; a `STOP:` line, a lost connection, or a missing final `… complete` line is a stop (Step 5.0c), on a verified direct or session-pooled connection (Step 5.0), after the connection-mode check, 5.0a (`auto_explain.log_min_duration` `absent` or `-1`) and 5.0b in the same session, with the account and candidate IDs as bind parameters only. 6d checks the candidate ID that this run returned against the intended account. For `candidate_existing` that candidate, its receipt, and its dataset may be from an earlier run (Step 6.4).

Device:

- [ ] **Fresh Step 5 inside a membership-stability window (before upload or analysis write)** — immediately before the first tap of each upload session, and immediately before each 6.4 POST, a fresh Step 5 shows one 5e row for the same established target and `5f = true`, and an enforced account-change window of the same kind as Step 7 is already in effect and remains in effect until the final tap's config fetch and all resulting batch requests have finished, or until the 6.4 POST has returned. If a connection drops and completion is unknown, confirm that no request is still in flight before lifting the window. If the window cannot be held, do not tap and do not send the POST: those writes stay blocked pending a reviewed server-side expected-account check (Step 8, item 2).
- [ ] **Device session matches the Step 5 subject** — before the first tap, Tina records the installed build (`617` or `619`, with the date only; the upload deadline depends on it), then privately confirms from the device's existing backend-verified sign-in evidence that the role is `viewer` or higher and the saved user ID equals the Step 5 `sub`. Record `match`, `no match`, or `unavailable`, no values. If it is not `match`, do not tap and leave the queue untouched (Step 8.0).
- [ ] **Upload taps (production DB writes)** — Tina's own action, only after the production backend is verified to be the reviewed release head that includes #165 (a completed Step 4B `pass`, in which the Step 4A deploy event showed the rollout complete across the fleet before the probes gave `/health` `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER` and config `401`, plus `/health` `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER` checked again with the exact pre-check command right before the first tap of each upload session; the SHA check alone does not replace Step 4B, because Step 3 and Step 4A deploy the same SHA; never `bd83734`, against which old-event batches fail whole with `400`), 5f is `true`, and the device-session check is `match` (Step 8, prerequisites 1–3). **180-day cap:** with the capture-age-cap follow-up, each otherwise valid event older than 180 days is rejected per item and counted in `duplicates` (shown as `already received`): no raw row, replay key, or aggregate, and the device clears it after a verified `202` receipt. Each build has its own limit (Step 8.0 installed-build record; Step 8.1, "Upload deadline"): on build **617** the upload is **urgent**, because the phone prunes events 90 days old or more, including on each upload tap before the batch is reserved; on build **619** the oldest queued events reach that cap around **February 16, 2027** (hard deadline); a reviewed **#162** build stops sending an event at 179 days, around **February 15, 2027**, and keeps it unsent. **February 9, 2027** is the margin target for 619 and #162. The yes covers, for every tap: the config fetch, a separate request that commits on its own (it can insert `builtin.v1` and a canary assignment), and, in one transaction per accepted batch (every `202`, including a batch whose events are all over the 180-day cap, `accepted: 0`), a **delete** of the caller's account's expired events with a **carry-forward** of their replay keys into `improvement_event_replay_keys` (while the aggregate day is retained), a **delete** of expired daily aggregates in **every** account (no account filter), a **delete** of the caller's account's replay keys whose raw and aggregate expiry have **both** passed, a replay-key **claim** (insert) for each new event within the cap, the event inserts, and the daily-aggregate updates (only for events whose `occurredAt` day is within 13 months). Each claimed key stays in production after its event row expires, until both expiry conditions pass (about 13 months after the event's day), and survives a rollback of the flag (Step 8.1, Rollback). A replay conflict (`409`) rolls back the batch transaction, deletes and key writes included. A batch `400` or `403` writes nothing in the batch request. **Neither undoes the config fetch's writes**: the `builtin.v1` row and any canary assignment stay in production after a failed batch. If "The upload result could not be verified…" appears again after the clock check, record **cause and commit status unknown** (not "invalid", not "rejected"), stop tapping, and leave the queue untouched. The message can follow a pre-POST config problem, a rejected batch, or a batch the server committed while the device failed to record it. No queue repair is proposed until the specific failure and its commit status are confirmed independently (Step 8.1, "What each upload tap writes in production" and "When a tap keeps failing").
- [ ] **Prod DB read: migrations diagnostic re-read (if an upload fails)** — a fresh yes for re-running the Step 1B.1 file unchanged (one `psql -X -v ON_ERROR_STOP=1 -f` run, never pasted), only if uploads fail with "Improvement upload is unavailable…" after a completed Step 4B check returned config `401` (a `401` in Step 4 is a stop and goes to Rollback, not here) and a schema cause is suspected. The 1B.1 and 1B.3 yeses do not cover it. Expected: the 1B.3 schema results (the emptiness booleans are informational once Step 4A has turned the flag on), else stop tapping and go to Rollback (Step 1B.4).
- [ ] **Prod DB read (if a device `403` occurs)** — a fresh yes for re-running Step 5 (as one `psql -X -v ON_ERROR_STOP=1 -f` run of the Step 5 file with standard input on the private terminal, never pasted into an interactive session, with the backend guard (`pg_backend_pid()` equal to P1's `checked_pid`) right before every identifier-bearing statement; a `STOP:` line, a lost connection, or a missing final `… complete` line is a stop (Step 5.0c), on a verified direct or session-pooled connection (Step 5.0), the connection-mode check, then 5.0a with `auto_explain.log_min_duration` `absent` or `-1` and 5.0b first), only after existing device-session evidence confirms viewer-or-higher and the same `sub`. If that evidence is missing, the diagnosis stays open. No re-sign-in (Step 8, "Diagnosing a `403`").
- [ ] **Device re-sign-in (conditional, only if separately chosen)** — a separate yes, given before signing in, that names what build 617 does first: it uploads a dashboard snapshot of the device's local case data to production, and it changes sync settings (approves snapshot sync, resumes sync, turns on automatic and background sync). No other box covers this ("Re-Signing In On The Device").
- [ ] **iOS CI on the exact iOS draft head (blocker for every new-build box below)** — **BLOCKED.** Tina's self-hosted Mac runner is offline (0 registered on Nov 23, 2026), so iOS Tests and Build iOS IPA (unsigned) have not been shown green on any improvement iOS draft head. Before any new-build yes below, record both workflows green on that build's exact head SHA. A missing, queued, or never-started run is not a pass, and `CI-verified` does not mean device-verified. This box does not authorize any workflow, runner, or billing change ("Blocked: iOS CI On The Improvement iOS Drafts").
- [ ] **New iOS build: session evidence (conditional)** — a reviewed build that shows the backend-verified role and subject without uploading anything, if Step 8.0 is `unavailable` and Tina chooses this way (Step 8.0).
- [ ] **New iOS build: batched upload (conditional)** — an iOS build that loops upload batches (Step 8).
- [ ] **New iOS build: config apply and rollback (conditional)** — an iOS build that applies and rolls back the server config ("What `bd83734` Contains And What The Release Branch Adds").

Rollback:

- [ ] **Rollback env change: flag** — after confirming save-without-deploy, `IMPROVEMENT_SYSTEM_ENABLED=false` (Rollback, Path A step 1). Turning the flag off deletes nothing: uploaded events, daily aggregates, and replay keys stay (Rollback, "After either path").
- [ ] **Rollback env change: approvals variable (if needed)** — delete `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`, saved without deploying (Rollback, Path A step 2).
- [ ] **Rollback deploy** — manual redeploy of exactly `RELEASE_HEAD_SHA_PLACEHOLDER` (Rollback, Path A step 3).
- [ ] **Full-revert deploy (if chosen)** — manual deploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d`, after the flag is off, and only after both migration-guard checks are `pass`: (a) `RUN_MIGRATIONS_ON_START` is unset or `false`, and (b) the effective deploy command runs no migration (no pre-deploy command or start-command override runs `npm run migrate`, `node dist/db/migrate.js`, or another runner). Either check `fail` or unconfirmed is a stop; changing either setting is not covered. This revert also removes the approved dependency security update (`905733e6`, with `8834ab00`). The backend lockfile again contains dependencies with high `npm audit` findings. The revert also rolls back changes to sync, imports, AI extraction, case, and device-record routes. Turning off the improvement flag does not disable those routes (Rollback, "What Path B does and does not undo"). Because Tina approved that update in her own words (Nov 24, 2026, 7:19 AM CT, "Yes, do the dependency update to fix the security issues."; "Authorization on record", top), this box's yes must be in Tina's own words, not a relay, and must acknowledge that the revert brings those findings back; record it the same way as the "Tina's own-words record" box (the date and where her words are kept, no values). The applied `039`–`042` ledger rows and files stay (Rollback, Path B step 2). Before its verification probes, this deploy's own event shows the rollout complete, with every release-head instance replaced; only then do `/health` `buildCommit` = `bd83734…` and config `404` count (Path B step 3). The flag stays off for as long as `bd83734` is live (Path B step 4). `bd83734` has no cleanup for `improvement_event_replay_keys`, even with its flag re-enabled, so every key stays until the release head runs with the flag on again or a separately approved write removes them. If legacy collection under `bd83734` resumes anyway, its own raw-row deletes save no replay key, so the release head must not run with the flag on again until a separate reviewed reconciliation has passed (Rollback, "After a Path B revert with the flag turned on again"); this box does not cover it. That reconciliation has its own box, below.
- [ ] **Legacy-collection reconciliation before re-enabling a #165-capable head (only if legacy collection resumed)** — **BLOCKED**; applies only if, after a Path B revert, `IMPROVEMENT_SYSTEM_ENABLED` was turned on again under `bd83734` (legacy collection, which itself needs its own reviewed plan and yes outside this plan). Before the release head, or any later head with #165, runs with the flag on again (Step 4A), Tina gives a separate **[TINA YES]** for a separately reviewed reconciliation plan, and a reconciliation pass under that plan is recorded as passed: read-only, it establishes which still-retained daily aggregates count events whose raw rows `bd83734` pruned without a replay key, and it records a reviewed decision for each such aggregate row (Rollback, "After a Path B revert with the flag turned on again"). Any production write that a decision needs keeps its own yes. This plan provides no reconciliation statements. The full-revert deploy box above, the 1B.1/1B.3 checks, and the "Env flag: `IMPROVEMENT_SYSTEM_ENABLED=true`" box do not cover this box. If legacy collection never resumed, record "not applicable".
