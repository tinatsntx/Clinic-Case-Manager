# IP-17: Active and inactive doctors, and deleted doctors that come back

**Status:** design accepted, 2026-12-01. **Owner request (Tina):**
- The monthly report shows every doctor in the database.
- Doctors she deletes on the phone keep coming back.
- She wants an Active/Inactive switch, so inactive doctors stay out of reports.

**Process:** a Claude workflow ran four read-only code maps (resurrection, reports, storage, server/web), then a design, then an adversarial review. The reviewer found no reason to redesign and listed changes to make before building (section C). The integration owner made the product decisions (section A). The design body (section B) is kept as written. **Where section A or C disagrees with section B, A and C win.**

## A. Integration-owner decisions (binding for the writer)

Tina proposed the feature. These choices are the defaults the design asked about. They follow her stated goal: inactive doctors stay out of reports, and nothing clinic-wide is lost.

1. **Doctor who left mid-month (design Q1, review M7).**
   - Hide an inactive doctor's own rows only in report periods that **start on or after** `markedInactiveAt`.
   - Earlier periods keep the row, so regenerating October after marking a doctor inactive in November still shows them.
   - In hidden periods, activity goes into the footnote: "Inactive doctors not listed: … (included in clinic totals)."
2. **Monthly email to paused doctors (Q2).** Unchanged. Paused but active doctors that have an email stay in the monthly Bcc. Inactive doctors and those pending clinic removal are excluded.
3. **New case for an inactive doctor (Q3).** Show a notice only: the dispatch info line, plus a Settings badge in IP-17b. Never reactivate automatically.
4. **Case-level lists: CDL-In Addendum and risk register (Q4, review H1).**
   - Keep the case rows, because the work still needs action and these are internal reports.
   - In periods where the doctor is hidden, group their rows at the end under one "Inactive doctors" heading, keeping the doctor name.
   - Reword the addendum text at `ExecutiveReportPDFService.swift:372` to match.
   - Test 6.5 checks that the inactive doctor doesn't appear in Provider Workload, the brief or the top provider. It also checks that they appear only under the "Inactive doctors" heading in the addendum.
5. **What Delete means (Q5, review M4, M5, M8).**
   - **With history** (review M5): Delete offers only **Mark Inactive** and Cancel.
     - Don't use `doctorMatchScore`. "History" means exactly this: removing this contact would make `backfillFromCases` create at least one provider name.
     - To test that, run backfill's candidate logic as a pure function against `contacts` minus this contact.
     - The dialog shows the number of cases behind those names.
   - **Without history:** Delete removes the row, but **keeps an identity-key-only entry** (`contactID = nil`).
     - If the name later comes back by sync, restore or backfill, the new row is inactive and shows in the Inactive group, not in reports.
   - **Adding or re-adding a contact** whose identity key matches an orphaned or ID-less entry asks "Dr X was marked inactive. Keep inactive / Make active."
6. **Split into two slices.**
   - **IP-17a:** the store, the switch, delete behavior, every report surface, backup, rekey and tests. This is design "First PR" plus every review fix.
   - **IP-17b:** the Doctors tab filter, Lab Quick Log picker, Reassign target picker and the "New case since marked inactive" badge. This is design "Second PR".
   - Both are local commits on `main` in the iPhone lane clone. No branches or PRs.

## C. Adversarial review dispositions (all accepted)

| Finding | Disposition |
|---|---|
| H1 addendum names inactive doctors | Accepted. See decision A4. |
| H2 a second contact with the same identity key keeps sending | Accepted. Inactive is a property of the **identity-key group**: a contact is inactive if any contact with the same key is inactive by ID. `setInactive` lists every same-key contact in the dialog. Add a two-contact test. |
| M1 stray routing and loop | Accepted. Keep the full list for routing. Exclude only inactive candidates, and cases whose single routed doctor is inactive. |
| M2 dedupe merge ignores status | Accepted. Leave mixed active/inactive pairs out of the suggestions. When the duplicate is inactive, move its entry to the primary instead of deleting it. |
| M3 rename brings back the old spelling | Accepted. When an inactive contact is renamed and the old name would be recreated by backfill, keep the old identity key as an extra ID-less entry and tell the user. |
| M4 no-history delete can come back | Accepted. See A5. |
| M5 history check too broad | Accepted. See A5. |
| M6 a load failure makes everyone active | Accepted. Decode element by element. On failure, keep the raw blob and never save over it, and show a Settings warning. Reports fail safe in the other direction too: if the blob can't be read, the dispatch view shows the warning and turns off **auto**-send. Manual send stays available. |
| M7 history rewrite | Accepted. See A1. |
| M8 re-added contact comes back inactive | Accepted. See A5. |
| L1 backup version | Accepted. Stay on `packageSchemaVersion = 6`. Rewrite test 10 for v6 exports with and without the key. |
| L2 rekey after save | Accepted. Collect rekeys and apply them after the save succeeds. Hook clinic renames to `updateName`. |
| L3 default predicates | Accepted. Make the predicate parameters required on `buildSendableSnapshots`, `shouldSend`, `buildProviderRows` and `resolvedRecipients`. Update the call sites and tests. |
| L4 refresh and stale PDF | Accepted. The views observe the store. Clear `reportURL` when the list changes. |
| L5 PDF counts don't line up | Accepted. Re-label "Provider Request Volume" as covering all doctors including inactive ones, and qualify the footnote's reconcilability claim. |
| L6 other mail paths | Accepted. The per-case "Internal lab case ready" email still goes out, with an "Inactive doctor" warning in the composer. The web mailto drafts are a known limit and out of scope. |
| L7 two switches | Accepted. While a doctor is inactive, turn off the "Send daily report" switch and add a caption. |

