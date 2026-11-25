# Shared-file register

Integration owner: **Claude Code T3 conductor (claude-opus-5-5)**, named by Tina 2026-11-25T21:07:43Z.

The integration owner records each shared-file claim here before a lane edits it, and records the release. Shared files are listed in `AGENTS.md` under "Parallel lanes". Clinic lanes go first; CaseProof waits for release.

## Active claims

| Paths | Lane / writer | Claimed (UTC) | Released (UTC) |
|---|---|---|---|
| `AGENTS.md`, `docs/lanes/` | Single writer: Claude Code (claude-opus-5-5), governance cutover | 2026-11-25 | 2026-11-25 (released with the governance commit; each lane file then belongs to its lane writer) |

## Migration numbers

| Number | Holder | Status |
|---|---|---|
| 041, 042 | `eddie/improvement-release-bd83734` (`041_improvement_event_receipt_retention.sql`, `042_improvement_event_replay_keys.sql`) | Reserved; preserve filenames, contents and checksums |
| 043+ | Allocated by the integration owner after checking the release branch, `main` and this table | Open |

## Combined candidate

| Candidate SHA | Recorded (UTC) | Required clinic checks | Result |
|---|---|---|---|
