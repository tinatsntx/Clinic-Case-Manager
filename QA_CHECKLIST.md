# Clinic Case Manager QA Checklist

Use this checklist before shipping a release build.

2026-09-30 automated evidence: name drafts passed iOS Tests `36780268576` and unsigned build `36781651853`; pan colors passed iOS Tests `36786235135`, unsigned build `36787473413`, and Web Sync CI `36786234885`; manual doctor email passed iOS Tests `36789564801`, unsigned build `36790794732`, and Web Sync CI `36789564910`. Scan details at `f62d0066` passed iOS Tests `36791363359` (908 unit tests, two explicit missing-photo-fixture skips, zero failures; all 12 UI tests passed), unsigned build `36792576008`, and Web Sync CI `36791363493`. Physical card/pan/Mail checks below remain pending; the manual diagnostics workflow awaits synthetic JPEG fixtures.

## 1. Dashboard
- Open the app and verify the Dashboard cards load without delay.
- Confirm each quick action routes to the correct tab (`Patients`, `CDL Cases`, `Tasks`, `Summary`, `Agent`).
- Confirm `Attention Needed` shows overdue tasks and overdue CDL cases when test data includes them.
- Confirm tapping overdue task rows from Dashboard navigates to task management flow.
- Confirm equipment cards show due-now, due-soon, and missing-metadata counts after starter records are installed.

## 2. Patients Workflow
- Create a new patient manually and verify `LASTNAME, I####` label format is preserved.
- Test risk filters (`All`, `High`, `Medium`, `Low`) and verify list counts/rows update correctly.
- Confirm search matches by last name and DoD last-4.
- Delete a patient and verify list refreshes and no stale row remains visible.
- In patient detail, complete/reopen task statuses and verify failed saves show an alert instead of silently failing.

## 3. Tasks Workflow
- Create tasks with and without due dates from the Tasks tab.
- Verify task filter chips (`Attention`, `Open`, `Completed`, `All`) return correct rows.
- Validate swipe actions:
  - `Start` sets status to `In Progress`
  - `Done` sets status to `Completed`
  - `Reopen` sets status to `Pending`
  - `Cancel` sets status to `Canceled`
- Confirm overdue tasks display urgency styling.

## 4. CDL Case List
- Add a case from `+` and verify it appears in list immediately.
- Test filter chips (`Attention`, `Open`, `Overdue`, `All`) and confirm expected rows.
- Verify `At a glance` cards update when case statuses change.
- Use list swipe `Receive` on an open case and confirm it becomes `completed` with received/completed dates.
- Verify search matches patient ID, provider, product/case type, notes, and case number.

## 5. CDL Case Detail
- Open a case and edit direction/status/priority/product fields.
- Confirm Save blocks invalid patient ID formats and accepts `LAST, I####`.
- Verify direction/status changes normalize dependent dates (e.g., `at-CDL` clears completion fields).
- Add and delete case photos; verify audit trail updates.
- Delete a synthetic case that has photos, then run `Settings` -> `Clean up unreferenced photo files`: it must find nothing to remove for that case.
- Confirm quality issues section updates after Save.
- Verify displayed turnaround uses workdays (weekends + U.S. federal holidays excluded).

## 6. Doctor Case Transfer
- Create a departing doctor with two open cases and one completed case, plus at least two destination doctors. A resident completing a rotation is one example.
- On iPhone, open `Doctors`, select the departing doctor, and tap `Reassign Cases`:
  - Use `All to One Doctor` and verify both open cases move to the selected doctor.
  - Verify the completed case remains under the departing doctor as historical ownership.
  - Repeat with `Choose per case` and verify different active cases can move to different doctors.
- If the departing doctor has active in-house lab work, verify the transfer clearly warns that those iPhone-only items are not moved.
- For a destination without a doctor contact or report email, verify the app warns that case assignment succeeds but report delivery still needs contact setup.
- Run web sync and verify the reassigned cases appear under the same destination doctors on the web `Doctors` page.
- Disable or invalidate Web Sync on iPhone and verify reassignment is blocked without changing any local case owner; restore sync before continuing.
- As a web viewer, verify `Transfer active cases` is unavailable. As an operator/admin, run both assignment modes and verify completed cases remain unchanged.
- Force or simulate a stale web case version and verify successful moves remain applied while the conflicted case is clearly reported for retry.
- After setting the destination doctor's report email, generate a doctor report and verify the reassigned active cases appear for the destination rather than the departing doctor.

