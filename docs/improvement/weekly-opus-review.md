# Weekly Opus Friction Review (Proposed Spec Only)

## Status

This is a proposed spec. The routine, schedule, credentials, and output folder do not exist, and nothing in this document has been built or scheduled.

## Prerequisites

The routine cannot run until all of these are true:

1. Tina approves this spec, including the draft PR creation it describes, and approves one box auth option from `docs/improvement/friction-digest.md`.
2. The friction digest endpoint is merged, deployed, and enabled with `IMPROVEMENT_SYSTEM_ENABLED`. Before it is enabled, its SQL has passed the live synthetic PostgreSQL test described in that document.
3. The approved auth option is provisioned. Option B also needs its own reviewed code PR first.
4. The routine, its schedule, and its output folder have been created.

Opening draft PRs is a departure from the no-PR default in `AGENTS.md` and `docs/bounded-continuous-improvement.md`. That departure applies only after Tina approves this spec.

## Schedule

- Every Monday at 8:00 AM America/Chicago, on Eddie's box.
- Runs headless with `claude -p --model opus`. `opus` is an alias that currently resolves to Claude Opus 5.5. If a reproducible model is required, pin the explicit model ID (`claude-opus-5-5`) instead of the alias.
- **Skip check (daily digest since the last covered day):**
  - Each successful run stores the last UTC day its digests covered, in `covered-through.txt` (see Storage). That is the `to` of its daily digest, or on the first run the `to` of the default digest. A successful run is one that passed the skip check and wrote its findings. Skipped and failed runs store nothing, so their days are checked again by the next run.
  - Request `granularity=day`, `to` = yesterday (UTC), and `from` = the stored covered-through date plus 1 day, clamped so it is no earlier than today minus 89 days.
  - Use the stored `to` date, never the run date. A Monday run covers through Sunday, so starting the next window on the day after the run date (Tuesday) would skip a Monday.
  - If `from` would be later than `to`, there are no new finalized days. Write `FINDINGS.md` saying so, and stop.
  - On the first run there is no stored date. Skip this separate request and use the default 4-week digest for the check instead.
  - If the checked digest has `suppressed: true` (so `totalEventCount` is `null`), or `totalEventCount` is below 50, write a short `FINDINGS.md` saying "skipped: too few new events" and stop.

## Inputs

- **Two digest requests,** both `GET /v1/improvement/admin/friction-digest`:
  - the daily digest since the last run (when one applies; see the skip check);
  - the default digest with no query parameters: the last 4 complete ISO weeks, ending on the last completed Sunday.

  These are the only backend data the routine sees.
- **How to read the digest:**
  - `buildVersion` labels are echoed verbatim. There is no server-side build registry, so a build label is whatever compact build number clients sent. Treat it as a label, not as proof that the build exists. `configurationVersion` labels are server-owned.
  - Counts can drift between runs. Digests are live, so late uploads and 90-day expiry change counts for days that an earlier run already read. A changed count for an already-covered period is not a trend. Compare runs only on the windows each one requested.
- **A clean, read-only checkout of the repo,** used to map hotspots to code.
- **Read-only lookups:** existing Linear issues (to avoid duplicates), and the last covered day, read from `covered-through.txt` in the most recent dated folder under the storage path below that has one.
- **Not allowed:** raw events, PHI, a database connection, or any change to the event or digest allow-lists.

## Outputs

1. **`FINDINGS.md`:** the top 3–5 ranked friction hotspots. Each one includes:
   - its digest evidence: which `periods` row or rollup, its labels, `eventCount`, `publishedBuckets` (for rollups), the digest's `publishedBucketCount`, and the `window`;
   - the likely code location;
   - a confidence level;
   - a proposed next step.

   It also links every Linear issue and draft PR the run opened.
2. **Linear issues:** one per hotspot that the routine corroborated in the code. Before filing, the routine checks for an existing issue. The issue contains only aggregate digest evidence, together with the code location and the proposed next step.
3. **Draft PRs:** at most 1–2 per run, and only after Tina approves this spec. Each one:
   - is small, has a single purpose, and includes tests;
   - uses synthetic test data only;
   - is made from a separate disposable clone, never from the read-only checkout.

   Draft PRs may not change auth, privacy thresholds, retention, allow-lists, or clinical, readiness, or identity-matching rules.

## Review Gates (Every PR)

### Automated box checks (run on the box before the draft PR is opened)

1. Codex review on the box CLI: `codex exec -m gpt-6.2-sol -c model_reasoning_effort="xhigh"`.
2. Gemini wording pass on the box CLI: `env -u GEMINI_API_KEY ~/.local/bin/agy --model gemini-4-neon-xhigh --effort xhigh`.

The draft PR is opened only if both checks pass on the exact diff it will contain.

### Human gate (after the draft PR is open, before any merge)

3. Riley's verdict on the exact head SHA. Any later push voids the verdict, and the PR needs review again. A passing verdict does not authorize a merge. Only Tina approves merges.

## Approval Boundaries

- Only Tina approves merges, builds, deploys, production setting changes, allow-list changes, new credentials or env vars, and initial adoption of this spec and its auth option. The routine itself never merges, builds, deploys, or changes production settings.
- No auto-merge.
- No AI processing of real-patient data. All test data is synthetic.

## Storage

Each run writes to `/workspace/eddie/ccm-improvement-reviews/YYYY-MM-DD/`, where the date is the run's UTC date:

- `digest.json` (the default 4-week digest) and `digest-since-last-run.json` (the daily digest, when requested). Each one is saved verbatim, exactly as returned, and only if the response was HTTP 200.
- `FINDINGS.md`, on every run. It holds the links to any issues or PRs that were opened.
- `covered-through.txt`, only on a successful run: one `YYYY-MM-DD` line, the last UTC day the run's digests covered (see the skip check).

Tokens and credentials are never written to this folder, to logs, or to the repo.

## Failure Handling

A run goes through these steps in order:

1. Fetch the digests.
2. Write `FINDINGS.md`.
3. File Linear issues.
4. For each PR: run the automated review gates, then open the draft PR.

A failure stops the steps that come after it.

- **Digest 4xx or 5xx:** write `FINDINGS.md` with the HTTP status and `error` code only (plus the fixed `reason` string, if the response has one). Save no digest file, and open no issues or PRs.
- **Digest `suppressed: true`:** write `FINDINGS.md` saying the window is below the contributor minimum, and open nothing.
- **The Opus run fails:** write `FINDINGS.md` recording which step failed. Open no new issues or PRs.
- **An automated review gate (Codex or Gemini) fails:** do not open that draft PR. Record the failed gate in `FINDINGS.md` and in the related Linear issue. Linear issues that were already filed stay open, and draft PRs that were already opened stay unmerged.