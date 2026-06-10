# Web Settings Parity Map

Generated: 2026-06-10

Maps every iOS `SettingsView` section to a web-relevance classification, the current or proposed web equivalent, and the next smallest implementable slice. Verified against `Sources/Views/SettingsView.swift`.

## Recon Corrections

The following items differ from the recon agent's inventory after reading the actual Swift source:

- The recon agent listed "Bearer token (SecureField)" for AI OCR Assist as `"Bearer token"`. The placeholder text in the source is `"Bearer token (optional)"` — the field is optional, not required.
- The recon agent listed the `About` section as containing an "OCR excerpt retention note". The actual text is `"Stored OCR excerpts are retained for case-type repair; operational case photos are retained."` — it covers both OCR excerpts and case photos, not OCR only.
- The recon agent did not mention the `Web sync` section's helper text (`"Use this for the live two-way CDL case sync path..."`) — minor omission, not a classification error.
- Section order in the source: Google Sheets Webhook, AI OCR Assist, Equipment & Systems Register, Audit, In-House Lab Workflow, Daily lab report email, Executive report delivery, Doctor daily report delivery, CDL turnaround rules, CDL late-case request delivery, Doctor contacts, Doctor duplicate review (AI-assisted), Case photo storage, Web sync, Data backup, About. The recon order matches.

---

## Parity Table

