# Bounded Improvement Production Switch-On Runbook

This runbook is a plan. It is not a deployment approval by itself.

**Authorization on record.** Tina Whatley, Nov 23, 2026, 11:43 AM CT (America/Chicago): "Build the drafts, and I approve overriding the patient-data rule so you can plan the production switch-on (each deploy still comes to me)."

**Later decisions on record.** Tina Whatley's decisions of Nov 23, 2026, 12:57 PM CT, relayed by Casey:

- The PHI gate may accept `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. This recognizes her 2026-06-02 approval of production iPhone two-way sync. It is implemented in draft PR #164 (branch `eddie/improvement-gate-override`).
- The switch-on ships from a release branch, `eddie/improvement-release-bd83734`. It is **not** a redeploy of `bd83734` and **not** a deploy of `main` (see "What `bd83734` Contains And What The Release Branch Adds").
- Analysis of behavior-only improvement events is approved (Step 6).

The release-branch head commit is written here as `RELEASE_HEAD_SHA_PLACEHOLDER`. The reviewed head commit of the #165 pull request (branch `eddie/improvement-analysis-job`) is written as `PR165_REVIEWED_SHA_PLACEHOLDER`; Release Branch Verification R3b uses it as the source of the reviewed `migrate.ts` hunk. Before this plan is used, the reviewer replaces every occurrence of each placeholder with the full 40-character SHA it names. If any occurrence of either placeholder is still there, stop.

None of these decisions covers running any step. They cover writing this plan and the related draft code. Every step marked **[TINA YES]** needs Tina's own, separate, explicit yes at the time it is run. A yes for one step does not carry over to the next step or to a later attempt.

Synthetic examples only. Do not put real names, patient identifiers, OIDC user IDs, account IDs, secret values, tokens, database URLs, raw logs, or screenshots in this file, in chat, in tickets, or in commits.

## Target

- Render service: `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`)
- Public API: `https://api.cliniccasemanager.app`
- Live commit: `bd83734ad374e3650861c6f634242e5142edf01d`, deploy `dep-da59u5qjobas73e1qi5g`, Aug 23, 2026. This comes from the Nov 23, 2026 read-only diagnosis (Render GET calls plus a `/health` probe). It is not re-read by this plan.
- Commit to deploy: `RELEASE_HEAD_SHA_PLACEHOLDER`, the head of `eddie/improvement-release-bd83734` (Step 3).
- The Render service ID and deploy ID above are non-secret infrastructure IDs. They are kept on purpose so the target can be checked exactly. They are not secrets, account IDs, or patient data.
- `autoDeploy` is off for this service (`deploy/render/web-sync-phi-production.yaml`).
- The Render build is the `sync-backend/Dockerfile`. Its only start command is `node dist/server.js`.

## What The Code Does

The facts below are from commit `bd83734`. The improvement route, the improvement stores, migration 035, and `server.ts` are byte-identical on `main`. The relevant parts of `config.ts` and `app.ts` did not change either. The release branch keeps every fact below. It adds one admin route, one env var, receipt-anchored event retention with one migration (`041`), and one reviewed migration-runner change (dotenv loading only), listed after the bullets.

- `IMPROVEMENT_SYSTEM_ENABLED` defaults to `false`. When it is not true, an `onRequest` hook answers every `/v1/improvement/*` route with `404 {"error":"not_found"}`. This happens before authentication. When the flag is on, a caller with no token gets `401 {"error":"authentication_required"}`.
- When the flag is on, `IMPROVEMENT_HASH_SECRET` must be at least 32 characters after trimming. If it is not, `loadConfig()` throws, the process exits, and the service does not boot.
- When the flag is on and `DATABASE_URL` is set, the server builds the CaseProof account store and the Postgres improvement store. It also starts retention maintenance once right away and then every 15 minutes.
- Every improvement route needs an OIDC token with app role `viewer` or higher. It also needs exactly one active `caseproof_account_memberships` row for the token's user ID, joined to an active `caseproof_accounts` row. Zero rows, or more than one, gives `403 {"error":"exact_active_membership_required"}`. The admin candidate, release, and rollback routes also need membership role `owner` or `admin`.
- The user ID is the raw value of the claim named by `OIDC_USER_ID_CLAIM`. The Blueprint sets that to `sub`.
- One upload batch holds 1 to 100 events. At `bd83734`, if any event in a batch has `occurredAt` more than 90 days old (or more than 5 minutes in the future), the server rejects the whole batch with `400`. The release branch drops the 90-day lower bound (see below).
- An authenticated `GET /v1/improvement/config` is not read-only on the database. The first call for an account inserts the built-in `builtin.v1` row into `improvement_workflow_configs`.

What the release branch adds, from the draft #165 diff (branch `eddie/improvement-analysis-job`). Re-check it on the release head ("Release Branch Verification"):

- `POST /v1/improvement/admin/analysis-runs`. It uses the same flag hook, the same `viewer` role check, the same exact-membership scope, and the same owner-or-admin check as the other admin routes. A human triggers each run. Nothing schedules it, and it never releases.
- `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`. It is empty by default. `loadConfig()` parses it at **every** boot, **even when `IMPROVEMENT_SYSTEM_ENABLED` is off**. A malformed value stops the server from booting, so the service does not go live (Step 6.2 lists the rules). At `bd83734` the variable is not read at all.
- Old behavior-only events are accepted. `POST /v1/improvement/events/batch` no longer rejects a batch because an event's `occurredAt` is more than 90 days old. Events of any age pass, as long as they pass the full schema validation. An event more than 5 minutes in the future, or a schema failure, still makes the whole batch fail with `400`. Inside an accepted batch, each event is stored on its own: an event ID the account already has counts as `already received` (`ON CONFLICT DO NOTHING`), and the rest are inserted. If a stored event with the same ID has different content, the whole batch rolls back with `409 improvement_event_replay_conflict`.
- Retention is anchored on server receipt. Each new event row gets `received_at` = the server's insert time and `expires_at` = the later of `occurredAt` and `received_at`, plus 90 days. So an event that waited on the phone for more than 90 days is kept for 90 days after it reaches the server. Before, it arrived already expired. The upload request itself no longer deletes expired rows. Only the 15-minute retention maintenance does.
- The analysis and summary windows did **not** move. They still count events whose `occurredAt` is inside the last 90 days at the time of the run. An old event can be stored and still be outside that window (Step 8.1).
- One migration, `041_improvement_event_receipt_retention.sql`. It drops the 035 check constraint `improvement_events_expiry` (`expires_at = occurred_at + 90 days`) and adds it back with two allowed forms: the 035 form, **or** `expires_at = GREATEST(occurred_at, received_at) + 90 days`. It adds no table or column, and it rewrites or deletes no row. Rows written under 035 keep their expiry. It is additive in effect: every row valid before stays valid, and `bd83734`'s own insert (the 035 form) still passes. **The release code needs it.** Without 041, the release head's insert breaks the 035 constraint for every event whose `occurredAt` is in the past, so every upload batch fails (the device keeps the batch and retries). Step 1B covers 041, and it is **blocked** today ("Release Branch Verification", R4 notes).
- Apart from 041's constraint change, the analysis run reads and writes only tables created by migration 035.
- One reviewed migration-runner change, in `sync-backend/src/db/migrate.ts`. It is not a migration. #165 moves dotenv loading from module scope to the migration CLI entry point. It removes the top-level `import "dotenv/config";` and adds `require("dotenv/config");` as the first line inside `if (require.main === module)`, plus four comment lines. Nothing else in the file changes: no SQL, no ledger, lock, or transaction logic. The only file added under `sync-backend/src/db/migrations/` is `041` (above). There is no `039` or `040`. Why this is safe here:
  - `npm run migrate` and `node dist/db/migrate.js` still load dotenv first, as before.
  - Importing `runMigrations` no longer reads a working-directory `.env` as a side effect. `src/server.ts` already starts with `import "dotenv/config";` at `bd83734`, so the server's boot (including `RUN_MIGRATIONS_ON_START`) loads the same env as before.
  - On Render there is no `.env` file in the image. The env comes from the service settings, so production behavior does not change either way.
  - The release must carry **only** this change in `migrate.ts`. On `main`, `migrate.ts` also has the `-- ccm:no-transaction` runner support that came with #149 (for migration 040). That support must **not** be on the release branch. Release Branch Verification R3b checks this.

## Resolved: The iPhone Gate Conflict (Historical Note)

In earlier rounds of this plan, Step 1A was known to FAIL. At `bd83734` and on `main`, `scripts/web-sync-phi-production-gate.mjs` fails `IPHONE_BIDIRECTIONAL_SYNC_ENABLED` unless it is `false`. But production has had `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` since 2026-06-02, with the owner's explicit approval (`phi-production-runbook.md`, PHI Production Resources). Two choices were offered then: a gate change, or a written waiver of the one check.

Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey) resolved it in favor of the gate change. Draft #164 changes the PHI gate as follows:

- An explicit `true` or an explicit `false` passes.
- A whitespace-padded value, an unset value, or an unrecognized value still fails.

The release branch contains #164. The waiver option is withdrawn. Step 1A now requires `PASS` from both scripts, run from the release-branch head.

**Never substitute `false` locally.** Setting `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=false` in a local env file to get a `PASS` would check a configuration that is not the production one. That would make the verification invalid. Use the real value, `true`.

**This is a procedural gate.** Neither gate script runs during the Render build or deploy. The Render image is built from `rootDir: sync-backend`, so it does not include the root `scripts/` directory. Its `tsc` build compiles only `sync-backend/src`, and the image copies only `dist/`, `node_modules/`, and one assets folder. It starts with `node dist/server.js`. No `.github/workflows` file runs either script. A failing gate does not stop a deploy. The stop exists only because this runbook says so, which means it depends on people following it.

## Pre-Checks (Read-Only)

None of these needs a yes. They are unauthenticated GETs that send no data.

```sh
curl -sS -i https://api.cliniccasemanager.app/health
curl -sS -i https://api.cliniccasemanager.app/v1/improvement/config
```

Expected:

- `/health`: HTTP `200`, `ok: true`, `buildCommit` = `bd83734ad374e3650861c6f634242e5142edf01d`.
- `/v1/improvement/config`: HTTP `404` with body `{"error":"not_found"}`. This means the flag is off. An unknown route gives the same body, but the route is known to exist at `bd83734`.

If `buildCommit` is anything else, stop. This plan assumes `bd83734` is live before Step 3.

### Release Branch Verification (Read-Only, Before Step 1)

This is a local, read-only `git` check, so it needs no yes. Anyone can run it in any clone of `tinatsntx/Clinic-Case-Manager`. It checks that `RELEASE_HEAD_SHA_PLACEHOLDER` is the commit this plan describes.