**Hard constraints:**
- No SwiftData model change. Add the schema-freeze test (design test 12).
- No backend, web, `ai-proxy/` or `render.yaml` change.
- Fictional data only in tests and fixtures.

---

## B. Design (as produced by the design agent, at 64905ab0)

### iPhone design: Active/Inactive doctors and stopping deleted doctors from coming back

Paths are relative to `C:\Users\mstin\code\ccm-lanes\iphone` at `64905ab0`. I re-read every line cited here. Nothing was edited or built.

## 1. Problem and root causes

### (a) Deleted doctors come back

**How delete works.** The Delete button (`Sources/Views/SettingsView.swift:1482-1485`) calls `deleteDoctorContact` (`:1503-1518`). That function deletes the row (`:1506`), saves, and clears the pan color (`:1509`). It keeps no record that the doctor was deleted.

**What recreates them.** `DoctorContactSyncService.backfillFromCases` stops early only when `hasContactAuthority` is true (`Sources/Services/DoctorContactSyncService.swift:7`). Otherwise it:
- reads every `CDLCaseLog` of any status and any date (`:9`, `:60-70`);
- skips a provider name only when an existing contact has the same identity key (`:18`) or the name routes to an existing contact by fuzzy match (`:22-24`);
- otherwise inserts `DoctorContact(name:, emailTo: "", sendDailyReport: true)` (`:26-32`).

**Why the authority guard never fires in production.** `hasContactAuthority = contactFeedEnabled ?? (contacts != nil)` (`Sources/Services/ClinicSettingsSyncService.swift:114`). A 404 from the old backend sets `contactFeedEnabled = false` (`:482-486`).

**When backfill runs.**
- Every time Settings appears (`SettingsView.swift:284`)
- When the dispatch view appears (`Sources/Views/DoctorDailyReportDispatchView.swift:498`)
- From the report buttons (`Sources/Views/DailySummaryView.swift:997`, `Sources/Views/CDLCasesView.swift:404` and `:410`)
- From startup maintenance (`Sources/RootView.swift:318`)

So a deleted doctor reappears as soon as Settings is opened again. Reassigning cases doesn't help, because only cases that aren't completed are moved (`Sources/Services/DoctorCaseReassignmentService.swift:84-91`). Completed cases keep the old provider name.

### (b) The monthly report lists every doctor

The monthly email (`DailySummaryView.swift:1071`) builds its PDF from `ExecutiveReportPDFService.export(rows:labRows:...)` (`DailySummaryView.swift:1135`). That export never reads `DoctorContact`.

The Provider Workload rows come from `OperationalReportingService.buildProviderRows` (`Sources/Services/ExecutiveReportPDFService.swift:105`, table at `:304-316`):
- It collects a doctor key from every CDL row and every non-archived lab row, with no date filter (`Sources/Services/OperationalReportingService.swift:368-378`).
- It returns a row for every key even when every count is 0 (`:380-418`).
- The daily overview avoids this with a zero-activity guard (`:602`); `buildProviderRows` has none.
- The executive brief and "Top CDL volume provider" use the same rows (`ExecutiveReportPDFService.swift:69`, `:75`).

### (c) The monthly email goes to every contact that has an email

`resolvedRecipients` adds every contact's `emailTo` (`Sources/Services/ExecutiveReportDeliverySettingsService.swift:24-29`). It is called with the full `@Query` list (`DailySummaryView.swift:68`, `:116-120`, `:1078-1081`). The Settings text says so (`SettingsView.swift:771`).

### (d) There is no active/inactive concept

`DoctorContact` has no such field (`Sources/Models_DoctorReports.swift:5-23`). `sendDailyReport` / `dailyReportEnabled` only means "daily email paused" (`:11`, `:32-34`).

## 2. What the owner will see

**Settings → Doctor contacts.** Each row gets an "Active" switch. Inactive doctors move to a collapsed "Inactive doctors (N)" group at the bottom of the list. They are still searchable and editable, and show an "Inactive" badge.

**Delete going forward:**
- **The doctor has case or lab history.** Delete shows a dialog: "Dr X has N cases. Deleting would bring them back from case history. Mark inactive instead?" The only choices are **Mark Inactive** and Cancel, so the row is never removed.
- **The doctor has no history at all.** Delete removes the row as it does today. Nothing can recreate it, because no case names that doctor.
- **Name variants.** When marking inactive, if other email-less contacts' names route only to this doctor (the same test `strayContacts` uses), the dialog offers "Also mark Tran (3 cases) inactive", checked by default.

**Reports — inactive doctors no longer appear in:**
- the monthly / executive PDF Provider Workload table, for every period;
- the executive brief and its top-provider line;
- the monthly email Bcc list, and the "N recipients configured" count;
- daily doctor reports, both combined and individual, including preview and send;
- the case-photo PDF;
- the weekly doctor update text;
- the Reports overview "Doctor workload" card.

