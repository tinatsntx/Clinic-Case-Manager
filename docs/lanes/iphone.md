# iPhone lane claim

Ownership: see "Parallel lanes" in `AGENTS.md`. One writer at a time. Replace the line below when you claim or release; keep history in git.

Writer: Claude Code T3 conductor (claude-opus-5-5), assigned by Tina | model: per task | task: none active. Last local: Stage 2 IP-02 by Codex T3 implementation subagent (gpt-6.2-sol) | UTC: 2026-11-27T19:48:14Z | state: open

Prior lane status: Claude Code T3 conductor (claude-opus-5-5), assigned by Tina; runs at most one delegated writer in this lane at a time and records it here | model: per task | task: none active. Last local: admin-only iPhone archive controls and confirmed-review fixes for role revalidation, shared OIDC refresh, denial migration, deterministic swipe tests, and admin-only synthetic smoke (gpt-6.2-sol, Mac XCTest pending). Last pushed: batch 5 (50efe49a..716e4097) and batch 6 without the scan port (1d4d89db reports hang mitigation, a9861065 pan-choice protection, a374f558 UI test fixes); UI test fixes 147cb308; iOS Tests 45947559684 green on 147cb308 (1,242 unit, 26 UI, 0 failures). PARKED: PR 154 scan identity port (3 commits, local recovery ref refs/ccm-recovery/2026-11-27/iphone-pr154-port at 0f09d133). Reason: the readiness plan says to run the card-photo checks before proposing matching changes, the card-photo fixtures do not exist yet, and review keeps finding evidence-loss paths (two IDs on one OCR line; reversed comma names with one saved match; SSN + DoD ID false abstention). Resume after fictional card photos are added to Tests/Fixtures/LabCards. Other follow-ups: iPhone improvement events fall back to an 'unknown' version the backend rejects if bundle metadata is missing | UTC-updated: 2026-11-27T17:25:13Z | prior UTC: 2026-11-27T17:18:31Z | state: open

## Stage 2 IP-01

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-27T18:34:43Z. Released at 2026-11-27T18:38:22Z.

- Export compliance. `ITSAppUsesNonExemptEncryption=false` is **pending Tina confirmation before any distribution (plan D14)**. The iPhone app uses Apple HTTPS/TLS and Keychain. `Sources/Services/ImprovementCaptureIdentity.swift:78-89` and `Sources/Services/ImprovementConfigurationIdentity.swift:55-62,182-184` use SHA-256 for identity hashes, with portable implementations of the standard hash. The source and target dependency review found no custom or proprietary encryption. The declaration follows [Apple's export-compliance key guidance](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption).
- Required reasons. Retained `CA92.1` for app-local preferences, including `UserDefaults.standard` in `Sources/Seed.swift:11-22` and `@AppStorage` in `Sources/RootView.swift:25`. Added `C617.1` for the outbox's `contentModificationDateKey` and `contentModificationDate` accesses at `Sources/Services/ImprovementEventOutbox.swift:333-340`. The outbox uses the date to order set-aside files for retention at lines 1086-1098, under Application Support at lines 1434-1438. The scan found no required-reason system boot-time, disk-space, or active-keyboard APIs. [Apple's categories and reasons](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype)
- Collected-data declarations (`NSPrivacyCollectedDataTypes`) await Tina's D14 decision.
- Local verification passed with `python scripts/check-ios-readiness.py` and `python scripts/check-ios-readiness.py --self-test`. The existing iOS Tests step at `.github/workflows/ios-tests.yml:92-93` calls the script after XcodeGen and still runs its generated-project checks in CI. The macOS CI result for this slice is pending.

## Stage 2 IP-02

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-27T19:34:11Z. Released at 2026-11-27T19:48:14Z.

- Case sync handles one cursor-reset recovery with an untargeted full pull. Recovery retains pending changes, stages pagination separately from the saved cursor, and confirms the feed epoch only after the last safe page.
- Pushes check the epoch on a fresh pull, including Use iPhone Version. Selected conflict actions leave the cursor unchanged. Lower or divergent restored versions block rebaseline pending review, and tracked cases absent from the restored feed stay local and held for review. IP-09 owns version reconciliation and the explicit re-send action.
- Local only. Swift syntax and iOS readiness checks passed. Native XCTest, device verification, and independent exact-diff review remain pending.