## 7. Import Paperwork
- Import a valid photo and verify OCR/parse fields auto-populate.
- Confirm duplicate case number handling:
  - Outgoing duplicate blocks creation
  - Incoming duplicate updates matching existing row
- Verify save blocks if product is missing or patient ID is invalid/placeholder.
- Verify parser-only path still works when AI endpoint is not configured.
- With AI endpoint configured and fallback enabled, import:
  - a case with shade only in narrative notes and verify `Shade` auto-populates.
  - a case with missing doctor/patient after parser pass and verify AI can fill values.
- Verify AI badges show source/confidence and all auto-filled fields remain editable before save.
- Import a printed two-column prescription with a wrapped `Patient's Name (Last, First)` label and an adjacent `2 Digital STL File, 3 Photos` enclosure list. Verify the labeled name and masked patient number populate Patient ID; the enclosure list must never become a name.
- Verify an AI-readable name remains visible when the last four digits are missing, with a patient-review warning even when other fields were enhanced. Conflicting names or identifiers must require correction or explicit review before saving.
- Correct Patient ID while AI enhancement is running and verify the delayed response preserves the correction.
- Import a synthetic prescription whose masked Patient/DoD number ends in 2468 while digits beside Patient's Name and SSN end in 1357. Verify Patient ID uses 2468 regardless of OCR reading order or AI digit suggestions. Only the DoD last four may supply the identifier; missing or conflicting DoD readings require review, with no fallback to name digits, SSN or an unqualified last-four field.
- Start importing photo A, then select or capture photo B before A finishes. Verify only B supplies fields, warnings and AI suggestions. Close the importer or save with Keep Open during pending work and verify late results cannot repopulate the cleared draft.
- Import a full-page prescription with small CN/DOC header captions and two barcodes. Verify both numbers populate separately, including when the first barcode read finds only DOC or one OCR pass misses the CN suffix. A complete observed suffix must survive a duplicate reading of the base number; different numeric suffixes must still require review.
- Verify a complete CN reading survives a duplicate with the same numeric base and a short, entirely nonnumeric suffix. A damaged suffix containing digits, different numeric bases, or competing complete numeric suffixes must still require review. Focused identifier OCR must retain a separately read `CN` prefix.
- Temporarily simulate proxy failure/unavailable endpoint and verify non-blocking AI failure message appears while manual save flow still works.

