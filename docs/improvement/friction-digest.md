# Friction Digest

## Status

`GET /v1/improvement/admin/friction-digest` is implemented in `sync-backend` behind the existing `IMPROVEMENT_SYSTEM_ENABLED` flag (default off). It is not deployed or enabled anywhere, and no credential exists for it. The endpoint only reads data.

The digest SQL is covered by unit tests against a behavioral SQL simulator (`sync-backend/tests/helpers/frictionDigestSqlSimulator.ts`), including the differencing tests in `sync-backend/tests/improvementFrictionDigestDifferencing.test.ts`. The env-gated integration test `sync-backend/tests/improvementFrictionDigestPostgres.live.test.ts` (set `IMPROVEMENT_TEST_DATABASE_URL` to a disposable synthetic database) passed 11/11 on 2026-11-25 against a disposable local PostgreSQL 16.16 database holding synthetic data only, with the session time zone set to UTC and to America/Chicago. Since Stage 2 BE-03 it also runs in CI: the required `clinic-postgres` job runs every `tests/*Postgres.live.test.ts` suite against a disposable synthetic database through `CLINIC_POSTGRES_TEST_DATABASE_URL`. It has not run against the hosted database. Run it again against a disposable synthetic database on the target PostgreSQL version before anyone turns on `IMPROVEMENT_SYSTEM_ENABLED`.

## Purpose

The digest shows an account owner or admin where workflows lose time or need corrections. It returns only counts, fixed enum labels, validated build and configuration version tokens, UTC calendar dates, and schema and suppression metadata.

`docs/improvement/weekly-opus-review.md` is a proposed spec for a weekly review routine that would read this digest. That routine has not been built or scheduled.

## Request

| Query param   | Format                 | Default                                                    | Notes                                         |
| ------------- | ---------------------- | ---------------------------------------------------------- | --------------------------------------------- |
| `granularity` | `day` or `week`        | `week`                                                     | A week is an ISO week, Monday through Sunday. |
| `to`          | `YYYY-MM-DD` (UTC day) | `day`: yesterday (UTC). `week`: the last completed Sunday. | Inclusive.                                    |
| `from`        | `YYYY-MM-DD` (UTC day) | `to` minus 27 days                                         | Inclusive.                                    |

Every bucket in a window is finalized: it is a whole UTC day or a whole ISO week that has already ended. Today, and the current ISO week, are never included.

- **`granularity=day`:** `to` must be yesterday (UTC) or earlier.
- **`granularity=week`:** `from` must be a UTC Monday. `to` must be a UTC Sunday, no later than the last completed Sunday. On a Sunday, the last completed Sunday is the one a week earlier, because the current week has not ended.
- **Both:** `from` must be on or before `to`. `from` must be on or after today minus 89 days, the earliest day still fully inside the 90-day event retention. The window can be at most 90 days long. With the other rules, that means at most 89 finalized days for `day`, or 84 days (12 complete ISO weeks) for `week`.

The request fails with 400 `invalid_improvement_query` if:

- the query has a key other than these three, or repeats a key;
- a date is malformed or impossible (for example `2026-02-30`);
- any rule above fails. This includes a default `from` that falls outside retention.

Every date rule uses a single clock reading per request.

### Handler order

The handler checks run in this order. The first failing check decides the response:

1. **404** `not_found` if `IMPROVEMENT_SYSTEM_ENABLED` is off. This happens before authentication.
2. **401** or **403** from `requireRole("viewer")`: `authentication_required` without a valid credential, or `insufficient_role` if the credential's role is below `viewer`.
3. **400** `invalid_improvement_query` from query validation. This happens before any membership lookup.
4. **403** from the membership checks: `exact_active_membership_required`, then `account_admin_required`. `503 account_store_unavailable` is returned at this step if no account store is configured.
5. **503** `improvement_store_unavailable` if no improvement store is configured. Otherwise the store is called.

## Response

Schema version: `ccm.improvementFrictionDigest.v1`. Synthetic example for a `week` request made on Wednesday 2026-11-25 (UTC):