```sh
git fetch origin
BASE=bd83734ad374e3650861c6f634242e5142edf01d
REL=RELEASE_HEAD_SHA_PLACEHOLDER

# R1. The SHA is a commit on the pushed release branch.
git cat-file -t "$REL"                                  # expect: commit
git branch -r --contains "$REL"                         # expect: origin/eddie/improvement-release-bd83734
git rev-parse origin/eddie/improvement-release-bd83734  # expect: equals $REL (the reviewed head)

# R2. It is bd83734 plus release commits only: no main commits, no merges.
git merge-base --is-ancestor "$BASE" "$REL" && echo base-ok
test "$(git merge-base origin/main "$REL")" = "$BASE" && echo no-main-commits
git rev-list --merges "$BASE..$REL" | wc -l             # expect: 0
git log --oneline "$BASE..$REL"                         # expect: only the reviewed #164 and #165 squash commits

# R3. Changed paths are limited to docs, the two gate scripts, improvement server files and tests,
#     the one reviewed migration-runner file (checked by blob ID in R3b), and migration 041 (checked in R4).
git diff --name-only "$BASE" "$REL" | grep -Ev '^(docs/|scripts/web-sync-(phi-production-gate|production-preflight)\.mjs$|sync-backend/tests/|sync-backend/scripts/improvement-[a-z-]+\.(mjs|ts)$|sync-backend/\.env\.example$|sync-backend/src/config\.ts$|sync-backend/src/db/migrate\.ts$|sync-backend/src/db/migrations/041_improvement_event_receipt_retention\.sql$|sync-backend/src/routes/improvement\.ts$|sync-backend/src/platform/(improvement[A-Za-z]*|postgresImprovementStore)\.ts$)'
                                                        # expect: no output

# R3b. migrate.ts is byte-for-byte the bd83734 file with exactly the reviewed #165 hunk applied.
#      The expected blob is built in a throwaway index file. No branch, ref, index, or working-tree
#      file of the clone is changed.
PR165=PR165_REVIEWED_SHA_PLACEHOLDER
git cat-file -t "$PR165"                                # expect: commit
R3B_TMP=$(mktemp -d)
GIT_INDEX_FILE="$R3B_TMP/index" git read-tree "$BASE"   # expect: no output
git diff "$(git merge-base origin/main "$PR165")" "$PR165" -- sync-backend/src/db/migrate.ts \
  | GIT_INDEX_FILE="$R3B_TMP/index" git apply --cached  # expect: no output (any error is a stop)
EXPECTED_MIGRATE=$(GIT_INDEX_FILE="$R3B_TMP/index" git rev-parse :sync-backend/src/db/migrate.ts)
ACTUAL_MIGRATE=$(git rev-parse "$REL:sync-backend/src/db/migrate.ts")
test "$EXPECTED_MIGRATE" = "$ACTUAL_MIGRATE" && echo migrate-blob-ok
                                                        # expect: migrate-blob-ok
rm -rf "$R3B_TMP"
git diff --numstat "$BASE" "$REL" -- sync-backend/src/db/migrate.ts
                                                        # expect: 5	1	sync-backend/src/db/migrate.ts (supporting check)
git grep -n 'noTransaction\|ccm:no-transaction\|hasSingleStatement' "$REL" -- sync-backend/src/db/migrate.ts
                                                        # expect: no output (that runner support is main-only)

# R4. Migrations: 001..038 unchanged from bd83734, plus exactly 041 (the reviewed #165 file),
#     and no 039 or 040. No build or deploy-config change.
git diff --name-status "$BASE" "$REL" -- sync-backend/src/db/migrations
                                                        # expect exactly one line:
                                                        # A	sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql
git ls-tree --name-only "$REL" sync-backend/src/db/migrations/ | tail -3
                                                        # expect, in this order:
                                                        # sync-backend/src/db/migrations/037_caseproof_account_membership_active_scope.sql
                                                        # sync-backend/src/db/migrations/038_caseproof_synthetic_vision_asset_acceptance.sql
                                                        # sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql
git ls-tree --name-only "$REL" sync-backend/src/db/migrations/ | grep -E '/0(39|40)_'
                                                        # expect: no output
test "$(git rev-parse "$REL:sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql")" \
   = "$(git rev-parse "$PR165:sync-backend/src/db/migrations/041_improvement_event_receipt_retention.sql")" \
  && echo migration-041-matches-reviewed
                                                        # expect: migration-041-matches-reviewed
git diff --quiet "$BASE" "$REL" -- sync-backend/package.json sync-backend/package-lock.json sync-backend/Dockerfile sync-backend/tsconfig.json deploy/ .github/ && echo build-unchanged

# R5. Improvement routes: the six bd83734 routes plus admin/analysis-runs, each with the flag hook.
git grep -n 'app\.\(get\|post\)("/v1/improvement' "$REL" -- sync-backend/src/routes/improvement.ts
                                                        # expect: 7 lines, each containing { onRequest
```

Continue only if every line gives the expected result. Any other result means the head is not the reviewed release, so stop. In particular, any migration change other than the one added `041`, a `039` or `040` file, a `041` blob that differs from the reviewed #165 file, any path that R3 prints, a `git apply` error in R3b, or a missing `migrate-blob-ok` or `migration-041-matches-reviewed` is a stop.

Why R3b compares blob IDs. A line filter on `git diff` output drops the hunk locations. It would accept the reviewed lines placed somewhere else in the file, for example `require("dotenv/config");` outside the `if (require.main === module)` block. Comparing the release file's blob ID with the blob ID of "the `bd83734` file plus the reviewed #165 hunk" checks content and position together. The hunk comes from the reviewed #165 commit against its own `main` merge base, so it holds only #165's change, not `main`'s `noTransaction` runner support. `git apply` uses the hunk context, so it places the change at the same spot in the `bd83734` file even though the line numbers differ from `main`. It refuses the hunk if the context does not match.

R3b assumes `PR165_REVIEWED_SHA_PLACEHOLDER` is not yet on `main`. If it is already an ancestor of `origin/main` (for example after Step 1B.2 method 1), its merge base is itself, the diff is empty, and `git apply` errors. That is a stop. Re-describe the reviewed hunk's base commit here before running R3b.

**R4 notes: the release head's own migration runner refuses this directory.** R4 passing means the release carries exactly the reviewed 041. It does **not** mean that anything can apply it. The runner (`sync-backend/src/db/migrate.ts`, the same logic at `bd83734`, on the release head, and on `main`) has two sequence rules:

- `loadMigrationFiles` requires the migration files to be numbered `001` to N with no gap. A directory with `038` and then `041` makes it throw `Migration sequence is missing version 039.` **before it connects to any database**.
- `verifyMigrationLedger` requires the applied rows in `ccm_schema_migrations` to be `1` to N with no gap. It also requires every applied version to have the same file name and checksum in the release.

So on the release head:

- `npm run migrate` and `node dist/db/migrate.js` stop with that error, and apply nothing.
- With `RUN_MIGRATIONS_ON_START=true`, the server stops at boot with that error, so the deploy does not go live. (With `false`, the expected value, the runner does not run at boot, so the gap does not affect boot.)
- Applying 041 some other way and adding its ledger row by hand would leave the ledger at `1..38, 41`. Every later runner, including `main`'s when it applies `039` and `040`, would then stop with `Migration ledger is missing version 039.`
- Applying 041's SQL by hand **without** a ledger row would put the schema out of step with the ledger. A later `main` runner would run 041 a second time.

Step 1B therefore keeps the 041 schema write **blocked** until one apply method has been reviewed and approved. Step 3 does not start until Step 1B's post-check passes.

What was checked while this plan was written (Nov 23, 2026, local clone, no network):

- At that time, the release branch held only the #164 squash (`bbefdbc8`). R2, R3, and the R4 of that time (which required no migration change) passed for it. Its diff against `bd83734` touched only `docs/`, the two gate scripts, and three `sync-backend/tests/` files, and no `sync-backend/src` file.
- The #165 diff (branch `eddie/improvement-analysis-job` at `f4658401`, against `main`) passed the R3 filter above, added no migration at that commit, and gave 7 routes under R5. Its only file outside the improvement paths is `sync-backend/src/db/migrate.ts`. Its `migrate.ts` hunk is exactly the dotenv move described in "What The Code Does". That hunk applies cleanly to the `bd83734` copy of `migrate.ts`. Building the R3b expected blob from the #165 working head of that day gave a file with 1 line removed and 5 added against `bd83734`, with `require("dotenv/config");` as the first line inside `if (require.main === module)`. The #165 branch tip's own `migrate.ts` blob was different, as intended, because it also carries `main`'s runner support.
- The `migrate.ts` diff from `bd83734` to the #165 branch tip is **larger** than the #165 hunk, because that branch is based on `main` and so also carries `main`'s `noTransaction` runner support. A release built by merging that branch, which brings in `main` commits, instead of squashing only the #165 diff onto `bd83734`, would fail R2 and R3b. That is the intended stop.
- A local simulation of the release head passed R2, R3, R3b, the R4 of that time (no migration change), and R5 (7 routes). It was built in a throwaway clone: the #164 release squash `bbefdbc8`, plus the #165 diff at `f4658401` applied as one commit. It was never pushed, and it is not `RELEASE_HEAD_SHA_PLACEHOLDER`. With the #165 branch tip used in place of the squash, R3b printed the `noTransaction` lines, as intended.
- #165 was still being revised. If its final `migrate.ts` hunk differs from the one described here, the reviewed change must be re-described here and re-reviewed before this plan is used. R3b then checks the release against that reviewed hunk.
- Later on Nov 23, the #165 working draft (not yet committed; its branch head was `35c6f9e6`) added receipt-anchored retention and migration `041`, as described in "What The Code Does". This plan was revised to cover it (R3 filter, R4, Step 1B, Rollback). Because 041 was not committed yet, its R4 blob check has not been run against a real `PR165_REVIEWED_SHA_PLACEHOLDER`.
- The runner refusal in the R4 notes was reproduced locally. The local release draft (`#164` and `#165` squashed onto `bd83734`, head `ab98f77d`, never pushed) was copied to a throwaway directory, and the #165 working copy of `041` was added to its migrations. Calling `runMigrations` with a pool factory that throws gave `Migration sequence is missing version 039.`, raised before the pool was reached. The same tree without `041` reached the pool factory. No database was contacted.
- The release draft `ab98f77d` itself did not carry `041` yet, so it would fail the new R4.
- The final head with #165 squashed onto `bd83734` did not exist yet. So the checks above must be run on `RELEASE_HEAD_SHA_PLACEHOLDER` itself.

### Migration-On-Start Flags (Confirm With Tina, Do Not Change)

Before any deploy, Tina reads these names and values in the Render dashboard Environment tab. Nobody changes them as part of this runbook.

| Name | Who reads it | Effect |
| --- | --- | --- |
| `RUN_MIGRATIONS_ON_START` | The server, at boot | If `true` and `DATABASE_URL` is set, the server runs every pending migration before it listens. The Blueprint value is `"false"`. |
| `ALLOW_AUTO_MIGRATIONS` | Only `scripts/web-sync-production-preflight.mjs` | An acknowledgement for the manual preflight. It has no effect on boot. |
| `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` | Only `scripts/web-sync-phi-production-gate.mjs` | An approval marker for the manual PHI gate. It has no effect on boot. |

What this means for migrations 035 (`035_bounded_improvement_system.sql`) and 041 (`041_improvement_event_receipt_retention.sql`):

