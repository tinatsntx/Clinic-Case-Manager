# Vision Goal Loop Status

Generated: 2026-06-08

This is the live scoreboard for `VISION.md` and `CODEX_AUTONOMOUS_LOOP.md`. Update it after every pushed slice before choosing the next unmet goal.

Sensitive evidence rule: do not paste or attach PHI, patient identifiers, case photos, OCR dumps, notes, screenshots, raw logs, backups, exports, secrets, tokens, JWTs, credentialed URLs, database URLs, or real account identifiers. Use metadata-only proof such as route names, test names, commit SHAs, CI run IDs, safe status codes, count summaries, and PASS/FAIL results.

Status values for parity evidence: `complete`, `partial`, `blocked by browser/device constraint`, `blocked by owner/safety gate`, or `intentionally iOS-only`.

## Vision Goal Backlog

| Priority | Goal | Status | Blocker | Next smallest safe slice | Tests needed | Web parity | iOS parity | Phone-browser parity |
|---:|---|---|---|---|---|---|---|---|
| 1 | Autonomous Codex completion loop | partial | None | Keep this scoreboard and `CHATGPT_CODEX_HANDOFF.md` updated after every pushed slice. | `git diff --check`; changed-file secret/PII scan | partial | partial | partial |
| 2 | Mobile web/PWA fallback | partial | Phone-browser proof and true PWA install/offline support are missing. | Run mobile-width browser QA on quick case capture and CDL report routes, then record metadata-only evidence here. | Web tests/build if runtime changes; browser overflow probe when UI changes | partial | complete | partial |
| 3 | Quick case capture | partial | Mobile web touch/overflow proof is incomplete. | Audit quick-add case flow at 390x844, 430x932, and 360x800 using synthetic data only. | `cd web && npm test`; mobile browser smoke if UI changes | partial | complete | partial |
| 4 | CDL case tracking | partial | Full create/edit/receive/rework/report flow is not yet proven on phone browsers. | Prove the new Reports -> CDL late-case request -> Record CDL response / ETA flow on device, then map web parity with a deliberate iPhone sync contract decision. | iOS Tests; Build iOS IPA; mobile browser smoke when web parity changes | partial | partial | partial |
| 5 | In-House Lab tracking | partial | First-class lab states, fields, and reporting scope are not defined. | Define in-house lab states, required fields, and report placement before runtime changes. | Docs checks first; runtime tests after implementation | partial | partial | partial |
| 6 | Doctor daily reports | partial | Phone copy/download and mobile review proof are missing. | Prove doctor report draft review, late-case sections, and copy/download controls on phone browser. | `cd web && npm test`; mobile browser smoke | partial | complete | partial |
| 7 | Safe import and sync | partial | PHI/device/backend/account gates remain safety-sensitive. | Keep sync changes behind explicit gates and record device/backend/account scope for every proof. | Affected backend/web/iOS tests; log/secret scans | partial | partial | partial |
| 8 | Executive reporting | partial | Web parity and phone proof are unclear. | Map executive summary fields to web/iOS/phone parity and identify missing report routes. | Docs checks first; web tests after UI changes | partial | partial | partial |
| 9 | Security by default | partial | Owner/business gates and proof discipline remain ongoing. | Keep sensitive evidence out of docs, logs, screenshots, and commits; scan every changed slice. | Secret/PII scan; affected security tests | partial | partial | partial |
| 10 | Production PHI readiness | blocked by owner/safety gate | Requires owner/business GO for BAA/HIPAA/vendor posture, pilot scope, backup/log ownership, rollback owner, and final preflight. | Wait for owner/business confirmations before any new PHI-entry gate claim. | Final PHI preflight only after owner inputs | partial | partial | partial |
| 11 | Handoff/state durability | partial | Handoff must stay current across future slices. | Add a concise implementation-log entry after each pushed commit. | `git diff --check`; changed-file secret/PII scan | partial | partial | partial |

## Mobile Web / PWA Fallback Matrix

Use this matrix to make "web fallback" measurable. Operational parity means the browser can support the clinic job safely; it does not require copying every iOS implementation detail.

