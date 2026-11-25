# Weekly Opus Friction Review (Spec Only)

## Status

This is a spec. The routine, schedule, credentials, and output folders do not exist yet. It cannot run until Tina approves one of the box auth options in `docs/improvement/friction-digest.md`. Opening draft PRs is a departure from the no-PR default in `docs/bounded-continuous-improvement.md` and `AGENTS.md`, so it applies only after Tina approves this spec.

## Schedule

- Every Monday at 8:00 AM America/Chicago, on Eddie's box.
- Runs headless: `claude -p --model opus` (Claude Opus 5.5).
- **Skip check:** fetch a digest for the days since the last run (`from` = last run date, `to` = today, `granularity=day`). If `totalEventCount` is below about 50, write a short `FINDINGS.md` saying "skipped: too few new events" and stop. The first run uses the default window for this check.

## Inputs

- The friction digest JSON (`GET /v1/improvement/admin/friction-digest`, default 28-day weekly window). This is the only backend data the routine sees.
- A clean, read-only checkout of the repo, used to map hotspots to code.
- Not allowed: raw events, PHI, a database connection, or any change to the event or digest allow-lists.

## Outputs

1. **`FINDINGS.md`:** the top 3–5 ranked friction hotspots. Each one cites its digest evidence (rollup or period, labels, `eventCount`, `contributorCount`, window), the likely code location, a confidence level, and a proposed next step.
2. **Linear issues:** one per confirmed hotspot, after checking for an existing issue. The issue includes digest evidence only.
3. **Draft PRs:** at most 1–2 per run. Each one is small, has a single purpose, includes tests, and uses synthetic test data only. PRs are made from a separate disposable clone, never from the read-only checkout. They may not change auth, privacy thresholds, retention, allow-lists, or clinical, readiness, or identity-matching rules.

## Review Gates (Every PR)

1. Codex review on the box CLI: `codex exec -m gpt-6.2-sol -c model_reasoning_effort="xhigh"`.
2. Gemini wording pass on the box CLI: `env -u GEMINI_API_KEY ~/.local/bin/agy --model gemini-4-neon-xhigh --effort xhigh`.
3. Riley's verdict on the exact head SHA. Any later push voids the verdict, and the PR needs review again.

## Approval Boundaries

- Tina approves only merges and builds/deploys.
- No auto-merge, and the routine never builds, deploys, or changes production settings.
- No AI processing of real-patient data. All test data is synthetic.

## Storage

Each run writes to `/workspace/eddie/ccm-improvement-reviews/YYYY-MM-DD/`:

- `digest.json` and `digest-since-last-run.json` (the digest responses exactly as returned);
- `FINDINGS.md`;
- links to any issues or PRs that were opened.

Tokens and credentials are never written to this folder, to logs, or to the repo.

## Failure Handling

- **Digest 4xx or 5xx:** write `FINDINGS.md` with the status and error code only, and open nothing.
- **Digest `suppressed: true`:** write `FINDINGS.md` saying the window is below the contributor minimum, and open nothing.
- **The Opus run or a review gate fails:** write `FINDINGS.md` recording which step failed. Open no new issues or PRs, and leave any existing draft PR unmerged.
