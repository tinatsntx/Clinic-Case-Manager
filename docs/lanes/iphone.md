# iPhone lane claim

Ownership: see "Parallel lanes" in `AGENTS.md`. One writer at a time. Replace the line below when you claim or release; keep history in git.

Writer: Claude Code (claude-opus-5-5), authorized by Tina | model: claude-opus-5-5 | task: none active. INCIDENT 2026-11-30: build 663 opened with an empty store and its complete-snapshot scan archived 600 PHI cases (13:52:13Z-13:54:02Z); all 600 unarchived on the server via SSH (batch_update audit rows, actor incident-restore-2026-11-30; 1,358 active after). Fix pushed: 09e28af2 (launch replay + snapshot archive guard), ab5dd35d (review gaps: tracked-retry archive guard, partial-store trigger, device-record deletion reset), 59af7cbf (test import). iOS Tests 46445326218 unit tests green on 59af7cbf; UI smoke did not run (stale xcresult on runner from a cancelled run). IPA build 668 = run 46445875452. Device verification pending on Tina's phone | UTC: 2026-11-30T15:08:00Z | state: open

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

## Stage 2 IP-02 confirmed review fixes

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-27T20:06:10Z. Released at 2026-11-27T20:19:48Z.

- Replay advances past cases held for review, including lower restored versions. Matching and unrelated pending items keep their ordinary automatic-resolution and retry eligibility. A case absent from the full feed is marked for review even if it already had a different pending reason.
- Use iPhone Version checks the selected case against the replay epoch and sends a missing case at base version 0. Accepted push bookkeeping is saved before a response epoch starts a new replay. Queued web choices can resolve held cases on the replay epoch.
- Use Web Version for a missing case is **pending Tina decision D8**. The implementation requires confirmation in Web Sync settings on the iPhone and a direct case lookup that verifies no active server copy. It uses the existing local case removal behavior, keeps the case audit history, and clears sync tracking without issuing a web archive.
- Added synthetic regressions for both missing-case choices followed by normal two-way sync, paged replay with held conflicts, resolution during replay, queued commands after replay, and accepted push bookkeeping across a response epoch change.
- Local only. Swift syntax parsing, iOS readiness checks and `git diff --check` passed. Read-only gpt-6-astra review caught the fenced-read issue addressed by the direct case lookup. Native compilation, XCTest and device verification are pending.

## Stage 2 IP-02 second confirmed review fixes

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-27T20:33:05Z. Released at 2026-11-27T20:38:05Z.

- Held-case iPhone pushes use the pending, reviewed web version. A newer web version or a tombstone replaces the pending review and stops the push. A missing-case re-send uses base version 0 and surfaces a conflict if a web copy has reappeared.
- Confirmed local removal of a missing case requires the case endpoint's explicit "case_not_found" reason. An unrouted 404 keeps the case and pending review on the iPhone.
- Local only. Swift syntax parsing, iOS readiness checks and git diff whitespace checks passed. Native compilation, XCTest, device verification and independent exact-diff review are pending.

## Stage 2 IP-02 low follow-ups and IP-05a

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-27T22:31:06Z. Released at 2026-11-27T22:42:07Z.

- Held conflicts retain the reviewed version through rejection. An unchanged held archive points to Use Web Version and preserves the pending review.
- Backup v6 includes operational settings and both audit histories. Legacy packages retain the existing restore path, and the web import export remains v5. History merges by event ID and retains existing entries.
- Local only. Swift syntax parsing, iOS readiness checks, and git diff whitespace checks passed. Native compilation, XCTest, device restore, and independent exact-diff review are pending.

## Stage 2 IP-05a confirmed review fixes

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-27T22:52:02Z. Released at 2026-11-27T22:56:05Z.

- v6 exports preserve records and readable history if one audit log cannot be read. Settings displays a generic history warning after saving.
- Restore and subsequent audit writes quarantine unreadable logs with a timestamp before writing replacement events. A restore retry merges by event ID.
- v6 history timestamps use fractional ISO 8601 timestamps and accept earlier whole-second values. The v5 web export retains its existing encoder settings.
- Local only. Swift syntax parsing, iOS readiness checks, and git diff whitespace checks passed. Native compilation, XCTest, device verification, and independent exact-diff review are pending.

## Stage 2 IP-14 and IP-09

- IP-14 validates the HTTP request ID and the backend failure-code allowlist, shows a short copyable support reference, and clears it on a subsequent network failure without a response. Only the target's last-failure status stores the reference.
- IP-09 applies a restored lower version when the iPhone's synced fields still match the baseline. It preserves phone-only fields on updates and holds edited cases and archives with local-only data for review. Successful apply or explicit resolution installs the server version and clears the hold. The missing-case actions from IP-02 retain the D8 default.
- Local verification covers Swift syntax, the iOS readiness check, and Git whitespace checks. Native compilation, XCTest, device verification, and independent exact-diff review are pending.