- **If `RUN_MIGRATIONS_ON_START=false` (expected):** the deploy does not touch the schema. Migration 035 must already be applied. Nothing checks the schema at boot, so a missing 035 does not stop the service from booting. Instead, the first retention-maintenance run logs `Bounded improvement retention maintenance failed.` right after boot, and authenticated improvement requests return `500`. Step 5 is what proves 035 is present. Migration 041 is not applied by the deploy either. It must be in place **before** Step 3, through Step 1B. Without it, every upload batch fails ("What The Code Does").
- **If `RUN_MIGRATIONS_ON_START=true`:** the runner from the release-branch tree (the same runner logic as `bd83734`; only its dotenv loading moved, R3b) reads the migration directory before anything else. The release directory is `001`–`038` plus `041`, so the runner stops with `Migration sequence is missing version 039.` before it connects ("R4 notes"). The process exits and the deploy does not go live. It applies nothing, so 041 is **not** applied this way. (Without the gap, the runner would take a Postgres advisory lock, check the append-only `ccm_schema_migrations` ledger, and apply every pending migration, which could include 035–038, not just 035. Migration 037 fails closed if any user already has more than one active membership in one account.) Running migrations against the PHI database is a separate approved migration window (`docs/caseproof-production-migration-execution-plan.md`; `phi-production-runbook.md` "Backend Env"). This runbook does not include that window. If the value is `true`, stop and ask Tina. Do not set it to `true` to apply 041.

**Recommended:** run Step 5 (read-only) before Step 1. It does not depend on the flag, and it shows early whether 035 and the membership row exist. If 035 is missing, stop. A migration window with its own **[TINA YES: migration window]** comes first. That window is outside this runbook.

### Saving Env Changes Without A Deploy (Required Before Any Save)

On Jun 2, 2026, a saved env change on this service started a deploy of the then-current `main` (`phi-production-runbook.md`, cutover status). `main` is not the code that should run (see Step 3). The service's linked branch stays `main` through this whole plan, because Step 3 deploys a specific commit and does not change the linked branch. So any deploy that an env save triggers would build `main`, not the release.

Before Tina saves **any** env change in this runbook, she first opens the Render Environment editor and confirms that it offers a save option that does not start a deploy. She confirms this before typing or pasting a value. "Any env change" means all of these:

- the secret (Step 1);
- the flag (Step 2);
- `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (Step 6.2);
- every Rollback change.

- If such an option is there, use only that option. Do not pick any option that saves and deploys.
- If the editor offers only save-and-deploy, **stop before saving**. Do not save. Ask Tina how to proceed. A save that deploys `main` is exactly what this runbook must avoid.
- After each save, Tina checks the service Events list. If a deploy started anyway, treat it as the wrong commit (Step 4) and ask Tina before doing anything else.

## Step 1 — Enter The Hash Secret [TINA YES: secret entry]

Prerequisite: "Release Branch Verification" passed for `RELEASE_HEAD_SHA_PLACEHOLDER`, and no placeholder is left in this file. Without that, stop here. Do not generate or enter the secret.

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

At `bd83734` and on `main`, `scripts/web-sync-phi-production-gate.mjs` and `scripts/web-sync-production-preflight.mjs` FAIL unless `IMPROVEMENT_SYSTEM_ENABLED=false`. Both are in `phi-production-runbook.md` "Required Sequence" (steps 4 and 9).

The release branch contains #164, which changes both scripts:

- Both accept `IMPROVEMENT_SYSTEM_ENABLED=true` when `IMPROVEMENT_HASH_SECRET` is at least 32 characters after trimming. The same rule is in `config.ts`.
- With the flag `true`, the preflight runs the PHI gate. It also runs four target checks:
  - `VITE_API_BASE_URL`, `CORS_ORIGIN`, and `VITE_OIDC_REDIRECT_URI` must match `PHI_API_ORIGIN`, `PHI_WEB_ORIGIN`/`PHI_CORS_ORIGIN`, and `PHI_ENTRA_REDIRECT_URI`.
  - The effective `DATABASE_URL` host, port, and database name must equal three non-secret declarations: `PHI_DATABASE_HOST`, `PHI_DATABASE_PORT` (optional, default `5432`), and `PHI_DATABASE_DB_NAME`. The host match ignores case and a trailing root dot. A missing or malformed declaration fails and names only that variable.
  - `DATABASE_URL` fails if it contains a raw space, a control character, or a malformed percent escape. A percent escape in its database-name part also fails, unless the database name that `pg` itself would select equals the declaration. (The preflight loads the `pg-connection-string` parser from `sync-backend/node_modules` for that check. If the parser is not installed, any `%` in the database-name part fails closed.)
  - A `DATABASE_URL` that is a Unix socket, loopback, or a known non-PHI host, user, or database still fails. Database findings name the variable only, never a value.
- The PHI gate accepts `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true` or `false` (Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT, relayed by Casey). A padded or unset value fails.

So against the real production env, both scripts are expected to `PASS`. Step 2 does not start until both have reported `PASS`:

1. Tina uses a local checkout of exactly `RELEASE_HEAD_SHA_PLACEHOLDER`, and confirms it with `git rev-parse HEAD`. Do not use a checkout of `main`, `bd83734`, or the #164 branch alone. The scripts are not in the Render Docker image, so this check does not change what is deployed.
2. On her own machine, Tina updates the two untracked gate env files that `phi-production-runbook.md` already uses, at the checkout root. Both match `.env.*.local` in `.gitignore`.
   - `.env.phi-production-preflight.local` is for the preflight.
   - `.env.phi-production.local` is for the PHI gate.

   Each file holds the current production values from their three sources (see "Manual file-to-production match" below: the backend service env, the web static site's build env, and the deployed web CSP), plus the proposed changes: `IMPROVEMENT_SYSTEM_ENABLED=true` and the Step 1 `IMPROVEMENT_HASH_SECRET`. If Step 6 ordering B is chosen, add the proposed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` value too, so that the files match the proposed env. Tina enters the values herself. Nobody else sees them, and the files are never committed, attached, or pasted anywhere.

   **Database declarations (preflight file).** With the flag `true`, the preflight also needs the three non-secret PHI database declarations in `.env.phi-production-preflight.local`. The PHI gate does not read them. Tina reads them herself in the Render dashboard, from the **connection details of the PHI production database resource** that `PHI_DATABASE_NAME` names:

   - `PHI_DATABASE_HOST`: the bare hostname only, with no scheme, port, user, password, or path. Render lists an **internal** and an **external** hostname for the database. Use the one that the backend's **actual** `DATABASE_URL` on `srv-d8es4ahkh4rs73ccgldg` uses. Tina checks which one privately, by looking at the host part of that `DATABASE_URL` on her own screen. Do not assume either one. (A Blueprint `fromDatabase` connection string is normally the internal one, but that is not proof.) If the host in `DATABASE_URL` is neither of the two listed hostnames, stop: the backend is not pointed at that database resource.
   - `PHI_DATABASE_DB_NAME`: the Postgres database name, exactly as the connection details show it, typed as plain text. It is **not** the Render resource name in `PHI_DATABASE_NAME`. Do not percent-encode it. The preflight rejects raw spaces and percent escapes in the database name. If the real database name contains a space or a `%`, stop and ask Tina. Do not edit `DATABASE_URL` or the declaration to make the check pass.
   - `PHI_DATABASE_PORT`: optional. Leave it out when the port for the chosen hostname is `5432`, which is the default. Otherwise set it to the port shown for that same hostname.

   Copy these three from the connection-detail fields. Never build them by cutting pieces out of a copied `DATABASE_URL`. The full `DATABASE_URL`, with its password, goes **only** into the untracked env file, as a current backend value. It is never copied, pasted, or typed anywhere else: not into chat, a note, a ticket, a screenshot, or another file. The three declarations are not secrets, but they are still not written down outside the env file. They are gate-only declarations: they are not set on any Render service.
3. From `sync-backend/` in that checkout, run both scripts **with a scrubbed environment**. On the release head, both scripts build their input as the invoking process env with the file merged **over** it (`{ ...process.env, ...fileEnv }`). So with a normal shell, a variable that is missing from both Render and the file could still be supplied by Tina's shell, and the script could report `PASS` on a value production does not have. `env -i` starts `node` with an empty environment. Only `PATH` is passed, so the shell can find `node`. Everything else the scripts check comes from the reviewed env file. Call `node` directly, not `npm run`, because npm adds its own `npm_*` variables to the environment.

   ```sh
   # Sanity check 1: names (not values) that node still sees in the scrubbed environment.
   env -i PATH="$PATH" node -e 'console.log(Object.keys(process.env).sort().join("\n"))'
                                                        # expect: PATH, plus at most a few launcher names such as PWD
   # Sanity check 2: none of those names is one the scripts read. Names only.
   comm -12 \
     <(env -i PATH="$PATH" node -e 'console.log(Object.keys(process.env).sort().join("\n"))' | sort) \
     <(grep -ohE '\b[A-Z][A-Z0-9_]{3,}\b' ../scripts/web-sync-production-preflight.mjs ../scripts/web-sync-phi-production-gate.mjs | sort -u)
                                                        # expect: no output
   env -i PATH="$PATH" node ../scripts/web-sync-production-preflight.mjs --env-file ../.env.phi-production-preflight.local
   env -i PATH="$PATH" node ../scripts/web-sync-phi-production-gate.mjs --env-file ../.env.phi-production.local
   ```

   These are the same scripts that `npm run preflight:production` and `npm run preflight:phi-production` call (`sync-backend/package.json`). Do not use the `npm run` forms for this step.

   Sanity check 1 can show a few extra names besides `PATH`, because some `node` launchers (version-manager shims or wrapper scripts) set their own variables. That is acceptable only if sanity check 2 prints nothing. If sanity check 2 prints any name, for example `NODE_ENV`, the launcher is injecting a value the scripts check: stop, and use a `node` binary that does not. A `PASS` from a run that was not scrubbed does not count for Step 1A.

   This was tried while the plan was written, on a local simulation of the release head with an empty synthetic env file. Both scripts ran in this form and reported `FAIL` (for example `NODE_ENV` and `AUTH_MODE` unset), which shows that nothing leaked in from the shell.

   Run `npm ci` in `sync-backend/` of that checkout first, so the preflight can load the `pg-connection-string` parser for its database-name check. This installs packages on Tina's machine only. It touches no production service.

   Both scripts only read the process env and the file. They import only Node built-ins (`node:fs`, `node:module`, `node:path`, `node:url`), plus that parser from `sync-backend/node_modules`. They make no network or database calls. Their reports print variable names, safe hostnames, and actions, never secret values. Share only `PASS`/`FAIL` and the names of any failed checks.
4. Never commit the files. `phi-production-runbook.md` says: "Do not commit tokens or env files."

Rules for this step:

- The env files hold the **real** production values. That includes `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`, written exactly as `true` with no padding. Never change it to `false` to get a `PASS` ("Resolved: The iPhone Gate Conflict").
- Both scripts must report `PASS`. Any `FAIL` stops Step 2, including a FAIL for a check unrelated to improvement. Resolving unrelated failures is outside this runbook. There is no waiver path.
- The gate scripts do not check `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`. Its format is checked by Step 6.1 and by the server at boot.