```json
{
  "schemaVersion": "ccm.improvementFrictionDigest.v1",
  "window": { "from": "2026-10-26", "to": "2026-11-22", "granularity": "week", "days": 28 },
  "minimumContributors": 5,
  "suppressed": false,
  "publishedBucketCount": 2,
  "totalEventCount": 21,
  "periods": [
    { "periodStart": "2026-11-09", "appSurface": "iphone", "workflow": "case_import", "stage": "parse",
      "eventType": "parser_missed_field", "outcomeCode": "partial", "errorCode": "none", "eventCount": 10 },
    { "periodStart": "2026-11-16", "appSurface": "iphone", "workflow": "case_import", "stage": "parse",
      "eventType": "parser_missed_field", "outcomeCode": "partial", "errorCode": "none", "eventCount": 6 },
    { "periodStart": "2026-11-16", "appSurface": "web", "workflow": "sync", "stage": "transport",
      "eventType": "sync_failed", "outcomeCode": "retryable_failure", "errorCode": "timeout", "eventCount": 5 }
  ],
  "rollups": {
    "fieldFriction": [
      { "eventType": "parser_missed_field", "fieldKey": "shade", "disposition": "missing",
        "confidenceBand": "not_provided", "eventCount": 16, "publishedBuckets": 2 }
    ],
    "durations": [
      { "workflow": "case_import", "stage": "parse", "eventType": "parser_missed_field",
        "durationBucket": "1s_to_5s", "eventCount": 16, "publishedBuckets": 2 },
      { "workflow": "sync", "stage": "transport", "eventType": "sync_failed",
        "durationBucket": "5s_to_15s", "eventCount": 5, "publishedBuckets": 1 }
    ],
    "builds": [
      { "buildVersion": "20400", "configurationVersion": "bounded.v1", "eventType": "parser_missed_field",
        "outcomeCode": "partial", "errorCode": "none", "eventCount": 16, "publishedBuckets": 2 },
      { "buildVersion": "web.local", "configurationVersion": "bounded.v1", "eventType": "sync_failed",
        "outcomeCode": "retryable_failure", "errorCode": "timeout", "eventCount": 5, "publishedBuckets": 1 }
    ]
  },
  "hasSuppressedGroups": { "periods": true, "fieldFriction": true, "durations": true, "builds": true }
}
```

This example is the expected output for the synthetic fixture in `sync-backend/tests/improvementFrictionDigest.test.ts`, so the tests check it. In that fixture, the only data in the week of 2026-11-02 is a base cell with 4 contributors, and a tooth-correction base cell on 2026-11-19 also has only 4. Both are withheld, so every `hasSuppressedGroups` flag is `true`.

Terms used below:

- A **bucket** is one finalized UTC day (`day`) or one complete ISO week (`week`).
- A **base cell** is one UTC calendar day combined with one full label tuple: every label that any family uses (`appSurface`, `workflow`, `stage`, `eventType`, `outcomeCode`, `errorCode`, `fieldKey`, `disposition`, `confidenceBand`, `durationBucket`, `buildVersion`, and `configurationVersion`). Null `fieldKey`, `disposition`, and `confidenceBand` values group together.
- A base cell is **released** if it has at least 5 distinct contributor hashes, and **withheld** otherwise. k is applied once, to base cells, and never again to anything coarser.

Every count comes from unexpired `improvement_events` rows, meaning `expires_at` is later than the snapshot timestamp read once inside the read-only transaction. A base cell's day is computed in explicit UTC (`occurred_at AT TIME ZONE 'UTC'`). Its `week` bucket is the Monday of that day's ISO week.