## Stage 2 IP-14 follow-up and IP-04

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) at 2026-11-28T04:14:53Z. Released at 2026-11-28T04:25:35Z.

- IP-14. Sync publishes a support reference once a run fails with a tracked response, and clears it on success. Cursor resets and optional requests no longer publish references. Legacy references recorded without a sync outcome are hidden.
- IP-04. App Lock is mandatory, including for older installs with the setting off. The iPhone locks at launch and on background, and a phone without a passcode gets setup instructions and a fresh authentication check when it returns. The existing UI-test bypass remains limited to Debug simulator runs launched with the synthetic test argument.
- Local verification covers Swift syntax parsing, iOS readiness checks, and Git whitespace checks. Native compilation, XCTest, the UI suite, device validation, and independent exact-diff review remain pending.

## Stage 2 IP-04b and IP-03

Claimed at 2026-11-28T05:02:38Z. Released at 2026-11-28T05:14:30Z.

- IP-04b. App Lock uses a window attached to the content scene. It shields all app presentations on deactivation and requires authentication after background. Open editors keep their drafts. Three state tests cover temporary interruptions, first background, and the authentication prompt lifecycle.
- IP-03. Case and lab history stores the person verified by the backend. Connected phones require a signed-in session to save changes. Local-only phones retain free-text attribution. Lab technician fields still use the bench technician setting. Three tests cover both audit logs, name and email fallback, session denial, legacy decoding, and technician separation.
- Local Swift syntax parsing, iOS readiness checks, and Git whitespace checks passed. Native compilation, XCTest, the 26 UI tests, device validation, and independent exact-diff review remain pending.


## Stage 2 IP-03 and IP-04b confirmed review fixes

Claimed at 2026-11-28T05:27:04Z. Released at 2026-11-28T05:36:00Z.

- App Lock is owned by the window scene through full-screen presentations. The scene retains its lock state and overlay until disconnect.
- Local case and lab edits retain verified attribution across restarts with a saved refreshable session or the same stored token. Archive authorization still requires recent verification. A previously connected phone requires sign-in until explicit disconnect. Token actors without a name or email use their role and a short ID suffix.
- Add Case, Import Paperwork, Receive, and Walkover Batch open Web Sync sign-in over the draft. Case Detail gates capture and retains a photo in the editor if sign-in lapses during capture.
- Combined reports audit each case with a newly reported photo after saving. Lab completion emails record the actor captured when the composer opened. The walkover operations factory has an explicit type.
- Local verification passed for the iOS readiness script and Git whitespace checks. Independent review caught the connected-state fallback and the fix includes regressions for blank token edits and expired OIDC with snapshot approval off. Native compilation, XCTest, and device QA are pending.

## Stage 2 IP-11a

- The iPhone shows engineering controls to a currently verified backend admin and preserves the full local-only UI. Expiration or a failed role refresh removes engineering controls while saved attribution remains available for offline work.
- Staff keep Web Sync sign-in and connection status, App Lock, and the daily case and lab screens. The existing simulator test routes through Home, Cases, Lab, and Reports were checked in source.
- The iOS readiness and Git whitespace checks passed. Native compilation, XCTest, simulator navigation, and independent exact-diff review are pending.


## Stage 2 IP-05a credential and history follow-up

- The pulled main already includes the v6 allowlisted operational settings and both audit histories, plus v2–v5 restore compatibility. The settings export reads no Keychain items, OIDC sessions, token-store values, or sync connection settings.
- Exports warn when an unreadable audit log was previously quarantined and keep including the readable events. Added regression coverage for each audit stream and a simulator test scanning the package for fictional Keychain, bearer-token, and OIDC markers.
- The iOS readiness and Git whitespace checks passed. Native compilation, XCTest, simulator Keychain behavior, and independent exact-diff review are pending.

## Stage 2 IP-11a confirmed review fixes

Claimed at 2026-11-28T06:36:49Z. Released at 2026-11-28T06:42:46Z.

- The Home Agent shortcut and tab use the same engineering visibility. RootView returns unavailable Agent selections to Home.
- Verified operators and admins can resolve pending sync conflicts. Viewers see the list and guidance to ask an operator or admin. Web Sync status exposes the copyable support reference when it has one.
- OIDC role checks start ahead of expiry. A check that was already underway can retain still-current verification across access-token expiry. A failed check clears the role-based controls.
- The iOS readiness script and Git whitespace checks passed. Native compilation, XCTest, simulator and device validation, and independent review are pending.