| Workflow | Current safe evidence | Web status | Phone-browser status | PWA/offline status | Next proof needed |
|---|---|---|---|---|---|
| Dashboard and operations snapshot | Web dashboard and report-route tests exist; prior browser QA confirmed report navigation at desktop and mobile width. | partial | partial | partial | Record no-overflow proof and snapshot/source-label behavior at 390x844 and 430x932. |
| Quick case capture | Web create/edit paths are covered by app tests and prior synthetic browser work. | partial | partial | partial | Prove quick-add fields, save path, validation, and queue placement on phone browser. |
| CDL case list, detail, search, and status | Web routes and responsive styles exist. | partial | partial | partial | Prove case-list cards, search/filter, detail summary, and status editing without horizontal overflow. |
| Receive, complete, and rework | Web receive/rework tests exist. | partial | partial | partial | Prove touch targets, status transitions, and report refresh on phone browser with synthetic cases. |
| CDL late-case report and follow-up | Report builder routes exist and late metrics are visible. | partial | partial | partial | Prove late-case report review, copy/download, and follow-up status behavior on mobile. |
| Doctor daily reports | Web report tests cover doctor sections and recent rework summary. | partial | partial | partial | Prove doctor report filters and copy/download controls on iPhone Safari and Android Chrome. |
| Executive reporting | Leadership metrics exist in dashboard/report surfaces but parity is not fully mapped. | partial | partial | partial | Create an executive-report parity map before broad UI changes. |
| iPhone backup import and one-time upload bridge | Runbooks and synthetic smoke paths exist, with owner/device proof constraints documented. | partial | partial | blocked by owner/safety gate | Keep proof owner-approved, non-PHI, and metadata-only. |
| Two-way iPhone/web sync | Physical iPhone synthetic sync proof exists; production enablement remains scoped by owner approval and gates. | partial | partial | blocked by owner/safety gate | Record each device/backend/account approval separately before any real-data claim. |
| True PWA install/offline fallback | Web has normal browser entry points, but no recorded manifest/service-worker/offline proof in this scoreboard. | partial | partial | partial | Inspect manifest/service worker state, then add install/offline support only if it is safe and useful. |
| In-House Lab tracking | Vision names it, but first-class workflow scope is incomplete. | partial | partial | partial | Define states, fields, queues, and reports before implementation. |

## Phone-Browser Smoke Checklist

Run this checklist with synthetic data or approved non-sensitive metadata only. Do not capture screenshots that contain sensitive data.

| Area | Required check | Evidence to record |
|---|---|---|
| Devices and browsers | iPhone Safari, iPhone Chrome, Android Chrome, desktop Chrome or Edge fallback. | Browser, viewport, route name, PASS/FAIL. |
| Viewports | At minimum 390x844, 430x932, and 360x800 for responsive QA. | `documentOverflowPx`, `bodyOverflowPx`, visible route, PASS/FAIL. |
| Authentication and roles | Confirm viewer/operator/admin behavior only where the environment is approved for that role. | Role label or safe role name, route, expected access result. |
| Navigation | Dashboard, Cases, Doctors, Reports, Settings, and any admin-only path touched by the slice. | Route names and whether primary actions are reachable. |
| Quick capture | Required fields, validation, save, edit, archive or cleanup path. | Synthetic case count before/after and PASS/FAIL. |
| CDL tracking | Create/edit, receive, complete, rework, late report, and detail summary. | Count summaries and route names only. |
| Reports | Doctor report review, late sections, copy/download controls, and no automatic email send unless intentionally enabled. | Report route, selected doctor/status counts, PASS/FAIL. |
| Touch layout | Buttons, segmented controls, filters, and menus fit without clipped text or overlap. | Viewport and any safe component label that failed. |
| PWA/offline | Manifest link, service-worker registration, install prompt behavior, and offline behavior if implemented. | Boolean capability results and PASS/FAIL. |
| Privacy | Console/log output does not expose tokens, raw payloads, patient identifiers, screenshots, or credentialed URLs. | "Sensitive-pattern scan passed" plus scan command name. |

Suggested browser probe for runtime UI slices:

```js
({
  path: location.pathname,
  viewport: `${innerWidth}x${innerHeight}`,
  documentOverflowPx: document.documentElement.scrollWidth - innerWidth,
  bodyOverflowPx: document.body.scrollWidth - innerWidth,
  hasManifest: !!document.querySelector('link[rel="manifest"]'),
  hasServiceWorkerApi: "serviceWorker" in navigator
})
```

Suggested service-worker probe:

```js
await navigator.serviceWorker?.getRegistrations?.()
```

## Known Gaps

- True PWA install/offline support is not proven in this scoreboard.
- Phone-browser proof is incomplete for quick case capture, CDL receive/rework, doctor reports, executive reporting, and in-house lab workflows.
- CDL late-case follow-up now has an iOS report-screen editor slice in progress; web/backend parity still needs a deliberate contract decision because iOS follow-up response details are local-only today.
- In-house lab tracking needs a first-class state and reporting definition before runtime work.
- Production PHI readiness remains blocked until owner/business GO and final safety evidence are recorded.

## Next Slice

After iOS CI proves the CDL follow-up editor slice, return to the highest-priority incomplete owner-independent goal: run or automate mobile-width proof for quick case capture and CDL report routes, then record metadata-only evidence in this file and the handoff.
