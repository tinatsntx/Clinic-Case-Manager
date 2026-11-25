# Friction Digest

## Status

`GET /v1/improvement/admin/friction-digest` is implemented in `sync-backend` behind the existing `IMPROVEMENT_SYSTEM_ENABLED` flag (default off). This change does not deploy it, turn it on, or create any credential. The endpoint only reads data.

## Purpose

The digest shows an account owner or admin where workflows lose time or need corrections. It returns counts and fixed enum labels only. The weekly review routine (`docs/improvement/weekly-opus-review.md`) reads this digest and nothing else from the backend.

## Request

| Query param   | Format                 | Default         | Notes                                             |
| ------------- | ---------------------- | --------------- | ------------------------------------------------- |
| `from`        | `YYYY-MM-DD` (UTC day) | `to` minus 27   | Inclusive.                                        |
| `to`          | `YYYY-MM-DD` (UTC day) | today (UTC)     | Inclusive.                                        |
| `granularity` | `day` or `week`        | `week`          | A week is an ISO week that starts on Monday.      |

The request fails with 400 `invalid_improvement_query` if any of these is true:

- the query has a key other than these three, or repeats a key;
- a date is malformed or impossible (for example `2026-02-30`);
- `from` is after `to`;
- `to` is after today (UTC);
- `from` is before today minus 89 days (the earliest day still fully inside the 90-day event retention);
- the window is longer than 90 days.

The query is validated against a single clock reading. Validation runs before any membership lookup or store call. If only `to` is given, `from` defaults to `to` minus 27 days and must still be inside retention.

## Response

Schema version: `ccm.improvementFrictionDigest.v1`. Synthetic example:

```json
{
  "schemaVersion": "ccm.improvementFrictionDigest.v1",
  "window": { "from": "2026-10-29", "to": "2026-11-25", "granularity": "week", "days": 28 },
  "minimumContributors": 5,
  "contributorCount": 7,
  "suppressed": false,
  "totalEventCount": 12,
  "periods": [
    { "periodStart": "2026-11-16", "appSurface": "iphone", "workflow": "case_import", "stage": "parse",
      "eventType": "parser_missed_field", "outcomeCode": "partial", "errorCode": "none", "eventCount": 12 }
  ],
  "rollups": {
    "fieldFriction": [
      { "eventType": "field_corrected", "fieldKey": "patient_identifier", "disposition": "corrected",
        "confidenceBand": "low", "eventCount": 9, "contributorCount": 6 }
    ],
    "durations": [
      { "workflow": "case_import", "stage": "ai_review", "eventType": "ai_succeeded",
        "durationBucket": "15s_to_30s", "eventCount": 20, "contributorCount": 5 }
    ],
    "builds": [
      { "buildVersion": "20400", "configurationVersion": "bounded.v1", "eventType": "sync_failed",
        "outcomeCode": "retryable_failure", "errorCode": "timeout", "eventCount": 3, "contributorCount": 5 }
    ]
  },
  "suppressedGroups": { "fieldFriction": 3, "durations": 1, "builds": 0 }
}
```

- `contributorCount`: the number of distinct contributors with unexpired events in the window. Only the number is returned.
- `suppressed`: `true` when `contributorCount` is below 5. In that case `totalEventCount` is `null`, every array is empty, every `suppressedGroups` value is 0, and no breakdown query runs.
- `periods`: sums from `improvement_daily_aggregates`, bucketed by UTC day or ISO week. `periodStart` is the day itself, or the Monday of its week. The first and last weeks can be partial because only days inside the window are counted. Role class is never selected.
- `totalEventCount`: the sum of `periods[].eventCount`.
- `rollups`: sums and distinct-contributor counts from unexpired `improvement_events` in the window. `fieldFriction` only includes events that have a `fieldKey`. `disposition` and `confidenceBand` can be `null`. Rows are ordered by `eventCount` descending, then by their labels.
- `suppressedGroups`: for each rollup, the number of groups hidden because fewer than 5 distinct contributors were in them.

### Errors

Every error body has the form `{ "error": "<code>" }`, with no other fields.

| Status | Code                               | When                                                       |
| ------ | ---------------------------------- | ---------------------------------------------------------- |
| 400    | `invalid_improvement_query`        | Any query rule above fails.                                |
| 401    | `authentication_required`          | Credentials are missing or invalid.                        |
| 403    | `exact_active_membership_required` | The caller has zero, several, or an inactive membership.   |
| 403    | `account_admin_required`           | The membership role is not `owner` or `admin`.             |
| 404    | `not_found`                        | `IMPROVEMENT_SYSTEM_ENABLED` is off (checked before auth). |
| 503    | `account_store_unavailable`        | No account store is configured.                            |
| 503    | `improvement_store_unavailable`    | No improvement store is configured.                        |
| 500    | `internal_server_error`            | Unexpected failure. The message is not returned or logged. |

## Privacy Design

- **Counts and labels only.** Every response field is a count, a fixed enum label, a validated build or configuration version token, or a calendar date. The response is built field by field from an allow-list. Database rows are never spread into it. Unknown labels or malformed counts are dropped, never echoed back.
- **k ≥ 5.** The whole window is suppressed below 5 distinct contributors. Each rollup group needs at least 5 distinct contributors: a group with 4 is hidden and a group with 5 is shown. SQL enforces this with `HAVING COUNT(DISTINCT contributor_hash) >= 5`, and the mapper checks again.
- **No row-level identifiers.** `contributor_hash` only appears in SQL inside `COUNT(DISTINCT contributor_hash)`. The digest never selects or returns event IDs, workflow run IDs, event fingerprints, role class, account, user, or actor identifiers. It also never returns timestamps more precise than a date, or prompt, parser, model, evaluator, or app versions. `frictionDigestForbiddenKeys` in `improvementContracts.ts` lists these keys, and the tests scan every response body for them.
- **Bounded windows.** Windows are at most 90 days, never in the future, and always inside event retention.
- **Account-scoped.** The account comes from the caller's single active membership. The request cannot supply it, and an extra `accountId` query key is rejected. Every SQL statement is parameterized and filtered by `account_id = $1`.
- **Read-only.** All digest queries run in one `REPEATABLE READ READ ONLY` transaction. The endpoint does not insert, update, or delete anything, bootstrap config, or run retention maintenance.

Known limits:

- Period rows are only suppressed at the window level. The daily aggregate table has no contributor column, so in an account with 5 or more contributors, a single period row can reflect one person's activity. It still has no identity, role, or time of day attached.
- There is no row cap. Response size is bounded by the enum combinations and by the number of distinct build and configuration versions in the window.
- `aggregate_day` is written in the database session timezone, which is UTC on the backend. Day buckets assume this.

## Auth (Implemented)

The endpoint uses the existing backend authentication: OIDC in production, with the usual minimum role, plus exactly one active account membership whose role is `owner` or `admin`. Nothing new was added to authentication.

## PROPOSED Box-Usable Auth (Not Implemented)

Nothing below exists yet. This change creates no credential, secret, identity, or environment variable. Creating any of them needs Tina's own yes.

- **Option A (preferred, no code change).** A dedicated OIDC machine identity issued by the existing identity provider, with one active `admin` membership in the target account. The box routine fetches a short-lived token at run time. The token is never stored in the repo, the output folder, or logs.
- **Option B (needs a later code PR and Tina's yes for any env var).** A scoped, read-only digest token. The server would store only its SHA-256 hash, in a server environment variable. The token would work only for this one GET route and one account. It would need its own reviewed PR and tests before it could be used.
