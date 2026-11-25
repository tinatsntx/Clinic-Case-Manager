# AGENTS.md

## Binding rules for the shared plan
- Before writes, inspect status/worktrees and fetch; preserve/park dirty work first, then require clean `main` before claiming.
- Claim with one line naming writer/model, task/scope, UTC and state. Writers include Codex, Claude Code, Hermes/Grok and every other tool. Lane work claims in its lane file (see "Parallel lanes"); work outside the lanes claims in `CHATGPT_CODEX_HANDOFF.md`, which stays the historical log and is no longer the lane claim file.
- Preserve existing changes, branches and worktrees; create no branch/PR/worktree unless Tina asks, discard/delete none, and perform no unsolicited merge. The only new working folders are the lane clones below.
- Finish by authorized commit or verified local park with a recovery reference; release the claim and stop affected writes for competing claims or changing files.
- Permissions: Commit/push require verified scope; deployment has no grant in AGENTS; use synthetic data and require explicit Tina authorization for PHI production; this reconciliation is local/park only.
- Report `local`, `pushed` (exact-SHA CI result), or `deployed` (verified live version); iOS `CI-verified` does not mean device-verified.
- Review the exact diff read-only: Astra writer -> `gpt-6.1-sol`; Sol writer -> `gpt-6-astra`; unknown model IDs require a named fallback with independence unverified.
- Before any pilot, complete CCM reconciliation and record every dirty-file/worktree/PR disposition; assess `054fc6e1` on synthetic patient/doctor/card fixtures under the patient-matching rule before proposing fixes.
- Measure only acceptance checks passed and corrections Tina had to make; these AGENTS rules bind, while the shared DOCX and historical handoffs are reference.

## Parallel lanes (approved by Tina 2026-11-25; replaces "one main writer")
Preservation, reconciliation and this governance commit ran under the single-writer rule. Parallel lane edits begin only after Tina names the integration owner in `docs/lanes/shared-files.md`.

| Lane | Owns |
|---|---|
| iPhone | `Sources/`, `Supporting/`, `Tests/`, `UITests/`, `project.yml`, `QA_CHECKLIST.md`, the iOS workflows |
| Backend | `sync-backend/` (non-CaseProof files), `deploy/render/`, the compose files, `scripts/web-sync-*` |
| Web | `web/` (non-CaseProof files) |
| CaseProof | Files named CaseProof in `web/`, `sync-backend/`, `scripts/` and `docs/`; `evaluation-only/`; the CaseProof workflows |

- One writer per lane at a time. Tina assigns the writers and names one integration owner, who serializes shared-file changes, allocates migration numbers, and records the combined candidate SHA and required check results.
- Each lane has its own working folder on this PC: a separate clone on local `main` tracking `origin/main`, not a linked worktree (Git will not check out `main` in two worktrees). Lanes create no branches; they rebase local `main` onto fetched `origin/main` and push `main`. Two lanes never share a working folder.
- Each lane keeps its claim in `docs/lanes/<lane>.md` (writer and model, task, UTC, state). Do not claim lane work in `CHATGPT_CODEX_HANDOFF.md`.
- Every push is guarded: fetch, rebase onto `main`, run that lane's tests, then push. Never force-push `main`. If `main` moved inside your lane's folders, stop and reconcile.
- Shared files have one active writer across all lanes. Before another lane edits one, the integration owner records the exact paths, assigned writer and release of the claim in `docs/lanes/shared-files.md`. Shared files: `AGENTS.md`, sync contract docs, `sync-backend/src/app.ts`, `sync-backend/src/config.ts`, `web/src/App.tsx`, `web/src/api/client.ts`, `web/src/pages/SettingsPage.tsx`, package and lock files, and `.github/workflows/web-sync-ci.yml`.
- Clinic lanes go first on shared files. CaseProof waits for the integration owner to release the claim, and yields when it needs a file a clinic lane is working in.
- Migrations 041 and 042 are reserved for the versions on `eddie/improvement-release-bd83734`; preserve their filenames, contents and checksums. The integration owner allocates new numbers from 043 after checking the release branch, current `main` and recorded reservations.
- Contract first: when the backend changes what the phone or web receives, update the contract doc before the consumers change.
- Protected, no lane writes without Tina's explicit OK: `ai-proxy/` and `render.yaml` (the AI proxy deploys itself on every push to `main`), and anything that deploys to production.

