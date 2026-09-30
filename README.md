# Clinic Case Manager

This repo contains an iOS (SwiftUI + SwiftData) demo app under `Sources/`.

## Developer Quickstart (macOS)

Prereqs:
- Xcode 15+
- Homebrew
- XcodeGen (`brew install xcodegen`)

Bootstrap/build:
1. Generate the Xcode project from `project.yml`:
   - `xcodegen generate --spec project.yml`
2. Build in Xcode, or use CLI:
   - `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgent -destination "platform=iOS Simulator,name=iPhone 16" build`

Checks:
- Lint: no standalone linter is configured in this repo currently.
- Typecheck: covered by `xcodebuild ... build`.
- Tests:
  - `xcodegen generate --spec project.yml`
  - `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgentTests -destination "platform=iOS Simulator,name=iPhone 16" test`
  - Also run manual validation from `QA_CHECKLIST.md`.

## Run on macOS (Xcode)

See `ClinicCaseManagerAgent/README.md`.
For local signing, Simulator tests, and the current Mac setup checklist, see
`docs/ios-mac-setup.md`.

## Run from Windows (no Mac)

You cannot compile/sign iOS apps on Windows directly. The lowest-cost path is:

1. Use GitHub Actions (macOS runner) to build an unsigned `.ipa`.
2. Sideload it onto your iPhone from Windows (AltStore or Sideloadly).
3. Refresh/re-sign weekly (free Apple ID provisioning).

### 1) Build the `.ipa`

- GitHub -> Actions -> Build iOS IPA (unsigned) -> Run workflow
- Download the artifact: `ClinicCaseManagerAgent-unsigned.ipa`

### 2) Install on iPhone (AltStore)