## 8. Receive Case Sheet
- With fictional received `CN870254-1`, type `870254` slowly and press Return twice: show "Case already received", with no scan log or receive mutation. Repeat with `CN 870254` and `870254-1`.
- With a receive photo taken and fictional open `CN870256-1`, type `870256-1` (no `CN`) and tap the keyboard check mark: the case is received, the field clears, and the next case can be typed. Without a photo, the check mark finds the case and asks for a photo instead.
- Open the receive camera on a synthetic card whose open case was saved without `CN` (for example `870257-1`), and on one with two open case numbers in view. The first must auto-select; the second must show both as chips and not auto-select.
- Hold the receive camera completely still over one synthetic open CN number: it must select in well under a second without moving the phone. Pull it away before then and nothing is selected.
- Point the receive camera at a synthetic CN that was already received: within about a second it says that number was already received (with an error buzz) and stays open. Repeat with a completed synthetic case (says already closed) and a CN that is in no case (says it isn't in your case list). Then aim at an open case: the message clears and that case is selected.
- With fictional open `CN870254`, `CN870254-1` and `CN870254-2`, camera/typed/hardware `CN870254-1` and bare camera/typed `870254` must show all three choices and never auto-receive. Choose a row to continue with the usual photo/combo/note guards. Duplicate full stored IDs must also require a row choice. A received sibling must not hide an open case. `CN8702549-1` must not match `870254` or `CN870254-1`.
- With one open fictional `CN001234`, scan `CN001234-1`: find it, retain the stored full ID and leading zeros, and follow normal photo/combo/note checks. Repeat stored as `001234-2`, scanned as `CN001234` and `CN001234-9`, plus typed/hardware suffixed lookup. Repeat after received and after closed: show the correct reason, not absent. Physical iPhone checks remain pending for this fix.
- Search for an open case by case number.
- Mark a case as received and confirm status becomes `completed`.
- Verify optional note appends to case notes.
- Confirm completed rows no longer appear in receive matches.

## 9. Backup/Restore + Settings
- Create a backup file and confirm a share action is available.
- Restore from backup and verify summary message includes case/lab/equipment/patient/photo counts.
- Using synthetic records, remove a referenced image from a copy of a backup and verify restore fails while existing records/photos stay intact.
- Verify a successful restore preserves case, handoff-proof and lab photos even when incoming filenames match existing files.
- Verify a backup with a missing source photo fails export instead of reporting an incomplete bundle as ready.
- Case photo records: make a backup, then install the build over existing data. Verify no temporary-memory-mode warning appears and cases and photos are intact. Receive a synthetic case with a photo, back up, restore, and verify the photo still opens. A manual incoming case's photo audit entry must read "receive photo", not "send photo".
- On a Face ID iPhone, enable App Lock and test unlock, cancel, passcode fallback and background/re-entry.
- Change audit actor name and confirm subsequent audit entries use the new actor.
- Open `Equipment & Systems Register`, install starter records, edit one item with a due date, and verify the reminder bucket updates.

## 10. Regression Smoke
- Launch app from a cold start and verify no launch warnings in normal storage mode.
- Navigate all tabs and verify no empty white screens or broken navigation links.
- Confirm data persists after app restart.
- Validate overdue counts reflect the configured CDL turnaround rule, with the default at `> 11 workdays` since sent to CDL, not raw calendar days.
- Typing stays smooth with a large synthetic data set: type quickly in Cases search, Lab queue and completed search, a case's notes, and a Lab case's Doctor, Patient and Note fields. Letters appear as typed, with no pause. Search results update about a quarter second after typing stops, and clearing the search shows the full list again at once.
- Case and Lab card photos still show; replace a card photo and verify the new photo appears, not the old one.

## 11. Executive PDF Report
- In `Summary`, generate each report type: `Week`, `Month`, `Quarter`, and `Year`.
- Confirm generated range label matches selected period and anchor date.
- Use `Previous`, `Today`, and `Next` controls to shift the reporting period and verify range updates correctly.
- Open/share each PDF and verify:
  - Executive snapshot metrics render in cards.
  - Executive highlights section is present.
  - Leadership actions section is present and populated with operational recommendations.
  - Provider and case-type tables are present (or clear empty-state text when no data).
  - Risk register section appears with actionable rows when risks exist.
- Re-generate report for a different period and verify a new filename is produced.
- Copy the in-app executive brief preview and verify paste output includes highlights plus recommended actions.
- In the web app, open `Executive Report`, select `Week`, `Month`, `Quarter`, and `Year`, and verify source labels, copy/download text controls, and snapshot-only in-house lab labels are visible.

## 12. Case Photos In The Combined Doctor Report
Photos are on by default. On the first morning with a new build, tap the PDF in the Mail draft to preview it before sending.
- Turn off `Attach case photos` (Settings or the Daily Doctor Reports screen), send the combined report, and verify Mail shows only the HTML attachment and the email body has no `Case Photos` line. Turn it back on.
- Receive a synthetic case with a photo, open Daily Doctor Reports, and tap `Preview case photos`: the PDF must show the photo with its caption, and the status line must count it as ready.
- Send the combined report from the post-receive prompt; in the email, that case number must show `Photos: PDF p. 1`. The button must show `Preparing photos...` at once, and Mail must open with `CCM-Case-Photos-<date>.pdf` and no image-scaling or Mail Drop prompt.
- Open the PDF on the government workstation: two upright, captioned photos per page, a new page per doctor, captions with patient identifier, case number, Received/Outgoing and recorded time.
- Cancel in Mail and verify the status line still counts the photos as ready. Send, reopen the screen, and verify they no longer appear; with `Resend even if already sent today` on, they attach again.
- Take an outgoing photo on a Friday afternoon and verify Monday's report includes it.
- Send individual reports first and verify the combined screen reports the photos as waiting (doctor not in this report).
- Delete one photo's file through a synthetic setup and verify the send stops with `Send With Readable Photos` / `Send Without Photos`; unsent photos stay waiting.
- Try 10, 30 and 60 photos and note preparation time and PDF size (normal days should stay under about 5 MB).
- Back up and restore, then verify sent photos stay sent and waiting photos stay waiting.
- Add a synthetic contact named with only the surname of an emailed doctor (for example `Tran` beside `Dr Phu Tran`), with no email, and a case filed under that surname. Open Daily Doctor Reports from the post-receive prompt: the automatic send must stop at `Fix before sending`. Tap the merge button and verify the case appears under the emailed doctor and the doctor's `Send daily report` setting is unchanged.

## 13. Doctor Contact Backfill Keeps Provider Spellings With Their Doctor
Use synthetic cases and a synthetic doctor whose report email is your own address.
- Create doctor contact `Dr Synthetic Tran` with a report email. Log one open case with provider `Tran` and one with `Synthetic T Tran`.
- Open `Daily Doctor Reports` (and separately use the post-receive `Send Morning Doctor Report?` > `Send One Combined Report`). Verify no `Added ... doctor contact` message appears and Settings shows no new `Tran` or `Synthetic T Tran` contact.
- Verify the combined report lists both cases under `Dr Synthetic Tran` and Bcc's that doctor.
- Log a case for a new provider (for example `Dr Synthetic Beta`) and reopen the screen. Verify exactly one email-less contact is added for it.
- Older builds may already have created an email-less `Tran`-style contact. Verify opening the report screen does not delete it. It still holds those cases, and the merge suggestions don't flag it yet. Delete it in Settings > Doctor contacts, then verify the case moves back under `Dr Synthetic Tran` in the combined report.

## Stage 2 Script 13. First-run setup with a staff account

Use a fresh synthetic test phone, a non-admin clinic account, and a test clinic with known settings, contacts and cases.

1. Launch the app. Verify App Lock asks for device authentication. After unlocking, check that setup shows the practice address from the build when provided. Enter a mistyped address and verify **Try again** keeps your entry. The approved HTTPS address should let you request a sign-in code.
2. Open **Microsoft sign-in**, enter the device code, and return to the app. Unlock again if prompted, then tap **Complete sign-in**. Verify you never see a session token field, connection controls, diagnostics, CaseProof, or Agent in setup as staff.
3. Verify the clinic settings and case downloads finish and the ready screen says sync runs automatically while the app is open. Tap **Go to Home**. In Cases and Lab, confirm the synthetic cases and the test settings and doctor contacts are in use.
4. In Settings > Sync & Import > Web Sync, verify the status says automatic sync is on. Keep the app open and confirm a new synthetic backend case appears without manual sync. Verify connection edits and engineering controls are hidden. Verify a separately signed-in admin can still edit the connection.
5. On a fresh test install, interrupt the settings download after sign-in. Verify **Try again** and **Go to Home** are offered. Restore the connection and retry. Repeat with only the case download interrupted. If you go to Home while either download is failing, verify **Clinic sync needs attention** is shown and the signed-in session is retained. Verify the message clears after the next successful catch-up.
6. Relaunch the completed phone and verify setup stays dismissed. On another fresh test install, choose **Use this phone without a clinic connection** and confirm Home opens and setup stays dismissed after relaunch. Upgrade a test phone with a local case, a phone with only a doctor contact, and a phone with a saved connection. Verify each opens directly to its normal screen and keeps its records or connection.

# Case photo and prescription regression checks

- Photograph a white card in a metal pan and a pink pan containing red wax. Confirm the selected color refers to the pan; ambiguous photos should request a manual choice.
- Change the selected pan color after scanning. Confirm the doctor mapping updates and the old detection message disappears.
- Scan two different cards consecutively, including an unreadable second card. Confirm the previous patient's name is not retained, and typing during the scan is not overwritten by its late result.
- Import a synthetic prescription with both `CN001234-1` and `DOC00987` barcodes. Confirm the CN goes into Case number and DOC into the separate Doctor number line, survives reopening, and the CN can be received.
- Import `DOC00987` without a CN, and a caption with `CN001234-HO`. Confirm neither becomes a saved case number; an exact readable CN barcode may resolve the caption.
- In Lab, open **Task units & default quantities**, set a task to **Arches**, quantity **2**, and save. Select it for a new quick log and confirm **Workload: 2 arches**. Reopen defaults and confirm persistence; existing case quantities should be unchanged.
- Confirm task buttons expose their selected state to VoiceOver, and the workload increment/decrement buttons remain reachable below the always-visible pan picker. The UI smoke scrolls to the increment button (the Stepper container itself is not tappable) and still requires **Workload: 2 arches**.

## Internal lab card names (Slice A)

- Photograph a synthetic card with `SYNTHETIC, SAM` and no readable identifier. Verify `SYNTHETIC, S????`, the replace-digits message, and an unlinked editable saved row. A saved patient with that name must not supply missing digits.
- Scan two cards; make the second unreadable. Verify the previous scan-filled patient clears, while a manually typed patient survives. Type during an in-flight scan and replace its photo; late results must not overwrite current edits in Quick Log or Edit.
- Verify dentist names, category numbers, form headers and `UPPER POUR` cannot become a patient. Conflicting readable patient names must name both readings for review.

## Quick Log doctor list

- With synthetic mappings **Black → Dr Synthetic Alpha** and **Pink → Dr Synthetic Beta**, choose Black, then choose Beta from the doctor list (also test Beta with only a saved mapping, no contact/preset/case). The Doctor field must change immediately, Black must remain selected, and cancel/reopen/search must work. Save and reopen: the saved doctor is Beta and pan is Black. A new case with Black must still suggest Alpha; Pink must still suggest Beta. No mapping may change.
- Repeat while card scanning/pan detection is in progress, including choosing the name already displayed and typing away from then back to the suggested name. Late results and old confirmation buttons must leave the explicit choice intact. Queue reminders must wait for the doctor sheet to close. On an existing case, type a different Doctor in Details, save/reopen, and verify its Black pan remains Black. These physical iPhone checks remain pending until performed; simulator/unit evidence is separate.
- In Lab > Quick Log, open **Choose doctor**. Verify contacts (including those without email/daily reports), existing case doctors and Lab settings presets appear once in the existing usage order. Search by name, choose a doctor, change the choice, cancel/reopen and repeat. Cancel must leave the Doctor field unchanged; reopening must clear the search and mark the current choice.
- With no saved doctors, verify the empty-state guidance and manual Doctor entry. Save synthetic cases with selected and typed names; inspect each saved row and repeat without leaving Quick Log. Saving must retain the doctor for the next case and preserve patient/task validation.
- Confirm a selected doctor survives late OCR/pan results, including confirming the same name already suggested by a scan. Queue reminders must wait until the selector closes. Check large text, VoiceOver, long names and keyboard dismissal on an iPhone.
- The native roster uses the current local SwiftData store and Lab settings; it has no doctor account-ID field. Verify separate local stores never share cached options. This does not prove isolation between web-sync accounts sharing one native store; no multi-account roster or account-switch behavior is introduced here.

## Internal lab pan colors (Slice B)

- Remove all doctor pan mappings. Confirm the full pan-color picker remains visible, a colored-pan photo reports its family, and unmapped colors explain where to add a mapping.
- Map one doctor to Green; scan a synthetic card in a green pan and verify doctor fill. Select a different doctor manually, replace the photo and verify it survives. A different OCR doctor must produce a conflict message.
- Verify Edit shows the saved pan color and preserves the saved doctor after photo replacement/rescan. Back up/restore and verify colors plus doctor mappings survive; an older backup without mappings must leave existing mappings intact.
- Use metal, pink with red wax, tilted, mixed-color and dim-light photos. Uncertain observations require a manual choice; compare Scan details with the photographed pan.

## Email doctor for completed internal lab work (Slice D)

- Complete a synthetic lab row and tap **Email doctor** (also test the Completed trailing swipe). Confirm **Preparing email...** appears immediately, duplicate taps are blocked, and Mail opens with subject `Internal lab case ready`, correct To/CC, patient/tasks/completion/technician and optional linked CDL number. No note or photo should be included.
- Cancel or save a draft: the row must remain unnotified. Send: verify **Email again**, the sent date/recipients caption and a `doctor-emailed` audit entry. Reopen and complete again: verify a fresh **Email doctor** action. The daily-report toggle must not affect manual email.
- Test no saved contact, a contact without email, and an ambiguous surname: verify explicit guidance and Add/Edit contact where applicable. With Mail unavailable, verify `Mail is not configured on this device.` The queue reminder must wait while Mail/contact editor is open.
- Back up/restore a notified synthetic row and verify the sent marker persists. Older stores must open with nil notification fields.
- The simulator smoke uses a stable completed-row navigation identifier and disables queue reminders in the process-only synthetic UI-test settings. On the phone, reminders retain their normal setting and must still wait during Mail/contact editing.

## Lab card scan details and synthetic photo fixtures (Slice C)

- In Quick Log and Edit, scan a synthetic card and expand **Scan details**. Verify rectified thumbnail, card found/confidence, per-field OCR text/confidence/pass, readable patient reasons, both conflicting readings, AI status, pan swatches and winning family. Replace/remove the photo and save a row; details must clear.
- Save or update an Edit row while a scan/pan observation is running. Verify both busy indicators stop and late results cannot restore old scan details or change the saved fields.
- Follow `Tests/Fixtures/LabCards/README.md` to supply JPEG/JSON pairs using physical cards/pens/pans and invented patient/doctor data. Run **Lab card scan diagnostics**, download its artifact and inspect `index.md`, the four field crops, pan strips and OCR. Without photos, expect explicit skipped tests and an index explaining why.
- Keep uncertain fixtures as **probe**. An unexpected pass must fail CI until reviewed/promoted to **proven**; proven fixtures must pass all future scanning changes. Do not upload real patient cards or clinical background information.
