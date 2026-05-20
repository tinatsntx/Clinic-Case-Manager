# AGENTS.md

## Repository Scope
- iOS app source lives in `Sources/` and `Supporting/`.
- Build configuration is defined in `project.yml` (XcodeGen).
- CI workflow: `.github/workflows/build-ios-ipa.yml`.
- AI proxy CI workflow: `.github/workflows/ai-proxy-ci.yml`.

## Prerequisites
- macOS with Xcode 15+ (iOS 17 SDK).
- Homebrew.
- XcodeGen (`brew install xcodegen`).
- Optional (only when Podfile exists): CocoaPods (`sudo gem install cocoapods`).
- For backend proxy work: Node.js 20+.

## Install / Bootstrap
1. Generate Xcode project:
   - `xcodegen generate --spec project.yml`
2. If a `Podfile` is present in root or `ios/`, install pods:
   - `pod install`
3. Open generated project/workspace in Xcode.

## Run Dev Build
- Xcode: run the app scheme on an iOS simulator/device.
- CLI build (typecheck + compile):
  - `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgent -destination "platform=iOS Simulator,name=iPhone 16" build`
- AI proxy dev server:
  - `cd ai-proxy`
  - `npm install`
  - `npm run dev`
  - `npm start`

## Standard Checks
- Lint:
  - No standalone linter is configured in this repo currently.
- Typecheck:
  - Use `xcodebuild ... build` (Swift compile/typecheck gate).
- Tests:
  - `xcodegen generate --spec project.yml`
  - `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgentTests -destination "platform=iOS Simulator,name=iPhone 16" test`
  - Also run manual QA in `QA_CHECKLIST.md`.
- Build (CI-equivalent local flow on macOS):
  - `xcodegen generate --spec project.yml`
  - `xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgent -configuration Release -sdk iphoneos -destination "generic/platform=iOS" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive`
- AI proxy checks:
  - `cd ai-proxy`
  - `npm install`
  - `cp .env.example .env`
  - Set `OPENAI_API_KEY` in `.env`
  - Set `AI_PROXY_BEARER_TOKEN` in `.env` for shared or internet-exposed deployments
  - Optionally set `OPENAI_MODEL`, `MAX_IMAGE_BYTES`, `MAX_BODY_BYTES`
  - `npm test`
  - `npm start`
  - Verify health: `curl http://localhost:8787/health`
  - Verify extraction endpoint: `curl -X POST http://localhost:8787/v1/cdl/extract-fields -H "Content-Type: application/json" -d "{\"ocr_text\":\"Sample text\",\"image_base64\":\"\",\"draft_fields\":{},\"required_fields\":[\"patient_id\"],\"redaction_mode\":\"minimize\",\"retention\":\"none\",\"response_format\":\"strict_json\"}"`

## Required Services
- No local DB/Redis/external service required for core app usage.
- Optional external integration: Google Sheets webhook (configured in Settings at runtime).
- Optional external integration: AI extraction proxy endpoint for import fallback (`/v1/cdl/extract-fields`).
  - Configure in app: `Settings` -> `AI Import Fallback` -> `AI Proxy Endpoint URL`.
  - Configure matching bearer token in the same settings section when the proxy enforces auth.
  - Keep provider/API keys only on the proxy backend; never in the iOS app bundle.
  - Backend env var required: `OPENAI_API_KEY` (set on server host such as Render).

## Project Conventions
- Keep minimum deployment target at iOS 17 unless intentionally raising across project + docs + CI.
- Follow folder boundaries:
  - `Sources/Views`: SwiftUI view layer.
  - `Sources/Services`: business logic/integration services.
  - `Sources/Utilities`: cross-cutting helpers.
- Preserve existing patient identifier validation/display expectations (`LAST, I####`) and avoid silent format drift.
- Avoid committing secrets/tokens; document required env/config placeholders instead.
- Prefer focused, low-risk diffs; avoid broad refactors that change behavior without tests.

## Review guidelines
- Focus review comments on correctness, security, data handling, deployment, migration, and test risks.
- Flag missing tests when a changed behavior lacks targeted validation.
- Flag secrets, tokens, credentials, PII/PHI exposure, or unsafe logging as high priority.
- For user-configured outbound URLs, flag SSRF and DNS-rebinding risks unless hostname/IP validation is enforced and the validated address is the one used for the request.
- Flag risky changes to auth, permissions, payments, webhooks, background jobs, scheduling, email/SMS, database migrations, and dependency versions.
- Avoid style-only comments unless they hide a real correctness or maintainability risk.
- Prefer minimal, local fixes over broad refactors.

## Release Smoke Checklist
1. Regenerate project from `project.yml`.
2. Build on simulator in Debug.
3. Build archive in Release with signing disabled.
4. Execute manual checks in `QA_CHECKLIST.md`.
5. Validate GitHub Actions run `Build iOS IPA (unsigned)` succeeds on branch before merge.
6. If AI fallback is enabled, run one import where parser misses a key field and verify AI enhancement applies editable values.