- Install iTunes + iCloud for Windows (from Apple's site, not the Microsoft Store).
- Install AltServer on Windows and install AltStore on your iPhone.
- In AltStore on iPhone: My Apps -> + -> select `ClinicCaseManagerAgent-unsigned.ipa`.

The app's DoD ID last4 extraction runs on-device (Vision OCR).

Reports:
- Export polished PDFs from `Summary` for `Week`, `Month`, `Quarter`, or `Year`.
- Review/copy a shareable brief directly in-app before sharing.
- Jump to reporting from the Dashboard `Reports` section.

## QA Checklist

Before release, run the manual checklist in `QA_CHECKLIST.md`.

## AI Import Fallback Backend Contract

If enabling AI-assisted field extraction during `Import Paperwork`, implement the proxy contract documented in `AI_PROXY_CONTRACT.md`.

Reference backend implementation is included in `ai-proxy/`.

Google Sheets webhook setup guide:
- `GOOGLE_SHEETS_WEBHOOK.md`

Case photo storage controls:
- `Settings` -> `Case photo storage`
- Choose storage mode (`On-device secure` or `Managed cache`), migrate existing case photos, and clean up unreferenced photo files.

Equipment and operational-system reminders:
- `Settings` -> `Equipment & Systems Register`
- Starter records cover barcode scanners, lab scanners, milling/printing, lab support equipment, the AI proxy, and the Google Sheets webhook.
- Track make/model/serial, owner/vendor, warranty, calibration, preventive maintenance, service follow-up, license renewal, and review dates.
- Dashboard cards surface equipment reminders due now, due soon, and records missing required metadata.

### Backend Quickstart (Node 20+)

1. `cd ai-proxy`
2. Copy env template and set your server-side key:
   - `cp .env.example .env`
   - set `OPENAI_API_KEY=...`
   - set `AI_PROXY_BEARER_TOKEN=...`; extraction fails closed when it is absent
   - optional `OPENAI_MODEL` override (operational extraction default `gpt-5.6-luna`)
   - optional `OPENAI_MODEL_FALLBACKS` comma-separated fallback list (default `gpt-5.6-terra`)
   - extraction uses `OPENAI_REASONING_EFFORT=none`, a 15-second provider deadline, and no retry by default
   - optional payload limits: `MAX_IMAGE_BYTES` (default `8388608`), `MAX_BODY_BYTES` (default `16777216`)
3. Start service:
   - `npm start`
4. Verify:
   - `GET http://localhost:8787/health`
   - `POST http://localhost:8787/v1/cdl/extract-fields`

Proxy CI workflow:
- `.github/workflows/ai-proxy-ci.yml` runs tests on proxy-related push/PR changes.

## Operational Web Sync App (Local/Synthetic)

The Chrome web app and sync backend live under `web/` and `sync-backend/`.

Local full-stack run:

- `docker compose -f docker-compose.web-sync.yml up --build`
- Web app: `http://localhost:5173`
- Backend health: `http://localhost:8788/health`

The local stack uses synthetic seed data only. It does not change the iPhone app runtime, SwiftData schema, app launch, backup/restore, Google Sheets webhook, AI proxy, or doctor report behavior.

Docs:

- `docs/web-sync/local-dev-guide.md`
- `docs/web-sync/operational-web-app-runbook.md`
- `docs/web-sync/production-deployment-checklist.md`

### Wire App to Proxy

In the iOS app:
1. `Settings` -> `AI Import Fallback`
2. Set `AI Proxy URL or Endpoint` to your hosted URL.
   - Base URL is accepted (example: `https://<your-host>`), and the app will append `/v1/cdl/extract-fields`.
3. If your proxy requires auth, set the matching bearer token in the same settings section.
4. Leave fallback toggle enabled and tap `Save`

Do not place API keys in the app bundle.

## Receive Barcode Scan Detection (Keyboard-Wedge)

`ReceiveCDLCaseSheet` uses `ReceiveKeyboardScanCapture` (`Sources/Services/ReceiveBarcodeScanService.swift`) to detect fast scanner input while preserving manual typing.

- Submit-suffix mode: scans ending with Enter/Tab are accepted immediately.
- Timing mode: rapid keystroke bursts are accepted after a short idle window.
- Duplicate guard: same barcode is ignored briefly to prevent Enter+suffix double-processing.
- Dev diagnostics toggle: set `UserDefaults` key `debug.receiveBarcodeCapture = true` to print scan classification metadata (no patient identifiers).

Tuning knobs live in `ReceiveScanCaptureConfig`:
- `rapidInterKeyThreshold`
- `idleFinalizeThreshold`
- `minimumLength`
- `duplicateWindow`

## Doctor Daily Reports

Doctor reports are available from `Summary` -> `Daily doctor reports`, and also prompted after `CDL Cases` -> `Finish Receiving`.

Configuration:
1. `Settings` -> `Doctor contacts`
2. Doctors are auto-created from existing case `provider` values (including at app launch and before report dispatch).
3. Set `Email To` (comma-separated allowed), optional `Email CC`, and `Send daily report` toggle.
4. `Settings` -> `Doctor daily report delivery` -> set preferred From address.
5. `Settings` -> `Doctor duplicate review (AI-assisted)` lets you merge likely duplicate provider entries.

Send flow:
- When receiving ends, app prompts: `Send Daily Doctor Reports`.
- You can also open doctor reports from `Summary` -> `Daily doctor reports`.
- Reports are generated per doctor (America/Chicago day boundary):
  - Received Today
  - Currently at CDL
  - Late Cases
- Each section includes patient info (`patientId`/label), case #, status, sent/due/received dates, and late workday indicator.
- Dispatch uses iOS Mail compose drafts; Mail must be configured on-device.
- Duplicate guard uses `DoctorDailyReportLog`; already-sent doctors are skipped unless `Resend even if already sent today` is enabled.
- Audit logs are stored with `sent` / `failed` status and error text.

Case photos (on by default):
- The combined email also attaches `CCM-Case-Photos-<date>.pdf`: unsent receive and send photos saved by manual entry, paperwork import, or the Receive sheet, for doctors who have a section in that email. Photos are grouped by doctor and case, two captioned photos per page.
- Each case row with photos in the email shows `Photos: PDF p. N`, the PDF page where that case's photos start. Email clients cannot link into an attachment, so this is a page reference, not a link.
- `Preview case photos` on the Daily Doctor Reports screen builds and shows the same PDF without opening Mail. `Preview combined report` shows only the email text.
- Only photos saved by builds that record receive/send photos (2026-09-29 onward) can be attached; older photos stay on their cases.
- To send reports without photos, turn off `Attach case photos` in `Settings` -> `Doctor daily report delivery` or on the Daily Doctor Reports screen.
- `Actions` -> `Report Preview` -> `Run workflow` renders a synthetic combined email and photo PDF from the real app code for review without an iPhone.
- Photos are marked sent only when Mail reports the message sent; cancel, draft, and failure leave them waiting. `Resend even if already sent today` re-attaches that day's photos.
- Photos for doctors outside that email wait, and the screen shows how many and why. Unsent photos older than 14 days are no longer offered, and the screen counts them for another 14 days.
- The PDF aims to stay under about 4.8 MB and never exceeds 10 MiB. Unreadable or too many photos stop the send on the dispatch screen with explicit choices.
- Photos added later from case detail, walkover proof photos, and in-house lab card photos are never attached. Individual doctor emails never carry photos.

Privacy:
- Doctor report emails include patient identifiers because doctors use them to reconcile daily case status. Verify recipients before sending from iOS Mail.
- Every Bcc'd doctor and CC'd assistant receives every doctor's photos, which can show more than the report's patient identifier.

### Doctor case transfers

Use the `Doctors` screen to transfer any departing doctor's active cases. A resident completing a rotation is one example, but the same workflow applies whenever a doctor leaves the clinic or changes responsibilities. It can move every active case to one responsible doctor or assign each active case to a different doctor. It updates the existing synced case provider, so the same assignments appear on iPhone and the web and follow the destination doctor's report contact.

- Completed cases stay with the departing doctor to preserve historical ownership.
- Every active case must have a destination before a transfer can finish.
- On iPhone, the transfer commits only after every changed case is queued for Web Sync; resolve sync setup or case conflicts if it is blocked.
- A destination without a configured report email can receive cases, but report delivery remains unavailable until its doctor contact is completed.
- In-house lab work is currently stored only on iPhone and is not changed by this cross-platform transfer; the app warns when matching active lab items remain.

## Monthly Executive Reports

Monthly executive report email is available from `Summary` -> `Generate & Email Monthly Executive Report`.

Configuration:
1. `Settings` -> `Doctor contacts` -> set each doctor's `Email To`.
2. `Settings` -> `Executive report delivery` -> add extra non-doctor leader emails, such as Dr Glasgow, Yolanda, or Lashonda.
3. `Settings` -> `Doctor daily report delivery` -> set the preferred From address used by Mail drafts.

Send flow:
- The app renders the Month executive PDF for the selected anchor date, attaches it to one Mail draft, and adds doctor plus executive recipients as Bcc.
- iOS Mail must be configured on-device, and the user still confirms Send in Mail.

## Release Smoke Checklist

1. Regenerate project from `project.yml` (`xcodegen generate --spec project.yml`).
2. Build Debug on simulator (`xcodebuild ... -destination "platform=iOS Simulator,name=iPhone 16" build`).
3. Build Release archive with signing disabled (`xcodebuild ... -configuration Release -sdk iphoneos -destination "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive`).
4. Execute manual checks in `QA_CHECKLIST.md`.
5. Run/verify the GitHub Action `Build iOS IPA (unsigned)` before merge/release.