## Repository Scope
- iOS app source lives in `Sources/` and `Supporting/`.
- Build configuration is defined in `project.yml` (XcodeGen).
- CI workflow: `.github/workflows/build-ios-ipa.yml`.
- AI proxy CI workflow: `.github/workflows/ai-proxy-ci.yml`.
- Web sync app lives in `web/`; sync backend lives in `sync-backend/`.
- Web Sync CI workflow: `.github/workflows/web-sync-ci.yml`.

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
- Web sync checks:
  - `cd sync-backend`
  - `npm ci`
  - `npm test`
  - `npm run build`
  - `cd ..\web`
  - `npm ci`
  - `npm test`
  - `npm run build`
  - `docker compose -f docker-compose.web-sync.yml config`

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
- Lab-card/OCR patient matching should use labeled patient-name and patient-identifier evidence first; category numbers, dentist names, and short OCR fragments must not create or override patient identity.
- Keep web sync production/rehearsal work synthetic-data first unless Tina explicitly authorizes PHI production actions; preserve Web Sync CI gates for backend, web, compose-config, security-scan, and artifact-guard.
- For web sync staff auth, `AUTH_MODE=oidc` must derive actor ID and role from backend-verified JWT issuer/audience/JWKS/role claims; production issuer/JWKS URLs must be HTTPS, token mode is limited to synthetic staging or narrow service use, and an `OIDC_MFA_CLAIM` requires an exact `OIDC_REQUIRED_MFA_VALUE`.
- When adding `.mjs` helpers that tests import through Vitest/vite-node, avoid shebangs in the imported module; put CLI entrypoints in a wrapper if needed.
- Avoid committing secrets/tokens; document required env/config placeholders instead.
- Prefer focused, low-risk diffs; avoid broad refactors that change behavior without tests.

## Standing Codex Operating Preferences
- Work directly on `main` unless Tina explicitly requests a branch or pull request. Do not open pull requests by default; merge existing pull requests when she instructs you to do so.
- Do not use GPT-5.3-Codex-Spark unless Tina explicitly asks for Spark.
- Use the standard Codex model for implementation work and smaller/faster models for routine edits.
- Run local tests before any push.
- Do not trigger GitHub Code Review automatically.
- Batch related changes into fewer commits by default; split only when review clarity or safety requires it.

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

## Cursor Cloud specific instructions
The Cloud VM is Linux, so the iOS app (`xcodegen`/`xcodebuild`) cannot be built or run here. Cloud work targets the three Node services only: `ai-proxy/` (port 8787), `sync-backend/` (port 8788, needs Postgres), and `web/` (Vite dev server on port 5173, bound to `0.0.0.0`). Standard install/lint(typecheck)/test/build commands are in the `Standard Checks` section above; the startup update script runs `npm install` (ai-proxy) and `npm ci` (sync-backend, web) automatically.

- No Docker on the VM, so `docker-compose.web-sync.yml` is not usable; run Postgres natively instead. Postgres 16 is preinstalled in the snapshot with an initialized cluster at `/var/lib/postgresql/ccm_data` (role `ccm_sync` / password `ccm_sync_dev`, db `ccm_sync`), configured on port **5433** to match `sync-backend/.env.example`.
- Postgres is NOT auto-started. Start it before running sync-backend: `sudo -u postgres /usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/ccm_data -o "-p 5433" -l /var/lib/postgresql/ccm.log start` (check with `pg_isready -p 5433`). If the cluster is ever missing, recreate it with `initdb` and `CREATE USER ccm_sync ... / CREATE DATABASE ccm_sync OWNER ccm_sync`.
- Create env files once per service from the templates: `cp .env.example .env` in `sync-backend/`, `web/`, and `ai-proxy/`. The defaults (`DEV_AUTH_ENABLED=true`, `AUTH_MODE=token`, synthetic seed) work for local E2E with no secrets.
- After Postgres is up, seed/run the backend: `cd sync-backend && npm run migrate && npm run seed && npm run dev`. `migrate`/`seed` are idempotent and load 3 synthetic CDL cases. Then `cd web && npm run dev`.
- Web dev-auth login: on the login screen enter any User and pick a Role (`operator` or `admin` to create/edit cases; `viewer` is read-only), then "Enter dashboard". The browser sends `X-Dev-*` headers the backend trusts in dev mode.
- `ai-proxy` is standalone/optional for the web stack; its `node --test` suite runs without keys, but live `/v1/cdl/extract-fields` needs `OPENAI_API_KEY`.

