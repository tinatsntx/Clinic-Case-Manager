# Mastermind Packet

Updated: 2026-06-20

## Coordination Mode

- Smooth Stack: work in small verified slices, keep boundaries explicit, and move only after evidence is recorded.
- Mastermind thread: https://chatgpt.com/g/g-p-68fb8831e1608191bfa5e78bd79c45e9/c/6a3436d2-904c-83ea-87da-e9c4f8d86f70
- Required mode for mastermind: GPT-5.5 Pro Standard only.
- Browser control: do not use Chrome or browser control for this loop.
- Coordination channels: this packet, `session-status.md`, commits on `origin/main`, and GitHub checks.

## Latest Verified Slice

Slice 62: refresh post-route CaseProof lab-directory docs/static guards.

Commit pushed to `origin/main`:

```text
3f49af98a15d6df30b72e4b5a010119d27f360d6
```

Commit message:

```text
docs: refresh CaseProof lab directory route boundary
```

What changed:

- Refreshed lab-directory planning docs that still used pre-Slice-60 route-blocked language.
- Updated `docs/caseproof-lab-directory-web-display-plan.md` and owner-review language so the backend routes are recognized while web client/display remains owner-gated.
- Updated feature-flag, schema-boundary, Postgres store, memory-proof, handoff, and loop-status docs for the post-route boundary.
- Updated doc/static guards in `sync-backend/tests/caseproofLabDirectoryWebDisplayPlanDocs.test.ts`, `sync-backend/tests/caseproofLabDirectoryFeatureFlagPlanDocs.test.ts`, and `sync-backend/tests/caseproofLabDirectorySchemaBoundary.test.ts`.

Boundary confirmations:

- The approved disabled backend lab-directory routes exist and remain the only backend route boundary.
- Web lab-directory client/display remains absent and blocked by the exact web-display approval phrase.
- The lab-directory flag remains default false and required false in production/PHI gates.
- The lab-directory table name remains absent from route/web/UI code; table references stay limited to migration, restore-drill count proof, and the approved read-only store.
- No web client, UI, new route, write path, production enablement, public/no-login link, lab exchange, case packet behavior, missing-info behavior, routing-decision behavior, uploads/storage, AI/model call, or PHI behavior was added.

Verification completed locally before push:

```text
cd sync-backend && npm test -- --run tests/caseproofLabDirectoryWebDisplayPlanDocs.test.ts tests/caseproofLabDirectoryFeatureFlagPlanDocs.test.ts tests/caseproofLabDirectorySchemaBoundary.test.ts tests/platformLabDirectoryMemory.test.ts tests/caseproofPostgresLabDirectoryStorePlanDocs.test.ts tests/caseproofPostgresLabDirectoryStoreBoundary.test.ts tests/caseproofLabDirectoryImplementationHandoffDocs.test.ts tests/caseproofLabDirectoryAcceptanceSmokePlanDocs.test.ts tests/caseproofLabDirectoryDependencyMatrixDocs.test.ts tests/caseproofLabDirectoryImportBoundary.test.ts
cd sync-backend && npm test
cd sync-backend && npm run build
git diff --cached --check
staged safety scans for secret-like added lines, PHI-shaped added lines, and runtime/config/script/env file creep
```

Observed results:

- Focused docs/static-guard suite: 10 files, 77 tests passed.
- Backend full suite: 95 files, 1016 tests passed.
- Backend build passed.
- Diff and safety scans passed.
- GitHub Web Sync CI run `27884338330` completed successfully for `3f49af98a15d6df30b72e4b5a010119d27f360d6`.

## Next Proposed Slice

Slice 63 candidate: read-only web CaseProof lab-directory display/client adoption boundary.

Do not begin implementation unless Tina provides the exact web display approval phrase already recorded in the lab-directory docs:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

Until that phrase is present, owner-independent work should be limited to documentation, static guard cleanup, GitHub check follow-up, or status coordination.
