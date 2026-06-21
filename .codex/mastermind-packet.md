# Mastermind Packet

Updated: 2026-06-20

## Coordination Mode

- Smooth Stack: work in small verified slices, keep boundaries explicit, and move only after evidence is recorded.
- Mastermind thread: https://chatgpt.com/g/g-p-68fb8831e1608191bfa5e78bd79c45e9/c/6a3436d2-904c-83ea-87da-e9c4f8d86f70
- Required mode for mastermind: GPT-5.5 Pro Standard only.
- Browser control: do not use Chrome or browser control for this loop.
- Coordination channels: this packet, `session-status.md`, commits on `origin/main`, and GitHub checks.

## Latest Local-Verified Slice

Slice 95: enabled synthetic metadata-only route policy adoption.

Commit identity:

```text
This packet update is intended as the Slice 95 implementation commit; the implementation SHA is reported after the guarded push.
```

Commit message:

```text
feat: adopt CaseProof exchange route policy
```

Observed results:

- Slice 93 GitHub check: after the three-minute wait, `gh run list --commit a951383b` returned Web Sync CI run `27895581134` completed successfully for `a951383bf0895790b81e5438030f69599ac060c8`.
- Slice 94 GitHub check: after the three-minute wait, `gh run list --commit b629ddd1` returned no workflow runs.
- Updated the four external exchange/send draft route candidates so synthetic enabled requests return pure route-policy verdict metadata instead of `501`.
- Preserved disabled `404` before auth and body parsing while `CASEPROOF_EXTERNAL_EXCHANGE_ENABLED=false`.
- Enabled route policy adoption uses existing backend auth, `operator`-or-stricter actor role, and exactly one active non-deleted account membership from the read-only account store.
- Enabled POST bodies are rejected before body parsing or account lookup, and any query string is rejected generically before account lookup without passing client query keys into policy evaluation.
- Added `docs/caseproof-external-exchange-enabled-route-policy-adoption.md` and updated coordination/runtime docs so restarts treat this as metadata-only verdict proof.
- No request-body parsing, draft persistence, exchange persistence, status-event persistence, lab-directory lookup, verified-lab live lookup, route consumer, API client method, UI, iOS runtime behavior, account switching, migration, write/upsert/seed/audit row, delivery integration, email/SMS/portal/webhook/EDI send, lab acceptance or hold write, missing-info send, retry behavior, public/no-login link, upload/storage path, AI/model call, production flag enablement, owner-approved true window, pilot start, or PHI behavior is added.
- Focused external-exchange route suite passed: 1 file, 8 tests.
- Focused external-exchange boundary/import/docs suite passed: 10 files, 64 tests.
- Backend full suite passed: 113 files, 1130 tests.
- Backend build passed.
- `git diff --check` passed with CRLF notices only.
- Route-source/body-query/secret scans passed with no matches.

## Most Recent Audited Coordination Marker

The most recent audited coordination marker before this status update is:

```text
81f9d0a384531b4bc9c3870fe8d258da8ccd83c4
```

Direct GitHub run lookup for that marker returned no workflow runs. Slice 95 is the latest local-verified CaseProof slice in this packet update; the latest CI-verified CaseProof slice is Slice 93 at `a951383bf0895790b81e5438030f69599ac060c8`.

## Latest CI-Verified CaseProof Slice

Slice 93: pure external exchange/send route-policy contract.

Commit pushed to `origin/main`:

```text
a951383bf0895790b81e5438030f69599ac060c8
```

Commit message:

```text
feat: add CaseProof exchange route policy
```

Observed results:

- Direct GitHub run proof: Web Sync CI run `27895581134` passed for `a951383bf0895790b81e5438030f69599ac060c8`.
- Focused external-exchange route-policy/docs guard suite: 5 files, 32 tests passed.
- Backend full suite: 112 files, 1122 tests passed.
- Backend build passed.
- `git diff --check` passed with CRLF notices only.
- External-exchange route-policy runtime scan passed with no matches.

## Previous Local-Verified Slice

Slice 76: record hosted CI evidence for Slice 75.

Commit pushed to `origin/main`:

```text
e5137b22f283e975adc35b6a1b49a3969c967bbd
```

Commit message:

```text
docs: record CaseProof Slice 75 CI evidence
```

Observed results:

- Direct GitHub run proof: Web Sync CI run `27888538412` succeeded for `e5137b22f283e975adc35b6a1b49a3969c967bbd`.
- Focused coordination/static-guard suite: 6 files, 46 tests passed.
- Backend full suite: 95 files, 1020 tests passed.
- Backend build passed.
- `git diff --check` passed.
- Helper audits confirmed the slice stayed docs/static coordination-only.
- After the three-minute wait, the single GitHub run check returned no workflow runs for `d1c3a6e40dc3b02e22b079762d76fd89f8581c11`.

## Previous CI-Verified CaseProof Slice

Slice 75: record hosted CI evidence for Slice 74 and refresh acceptance-smoke boundary after the approved web display/client.

Commit pushed to `origin/main`:

```text
91bb27bf1228785efb2e5abc703d74a0d04c8221
```

Commit message:

```text
docs: record CaseProof Slice 74 CI evidence
```

Observed results:

- Focused docs/static-guard suite: 13 files, 101 tests passed.
- Backend full suite: 95 files, 1020 tests passed.
- Backend build passed.
- `git diff --check` passed.
- Acceptance-smoke docs and static guards now reflect the approved no-argument web client plus Settings-only read-only display while still blocking additional web surfaces.
- Helper audits confirmed the slice stayed docs/static coordination-only.
- After the three-minute wait, the single GitHub run check found Web Sync CI run `27888318133` completed successfully for `91bb27bf1228785efb2e5abc703d74a0d04c8221`.

## Next Proposed Slice

Next active candidate: enabled synthetic metadata-only route policy adoption.

Standing approval is recorded for continuing into the next slice. Keep it contract-first, synthetic, disabled/default-false where applicable, and do not bundle production enablement, writes, lab exchange, actual public link issuance, uploads/storage, AI/model calls, AI prompt/response/result storage, or PHI behavior unless the slice records the operational scope and passes the relevant gates.