**Manual `DATABASE_URL` match (required).** The preflight now compares the effective `DATABASE_URL` host, port, and database name with `PHI_DATABASE_HOST`, `PHI_DATABASE_PORT`, and `PHI_DATABASE_DB_NAME`. That check is only as good as the declarations. The preflight cannot tie them to `PHI_DATABASE_NAME`, because that is a Render resource name. So Tina also confirms, privately, both of these:

- the three declarations were read from the connection details of the PHI production database resource that `PHI_DATABASE_NAME` names, and not from `DATABASE_URL` or from any other database;
- `PHI_DATABASE_HOST` is the hostname (internal or external) that `DATABASE_URL` on `srv-d8es4ahkh4rs73ccgldg` actually uses.

Record only `pass` or `fail`. If it cannot be confirmed, it is `fail`. Never write down, paste, screenshot, or read aloud any value, host, user, or database name.

**Manual file-to-production match (required, three sources).** The scrubbed run proves that nothing came from the shell. It does not prove that the files match production. A variable that is in production but missing from a file is read as unset, and an unset value can pass where the production value would fail. The scripts check values that live in three different places, so each value is compared with the place it really comes from. Comparing everything with the backend's Environment tab is **not** enough: `VITE_*` values and the CSP are not backend settings.

To get the list of names the scripts read, run this from the checkout root. It prints names only, from the scripts' source, and touches no env file. Some entries are plain words such as `PASS` or `FAIL`. They are not in production and can be ignored.

```sh
grep -ohE '\b[A-Z][A-Z0-9_]{3,}\b' scripts/web-sync-production-preflight.mjs scripts/web-sync-phi-production-gate.mjs | sort -u
```

Sort each name on that list into exactly one source:

| Source | Names | Where Tina compares, privately |
| --- | --- | --- |
| **(a) Backend runtime env** | Every name that is a service env var of the backend, for example `NODE_ENV`, `AUTH_MODE`, `CORS_ORIGIN`, `DATABASE_URL`, the `OIDC_*` names, the feature flags, `IMPROVEMENT_*` | The Environment tab of the backend service `clinic-case-manager-sync-backend-phi-production` (`srv-d8es4ahkh4rs73ccgldg`) |
| **(b) Web build env** | Every `VITE_*` name the scripts read: `VITE_API_BASE_URL`, `VITE_AUTH_MODE`, `VITE_DEV_AUTH_ENABLED`, `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID`, `VITE_OIDC_REDIRECT_URI`, and any other `VITE_*` name on the list | The Environment (build) settings of the deployed web static site `clinic-case-manager-web-phi-production`. The Nov 23 diagnosis lists the sibling web service as `srv-d8es4b42m8qs7399dp00`. Tina confirms in the dashboard that this is that static site before comparing. |
| **(c) Deployed web CSP** | `CSP_CONNECT_SRC` (use only this name; leave `WEB_CSP_CONNECT_SRC` and `RENDER_CSP_CONNECT_SRC` out of the file) | The `connect-src` directive of the `Content-Security-Policy` header that the live web origin actually serves (command below) |

Rules for each source:

- **(a) Backend.** Every name in source (a) that is set on the backend service is in the file, with the same value. Every source (a) name in the file is set on the backend with the same value. The only allowed differences are the proposed changes listed below.
- **(b) Web build.** The scripts check these values, but the backend never reads them. They are baked into the static site's JavaScript bundle **at build time**. So the file value must equal the static site's build setting, and that setting must be the one the live bundle was built with. Tina checks the static site's Events list: if any environment change was saved after the static site's currently live deploy, the live bundle may have been built with older values, and the result is `fail`. Every source (b) name that is set on the static site is in the file with the same value, and every source (b) name in the file is set there with the same value. There are no allowed differences for source (b).
- **(c) CSP.** `CSP_CONNECT_SRC` in the file must list exactly the sources of the live header's `connect-src` directive, in any order, with nothing added or left out. Read the live header with one unauthenticated, read-only request. It sends no data, and the header is public:

  ```sh
  curl -sS -I https://www.cliniccasemanager.app/ | grep -i '^content-security-policy:' | grep -oiE 'connect-src[^;]*'
  ```

  The result prints only the public `connect-src` origins. If the header is missing, has no `connect-src`, or differs from the file, the result is `fail`. The static site's header setting in the dashboard is supporting evidence only. The live header is what browsers enforce.
- **Every variable in the file belongs to source (a), (b), or (c), or is a gate-only declaration or marker.** Gate-only names are not service env vars. They are:
  - the resource-name, attestation, and approval names in the template under "PHI Resource Gate Env" in `phi-production-runbook.md`, for example the `PHI_*_CONFIRMED` and `PHI_DATABASE_HAS_*` attestations, `PHI_*_SERVICE_NAME`, `PHI_DATABASE_NAME`, the `PHI_*_ORIGIN` and `PHI_ENTRA_REDIRECT_URI` targets, and the `*_OWNER_APPROVED_WINDOW` and `PHI_AUTO_MIGRATIONS_APPROVED_FOR_THIS_DEPLOY` approval markers;
  - the database declarations `PHI_DATABASE_HOST`, `PHI_DATABASE_DB_NAME`, and `PHI_DATABASE_PORT`, checked by the manual `DATABASE_URL` match above.

  Any other name that is in the file but in none of the three sources is a mismatch.
- **Allowed differences, source (a) only, and only these.** At this point the flag is still off on the backend (Step 2 has not run), so the files are expected to differ from the backend in exactly these ways:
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

## Step 1B — Production DB Schema Write: Migration 041 [TINA YES: prod DB read] [TINA YES: prod DB schema write] [TINA YES: prod DB read]

**Status: the write is BLOCKED.** No apply method has been reviewed. The release head's own migration runner refuses its migration directory ("R4 notes"). Run the 1B.1 pre-check, then stop at 1B.2 until Tina approves one reviewed method. Steps 3 and later do not start until 1B.3 passes.

Why this is its own step. The release code writes the receipt-anchored expiry, and only 041 allows it ("What The Code Does"). The deploy does not apply 041 (`RUN_MIGRATIONS_ON_START=false`), and must not be made to (`true` stops the boot). So 041 is a separate production schema write, done **before** Step 3. It can be done while `bd83734` is still live, with the flag on or off, because `bd83734`'s own insert still passes the new constraint.

These are three separate yeses: the pre-check read, the schema write, and the post-check read.

### 1B.1 Read-Only Pre-Check [TINA YES: prod DB read]

Tina, or someone she names, opens a `psql` session to the PHI production database, using the Step 5 session rules: start `psql` without `-a`, `-e`, `-E`, or `-L`, and do not set `ECHO` to `queries` or `all`. This block contains no identifiers and enters no values. It reads only schema metadata: migration file names, version numbers, apply times, and one constraint definition. Paste it as a whole:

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

ROLLBACK;
```

Expected before the write:

- 1B-a: `has_migration_ledger = t`.
- 1B-b: `applied_rows = 38` and `max_version = 38`.
- 1B-c: exactly four rows, `35` to `38`, with the release file names `035_bounded_improvement_system.sql`, `036_caseproof_synthetic_vision_facilitated_observations.sql`, `037_caseproof_account_membership_active_scope.sql`, and `038_caseproof_synthetic_vision_asset_acceptance.sql`.
- 1B-d: one row, with definition `CHECK ((expires_at = (occurred_at + '90 days'::interval)))`. That is the 035 form, as PostgreSQL 16 prints it from the 035 SQL (checked on a local synthetic database).

Stop and ask Tina if:

- there is no ledger, or `applied_rows` differs from `max_version` (a gap), or `max_version` is below `38`. The ledger is not in the state this plan assumes;
- `39` or `40` is in the ledger. A separate window has already applied `main` migrations. The release runner would then refuse that ledger with `Applied migration 039_… is missing from this release.` if it ever ran, and the method choice in 1B.2 changes. This plan needs a revision first;
- 1B-d returns no row. `improvement_events` or its constraint is missing, so 035 is not applied (Step 5).

If `41` is already in the ledger with file name `041_improvement_event_receipt_retention.sql`, and 1B-d already shows the 1B.3 definition, skip 1B.2. Record that and go to 1B.3.

Share only `pass` or `fail` and the version numbers. The output holds no account, user, or patient data, but do not paste it anywhere either.

### 1B.2 The Schema Write [TINA YES: prod DB schema write] — BLOCKED

Do **not** run the 041 SQL by hand in `psql`. Do **not** insert a `ccm_schema_migrations` row by hand. Do **not** set `RUN_MIGRATIONS_ON_START=true`. Do **not** run `npm run migrate` from the release head: it stops with `Migration sequence is missing version 039.` and applies nothing ("R4 notes").

Any apply method must:

- apply the reviewed 041 file byte for byte (the runner checks its SHA-256 checksum), in one transaction, with its ledger receipt written in the **same** transaction;
- leave the ledger without gaps, so that later runners, including `main`'s, keep working;
- run inside a separately approved PHI migration window (`docs/caseproof-production-migration-execution-plan.md`), with a backup or snapshot confirmed first;
- keep `DATABASE_URL` in the untracked env file or the runner's environment only, never on a command line, in chat, or in a log.

The ways to unblock it, for Tina and the reviewers to choose from. Each one needs its own review:

1. **Recommended: apply 041 in its natural place on `main`.** Land #165, with 041, on `main`, after `039` and `040`. Then, in one reviewed PHI migration window, `main`'s runner applies `039`, `040`, and `041` in order. The ledger stays without gaps and matches `main`. The cost: this also applies `main`'s `039` and `040` to the PHI database (`cdl_cases.sync_xid` and a concurrent index, which needs `main`'s no-transaction runner support). This plan has avoided them so far ("Why not `main`"). The window's review must cover them, including whether they are safe while the release code is live. After that window, the release runner (files up to `038` plus `041`) would refuse the ledger if it ever ran. So `RUN_MIGRATIONS_ON_START` must stay `false` while the release head is live, which this plan requires anyway. 1B.1 then expects `39` and `40` too, so this plan needs a small revision for this route.
2. **A runner change that allows a gap.** This is a code change to `migrate.ts`, which R3b would then have to cover. It loosens a safety rule for every migration, so it needs its own review.
3. **Ship without 041.** Remove 041 and the receipt-anchored insert from the release, and go back to the 035 expiry. No schema write is needed. But then an event more than 90 days old is stored already expired, and the next retention run deletes it. The old backlog is not kept (Step 8.1).

Renumbering 041 into the release gap (as `039`) does **not** work. `main` already has a different `039`, and the runner stops on a renamed version.

The yes for 1B.2 names the method, the window, and the backup. A yes for 1B.1 or 1B.3 does not cover it.

### 1B.3 Read-Only Post-Check [TINA YES: prod DB read]

After the approved write, re-run the 1B.1 block unchanged in a fresh session. Expected:

- 1B-b: `applied_rows` equals `max_version`, with no gap.
- 1B-c: a row for `41` with file name `041_improvement_event_receipt_retention.sql`. The other rows are exactly as 1B.1 expected, plus whatever the approved method was reviewed to add (for method 1, `39` and `40`).
- 1B-d: one row, with definition
  `CHECK (((expires_at = (occurred_at + '90 days'::interval)) OR (expires_at = (GREATEST(occurred_at, received_at) + '90 days'::interval))))`.
  That is what PostgreSQL 16 prints after the reviewed 041 SQL is applied to the 035 form (checked on a local synthetic database). A different text is a stop: ask Tina before Step 3.

Record the date, the method, and `pass`/`fail` only.

## Step 2 — Enable The Flag [TINA YES: env change]

Prerequisites:

- Step 1 is done.
- Step 1A recorded `PASS` from both scripts, run with the scrubbed environment, plus `pass` for the manual `DATABASE_URL` match and `pass` for all three manual file-to-production matches: (a) backend env, (b) web build env, and (c) deployed CSP. They were run from a checkout of `RELEASE_HEAD_SHA_PLACEHOLDER`, against the proposed env, with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`.