**Clinic totals stay complete.**
- Metric cards, combined snapshots and `providerRequestVolume` (`ExecutiveReportPDFService.swift:865-889`) still count every case.
- When hidden inactive doctors had activity in the period, one footnote line appears under the workload table, for example: "Inactive doctors not listed: 3 CDL In, 1 lab received, 2 open (included in clinic totals)." This keeps the table reconcilable with the totals.

**All-zero rows are dropped for every doctor.** Separately from the switch, a doctor with no activity and no open work in the period no longer gets a row. This alone fixes "shows every doctor" for doctors she hasn't touched.

**Doctors tab (second PR).**
- Defaults to Active, with a "Show inactive" toggle and an "Inactive" badge.
- The header count shows active doctors only.
- Inactive doctors' case history stays reachable.

**Lab Quick Log picker and Reassign target picker (second PR).**
- Inactive doctors are hidden as choices.
- They are still allowed as the reassign source.
- They are still used for scan and name matching.

## 3. Storage decision: no SwiftData schema change; a UserDefaults sidecar keyed by contact ID with an identity-key fallback

### Why not add `isInactive: Bool?` to `DoctorContact`

1. **It would be the first migration production has ever run.**
   - The store is unversioned: `Schema(modelTypes)` (`Sources/Services/StoreRecoveryService.swift:76-82`) opened with `migrationPlan: nil` (`:139`).
   - The Nov 30 incident write-up still lists "SwiftData schema or migration behaviour … `migrationPlan: nil`" as a possible cause (`C:\Users\mstin\code\ccm-lanes\CCM_INCIDENT_2026-11-30_empty-store-archived-600-cases.md:38-41`).
   - A migration that fails blocks the app on the recovery screen.
   - Earlier stores in the phone-data check would show "needs upgrade" (per the storage map: `EarlierStoreFinder.swift:276-279`, `PhoneDataCheckView.swift:125-131`).
   - Rolling back to build 677 after migrating has not been verified.
2. **Several code paths copy contacts without new fields, so the flag would be lost silently:**
   - clinic link deletes the local row and keeps the clinic row, which has a different UUID (`ClinicSettingsSyncService.swift:840-872`);
   - earlier-store recovery copies only listed fields (`Sources/Services/EarlierStoreFinder.swift:802-808`);
   - the backup record has a fixed field set (`Sources/Services/AppBackupService.swift:1232-1271`).

### Why not reuse `sendDailyReport`

- It is pushed to the web through the device-record projection (`Sources/Services/WebCDLDeviceRecordPushService.swift:655`).
- The clinic feed overwrites it (`ClinicSettingsSyncService.swift:212`), and a web-created contact is forced to `true` (backend `src/db/postgres.ts:1705`, per the server map).
- It already means "Paused" in the web UI. Reusing it would also lose the paused state when a doctor is reactivated.

### Design of the sidecar

**New file `Sources/Services/DoctorActivityStore.swift`:**
- An `ObservableObject` singleton that follows the pan-color pattern (`Sources/Services/LabSettingsService.swift:125-163`, `:187`, `:503-507`).
- UserDefaults key `DoctorInactiveContacts.v1`, holding JSON `[InactiveDoctorEntry]`.
- Each entry has `contactID: UUID?`, `identityKey: String`, `displayName: String`, `markedInactiveAt: Date`.
- Decoding is tolerant, using `decodeIfPresent` like `LabDoctorPanColorMapping` at `LabSettingsService.swift:146-152`. Missing or corrupt data means everyone is active, which is today's behavior.

**Pure resolver `DoctorActivityResolver(entries:, contacts:)`, used by the services and their tests:**
- `isInactive(contact)`: true when an entry's `contactID == contact.id`. Otherwise true only when an entry's `contactID` is nil or matches no current contact **and** `entry.identityKey == doctorIdentityKey(contact.name)`.
  - The fallback covers UUID churn: backfill recreation after a store loss (`DoctorContactSyncService.swift:26`) and a future clinic link.
  - Because of the "matches no current contact" condition, a deliberately re-added same-name contact is not made inactive by accident.
- `isInactive(providerName)`:
  1. Use the contact with the exact identity key if one exists.
  2. Otherwise use the single contact where `caseMatchesDoctor(providerName:doctor:allDoctors: allContacts)` is true (`Sources/Services/DoctorDailyReportService.swift:496-515`).
  3. If the name is ambiguous or matches no contact, treat it as **active** (shown). The safe failure is showing a doctor, not hiding one.

**Why kept rows also stop resurrection.** An inactive contact keeps its SwiftData row. Backfill's existing checks (`DoctorContactSyncService.swift:18`, `:22-24`) skip both its exact name and its fuzzy variants. This fixes resurrection without any new backfill rule, and new provider names are still backfilled as today.