| iOS section | Web relevance | Current web equivalent | Notes | Next smallest slice |
|---|---|---|---|---|
| **Google Sheets Webhook** | web-relevant | None | The Apps Script URL and auto-post toggle are iOS-side settings that drive the iOS webhook call. The web app does not call the same Apps Script endpoint, so there is no direct 1-1 port. However a web admin panel could expose these for visibility. | Decide whether web settings should display or let staff configure the same Apps Script URL for web-side export. Smallest slice: read-only display of the configured URL (no editing). |
| **AI OCR Assist** | web-relevant | None | The AI proxy URL and bearer token control the AI OCR import fallback on the iPhone. A web equivalent would configure the same proxy for web-side OCR or import. The bearer token must not be stored in the web database; it stays in the iOS keychain. | Web-side proxy URL config (no token — bearer token stays iOS-only). Smallest slice: a settings field for the AI proxy base URL used by any future web OCR path. |
| **Equipment & Systems Register** | web-relevant | None (web register page is placeholder only) | The iOS section shows a NavigationLink that opens `OperationalAssetsView` plus due-now/due-soon/missing status pills and an "Install starter records" button. The web settings has a link to the register but no data. | Implement the `operationalAsset` sync contract (see `docs/web-sync/device-owned-records-sync-contracts.md`). Smallest slice: read-only register list with due-date state counts, behind `OPERATIONAL_ASSET_SYNC_ENABLED` gate. |
| **Audit** | ios-only | N/A | Stores the staff name/initials used for CDL case change-history entries. This is a per-device, per-user setting stored in `UserDefaults` via `CDLCaseAuditService.actorName`. The web uses authenticated session identity for audit actor, not a manual text field. | No web equivalent needed. Web audit actor is the authenticated user. |
| **In-House Lab Workflow** | already-on-web | Web lab settings panel (CDL turnaround, lab task types, turnaround days) | Doctor presets, default technician name, combined-sections toggle, lab export toggle, auto-pause/auto-resume, and lab task type catalog are all already surfaced in the web settings or under active development. | No new slice needed for this section's core items. Verify the auto-pause time-picker and custom task-type add button have web counterparts. |
| **Daily lab report email** | web-relevant | None | The recipient email controls iOS Mail-based daily lab report delivery. A web equivalent would configure the same address for server-side email delivery from the web backend. | Add a "Daily lab report recipient" settings field to the web settings panel, stored per org. Smallest slice: a single email field with basic validation, read by a future server-side daily lab report job. |
| **Executive report delivery** | web-relevant | None | Extra executive CC emails for the monthly executive report are iOS-only today. These should be surfaced in web settings so the web can drive monthly report delivery without requiring the iPhone. | Add an "Extra executive report emails" field to web settings. Smallest slice: comma-separated email field with validation, stored per org. |
| **Doctor daily report delivery** | web-relevant | None (web Email buttons have empty To: field) | The "From / To-self address" is the sender address for iOS-composed combined BCC doctor report drafts. On the web, the same address would pre-fill the sender or reply-to for server-generated doctor report emails. **The primary gap here is DoctorContact email data; see the DoctorContact sync contract.** | Implement `doctorContact` sync contract first (see `docs/web-sync/device-owned-records-sync-contracts.md`). Then add a "Doctor report sender address" field to web settings. Smallest slice: read-only display of current from-address; DoctorContact sync gates the To: pre-fill. |
| **CDL turnaround rules** | already-on-web | Web CDL turnaround policy settings (global overdue workdays, per-case-type overrides) | The global overdue workday stepper and case-type overrides are already part of the web settings panel. The policy summary (average turnaround, "Use global rule" button) is also implemented. | Already covered. Verify the web stepper bounds match iOS (`CDLTurnaroundPolicyService.minWorkdays`/`maxWorkdays`). |
| **CDL late-case request delivery** | web-relevant | None | CDL To and CC emails and the reviewer's government email copy are iOS-only settings that drive the iOS late-case request email draft. A web equivalent would allow server-side late-case notification emails. | Add CDL To/CC/review-copy email fields to web settings. Smallest slice: three validated email fields stored per org; used by a future server-side late-case notification route. |
| **Doctor contacts** | web-relevant | None (web has no doctor contact list) | The doctor contact list with search, add, edit, and delete is iPhone-only. The web has no equivalent list or CRUD. **This is the highest-priority web-relevance gap** because without it the web Email buttons have empty To: fields. | Implement `doctorContact` sync contract (see `docs/web-sync/device-owned-records-sync-contracts.md`). Smallest slice: read-only web list of `emailTo`/`emailCC`/`sendDailyReport` behind `DOCTOR_CONTACT_SYNC_ENABLED` gate. Add/edit/delete requires a separate gated-writes slice. |
| **Doctor duplicate review (AI-assisted)** | unclear | None | The iOS section shows AI-computed duplicate suggestions for doctor contacts and a "Merge" action. The web has no equivalent. Whether this should be web-only, iOS-only, or shared is unresolved — it depends on where deduplication logic lives (iOS `DoctorContactDedupeService` today). Mark as excluded-pending-owner-review. | No slice until owner decides whether deduplication is an iPhone-only or shared-backend concern. |
| **Case photo storage** | ios-only | N/A | iOS Files picker, iCloud Drive folder selection, local usage display, photo migration, and cleanup are all on-device file-system operations with no web parallel. The web CDL case view has its own separate photo storage path. | No web equivalent needed. |
| **Web sync** | already-on-web | `WebCDLSyncSettingsView` / web sync settings panel | The "Open live two-way sync" NavigationLink leads to CDL sync configuration. This is already tracked and implemented as the CDL sync feature. | No new slice. Verify the web sync settings panel surface is consistent with the iOS pane. |
| **Data backup** | ios-only | N/A | Create backup (Files picker), restore from backup bundle, one-time backup upload, and last-exported backup name are all iOS-device-specific operations. The web has a separate server-side backup/restore path that is not equivalent. | No web equivalent needed for the iOS backup section. The one-time backup upload (web import) is already handled by `WebImportSessionUploadView`. |
| **About** | ios-only | N/A | App version line, pan label format guidance, overdue rule explanation, and OCR/photo retention note are iOS app metadata and in-app help text. The web has its own version display and help text. | No web equivalent needed. |

---

## Priority Order For Web Implementation

Based on impact and contract readiness:

1. **Doctor contacts** (`DOCTOR_CONTACT_SYNC_ENABLED`) — closes the empty `To:` field gap; smallest projection; no PHI; highest immediate value.
2. **Doctor daily report delivery** — depends on step 1 for `To:` pre-fill; add sender address field.
3. **CDL late-case request delivery** — three email fields; no PHI; straightforward settings fields.
4. **Daily lab report email** — one email field; no PHI; straightforward.
5. **Executive report delivery** — one comma-separated email field; no PHI; straightforward.
6. **Equipment & Systems Register** (`OPERATIONAL_ASSET_SYNC_ENABLED`) — requires the `operationalAsset` sync contract implementation; larger schema.
7. **Google Sheets Webhook** — low priority; decide read-only display vs. editable before slicing.
8. **AI OCR Assist** — web AI proxy URL; depends on whether web-side OCR is in scope.
9. **Doctor duplicate review (AI-assisted)** — excluded pending owner review of deduplication ownership.

Sections classified `ios-only` (Audit, Case photo storage, Data backup, About) have no web equivalent and are not in the implementation queue.