If any of these is missing, or Step 1A was run from another commit, do not start Step 2.

Tina first confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If the editor offers only save-and-deploy, stop before saving. Then she sets `IMPROVEMENT_SYSTEM_ENABLED=true` on the same service, using only the save-without-deploy option.

If the service is synced from a Render Blueprint, a later Blueprint sync would likely set the flag back to `"false"`, because `deploy/render/web-sync-phi-production.yaml` pins it. This plan does not verify whether Blueprint sync is used.

## Step 3 — Deploy The Release-Branch Head [TINA YES: deploy]

Prerequisite: Step 1B.3 recorded `pass` (migration 041 is applied, with its ledger receipt and the two-form constraint). While Step 1B is blocked, Step 3 is blocked too. Without 041, the release head would boot, but every upload batch would fail.

Tina deploys exactly `RELEASE_HEAD_SHA_PLACEHOLDER` from the Render dashboard:

1. Open `srv-d8es4ahkh4rs73ccgldg`.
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
- dependency and validation changes.

Code on `main` queries `cdl_cases.sync_xid` (`sync-backend/src/db/postgres.ts`). Migration 039 adds that column. If 039 has not been applied to the PHI database, those queries fail. `RUN_MIGRATIONS_ON_START=false` only says what boot will do. It does not say which migrations a separate window has already applied, and this plan has not checked whether 039 is present. With migrations on, a `main` deploy would run any pending 039 and 040 against PHI rows without their own review. The release branch avoids both: it contains no `main` commits, it does not use `sync_xid`, and its migration set is `001`–`038` plus only `041`, with no `039` or `040` (Release Branch Verification, R2 and R4). Getting 041 itself into the database is Step 1B.

**Step 6 ordering B.** If Tina chose ordering B in Step 6, `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` was saved before this deploy, so this one deploy loads it too. A malformed value would stop the boot (Step 4).

## Step 4 — Verify (No Yes Needed)

These are the same unauthenticated GETs as the pre-checks.

```sh
curl -sS -i https://api.cliniccasemanager.app/health
curl -sS -i https://api.cliniccasemanager.app/v1/improvement/config
```

| Result | Meaning | Action |
| --- | --- | --- |
| `/health` `200`, `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`, and config `401 {"error":"authentication_required"}` | Flag is on, the secret is accepted, and the release head is live | Continue |
| Config `404 {"error":"not_found"}` | Flag is still off, or the deploy did not pick up the env change | Re-check Step 2 and the deploy event. Do not loop deploys without a yes. |
| `/health` fails, `5xx`, or the deploy fails to boot | Most likely the secret is missing or shorter than 32 characters. With ordering B, it may also be a malformed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (Step 6.3 lists the log messages). | Go to Rollback |
| `buildCommit` = `bd83734…` after the deploy | The deploy most likely failed, and the previous commit may still be serving. Check the deploy event and its log. | Do not redeploy without a yes. Go to Rollback. |
| `buildCommit` is any other value | The wrong commit was deployed | Go to Rollback |

`buildCommit` is the server's `RENDER_GIT_COMMIT`, which Render sets to the deployed commit.

Optional, read-only: Tina checks the deploy logs for `Bounded improvement retention maintenance failed.` If it appears, 035 is probably missing. Go to Rollback.

A `401` only proves the gate is open. It does not prove the schema or the membership. Steps 1B, 5, and 8 do. If uploads fail with "Improvement upload is unavailable…" after a `401` probe, a missing 041 is one cause: re-run the 1B.1 block (its own yes).

## Step 5 — Read-Only Account And Schema Check [TINA YES: prod DB read]

Tina, or someone she names, opens a `psql` session to the PHI production database and runs only the statements below. Apart from `BEGIN READ ONLY`, `SET LOCAL statement_timeout`, and `ROLLBACK`, every statement is a `SHOW` or a `SELECT`. All `SELECT`s run inside a read-only transaction that ends with `ROLLBACK`. Nothing selects account IDs, display names, or user IDs. 5f returns one boolean only.

Each run of Step 5 is its own yes. The early run before Step 1, and the repeat after Step 7, each need a fresh **[TINA YES: prod DB read]**.

### 5.0 Before Entering Any Identifier

The block needs two private values:

- `oidc_user_id`: Tina's OIDC `sub` value. That is the raw value of the claim named by `OIDC_USER_ID_CLAIM`.
- `target_account_id`: the `caseproof_accounts` ID of the account the uploads are meant to land in. It must come from a source other than this query: the account's own provisioning record, or the reviewed Step 7 change record if Step 7 created a new account after separate confirmation. If no such record exists, stop. Reading the ID off the one membership found in the database would not be independent. It is also not independent to adopt a new account ID only because 5e found no membership (Step 7). On the early run, if no target record exists yet, press Enter to leave it empty. 5f then returns `false`. That is expected on that run.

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
WHERE version IN (18, 35, 37, 41)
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

Why 5f is needed: on `bd83734`, on `main`, and on the release branch, the server takes the account ID from the user's one active membership and stores uploads under it. Exactly one membership proves uniqueness. It does not prove that the membership is in the right account. Two production accounts can have the same kind, environment, and `synthetic` value.

Expected:

- 5.0a: every logging line holds, confirmed before 5.1, or stop.
- 5a: all twelve tables `present = true`. If any `improvement_*` table is missing, 035 is not applied. Stop, roll back (or keep the flag off), and plan a separate migration window.
- 5b/5c: if the ledger exists, 5c shows rows for `18` and `35`. A row for `41` is expected only after Step 1B.2. On the early run it is normally absent. If the ledger does not exist, 5c is skipped and the other checks still run.
- 5e: exactly **one** row with `active_rows = 1` and `role` of `viewer`, `operator`, `admin`, or `owner`. The admin routes need `owner` or `admin`. For this PHI production database, expect `environment = production` and `synthetic = false`.
- 5e returns zero rows: go to Step 7. This zero-row result from 5e is the only way into Step 7. A device `403` alone is not (see Step 8). Zero rows shows only that this `sub` has no active membership. It does **not** show that the target account is missing.
- 5e returns more than one row, or `active_rows > 1`: stop. The server fails closed (`403`). Removing extra rows is a production write that needs its own reviewed plan.
- 5f: must be `true` before Step 8. That means exactly one active membership, its account ID equals the independently confirmed target, `environment = 'production'`, and `synthetic = false`. If 5f is `false` while 5e shows one row, stop. The uploads would land in an account that is not the confirmed target. Fixing that is a production write with its own reviewed plan.

## Step 6 — Approve Analysis Persistence For One Account And One Dataset Policy [TINA YES: prod DB read] [TINA YES: env change] [TINA YES: deploy] [TINA YES: admin analysis run]

What this does: it lets `POST /v1/improvement/admin/analysis-runs` persist its evaluated candidate for **one** non-synthetic account, with dataset posture `approved_deidentified`, for the dataset policy `behavior_only_improvement_events.v1`. That policy is the enum-only improvement event metadata the analysis already reads. Every other non-synthetic account keeps getting `posture_hold`, which persists nothing. The approval changes only the posture label and whether the candidate is stored. It does not change any evidence rule or hold. It releases nothing; releases stay the separate human step. It does not turn on `IMPROVEMENT_SYSTEM_ENABLED`. Saving the approval is not a database write. The admin runs it enables **are** database writes: they persist a dataset, a receipt, configuration rows, and a candidate, and they can mark earlier candidates `rejected` (6.4).

Basis: Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey), approving analysis of behavior-only improvement events. This step still needs its own **[TINA YES: prod DB read]** for the 6.1 check, its own **[TINA YES: env change]** for the one account ID entered, and a deploy that loads it. The 6.4 admin run is a production database write with its own **[TINA YES: admin analysis run]**, and the 6.4 verify read has its own **[TINA YES: prod DB read]**. Each is a separate yes.

### 6.0 Choose The Ordering, Then Check Preconditions (Stop If Any Fails)

The variable can be saved before the Step 3 deploy, because only a restart loads it. Tina picks one ordering. The choice is not a yes for any action. Each action below still needs its own yes.

- **Ordering A (separate deploy).** Run this step after Steps 1–5, including Step 1B. 6.3 is a second deploy of the same release head.
- **Ordering B (one deploy).** Run 6.1 before Step 1A, so the checked value can go into the Step 1A env files. Run 6.2 after Step 2 and before Step 3. Then the single Step 3 deploy loads this variable together with the secret and the flag, and 6.3 is skipped. Save the variable only after the 6.1 read-only checks pass. In this ordering, a malformed value stops the one deploy from booting (Step 4). Recovery is the Rollback for this variable.

  The executable order for ordering B is:

  1. Release Branch Verification (read-only);
  2. early Step 5 (5f `true`, role `owner` or `admin`);
  3. Step 6.1 (read-only posture pre-check);
  4. Step 1 (secret);
  5. Step 1A (both scripts `PASS`, with the 6.1-checked value in the env files);
  6. Step 1B (migration 041: pre-check, the approved write, post-check `pass`; blocked today);
  7. Step 2 (flag);
  8. Step 6.2 (save the variable);
  9. Step 3 (the one pinned deploy of `RELEASE_HEAD_SHA_PLACEHOLDER`), then Step 4 and Step 6.4.

  Step 1A comes **after** 6.1 and **before** 6.2. So the Step 1A `PASS` is a prerequisite for 6.2, not for 6.1 (see the 6.2 prerequisites).

Preconditions for both orderings:

- `RELEASE_HEAD_SHA_PLACEHOLDER` contains #165: the `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` parser and the analysis-run route (Release Branch Verification, R5). `bd83734` does **not** contain them, and neither does `main`. On those commits the variable is ignored, so setting it there does nothing.
- A Step 5 run returned 5f `true` for the established `target_account_id` (Step 5.0). Under ordering B, that is the early Step 5 run before Step 1. If 5e found no membership, Step 7 and its Step 5 re-run come first.
- 5e showed that Tina's sole active membership in that account has role `owner` or `admin`. The analysis route refuses other roles with `403 account_admin_required`.
- Ordering A only: `GET https://api.cliniccasemanager.app/health` reports `buildCommit` equal to `RELEASE_HEAD_SHA_PLACEHOLDER` (Step 4).
- Ordering B only, for 6.1: the live `buildCommit` is still `bd83734…` (Pre-Checks). Step 1A has **not** run yet in this ordering, so it is not a 6.1 prerequisite. 6.1 produces the checked value that goes into the Step 1A env files.