**Backups.**
- Add `inactiveDoctors: [InactiveDoctorEntry]?` to the private `BackupSettings` (`AppBackupService.swift:742-769`), filled in `snapshot()`.
- In `restore`, when the field is non-nil, replace the store unconditionally (not behind `restoreLabSettings`), the way `turnaroundRules` is restored (`:775-777`).
- Older backups have no key. It decodes to nil and the current list is left alone; the identity-key fallback still applies to restored rows.
- Older builds ignore the unknown key.
- Restored contacts keep their IDs (`AppBackupService.swift:1244`, `:1257`), so ID matches survive a restore.
- Settings restore is gated by `schemaVersion >= 6` (`:466-468`), and no version bump is needed.

**Store recovery and disconnect.** UserDefaults is untouched by launch replay, which deletes only `DeviceRecordLocalDeletion` (`StoreRecoveryService.swift:611-612`), and by the sync disconnect wipe. That is what we want for an owner preference.

**Toggling never touches `DoctorContact.updatedAt`.** `updatedAt` is in the push projection (`WebCDLDeviceRecordPushService.swift:658`), so toggling causes no web push and no conflict review.

### Coexistence with the future clinic contact feed

- The feed's `apply` writes only SwiftData fields (`ClinicSettingsSyncService.swift:206-216`), so it cannot overwrite the sidecar.
- Clinic snapshots keep the contact ID, so entries stay matched by ID.
- In `linkPhoneContacts`, next to the pan-color carry-over (`:849-851`), call `DoctorActivityStore.shared.rekey(from: local.id, to: remote.id)` before `context.delete(local)` (`:871-872`). The feed is off in production, but this is cheap.
- **Later (not in this change):**
  - a backend `doctor_contacts.active` column;
  - `ClinicDoctorContactItem.active: Bool?` where nil means "use the local flag";
  - server value wins when non-nil and newer;
  - "inactive" is never expressed by leaving a contact out of the feed, because a completed snapshot deletes contacts it omits (`ClinicSettingsSyncService.swift:574-578`).
- Toggling stays allowed on clinic-managed contacts because it is a local display preference. Delete stays disabled for them (`SettingsView.swift:1485`).

**Known limit.** The flag lives on one device and does not reach the web. That is acceptable for a single-phone owner until the backend column exists.

## 4. Files and functions to change

**New**
- `Sources/Services/DoctorActivityStore.swift`: the store, the entry type, and `DoctorActivityResolver`. Methods:
  - `setInactive(_:contact:)`
  - `rekey(from:to:)`
  - `updateName(contactID:newName:)`
  - `remove(contactID:)`
  - `reconcile(contacts:)`: binds a nil or missing `contactID` to the unique contact whose identity key matches.

**Reports — first PR**
1. `OperationalReportingService.buildProviderRows` (`Sources/Services/OperationalReportingService.swift:363-426`):
   - drop rows where every metric including `openTotal` is 0;
   - add a parameter `isHiddenDoctor: (String) -> Bool = { _ in false }`;
   - return `(visible, hiddenInactiveTotals)`, or add a wrapper so the existing tests (`Tests/Services/LabOperationalReportingTests.swift:694-865`) keep compiling.
2. `ExecutiveReportPDFService.export` (`:96`, `:105`) and `executiveBrief` (`:64`, `:69`): take a `DoctorActivityResolver`, draw the footnote after the table (`:304-316`), and take `topProvider` from the visible rows only.
3. `DailySummaryView`:
   - pass the resolver at `:108` and `:1135`;
   - filter `doctorContacts` through `!isInactive && !isPendingClinicRemoval` at `:116-120` and `:1078-1081`;
   - filter `weeklyStats` groups (`:203-242`) by `isInactive(providerName:)`, with a one-line footnote count;
   - filter the Doctor workload card rows (`:476-491`, from `buildDoctorRows` at `OperationalReportingService.swift:583`) the same way.
4. `ExecutiveReportDeliverySettingsService.resolvedRecipients` (`:24-29`): take an `isExcluded` predicate, or have callers pass a pre-filtered list.
5. Change the `SettingsView.swift:771` text to "every active doctor contact with Email To".
6. `DoctorDailyReportService`:
   - `shouldSend` (`:390-400`) and `buildSendableSnapshots` (`:209-223`) take `isInactive: (DoctorContact) -> Bool = { _ in false }` and filter only the outer list;
   - `allDoctors: doctors` stays the full list (`:219`), so an inactive doctor's cases never fuzzy-route to an active doctor.
7. `DoctorDailyReportDispatchView`:
   - `buildModel` filters with `dailyReportEnabled && !inactive` (`:194`);
   - `modelCacheKey` (`:161-177`) hashes the inactive entries;
   - show an info line "N cases today for inactive doctors are not in these reports" (it does not block sending).
8. `DoctorContactDedupeService.strayContacts` (`:27-40`): leave inactive contacts out as candidates, and require an active target. Otherwise an inactive email-less doctor would block auto-send (`DoctorDailyReportDispatchView.swift:505-512`) and "Merge" would delete the inactive row.
9. `CasePhotoReportPlanner.waitingReason` (`:276-293`): add `.doctorInactive(doctorName:)` before `.doctorReportsOff`, and pass the resolver from the dispatch call sites.