- `window`: the resolved request window. `days` is the number of UTC calendar days it covers.
- `minimumContributors`: always `5`. This is k, the minimum number of distinct contributor hashes in a released base cell.
- `suppressed`: `true` when the window has no released base cell. In that case `publishedBucketCount` is `0`, `totalEventCount` is `null`, every array is empty, `hasSuppressedGroups` is `null`, and no breakdown query runs. The payload is byte-for-byte the same for every window without a released base cell, whatever its event volume and however many contributors are spread across its cells.
- `publishedBucketCount`: the number of buckets in the window that contain at least one released base cell.
- `periods`: one row per bucket and period label set (`appSurface`, `workflow`, `stage`, `eventType`, `outcomeCode`, `errorCode`). `eventCount` is the sum of the released base cells in that bucket with those labels, so it is at least 5. A `week` row is a sum of released day-level base cells, so it always equals the sum of the matching `day` rows for that week. `periodStart` is the UTC day itself, or the Monday of its ISO week. Role class is never selected.
- `totalEventCount`: the sum of every released base cell in the window. This is exactly the sum of `periods[].eventCount`. Withheld cells are not counted.
- `rollups`: each row is the sum, across the whole window, of the released base cells that pass the family's filter and have the row's labels. `publishedBuckets` is the number of buckets that contain at least one of those cells, so every row has `eventCount >= 5 × publishedBuckets`. A rollup row has the same `eventCount` for `day` and `week` requests over the same window. Only `publishedBuckets` differs. `fieldFriction` only includes base cells that have a `fieldKey`, and its `disposition` and `confidenceBand` can be `null`. `durations` includes every released base cell, so its rows add up to `totalEventCount`. Rows are ordered by `eventCount` descending, then by their labels.
- `builds`: `buildVersion` is `web.local` or a compact dotted number (`^[0-9]{1,6}([.][0-9]{1,4}){0,2}$`, for example `624`, `20400`, or `2.4.0`). `configurationVersion` must name a server-owned row in `improvement_workflow_configs` for the same account. Both are checked on each base cell. The mapper also drops any label that looks like a UUID, a hash, a timestamp, or a long number.
- `hasSuppressedGroups`: one boolean per family (`periods`, `fieldFriction`, `durations`, `builds`). It is `null` when the whole window is suppressed. Otherwise it is `true` when at least one withheld base cell in the window passes that family's filter:
  - `periods` and `durations`: any withheld cell;
  - `fieldFriction`: a withheld cell that has a `fieldKey`;
  - `builds`: a withheld cell with a digest build label and a registered configuration.

  It never says how many cells were withheld or how many contributors they had.

The response never contains `contributorCount`, `contributor_count`, or any other exact contributor or suppressed-group count. The SQL passes each row's smallest base-cell contributor count (`min_cell_contributors`) to the mapper for a defense-in-depth check, and the mapper drops it.

### Errors

Every error body has the form `{ "error": "<code>" }`, with no other fields. The one exception is the OIDC diagnostics case described below.

| Status | Code                               | When                                                                                         |
| ------ | ---------------------------------- | -------------------------------------------------------------------------------------------- |
| 400    | `invalid_improvement_query`        | Any query rule above fails.                                                                  |
| 401    | `authentication_required`          | `requireRole("viewer")` found no valid credential.                                           |
| 403    | `insufficient_role`                | `requireRole("viewer")`: the credential's role is below `viewer`.                            |
| 403    | `exact_active_membership_required` | The caller does not have exactly one active membership (zero or multiple active memberships). |
| 403    | `account_admin_required`           | The membership role is not `owner` or `admin`.                                               |
| 404    | `not_found`                        | `IMPROVEMENT_SYSTEM_ENABLED` is off (checked before authentication).                         |
| 503    | `account_store_unavailable`        | No account store is configured.                                                              |
| 503    | `improvement_store_unavailable`    | No improvement store is configured.                                                          |
| 500    | `internal_server_error`            | Unexpected failure. The error message is not returned or logged.                             |

When `AUTH_MODE=oidc` and `OIDC_AUTH_DIAGNOSTICS_ENABLED=true`, a `401` body also has a `reason` field. Its value is one of a fixed set of diagnostic strings, such as `missing_bearer_token` or `oidc_token_expired`. It never contains user, token, or query data. The same reason is logged as a warning with the auth mode, HTTP method, and path, and the query string is left out.