## Stage 2 IP-11a round-2 review fixes

Claimed at 2026-11-28T07:31:31Z. Released at 2026-11-28T07:43:03Z.

- Choosing a side for a pending case is conflict resolution, including a timestamp-based web choice when it would discard nothing. Manual, automatic, and queued conflict resolution require a currently verified operator or admin and the same signed-in actor and target. An ordinary pull can still apply a newer web copy when the saved baseline and live case show no unsynced local edits. Legacy validation normalization remains retry bookkeeping.
- Foreground sync uses the connection settings that the role monitor verifies. Conflict pushes check authorization again after obtaining the request credential. Web resolution checks again after pulling and after any direct case lookup before changing the local case.
- Storage & Backup keeps routine backup and restore controls. One-time web backup upload requires engineering visibility and its sheet closes if that access is lost. Lab status text reads current engineering visibility before adding OCR diagnostics.
- Foreground entry revalidates the role. Expiry hides engineering controls and preserves unsaved connection edits. A confirmed demotion, authorization denial, connection change, or disconnect discards the edits.
- The iOS readiness script and Git whitespace checks passed. The independent exact-diff review found the push authorization gap addressed in this slice. Native compilation, XCTest, and simulator UI validation remain pending.

## Stage 2 IP-06

Claimed at 2026-11-28T08:21:37Z. Released at 2026-11-28T08:35:47Z.

- Approved case sync and the foreground cadence refresh clinic turnaround, lab and pan-color settings and the authoritative doctor contact feed. A 404 returns the affected feature to local behavior. Failed reads preserve the last applied values.
- Contact snapshots and deltas apply by ID and version. A stale cursor restarts a snapshot. An upgrade with unclassified local contacts reads from the beginning once before name linking. Legacy differences and unconfirmed deletions are held for review because older builds recorded no acceptance baseline.
- Local verification passed for iOS readiness, Swift syntax parsing and Git whitespace. A read-only Astra review found the pan-color removal edge case covered by an added regression. Native compilation, XCTest and simulator validation are pending.

## Stage 2 IP-06 round-2 review fixes

Claimed by Codex T3 implementation subagent (gpt-6.2-sol) for IP-06 pan-color persistence, mapping suppression, and contact re-adoption at 2026-11-28T09:08:47Z. Released at 2026-11-28T09:11:04Z. State: released.

- Pan-color edits and clears saved during a clinic settings 404 persist on the managed contact. An explicit clinic assignment takes precedence.
- Quick Log and Lab hide stale mappings for managed contacts without a color and retain mappings shared with active phone-only contacts.
- Re-adoption after Keep as phone-only holds fingerprint differences, including phone and practice, for review.
- Local iOS readiness and Git whitespace checks passed. Native compilation, XCTest execution, and independent exact-diff review are pending.

## Stage 2 IP-08b status

- The lost-reply task reopen is covered by local commit e9c7e0d9. The phone records the submitted projection fingerprint and the record's exact local edit time before sending. A later edit is held for review, including after a lost Keep mine reply or a repeat pull. A matching clinic copy settles an unconfirmed submission when the phone has no later edit.
- Part 1 on main added field-level editor merges and preserved nonblank phone and practice values omitted from legacy doctor-contact pushes.
- The integration owner excluded doctor contacts from Stage 2 phone pushes. The iPhone builds and sends no doctor-contact batch. The IP-06 clinic feed, reviews, pan colors and phone-only contact removal remain available.
- Part 2 adds same-run per-type list capability, runner wiring, the admin setting, Home review and phone-only deletion confirmations. BE-28 closes the rollback window with a request marker on every patient, task and asset batch. A marked HTTP 400 restores the pre-request sidecar for the batch, retains phone edits and ends pushes for that type until a new run reads the list. The legacy acknowledgement safeguard still holds submissions when a response is ambiguous.
- Eligible iPhones default to push on with snapshot approval, a verified write role and the current list marker. The admin switch writes a separate explicit preference. Removal review warns about the only copy, reports clinic deletions and requires evidence of a live clinic copy before promising that it stays.
- The push tests exercise missing, wrong, current and failed capability, legacy replies, and two synthetic phones editing one task. The review tests cover the lost uncommitted create and Home-to-Use clinic copy using the synthetic backend. The IP-06 omitted-field adoption fixture now seeds the prior legacy acknowledgement without sending a contact.
- Readiness, Swift syntax parsing and Git whitespace checks passed. Native Xcode compilation, XCTest and the real two-simulator run remain pending on a Mac.
- BE-28 iPhone follow-up verification passed locally for the readiness script and its self-test, syntax parsing of all 16 changed Swift files and Git whitespace. Native compilation, XCTest, simulator validation and independent exact-diff review are pending.
