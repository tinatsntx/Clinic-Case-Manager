# Friction Digest

## Status

`GET /v1/improvement/admin/friction-digest` is implemented in `sync-backend` behind the existing `IMPROVEMENT_SYSTEM_ENABLED` flag (default off). It is not deployed or enabled anywhere, and no credential exists for it. The endpoint only reads data.

The digest SQL is covered by unit tests against a behavioral SQL simulator (`sync-backend/tests/helpers/frictionDigestSqlSimulator.ts`). It has not yet run against a live PostgreSQL database. The env-gated integration test `sync-backend/tests/improvementFrictionDigestPostgres.live.test.ts` (set `IMPROVEMENT_TEST_DATABASE_URL` to a disposable synthetic database) must pass before anyone turns on `IMPROVEMENT_SYSTEM_ENABLED`.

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

This example is the expected output for the synthetic fixture in `sync-backend/tests/improvementFrictionDigest.test.ts`, so the tests check it. In that fixture, one week has only 4 contributors, and one cell in the week of 2026-11-16 has only 4. Both are withheld, so every `hasSuppressedGroups` flag is `true`.

A **bucket** is one finalized UTC day (`day`) or one complete ISO week (`week`). A **cell** is one bucket combined with one set of labels. Every count comes from unexpired `improvement_events` rows, meaning `expires_at` is later than the snapshot timestamp read once inside the read-only transaction. Buckets are computed in explicit UTC: `occurred_at AT TIME ZONE 'UTC'`, truncated to the day or to the ISO week's Monday.

- `window`: the resolved request window. `days` is the number of UTC calendar days it covers.
- `minimumContributors`: always `5`. This is k, the minimum number of distinct contributors.
- `suppressed`: `true` when no bucket in the window has at least 5 distinct contributors. In that case `publishedBucketCount` is `0`, `totalEventCount` is `null`, every array is empty, `hasSuppressedGroups` is `null`, and no breakdown query runs. The payload is byte-for-byte the same whether the window had 0, 1, 2, 3, or 4 contributors.
- `publishedBucketCount`: the number of buckets in the window that have at least 5 distinct contributors overall.
- `periods`: one row per released cell. A cell is released only if it has at least 5 distinct contributors within its own bucket, so every `eventCount` is at least 5. `periodStart` is the UTC day itself, or the Monday of its ISO week. Role class is never selected.
- `totalEventCount`: exactly the sum of `periods[].eventCount`. Withheld cells are not counted.
- `rollups`: each row is the sum of that row's released per-bucket cells only. `publishedBuckets` is the number of buckets that added a released cell to the row, so every row has `eventCount >= 5 × publishedBuckets`. `fieldFriction` only includes events that have a `fieldKey`. `disposition` and `confidenceBand` can be `null`. Rows are ordered by `eventCount` descending, then by their labels.
- `builds`: `buildVersion` is `web.local` or a compact dotted number (`^[0-9]{1,6}([.][0-9]{1,4}){0,2}$`, for example `624`, `20400`, or `2.4.0`). `configurationVersion` must name a server-owned row in `improvement_workflow_configs` for the same account. The mapper also drops any label that looks like a UUID, a hash, a timestamp, or a long number.
- `hasSuppressedGroups`: one boolean per cell family (`periods`, `fieldFriction`, `durations`, `builds`). It is `true` when at least one cell in that family was withheld below k, and `null` when the whole window is suppressed. It never says how many cells were withheld or how many contributors they had.

The response never contains `contributorCount`, `contributor_count`, or any other exact contributor or suppressed-group count.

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
- **k ≥ 5 per bucket and per cell.** A bucket counts toward `publishedBucketCount` only with at least 5 distinct contributors. A cell is released only with at least 5 distinct contributors in its own bucket: a cell with 4 is withheld, and a cell with 5 is shown. SQL enforces this with `HAVING COUNT(DISTINCT contributor_hash) >= $6`. The mapper checks again, and it also suppresses the whole window if the qualified bucket count is missing or impossible.
- **No differencing across windows.** Buckets are finalized and never overlap within one granularity. Rollups add up only cells that were already released. Adding a bucket with 1 to 4 contributors to a window that already qualifies leaves every released count unchanged. So two overlapping windows cannot be subtracted to expose a small group. Only the `hasSuppressedGroups` booleans can change.
- **Suppression metadata is boolean.** Withheld cells are reported as one boolean per family, never as a count.
- **No row-level identifiers.** `contributor_hash` only appears in SQL inside `COUNT(DISTINCT contributor_hash)`. The digest never selects or returns event IDs, workflow run IDs, event fingerprints, role class, account, user, or actor identifiers. It never returns timestamps more precise than a date, or prompt, parser, model, evaluator, or app versions. `frictionDigestForbiddenKeys` in `improvementContracts.ts` lists these keys, along with exact contributor-count keys. The tests scan every response body for them, at every status code.
- **Bounded windows.** Only finalized buckets are returned, windows are at most 90 days, and every window stays inside event retention.
- **Account-scoped.** The account comes from the caller's single active membership. The request cannot supply it, and an extra `accountId` query key is rejected. Every SQL statement is parameterized and filtered by `account_id = $1`. The builds configuration join also matches on the same account.
- **Read-only, one snapshot.** All digest queries run in one `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY` transaction. The snapshot timestamp is read once at the start and used for every expiry check. If a statement fails, the transaction is rolled back and the connection released. The endpoint does not insert, update, or delete anything, bootstrap config, or run retention maintenance.

Known limits:

- **Size.** There is no row cap. Response size depends on the number of period buckets (up to 89 finalized days, or 12 complete ISO weeks), the number of enum label combinations, and the number of distinct build and configuration versions in the window.
- **Volume skew.** k counts distinct contributors, not each contributor's share of events. A released cell can still be dominated by one contributor's event volume. It still has no identity, role, or time of day attached.
- **Live verification pending.** The SQL has not yet run against a live PostgreSQL database. Run `tests/improvementFrictionDigestPostgres.live.test.ts` against a disposable synthetic database before enabling `IMPROVEMENT_SYSTEM_ENABLED` anywhere.

## Auth (Implemented)

The endpoint uses the existing backend authentication: OIDC in production, through `requireRole("viewer")`. The caller also needs exactly one active account membership whose role is `owner` or `admin`. The digest has no authentication path of its own.

## PROPOSED Box-Usable Auth (Not Implemented)

None of the following exists yet. No credential, secret, identity, or environment variable has been created for the box. Creating any of them needs Tina's explicit yes.

- **Option A (preferred, no code change).** A dedicated OIDC machine identity issued by the existing identity provider. It needs two things: an auth role of `viewer` or higher, so it passes `requireRole("viewer")`, and exactly one active `admin` membership in the target account. Tina must say yes before it is provisioned. The box routine fetches a short-lived token at run time. The token is never stored in the repo, the output folder, or logs.
- **Option B (needs a later code PR and Tina's yes for any env var).** A scoped, read-only digest token. The server would store only its SHA-256 hash, in a server environment variable. The token would work only for this one GET route and one account. It would need its own reviewed PR and tests before it could be used.