## Privacy Design

- **Counts and labels only.** Every response field is a count, a fixed enum label, a validated build or configuration version token, a UTC calendar date, or schema and suppression metadata. The response is built field by field from an allow-list. Database rows are never spread into it. Unknown labels and malformed or impossible counts are dropped, never echoed back.
- **k ≥ 5, applied once, to base cells.** A base cell (one UTC day × one full label tuple) is released only with at least 5 distinct contributor hashes. A cell with 4 is withheld, and a cell with 5 is shown.
  - Every digest statement starts with the same `base` → `released` / `withheld` CTE prefix, and that is the only place k is applied (`cell_contributor_count >= $6` and `< $6`).
  - Periods, rollups, bucket counts, and week buckets are only sums of released base cells. Nothing coarser is gated again.
  - The mapper checks again. Each row carries the smallest contributor count among its base cells, and a row below 5 is withheld. The mapper also suppresses the whole window if the qualified bucket count is missing or impossible.
- **Differencing within one snapshot reveals nothing.** Every number in a response is a sum of whole released base cells. Within one snapshot, take any two numbers from one response, or from responses with different windows, granularities, or families. Their difference is a signed sum of whole released base cells. So subtracting can never recover a withheld cell's events. That holds for a week minus its days, a long window minus a shorter one, and a period row minus its `durations`, `fieldFriction`, or `builds` breakdown. The `hasSuppressedGroups` booleans are the only output that a withheld cell can change. Narrowing the window can show which day has a withheld cell, but never its size. `tests/improvementFrictionDigestDifferencing.test.ts` checks this against an independent oracle.
- **What this does not protect.**
  - **Repeated reads over time.** Counts are live. Late uploads (events that arrive after a read, with an earlier `occurred_at`) and expiry change released cells between reads. The difference between two reads of the same released cell is exactly the events that arrived or expired in between. If only one or two contributors uploaded late, that delta reveals their late events. The guarantee above does not cover digests read at different times. Freezing buckets after an upload cutoff would fix this; it is not built.
  - **Hash secret rotation.** The contributor hash is an HMAC of the account and actor IDs, computed with `IMPROVEMENT_HASH_SECRET` when the event is received. If the secret is rotated during a UTC day, one person's events that day can carry two hashes and count twice toward k. Late uploads for earlier days are also hashed with the new secret, so they can double-count a person on an earlier day too. Rule: rotate only with a documented procedure, for example at UTC midnight with the late-upload caveat recorded. Until that procedure exists, read k as "5 distinct hashes", not "5 people".
  - **Volume skew.** k counts distinct contributors, not each contributor's share of events. A released cell can still be dominated by one contributor's event volume. It still has no identity, role, or time of day attached.
  - **Hashes, not people.** k counts distinct hashes. One hash is one actor ID in one account. A person with two actor identities counts twice, and a credential shared by several people (such as the `AUTH_MODE=token` actor) counts once.
- **Trade-off: more suppression.** k now applies to the finest cell, so more data is withheld than with a per-family gate. A period cell with 9 contributors is still withheld unless 5 of them share one full label tuple on one day. Small accounts may see `suppressed: true`, or empty families, more often. A coarser base cell would release more. For example, a family's extra dimensions could be dropped from both the base cell and that family's output. That is a future option for Tina, not done here.
- **Suppression metadata is boolean.** Withheld cells are reported as one boolean per family, never as a count.
- **No row-level identifiers.** `contributor_hash` only appears in SQL inside `COUNT(DISTINCT contributor_hash)`. The digest never selects or returns event IDs, workflow run IDs, event fingerprints, role class, account, user, or actor identifiers. It never returns timestamps more precise than a date, or prompt, parser, model, evaluator, or app versions. `frictionDigestForbiddenKeys` in `improvementContracts.ts` lists these keys, along with exact contributor-count keys. The tests scan every response body for them, at every status code.
- **Bounded windows.** Only finalized buckets are returned, windows are at most 90 days, and every window stays inside event retention.
- **Account-scoped.** The account comes from the caller's single active membership. The request cannot supply it, and an extra `accountId` query key is rejected. Every SQL statement is parameterized and filtered by `account_id = $1`. The builds configuration join also matches on the same account.
- **Read-only, one snapshot.** All digest queries run in one `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY` transaction. The snapshot timestamp is read once at the start and used for every expiry check. If a statement fails, the transaction is rolled back and the connection released. The endpoint does not insert, update, or delete anything, bootstrap config, or run retention maintenance.