### 6.1 Read-Only Check Before The Write [TINA YES: prod DB read]

1. **Render, names only.** Open the env-var list of `srv-d8es4ahkh4rs73ccgldg`. Do not reveal any value. Note whether a variable named `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` already exists.
   - Absent: expected. Continue.
   - Present: stop and ask Tina. An entry already exists, and its account list must be reviewed before anything is added. Never append blindly.
2. **Database, booleans only.** Use the same session rules as Step 5:
   - Do 5.0 and 5.0a first (the logging check). If anything is unsafe or unknown, stop.
   - Enter the ID only with `\prompt`. Start `psql` without `-a`, `-e`, `-E`, or `-L`.
   - Enter the same established `target_account_id` as in Step 5. Copy it from the provisioning or change record, not from the database.

```sql
\prompt 'Target account ID (answer is not saved in history): ' target_account_id
```

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

-- 6a. Is the typed ID already in the exact form the server accepts (lowercase canonical UUID)?
SELECT :'target_account_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AS typed_id_is_canonical_lowercase;

-- 6b. Is it one active, non-deleted, non-synthetic PRODUCTION account? One boolean only.
SELECT COUNT(*) = 1 AS approval_target_is_production_non_synthetic
FROM caseproof_accounts account
WHERE account.id::text = :'target_account_id'
  AND account.environment = 'production'
  AND account.synthetic = false
  AND account.status = 'active'
  AND account.deleted_at IS NULL;

ROLLBACK;
```

Continue only if both are `true`.

- 6a `false`: the typed value is not lowercase canonical. Fix the source record's formatting and re-run. Do not hand-edit the ID in the env value.
- 6b `false`: stop. Do not adjust the query to make it pass.

### 6.2 The Write [TINA YES: env change]

Prerequisites:

- 6.1 passed (both 6a and 6b `true`) for the same `target_account_id` that goes into the value below.
- Ordering A: Step 4 showed the release head live.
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

- **Ordering A:** Tina manually deploys `RELEASE_HEAD_SHA_PLACEHOLDER` again, with "Deploy a specific commit" and the full SHA, exactly as in Step 3. Never use latest or `main`. This is a second deploy, and it needs its own yes.
- **Ordering B:** skip this. The Step 3 deploy loads the variable. Its yes must name all three changes it loads: the secret, the flag, and this variable.

If the deploy fails, read the deploy log for one of these messages:

- `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS entries must be …`
- `… names an unknown dataset policy …`
- `… lists the same account more than once`

Then follow Rollback for this variable. Each Rollback action needs its own yes.

### 6.4 Verify (Read-Only Except The One Admin Run)

Run this after the deploy that loaded the variable (6.3 under ordering A; Step 4 under ordering B).

1. `GET /health` returns `200` with `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`.
2. **Token subject check, before every POST (read-only, required).** The analysis route does not take an account from the request. It takes the user ID from the bearer token's subject (`OIDC_USER_ID_CLAIM`, `sub`) and the account from that user's one active membership. So a token for another user who also has one active admin membership would write into **that** user's account. Step 5 checked only the `sub` that Tina typed. So before each POST, including every re-run, Tina proves that the token she is about to use belongs to that same `sub`:
   - In the **same** private terminal session that will send the POST, she reads the token into a shell variable without echo, and reads the Step 5 `sub` the same way. Nothing is printed, and nothing lands in shell history.
   - She calls `GET /v1/me` on the pinned production host `https://api.cliniccasemanager.app` with that **same** token variable. `/v1/me` is a read-only identity route. On `bd83734` and on the release branch it returns the backend-verified `id`, which is the same user ID the improvement routes use, plus `role`, `email`, and `authMode`. Use no other host, and do not follow redirects.
   - The comparison runs locally and prints only `match` or `no match` and the app role. It never prints the `id` or the email.

   ```sh
   read -rs -p 'Bearer token (not echoed): ' CCM_TOKEN; echo
   read -rs -p 'Step 5 OIDC sub (not echoed): ' CCM_SUB; echo
   curl -sS --proto '=https' --max-redirs 0 \
     -K <(printf 'header = "Authorization: Bearer %s"\n' "$CCM_TOKEN") \
     https://api.cliniccasemanager.app/v1/me \
     | CCM_SUB="$CCM_SUB" node -e '
       let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
         let b; try { b = JSON.parse(s); } catch { console.log("no match (not a /v1/me body)"); return; }
         const ok = b && typeof b.id === "string" && b.id === process.env.CCM_SUB;
         console.log(ok ? "match" : "no match"); console.log("app role: " + (b && b.role));
       });'
   ```

   - `-K <(printf …)` passes the header through a pipe, so the token is not on the `curl` command line, where other processes could see it. `printf` is a shell built-in.
   - Continue to the POST only if the output is `match`. `no match`, an error, a `401`, or a `403` is a stop. Do not POST, and ask Tina. A mismatch means the token belongs to a different user than the one Step 5 checked.
   - The POST must use the **same** `CCM_TOKEN` variable, in the same session, right after the check. If Tina gets a new token for any reason (expiry, a new sign-in, a different tool), the check is redone with the new token before the POST.
   - The app role printed here is the Entra app role, not the membership role. The membership role (`owner` or `admin`) was checked by 5e.
   - When she is done, she runs `unset CCM_TOKEN CCM_SUB` and closes the terminal.
3. **[TINA YES: admin analysis run]** Only after step 2 printed `match` for the token she is about to use, Tina, from the same private terminal session, triggers one analysis run with that token:
   - Send `POST https://api.cliniccasemanager.app/v1/improvement/admin/analysis-runs` with body `{"schemaVersion":"1.0.0"}`, using the same `CCM_TOKEN` and the same header method as step 2.
   - Never echo, log, or paste the token.
   - This is the only API write in this step, and it is a **production database write**. It never releases. See "What one admin run can write" below. The yes must cover those effects, and each re-run needs its own yes and its own step 2 `match` first.
   - `201` `candidate_created`, or `200` `candidate_existing`, with `"released": false`: the approval is in effect. Continue to 4. The response body holds `candidate.candidateId`. Tina keeps it on her own screen for 6d. She does not paste, record, or share it.
   - `200` `posture_hold`: the approval is **not** in effect. Stop. Check the variable name, the exact ID (6a/6b), and the deployed commit. Nothing was persisted.
   - `200` `no_data`, `low_volume_hold`, `no_opportunity`, `data_ambiguity_hold`, or `stale_evidence_hold`: the run stopped before the posture check, so it proves neither way, and nothing was persisted. Before the Step 8 uploads, `no_data` is expected. Re-verify later, once more events are uploaded. Each re-run is Tina's own action again, with its own yes.
   - `403` or `409`: stop and ask Tina. A `409` (`improvement_transition_blocked` or `improvement_analysis_input_refused`) rolls the whole run back, so it persists nothing.