**Settings — first PR**
10. `SettingsView`:
    - split `filteredDoctorContacts` (`:231-239`) into active and inactive groups;
    - add the Active `Toggle` and badge in `doctorContactsSection` (`:919-978`);
    - in `doctorContactActions` (`:1460-1498`), Delete opens the history check:
      - history = any `CDLCaseLog.provider` or non-archived `LabWorkLog.doctorName` with `doctorMatchScore(contact.name, name) > 0` (`DoctorDailyReportService.swift:517`), a deliberately broad check;
      - with history, only "Mark Inactive" is offered;
    - `deleteDoctorContact` (`:1503-1518`) also calls `DoctorActivityStore.remove`;
    - `mergeDoctorContacts` (`:1521`) removes the duplicate's entry, and the primary keeps its own status;
    - call `reconcile(contacts:)` after backfill at `:284`.
11. `DoctorContactEditorSheet.save` (`Sources/Views/DoctorContactEditorSheet.swift:150-190`):
    - for a new contact whose identity key matches an inactive contact, show an alert "Dr X is inactive. Reactivate instead?" with Reactivate and Cancel;
    - when an inactive contact is renamed, call `updateName`.
12. `AppBackupService.BackupSettings` (`:742-790`): add the field, snapshot it, and restore it as described in section 3.
13. `ClinicSettingsSyncService.linkPhoneContacts` (`:849-872`): `rekey`.

**`DoctorContactSyncService.backfillFromCases`: no logic change.**
- Optional hardening: return early with 0 while the store reports "everyone active" because of a decode failure? No. Leave it, since the behavior then equals today's.
- Add a comment that kept inactive rows are what blocks recreation.

**Second PR (lists that are not reports)**
- `Sources/Views/DoctorsView.swift:42-71`, `:92-94`, `:141-148`: filter, badge and count.
- `Sources/Services/LabDoctorRankingService.swift:72-78`: hide inactive doctors from the Quick Log picker only. Keep them in the queue and completed filters while they have open items, and keep them in scan `knownDoctors`.
- `Sources/Views/DoctorCaseReassignmentSheet.swift:64-87`: hide inactive targets, both contacts and provider-name options; the source stays allowed.
- Settings row badge "New case since marked inactive", from `CDLCaseLog.createdAt > markedInactiveAt` among routed cases.

## 5. Edge cases

**"Tran" next to "PHU TRAN" (inactive)**
- If "Tran" has no contact of its own and routes only to PHU TRAN, `isInactive(providerName: "Tran")` is true, and its rows and weekly lines are hidden.
- If "Tran" has its own email-less contact (an old stray), the exact key wins, so it is active unless also marked. The mark-inactive dialog offers to include it.
- If "Tran" ties with an active "ANH TRAN", it is shown (fail-safe).
- Backfill never recreates "Tran" while PHU TRAN's row exists (`DoctorContactSyncService.swift:22-24`).
- The existing test `testBackfillSkipsSpellingsReportsRouteToExistingDoctorButAddsNewProviders` (`Tests/Services/DoctorContactSyncServiceTests.swift:28`) covers the routing.

**Title variants** ("Dr. Jane Smith DDS" and "JANE SMITH"): these produce the same identity key (`DoctorDailyReportService.swift:466-494`) and are treated as one doctor.

**Reactivation**
- Removing the entry restores the doctor to daily reports from the next run; already-sent logs still dedupe.
- They reappear in executive PDFs for periods with activity, and in Bcc if they have an email.
- `sendDailyReport` ("Paused") was never changed, so it is kept.

**A new case arrives for an inactive doctor**
- No new contact is created; the row already exists.
- The case counts in clinic totals and appears in the risk register and CDL addendum if it is open or overdue. Those are case lists that need action and are kept.
- It is left out of daily and doctor sections.
- The dispatch info line and the Settings badge make it visible. The doctor is not reactivated automatically.

**Same name re-added**
- While the inactive row exists, the editor offers Reactivate instead of creating a duplicate.
- If the inactive row was hard-deleted (only possible with no history), the entry is removed too, so the new contact is active.

**Store loss or a new store**
- Backfill recreates rows with new UUIDs.
- The identity-key fallback keeps them inactive, and `reconcile` rebinds `contactID`.

**Backup restore**
- `replaceRecords` deletes and re-inserts all contacts (`AppBackupService.swift:632-633`, `:662-663`) with the same IDs, so status is kept.
- A v7 backup replaces the list; an older backup keeps the current list.

**Earlier-store "Bring back doctor contacts"** (`EarlierStoreFinder.swift:798-810`): inactive rows still exist, so a name match prevents re-adding them.

**Dedupe merge of an inactive duplicate into an active primary:** the primary stays active and the duplicate's entry is removed. Residual risk (existing behavior): a similarity merge whose duplicate name doesn't route to the primary could be recreated by backfill. Out of scope; note it.

**Clinic-pending-removal contacts:** they are already excluded from daily reports (`Models_DoctorReports.swift:32-34`). Now they are also excluded from the monthly Bcc.

**An inactive doctor with only historical open work**
- The row is hidden, and the footnote counts the open items.
- The work stays visible on the risk and follow-up screens and the Doctors tab when "Show inactive" is on.

## 6. Tests

**Unit**
1. `DoctorActivityStoreTests`:
   - round-trip;
   - corrupt or missing data means all active;
   - an ID match wins;
   - the identity fallback applies only when the ID is missing or orphaned;
   - a re-added same-name contact while the original exists stays active;
   - `rekey`, `updateName` and `reconcile`.
