# Web desk drafts and offline outbox: redesign

Status: design only, no source changes. Written 2026-11-30 against `main` at `36f1a7e9`.
The web sources at `36f1a7e9` are identical to `d33ce858` (WEB-18); only backend, iPhone and docs moved since.

All example data in this document is fictional.

## Summary

- Both high findings live in the **queued edit** path (WEB-16, 2026-11-28) and the merge added on top of it (WEB-18, `0efb4b2d`). Queued **creates**, which are the only outbox entries the Nov 25 build produces, are not affected.
- **Reverting the WEB-18 merge alone is not enough to deploy.** It removes high issue 2 (the merge overwriting a peer's date). It does not touch high issue 1, which comes from replaying a queued PUT whose outcome is unknown and from the whole-record "Keep my edit" button.
- **Recommended first slice (S0):** ship with queued edits switched off by a build flag and the merge button removed. Edits then behave as they did before WEB-16 (online only, 409 shown inline, entries kept on failure). This is about 200 changed lines and needs no backend change.
- The full design keeps the server's version check as the only authority, adds a client operation ID so a retried write is recognised, makes a tab claim an entry before sending it, stores the base value of every edited field, shows conflicts field by field, gives each draft one owner, and treats date-only fields as clinic-calendar days.
- I could not find the text of the cross-model review in the repo. Section (b) reconstructs the two highs and the two `web18b-lite` erasure paths from the code and from the test names in the two tags. Open question 1 asks the owner to confirm the reconstruction.

Terms used below:

| Term | Meaning |
| --- | --- |
| Scope | One backend URL, auth mode and user ID. Each scope has its own IndexedDB databases (`web/src/offline/outboxScope.ts:4-8`). |
| Peer | Another tab of the same user, the same user on another device, or another user. The text says which. |
| Op | One queued write (a create or an update of one case). |
| Base | The server record and `syncVersion` an edit started from. |

---

## (a) Current-state map

### a.1 Storage

| Store | Name and shape | Citation |
| --- | --- | --- |
| Outbox | Database `ccm-case-outbox-<scope>`, version 2, one object store `queued-creates` with an auto-increment `id`. | `web/src/offline/caseOutbox.ts:72-73`, `:162-164` |
| Outbox rows | A create row holds `{kind:"create", envelope, queuedAt, status?}`. An update row adds `caseId`, `baseSyncVersion`, optional `reviewedBaseSyncVersion`, `status` and a random `revision`. | `caseOutbox.ts:15-43` |
| Outbox upgrade | Version 1 to 2 only stamps `kind:"create"` on old rows. | `caseOutbox.ts:94-101` |
| Legacy outbox | Database named from the folded URL and user ID, opened at version 1 and never created. Rows are copied into the current outbox and then deleted. | `caseOutbox.ts:292-296`, `web/src/offline/legacyCaseOutbox.ts:24-44` |
| Drafts | Database `ccm-case-drafts-<scope>`, version 1, store `drafts` keyed by `key`. The key is `"new"` or `"case:<id>"`, so each account has **one slot per case and one slot for all new cases**. | `web/src/offline/caseDraftStore.ts:5-6`, `:26-28`, `:44-46` |
| Draft rows | `{key, record, baseVersion, queuedRevision?, originalRecord?, expiresAt, generation}`. Lifetime is 12 hours. | `caseDraftStore.ts:4`, `:9-21` |
| Draft version fence | Version 2 is only used as a fence before an empty database is deleted. An upgrade of a non-empty database aborts. | `caseDraftStore.ts:7`, `:48-51`, `:133-141` |
| Change signal | `BroadcastChannel("ccm-case-outbox-changes-<scope>")`, with a 5-second poll when the channel is unavailable. It carries no data. | `web/src/offline/caseQueueChanges.ts:3-28` |
| Cross-tab lock | Web Lock `ccm-case-outbox-<scope>` around legacy drain and replay. Web Lock `ccm-case-drafts-<scope>` around each draft operation. | `legacyCaseOutbox.ts:67-82`, `caseDraftStore.ts:96` |

### a.2 Write paths to the backend

| # | Path | What it sends | Citation |
| --- | --- | --- | --- |
| W1 | Form save, new case, online | `POST /v1/cdl-cases` | `web/src/App.tsx:1447`, `web/src/api/client.ts:2468-2473` |
| W2 | Form save, edit, online, no queued edit for this case | `PUT /v1/cdl-cases/:id` with `sync.baseSyncVersion` set to the form's base | `App.tsx:1439-1447`, `client.ts:2474-2479`, `web/src/pages/CaseFormPage.tsx:404-416` |
| W3 | Form save, edit, when offline, write-paused, or a queued edit already exists | No request. The edit goes to the outbox (`queueEdit`). | `App.tsx:1440-1444`, `:1383-1407` |
| W4 | Form save, edit, online but the request fails with a network error, a write pause or 502/503/504 | Falls back to the outbox | `App.tsx:1462-1465` |
| W5 | Form save, new case, network error while the browser reports offline | Create goes to the outbox | `App.tsx:1467-1488` |
| W6 | Access screen offline capture (session being restored) | Create goes to the outbox | `App.tsx:2624-2632` |
| W7 | Receive, walkover batch, doctor transfer | Direct `PUT`, built from the loaded case. Never queued. | `App.tsx:1552-1595`, `:1691`, `web/src/components/WalkoverBatchPanel.tsx:85` |
| W8 | Archive and unarchive | `DELETE` and `POST .../unarchive`. Never queued. | `App.tsx:1497`, `:1520` |

Neither `createCase` nor `updateCase` sends any header beyond auth and content type (`client.ts:2372-2384`).

### a.3 Replay path

1. The replay effect runs for operators only. It starts on mount, on the `online` event, and when a save wakes it (`App.tsx:976-1093`).
2. It takes the Web Lock, drains the legacy outbox, then calls `replayQueued` (`App.tsx:1012-1027`). Without Web Locks nothing is ever replayed (`legacyCaseOutbox.ts:63-65`).
3. `replayOnce` reads the whole queue once and walks that snapshot (`web/src/offline/outboxReplay.ts:179`, `:208`).
4. An update is sent as a whole-record PUT with `baseSyncVersion` set to the reviewed version if there is one, else the queued base (`outboxReplay.ts:67-69`, `:123-129`).
5. Each write has a 30-second timeout (`outboxReplay.ts:101`, `:113-119`).
6. Outcomes (`outboxReplay.ts:216-230`):

| Response | Update row | Create row |
| --- | --- | --- |
| 2xx | Removed (`:232-238`) | Removed (`:246-249`) |
| 409 and `serverHoldsCase` is true | Removed as "already sent" | Removed as "already sent" |
| Other 409 | Status `conflicted` | **Removed**, counted as "conflict (re-enter)" (`:10`, `:246-249`) |
| 404 | Status `deleted` | Status `rejected` |
| Other 4xx except 401, 408, 429 | Status `rejected` | Status `rejected` |
| Network error, timeout, 401, 408, 429, 5xx | Stop, keep everything, maybe retry | Same |

7. `serverHoldsCase` decides whether a 409 means "my own write already landed". For an update it needs the server to be at exactly base + 1 with the same `updatedAt`, `lastSyncedAt`, source, device, user and every record field (`outboxReplay.ts:71-98`). One more write by anyone makes it false.
8. The record that an acknowledged update still needs local removal is kept only in memory, per tab (`outboxReplay.ts:146-148`, `:195-206`).
9. Retries back off from 5 seconds to 60 seconds and stop after 5 attempts with "Automatic retries stopped" (`App.tsx:984`, `:992-998`, `:1056-1061`).

### a.4 Queued edit lifecycle

- One update row per case. A second save replaces the row in place, keeps the **first** base version, and carries the old status forward (`caseOutbox.ts:222-235`).
- The replacement only succeeds if the caller names the current `revision`. Otherwise the form is told `revision-mismatch` (`caseOutbox.ts:223-226`, `App.tsx:1389-1395`).
- While a row exists the detail and edit pages show the queued envelope in place of the server record (`App.tsx:486-488`, `:575`).
- A `conflicted` row offers four buttons. "Keep my edit" stores the server version the operator just loaded as `reviewedBaseSyncVersion` and sets the row back to `pending`, which sends the **entire queued record** at that version (`web/src/components/QueuedCaseEditNotice.tsx:128-135`, `caseOutbox.ts:254-262`).
- On `revision-mismatch` the form shows the other queued values and "Apply my changes on top of the queued edit" (`CaseFormPage.tsx:522-537`). The merge takes every field where the form differs from the draft's `originalRecord` by JSON string comparison and writes it over the queued record (`CaseFormPage.tsx:431-444`).

### a.5 Draft lifecycle

- A form writes its draft 350 ms after the last change, on `pagehide`, and on unmount (`CaseFormPage.tsx:15`, `:219-247`). The write is an unconditional `put` on the slot; the code comment says "the last committed draft write wins" (`caseDraftStore.ts:195-203`).
- On open, a form loads the slot. If a row exists the form is disabled until staff choose "Restore saved draft" or "Discard saved draft" (`CaseFormPage.tsx:210-217`, `:477-497`, `:558`).
- After a save or a queue write the slot is deleted if its `record.id` matches the saved case (`App.tsx:1370-1375`, `caseDraftStore.ts:204-217`). Cancel deletes the slot by key with no check (`CaseFormPage.tsx:757-762`).
- Explicit sign-out bumps a per-scope generation in `localStorage` and deletes older-generation drafts (`web/src/auth/AuthContext.tsx:208`, `:220`, `caseDraftStore.ts:221-234`). The confirm dialog warns about drafts and queued cases (`web/src/auth/confirmSignOut.ts:20-34`).
- Expired drafts in every scope are swept when a session becomes active (`App.tsx:2740-2743`, `caseDraftStore.ts:146-161`).
- A draft held in memory survives an idle lock and is offered again after unlock (`App.tsx:2745-2747`, `:2990-3010`).

### a.6 Write pause

- The backend rejects every state-changing request with `503 {"error":"writes_paused"}` in an `onRequest` hook, before body parsing and before any handler (`sync-backend/src/app.ts:132-139`, `:573-580`). `/health` reports `writesPaused: true` (`app.ts:581`, `:597-601`). The flag is the `WRITES_PAUSED` environment variable (`sync-backend/src/config.ts:572-576`).
- The web client detects the 503 body (`client.ts:433-435`, `:2402`) and the health field (`App.tsx:2704-2717`), shows a banner (`App.tsx:2108`), queues edits while paused (`App.tsx:1440`), and polls health every 30 seconds while paused (`App.tsx:474`).
- **Nothing wakes the replay when the pause clears.** A paused replay uses up the five retries (about two minutes) and then stops until a reconnect, a reload or another save (`App.tsx:1029-1031`, `:1056-1061`). The `web18b-full` tag added a wake on the paused-to-unpaused transition.

### a.7 Dates

- Every date field in the form is `<input type="datetime-local">` (`CaseFormPage.tsx:647-734`).
- Display takes the first 16 characters of the stored UTC string, so the control shows **UTC wall time** (`CaseFormPage.tsx:50-53`).
- On change the control's value is parsed as **browser-local** time (`CaseFormPage.tsx:55-58`).
- The two directions do not match. In a browser set to America/Chicago, retyping the time that is shown moves the stored instant by six hours in winter and five in summer, and the control then shows the moved time. Seconds and milliseconds are dropped. This has been in the form since `63862417` (2026-08-24). I read this from the code; it should be confirmed once in a Chicago-zoned browser. Test runs in UTC hide it.
- Elsewhere the web formats and compares in the browser's own timezone (`web/src/utils/dateFormat.ts:17-41`, `web/src/domain/businessDays.ts:1-13`). There is no clinic timezone in the web code.
- Backend reporting already uses clinic days: `DEFAULT_CLINIC_TIME_ZONE = "America/Chicago"` and `clinicDayKey` (`sync-backend/src/reporting/businessDays.ts:17`, `:47-55`, `:61-72`).

### a.8 Backend contract for case writes

| Topic | `main` | Citation |
| --- | --- | --- |
| Version check | `sync.baseSyncVersion` must equal the stored `syncVersion`, else 409 `sync_conflict` with `serverRecord`, `attemptedRecord` and `conflictingFields`. | `sync-backend/src/services/cdlCaseService.ts:148-164`, `:196-200` |
| Atomic write | The store saves with `expectedSyncVersion`; a lost race is also a 409. | `cdlCaseService.ts:501-505` |
| PUT | Whole-record replace. 404 if the case is missing or archived. | `cdlCaseService.ts:288-298`, `sync-backend/src/routes/cdlCases.ts:109-117` |
| POST | Inserts, or acts as an update when the ID exists and the base is fresh. A queued create carries base 0, so against an existing case it is always a 409. | `cdlCaseService.ts:250-260` |
| Client timestamp | The server stores the client's `sync.updatedAt` as sent. | `cdlCaseService.ts:484` |
| Body schema | Record, sync and envelope are all `.strict()`. An unknown field is a 400. | `sync-backend/src/validation/cdlCase.ts:35-67`, `:69-91`, `:93-100` |
| Date fields | Any string `Date.parse` accepts. A bare `YYYY-MM-DD` passes. | `validation/cdlCase.ts:22-24` |
| CORS request headers | `Accept`, `Authorization`, `Content-Type`, `If-Match`, the dev headers, `X-Import-Session-Code`, the request ID header. | `sync-backend/src/app.ts:537-546` |
| `If-Match` | Used by clinic settings, doctor contacts and staff links. **Not** read by case routes. | `sync-backend/src/routes/clinicSettings.ts:51`, `doctorContactAuthority.ts:105`, `staffLinks.ts:32` |
| Operation ID | **None.** No idempotency key, header or table exists for case writes. The only retry recognition is the iPhone archive path, which matches an audit row by client ID and version. | `sync-backend/src/services/cdlCaseSyncService.ts:704-729` |

### a.9 iPhone date semantics

- Case dates are `Date?` instants (`Sources/Models_CDL.swift:27-34`).
- On the wire they are ISO 8601 in UTC with fractional seconds. The decoder **throws** on anything that is not a full date-time (`Sources/Services/WebCDLSyncModels.swift:1124-1135`, `:1137-1145`, `:1151-1164`).
- The pickers for requested return, promised return, recheck, sent, received and completed show the date only (`Sources/Views/CDLCaseDetailView.swift:359-369`, `:376-383`, `:496-501`; `Sources/Views/CDLCasesView.swift:1106`, `:1117`, `:1892`; `Sources/Views/DailySummaryView.swift:1578-1582`). The time of day is whatever the previous value had, or the current time for a new value (`CDLCaseDetailView.swift:378-381`).
- Day logic compares `calendar.startOfDay`. Some callers use the device calendar (`Sources/Services/CDLTurnaroundPolicyService.swift:316-323`, `Sources/Services/CDLWalkoverBatchService.swift:174`, `CDLCasesView.swift:626`). The follow-up hold and the doctor report use an explicit America/Chicago calendar (`Sources/Services/CDLLateCaseFollowUpService.swift:98-100`, `Sources/Services/DoctorDailyReportService.swift:178`).

So on the iPhone a date-only field means "an instant whose calendar day is the value". The time of day carries no meaning.

### a.10 What the two attempts tried

| Tag | What it changed | Why it did not settle the problem |
| --- | --- | --- |
| `web18b-full-67c79344` | Outbox upgraded in place to version 3. Rows gain `replayState` (`sending`, `acknowledged`). `claimUpdate` and `finishUpdateReplay`. Edits to a row being sent wait for the lock. "This tab is out of date" notice. Replay wakes when a pause clears. Local-time date inputs that keep the original instant when the minute is unchanged. | The receipt lives only in the browser. If the response is lost or the tab dies before the receipt is written, nothing can tell whether the write landed; the tag's own comment says this needs a server-side operation ID. The whole-record "Keep my edit" and the merge both remain. Dates are still browser-local, not clinic-local. The in-place upgrade locks older tabs out of the outbox. |
| `web18b-lite-1f063ba5` | Merge removed (Save disabled on mismatch; staff re-enter). Draft rows gain a `revision`; deletes only succeed for the revision a form wrote or loaded. The form writes its draft immediately before saving. | The immediate write overwrites whatever is in the shared slot and makes this form its owner, which defeats the owned delete. See B5 and B6. High issue 1 is untouched. |

---

## (b) Failure scenarios

Staff A and Staff B are fictional. The case is the fictional patient `FIXTURE, A1234`, server version 5 at the start of each timeline.

### B1. High issue 1: a queued edit that already landed is offered again and overwrites a newer edit

1. Staff A edits the product field offline. The outbox holds the edit with base 5.
2. The connection returns. Replay sends the PUT. The server commits version 6.
3. The response never reaches the tab (timeout after 30 seconds, tab closed, laptop lid shut), or the local removal fails. The row stays `pending` with base 5.
4. Staff B, at another desk, changes the requested return date. The server is at version 7.
5. Staff A's next replay sends the same PUT with base 5. The server answers 409.
6. `serverHoldsCase` is false, because the server is no longer at base + 1 (`outboxReplay.ts:87`). The row becomes `conflicted`.
7. Staff A sees "The case changed on the server. Your queued edit needs review." The table lists only the requested return date, with Staff B's value under "Server" and the old value under "My edit". Staff A never typed that old value.
8. Staff A clicks "Keep my edit". The whole queued record is sent at base 7 and accepted. Staff B's date is reverted to the old value.

The server's version check prevents a silent overwrite; I did not find a path on `main` with no click at all. The failure is that the client cannot tell "already applied" from "never applied", presents its own applied edit as a conflict, and offers a one-click whole-record overwrite. The `web18b-full` test "uses the committed PUT receipt in another tab after failed removal and a newer server edit" covers this timeline.

### B2. Same failure through the user's own direct action

1. Staff A queues an edit to the shade field (base 5) while offline.
2. Back online but before replay finishes, Staff A (in another tab) or Staff B sends the case in a walkover batch. That PUT is direct and does not look at the outbox (`WalkoverBatchPanel.tsx:85`). The server is at version 6 with status `at-CDL`.
3. Replay of the queued edit gets a 409 and the row becomes `conflicted`.
4. "Keep my edit" sends the whole queued record. Status, sent date and delivery mode go back to their pre-walkover values.

### B3. An edit replaced while its predecessor is in flight

1. Tab 1 is sending queued revision R1 (base 5).
2. In tab 2 the same user saves the form again. The row is replaced by R2, still with base 5 (`caseOutbox.ts:227`).
3. R1 commits as version 6. Its local removal finds R2 and does nothing (`caseOutbox.ts:246`).
4. R2 is sent with base 5 and gets a 409. The user is asked to resolve a conflict between their own two edits, with the same whole-record button.

### B4. High issue 2: the merge overwrites a peer's date

1. Tab 1 (Staff A) opens the edit form. Ship date on the server is `2026-12-03T18:00:00.000Z`, which is noon on 3 December in Chicago. The control shows 6:00 PM, the UTC wall time.
2. Staff A clicks into the ship date, changes the minute and changes it back. The stored value is now `2026-12-04T00:00:00.000Z`. Staff A did not mean to change the ship date. Staff A also changes the shade, which is the real edit.
3. Tab 2 (also Staff A, or the same account on another screen) queues an edit that moves the ship date to 5 December.
4. Tab 1 saves. The outbox answers `revision-mismatch`. Staff A clicks "Apply my changes on top of the queued edit".
5. The merge compares each field to the original as a JSON string. The ship date differs, so tab 1's drifted value replaces the 5 December date from tab 2 (`CaseFormPage.tsx:431-439`).
6. The combined record is queued and sent. The intended ship date is lost and the stored one is six hours off.

The same happens with no timezone drift whenever the original has seconds or milliseconds (any iPhone-written date does) and the control is touched: the minute-precision value never equals the original string.

### B5. `web18b-lite` erasure path 1: overwrite at save time (reconstructed)

1. Tab 2 has typed half a new case for the fictional patient `SAMPLE, B5678`. Its draft is in the `"new"` slot.
2. Tab 1 has another new-case form open. Staff type one field and click Save at once.
3. `web18b-lite` writes tab 1's draft to the slot immediately before submitting (`pendingDraftWrite.current?.()` in `submit`). Tab 2's draft row is replaced.
4. The save fails (for example a 409 or a validation error) or the mismatch notice appears. Tab 1 still shows its entries. Tab 2's stored draft is gone, and tab 2 will not write again until its form changes.
5. If tab 2 now reloads, locks or crashes, its entries are lost.

On `main` the same click within the 350 ms debounce writes nothing.

### B6. `web18b-lite` erasure path 2: owned delete after the overwrite (reconstructed)

1. Same start as B5.
2. Tab 1's pre-save write makes tab 1 the recorded owner of the slot's revision.
3. Tab 1's save succeeds. `discardIfOwned` finds its own revision and deletes the slot.
4. The slot that held tab 2's draft a moment ago is now empty. The "owned delete" guard passed because the pre-save write had just taken ownership.

`main` is not clean here either. Two forms open at the same time on one slot overwrite each other on every debounce, and the post-save delete matches on `record.id` rather than on who wrote the row (`caseDraftStore.ts:199`, `:204-217`). `main` is only safer in that a form opened after a peer's draft exists must choose Restore or Discard before it can write.

### B7. A conflicting queued create is dropped

1. Staff A captures a new case offline.
2. Before replay, the same case ID reaches the server by another route with different content.
3. Replay gets a 409 that is not an exact match. The row is **removed** and the banner says "1 conflict (re-enter)" (`outboxReplay.ts:246-249`).
4. The entered values are no longer anywhere in the browser.

This is older than WEB-18 and is in the deployed build. It is listed because the redesign fixes it for free.

### B8. Replay never resumes after a write pause

1. The backend is paused for ten minutes. Staff A saves three edits; all are queued.
2. Replay retries five times in about two minutes and stops.
3. The pause clears. The health poll hides the banner. Nothing sends the three edits until Staff A reloads, loses and regains the network, or saves again.

### B9. Shared workstation

1. Staff A queues two cases, then signs out. The confirm dialog says the queued cases stay in this browser.
2. Staff B signs in on the same browser. Staff B's scope is different, so Staff B neither sees nor sends Staff A's entries. This is correct.
3. Staff A signs in three days later on that browser. The two entries replay with three-day-old bases. Creates insert. Edits get a 409 and fall into B1 step 7.

The isolation is right. The gap is that stale edits meet the whole-record review.

---

## (c) Invariants

The design must hold all of these. Each slice's tests name the invariant they cover.

| # | Invariant |
| --- | --- |
| I1 | The server version check is the only authority. The client never sends a base version it has not read from the server together with the record at that version. |
| I2 | A PUT sent at base version V differs from the server record at V only in fields that staff changed on purpose or chose in a conflict review. |
| I3 | Every write has one operation ID for its whole life. A resend uses the same ID and the same bytes. Changing the payload makes a new operation with a new ID. |
| I4 | An entry whose outcome is unknown is never edited, re-based or discarded automatically. It is first resolved to "applied" or "not applied". |
| I5 | At most one tab sends a given entry at a time. A tab claims the entry in IndexedDB before the request starts. |
| I6 | An entry is sent only by a session whose user ID equals the entry's author. |
| I7 | A queued entry is removed only after a durable receipt, or by an explicit staff action on that entry. A conflict or rejection never deletes entered values. |
| I8 | A draft row is written only by the form that owns it, by compare-and-set on its revision. It is deleted only by that form, by an explicit staff choice that names that draft, by expiry, or by sign-out of its account. |
| I9 | No field is overwritten without staff seeing both values. There is no automatic field merge and no whole-record "keep mine". |
| I10 | A date-only field means a clinic-calendar day. Parsing then formatting a stored value returns the same day, in any browser timezone, on DST days too. An untouched date is sent back byte for byte. |
| I11 | While the backend is paused nothing is claimed or sent, no retry budget is used, and replay starts by itself when the pause clears. |
| I12 | A schema migration copies before it deletes, can be repeated safely, and leaves the old data readable by the old code until the copy is committed. |
| I13 | Navigation alone writes nothing to `localStorage`, `sessionStorage` or IndexedDB, and causes no 4xx response. |

---

## (d) Proposed design

### d.1 Operations and operation IDs

Each queued write is one **op** with a UUID `opId` minted by `crypto.randomUUID()` when staff press Save.

- The `opId` is sent as the request header `X-CCM-Operation-Id` when the backend says it supports it (see section e).
- The op stores the exact envelope that will be sent. A resend sends the same envelope.
- Direct online saves (W1, W2) also mint an `opId` and write the op to the store **before** the request. If the response is lost, the op is already there to be resolved by replay. This replaces the two separate code paths (direct, then fall back to queue) with one: write op, claim, send.
- Receive, walkover, transfer, archive and unarchive stay direct and unqueued in this design. Open question 10 asks whether they should check the op store first.

### d.2 Op store

A new database per scope, `ccm-case-ops-<scope>`, version 1, replaces `ccm-case-outbox-<scope>` (migration in d.9).

```ts
interface CaseOp {
  opId: string;                    // key; also the server operation ID
  kind: "create" | "update";
  caseId: string;                  // index
  authorUserId: string;
  createdAt: string;               // when staff pressed Save
  baseVersion: number;             // 0 for a create
  baseRecord: CDLCaseRecord | null; // server record at baseVersion; null for a create or a migrated row
  changes: Partial<CDLCaseRecord>; // only the fields staff changed, with their new values
  envelope: CDLCaseSyncEnvelope;   // baseRecord with changes applied, plus sync metadata
  state: "ready" | "claimed" | "acked" | "needs-review" | "rejected" | "case-gone";
  attempts: number;                // requests started
  outcomeUnknown: boolean;         // a request may have reached the server with no definite answer
  claim?: { tabId: string; claimedAt: number; leaseUntil: number };
  receipt?: { at: number; serverVersion: number; via: "response" | "operation-replay" | "fingerprint" | "already-equal" };
  review?: { serverVersion: number; serverRecord: CDLCaseRecord; loadedAt: number };
  rejection?: { status: number; code: string | null };
  supersedes?: string;             // opId this op replaced after a review
}
```

`changes` and `baseRecord` are the field-level base values. They are filled in by the form at Save (d.5).

One open op per case, as today. The rules for a second save on the same case:

| State of the existing op | A new save from the form |
| --- | --- |
| `ready`, `attempts` is 0 | Replaces the op. New `opId`, same base, `changes` recomputed against the same `baseRecord`. |
| `claimed`, or `outcomeUnknown` | Waits for the op to resolve (at most the 30-second write timeout plus one resend), then re-evaluates. The form shows "Sending your earlier change". |
| `needs-review`, `rejected` | Replaces the op and keeps its state, so the review still happens. |
| `acked` (not yet removed) | Treated as no open op. The new op's base is the receipt's `serverVersion` and its `baseRecord` is the acked envelope's record. |

The caller must still name the `opId` it believes is current. A mismatch no longer offers a merge; see d.5.

### d.3 Claim before send

A tab has a `tabId` held in memory only (I13 rules out `sessionStorage`).

1. The tab takes the Web Lock `ccm-case-outbox-<scope>` (the existing name, so old tabs still exclude each other and us).
2. It checks that writes are not paused and that the session user equals `authorUserId` (I6).
3. In one read-write transaction it reads the op and, if the state is `ready`, writes `state: "claimed"`, `claim`, and `attempts + 1`. Only then does it start the request.
4. On a definite answer it writes the new state and clears the claim in one transaction (d.4).
5. If the session ends or the tab's owner check fails while the request is in flight, the claim is released to `ready` with `outcomeUnknown: true`.

Takeover: a tab that holds the Web Lock and finds an op `claimed` by a different `tabId` knows the claimant is gone, because the claimant would be holding the lock. It sets `outcomeUnknown: true` and resends with the same `opId`.

| Situation | Behaviour |
| --- | --- |
| Two tabs, same user | One holds the lock and claims. The other waits, then finds the op gone or resolved. |
| Tab crashes mid-request | The browser frees the lock. The next tab takes over as above. |
| Browser without Web Locks | No replay, as today (`legacyCaseOutbox.ts:63-65`). With operation IDs a time lease (`leaseUntil` = now + 45 s) would be safe; open question 8. |
| Explicit sign-out | Drafts are cleared as today. Ops stay. The dialog keeps its current wording. In-flight claims are released as in step 5. |
| Another user signs in on the same browser | Different scope, different database. I6 is a second guard in case a scope bug or a migration ever puts an op in the wrong database. |
| The author returns after a long gap | Creates are sent. Updates older than a threshold are not sent automatically; they go to `needs-review` with the current server record loaded. Open question 6 sets the threshold; the proposal is 12 hours, the same as the draft lifetime. |
| Idle lock | Replay stops (the owner check fails). Claims are released. Nothing is lost. |

### d.4 Classifying the answer

"Definitely not applied" matters because only then may an op be edited or re-based (I4).

| Answer | Meaning | New state |
| --- | --- | --- |
| 2xx | Applied now | `acked`, receipt `response` |
| 2xx with `X-CCM-Operation-Replayed: 1` | Applied by an earlier attempt | `acked`, receipt `operation-replay` |
| 409 `sync_conflict`, old backend, `outcomeUnknown`, and `serverHoldsCase` matches | Applied by an earlier attempt, nothing since | `acked`, receipt `fingerprint` |
| 409 `sync_conflict`, and every field in `changes` already equals the server record in the 409 body | My values are on the server, whoever put them there | `acked`, receipt `already-equal` |
| Other 409 `sync_conflict` | Not applied by this request | `needs-review`, with `review` filled from the 409 body |
| 404 | Case archived or missing | `case-gone` |
| 400, 403, 422 and other 4xx except 401, 408, 429 | Not applied | `rejected` |
| 503 `writes_paused` | Not applied (rejected before any handler, `app.ts:132-139`) | `ready`, `outcomeUnknown` unchanged, enter paused mode |
| 429 | Not applied | `ready`, back off |
| 401 | Not applied | `ready`, stop until the session is good |
| Network error, timeout, 408, 500, 502, 504, other 503 | Unknown | `ready`, `outcomeUnknown: true`, back off |

The `already-equal` row is what closes B1 on a backend with no operation IDs. After the lost response, the server holds Staff A's product value and Staff B's date. Staff A's `changes` contains only the product field, and it equals the server. The op is acked and nothing is sent. Staff B's date is never touched.

An acked op is removed after the case list refresh that follows replay. Until then it tells a form opened in that window what the new base is.

Creates use the same table. A create that conflicts becomes `needs-review` instead of being deleted, which fixes B7.

### d.5 Field-level base and the conflict review

**At Save** the form computes `changes`: the fields where its value differs from `baseRecord`, using these equality rules.

| Field type | Equal when |
| --- | --- |
| Text | Equal after the existing normalisation (`CaseFormPage.tsx:65-81`) |
| Calendar-day date (d.7) | Same clinic day key |
| Timestamp | Same instant to the minute; if equal, the base string is kept |
| Boolean, enum, list | Same JSON |

The envelope is `baseRecord` with `changes` applied. A field staff did not change is sent exactly as the server last gave it, which is what I2 and I10 require.

**In review** the client has three values per field: base, mine (`changes`), and server (`review.serverRecord`).

| Base to mine | Base to server | Result |
| --- | --- | --- |
| Unchanged | Any | Take the server value. Listed under "Changed by someone else". |
| Changed | Unchanged | Take my value. Listed under "Your changes". |
| Changed | Changed to the same value | No conflict. |
| Changed | Changed to a different value | **Conflict.** Staff must pick "Mine" or "Server" for this field. Nothing is preselected. |

When `baseRecord` is null (a row migrated from the old outbox), every field where mine differs from the server is treated as a conflict and needs a pick.

The review panel replaces the four buttons in `QueuedCaseEditNotice`:

- It shows the two lists and the conflict rows. Dates are shown as clinic days or clinic times, never as raw ISO strings.
- "Send my changes" is enabled once every conflict row has a pick. It creates a **new op** (new `opId`, `supersedes` set) whose base is `review.serverVersion`, whose `baseRecord` is `review.serverRecord`, and whose `changes` are my non-conflicting changes plus the rows where staff picked "Mine". The old op is deleted in the same transaction.
- "Discard my changes" deletes the op after a confirm that lists the values being discarded.
- "Edit" opens the form on the server record with my changes applied and the conflict rows highlighted.

If the server moved again, the new op gets a 409 and the review repeats with fresh values. No path sends a field the staff member has not either typed or picked.

The review is shown even when there are no conflict rows (the first two table rows only). Sending is one click. Open question 3 asks whether that case may send without a click.

**The mismatch case** (another tab has an open op for this case) no longer merges. The form shows the same three-way panel with the other tab's op in the "server" role, labelled "Queued in another tab". "Send my changes" produces one op that replaces the other tab's op by naming its `opId`. The WEB-18 `applyToQueuedEdit` and the `originalRecord` plumbing are deleted.

### d.6 Draft ownership

A new database per scope, `ccm-case-drafts3-<scope>`, store `drafts` keyed by `draftId`, with an index on `caseKey`.

```ts
interface DraftRow {
  draftId: string;        // key; minted when a form first becomes dirty
  caseKey: string;        // "new" or "case:<id>"
  ownerUserId: string;
  ownerTabId: string | null; // null means no live owner (migrated, or its tab is gone)
  rev: number;            // +1 on every write
  record: CDLCaseRecord;
  baseVersion: number;
  baseRecord: CDLCaseRecord | null;
  updatedAt: number;
  expiresAt: number;      // 12 hours, unchanged
  generation: number;     // sign-out generation, unchanged
}
```

Rules:

- **Write:** a form writes only its own `draftId`, and only if the stored `rev` is the one it last wrote. Two forms on the same case have two rows. Nothing is overwritten.
- **Delete after save:** delete own `draftId` only if the stored `rev` equals the `rev` captured in memory when Save was pressed. If staff typed again during the save, the row stays. No write happens at save time, so B5 and B6 cannot occur.
- **Cancel:** delete own `draftId` only.
- **Liveness:** a mounted, dirty form holds the Web Lock `ccm-case-draft-<draftId>`. Another tab can ask whether that lock is held.
- **On open:** list rows for the `caseKey` that are not this form's own.
  - Owner's lock is held: show "This case has unsaved changes in another tab" with the time. No restore, no discard.
  - Owner's lock is free, or `ownerTabId` is null: show today's offer, with the saved time. "Restore" adopts the row (sets `ownerTabId`, compare-and-set on `rev`). "Discard" deletes that one row by `draftId` and `rev`.
  - A row whose `record` equals the current server record is dropped without asking; there is nothing to restore.
- **Restored draft on an older base:** allowed. The save goes through d.5 with the draft's `baseRecord`, so any difference from the current server shows up in the review.
- **Reload:** the `tabId` is new after a reload, so the form's own draft appears as an ownerless row and is offered for restore. This matches what staff see today.
- **Sign-out, expiry, sweep:** unchanged in behaviour, applied to the new database.

### d.7 Clinic-timezone dates

A new module `web/src/domain/clinicTime.ts`, the only place that turns stored strings into days and back.

| Function | Rule |
| --- | --- |
| `CLINIC_TIME_ZONE` | `"America/Chicago"` by default, overridable by a build setting. Same default as the backend (`reporting/businessDays.ts:17`) and the iPhone (`DoctorDailyReportService.swift:178`). |
| `clinicDayKey(iso)` | `YYYY-MM-DD` of the instant in the clinic zone, via `Intl.DateTimeFormat("en-CA", {timeZone})`. Same method as the backend (`reporting/businessDays.ts:47-55`). A bare `YYYY-MM-DD` input is returned as is. |
| `instantForClinicDay(day)` | The instant of **12:00 clinic time** on that day, as a full ISO string with milliseconds. |
| `clinicDateTimeInput(iso)` and `instantFromClinicDateTime(text)` | Clinic wall time to the minute, both directions, for the timestamp fields. |
| `clinicToday()` and day arithmetic | On day keys, by year, month and day. Never by adding milliseconds. |

Why noon. The iPhone decoder rejects a bare date (`WebCDLSyncModels.swift:1151-1164`), so the web must keep sending full instants. Midnight in Chicago is the previous evening in Pacific time, and iPhone code that uses the device calendar would show the wrong day. Noon in Chicago is the same calendar day in every US timezone. Noon also never falls in a DST gap or overlap, which happen at 2:00 AM.

Rules for the form:

- Calendar-day fields use `<input type="date">`. The value shown is `clinicDayKey(stored)`.
- If the day staff pick equals `clinicDayKey(original)`, the original string is kept untouched. An iPhone-written time of day survives and the field is not in `changes`.
- Otherwise the field is set to `instantForClinicDay(picked)`.
- Timestamp fields keep `datetime-local` but convert in the clinic zone in both directions. If the displayed minute is unchanged, the original string is kept.
- DST for timestamp fields: a time in the spring gap (2:00 to 2:59 AM on the changeover day) is refused with a field message. A time in the autumn overlap resolves to the first occurrence.
- Display everywhere (`formatDisplayDate`, the review panel, the walkover panel) formats in the clinic zone.

Proposed field classes, to be confirmed in open question 4:

| Class | Fields |
| --- | --- |
| Calendar day | `shipDate`, `estimatedArrivalAtCdl`, `requestedReturnDate`, `nextWalkoverDate`, `cdlPromisedReturnDate`, `cdlFollowUpAfterDate` |
| Timestamp | `caseDate`, `sentToCdlAt`, `receivedFromCdlAt`, `completedAt`, `cdlLastStatusRequestSentAt`, `cdlFollowUpRecordedAt` |

The iPhone shows sent, received and completed with date-only pickers, so the owner may want those three as calendar days too.

This slice is independent of the outbox work. It removes the cause of B4 on its own, because an untouched date stays byte-identical and a touched-and-restored date compares equal.

### d.8 Pause and resume

One scope-level value, `writeState`: `open`, `paused` or `unknown`.

- It becomes `paused` on any `503 writes_paused` (`client.ts:2402`) or on `/health` reporting `writesPaused` (`app.ts:581`).
- While `paused`: no claims; form saves write an op in `ready` and tell staff "Saved on this computer. It will be sent when the server accepts changes again."; the retry counter does not move; health is polled every 30 seconds and on tab focus, as today (`App.tsx:474`).
- An op that was claimed when the 503 arrived goes back to `ready` and keeps its `outcomeUnknown` value, because the pause hook runs before any handler.
- On `paused` to `open`: reset the backoff and start replay at once. With several tabs, each adds a random delay of up to 3 seconds before taking the lock.
- Receive, walkover, transfer and archive are not queued. While paused their buttons are disabled with the banner text as the reason, instead of failing with a 503.
- Against a backend that has no write pause (see e.1) none of this triggers.

### d.9 IndexedDB migration

Both stores move to a **new database name** by copy-then-delete, the pattern already proven by the legacy drain (`legacyCaseOutbox.ts:24-44`). Nothing is upgraded in place.

Reasons:

- An in-place upgrade to version 3 makes every still-open old tab fail with `VersionError`, and after a rollback the old code cannot open the database at all. `web18b-full` hit this and added a "tab out of date" notice.
- With a new name, old tabs keep working against the old database during the rollout, exactly as `App.tsx:975` already allows for the legacy queue. A rollback leaves the old database openable.

Outbox, under the Web Lock `ccm-case-outbox-<scope>`, at the start of every replay cycle:

1. Read all rows of `ccm-case-outbox-<scope>` (version 2).
2. For each row not already present in the new store, write a `CaseOp`:

| Old row | New op |
| --- | --- |
| Create, no status | `kind: "create"`, new `opId`, `state: "ready"`, `baseVersion: 0`, `baseRecord: null`, `changes` = the whole record, `outcomeUnknown: true` |
| Create, `rejected` | Same, `state: "rejected"` |
| Update, `pending`, no reviewed version | `opId` = the old `revision` (already a UUID), `state: "ready"`, `baseVersion` = old base, `baseRecord: null`, `outcomeUnknown: true` |
| Update, `pending` with `reviewedBaseSyncVersion` | `state: "needs-review"`. The old whole-record approval is not carried over. |
| Update, `conflicted` | `state: "needs-review"` |
| Update, `deleted` | `state: "case-gone"` |
| Update, `rejected` | `state: "rejected"` |

   Duplicates are detected by old `revision` for updates and by `stableId` for creates, as the legacy drain does today.
3. After the write commits, delete the old row, for updates only if its `revision` is unchanged.
4. A crash between steps 2 and 3 leaves a duplicate that step 2 skips next time.
5. `outcomeUnknown: true` on migrated rows is the safe assumption: we cannot know whether an old tab sent them.
6. The drain keeps running for as long as old tabs may exist. The old database is deleted in a later release, after it has been empty for a set period.

Drafts, under the Web Lock `ccm-case-drafts-<scope>`, when a session becomes active and when a form opens:

1. For each row in the old `drafts` store, write a `DraftRow` with a new `draftId`, `caseKey` = old `key`, `ownerTabId: null`, `rev: 1`, `baseRecord` = old `originalRecord` or null, and the old `expiresAt` and `generation`.
2. After the write commits, delete the old row if it is unchanged.
3. An old tab that is still typing will write its slot again. That copy is migrated again as a second ownerless row. The "equals the server record" rule in d.6 and the 12-hour expiry clear the leftovers. Staff may see one extra restore offer during the rollout.

No row is ever deleted before its copy is committed (I12). Rollback to the old code finds empty but valid old databases; entries copied to the new databases wait there until the new code returns.

### d.10 What stays as it is

- The scope key (`outboxScope.ts:4-8`).
- The `BroadcastChannel` change signal and its poll fallback.
- The legacy (pre-scope) outbox drain.
- The session ownership checks in the replay effect (`App.tsx:985-990`).
- The sign-out confirm wording, which `web/scripts/clinic-shared-workstation.mjs:202` matches by text.

---

## (e) Backend changes and compatibility

### e.1 What is deployed

The brief says the deployed backend is the Nov 25 build. The last commit before 26 November is `122b38a2`. I could not find a record of the exact deployed SHA (open question 2). At `122b38a2`:

| Topic | Nov 25 state (`122b38a2`) | `main` (`36f1a7e9`) |
| --- | --- | --- |
| Version check on PUT and POST | Present | Present |
| 409 body with `serverRecord` and `conflictingFields` | Present | Present; archived cases are redacted for non-admins (`cdlCaseService.ts:153-161`) |
| Strict body schema | Present. An extra field is a 400. | Same |
| CORS request headers | No request ID header, no operation header | Request ID header added; still no operation header (`app.ts:537-546`) |
| Write pause (`503 writes_paused`, `/health.writesPaused`) | **Absent** | Present |
| PUT and `deletedAt` | A submitted `deletedAt` is honoured if not null | Ignored; archive state is carried forward (`cdlCaseService.ts:493-496`) |
| `reason: "case_not_found"` on 404 | Absent | Present (`routes/cdlCases.ts:90-94`) |
| Operation ID | Absent | Absent |

Consequences for the web client:

- A new request header sent to a backend that does not list it fails the CORS preflight. Every write would fail as a network error. The header must be sent **only** when the backend advertises support.
- A new body field would be a 400 on both builds. The body is also the iPhone's contract version 1. So the operation ID goes in a header, not the body.
- The web form always sends the base case's `deletedAt` (`CaseFormPage.tsx:409`), which is null for any case it can open, so the `deletedAt` difference does not matter here.

### e.2 Backend change: operation IDs (one slice, S4)

1. **Capability.** `/health` adds `capabilities: { caseWriteOperationIds: 1 }`. The web already reads `/health` (`App.tsx:2710-2717`). A missing field means "not supported".
2. **CORS.** Add `X-CCM-Operation-Id` to `allowedHeaders` and `X-CCM-Operation-Replayed` to `exposedHeaders` (`app.ts:537-547`).
3. **Table.** Migration 054 (the next free number; it must be claimed in `docs/lanes/shared-files.md` first): `cdl_case_write_operations(op_id uuid primary key, actor_id text, stable_id uuid, method text, request_sha256 text, result_sync_version integer, created_at timestamptz)`. Written with `IF NOT EXISTS` so it is safe to replay.
4. **Write.** `POST /v1/cdl-cases` and `PUT /v1/cdl-cases/:id` read the header (a UUID; anything else is a 400). The operation row is inserted in the **same transaction** as the versioned case write.
5. **Lookup first.** Before the version check (`cdlCaseService.ts:196-200`), look up the `op_id`:
   - Found, same actor, same case, same request hash: answer 200 with the current case envelope and `X-CCM-Operation-Replayed: 1`. No write, no audit row.
   - Found, anything differs: 422 `operation_id_conflict`.
   - Not found: continue as today.
6. **Race.** Two requests with the same ID at once: the second insert hits the primary key, rolls back, and is answered by the lookup.
7. **Request hash.** SHA-256 of the canonical JSON of `record` and `sync.baseSyncVersion`.
8. **Retention.** Rows older than 35 days are pruned by the existing maintenance loop, which already does not run while writes are paused (`app.ts:661-668`). An expired operation falls back to the version check, and d.4's `already-equal` rule covers it.
9. **No header:** behaviour is exactly as today. The iPhone and old web tabs are unaffected.

No other backend change is needed. Field-level conflict handling is done in the client from the existing 409 body. The date rules need no backend change either.

### e.3 Compatibility matrix

| Web behaviour | Nov 25 backend | `main` backend | `main` + S4 |
| --- | --- | --- | --- |
| S0 (queued edits off) | Works; same edit behaviour as the deployed web | Works | Works |
| Dates (d.7) | Works | Works | Works |
| Op store, claim, field-level review | Works. Lost responses resolved by fingerprint and `already-equal`. | Same | Resolved exactly by operation ID |
| Pause and resume | Never triggers | Works | Works |
| Operation header | Not sent | Not sent | Sent |
| Backend rolled back under a running web tab | The capability disappears on the next health read, which happens before every replay cycle. A request already in flight fails its preflight and is retried without the header. | | |

---

## (f) Implementation slices

Each slice is at most about 400 changed lines including tests, and each leaves `main` deployable. Vitest files are under `web/src/test/`. "Desk loop" is `web/scripts/clinic-desk-loop.mjs`.

Constraints from the browser scripts, which apply to every slice:

- The desk loop finds the form by `.form-grid`, fields by the labels "Patient identifier", "Provider", "Doctor case ID" and "Case type", the selects "Status" and "Direction" by label text, and Save inside `.form-actions`. It expects `POST /v1/cdl-cases` to answer 201 (`clinic-desk-loop.mjs:590-617`). These must not change.
- `web/scripts/clinic-shared-workstation.mjs:138-148` opens `ccm-case-drafts-*`, store `drafts`, key `"new"` directly, and line 164 looks for the region named "Saved case draft". Slice S6 must change that script and `clinicSharedWorkstation.test.ts` together with the code.
- The CaseProof smoke compares storage snapshots before and after navigation-only clicks (`web/scripts/caseproof-synthetic-staging-browser-smoke.mjs:782-826`) and fails on unexpected 4xx. So no slice may write storage on navigation (I13), and capability detection must use the existing `/health` call, not a probe that can 404.
- A backend migration also touches the migration ledger manifest and the docs tests in `sync-backend/tests` (for example `migrationLedgerUpgradePostgres.live.test.ts` and `releaseCompatibilityRecordDocs.test.ts`).

### S0. Queued edits off, merge removed. **This is the slice that unblocks a web deploy.**

About 200 lines. No backend change. No schema change.

- Add `webConfig.offlineCaseEdits`, from `VITE_OFFLINE_CASE_EDITS`, default off.
- When off, `saveCase` never calls `queueEdit`. Offline, write pause, network error and 502/503/504 on an edit show "Save failed. Your entries are still here." and the draft stays. This is how edits behaved before WEB-16 (`515fed11`, 2026-11-28).
- When off, replay skips update rows and leaves them stored. Their notice shows the values and offers only "Discard edit".
- Remove `applyToQueuedEdit`, its button and the `onRebaseQueuedEdit` prop. Leave the draft store untouched; do not add any write at save time.
- Queued creates and their replay are unchanged.

Acceptance:

- Vitest, new, flag off: an edit saved offline queues nothing, shows the error and keeps the form values and the stored draft. An edit saved during a write pause queues nothing. Replay with a stored update row sends no PUT and leaves the row. The mismatch notice has no merge button.
- Vitest, existing: `appOfflineOutbox.test.tsx` and `caseOutbox.test.ts` keep running with the flag on through a prop, so the queued-edit code stays covered until S5 replaces it.
- Vitest, existing create tests pass unchanged with the flag off.
- Desk loop, shared-workstation script and CaseProof smoke pass unchanged.

### S1. Clinic-time dates

About 350 lines. Independent; can ship right after S0.

- Add `clinicTime.ts` (d.7). Switch the six calendar-day fields to `type="date"`. Fix the timestamp fields to convert in the clinic zone both ways. Route `formatDisplayDate` and the walkover panel through the module.

Acceptance:

- Vitest: `clinicDayKey` and `instantForClinicDay` round-trip for every day of 2026 and 2027, with the clinic zone passed in, including 2026-03-08, 2026-11-01, 2027-03-14 and 2027-11-07. Results are the same when the test's own zone differs from the clinic zone.
- Vitest: an iPhone-style value with fractional seconds, shown and re-picked on the same day, leaves the record byte-identical and the form not dirty.
- Vitest: a timestamp typed in the spring gap is refused; one in the autumn overlap resolves to the first occurrence.
- Vitest: update the existing "edits expanded operational sync fields" test in `App.test.tsx` for the new inputs.
- Desk loop: passes unchanged. If it compares any formatted date on the detail page, keep the display format and change only the zone.

### S2. Op store and migration

About 380 lines. No behaviour change yet.

- Add `caseOpStore.ts` with the `CaseOp` shape, compare-and-set helpers and the drain from the version 2 outbox (d.9). The app still reads through an adapter that presents ops in the old row shape.

Acceptance:

- Vitest with `fakeIndexedDB.ts`: every row kind in the d.9 table migrates to the stated state. A crash injected between copy and delete, then a second run, yields no duplicate and no loss. A row replaced by an old tab between copy and delete is not deleted and is migrated again. The old database still opens at version 2 afterwards.
- Vitest: opening the app and navigating without saving creates no database (I13).
- CaseProof smoke passes.

### S3. Claim before send, receipts, outcome classification

About 350 lines.

- Replace `replayOnce` with the d.3 and d.4 logic. Direct saves write an op first (d.1). Remove the in-memory `pendingUpdateCleanup`.

Acceptance:

- Vitest: two outbox handles on one scope; only one request is sent per op. A claim left by a dead tab is taken over with the same `opId` and `outcomeUnknown` set.
- Vitest, B1 timeline: PUT commits, response lost, a peer changes another field, replay runs. Result: the op is acked as `already-equal`, no second PUT body is accepted, the peer's field is intact.
- Vitest, B3 timeline: a save during an in-flight op waits and then builds on the receipt's version.
- Vitest, B7 timeline: a conflicting create is kept as `needs-review`.
- Vitest: every row of the d.4 table.
- Desk loop passes (online create, edit and receive now go through an op; the 201 assertion still holds).

### S4. Backend operation IDs, then web sends the header

Backend about 330 lines, web about 120 lines. Two commits, backend first.

Acceptance:

- Backend unit tests: same ID and same body twice gives one write, one audit row, and a replayed 200. Same ID with a different body gives 422. Same ID from a different actor gives 422. No header behaves as before. A non-UUID header gives 400.
- Backend live Postgres test: two concurrent requests with one ID produce one row and one version bump. The test cleans up its rows.
- Backend: migration 054 is replay-safe and in the ledger manifest. CORS preflight test for the new header. `/health` shows the capability.
- Web vitest: the header is sent only when the capability is present. A replayed 200 acks with receipt `operation-replay`. With the capability removed mid-run, the next cycle sends no header.
- Desk loop against a backend with S4 and one without: both pass, no unexpected 4xx.

### S5. Field-level base and conflict review; turn queued edits back on

About 400 lines. May need to split into S5a (form computes `changes`, review panel) and S5b (mismatch panel, delete old notice code, flip the flag default).

Acceptance:

- Vitest, I2: for a generated set of edits, the envelope differs from `baseRecord` only in `changes`.
- Vitest: each row of the d.5 table. "Send my changes" stays disabled until every conflict row has a pick. The new op has a new `opId`, the server's version as base, and `supersedes` set.
- Vitest, B2 timeline: after a walkover batch, the review lists status, sent date and delivery mode under "Changed by someone else" and sends only the shade.
- Vitest, B4 timeline with S1 in place: the ship date is not in `changes`; the other tab's date survives.
- Vitest: a migrated op with no `baseRecord` requires a pick for every differing field.
- Desk loop: add one two-context step. Context A opens the edit form, context B saves a different field, context A saves. Expect the review panel, then one accepted PUT, and both fields present on the detail page. The 409 in this step is declared as expected.

### S6. Draft ownership

About 400 lines.

- New drafts database (d.6), migration of old rows, liveness lock, adopt and discard by `draftId`. Update `clinic-shared-workstation.mjs` and its vitest.

Acceptance:

- Vitest, B5 and B6 timelines: two new-case forms; saving one, with success and with failure, leaves the other's row unchanged.
- Vitest: delete after save is skipped when the row's `rev` moved during the save.
- Vitest: a form opened while another tab's draft lock is held shows the "in another tab" notice and offers no discard.
- Vitest: sign-out clears the account's rows; another account's rows are untouched; expired rows are swept.
- Vitest: old rows migrate as ownerless and are offered for restore; a row equal to the server record is dropped without an offer.
- Shared-workstation script (updated): the eight existing scenarios pass, reading the new database.

### S7. Pause and resume

About 150 lines.

Acceptance:

- Vitest, B8 timeline: three ops queued during a pause are sent within a few seconds of `/health` reporting open, with no reload. The retry counter is zero afterwards.
- Vitest: a claimed op that receives `503 writes_paused` returns to `ready` without setting `outcomeUnknown`.
- Vitest: direct action buttons are disabled while paused.
- Vitest against a client with no `writesPaused` field: nothing changes.

### Order

S0, then deploy. S1 next. S4 backend early, because it waits on a backend deploy. Then S2, S3, S5 (flag on), S6, S7.

---

## (g) Open questions for the owner

1. **Review text.** The two high findings and the two `web18b-lite` erasure paths are reconstructed here from code and test names (B1 to B6). Do they match what the reviewers reported? In particular, did the review find a path for issue 1 that needs no click on "Keep my edit"?
2. **What is live.** Which web build and which backend SHA are deployed? If a web build with WEB-16 (2026-11-28) ever reached practice browsers, version 2 update rows may exist there and S0 must show them. If not, S0's handling of existing update rows is only for test machines.
3. **Review with no conflicts.** When the server changed only fields I did not touch, may my changes be sent without a click, or must staff always confirm? The design assumes always confirm.
4. **Field classes.** Is the calendar-day list in d.7 right? Should sent, received and completed also be calendar days, as the iPhone pickers suggest?
5. **Clinic timezone source.** A build constant for now, or a clinic setting? The iPhone uses the device calendar in several places; should an iPhone lane task align those to the clinic calendar?
6. **Old queued edits.** When the author signs in again and finds queued edits older than a threshold, should they be held for review instead of sent? Is 12 hours the right threshold?
7. **Another tab's draft.** When the owning tab is still open, the design shows a notice and allows no restore or discard. Is that acceptable, or should staff be able to take the draft over?
8. **Browsers without Web Locks.** Keep "queued but never sent" as today, or allow lease-based sending once operation IDs are deployed?
9. **Operation records.** Is 35 days of retention right? It is longer than the 30-day session restore window (`web/src/auth/signOutChannel.ts:4`).
10. **Direct actions.** Should receive, walkover, transfer and archive check the op store and refuse while an op is open for the case (receive already does, `web/src/pages/CaseDetailPage.tsx:237`)? Should they also carry operation IDs?
11. **Header or body.** The design carries the operation ID in a header to leave contract version 1 untouched. Is a contract change preferred so the iPhone can use the same mechanism later?
12. **S0 wording.** With queued edits off, an edit that fails offline shows an error and keeps the form open. Is that acceptable for the 11 December desk run-through, or is offline editing required by then (which means S2 to S5 must land first)?

---

## Integration-owner decisions (2026-11-30)

Tina delegated engineering decisions on 2026-11-28 (`stage2-decisions-2026-11-28.md`). The integration owner
answers the open questions above as follows.

1. **Reviewer scenarios.** The post-push review reported a stale queued PUT and a date-merge overwrite. Whether
   issue 1 has a zero-click path is left to the independent review of this document. S0 closes both either way.
2. **Live builds.** Still open. The integration owner will confirm the deployed web and backend SHAs, which needs
   Tina to pick the Render workspace. Until then, assume WEB-16 queued edit rows may exist in practice browsers.
   S0 must drain or hold them safely, never drop them silently.
3. **Untouched-field server changes.** Staff always confirm. Nothing auto-sends after a conflict.
4. **Calendar days.** Ship date, due date, estimated arrival at CDL and next walkover date are calendar days.
   Sent, received and completed stay instants, because they are events.
5. **Clinic timezone.** For now it is a build constant, `America/Chicago`, the D-decision default. Making it a
   clinic setting and aligning the iPhone's device-calendar uses is a later slice.
6. **Stale queued edits.** Edits queued more than 12 hours ago are held for review when the author signs back in.
   This matches the draft expiry.
7. **Draft owned by another tab.** Notice only in the first slices. No take-over.
8. **Browsers without Web Locks.** Keep "queued but never sent".
9. **Operation record retention.** 35 days.
10. **Queued edit pending on a case.** Receive, walkover, transfer and archive refuse while an edit is queued
    for that case. Operation IDs on those actions come in a later slice.
11. **Operation ID carrier.** A header, capability-gated through `/health`. A shared contract field with the
    iPhone can follow later.
12. **11 December desk run-through.** Online-only editing, where an edit fails offline and the form stays open,
    is acceptable.

---

## Review round 1 (gpt-6.2-astra, 2026-11-30) and revised plan

**Verdict:** approve S0 with listed changes. The web deploy stays blocked until all three of these are covered:
- the held-row action paths;
- the mixed-build rollout;
- the online date round-trip.

Findings and the integration owner's response:

| # | Severity | Finding | Response |
|---|---|---|---|
| R1 | High | A tab still running WEB-16/18 can send a pre-approved ("Keep my edit") queued row with zero further clicks. A build flag can't stop it. | Release condition for any web deploy: confirm the deployed web SHA predates WEB-16 (`515fed11`). In that case no practice browser ever had queued edits. If it doesn't predate it, retire those clients before writes resume. A server-enforced write boundary (minimum client build header) is queued for the backend lane. Add a mixed-build test with a pre-reviewed row. |
| R2 | High | Ordinary online editing changes date values. The inputs display UTC wall time but parse as browser-local. | The date round-trip moves into the deploy candidate as **WEB-19b**. Untouched date values are sent byte for byte. Changed values use symmetric clinic-time (`America/Chicago`) conversion. Calendar-day fields store noon clinic time. Tests check the actual PUT body for a shade-only edit, change-and-restore, the midnight boundary and both DST transitions. Also check whether the deployed web has the same defect (likely, if `CaseFormPage` date helpers predate Nov 25). |
| R3 | High | A held row can still be sent through the Edit form, walkover, transfer or archive. A failed queue read (`.catch(() => [])`) lets the action proceed. | Moves into **WEB-19a** (S0). Held values become a read-only comparison. The form's baseline is always the server envelope. Receive, walkover, transfer, archive and edit refuse while an update is held. A failed queue read refuses, so actions fail closed. After a discard, the envelope is reloaded. |
| R4 | High | A later receipt that pairs the current version with the old submitted record recreates a stale overwrite. | The S3/S4 rule: persist or refetch the authoritative record and version together. Otherwise wait for a fresh read. Extend B1 through a second save. |
| R5 | High | Migration can drop a distinct same-ID correction, or mark an update as "already equal" when its intent is unknown. | The migration identity includes the source row and a payload fingerprint. A row with unknown intent never counts as already-equal. Add crash-before-delete tests. |
| R6 | High | Operation IDs need the case, operation and audit in one transaction, and authorization checked again on replay. | Adopted for S4 (backend): reserve the operation identity in the transaction, bind it to actor, method, target and content, and recheck visibility on replay. |
| M1 | Medium | Non-matching queued creates are dropped with "re-enter". The legacy importer doesn't check that base is 0. | Keep non-matching creates for review. Validate base 0 on import. Both go in WEB-19a if they fit, otherwise in S2. |
| M2 | Medium | Two tabs: A's save cleanup deletes B's draft for the same case. | WEB-19a removes the claim "your entries are durable across tabs". Per-form ownership (S6) fixes it later. |
| M3 | Medium | S3 can't enable the sender before field-intent capture (S5). | Reordered: S5's intent capture lands before the S3 update sender is enabled. |
| M4 | Medium | Header and dates: 4 calendar fields versus the 6 that S1 converts. | Promised return and follow-up-after stay instants. They're converted symmetrically but not normalized to noon. Legacy bare dates are kept byte for byte. |
| L1 | Low | Line 82 says replacement keeps the status. | Noted for fixtures: a rejected row becomes pending, and `reviewedBaseSyncVersion` isn't copied. |

The test claims are corrected as follows:
- Removing the merge breaks the existing merge Vitests. They're replaced with preservation tests, never deleted without a replacement.
- The CaseProof snapshot doesn't inspect IndexedDB. A separate IndexedDB inventory test is added.

**Deploy candidate = WEB-19a + WEB-19b**, plus the R1 release condition.