Known limits:

- **Size.** There is no row cap. Response size depends on the number of period buckets (up to 89 finalized days, or 12 complete ISO weeks), the number of enum label combinations, and the number of distinct build and configuration versions in the window. Each of the up to nine digest statements recomputes the base cells for the window.
- **Request logging.** Fastify's default request logging (configured in `app.ts`, and not changed in this PR) can record the raw request URL, including the query string: `from`, `to`, `granularity`, and any rejected extra keys such as `accountId`. Response bodies are not logged. Backlog: drop or redact the query string for this route.
- **Token auth in production.** The production config accepts `AUTH_MODE=token`. In token mode, the shared `SYNC_API_TOKEN` authenticates as `SYNC_API_ACTOR_ID`. If that actor has exactly one active `owner` or `admin` membership, the token can read this digest. Production is expected to run OIDC. See Auth below.
- **Build labels echoed verbatim.** There is no server-side build registry. Any `buildVersion` that is `web.local` or a compact dotted number is returned exactly as clients sent it. Configuration labels are returned only if they are registered in `improvement_workflow_configs` for the account.
- **Expiry and daylight saving time.** `expires_at = occurred_at + INTERVAL '90 days'` (the migration 035 CHECK constraint and ingestion) is evaluated in the database session time zone. In a non-UTC session, 90 days that span a spring-forward change last 89 days and 23 hours. So rows can expire one hour early, and the oldest accepted UTC day (today − 89) can be slightly partial. Fixing this needs a migration; it is out of scope and Tina's call.
- **`/summary` is not suppressed.** The pre-existing `GET /v1/improvement/summary` endpoint returns per-event-type totals and contributor counts to any member of the account, with no k suppression. That is out of scope for this PR and is on the backlog.
- **Live verification is local only.** The live test has passed only against a disposable local PostgreSQL 16.16 database with synthetic data, not in CI or on the hosted database's version. Run `tests/improvementFrictionDigestPostgres.live.test.ts` against a disposable synthetic database on the target version before enabling `IMPROVEMENT_SYSTEM_ENABLED` anywhere.

## Auth (Implemented)

The digest has no authentication path of its own. It uses whatever backend authentication mode is configured, through `requireRole("viewer")`:

- dev headers, when `DEV_AUTH_ENABLED=true` (never allowed in production);
- the shared sync API token, when `AUTH_MODE=token`;
- backend-verified OIDC JWTs, when `AUTH_MODE=oidc`.

Production is expected to run OIDC, but the production config also accepts token mode (see Known limits). In every mode, the caller also needs exactly one active account membership whose role is `owner` or `admin`.

## PROPOSED Box-Usable Auth (Not Implemented)

None of the following exists yet. No credential, secret, identity, or environment variable has been created for the box. Creating any of them needs Tina's explicit yes.

- **Option A (preferred, no code change).** A dedicated OIDC machine identity issued by the existing identity provider. It needs two things: an auth role of `viewer` or higher, so it passes `requireRole("viewer")`, and exactly one active `admin` membership in the target account. Tina must say yes before it is provisioned. The box routine fetches a short-lived token at run time. The token is never stored in the repo, the output folder, or logs.
- **Option B (needs a later code PR and Tina's yes for any env var).** A scoped, read-only digest token. The server would store only its SHA-256 hash, in a server environment variable. The token would work only for this one GET route and one account. It would need its own reviewed PR and tests before it could be used.