2. `DoctorContactSyncServiceTests`:
   - an inactive contact is not duplicated and its fuzzy variant "Tran" is not created;
   - a new provider name is still created;
   - with the authority flag, backfill still returns early;
   - after a no-history hard delete, a later backfill creates nothing.
3. Delete-history check (an extracted pure helper):
   - CDL or lab history (including fuzzy matches) blocks the hard delete;
   - no history allows it.
4. `LabOperationalReportingTests`:
   - all-zero rows are dropped;
   - historical open work is kept (the existing test at about line 800);
   - an inactive doctor is hidden and the hidden totals are correct;
   - a "Tran" row routed to an inactive "PHU TRAN" is hidden;
   - an ambiguous name is shown;
   - snapshot and `providerRequestVolume` are unchanged.
5. `ExecutiveReportPDFService`:
   - `executiveBrief` excludes inactive doctors from the top provider;
   - the PDF text contains the footnote and not the inactive doctor's name.
6. `ExecutiveReportDeliverySettingsServiceTests`: inactive and pending-removal contacts are excluded; paused contacts are still included (the current default).
7. `DoctorDailyReportServiceTests`:
   - an inactive doctor gets no snapshot;
   - their case is not assigned to a similarly named active doctor (full `allDoctors`);
   - the combined Bcc leaves them out.
8. `DoctorContactDedupeServiceTests`: an inactive email-less contact is not a stray, and an inactive emailed doctor is not a stray target.
9. `CasePhotoReportPlannerTests`: the `.doctorInactive` waiting reason; photos stay unmarked.
10. `AppBackupServiceTests`:
    - v7 export includes the list;
    - the v2–v6 fixtures (`testPackageFixturesFromV2ThroughV6StillRestore`, about line 776) restore and leave the current list unchanged;
    - a payload containing the key decodes in the old shape.
11. `ClinicSettingsSyncServiceTests`: `linkPhoneContacts` moves the entry to the clinic ID.
12. A schema-freeze test that compares the property names of `StoreRecoveryService.modelTypes` against a frozen list, so an accidental SwiftData change fails CI.
13. `DoctorDailyReportDispatchIntegrationTests`: toggling changes the model, which proves the cache key includes the entries.

**UI** (the existing UI-test seed is at `Sources/ClinicCaseManagerAgentApp.swift:163-169`; add a seed flag for a doctor with cases)
1. Settings: turn the Active switch off. The doctor moves to "Inactive doctors". Leave and reopen Settings; it is still inactive and was not duplicated.
2. Delete on a doctor with cases shows only "Mark Inactive". Delete on a doctor with no cases removes it, and after reopening Settings it has not come back.
3. Add a contact with an inactive doctor's name, then Reactivate.
4. Reports → Review daily doctor reports: the inactive doctor has no section and the info line appears.
5. Second PR: the Doctors tab "Show inactive" filter, and the Lab picker hides inactive doctors (extend `UITests/LabDoctorPickerUITests.swift`).

## 7. Size

**First PR** (store, switch, delete behavior, reports A/B/D/E/F/H/I/J, backup, rekey, tests):
- about 450–600 lines of production Swift across about 10 files;
- about 600–800 lines of tests;
- 2–3 days including a Mac CI run.
- No SwiftData, backend or web change.

**Second PR** (Doctors tab, Lab picker, Reassign, new-activity badge): about 200–300 lines of production code and about 250 lines of tests, 1 day.

## 8. Open questions for the owner (product decisions only)

1. **Doctor who left mid-month.** In that month's report, should they still have their own row, or only appear in the "Inactive doctors not listed" footnote? The default is hidden with the footnote; that also applies when regenerating past months while the doctor is inactive.
2. **Monthly report and paused doctors.** Should doctors who are only paused from daily reports (not inactive) still receive the monthly report by email? The default keeps today's behavior: yes.
3. **New case for an inactive doctor.** Notice only (the default), or reactivate automatically?
4. **Risk register and CDL-In addendum.** Should open or overdue cases for inactive doctors still be listed there by case, showing the doctor's name? The default is yes, because the work still needs action.
5. **Delete for doctors with history.** Is "Mark Inactive only" acceptable, or does she want a "Delete and hide permanently" choice that also suppresses the name? The latter would need a separate suppression list and more fuzzy-match rules.

---

## D. Adversarial review (full text)

**Verdict: ready to build once the changes below are made. No redesign needed.** The storage choice holds up: a UserDefaults list keyed by contact ID, with no SwiftData change. Kept inactive rows do stop backfill (`Sources/Services/DoctorContactSyncService.swift:12-24`). The SwiftData model is untouched, so nothing here repeats the Nov 30 empty-store risk. Two HIGH findings would still break the owner-facing promises if built as written, so fix them in the design first.

Paths are relative to `C:\Users\mstin\code\ccm-lanes\iphone` at 64905ab0. I edited nothing and ran no builds.

## HIGH

