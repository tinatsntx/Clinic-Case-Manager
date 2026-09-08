# iPhone development on a Mac

Use a full Xcode installation compatible with the Mac's operating system, and
install one iOS Simulator runtime in Xcode Settings. Apple's current compatibility
table is https://developer.apple.com/xcode/system-requirements/.

The iPhone app continues to support iOS 17. The SDK used to build a release is a
separate choice; current App Store Connect uploads require the iOS 26 SDK or later.

## Generate and open

Install XcodeGen using Homebrew (`brew install xcodegen`) or its official release
archive at https://github.com/yonaskolb/XcodeGen/releases. The archive's
`bin/xcodegen` can run directly; keep its adjacent `share` directory.

```sh
xcodegen generate --spec project.yml
open ClinicCaseManagerAgent.xcodeproj
```

Select the `ClinicCaseManagerAgent` scheme and an installed Simulator. For a
physical iPhone, sign in to Xcode with the appropriate Apple account, select the
development team in Signing & Capabilities, and choose the connected phone.
Automatic signing is enabled in the generated app target. Keep account-specific
signing choices local; regenerate the project when `project.yml` changes.

The existing unsigned IPA workflow supplies its own signing overrides and
continues to support the Windows sideload path.

## Verify

After generation, verify bundle resources and scheme wiring:

```sh
python3 scripts/check-ios-readiness.py
```

Use `xcrun simctl list devices available` to choose a Simulator UDID, then run:

```sh
xcodebuild -project ClinicCaseManagerAgent.xcodeproj \
  -scheme ClinicCaseManagerAgentTests \
  -destination 'platform=iOS Simulator,id=YOUR_SIMULATOR_UDID' test
xcodebuild -project ClinicCaseManagerAgent.xcodeproj \
  -scheme ClinicCaseManagerAgentUITests \
  -destination 'platform=iOS Simulator,id=YOUR_SIMULATOR_UDID' test
```

The UI smoke suite uses a Debug/Simulator-only launch flag, an in-memory store,
and process-only settings overrides that disable integrations. It checks primary
navigation, digital case creation, cancellation, and import/receive toolbar controls. It does not establish
physical-device behavior or persistence across app launches. Run UI tests on a
dedicated test Simulator.

For a populated visual and responsiveness review, add both `--caseproof-ui-tests`
and `--caseproof-populated-ui-tests` to the app scheme's launch arguments. This
creates 250 synthetic CDL cases and supporting patients, tasks, lab work,
appointments, and equipment in temporary memory. It never loads the saved clinic
store and cannot activate in a Release build or on a physical phone. Relaunching
resets the fixture; remove both arguments to use the normal app.

The populated UI suite exercises dashboard buttons, the Reports Overview,
Documents and Follow-up pages, and repeated Cases/Reports/Home switching. Its
clock measurements include XCTest automation overhead, so they are not a direct
measurement of touch-to-screen latency. The Reports calculation benchmark checks
equivalent values and fresh model edits while comparing repeated aggregation with
shared results; it does not claim an overall app speedup.

Check the redesigned screens in light/dark appearance and at accessibility text
sizes. Report previews load when expanded, and export actions still generate fresh
data. PDF and contact-sheet drawing use a fixed paper palette so dark appearance
cannot turn document labels white on a white page.

The backup image staging failure scenarios also run without an iOS SDK:

```sh
mkdir -p build
swiftc -D BACKUP_STAGING_STANDALONE \
  Sources/Services/BackupRestoreImageStager.swift \
  Tests/Support/BackupRestoreImageScenarios.swift \
  scripts/test-backup-staging.swift -o build/test-backup-staging
build/test-backup-staging
```

## Restore behavior

Restore refuses to proceed with unsaved context edits or missing/empty referenced
images. Incoming photos receive fresh filenames, and all case, handoff and lab
photo references are remapped before the database save. On a failed write/save,
staged photos are removed and original files are kept. Existing photos are deleted
only after the save succeeds. An interrupted restore can leave unreferenced files;
the existing photo cleanup tool can remove those after recovery.

This requires temporary space for both old and incoming photos. Export now fails
when a referenced photo cannot be copied instead of producing an incomplete backup.
Legacy schemas remain supported; incomplete older backups need their missing
images recovered before a full restore.

## Device and release validation

Use synthetic cases for the first run. Follow `QA_CHECKLIST.md`, especially Face
ID success/cancellation/passcode fallback, camera and barcode scanning, cold-start
persistence, background sync, and Mail/PDF sharing. For restore, also check missing
photos and insufficient storage while confirming the existing dataset survives.

Profile cold launch, case search/scrolling, photo import, and report generation
with Instruments before making performance changes. Capture a baseline and repeat
the same interactions after each change.

The privacy manifest declares the app's use of UserDefaults for app-owned settings
and no tracking. Review actual data collection and optional integrations for the
intended deployment before completing App Store privacy disclosures. Adding the
manifest alone does not establish distribution or regulatory readiness.
