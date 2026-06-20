# Mastermind Packet

Updated: 2026-06-20

## Coordination Mode

- Smooth Stack: work in small verified slices, keep boundaries explicit, and move only after evidence is recorded.
- Mastermind thread: https://chatgpt.com/g/g-p-68fb8831e1608191bfa5e78bd79c45e9/c/6a3436d2-904c-83ea-87da-e9c4f8d86f70
- Required mode for mastermind: GPT-5.5 Pro Standard only.
- Browser control: do not use Chrome or browser control for this loop.
- Coordination channels: this packet, `session-status.md`, commits on `origin/main`, and GitHub checks.

## Latest Verified Slice

Slice 61: harden the CaseProof lab-directory API route boundary.

Commit pushed to `origin/main`:

```text
bb2c7201a883cc44bfc44d66d7997fd6f23ff03f
```

Commit message:

```text
test: harden CaseProof lab directory API routes
```

What changed:

- Added `sync-backend/tests/caseproofLabDirectoryRouteBoundary.test.ts`.
- Expanded `sync-backend/tests/caseproofLabDirectoryRoutes.test.ts`.
- Updated lab-directory docs, roadmap, `MASTER_GOAL_PROMPT.md`, and `CHATGPT_CODEX_HANDOFF.md` from route-blocked to backend-route-implemented/web-absent state.

Boundary confirmations:

- Disabled list/detail routes return 404 before auth, active-account scope resolution, or store access.
- Enabled routes require viewer auth.
- Active account scope is server-derived from the authenticated actor through the approved membership path.
- Multiple, missing, revoked, or invalid active memberships fail closed.
- Spoofed `accountId`, `userId`, `activeAccountId`, `createdByAccountId`, `x-account-id`, and `x-caseproof-account-id` values are ignored by route behavior.
- List route calls only `listLabDirectoryEntriesForAccount(activeAccountId)`.
- Detail route calls only `getLabDirectoryEntryById(activeAccountId, entryId)`.
- DTO remains exactly `id`, `entryKind`, `displayName`, `connectionStatus`, `caseProofVerificationStatus`, `manualPacketAllowed`, `seamlessExchangeEligible`, and `synthetic`.
- POST, PUT, PATCH, and DELETE remain absent.
- No web client, UI, write route, production enablement, public/no-login link, lab exchange, case packet behavior, missing-info behavior, routing-decision behavior, uploads/storage, AI/model call, or PHI behavior was added.

Verification completed locally before push:

```text
cd sync-backend && npm test -- caseproofLabDirectoryRoutes caseproofLabDirectoryRouteBoundary platformLabDirectoryApiPolicy platformLabDirectoryApiDto caseproofPostgresLabDirectoryStoreBoundary platformPostgresLabDirectoryStore config productionPreflight phiProductionGate caseproofRuntimeGateDocs
cd sync-backend && npm test -- caseproofLabDirectoryApiPlanDocs caseproofLabDirectoryImplementationHandoffDocs caseproofLabDirectoryDependencyMatrixDocs caseproofLabDirectoryAcceptanceSmokePlanDocs caseproofLabDirectoryImportBoundary caseproofLabDirectoryApprovalPhraseDriftDocs caseproofLabDirectoryFeatureFlagPlanDocs caseproofLabDirectoryWebDisplayPlanDocs caseproofLabDirectorySchemaBoundary
cd sync-backend && npm test
cd sync-backend && npm run build
cd web && npm test
cd web && npm run build
docker compose -f docker-compose.web-sync.yml config
git diff --cached --check
staged safety scans for secrets, PHI-shaped added lines, write-route creep, public/no-login route creep, web client/UI creep, SQL write creep, account-boundary spoofing creep, production flag enablement creep, and PHI-shaped route/DTO creep
```

Observed results:

- Backend full suite: 95 files, 1016 tests passed.
- Web suite: 18 files, 246 tests passed.
- Backend build passed.
- Web build passed.
- Compose config passed.
- Diff and safety scans passed.
- GitHub Web Sync CI run `27884015096` completed successfully for `bb2c7201a883cc44bfc44d66d7997fd6f23ff03f`.
- Coordination status commit `7c15219a15944d956be61c784e0b7eb25953b794` was pushed after Slice 61; it touched only `.codex/mastermind-packet.md` and `session-status.md`, so the path-filtered Web Sync CI did not start a separate run for it.

## Next Proposed Slice

Slice 62 candidate: read-only web CaseProof lab-directory display/client adoption boundary.

Do not begin implementation unless Tina provides the exact web display approval phrase already recorded in the lab-directory docs:

```text
Approved: implement the read-only web CaseProof lab directory display.
```

Until that phrase is present, owner-independent work should be limited to documentation, static guard cleanup, GitHub check follow-up, or status coordination.