**H1. The monthly PDF still names inactive doctors (CDL In Addendum).**
- `buildCDLInAddendumRows` lists every CDL case sent to CDL in the period, by doctor name, with no open or overdue filter (`Sources/Services/ExecutiveReportPDFService.swift:519-540`). It is drawn at `:369-388`.
- Its own text says these rows are "the case-level source rows behind Provider Workload > CDL In" (`:372`).
- The design (section 5) says the addendum shows them only "if it is open or overdue". The code does not do that.
- Result: a doctor who left mid-month gets their name on every case in the addendum. The design's own PDF test (6.5, "not the inactive doctor's name") would fail, and the addendum stops matching the table.
- **Fix:**
  - Move hidden doctors' rows to the end under one "Inactive doctors" heading. Either replace the name with "Inactive" or keep it and say so; that is an owner decision to add to section 8.
  - Reword `:372`.
  - Change test 6.5 to match.

**H2. A second contact with the same identity key keeps sending daily reports to the inactive doctor.**
- The resolver's name fallback applies only when the entry's `contactID` is nil or matches no current contact. So if "Dr. Jane Smith" (A, inactive) and "JANE SMITH DDS" (B) both exist, B stays active.
- `buildSendableSnapshots` filters only the outer list (`Sources/Services/DoctorDailyReportService.swift:217-219`). `caseMatchesDoctor` compares identity keys (`:508-514`), so B picks up all of A's cases and B's email gets the report.
- This contradicts the design's own rule that title variants "are treated as one doctor" (section 5).
- Resolver step 1 ("the contact with the exact identity key") is also undefined when two contacts share the key.
- This gets worse once the clinic feed is on: the feed inserts clinic rows with new IDs next to the phone row (`Sources/Services/ClinicSettingsSyncService.swift:726-731`), and the link step refuses anything but a unique match (`:839-846`).
- **Fix:**
  - Treat inactive as a property of the identity-key group: a contact is inactive if any contact with the same key is inactive by ID.
  - `setInactive` should list all contacts with that key in the dialog.
  - Add a test with two contacts that share a key.

## MEDIUM

**M1. The stray-contact change can misroute and loop.**
- `strayContacts` passes its filtered list as `allDoctors` (`Sources/Services/DoctorContactDedupeService.swift:28`, `:33-35`).
- If "leave inactive contacts out" is built by filtering that list, an inactive PHU TRAN drops out of the comparison. "Tran" then routes to the active ANH TRAN, gets merged into him and deleted (`:51`, `:115`).
- Backfill then recreates "Tran", because in the full list PHU TRAN and ANH TRAN tie (`DoctorContactSyncService.swift:22-24`). That repeats every time the dispatch view opens (`DoctorDailyReportDispatchView.swift:498`, `:791`).
- **Fix:** keep the full list for routing. Exclude only (a) inactive candidates and (b) cases where the single routed doctor is inactive.

**M2. The duplicate-review merge ignores Active status.**
- The suggestions (`DoctorContactDedupeService.swift:57-87`, shown at `SettingsView.swift:241-246`, `:999-1007`) pick as primary whichever contact has an email (`DoctorContactDedupeService.swift:119-129`).
- If the inactive doctor has the email, the active contact merges into them, and that contact's cases quietly leave daily reports.
- In the other direction, removing an inactive duplicate's entry means backfill recreates its name as an active contact when it doesn't route to the primary. The design calls this "out of scope", but it is an inactive doctor coming back.
- **Fix:** leave pairs where one side is active and one inactive out of the suggestions, or show a confirmation that names each side's status. When the duplicate is inactive, move its entry to the primary instead of deleting it.

**M3. Renaming an inactive doctor brings the old spelling back.**
- Completed cases keep the old `provider`, because reassignment moves only open cases (`DoctorCaseReassignmentService.swift:84-91`).
- If the new name doesn't route the old one (for example a married-name change), backfill creates the old spelling as a new active contact (`DoctorContactSyncService.swift:15-34`).
- **Fix:** in `DoctorContactEditorSheet.save` (`Sources/Views/DoctorContactEditorSheet.swift:150-160`), when renaming an inactive contact, run the backfill routing test against the new name. If the old name would be recreated, warn, or keep the old key as an alias in the entry that backfill skips.

**M4. "No history, so nothing can recreate it" is false.**
- The history check is local only. Cases can arrive after the delete:
  - sync pull from the web
  - bulk-archive restore after the Nov 30 incident
  - backup restore, which wipes and reinserts every case (`AppBackupService.swift:626-627`, `:653-654`)
- Delete also removes the entry, so the doctor comes back active.
- **Fix:** on a hard delete, keep a "deleted" entry (identity key only) that backfill skips. Or make every delete "Mark Inactive" and hide inactive rows behind the collapsed group.

**M5. The history check is too broad and gives the wrong count.**
- `doctorMatchScore > 0` matches on initials alone: "Jane Smith" vs "John Stone" scores 75 (`DoctorDailyReportService.swift:549-554`). It also matches on a shared last name (`:557-561`).
- The dialog would say "Dr X has N cases" using other doctors' cases, and would block legitimate deletes.
- **Fix:** test exactly what backfill would do. Re-run its candidate logic with `contacts` minus this contact, and count only provider names that would then be created.