**What one admin run can write** (from the current #165 code, `runImprovementAnalysis` and `PostgresImprovementStore.recordAnalysisCandidateWithClient`; re-check on the release head). Everything below happens in one database transaction, under an account-scoped advisory lock. It touches only the caller's account, and only the 035 tables. Holds (`posture_hold`, `no_data`, and the other hold statuses) and `409` results write nothing. A `candidate_created` or `candidate_existing` result can have written:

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

4. **[TINA YES: prod DB read]** Confirm the stored posture with booleans only. Use the same session rules and `\prompt` as 6.1. Enter the candidate ID from step 3 with `\prompt` as well, typed one line at a time before the block:

```sql
\prompt 'Target account ID (answer is not saved in history): ' target_account_id
\prompt 'Candidate ID from this run (answer is not saved in history): ' candidate_id
```

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';

-- 6c. Did the approved account persist an approved_deidentified analysis dataset? One boolean.
SELECT EXISTS (
  SELECT 1 FROM improvement_evaluation_datasets dataset
  WHERE dataset.account_id::text = :'target_account_id'
    AND dataset.synthetic = false
    AND dataset.data_posture = 'approved_deidentified'
    AND dataset.status = 'frozen'
    AND dataset.dataset_version LIKE 'analysis-v1.%'
) AS approved_analysis_dataset_persisted;

-- 6d. Does THIS run's candidate exist exactly once, in the intended account, and join through its
--     receipt to a frozen approved_deidentified analysis dataset in that account? One boolean.
SELECT COUNT(*) = 1
       AND COALESCE(bool_and(candidate.account_id::text = :'target_account_id'
                             AND candidate.synthetic = false
                             AND receipt.receipt_id IS NOT NULL
                             AND dataset.dataset_id IS NOT NULL
                             AND dataset.synthetic = false
                             AND dataset.data_posture = 'approved_deidentified'
                             AND dataset.status = 'frozen'
                             AND dataset.dataset_version LIKE 'analysis-v1.%'), false)
       AS run_candidate_traces_to_approved_dataset
FROM improvement_candidates candidate
LEFT JOIN improvement_evaluation_receipts receipt
  ON receipt.account_id = candidate.account_id
 AND receipt.receipt_id = candidate.evaluation_receipt_id
LEFT JOIN improvement_evaluation_datasets dataset
  ON dataset.account_id = receipt.account_id
 AND dataset.dataset_id = receipt.dataset_id
WHERE candidate.candidate_id::text = lower(btrim(:'candidate_id'));

ROLLBACK;
```

Both must be `true`. If either is `false`, stop and ask Tina.

- 6d checks the candidate that this run returned, whether it was `candidate_created` or `candidate_existing`. For `candidate_existing`, the returned candidate may be an earlier equivalent one. It still joins through its own receipt to its own frozen analysis dataset, which may be an earlier run's dataset and receipt ("What one admin run can write"). That is expected. 6c can likewise be `true` because of an earlier run's dataset.
- 6d does not filter by account in `WHERE`. So a candidate ID that exists in another account, or exists more than once, gives `false`.
- 6d does not look at other accounts' historical datasets. Those are not evidence about this run, and a global absence check would also miss writes to synthetic accounts.
- A mistyped or empty candidate ID matches no row and gives `false`.

## Step 7 — Provision The Membership In The Established Target, Only If Step 5 Found None [TINA YES: prod DB write]

This step is needed only if a Step 5 run returned zero rows in 5e. That zero-row 5e result is the only way into this step. A device `403` is not enough on its own, because it can also mean `insufficient_role` (Step 8). Any insert into `caseproof_account_memberships` or `caseproof_accounts` is a production database write.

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

## Step 8 — Upload From The Device (Tina Action)

Prerequisites, both required before the **first** upload tap:

1. The latest Step 5 run showed exactly one 5e row and `5f intended_production_account = true`.
2. Step 8.0 below passed: backend-verified evidence shows that the device's current sign-in session is the same user as the Step 5 `sub`.

Without both, do not tap Upload. Leave the queue untouched.

### 8.0 Device Session Matches The Step 5 Subject (Before The First Tap)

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

On the iPhone, Tina opens **More > Improvement > Upload now**.

- Build 617 (head `2c8a0b14`) is unchanged from `main` in this path. Each tap does three things. It fetches `/v1/improvement/config`. It reserves **one** batch of up to 100 events and posts it. It acknowledges, and so deletes, those events on the device only when the receipt matches the batch. The server limit is also 100 events per batch.
- About 4,425 queued events need about **45 taps**. Each successful tap shows `Upload complete: N accepted, M already received.` Keep tapping until it shows `No queued improvement events to upload.`
- If a tap fails, the reserved batch stays on the device and is re-sent on the next tap. The server de-duplicates by event ID.
- **Old events: what the server does.** With #165 and migration 041 in place (Step 1B), the release head accepts behavior-only events of any age. An old event no longer makes a whole batch fail with `400`. Only a schema failure or an event more than 5 minutes in the future still does. Each event in an accepted batch is stored on its own, and an event ID the server already has, with the same content, counts as `already received`. Each stored event is kept for **90 days from when the server receives it**, not 90 days from `occurredAt`. So the phone's backlog, with the oldest queued events from about Aug 21, 2026, is accepted and kept when it arrives. (At `bd83734`, any event older than 90 days made the whole batch fail. Without 041, the release head's insert fails for every batch.)
- **Old events: what analysis counts.** Step 6 analysis and the summary count an event when its `occurredAt` is inside the last 90 days **at the time of the run**. Those windows did not move with 041. So most of the backlog is counted. The oldest days may not be: on Nov 23, 2026 the window starts about Aug 25, so events from about Aug 21 to Aug 24 are stored but not counted. The window moves forward one day for each day the upload waits, so a later upload leaves more of the oldest days stored but not counted. The enum-only count of every accepted event is still added to its day's aggregate, which is kept for 13 months.
- **What Tina should expect: one larger first upload.** The whole backlog goes up on the first upload, about 4,425 events, in batches of 100. Later uploads hold only the events recorded since then, so they are small. With build 617, that first upload is about **45 taps**, as described above. With a build that loops batches (another worker's iOS draft, **[TINA YES: new build]**), it is **one** tap that runs about 45 batches in a row, so it takes noticeably longer than later uploads and ends with one combined result. A failure stops the run with the current batch kept on the phone, and the next tap resumes it.
- **What the device itself does with old events (verified read-only in iOS source). This decides whether the oldest events are sent at all.**
  - Build 617 has its own 90-day expiry on the phone. `ImprovementEventOutbox.pruneExpiredEvents` deletes every queued event whose `occurredAt` is 90 days old or more. It runs when the outbox loads at app launch, when an event is recorded, and on every upload tap before the batch is reserved. So with build 617, events more than 90 days old are deleted on the phone before they are sent, and the server's any-age acceptance cannot bring them back. On Nov 23, 2026, events from about Aug 21 are already more than 90 days old. Whether any of them are still queued depends on when the app last ran.
  - The iOS batched-upload draft (branch `eddie/improvement-batched-upload`, at `e15e50c1` when this was checked) removes that device expiry. But it also **holds back** events outside the **old** server window (more than 90 days old, or more than 5 minutes in the future). It keeps them on the phone and never sends them, to match `bd83734`. Against the release head, that hold is no longer needed for old events. As checked, a build from that draft would still not send the oldest part of the backlog. Delivering it needs that draft updated to match #165. That is the iOS worker's scope, not this runbook's.
  - So "the whole backlog on the first upload" holds only for a device build that keeps old events **and** sends them. Before relying on it, the iOS reviewer confirms that for the exact build being installed.
- The global rate limit defaults to 300 requests per minute, so normal tapping is fine.
- Instead of tapping, Tina can wait for a new build with batched upload, which is another worker's draft. **[TINA YES: new build]** See "one larger first upload" above for what that build changes.

What the device messages mean:

| Message | Server cause | Next step |
| --- | --- | --- |
| "Improvement upload is unavailable…" | `404` (flag off), `429`, or `5xx` | Run the Step 4 probe. If config is `404`, the flag is off. If it is `5xx`, check Step 5 or roll back. |
| "…could not verify one exact account scope…" | `403`. This is either `insufficient_role` or `exact_active_membership_required`. The device shows the same message for both. | First check the app role, then membership. See below. |
| "…Sign in again before uploading." | `401` with a token | Stop tapping. A sign-in needs its own separate yes, because it uploads a dashboard snapshot and changes sync settings first ("Re-Signing In On The Device"). After any sign-in, redo Step 8.0 before the next tap. |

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
- The queue holds at most 10,000 events or 5 MB. In build 617, events also expire on the device after 90 days, so the oldest events keep aging out until they are uploaded, even though the release head would accept and keep them (Step 8.1).

## Rollback [TINA YES: env change] [TINA YES: deploy]

Each numbered action is its own yes. Pick the smallest path that fixes the problem.

**Path A: turn improvement off and keep the release head (default).**

1. **[TINA YES: rollback env change]** Tina first confirms the save-without-deploy option ("Saving Env Changes Without A Deploy"). If the editor offers only save-and-deploy, stop before saving and ask Tina. Otherwise she sets `IMPROVEMENT_SYSTEM_ENABLED=false` using only the save-without-deploy option.
2. **[TINA YES: rollback env change — approvals variable] (if needed)** Do this if a deploy failed on an `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` boot error (Step 6.3), or if Tina withdraws the Step 6 approval. Using save-without-deploy, Tina deletes `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`. Turning the flag off is **not** enough for a boot error, because the release head parses this variable at every boot, even with the flag off. Do not try to fix the value in place under this yes; a corrected value is a new Step 6 with new yeses.
3. **[TINA YES: rollback deploy]** Tina manually deploys `RELEASE_HEAD_SHA_PLACEHOLDER` again, with "Deploy a specific commit" and the full SHA. Never use latest or `main`. One deploy loads both env changes above.
4. Verify:
   - `/health` returns `200` with `buildCommit` = `RELEASE_HEAD_SHA_PLACEHOLDER`;
   - `GET /v1/improvement/config` returns `404 {"error":"not_found"}`.

**Path B: full revert to `bd83734` (only if separately chosen).**

1. Do Path A step 1 first, so the flag is off.
2. **[TINA YES: full-revert deploy]** Tina manually deploys `bd83734ad374e3650861c6f634242e5142edf01d` with "Deploy a specific commit". Never use latest or `main`.
3. Verify: `/health` returns `200` with `buildCommit` = `bd83734…`, and `GET /v1/improvement/config` returns `404 {"error":"not_found"}`.

What Path B does and does not undo. Only what R3, R3b, and R4 can verify is claimed here:

- It removes exactly the release diff. Release Branch Verification R3 limits that diff to `docs/`, the two root gate scripts, `sync-backend/tests/`, `sync-backend/scripts/improvement-*`, `sync-backend/.env.example`, and, in `sync-backend/src`, only `config.ts`, `db/migrate.ts`, `routes/improvement.ts`, and the `platform/improvement*` and `postgresImprovementStore` files. R3b shows that `db/migrate.ts` is the `bd83734` file with exactly the reviewed #165 hunk applied (blob ID match), which is the dotenv move: the module-scope `import "dotenv/config";` removed, and `require("dotenv/config");` added inside the CLI entry block, with comments. R4 shows that the migrations directory differs only by the added `041` file, and that package files, the Dockerfile, `tsconfig.json`, `deploy/`, and `.github/` are unchanged. So the built server differs from `bd83734` only in those `src` files and that one migration file, which the server does not run at boot while `RUN_MIGRATIONS_ON_START=false`. Reverting puts `import "dotenv/config";` back at the top of `migrate.ts`. That has no effect on Render, where there is no `.env` file and `src/server.ts` loads dotenv first anyway. The runner logic is the same in both builds. Path B does not revert migration 041 in the database (see "Migration 041 stays" below).
- This plan does not claim that the non-improvement behavior is identical beyond that. `config.ts` is shared, and the release adds one variable parse to it. `db/migrate.ts` is shared too, and the release changes only when dotenv loads in it. Nothing here was tested by running both builds.
- `bd83734` does not read `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`, so a value left in place is ignored there.
- Rows that analysis runs stored (Step 6.4: datasets, receipts, workflow configurations, candidates, and any earlier candidates they marked `rejected`) stay in the 035 tables. Neither path undoes them. This plan has not checked how `bd83734`'s admin candidate and release routes treat those rows. Do not use those routes after a Path B revert without a separate review.

After either path:

- **Migration 041 stays.** Neither path reverts it, and no rollback step here does. The runner has no down-migrations, and the ledger is append-only. 041 is additive in effect: both forms of `expires_at` stay allowed, and `bd83734`'s insert (the 035 form) passes it. So a Path A or Path B deploy needs no schema change. Undoing 041 would be its own reviewed migration with its own yes. It would also first need every row stored with a receipt-anchored expiry to be deleted or rewritten, because the 035 constraint would reject them. That is a production write too.
- **Rows already uploaded stay in the database.** Retention maintenance runs only while the flag is on, because the improvement store is built only when it is on. With the flag off, nothing deletes or ages out `improvement_events` or `improvement_daily_aggregates` (13 months after the day). Each event row keeps the expiry it was stored with: 90 days after `occurredAt` for rows stored by `bd83734`, and 90 days after the later of `occurredAt` and server receipt for rows stored by the release head. If the flag is turned on again, maintenance runs at boot and deletes whatever has expired by then. Removing rows sooner is a separately approved production write.
- **After a Path B revert with the flag turned on again,** `bd83734` behaves as before 041: it rejects any batch with an event more than 90 days old, it writes the 035 expiry, and each upload request first deletes the account's expired rows. Rows the release head stored keep their receipt-anchored expiry until maintenance or that cleanup removes them.
- **The device keeps unsent events.** A `404` makes upload stop before it reserves a batch, so nothing is dequeued or deleted. In build 617, events still expire on the device after 90 days.
- **Leaving `IMPROVEMENT_HASH_SECRET` in place is harmless.** `loadConfig()` still reads and trims it at every boot, on `bd83734`, on `main`, and on the release branch, even with the flag off. With the flag off, the 32-character check is skipped and no contributor hash is computed, because the improvement routes answer `404` and no improvement store is built. Keeping the same value means the same person gets the same contributor hash if the flag is turned on again.
- **A well-formed `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` left in place is inert while the flag is off.** The analysis route answers `404` too. A malformed one still blocks boot on the release head (Path A step 2).
- **Keep the release branch** while `RELEASE_HEAD_SHA_PLACEHOLDER` is live or may be redeployed (Step 3).

## What `bd83734` Contains And What The Release Branch Adds

`bd83734` already contains everything the upload needs. That includes `POST /v1/improvement/events/batch`, `GET /v1/improvement/config`, `GET /v1/improvement/summary`, the `POST /v1/improvement/admin/{candidates,releases,rollbacks}` routes, and migration 035. They all came in `98bcbab6`, which is an ancestor of `bd83734`.

It does **not** contain the two server changes this switch-on needs. Those two changes ship on the release branch `eddie/improvement-release-bd83734`. That branch is the chosen path, per Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT, relayed by Casey. The branch is `bd83734` plus only these squashed commits:

- **#164, the gate/preflight change** (branch `eddie/improvement-gate-override`). It lets both scripts accept `IMPROVEMENT_SYSTEM_ENABLED=true` with a valid secret and adds the four improvement target checks. It also lets the PHI gate accept `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`. It touches only `docs/`, the two root `scripts/`, and `sync-backend/tests/`.
  - **Finding:** no deploy runs these scripts. The Render build is the Docker image from `rootDir: sync-backend`, which does not include the root `scripts/`. No `.github/workflows` file runs either script. They are manual: `npm run preflight:production` and `npm run preflight:phi-production`.
  - So #164 does not change the server. It is on the release branch so that Step 1A runs from the same commit that is deployed. Any later preflight or gate run while the flag is on also needs a checkout that includes #164 until it lands on `main`.
- **#165, the analysis-run job** (branch `eddie/improvement-analysis-job`). It adds `POST /v1/improvement/admin/analysis-runs` and `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` ("What The Code Does"). Before #165, `analyzeImprovementOpportunity` and `evaluateImprovementComparison` are called only from their unit test. It also accepts old events, with receipt-anchored retention and migration `041` ("What The Code Does", Step 1B). It changes one migration-runner line: dotenv loads at the CLI entry of `sync-backend/src/db/migrate.ts` instead of at module scope (R3b).

The release branch contains **no** `main` commits. So it carries no #149, no migrations 039/040, and no dependency changes from `main`. It adds exactly one migration, `041`, after `038`. That leaves a gap that its own runner refuses (R4 notes), which is why Step 1B is blocked. Its one migration-runner change is the #165 dotenv move in `sync-backend/src/db/migrate.ts` ("What The Code Does"). It does not carry `main`'s `noTransaction` runner support. Release Branch Verification R1–R5, including R3b, checks all of this on `RELEASE_HEAD_SHA_PLACEHOLDER`.

The Step 4 and Step 5 claims hold for the release branch. These were checked on the #165 diff and must be re-checked by R5 on the head:

- Every improvement route, including the new one, uses the same flag `onRequest` hook. So flag off still gives `404 {"error":"not_found"}` before auth, and flag on with no token still gives `401`.
- The route still takes the account from the token user's one active membership, unchanged from `bd83734`. Step 5's 5e/5f queries still describe what the server checks.
- The tables Step 5 lists are still all of the improvement tables. #165 adds none. Its migration 041 changes only the `improvement_events_expiry` constraint (Step 1B).

The old "deploy `main` with #149 and 039/040" option is not part of this plan. If it is ever wanted, it needs its own review, its own migration window, and its own yes.

Still not covered by any server change:

- **iOS apply-config and rollback.** The app fetches the config only to validate it. Nothing on the device applies it, and there is nothing on the device to roll back. This needs a new build. **[TINA YES: new build]**

## Approval Checklist

Each box is a separate yes, given at the time of the step. A box marked *(if needed)* or *(if chosen)* applies only in that case. A yes for one box does not carry over to another box or to a later attempt.

Records that must exist first. These are not yeses, and no production action is involved:

- [ ] **Release Branch Verification** — R1–R5 pass for `RELEASE_HEAD_SHA_PLACEHOLDER`, including R3b (the release `migrate.ts` blob ID equals the `bd83734` file plus the reviewed `PR165_REVIEWED_SHA_PLACEHOLDER` hunk) and R4 (migrations `001`–`038` unchanged, plus exactly the reviewed `041`, no `039`/`040`), and no occurrence of either placeholder is left in the copy of this plan in use.
- [ ] **Step 1A result** — from a checkout of `RELEASE_HEAD_SHA_PLACEHOLDER`, against the proposed env with the real `IPHONE_BIDIRECTIONAL_SYNC_ENABLED=true`: both scripts `PASS` under `env -i PATH="$PATH"` (no `npm run`, no inherited shell env), the manual `DATABASE_URL` match is `pass` (the `PHI_DATABASE_HOST`/`PHI_DATABASE_DB_NAME`/`PHI_DATABASE_PORT` declarations come from the PHI database's connection details, and the host is the one `DATABASE_URL` actually uses), and all three manual file-to-production matches are `pass`: (a) backend values against the backend service, (b) `VITE_*` values against the deployed web static site's build settings, with no env change saved after its live deploy, and (c) `CSP_CONNECT_SRC` against the live `connect-src` header. Record the date, the SHA, and the results only, no values. This record must exist before the flag box.
- [x] **Gate decision** — resolved by Tina Whatley's decision of Nov 23, 2026, 12:57 PM CT (relayed by Casey), implemented in #164. Nothing to approve now ("Resolved: The iPhone Gate Conflict").
- [ ] **Step 6 ordering** — A (separate posture deploy) or B (one deploy). This is a choice, not a yes for any action.

Before switch-on:

- [ ] **Prod DB read: membership and account check** — the read-only Step 5 SQL, early, before Step 1 (recommended). The 5.0a logging check must hold before any value is entered (Step 5).
- [ ] **Migration window (if needed)** — only if Step 5 shows 035 (or 018) missing. It is a separately approved window outside this runbook ("Migration-On-Start Flags").
- [ ] **Prod DB write: membership (only if needed)** — a separately reviewed one-off SQL, only if a Step 5 run found zero rows in 5e. It is membership-only in the independently established target account. A new account is allowed only after Tina separately confirms in writing that a new account is intended (Step 7).
- [ ] **Prod DB read: membership re-check (if Step 7 ran)** — a fresh yes for re-running Step 5 after the write, with the same established target. 5e must show one row, and 5f must be `true` (Step 7).
- [ ] **Secret entry: `IMPROVEMENT_HASH_SECRET`** — after Release Branch Verification passes and save-without-deploy is confirmed, Tina generates the secret and enters it in the Render dashboard herself (Step 1).
- [ ] **Prod DB read: migration 041 pre-check** — the read-only Step 1B.1 block: ledger shape, receipts from `035` on, and the `improvement_events_expiry` definition. No values are entered (Step 1B.1).
- [ ] **Prod DB schema write: migration 041** — **BLOCKED** until one apply method from Step 1B.2 is reviewed and approved. The yes names the method, the PHI migration window, and the confirmed backup. Never by hand in `psql`, never by a hand-written ledger row, never through `RUN_MIGRATIONS_ON_START=true` (Step 1B.2).
- [ ] **Prod DB read: migration 041 post-check** — the same Step 1B.1 block after the write: ledger without gaps, a `41` receipt, and the two-form constraint definition. This must be `pass` before the deploy box (Step 1B.3).
- [ ] **Env flag: `IMPROVEMENT_SYSTEM_ENABLED=true`** — only after the Step 1A record exists. Saved without deploying (Step 2).
- [ ] **Prod DB read: posture pre-check** — Step 6.1 (Render names-only check, plus 6a/6b booleans). Under ordering B, run it before Step 1A; under ordering A, run it after Step 5.
- [ ] **Env: `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS` (posture write)** — exactly one `<target_account_id>:behavior_only_improvement_events.v1` entry, saved without deploying, only after 6.1 passes (Step 6.2). Under ordering B, this is saved before the deploy below.
- [ ] **Deploy `RELEASE_HEAD_SHA_PLACEHOLDER`** — only after the migration 041 post-check is `pass`. Manual Deploy > Deploy a specific commit, with the full SHA. Never latest, `main`, or `bd83734` (Step 3). Under ordering B, the yes names all three env changes this deploy loads.
- [ ] **Prod DB read: membership and account check, after deploy** — the read-only Step 5 SQL after Step 4, if the early run was skipped or is out of date (Step 5).
- [ ] **Deploy `RELEASE_HEAD_SHA_PLACEHOLDER` again to load the posture variable (ordering A only)** — the same SHA, the same method (Step 6.3).
- [ ] **Admin analysis run (production DB write)** — Tina's own `POST /v1/improvement/admin/analysis-runs` from a private terminal. **Prerequisite, before every POST including each re-run:** in the same terminal session, `GET https://api.cliniccasemanager.app/v1/me` with the **same** bearer token printed `match`, meaning its backend-returned `id` equals the Step 5 `sub`, compared privately without printing either value. `no match`, an error, or a new token without a fresh check is a stop (Step 6.4 step 2). It never releases. In one transaction, a `candidate_created`/`candidate_existing` run can write a frozen `approved_deidentified` evaluation dataset, an evaluation receipt, workflow configuration rows (the proposed version, and `builtin.v1` if missing), and an `evaluated` candidate. If its evidence is adverse, it also marks earlier still-open passing analysis candidates for the same account and configuration `rejected`, so they can no longer be released, including on `candidate_existing`. A `candidate_existing` result can instead return an earlier equivalent candidate before inserting anything, even when this run's planned dataset differs. It then reuses the earlier run's dataset and receipt, and the rejections can still have happened before that return. Holds and `409` write nothing. The same effects apply to **every re-run**, and each re-run is its own yes (Step 6.4, "What one admin run can write").
- [ ] **Prod DB read: posture verify** — the 6c/6d booleans after a `201`/`200 candidate_*` result. 6d checks the candidate ID that this run returned against the intended account. For `candidate_existing` that candidate, its receipt, and its dataset may be from an earlier run (Step 6.4).

Device:

- [ ] **Device session matches the Step 5 subject** — before the first tap, Tina privately confirms from the device's existing backend-verified sign-in evidence that the role is `viewer` or higher and the saved user ID equals the Step 5 `sub`. Record `match`, `no match`, or `unavailable`, no values. If it is not `match`, do not tap and leave the queue untouched (Step 8.0).
- [ ] **Upload taps** — Tina's own action, only after 5f is `true` and the device-session check is `match` (Step 8).
- [ ] **Prod DB read (if a device `403` occurs)** — a fresh yes for re-running Step 5, only after existing device-session evidence confirms viewer-or-higher and the same `sub`. If that evidence is missing, the diagnosis stays open. No re-sign-in (Step 8, "Diagnosing a `403`").
- [ ] **Device re-sign-in (conditional, only if separately chosen)** — a separate yes, given before signing in, that names what build 617 does first: it uploads a dashboard snapshot of the device's local case data to production, and it changes sync settings (approves snapshot sync, resumes sync, turns on automatic and background sync). No other box covers this ("Re-Signing In On The Device").
- [ ] **New iOS build: session evidence (conditional)** — a reviewed build that shows the backend-verified role and subject without uploading anything, if Step 8.0 is `unavailable` and Tina chooses this way (Step 8.0).
- [ ] **New iOS build: batched upload (conditional)** — an iOS build that loops upload batches (Step 8).
- [ ] **New iOS build: config apply and rollback (conditional)** — an iOS build that applies and rolls back the server config ("What `bd83734` Contains And What The Release Branch Adds").

Rollback:

- [ ] **Rollback env change: flag** — after confirming save-without-deploy, `IMPROVEMENT_SYSTEM_ENABLED=false` (Rollback, Path A step 1).
- [ ] **Rollback env change: approvals variable (if needed)** — delete `IMPROVEMENT_ANALYSIS_DATASET_APPROVALS`, saved without deploying (Rollback, Path A step 2).
- [ ] **Rollback deploy** — manual redeploy of exactly `RELEASE_HEAD_SHA_PLACEHOLDER` (Rollback, Path A step 3).
- [ ] **Full-revert deploy (if chosen)** — manual deploy of exactly `bd83734ad374e3650861c6f634242e5142edf01d`, after the flag is off (Rollback, Path B).