**M6. If the list fails to load, every doctor becomes active at once, and the first save can wipe it.**
- "Corrupt means all active" is not today's behaviour once the owner depends on the list. Auto-send would start sending to departed doctors with emails (`DoctorDailyReportDispatchView.swift:505-520`), and the monthly Bcc would include them.
- Decoding the whole array fails if one element fails. The pan-color type itself uses a strict `decode` (`LabSettingsService.swift:149-150`).
- **Fix:**
  - Decode element by element and skip bad ones.
  - On failure, keep the raw blob and never save over it.
  - Show a warning in Settings.

**M7. The default for a doctor who left mid-month rewrites history.**
- Under the proposed default, regenerating October after marking a doctor inactive in November drops their October row.
- **Fix:** hide the row only when the period starts on or after `markedInactiveAt`, or when there was no activity. This uses data the design already stores. Put it in owner question 1.

**M8. Re-added contacts can come back already inactive.**
- An orphaned entry (left behind by "Remove from this phone", a merge, or a restore wipe) silently makes a new contact with the same name inactive. The editor's Reactivate alert only checks existing inactive rows.
- **Fix:** when a new contact matches an orphaned entry, ask "Keep inactive / Make active".

## LOW

- **L1. The backup version is inconsistent.** `packageSchemaVersion = 6` (`AppBackupService.swift:79`), and the design says "no version bump", but the tests and edge cases refer to "v7". Rewrite test 10 for v6 exports, with and without the key.
- **L2. `rekey` must run after the save succeeds.** `linkPhoneContacts` runs inside an apply that rolls back on error (`ClinicSettingsSyncService.swift:618`, `:625-627`). Collect the rekeys and apply them after the save, the way pan-color moves are done (`:628-631`). Also hook clinic renames (`:630`) to `updateName`.
- **L3. Default predicates hide missed call sites.** `isInactive = { _ in false }` defaults mean a missed caller quietly sends to inactive doctors. Make the parameter required on `buildSendableSnapshots`, `shouldSend`, `buildProviderRows` and `resolvedRecipients`.
- **L4. The screen may not refresh after a toggle.**
  - `executiveBriefText` and `monthlyExecutiveReportRecipientCount` (`DailySummaryView.swift:107-121`) re-evaluate only if the view observes the store.
  - `hasCurrentExecutiveReport` (`:123-128`) keeps a PDF generated before the toggle, so "Share latest report" can send it. Clear `reportURL` when the list changes.
- **L5. Two PDF numbers don't line up.**
  - The "Provider Request Volume" card still counts inactive doctors (`ExecutiveReportPDFService.swift:290-294`, `:881-888`), so it shows more doctors than the table.
  - The claim that the footnote keeps the table reconcilable is overstated: the table removes duplicate case numbers (`OperationalReportingService.swift:648-650`) and the metric cards count differently.
  - Re-label the card or note it in the footnote.
- **L6. Paths the design doesn't mention.**
  - The per-case "Internal lab case ready" email (`LabCaseDoctorEmailService.swift:19-40`) still goes to inactive doctors. That may be right, but say so and show an "Inactive" warning.
  - Web mailto drafts use only `sendDailyReport` (`web/web/src/pages/ReportsPage.tsx:59-65`); this is a known limit.
- **L7. The editor shows two overlapping switches.** It has both "Send daily report" and Active. When the doctor is inactive, disable the daily-report switch and add a caption.

## Checked and fine

- **No SwiftData schema change.**
- **Backups:**
  - Synthesized decoding ignores the new key in older builds.
  - Restored contact IDs are kept (`AppBackupService.swift:1244`, `:1258-1259`).
  - A wipe-and-reinsert restore (`:632-633`, `:662-663`) or a store loss with recreated rows is covered by the identity-key fallback.
- **Report grouping:** `buildProviderRows` groups by identity key (`OperationalReportingService.swift:643-645`), so the per-row hide predicate matches the daily-report routing.
- **Case matching:** the full contact list stays in use (`DoctorDailyReportDispatchView.swift:201`, `:637-643`).
- **Production email:** the backend does not send email itself, so stopping a send on the phone is enough.

---

## E. Implementation review outcome (2026-12-01)

- **Writer:** gpt-6.2-sol. **Reviewer:** gpt-6-astra, 3 rounds.
- **Rounds 1 and 2 (all fixed):**
  - deleted-name daily routing;
  - inactive rename and merge aliases;
  - hidden-only workload and executive text.
- **Round 3 added one invariant.** No contact mutation may turn an inactive provider spelling active. Spellings come from CDL and non-archived lab history.
- **Round 3 found no CRITICAL or HIGH issues and no likely compile errors.**
  - **LOW (fixed by the integration owner).** Replaying a mutation stacked duplicate entries. The fix is `DoctorActivityStore.coalesced`, with tests.
  - **MEDIUM (deferred to IP-17c, per the conductor rule after 3 rounds).** Settings › Restore backup with a backup that has no `inactiveDoctors` replaces contacts without applying the invariant. A surname shared by the restored contacts can then show up again.
    - It is reachable only through Settings › Restore backup. The owner has been told not to use that while IP-14 is open.
    - **Fix (IP-17c):** capture contacts and provider history before replacing them, and preserve them against the restored contacts after the save. Add an integration test covering surname ambiguity plus a later backfill.
- **IP-17b** (the Doctors tab, Lab Quick Log picker, Reassign picker and new-case badge) is still queued.
