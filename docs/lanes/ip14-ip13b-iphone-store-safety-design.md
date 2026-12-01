# IP-16 (was IP-14 / IP-13b): iPhone store safety design, round 3

**Status:** design only. No source change accompanies this document. Round 2 was reviewed and returned
"Release A: redesign needed; Release B: ready with listed changes" (`../reviews/ip16-design-review-r2.md`:
3 critical, 7 high for A; 3 high for B). This round replaces Release A with a smaller **Release A0**. It is the
last design round: after it the owner decides on the evidence.
**Base:** `main` at `36f1a7e9`. Sync sources are unchanged since the destructive-push audit at `30b3d83e`.
**Inputs read:** both reviews, the incident write-up `CCM_INCIDENT_2026-11-30_empty-store-archived-600-cases.md`,
the parked tags `ip13-full-879ff5e4` and `ip13a-refill-0836fa05`, and the contract docs under `docs/web-sync/`.
Every finding in both reviews was checked against the code at `36f1a7e9`, and the backend findings against
historical commit `14a38ab7` as well (sections 13 and 15).
**Audience:** the integration owner, the iPhone and backend lane writers, and their reviewers.

All paths are relative to the repo root. Examples use fictional data only. Findings are named IP-16.1 to IP-16.9
(decision 11); "IP-14" keeps its Stage 2 meaning.

**What changed from round 2**

| Round 2 | Round 3 |
|---|---|
| Release A kept every writer and tried to prove each request was intended (archive intents, an edit chain, a decision list, a dispatch policy over twelve writers) | **Release A0 stops sending.** The phone keeps one writer, the case upsert. Archives, the import upload, the dashboard, device records, the review projection, web commands and "Use iPhone Version" are off. Staff do those on the web desk. |
| An upsert needed an edit record whose chain held | An upsert needs an **edit ticket** that names the exact clinic version and copy the edit was made on, and the exact bytes about to leave are rechecked against it after the access token is in hand |
| Release A removed the run-wide stops (one review no longer blocked other uploads) | A0 keeps every run-wide stop. Per-row isolation moves to Release B with the round 2 rules. |
| Pending intent was preserved only in Release B | A minimal **intent journal** is in A0. No restore, reset or disconnect erases an unsent staff edit. |
| BE-29 deploy first, BE-31 later | One deploy bundle: `main` plus device-record marker suppressed plus BE-31 containment (7.2) |
| Release A: 8 review units, about 2,300 lines | Release A0: 4 review units, about 1,230 lines |

---

## 1. Summary

The incident happened because the phone's sync bookkeeping described one database and the app opened another.
Builds 668–677 added count heuristics. They stop a repeat of the 600-case burst. They do not stop smaller versions
of the same fault.

Round 2 tried to make every kind of upload provably intended. The review showed that each proof had a gap: a
delete could archive a revision staff never saw, the import upload could commit different data from the preview,
the dashboard upload replaces a clinic-wide row, and an unsent edit could be erased in three ordinary sequences.

Round 3 takes the owner's direction: **where a phone feature can be done on the web desk, the phone does not send
it.** What is not sent cannot be wrong.

**Release A0: phone upload diet.** After it:

1. The phone sends **no archive, delete or unarchive** of any kind. The delete button is replaced by "Archive this
   case from the web desk". Archives queued by older builds are listed read-only and never sent.
2. The import upload, the dashboard upload, patient, task and equipment uploads, the review projection, web
   resolution commands, the engineering smoke push and "Use iPhone Version" are **off**. Section 6.1 says what
   staff lose and what to do instead.
3. The only request that changes clinic records is a **case upsert**, and it is sent only for a row with an
   **edit ticket**: a record the app writes at a staff save, holding the clinic version and the clinic copy the
   edit was made on and the result staff saved. A row that differs from the clinic copy for any other reason
   (restore, older database, automatic maintenance, a lost write) has no ticket and is never sent.
4. Immediately before the request leaves, after the access token is in hand, the phone rechecks every change in
   it against its ticket, the ledger and the live row. If anything differs, nothing is sent.
5. The server's reply is merged into freshly loaded state and consumes only the edit revision that was sent. An
   edit made while a request is in flight is kept and sent next.
6. Nothing erases an unsent staff edit. Restore, set-aside, the launch replay, disconnect and "Use Web Version"
   copy it to an intent journal first. Staff can read it and repeat the change on the web desk.
7. The phone's copy never wins a conflict, automatically or by a tap. Automatic "Use Web" skips a row with an
   unsent staff edit.
8. A staff pause survives sign-in recovery and background refresh.

A0 is contained, not convergent. After a restore it uploads nothing for the restored cases, and it does not bring
the phone back in line with the clinic. Release B does that.

**Release B: identity, reconcile, replay, isolation.** Store identity, a read-only reconcile with an exhaustive
classification, a replay that resumes by itself, per-row isolation so one review no longer blocks other uploads,
and "Use iPhone Version" bound to the revision staff reviewed. B still sends no archives.

**Release C: features back.** Phone archives, the import upload with an immutable manifest, the dashboard with a
completeness rule, device records. Each needs a server change first (6.21).

**Server side.** Phone code cannot fix builds 656–677. Section 7 specifies one deploy bundle: `main`'s backend
(BE-29, including the atomic archive transition), device-record push advertisement suppressed, a minimum client
build on iPhone write routes and a per-account write freeze (BE-31).

**Size.** Release A0 is 4 review units, about 1,230 source lines. Release B is 9 review units, about 2,850
(section 8).

---

## 2. Terms

| Term | Meaning |
|---|---|
| Store | The SwiftData database file the app opened. Today `Application Support/default.store` (`Sources/Services/StoreRecoveryService.swift:87-89`, opened at `:636`). |
| Ledger | Per-account case sync state in UserDefaults: cursor, per-case server versions and fingerprints, queued changes, review items (`WebCDLSyncState`, `Sources/Services/WebCDLSyncStateStore.swift:3-20`). |
| Baseline | The ledger's record of the last synced clinic copy of one case: version and projection fingerprint. |
| Sidecar | The same idea for patients, tasks, equipment and contacts (`Sources/Services/WebCDLDeviceRecordSyncStateStore.swift:36-115`). |
| Writer | Any request that changes clinic records (3.2). A0 keeps one: the case upsert. |
| Edit ticket | New (A0). Written by `WebCDLSyncChangeTracker` at a staff save: the clinic version and copy the edit was made on, and the result staff saved (6.2). |
| Dispatch check | New (A0). The recheck of every change in a push against its ticket, the ledger and the live row, after the access token is in hand (6.4). |
| Receipt | New (A0). What the dispatch check returns: per change, the case, ticket revision, fingerprint and base version. The acknowledgement merge uses it (6.5). |
| Intent journal | New (A0). A file per backend and account that keeps unsent staff edits, with their values, when something would remove or replace them (6.7). |
| Restored mark | New (A0). `restoredNeedsCheck`: the cases a restore replaced. No upsert is sent for a marked case (6.7). |
| Not-sent list | New (A0). A read-only screen of what this phone holds that the clinic does not (6.9). |
| Store identity | New (B). Core Data store UUID plus a content generation kept in a companion file. |
| Bound | New (B). A ledger records the identity of the store and the account it was verified against. |
| Reconcile pass | New (B). A full read-only pull that compares every local row, ledger entry and journal entry with the clinic feed. |
| Held journal | New (B). The intent journal extended with the values a reconcile replaced. |
| Decision list | New (B). Journal entries and held rows that need a staff decision, one explicit action per item. |
| Replay | Existing. A full pull from the first page (`rebaselinePending`, `Sources/Services/WebCDLSyncFeed.swift:46-52`). |

---

## 3. Current-state map

### 3.1 Where the state lives

| State | Location | Survives a store swap or in-place restore? |
|---|---|---|
| Records | SQLite store file | It is the thing that changes. |
| Case ledger | UserDefaults `WebCDLSyncState.v1.<backend>.<account>` (`WebCDLSyncStateStore.swift:353-355`) | Yes. Incident root cause 2. |
| Sidecar | UserDefaults `<ledger key>.deviceRecords.v1` (`WebCDLDeviceRecordSyncStateStore.swift:169-172`) | Yes. |
| Phone-side deletion records | Inside the store (`DeviceRecordLocalDeletion`) | No. They travel with the store. |
| Session, pause, approval, device ID | Keychain and UserDefaults | Yes. |

Nothing records which store a ledger describes. The only link is the launch heuristic `rebaselineIfCasesMissing`
(`StoreRecoveryService.swift:599-620`, called at `Sources/ClinicCaseManagerAgentApp.swift:153`). It compares the
local row count with the largest count in any saved ledger (`WebCDLSyncStateStore.swift:311-315`). It checks no IDs
and no values, and returns false when the count or the reset fails (`:603`, `:616-619`).

A missing ledger and a corrupt ledger both load as `.empty` (`WebCDLSyncStateStore.swift:164-170`). Disconnect
clears the ledger and sidecar and leaves every row in the store
(`Sources/Services/WebCDLSyncConnectionSettings.swift:1060-1071`).

Store location: the incident write-up says the app has no App Group. Screenshots from build 673 later showed the
earlier database inside an app-group container, and the signing profile declares five groups. The design assumes
neither. `Sources/Services/EarlierStoreFinder.swift` already inspects group, app and set-aside locations.

### 3.2 Requests that change clinic records

"Guard today" is what stands between the trigger and the request at `36f1a7e9`.

| ID | Path | Code | Trigger | Guard today | Gap |
|---|---|---|---|---|---|
| W1 | Archive inferred from a missing row | `Sources/Services/WebCDLSyncChangeLedger.swift:193-237`, sent at `Sources/Services/WebCDLSyncCoordinator.swift:193-198` | Sync Now and foreground auto sync (`Sources/Services/WebCDLSyncManualActionRunner.swift:166-169`) | Count only (`WebCDLSyncChangeLedger.swift:202-203`) | Up to 25 archives per plan from absence alone. |
| W2 | Upsert of a row whose fingerprint differs from the baseline | `WebCDLSyncChangeLedger.swift:155-190` | Same as W1 | Server base-version check | The planner marks the row dirty from the difference alone (`:174-175`). The ledger supplies the current version, so the server accepts older content and explicit nulls. **IP-16.1**. |
| W3 | Tracked retry | `WebCDLSyncChangeLedger.swift:384-524`, sent at `WebCDLSyncCoordinator.swift:405-410` | Retry scheduler, background upload, Settings retry (`WebCDLSyncManualActionRunner.swift:191-350`) | No archives when more than 25 are queued (`WebCDLSyncChangeLedger.swift:403-409`) | The archive branch (`:484-511`) never looks at the row; the runner loads rows for upsert IDs only (`WebCDLSyncManualActionRunner.swift:281-290`). **IP-16.2**. |
| W4 | Staff delete | `Sources/Views/CDLCaseDetailView.swift:163-168`, `Sources/Views/CDLCasesView.swift:551-564`, recorded by `Sources/Services/WebCDLSyncChangeTracker.swift:150-198` | Confirmed delete | Admin role, sign-in | Correct intent, but the entry looks the same as W1 and is written after the local save. |
| W5 | Automatic conflict resolution | `Sources/Services/WebCDLSyncConflictResolutionService.swift:234-324`, choice at `:1022-1093` | Start of a two-way sync with review items (`Sources/Services/WebCDLSyncTwoWayWorkflow.swift:153-158`, `:162-164`, `:204-206`); also foreground auto sync (`Sources/Services/WebCDLSyncForegroundAutoRunner.swift:109-113`), foreground refresh (`Sources/Services/WebCDLSyncForegroundRefreshScheduler.swift:112`), background refresh (`Sources/Services/WebCDLSyncBackgroundRefreshScheduler.swift:172`) and tracked retry (`WebCDLSyncManualActionRunner.swift:215-225`), all through `Sources/Services/WebCDLSyncPendingReviewRecovery.swift:98-151` | Verified operator or admin | Picks the phone's copy when `row.updatedAt` is later (`WebCDLSyncConflictResolutionService.swift:1043-1048`, `:1119-1135`). The background path runs before the pause check. **IP-16.4**. |
| W6 | Use iPhone Version | `WebCDLSyncConflictResolutionService.swift:504-767`, UI at `Sources/Views/WebCDLSyncSettingsView.swift:980-985` | Staff tap, or a web command (W7) | Role check before and after the pull | With no local row it sends an archive when the review item's operation is archive, or when the ledger holds a pending archive on the targeted-pull path (`WebCDLSyncConflictResolutionService.swift:618-627`). **IP-16.5**. |
| W7 | Resolution commands from the web | `Sources/Services/WebCDLSyncResolutionCommandService.swift:43-124`, invoked at `WebCDLSyncManualActionRunner.swift:451-462` | End of a run that did not replay, when the clinic scope and generation are unchanged | Role | Dormant by accident: the server sends `resolutionRequests` (`sync-backend/src/routes/deviceRecords.ts:268`), the phone reads `requests` (`Sources/Services/WebCDLSyncClient.swift:162-176`). Commands are keyed by case ID only (`sync-backend/src/db/postgres.ts:2055-2063`). **IP-16.8**. |
| W8 | Patient, task and equipment upserts | `Sources/Services/WebCDLDeviceRecordPushService.swift:933-980`, invoked at `WebCDLSyncManualActionRunner.swift:437-449` | End of a run that did not replay, when device-record push is authorised, a device ID exists and the type's list carries the push marker | Version check, restored flag, unconfirmed-batch fence | Driven by a fingerprint difference, like W2. A record with `deletedAt: null` still clears the task's patient link and other optional fields (`WebCDLDeviceRecordPushService.swift:350-356`). Unknown stored enum text is coerced. **IP-16.3**, **IP-16.9**. |
| W9 | Dashboard snapshot | `Sources/Services/WebCDLDashboardSnapshotService.swift:70-85`; after sync at `WebCDLSyncManualActionRunner.swift:431-436`; at sign-in at `WebCDLSyncSettingsView.swift:1101-1121` | End of a run that did not replay; after sign-in | Skipped in a replay run (`WebCDLSyncManualActionRunner.swift:173`, `:369`) | No completeness check. The sign-in upload runs outside the run gate. The server keeps **one clinic-wide row** (`sync-backend/src/db/postgres.ts:1503-1510`), so any phone replaces every other phone's counts and overdue case IDs. **IP-16.7**. |
| W10 | Review projection; command acknowledgement | `WebCDLSyncClient.swift:329-341`, `:363-374`; sent from `Sources/Services/WebCDLDeviceRecordPushService.swift:1115-1129` | Smoke runner; after commands | Role | The projection replaces the device's earlier one with a SQL `DELETE` (`sync-backend/src/db/postgres.ts:1994-1996`). |
| W11 | Admin synthetic smoke | `Sources/Services/WebCDLSyncSyntheticSmokeRunner.swift:182`, `:338-346` | Engineering Settings | Admin | Pushes a synthetic upsert and archive. |
| W12 | Phone import commit | `Sources/Views/WebImportSessionUploadView.swift:176-199`, `Sources/Services/WebImportSessionUploadService.swift:230`, `:268-300`, endpoint at `:340` | Staff preview, then confirm, with a session code | Session code | A real clinic write through a separate HTTP client. The commit **exports the store again** (`:276`), so it can submit rows the preview did not show. The server re-runs the dry run and inserts new cases and replaces changed ones at the **current** server version (`sync-backend/src/routes/imports.ts:225-231`, `sync-backend/src/services/iphoneBackupImportService.ts:644-662`). The dry run also persists session status and an audit event. |

`refreshFromServerOnly` (`WebCDLSyncManualActionRunner.swift:352-381`) reaches W7, W8 and W9 through `:370`.

Phone-side device-record deletions never reach the server: every push encodes `deletedAt` as null
(`WebCDLDeviceRecordPushService.swift:302`, `:398`, `:601`).

Two more ways a case row disappears locally with no archive record, which W1 then turns into an archive: deleting
a patient deletes that patient's cases (`Sources/Models.swift:126`), and W4 records the archive only after the
row is already deleted and saved (`CDLCaseDetailView.swift:163-168`).

### 3.3 Other outbound requests

Not clinic records. Listed so that "the only writer is the case upsert" (6.1) is a complete statement.

| Request | Code | Effect | Changed by A0? |
|---|---|---|---|
| Google Sheets webhook | `Sources/Services/SheetsService.swift:48-78` (automatic after a save), `:80`, `:120` (manual), retries at `:176-190`; contract in `GOOGLE_SHEETS_WEBHOOK.md` | Appends a row to an external sheet | No. It has its own setting. |
| Improvement telemetry | `WebCDLSyncClient.swift:447`, `Sources/Services/ImprovementEventUploadService.swift:441` | Usage events appended to the improvement store (`sync-backend/src/routes/improvement.ts:129-150`). No clinic record is touched. | No. |
| Report and follow-up email | Mail composer | Sends mail. The follow-up save then records a case upsert (`Sources/Views/DailySummaryView.swift:1324-1326`), which is W2. | The upsert needs a ticket. |
| Clinic settings, contacts, `/v1/me`, pulls | `WebCDLSyncClient.swift:232`, `:305-327`, `:405` | Reads | No. |

### 3.4 Paths that change how the writers behave

| ID | Path | Code | Effect |
|---|---|---|---|
| C1 | Settings › Restore backup | `Sources/Views/SettingsView.swift:1224-1261` → `Sources/Services/AppBackupService.swift:166-194` → `:553-562` | Deletes and reinserts every model. Only device-record baselines are invalidated (`:67-74`, `:557`). The case ledger is untouched. Any signed-in editor can do it (`SettingsView.swift:1226`). |
| C2 | Recovery-screen restore | `StoreRecoveryService.swift:563-590`, session installed at `ClinicCaseManagerAgentApp.swift:109-123` | Setting the store aside wrote an empty case replay for every account (`StoreRecoveryService.swift:294` → `WebCDLSyncStateStore.swift:317-327`), which erases pending operations, and invalidated the sidecar with `clearAllLocalDeletions: false` (`StoreRecoveryService.swift:293`, `WebCDLSyncStateStore.swift:263-266`). Restored rows then meet an empty ledger: each one at the clinic becomes a review item (`Sources/Services/WebCDLSyncApplyPlanner.swift:163-173`); each one **not** at the clinic gets no review item, because the unseen set was built from an empty ledger (`WebCDLSyncFeed.swift:51`), and is later uploaded as new at base 0 (`WebCDLSyncChangeLedger.swift:138-190`). This path skips `session(for:)`. |
| C3 | Automatic scope recovery | `WebCDLSyncConnectionSettings.swift:848-862` → `:830-845` | Calls `resume()` (`:837`) and turns on foreground and background sync. Background refresh runs it, and review recovery, before its pause check (`WebCDLSyncBackgroundRefreshScheduler.swift:171-173`, pause at `:306`). **IP-16.6**. |
| C4 | Replay paging | `Sources/Services/WebCDLSyncPullApplyWorkflow.swift:20`, `:152`, `:180-186` | Stops after 10 pages and leaves a continuation item (`:185`). Foreground runners skip while any review item exists (`WebCDLSyncForegroundAutoRunner.swift:114-121`, `WebCDLSyncForegroundRefreshScheduler.swift:113-116`). |
| C5 | Same-run push after a replay | `WebCDLSyncPullApplyWorkflow.swift:113-118`, `WebCDLSyncTwoWayWorkflow.swift:160-161`, `:191-195` | A run that meets a new epoch on a pull with no cursor starts and can finish the replay in that run, then continues into the push phase. |
| C6 | One review blocks every push | `WebCDLSyncTwoWayWorkflow.swift:153-157`, `:162-177`; `WebCDLSyncCoordinator.swift:165-187`; `WebCDLSyncManualActionRunner.swift:233-262`; C4's two guards | Any case in review stops uploads for every other case. Rows held during a replay survive automatic resolution by design (`WebCDLSyncConflictResolutionService.swift:238-241`), so the block can last indefinitely. |
| C7 | Case changes with no tracker call | Walk-over batch (`Sources/Services/CDLWalkoverBatchService.swift:200-257`, from `Sources/Views/CDLWalkoverBatchSheet.swift:376`); automatic case maintenance (`CDLCasesView.swift:480-517`, `Sources/Services/CDLCaseTypeRepairService.swift:15-60`); repair from stored evidence (`DailySummaryView.swift:1120`) | These change synced fields and reach the clinic only through W2's inference. Maintenance also sets `updatedAt` to now on rows it repairs, so a restored row can look newer than the clinic copy. Not in the round 1 design or review. |
| C8 | Several clients per run | `WebCDLSyncManualActionRunner.swift:215-225` and `:294` (tracked retry: one client for review recovery, a second for the retry); `WebCDLSyncPendingReviewRecovery.swift:77-87` (its own client); `WebCDLSyncConnectionSettings.swift:771-778` | "One client per run" is false. A replay done inside review recovery (`WebCDLSyncPendingReviewRecovery.swift:136-139`) is invisible to the retry that follows. `WebCDLSyncClient` is constructed at seven sites in all (6.4). |
| C9 | Ledger written from a stale copy | `WebCDLSyncCoordinator.swift:148`, `:193`, `:231-263`; `:313`, `:405`, `:443-475` | The coordinator loads the ledger, awaits the push, then saves that same copy. Anything the tracker wrote during the request is overwritten. Harmless today only because W2 re-infers it (section 15, note 1). |
| C10 | Settings saved from cached values | `WebCDLSyncConnectionSettings.swift:674-677`, `:699`, called from `:832` | `saveSettings()` writes the object's cached pause flag and sync switches. Automatic sign-in recovery calls it. |

### 3.5 Audit findings checked against `36f1a7e9`

| # | Finding | Result | Where |
|---|---|---|---|
| IP-16.1 | Restore keeps the case ledger | Confirmed | C1, W2, W1 |
| IP-16.2 | Tracked retry resends archives without checking the row | Confirmed | W3 |
| IP-16.3 | Raw-enum fallback regresses device records | Confirmed | `Sources/Models.swift:62-63`, `:219-220`; the projection uses those accessors (`WebCDLDeviceRecordPushService.swift:695`, `:758`) |
| IP-16.4 | Auto-resolver picks the phone's copy by `updatedAt` | Confirmed | W5 |
| IP-16.5 | Use iPhone Version can archive | Confirmed | W6 |
| IP-16.6 | Scope recovery re-enables uploads before the pause check | Confirmed for background refresh | C3 |
| IP-16.7 | Sign-in uploads the dashboard with no completeness check | Confirmed | W9 |
| IP-16.8 | `resolutionRequests` vs `requests` | Confirmed | W7 |
| IP-16.9a | Closed rejection enum cannot decode `bulk_archive_held` | Confirmed, not reachable yet | `WebCDLDeviceRecordPushService.swift:51-54`, `:86-100` |
| IP-16.9b | Device-record 5xx needs unconfirmed-state handling | Mostly present | `WebCDLDeviceRecordPushService.swift:1012-1017`, `:1038-1043` |

---

## 4. What failed before

**Parked tag `ip13-full-879ff5e4`** (59 files, +2,879/−555):

- Archive intents required a feed epoch. Production sends none, so no archive could ever be sent.
- Store identity was a new SwiftData model: a schema change, and an "adoption" protocol with seven inputs.
- The hold was a predicate checked at about fifteen call sites. Each review round found another site.

**Parked tag `ip13a-refill-0836fa05`** (35 files, +1,130/−150):

- A page budget threw `invalidResponse` when it ran out, so a long refill was recorded as a failure.
- The foreground runner special-cased exactly `[.additionalPullPage()]`; one more review item stalled it again.

**Round 1 of this design** fixed those and made a different mistake: it treated store identity as the safety
mechanism. The review showed three ways that fails.

1. The decision to bind used the count heuristic (review finding 1): 100 known, 99 restored, bound, damage.
2. An older copy of the same database has the same identity (finding 2).
3. The first slice held uploads but could not release them (finding 4) or keep a replay moving (finding 5), so
   it was not shippable alone, while being described as "ship first".

**Round 2 of this design** moved to "containment first" and gave every upload its own evidence. That was the
right direction and still too much. Its Release A kept all twelve writers and tried to prove intent for each.
The review found a gap in each proof (section 15):

1. A delete recorded the ledger's version, not the revision staff were looking at, and the older backend could
   archive a newer revision even from a correct request.
2. The import upload confirmed one export and committed another; the dashboard upload replaced a clinic-wide row.
3. An unsent edit could be erased by a kill between two saves, by automatic Use Web, by an acknowledgement
   written from a stale copy, and by every restore, reset and disconnect.
4. Removing the run-wide stops missed three of them and let a run save over a review it was routing around.

**Lessons carried into round 3**

1. Identity must exist in stores made by any shipped build, with no schema change. (Kept, Release B.)
2. Safety must not depend on identity. An upload needs its own evidence. (Kept.)
3. Enforcement happens in one place below all call sites, on each change, not on the run. (Kept.)
4. Nothing the production backend lacks may be required. (Kept.)
5. A hold is never an error, never wipes pending intent, and always has a way out. (Kept.)
6. A slice is a review unit. A release unit is what reaches a phone. (Kept.)
7. **What is not sent needs no proof.** If the web desk can do it, the first release does not send it. (New.)
8. **Evidence must name the exact thing it covers**: the clinic version and copy before, the bytes after, checked
   at the last moment. "An edit happened" is not evidence. (New.)
9. **Do not change liveness and safety in the same release.** A0 keeps every stop build 677 has. (New.)

---

## 5. Invariants

Safety. Release A0 establishes S1–S9 with no store identity. Release B adds S10 and S11.

- **S1 No archive from the phone.** A0 and B builds contain no code path that sends an archive, delete or
  unarchive. Absence is never turned into an action, and neither is a staff delete. Release C re-enables archives
  only on a backend whose archive transition is atomic (7.2).
- **S2 One writer.** The case upsert is the only request that changes clinic records. Every other writer in 3.2
  is off at compile time.
- **S3 Only ticketed upserts.** An upsert is sent only for a row with a valid edit ticket (6.2). A fingerprint
  difference alone sends nothing. A change made by automatic maintenance, repair, restore or rollback has no
  ticket.
- **S4 Exact base, exact bytes.** The request names the clinic version the ticket was written on, and the
  projection in the request equals the result staff saved. Both are rechecked after the access token is in hand,
  against the ledger and the live row, with no suspension before the bytes are handed to the transport.
- **S5 The phone never wins.** No automatic path and, in A0, no tap chooses the phone's copy in a conflict.
  Timestamps never authorise an upload.
- **S6 Pause is staff-owned.** No automatic path clears pause or switches sync on. Pause is read at dispatch.
- **S7 Scope.** A request is sent only if the backend and account now are the ones the ticket was written under.
- **S8 Held is not uncertain.** A request the phone decided not to send leaves no attempt mark, retry mark,
  failure count or "unconfirmed" state behind.
- **S9 Evidence is never erased.** Restore, set-aside, the launch replay, disconnect and "Use Web Version" copy an
  unsent staff edit to the intent journal before they remove or replace it. An acknowledgement consumes only the
  revision it acknowledges.
- **S10 Verified ledger (B).** A ledger is bound only after a reconcile pass compared it with the clinic feed.
  Missing, corrupt and unreadable inputs count as not verified.
- **S11 Complete before published (C).** The dashboard is sent only from a bound ledger with no replay pending,
  to a per-device row.

Liveness.

- **L1** A staff edit to a case that equals the clinic copy uploads at the next run, provided no case is in
  review (A0) or whatever is in review (B).
- **L2** A held or server-refused write never increments a retry count, failure count or backoff.
- **L3** Leaving a hold needs pulls only.
- **L4 (B)** A case in review holds that case only. Other cases upload and download around it. In A0 any open
  review stops uploads from the phone, as on build 677; the status line says so with a count (6.8).
- **L5** A staff edit made at any time, including while a request is in flight, is kept and sent by a later run.
- **L6** Whatever A0 does not send stays on the phone and appears in a list that tells staff what to do (6.9).
- **L7 (B)** Every hold state has a path out that keeps the staff edits made while held.

---

## 6. Design

### Release A0: phone upload diet

A0 changes what the phone is willing to send. It does not try to decide whether the store is the right one, and
it adds no new machinery for moving around a held case.

#### 6.1 What A0 sends, and what it stops sending

**Enforcement, three layers.**

1. Compile-time constants, `WebCDLSyncPhoneWriters`: `caseUpsert = true`; `caseArchive`, `conflictPush`,
   `deviceRecords`, `dashboard`, `reviewProjection`, `resolutionCommands`, `importUpload`, `syntheticSmoke` all
   `false`. No setting, server response or sign-in path can change them. Releases B and C change a constant in a
   reviewed commit.
2. The call sites of the writers that are off are removed or return before any local state is written.
3. `WebCDLSyncClient` refuses below every call site. Each write method other than the case push throws
   `WebCDLSyncDispatchHeld(.writerOff)` before it asks for a token. The case push refuses any change that is not a
   ticketed upsert (6.4). `pushConflictResolution` (`Sources/Services/WebCDLSyncClient.swift:248-253`) is deleted.

One test, `WebCDLSyncPhoneWritersTests.testOnlyCaseUpsertLeavesThePhone`, drives every write method of the client
and the import service against a recording transport and asserts that only a ticketed upsert reaches it.

**Writer by writer.**

| Writer | A0 | What staff lose on the phone | Do instead |
|---|---|---|---|
| W1 Archive inferred from a missing row | Removed. The scan (`Sources/Services/WebCDLSyncChangeLedger.swift:193-237`) creates no archive entry. | Nothing. | — |
| W4 Staff delete | Off. The delete button (`Sources/Views/CDLCaseDetailView.swift:107-118`, `:150-172`; `Sources/Views/CDLCasesView.swift:549-564`) shows "To remove this case, archive it from the web desk. It leaves this iPhone at the next sync." `recordArchive` is deleted from the tracker, so no caller can exist. | Deleting a synced case from the phone. | Web desk, admin: archive the case (`DELETE /v1/cdl-cases/:id`, `sync-backend/src/routes/cdlCases.ts:119`). The next sync removes it from the phone, or shows one "Archived at the clinic" review if the phone holds notes or photos the clinic does not (`Sources/Services/WebCDLSyncLocalApplyService.swift:127-146`). |
| W3 Archives queued by older builds | Never sent, whatever the count. The tracked-retry archive branch (`WebCDLSyncChangeLedger.swift:484-511`) emits nothing. The entries stay in the ledger and appear read-only in the list of 6.9. | Nothing that was safe. | Repeat the archive on the web desk if it was wanted. If not, do nothing. |
| W2 Case upsert | **On**, for ticketed rows only (6.2–6.5). | Edits with no ticket are not sent: edits queued by an older build, edits made while signed out, edits to a restored case (6.7). | Sync build 677 until nothing is pending before installing A0 (7.4, rule 8). Otherwise repeat the change on the web desk; the list of 6.9 names each case. |
| W5 Automatic conflict resolution | Download side only: "Use Web" or nothing. Never "Use iPhone". Never "Use Web" on a row with an unsent staff edit (6.6). | A conflict where the phone's copy is newer no longer resolves by itself. | One tap per case: "Use Web Version", after repeating the phone's change on the web desk if it is still wanted. |
| W6 Use iPhone Version | Off. The button is replaced by "To keep this iPhone's change, make it on the web desk, then choose Use Web Version." Both archive conditions (`Sources/Services/WebCDLSyncConflictResolutionService.swift:618-627`) are deleted. | Resolving a conflict in the phone's favour. | As the text says. The review screen shows the phone's values. Returns in Release B bound to the revision staff reviewed (6.18). |
| W7 Web resolution commands | Off. The call (`Sources/Services/WebCDLSyncManualActionRunner.swift:451-462`) is removed. The decoder key stays wrong on purpose. | Nothing: dormant today. | Resolve on the phone. |
| W8 Patient, task and equipment uploads | Off. The call (`WebCDLSyncManualActionRunner.swift:437-449`) is removed, so no `.unconfirmedBatch` is ever written. | Phone edits to patients, tasks and equipment do not reach the clinic. Nothing changes today if production does not advertise the push marker (open question 7). | Edit them on the web desk. Release C. |
| W9 Dashboard snapshot | Off after sync (`WebCDLSyncManualActionRunner.swift:174`, `:335`, `:370`, `:431-436`) and at sign-in (`Sources/Views/WebCDLSyncSettingsView.swift:1101-1121`). | The web desk's iPhone dashboard panel stops updating. It keeps its last snapshot and capture time. | The web desk's own case lists and counts. Release C. |
| W10 Review projection and command acknowledgement | Off (`Sources/Services/WebCDLDeviceRecordPushService.swift:1115-1129`, `WebCDLSyncClient.swift:329-341`, `:363-374`). | The web desk no longer lists the phone's open reviews. | Resolve reviews on the phone. Release C. |
| W11 Synthetic smoke push | Off in production builds. | An engineering check. | Run it on a simulator against synthetic staging. |
| W12 Backup upload to a web import session | Off: neither `dry-run-upload` nor `commit-upload` is sent (`Sources/Services/WebImportSessionUploadService.swift:230-242`, `:269-300`). The screen says "Export a backup here, then import the file from the web desk." | Uploading a backup straight from the phone. | Settings › Export backup (local, unchanged), then an admin imports the file on the web desk (`POST /v1/imports/iphone-backup/dry-run` and `/commit`, `sync-backend/src/routes/imports.ts:123-160`; the web client calls them, `web/src/api/client.ts`). Or wait for Release C. |

**Not clinic records, unchanged.** Improvement telemetry appends usage events to its own store
(`sync-backend/src/routes/improvement.ts:129-150`, `store.appendEvents`) and touches no case, patient, task or
equipment row, so it stays on. Google Sheets posting keeps its own switch (3.3).

**Local deletion.** A0 adds no "hide" flag. The rule is:

- A case the clinic has been sent or has sent (the active ledger has a baseline version for it, or a push was
  ever attempted for it) cannot be deleted on the phone.
- A case that has never left the phone (no baseline, no attempt), and any case on a phone with no Web Sync
  account, can be deleted locally as today. Its ticket, if it has one, is removed in the same action.
- Deleting a patient deletes that patient's cases with no archive record (`Sources/Models.swift:126`). In A0 a
  patient with any case of the first kind cannot be deleted on the phone; the message is the same.

So no ordinary action in A0 removes a tracked row, and nothing a staff member does can make a tracked case
"missing".

**Automatic maintenance (review 2, high 6).** Case maintenance (`CDLCasesView.swift:480-517`), invalid-type
repair (`Sources/Services/CDLCaseTypeRepairService.swift:15-60`) and repair from stored photo evidence (`:63-100`,
called at `Sources/Views/DailySummaryView.swift:1120`) change case type, product, status normalisation and the
review flag with no staff action. In A0:

- they write no ticket, so nothing they change is ever sent;
- while a Web Sync account is connected they skip every case that has a clinic baseline or a ticket. Otherwise a
  maintenance change would make the row differ from the clinic copy, and the next real staff edit to it could not
  get a ticket.

Staff lose the automatic tidy-up on synced cases. A staff save still applies the review flag as part of that
save, and that is ticketed.

#### 6.2 The edit ticket (S3; review 2, high 5, 6, 7a)

**Why row-level evidence is not enough.** The wire format sends the whole record, and every empty optional field
as an explicit null (`Sources/Services/WebCDLSyncModels.swift:723-741`). A rule that only asks "did staff edit
this row?" would send a restored blank along with a real edit. The ticket therefore records what the row was
before the edit and what it was after.

**Ticket.** An optional field on the ledger entry (`WebCDLSyncChangeLedgerEntry`,
`WebCDLSyncChangeLedger.swift:4-82`):

| Field | Meaning |
|---|---|
| `revision` | 1, 2, 3 … Each staff save of the case adds one. |
| `baseSyncVersion` | The clinic version the chain of edits started on. 0 for a case created on this phone. |
| `baseFingerprint` | The fingerprint of the clinic copy at that version (the ledger baseline). Absent only for a created case. |
| `savedFingerprint` | The projection fingerprint of the row as staff last saved it, confirmed after the store save. |
| `intendedFingerprint` | The same for a save that is in progress. Present only between the ticket write and its confirmation. |
| `backend`, `account` | The exact scope strings the ledger is keyed by (`Sources/Services/WebCDLSyncStateStore.swift:353-355`). |
| `feedEpoch` | The ledger's feed epoch when written. |
| `recordedAt`, `actorId` | When and who. |

An older build decodes ledger entries key by key and re-encodes only the keys it knows
(`WebCDLSyncChangeLedger.swift:52-81`), so its first ledger save removes every ticket. That is the wanted result:
after an older build ran, nothing is ticketed.

The ledger also records `ticketsSince`, the time a ticket-aware build first saved it (set again if an older build
dropped it). A0 does not read it. Release B's reconcile uses it as a reference time (6.14).

**One entry point.** The two after-the-fact calls `recordUpsert(row:)` and `recordUpserts(rows:…)`
(`Sources/Services/WebCDLSyncChangeTracker.swift:37-146`) are replaced by one closure-based call. The base type
can only be made by `captureBase`, so a call site that skips it does not compile.

```swift
let base = WebCDLSyncChangeTracker.captureBase(of: [row])   // when the form, sheet or action shows the row
…
try WebCDLSyncChangeTracker.staffEdit([row], base: base, kind: .edited,
    mutate: { applyDraft(to: row) },
    commit: { try modelContext.save() })
```

`staffEdit` runs on the main actor with no suspension:

1. **Still what staff saw.** Each row's fingerprint now must equal the one in `base`. If a pull changed the row
   while the form was open, it throws `rowChangedSinceDisplayed` and mutates nothing. The call site says "This
   case changed while you were editing. Check the new values and re-enter your change." Today the form's stale
   draft would overwrite the pulled values and then the clinic (`CDLCaseDetailView.swift:126-128`).
2. `mutate()`.
3. Compute each row's new fingerprint. An encoding failure yields no fingerprint: today the helper hashes empty
   data instead (`WebCDLSyncStateStore.swift:367-368`), which would make two unencodable rows "equal". A0 adds
   `fingerprintOrNil`; nil never equals anything.
4. Decide the ticket for each row (below) and **save the ledger**, with `intendedFingerprint` set. The entry also
   gets `pendingOperation = .upsert`, as today, so the existing review guards keep working.
5. `commit()`. If it throws, the entries of these rows are put back as they were and the error is rethrown, as
   `recordUpserts` does today (`WebCDLSyncChangeTracker.swift:138-143`).
6. Confirm: `savedFingerprint = intendedFingerprint`, clear `intendedFingerprint`, save the ledger, post
   `webCDLSyncLocalChangeRecorded`.

**Which rows get a ticket.** Exactly one of these must hold at step 4:

| Case | Condition | Ticket |
|---|---|---|
| Created | `kind == .created`, the row was inserted in this action, and the ledger has no version, fingerprint or entry for its ID | revision 1, base version 0, no base fingerprint |
| First edit | The fingerprint in `base` equals the ledger's baseline fingerprint for the case; the case is not marked as restored (6.7), not in review, and the ledger is not in a replay | revision 1, base = the ledger's version and fingerprint |
| Further edit | The entry has a ticket with no `intendedFingerprint` left over, and the fingerprint in `base` equals its `savedFingerprint` | same base, revision + 1 |

Otherwise the row gets **no ticket**, and an existing ticket for it is removed after being copied to the intent
journal (6.7). The edit is saved on the phone and listed as "Changed on this iPhone, not sent" with the reason.
A forgotten or wrong call site therefore fails closed.

**Kill points (review 2, high 7a).** Today the process can die after SQLite has the edit and before
`recordUpsert` runs (`CDLCaseDetailView.swift:126-128`, `WebCDLSyncChangeTracker.swift:53-79`). With the ticket
written ahead of the store save:

| Process dies | Ledger | Store | Next launch |
|---|---|---|---|
| Before step 4 | No change | No change | Nothing happened. |
| Between 4 and 5 | Ticket with `intendedFingerprint` | Old row | The row equals neither result. First edit: the row equals the baseline, the ticket is dropped, staff see the old values. Further edit: the row still equals `savedFingerprint`, so the earlier revision is sent and the unfinished one is dropped. |
| Between 5 and 6 | Ticket with `intendedFingerprint` | New row | The row equals `intendedFingerprint`: the planner confirms the ticket and sends it. |
| After 6 | Confirmed ticket | New row | Sent. |

**Call sites.** All thirteen tracker calls move to `staffEdit`, each with its own base:

- case detail Save and Receive (`CDLCaseDetailView.swift:128`, `:447`);
- list actions and new cases (`CDLCasesView.swift:892`, `:1390`, `:2116`, `:2212`, `:3815`); `:1390` and `:2212`
  are `kind: .created`;
- follow-up from the daily summary (`DailySummaryView.swift:1326`);
- doctor reassignment (`Sources/Services/DoctorCaseReassignmentService.swift:109`), one ticket per case;
- **walk-over batch** (`Sources/Services/CDLWalkoverBatchService.swift:200-257`, from
  `Sources/Views/CDLWalkoverBatchSheet.swift:376`), which has no tracker call today. It is a staff action on the
  rows staff selected: the base is captured for each selected row when the sheet lists it, and each row is
  checked and ticketed by itself. A row that fails the "still what staff saw" check stops the batch before any
  row is changed.

A test enumerates every save of a synced `CDLCaseLog` field and fails if one is outside `staffEdit`, the pull
apply, or the maintenance paths that A0 restricts (6.1).

**Example, fictional data.**

| Step | Phone row `SYN-0377` | Ledger | Sent |
|---|---|---|---|
| Synced on Tuesday | status "received", return date 12 Dec | baseline version 7 | — |
| Wednesday: an old copy of the database is in place | status "sent", return date blank | unchanged | Nothing: no ticket. |
| Staff then set priority "rush" | as above plus priority | no ticket: the row before the edit was not the clinic copy | Nothing. Listed as not sent. |
| Instead: no old copy; staff clear the return date | status "received", return date blank | ticket: revision 1, base version 7 | One upsert at base 7 with the blank. Correct. |

#### 6.3 Planning: only ticketed rows

Both planners (`WebCDLSyncChangeLedger.swift:98-248`, `:384-524`) emit an upsert for a row only when:

- its entry has a ticket, the entry is not conflicted or rejected, and the case is not marked as restored;
- the row's fingerprint equals `savedFingerprint`, or equals `intendedFingerprint`, in which case the planner
  confirms the ticket first (kill point 5–6 above);
- the ledger's version and baseline fingerprint for the case equal the ticket's base (both absent for a created
  case).

The request's `baseSyncVersion` is the ticket's. Today the ordinary planner takes the ledger's current version
(`:138-143`, `:186`) and tracked retry takes `lastKnownServerSyncVersion`, which conflict handling overwrites
(`:440-442`, `:561`). In A0 both read one field.

What the planner no longer does:

- it does not turn a fingerprint difference into a pending upsert (`:174-175`);
- it does not infer or emit an archive (`:193-237`, `:484-511`);
- it does not send an entry that an older build queued. `pendingOperation == .upsert` with no ticket is listed
  (6.9) and left alone. The validation-repair requeue (`:250-308`) can no longer cause a push by itself.

Nothing here is stored as a "hold". Whether a row is sendable is computed from the row, the baseline and the
ticket each time, so there is no hold state to become stale or to be dropped by an older build.

#### 6.4 The dispatch check (S4, S7; review 2, high 5)

Today the request body is built first and the authorisation closure runs after a suspension
(`WebCDLSyncClient.swift:259-263`), so a request can carry the first edit after a second edit has passed the
check. A0 reverses the order in `sendPush`:

1. **Token.** `await authTokenProvider()`. This is the step that can suspend or rotate.
2. **Check, encode, mark.** On the main actor, with no suspension inside:
   - `receipt = try pushAuthorizer.authorize(request)` (the checks below);
   - encode the body from that same request value;
   - call `willSend(receipt)`: the coordinator writes `lastAttemptedAt` and saves. Today it writes that before
     the request exists (`Sources/Services/WebCDLSyncCoordinator.swift:188-191`, `:401-403`), which is how a held
     request leaves an attempt behind.
3. **Send** those bytes.

`WebCDLSyncPushAuthorizer` is a required initialiser argument of `WebCDLSyncClient` with no default, so the
compiler finds every construction site. There are seven at `36f1a7e9`, not the three round 2 listed:
`WebCDLSyncManualActionRunner.swift:46`, `WebCDLSyncPendingReviewRecovery.swift:77`,
`WebCDLSyncConnectionSettings.swift:450`, `:772`, `:815`, `ImprovementConfigurationService.swift:169` and
`ImprovementEventUploadService.swift:215`. The four that never push pass `.refuseAll`.

**The checks.** `authorize` loads the ledger fresh and fetches each live row. Every change in the request must
pass all of them. If one fails, the whole request is held and the next run plans again.

| # | Check | Held reason |
|---|---|---|
| 1 | The change is an upsert with a case record. No archive can pass. | `writerOff` |
| 2 | The envelope's `deletedAt` is null. The older backend carries a non-null value through an upsert (`normalizeIncomingEnvelope` and `persistUpdatedCase` at `14a38ab7`); `main` forces null. | `notAnUpsert` |
| 3 | Sync is not paused, read from settings now, not from the runner's copy (`WebCDLSyncManualActionRunner.swift:83`). | `paused` |
| 4 | The backend and account in settings now equal the request's and the ticket's. | `scopeChanged` |
| 5 | The ledger is not in a replay; the case is not in review, not conflicted, not rejected, not marked as restored. | `caseHeld` |
| 6 | The entry has a confirmed ticket. | `noTicket` |
| 7 | `change.baseSyncVersion` equals the ticket's base version and the ledger's current version for the case, and the ledger's baseline fingerprint equals the ticket's. For a created case the version is 0 and the ledger has no version or fingerprint for it. If the ledger's feed epoch differs from the ticket's, this same equality is what is required: a completed replay re-confirmed that exact copy. This matters at the bundle deploy, when the phone meets its first epoch (7.2). | `baseMoved` |
| 8 | The fingerprint of the record **in the request** equals `savedFingerprint`. | `changedSincePlanned` |
| 9 | The fingerprint of the **live row** equals `savedFingerprint`. | `changedSincePlanned` |

Checks 8 and 9 are the "exact outgoing projection" recheck. An edit made between planning and dispatch changes
the ticket and the row, so the old body fails check 8. A change with no ticket made in that window (a pull, a
maintenance pass on an older build's leftovers) fails check 9. The fingerprint is a 64-bit hash of the encoded
record (`WebCDLSyncStateStore.swift:366-376`); it guards against accidents, not an adversary, which matches the
threat.

The receipt lists, per change, the case ID, ticket revision, fingerprint and base version. The acknowledgement
merge needs it (6.5).

**Why the server check is then enough.** For an upsert both backends compare the phone's base with the record
they re-read inside the write: `updateCase` re-reads and calls `assertFreshBase` with the phone's base, then saves
with `expectedSyncVersion` (`sync-backend/src/services/cdlCaseService.ts` at `14a38ab7`, lines 164-173, 247-268;
the same on `main`). So a web edit that lands between the phone's check and the write produces a conflict on
either backend. The archive path on the older backend does not have this property (7.2), which is one more reason
A0 sends no archive.

The phone also sends `X-CCM-Client-Build: <build number>` on every request, for BE-31a (7.2).

#### 6.5 Acknowledgement merge and outcomes (S8, S9; review 2, high 7c; review 1, finding 12)

**The fault.** `syncNow` loads the ledger, awaits the push, then mutates and saves that same in-memory copy
(`WebCDLSyncCoordinator.swift:148`, `:193`, `:231-263`); `syncTrackedPendingChanges` does the same (`:313`,
`:405`, `:443-475`). A tracker write made during the request is overwritten. For the pushed case the baseline
becomes the fingerprint that was sent and the operation is cleared, although the row has moved on. Today the
planner's inference re-queues the row at the next scan. Under a ticket rule it would be lost, and so would an edit
to an unrelated case made during the request.

**The merge.** After the response, in both functions:

1. Load the ledger again. Apply the response to that fresh copy.
2. For each accepted change, using the receipt:
   - baseline version := the server's `syncVersion`; baseline fingerprint := the fingerprint of the **record the
     server returned** (`accepted.caseRecord`), as the pull path already does
     (`WebCDLSyncLocalApplyService.swift:217`), not the fingerprint that was sent
     (`WebCDLSyncCoordinator.swift:247-249`). If the server returned no record, the baseline has no fingerprint
     until a pull supplies one;
   - if the entry's ticket still has the receipt's revision and fingerprint, the ticket is consumed and
     `pendingOperation` cleared;
   - if the ticket has a later revision (staff saved again during the request), it is kept and re-based: base
     version := the accepted version, base fingerprint := the fingerprint sent, provided the server's record has
     that fingerprint. If it does not, the ticket is journalled and removed (the row then shows as not sent).
3. Entries of cases that were not in the request are not touched.
4. Conflicts and rejections mark the fresh entry as today (`WebCDLSyncChangeLedger.swift:556-590`) and keep its
   ticket. Review items from the response are added to the fresh `pendingItems`, not written over it (`:232`,
   `:289`, `:444`).

**Three outcomes.**

| Outcome | When | Handling |
|---|---|---|
| Not sent | The dispatch check held it | `WebCDLSyncDispatchHeld(reason)`. No attempt mark, retry count, failure count or backoff: `recordRetryFailure` (`WebCDLSyncManualActionRunner.swift:569-591`) and the foreground runner (`Sources/Services/WebCDLSyncForegroundAutoRunner.swift:150-155`) skip it. The run reports "downloaded only" with the reason. |
| Refused by the server before any write | HTTP 503 with `{"error":"writes_paused"}` (`sync-backend/src/app.ts:132-138`), `client_build_unsupported` or `account_writes_frozen` (7.2) | New `WebCDLSyncError.serverWritesPaused(code)`; today it is the generic `serverUnavailable` (`WebCDLSyncClient.swift:612-613`). Handled as "not sent", plus a status line: "The clinic server is not accepting changes from this iPhone." Tickets stay. Pulls continue. |
| Uncertain | The request left and the reply was lost, a 5xx without one of those bodies, or an undecodable body | Today's retry bookkeeping. The ticket stays. A retry of the same revision is answered "unchanged" by the server's same-payload rule; a retry after a further edit is answered with a conflict if the first request did land, and that case goes to review. |

#### 6.6 Conflict resolution in A0 (S5; review 1, findings 10, 11; review 2, high 7b)

- **Automatic resolution** returns Use Web or nothing. Every branch that returns Use iPhone
  (`WebCDLSyncConflictResolutionService.swift:1060`, `:1089`, `:1129`, `:1155`) returns nothing instead, so the
  validation-repair retry no longer pushes.
- **Automatic Use Web skips a ticketed row.** Today a later clinic timestamp discards a genuine unsent edit
  (`:1043-1048`, `:1131-1132`). In A0 a row whose entry has a ticket is left for a person. Round 2 placed this in
  Release B; it is in A0.
- **Manual Use Web** is unchanged, except that on a ticketed row the ticket and the row's values are copied to
  the intent journal first (6.7).
- **Manual Use iPhone** is off (6.1). A validation rejection of a ticketed edit is therefore resolved by Use Web
  after correcting the case on the web desk.
- **Web commands (W7)** stay dormant on purpose. The command model cannot be made safe on the phone: requests
  are listed globally and keyed by case ID (`sync-backend/src/db/postgres.ts:2055-2063`), so an old choice can be
  applied to a newer conflict on another phone (`Sources/Services/WebCDLSyncResolutionCommandService.swift:71-74`,
  `:119-121`). BE-31c pins the server side (7.2).

Everything else in review handling is as on build 677, including the targeted pulls it uses.

#### 6.7 Evidence is never erased (S9; review 2, high 8; review 1, finding 9)

**Intent journal.** One file per backend and account, `Application Support/SyncIntentJournal/<ledger key>.json`,
outside the store's companion names (`Sources/Services/StoreRecoveryService.swift:865-871`) so it does not move
with a store that is set aside, with the store's file protection. Append-only. An entry holds:

- the case ID, the kind (staff edit, edit queued by an older build, archive queued by an older build), the
  ticket if there was one, the clinic version it referred to, when and who;
- the **synced field values of the row at that moment**, when the row can be read;
- the cause: Settings restore, recovery restore, set-aside, launch replay, disconnect, Use Web, lost chain.

The same case, kind and fingerprint is written once, so a repeat after a failed step is harmless. A0 never sends
anything from the journal. It is shown read-only (6.9) to the account it belongs to, and is kept for 30 days
after that account disconnects, then removed only by an explicit admin action (section 14, answer 7). Release B
turns its entries into decisions (6.13, 6.18).

**Where it is written.** Always before the step that removes or replaces the evidence.

| Event | Today | A0 |
|---|---|---|
| Settings › Restore backup | Rows are deleted and reinserted; the case ledger is untouched (`Sources/Services/AppBackupService.swift:553-562`, `:610-640`). Any signed-in editor can do it (`Sources/Views/SettingsView.swift:1224-1261`). | Below. |
| Recovery-screen restore | Runs the same `restoreBackup` with injected operations (`StoreRecoveryService.swift:563-590`). | The same hook, through the same injected operations. |
| Set-aside | Writes an empty replay ledger for **every** account (`StoreRecoveryService.swift:293-294` → `WebCDLSyncStateStore.swift:317-327`), erasing every pending operation. | `rebaselineCasesAfterStoreRecovery` journals each account's tickets and queued operations before it writes the empty ledger. Row values are not available here; the entry says so. |
| Launch replay | The same reset when the store opens empty or mostly empty (`StoreRecoveryService.swift:599-620`). | The same function, so the same journal write. Rows that still exist supply their values. |
| Disconnect | Clears every scope's ledger (`WebCDLSyncConnectionSettings.swift:1060-1071`, `WebCDLSyncStateStore.swift:343-351`). | Journals each scope before `clear()`, with row values. |
| Use Web on a ticketed row | Replaces the row. | Journal first. |
| An older build runs | Its first ledger save drops the tickets. | Cannot be journalled: the older build does not know how. The edits are still in the rows and are listed from the rows as "Changed on this iPhone, not sent". |

Journalling inside `rebaselineCasesAfterStoreRecovery` covers set-aside and the launch replay in one place and
covers inactive accounts, because that function already loops over every saved account key.

**Settings › Restore backup in A0** (decision 10):

1. A verified admin only while a Web Sync account is connected. A typed confirmation of the number of cases the
   restore replaces. The screen states: "After a restore this iPhone does not upload changes to restored cases
   until it has been checked against the clinic. Use the web desk for those cases."
2. The restore enters the run gate (`Sources/Services/WebCDLSyncRunGate.swift:17`). It cannot overlap a sync run,
   and no run can save a ledger it loaded before the restore.
3. Before the store save, in the block that already invalidates device-record baselines first
   (`AppBackupService.swift:553-558`), for every saved account ledger:
   - journal every ticket and queued operation, with the current row values;
   - remove the tickets;
   - add every restored case ID and every ledger ID to a new ledger set, `restoredNeedsCheck`.
4. Save the store. If the save fails, SwiftData rolls back; the marks stay, which is the safe side, and the
   journal entries are harmless duplicates.

**What the mark does.** A case in `restoredNeedsCheck` gets no ticket (6.2) and fails dispatch check 5, so no
upsert is sent for it. The mark is removed in exactly the three places where the code writes the clinic copy
into the row and records that copy as the baseline: pull apply (`WebCDLSyncLocalApplyService.swift:217`) and the
two Use Web paths (`WebCDLSyncConflictResolutionService.swift:1181`, `:1197`). Release B's reconcile removes the
rest by comparing each row with the clinic feed (6.14).

**What this means for staff.** After a Settings restore on A0:

- new cases created on the phone upload as usual;
- an edit to a restored case is saved on the phone and listed as not sent, until the clinic copy of that case has
  been applied to the row or Release B is installed;
- the phone shows the restored data. A0 does not download the differences.

That is containment, not recovery. Rule 2 in 7.4 stays: do not restore on the production phone before Release B.

A recovery-screen restore behaves on the download side as build 677 does: the ledgers were reset at set-aside,
the replay puts each restored case the clinic also has into review (`local_record_not_tracked`,
`Sources/Services/WebCDLSyncApplyPlanner.swift:163-173`), and uploads wait for those reviews (6.8). A case that
exists only in the backup has no baseline and no ticket and is never sent; round 1's finding 4 (uploaded as new
at base 0) is closed by the ticket rule.

#### 6.8 Pause, and the run-wide stops A0 keeps (S6; review 2, high 9; IP-16.6)

**Pause.**

- Dispatch check 3 reads pause at dispatch, so no ordering mistake elsewhere can send while paused.
- `approveVerifiedOIDCActor` (`WebCDLSyncConnectionSettings.swift:830-845`) takes an origin. From automatic
  recovery (`:848-862`) it restores the account, role and approval only. It does not call `resume()` (`:837`)
  and does not switch on foreground or background sync (`:839-843`). Interactive sign-in
  (`WebCDLSyncSettingsView.swift:1072`) keeps today's behaviour.
- `saveSettings()` writes the object's cached pause value and three sync switches back to UserDefaults
  (`WebCDLSyncConnectionSettings.swift:674-677`, and again at `:699`), and automatic recovery calls it (`:832`).
  A pause set through another settings instance during recovery is overwritten. In A0 `saveSettings()` persists
  identity fields only; pause and the switches are written only by their own setters (`:990-997`).
- Background refresh order (`Sources/Services/WebCDLSyncBackgroundRefreshScheduler.swift:171-173`) becomes:
  1. feature flag, background switches and **pause** (`:300-308`);
  2. scope recovery;
  3. readiness: account, token, approval (`:309-317`);
  4. review recovery;
  5. the pending-item guard (`:319-322`).

  Round 2 moved the whole safety check ahead of scope recovery. That check includes the account and token guards,
  so an account that recovery could have restored would have exited early. The retry scheduler already has this
  order (`Sources/Services/WebCDLSyncRetryScheduler.swift:73-81`).

**Run-wide stops.** Round 2's Release A removed some of these and missed others, and the review showed that
continuing past a review reaches saves that replace pending items. A0 removes none. All eight are fail-closed.

| Stop | Code | A0 |
|---|---|---|
| Two-way workflow returns before the push if a case review remains | `Sources/Services/WebCDLSyncTwoWayWorkflow.swift:153-157`, `:162-177` | Kept |
| `syncNow` returns if the pre-push pull has anything to apply | `WebCDLSyncCoordinator.swift:165-187` | Kept |
| Tracked push returns on any pulled item | `WebCDLSyncCoordinator.swift:313-366` | Kept |
| Tracked-retry runner returns if any review item exists | `WebCDLSyncManualActionRunner.swift:233-262` | Kept |
| Retry scheduler skips while any review item exists | `WebCDLSyncRetryScheduler.swift:84-88` | Kept |
| Background safety check skips while any review item exists | `WebCDLSyncBackgroundRefreshScheduler.swift:319-322` | Kept |
| Foreground auto runner and refresh scheduler skip | `WebCDLSyncForegroundAutoRunner.swift:114-121`, `Sources/Services/WebCDLSyncForegroundRefreshScheduler.swift:113-116` | Kept |
| A replay continues at most 10 pages per run | `Sources/Services/WebCDLSyncPullApplyWorkflow.swift:20`, `:152`, `:180-186` | Kept |

The cost is stated, not hidden: **while any case is in review, the phone uploads nothing**, as on build 677. A0
makes this slightly more frequent, because a conflict where the phone is newer now waits for a tap instead of
resolving to the phone. The Web Sync status shows "Uploads are waiting: 2 cases need review", and tickets are
untouched while they wait. Per-row isolation is Release B (6.17).

#### 6.9 The "Not sent from this iPhone" list (L6)

A read-only screen in Web Sync settings, computed from rows, baselines, tickets and the journal. It has no send
action of any kind.

| Group | Source | Text |
|---|---|---|
| Waiting to upload | Confirmed tickets | "Will upload at the next sync." |
| Changed on this iPhone, not sent | Row differs from its baseline, no valid ticket | The reason (edited on an earlier version of the app; edited on a copy that did not match the clinic; restored from a backup) and "Make this change on the web desk." |
| Only on this iPhone | No baseline, no ticket | "This case has not been sent to the clinic. Enter it on the web desk." |
| Deleted here by an earlier version | Ledger entries with a queued archive | "Not archived at the clinic. To archive it, use the web desk." |
| Kept from before a restore or sign-out | Intent journal | The saved values, field by field. |
| At the clinic, not on this iPhone | Tracked, no row, no queued archive | Count only. Release B downloads them. |

Engineering Settings shows the same groups as counts, the last dispatch outcome and its reason. Counts only; no
identifiers leave the phone.

#### 6.10 What A0 does not do

- It does not detect a wrong store, and it does not repair one. After a restore, a rollback or a database swap it
  uploads nothing for the affected cases and tells staff. Release B converges.
- It does not download missing cases again, apart from the existing launch replay and server-driven replays.
- It does not let one case upload around another case's review.
- It does not protect a phone running an older build. Section 7 does.

### Release B: identity, reconcile, replay, isolation

Release B makes the phone converge by itself and lets work continue around a held case. It adds checks to the
dispatch check; none of A0's rules is relaxed when a ledger is bound. B sends no archive.

The round 2 review found Release B "ready with listed changes". The three changes are marked **B-1**, **B-2** and
**B-3** where they apply.

#### 6.11 Store identity (review 1, findings 2, 8; decision 1)

**Identity.** Two values, both required.

- `storeUUID`: the Core Data store UUID in the SQLite file's metadata, read with
  `NSPersistentStoreCoordinator.metadataForPersistentStore(ofType:at:options:)` and `NSStoreUUIDKey`. Stores made
  by every shipped build have one, so there is no schema change and build 677 can still open the store. The app
  does not use this API yet; section 10 lists what must be proved.
- `generation`: a random value in a companion file `default.store.ccm-stamp`, rewritten whenever the app replaces
  content inside the store. The file also records the `storeUUID` it belongs to. Its name matches the companion
  rule (`StoreRecoveryService.swift:865-871`), so it moves with a store that is set aside.

**States.** The identity is an enum, not a pair of optionals. Two identities are equal only if both are
`verified` and both values match. Nothing else is ever "equal".

| State | Condition | Uploads | Way out |
|---|---|---|---|
| `verified` | UUID read; companion present, well formed, names this UUID | Per binding (6.12) | — |
| `fresh` | The app created this store in this launch and it holds no cases and no device records | Per binding | Companion written at once. |
| `locked` | Protected data is unavailable (`StoreRecoveryService.swift:104`, `:133` already injects this check) or the read fails with a permission error | Held, reason `storeLocked`, no banner | Re-read on `protectedDataDidBecomeAvailable` and on the next foreground. Edits made meanwhile keep their tickets. |
| `ambiguous` | The store has rows or a ledger exists, and the companion is missing, malformed or names another UUID | Held until reconciled | A new companion is written; the ledger is not bound to it until a reconcile completes. |
| `unreadable` | Protected data is available and the UUID still cannot be read or is empty | Held, with a visible banner "Uploads are waiting for a check against the clinic" | Reconcile, then a **session binding** (6.12). The next launch reconciles again. Staff edits are kept throughout. |

**What identity cannot see.** An older copy of the same file with its own companion, or the loss of
un-checkpointed WAL transactions, keeps the identity and rolls the content back. Two defences, neither of which
is identity:

1. A0's ticket rule: a rolled-back row equals neither its baseline plus a ticket nor the ticket's result, so it
   cannot be uploaded.
2. **Content check at run start.** The planner scan already fingerprints every row. If it finds a tracked row
   that is missing, or that differs with no ticket, **and that row is not already held, in review or listed**,
   the ledger is marked `reconcileRequired(contentMismatch)` and uploads are held until a reconcile completes.
   - **B-1.** A row that is already held does not count, so a standing mismatch cannot trigger the check again.
   - The generation is rewritten at most once per launch, keyed by a launch nonce. A second new mismatch in the
     same launch leaves the rows held and reports `content_mismatch_repeated`.

**Launch diagnostics.** One counts-only log line at open: store bytes, row counts, identity state, and for each
candidate location known to `Sources/Services/EarlierStoreFinder.swift` whether a store file exists there. No
identifiers. This is the log line incident item 7.3 asked for. Engineering Settings shows the same list read-only
(section 14, answer 12).

#### 6.12 Binding, per account (review 1, findings 1, 7, 8)

**Binding.** `WebCDLSyncState` gains optional `binding { storeUUID, generation, accountKey, boundAt,
projectionSchema }`. Older builds drop the key when they save (`WebCDLSyncStateStore.swift:76-115` decodes key by
key), which is the wanted result: a ledger last written by an older build is not bound.

**When a ledger counts as bound.** Round 2 said "bound when the store is `verified` or `fresh` and every field
matches" and also gave an `unreadable` store a session binding, which that predicate excludes (review 2, status
of finding 8). The predicate is now one of two, stated separately:

- **Durable binding:** the binding exists, the open store is `verified` or `fresh`, and every field matches.
- **Session binding (B-1):** the open store is `unreadable`, a reconcile completed in this launch, and an
  in-memory record holds the identity of the live `ModelContainer` and this launch's nonce. It is never written
  to disk. It ends when the process ends or the container is replaced.

**Three load results.** `load()` returning `.empty` for both "no ledger" and "corrupt ledger"
(`WebCDLSyncStateStore.swift:164-170`) is replaced by `missing`, `corrupt` and `valid`. A corrupt ledger is copied
to `<key>.corrupt.<time>` for support, and treated as unknown history: held, then reconciled. It is never treated
as a new connection.

**When a ledger may bind without a reconcile.** Only when the store is `fresh` and the ledger is `missing`.
That is a new install. Every other combination reconciles first:

| Ledger | Store | Action |
|---|---|---|
| `missing` | `fresh` | Bind at once. First-run setup as today. |
| `missing` | has rows | Reconcile, then bind. Covers disconnect-then-connect and a second account on a used phone. |
| `valid`, no binding (first launch of Release B) | any | **Reconcile, then bind.** This replaces decision 5. The count heuristic is logged for diagnostics and decides nothing. |
| `valid`, binding matches | `verified` | Normal. |
| `valid`, binding differs | `verified` | Reconcile, then re-bind. The ledger is **not** wiped. |
| `corrupt` | any | Preserve the bytes, reconcile, bind. |
| any | `ambiguous`, `unreadable` | Reconcile; bind as described above. |
| any | `locked` | Wait. |

**Per account.** Binding and reconcile state belong to one account's ledger. A store change does not loop over
every saved account as `rebaselineCasesAfterStoreRecovery` does (`WebCDLSyncStateStore.swift:317-327`). Another
account's ledger is examined when that account next becomes active, and its completed reconcile is never reset
by someone else's.

**Late saves.** `save` compares the account key, the ledger's `binding.generation` and the reconcile target with
the values the run captured. A mismatch throws `supersededRun` and saves nothing. The pull workflow already makes
a narrower check of this kind (`WebCDLSyncPullApplyWorkflow.swift:96-102`). B-2 (6.13) moves the same comparison
ahead of the store mutation, so a rejected ledger save cannot follow a row change that already committed.

**Evidence is stamped.** From Release B a ticket carries the identity it was written on. One written on another
store or generation is not sendable; it goes to the journal and the decision list.

#### 6.13 Held journal and the apply protocol (review 1, finding 9; S9; B-2)

**Journal.** Release B extends A0's intent journal (6.7). It gains a second kind of entry:

- **pending intent** (from A0): tickets and queued operations that can no longer be sent automatically;
- **replaced values** (new): the synced and phone-only fields of a local row that a reconcile or a Use Web
  replaced with the clinic copy.

It stays one file per **backend and account**, named by the ledger key, so one account never reads another's
(**B-2**). Entries carry a stable operation ID.

**Apply protocol (B-2).** Today a page is applied as store save, then ledger save
(`WebCDLSyncLocalApplyService.swift:167-179`), then cursor save (`WebCDLSyncPullApplyWorkflow.swift:178`). The
review showed two faults: a ledger save rejected as superseded can follow a row change that already committed,
and a kill after journalling replays the entry. Every local mutation in a reconcile, a replay page or a Use Web
now runs these steps in this order:

1. **Revalidate, immediately before mutating, with no suspension after it:** the account key, the binding
   generation, the feed epoch, the reconcile target, and for each row to be changed that its fingerprint is still
   the one the plan was computed on. Any mismatch throws `supersededRun` and changes nothing.
2. **Journal** the preimage of each row to be replaced, under an operation ID derived from the target, the case
   ID and the clinic version being applied. Writing the same ID twice changes nothing.
3. Save the store.
4. Save the ledger. Everything that could reject this save was checked in step 1.
5. Save the cursor.

Each step is idempotent after a kill at any boundary: the page is fetched again, rows that already equal the
clinic copy are adopted (rule R1 in 6.14), and the journal already holds the operation ID.

**Rules.**

- Pending intent appears in the decision list with its origin: "Edited on this iPhone on 28 Nov, before the
  database was replaced." It is never sent without a tap (decision 4).
- Replaced values can be reopened from the case's review screen and re-applied as a new staff edit, which then
  has its own ticket.
- An account's journal is read only by that account. After a disconnect it stays sealed for 30 days and is then
  removed only by an explicit admin action (section 14, answer 7).

#### 6.14 Reconcile pass (review 1, findings 1, 4, 7; decisions 2, 3, 5; B-1)

A reconcile is a replay that keeps the ledger and compares, per case, the clinic feed, the local row, the
baseline and the evidence. It sends nothing.

**Target.** When it starts it stores `reconcile { identity, accountKey, startedAt, cursor, epoch, unseenIds }` in
the ledger. `unseenIds` is every local case ID, every ledger ID **and every journal ID** at that moment. Today the
set comes from the ledger alone (`Sources/Services/WebCDLSyncFeed.swift:51`), which is why backup-only rows escape.

**Inputs per case.**

| Input | Values |
|---|---|
| Clinic (C) | active at version Vc with fingerprint Fc; archived; not in the feed |
| Phone row (L) | absent; present and equal to C; present and different |
| Baseline (B) | none; version and fingerprint |
| Evidence (E) | none; a valid ticket (6.2, written on this identity); other evidence: a ticket that does not validate, an edit or archive queued by an older build, a journal entry |
| Reference time | `boundAt` if the ledger was bound before; otherwise `ticketsSince` (6.2), the time a ticket-aware build first saved this ledger; otherwise none |

**Classification (B-1).** Rules are tried in order and the first match applies. Round 2's twelve rows left
combinations undefined and one row dropped evidence. Every combination of the inputs lands in exactly one rule
below, and a test enumerates the full cross product and fails if any reaches R18.

| # | Clinic | Phone row | Evidence and baseline | Action |
|---|---|---|---|---|
| R0 | any | any | A fingerprint cannot be computed, or the ledger entry cannot be decoded | Review `unknown_lineage`. Nothing changed. |
| R1 | Active | Equal to C | any | **Adopt**: baseline := C. A ticket whose result equals the row is consumed (the clinic already has it). Other evidence is marked "already at the clinic" in the journal. A queued archive is discarded: the case is here. |
| R2 | Active | Different | Valid ticket; its base equals C (version and fingerprint); the row equals its result | Keep the edit pending. It uploads after the bind. |
| R3 | Active | Different | Valid ticket; C is not its base. Includes the same version with different content and a **lower** version than the base. | Review, manual only: `local_changes_pending`, or `clinic_version_regressed` when Vc is lower. C is stored with the review. |
| R4 | Active | Different | Other evidence | Review, manual only, excluded from automatic Use Web. Both copies kept. |
| R5 | Active | Different | No evidence; a reference time exists; the row's `updatedAt` is not later than it | **Take the clinic copy** for synced fields, by the apply protocol (6.13), so the replaced values are journalled first. Phone-only fields stay (`Sources/Services/WebCDLSyncLocalCaseMapper.swift:66-105`). |
| R6 | Active | Different | No evidence; no reference time, or the row changed after it | Review `changed_without_edit_record`. Never replaced automatically. |
| R7 | Active | Absent | No evidence | Insert. This is the refill. |
| R8 | Active | Absent | An archive queued by an older build, in the ledger or the journal | Decision list: "Bring this case back to this iPhone" or "Leave it; archive it on the web desk". Neither inserted nor archived until staff choose. |
| R9 | Active | Absent | Any other evidence (an edit whose row is gone) | Insert the clinic copy. The evidence stays in the decision list with its saved values. |
| R10 | Archived | Present | Row equals its baseline, no phone-only values, no evidence | Remove locally, as today (`WebCDLSyncLocalApplyService.swift:127-155`). |
| R11 | Archived | Present | Anything else | Review `server_archive_waiting_for_local_review`. Evidence kept. |
| R12 | Archived | Absent | any | Drop the baseline. Evidence, if any, stays in the journal marked "archived at the clinic". |
| R13 | Not in feed | Present | Baseline exists | Review `server_missing_after_rebaseline`, as today (`WebCDLSyncPullApplyWorkflow.swift:231-244`). Evidence kept. |
| R14 | Not in feed | Present | No baseline; a valid ticket for a created case | Keep pending. It uploads at base 0 after the bind. |
| R15 | Not in feed | Present | No baseline; anything else | Listed as "Only on this iPhone". Never uploaded automatically (decision 3). |
| R16 | Not in feed | Absent | No evidence | Drop the ledger entry. |
| R17 | Not in feed | Absent | Any evidence | Move the evidence to the journal if it is not there, listed as "The clinic has no record of this case". Nothing is dropped. Round 2's row 12 dropped it. |
| R18 | — | — | Anything not matched above | Review `unknown_lineage`, stored durably. Nothing changed, nothing sent. A counts-only diagnostic is recorded. |

R5 and R6 replace decision 2. Timestamps decide nothing in the phone's favour: a later timestamp can only send a
row to review, and the only automatic replacement is of a row with no sign of staff work, with its values kept.
On the first bind of a ledger that an older build maintained and A0 never did, there is no reference time, so
every differing row with no evidence goes to review (R6).

**Finishing.** On the last page, in one ledger save:

1. every ID still in `unseenIds` is classified by R13–R17;
2. the store identity and account are read again and compared with the target. If either changed, the reconcile
   restarts and nothing is bound;
3. the binding (durable or session) is written, and `restoredNeedsCheck` (6.7) is cleared for every case that
   was adopted, replaced or inserted.

Staff edits made during the pass are unaffected: a new case has a ticket and is R14; an edit to an existing case
is R2 or R3 when its page arrives. Both upload in the first run after the bind (L5).

An empty clinic feed is an ordinary case: every local row lands in R13–R15, the ledger binds, nothing is
uploaded.

#### 6.15 Replay driver (review 1, finding 5; C4; B-3)

A small type that loops pages inside one run-gate acquisition while a replay or reconcile is pending.

- Started from launch, foreground, Sync Now and the foreground refresh tick, **before** any review-item guard.
- The cursor and target are in the ledger (6.14), so it resumes after a kill, a background, or an app update.
- It stops on cancellation, on leaving the foreground, or after 500 pages. Stopping is an outcome, not an error:
  no failure count, no retry mark, progress kept (L2).
- **Repeated cursor (B-3).** Today a repeated cursor ends the loop (`WebCDLSyncPullApplyWorkflow.swift:129-132`)
  and nothing can make progress afterwards. The driver stores `replayStalled { cursor, count }`. After three
  repeats it restarts once from the first page, at most once per launch. If that also stalls it stops with the
  durable status "Download from the clinic is stalled" and a support reference. The outcome is stored, so the
  next launch does not loop.
- It sends nothing while it runs.
- Background refresh pulls at most 10 pages per wake and sends nothing.
- First-run setup's ten-attempt loop (`Sources/Services/FirstRunSetup.swift:103-118`) calls the driver.
- Home shows "Checking this iPhone against the clinic · 800 cases so far · uploads resume when this finishes".

#### 6.16 Reviews without targeted requests (review 1, finding 14; B-3)

Today a replay-held review needs a pull filtered by `stableIds`
(`WebCDLSyncConflictResolutionService.swift:791-798`), and one local-resolution path asks the single-case endpoint
whether a case exists (`:897-902`). Neither is confirmed on the production build.

From Release B a review stores the clinic copy that caused it. That gives an untargeted path, with the three
changes the review asked for:

- **Refresh before the cursor advances.** When a page contains a newer copy of a case that is in review, the
  stored copy is replaced by the newer one **in the same ledger save that advances the cursor**. Round 2 let the
  cursor advance past version 8 while the review still held version 7 (`WebCDLSyncLocalApplyService.swift:157-165`),
  so applying 7 later lost 8.
- **Compare-and-swap on apply.** Use Web applies the stored copy only if the row's fingerprint is still the one
  recorded with the review and the stored version is the latest the ledger has seen for that case. Otherwise the
  review is refreshed and shown again; nothing is applied. The apply itself follows the protocol of 6.13.
- **Bounded recovery.** If the phone cannot tell whether its stored copy is current (a lost page, a stalled
  replay), the review records `needsRefresh`, the destructive choices are disabled, and the next completed page
  for that case clears it. The state is stored, not recomputed.

Because the copy is kept and refreshed, an incremental page with a conflict can advance the cursor, as replay
pages already do (`WebCDLSyncPullApplyWorkflow.swift:166-177`).

The destructive "the clinic no longer has this case" resolution stays unavailable until an authoritative check
succeeds; the item remains in the list and loses nothing. Existing targeted paths stay for reviews created by
older builds and are covered by the compatibility tests.

#### 6.17 Per-row isolation (review 1, finding 5; review 2, high 9)

Moved here from round 2's Release A. One predicate replaces the run-wide stops that A0 keeps (6.8): a review item
with a case ID holds that case only; a continuation item is a reason to run, not to skip.

The review named the ways round 2's version failed. Each is now a requirement:

| Requirement | Detail |
|---|---|
| All eight stops change together | The table in 6.8 is the list. A test drives each entry point with one standing review and one sendable ticket and asserts the upload. |
| No save may replace review items | The saves that assign `pendingItems` wholesale (`WebCDLSyncCoordinator.swift:113`, `:184`, `:232`, `:289`, `:330`, `:395`, `:444`) become merges keyed by case ID. A run that pushes around a review leaves that review and its cursor exactly as they were. |
| Cases named in a pre-push pull are excluded, not blocking | They are left out of this push and kept for the pull apply. |
| An invalidated batch is planned again | If the dispatch check holds a request, the run ends without marks and the next run plans from fresh state (6.4). |
| Order of checks | Pause and switches, then scope recovery, then readiness (6.8). Unchanged from A0. |

#### 6.18 Decision list, and Use iPhone bound to the reviewed revision

Moved here from round 2's Release A, with the fix for review 2's critical 1 pattern ("the confirmation authorises
something staff did not see").

The decision list shows the journal entries and held rows that need a person. One case per action, with a
confirmation that names the case. No "all" button (decision 3). A verified admin or operator only
(`canResolveSyncConflicts`, `WebCDLSyncConnectionSettings.swift:368-370`).

**A send decision is a ticket.** "Send this iPhone copy to the clinic" and "Use iPhone Version" both work the
same way:

1. The screen shows the clinic copy (version Vc, from the stored review copy of 6.16 or a fresh pull) beside the
   phone copy, and lists the fields that will be blank at the clinic.
2. On confirmation the app writes a ticket whose base is **exactly the Vc and fingerprint that were displayed**
   and whose result is the row as displayed.
3. It is sent through the same dispatch check as any upsert (6.4). If the clinic moved after the screen was
   shown, the server answers with a conflict; the stored copy is refreshed and staff see the new comparison.
   Nothing is sent at a version staff did not see.

There is no archive decision in Release B.

#### 6.19 Both restore entry points, end to end (review 1, finding 4; decision 10)

**Settings › Restore backup.** A0's steps (6.7), then:

1. the generation is rewritten in the same pre-save block, so the ledger is no longer bound;
2. the replay driver starts the reconcile by itself;
3. classification (6.14). Typical result for a current backup: all R1, nothing to review;
4. bind. The next ordinary run uploads only ticketed edits.

**Recovery-screen restore.** Setting the store aside no longer writes empty ledgers
(`StoreRecoveryService.swift:293-294`): it journals pending intent, as in A0, and leaves the ledgers in place,
unbound, because the new store has a new UUID. `restoreIntoFresh` (`:563-590`) runs the same hook, and the session
it installs (`Sources/ClinicCaseManagerAgentApp.swift:122`) goes through the same identity check as a normal
launch. Steps 2–4 are identical.

Example: Monday's backup holds `SYN-0412` as "sent"; on Tuesday the web desk marks it "received"; restoring
Monday's backup on Wednesday classifies it as R5, takes the clinic copy, and keeps "sent" in the journal. Nothing
is uploaded.

#### 6.20 Account changes and older builds in between (review 1, findings 2, 7)

**Account change.** Disconnect journals pending intent before clearing (A0). The next connection, same account or
another, finds a `missing` ledger and a store with rows: reconcile, then bind. Rows the new account's feed does
not contain are R15. Account B therefore never submits account A's phone-only rows; in A0 it already cannot,
because none of them has a ticket under B's ledger. Switching account without disconnecting leaves A's ledger and
binding untouched and examines B's on its own.

**An older build ran in between.** Older builds drop the keys they do not know when they save: tickets, marks and
the binding. On return to a guarded build the ledger is unbound (reconcile) and every queued operation without a
ticket is listed. The older build's own requests while it ran are outside the phone's control:

| Build that ran | What it can send | Contained by |
|---|---|---|
| 656–667 | Everything the incident showed: unlimited inferred archives, stale upserts | BE-31a only (7.2). BE-29 bounds archives. |
| 668–677 | Up to 25 inferred archives per plan; stale upserts and nulls; automatic iPhone wins; the W6 archive; un-pause | BE-31a only. BE-29 bounds archives and makes each one atomic, not the overwrites. |
| Return to a guarded build | Nothing without a ticket | Phone (A0). |

### 6.21 Release C: features back (outline)

Not sliced here. Each item names the condition that must hold before its constant in `WebCDLSyncPhoneWriters`
changes.

| Feature | Conditions |
|---|---|
| **Phone archive** | 1. The deployed backend has `main`'s atomic archive transition, confirmed from the deployed SHA and by the interleaving test of section 12 (DA-11). On the older backend a perfect phone request can still archive a newer revision (7.2). 2. An archive needs an **authoritative baseline**: the row before the delete equals the bound ledger's baseline, or a verified ticket chain; the intent records that exact version, fingerprint and scope. 3. Both restore boundaries invalidate queued intents. 4. A stale or unprovable delete needs a fresh review of the clinic revision. 5. Admin only: `main` restricts iPhone archives to admins (`sync-backend/src/services/cdlCaseService.ts:33`). 6. A row that came back discards the intent. |
| **Backup upload to an import session (W12)** | The preview content is frozen: the bytes shown are the bytes committed, not a second export (`WebImportSessionUploadService.swift:276`). The server enforces a manifest sent with the commit: destination, actor, affected case IDs and the expected revision of each. Today the server re-runs the dry run at commit and replaces fields at whatever version is current (`sync-backend/src/services/importSessionService.ts:181-190`, `sync-backend/src/services/iphoneBackupImportService.ts:487-500`, `:644-662`). |
| **Dashboard (W9)** | A server change first: the snapshot is one clinic-wide row (`iphone_dashboard_snapshots WHERE id = true`, `sync-backend/src/db/postgres.ts:1503-1510`), so any phone replaces every other phone's counts and overdue IDs. It must be stored per device. Then S11: sent only from a bound ledger, no replay pending, first pull finished. A missing clinic state currently reads as "first pull finished" (`WebCDLSyncStateStore.swift:234-237`); it must read as not finished. |
| **Review projection (W10)** | The same completeness rule. The projection replaces the device's earlier one with a SQL `DELETE` (`postgres.ts:1988-1996`). |
| **Device records (W8)** | The sidecar bound to the same identity; tickets for patients, tasks and equipment; IP-16.3 (project the stored text, so unknown values are held, not coerced: `WebCDLDeviceRecordPushService.swift:695`, `:758`, `:913-927`); IP-16.9 (tolerant decoding, per-item outcomes); the dispatch check before `.unconfirmedBatch` is written (`:1012-1017`). Only then may the server advertise the push marker (7.2). |
| **Web commands (W7)** | A command identity that includes the device, the projection and the reviewed version; an acknowledgement that consumes exactly that command (BE-31c). |

Rough size: 1,400 to 1,800 source lines in five or six review units, plus the server work.

### 6.22 Compatibility

"Prod" is the deployed backend (said to be a Nov 25 build: no feed epoch, no BE-29). "Main" is the backend on
`main` plus the bundle of 7.2.

| Piece | Prod backend | Main backend | Phones on 656–677 |
|---|---|---|---|
| A0's only write, the ticketed upsert | Version-checked inside the write on both (6.4). Requests are a subset of today's. | Same. | Unaffected and unprotected. |
| A0 sends no archive | The older archive race cannot be reached from A0. | Same. | Keep inferring; on prod each archive can race (7.2). |
| `X-CCM-Client-Build` header | Ignored. | Read by BE-31a. | Send none: refused once the floor is set. |
| Three outcomes | The refusal codes cannot occur. | Decoded. | See a 503 as a retriable server error (7.3). |
| W7 | Not called by A0. | Same; stays dormant on every build while the server keeps the `resolutionRequests` key. | Dormant by the same accident. |
| W8 | Not called by A0 or B. | Same. The marker is not advertised until Release C. | Would start if the server advertised the marker: hence 7.2. |
| A0 review flows | As build 677: they use `stableIds` pulls and the single-case lookup. | Same. | Same. |
| Reconcile and replay driver (B) | Full pull from the first page, as build 668's refill did. | Same; the epoch is confirmed when the pass ends. | The first-epoch replay needs repeated Sync Now taps (C4). |
| Untargeted reviews (B) | No `stableIds`, no single-case lookup for new reviews. | Same. | Use the targeted paths. |
| Rollback to 677 | Store opens. 677 ignores tickets, marks and the journal and applies its own rules. | Refused by BE-31a once the floor is set. | n/a |

A0 must be tested against a fake of **each** backend from its first slice, because A0 keeps today's review flows
(section 12).

---

## 7. Server-side containment, rollout and rollback

### 7.1 Why the server must act

A build already installed keeps its behaviour for as long as it can be launched, and any of 656–677 can be put
back on a phone by installing an older IPA over a newer one. Nothing in a new phone build changes that. Three
facts shape the server work:

- The phone sends no build or version header. `WebCDLSyncClient` sets only content type, accept and
  authorisation (`WebCDLSyncClient.swift:449`, `:501`, `:514`, `:529`). The server cannot tell 663 from 677 today.
- `main`'s backend has one global lever, `WRITES_PAUSED` (`sync-backend/src/config.ts:572-576`,
  `sync-backend/src/app.ts:573-581`). It refuses every write, the web desk's included, so it is an emergency
  stop, not containment for one phone.
- **The older backend can archive a revision nobody chose, even from a correct request** (review 2, critical 2).
  At `14a38ab7` the sync service compares the phone's base with version 7
  (`sync-backend/src/services/cdlCaseSyncService.ts:506`), then calls `softDeleteCase` (`:511`), which reads the
  case again and archives whatever version is current, using that version as the expected one
  (`sync-backend/src/services/cdlCaseService.ts:176-195`). A web edit that commits version 8 in between is
  archived. `main` passes the compared version into the transition
  (`cdlCaseSyncService.ts:672-679` → `archiveCaseFromIPhone(stableId, baseSyncVersion, …)`); that change landed
  in `df97949d` on 2026-11-26, after the date production is said to have been built. The upsert path does not
  have the fault on either backend (6.4).

### 7.2 The deploy bundle

BE-29 is not deployed by itself. Deploying `main` alone would start advertising device-record push: `main`
derives the marker from a capability of the store, not from a setting
(`sync-backend/src/routes/deviceRecords.ts:130-131`, returned at `:327-330` and the two sibling lists), and an
installed phone with device push authorised starts sending as soon as it sees it
(`WebCDLSyncManualActionRunner.swift:437-449`; review 2, high 10). So the deploy is one bundle.

| # | In the bundle | What | Why |
|---|---|---|---|
| 1 | **`main`'s backend (BE-29)** | The bulk-archive breaker, unarchive, the windowed restore tool, and the atomic archive transition. | Bounds the incident shape for every build: at most `max(5, min(25, floor(active × 5%)))` archives per actor and client in ten minutes (`sync-backend/src/db/bulkArchive.ts:55-57`). Closes the archive race of 7.1 for installed builds. It does nothing for stale upserts, a single wrong archive or the import commit. |
| 2 | **Marker suppressed** | A new setting, `DEVICE_RECORD_PUSH_ADVERTISED` (unset = false). `pushContract` is returned only when it is true, whatever the store supports. While it is false the three device push routes answer as a disabled route, the reply older clients already handle (`WebCDLSyncClient.swift:393-397`). | No installed build may start W8. It stays false until Release C. |
| 3 | **BE-31a Minimum client build** | A setting `IPHONE_MIN_WRITE_BUILD` (unset = off). When set, the iPhone write routes refuse a request whose `X-CCM-Client-Build` header is missing or lower. Reads and pulls are never refused. Deployed **unset**. | The only measure that stops 656–677 from writing: they send no header. It also stops a downgrade. |
| 4 | **BE-31b Account write freeze** | An admin action (endpoint plus audit event) that refuses the iPhone write routes for one account until lifted. Keyed by the authenticated actor, because case pushes report the account as their client ID (`docs/web-sync/data-contract-v1.md:288`). The web desk's routes for the same person are not affected. | A remote switch that needs no cooperation from the phone. Used before any risky step: a restore, a build change, a rehearsal. |
| 5 | **BE-31c W7 stays dormant** | Keep the response key `resolutionRequests` (`deviceRecords.ts:268`). Do not add `requests`. Pinned by a test. | Renaming the key would switch on remote "Use iPhone" on every installed build. |

**iPhone write routes** for items 3 and 4: `POST /v1/sync/cdl-cases/push`; `POST /v1/sync/patients/push`,
`/task-items/push`, `/operational-assets/push`; `PUT /v1/sync/iphone-dashboard`;
`POST /v1/sync/pending-reviews/push` and `/resolution-requests/acknowledge`;
`POST /v1/imports/iphone-backup/sessions/:id/dry-run-upload` and `/commit-upload`. The two import routes are in
scope (section 14, answer 4). Their refusal must come before the session is read or claimed
(`importSessionService.ts:186-197`), so a refused upload leaves the session usable.

**Shape of a refusal.** One shape only: the whole request is refused with HTTP 503 and
`{"error":"client_build_unsupported"}` or `{"error":"account_writes_frozen"}`, **before any store call**. Never a
per-item rejection inside a 200 (7.3 says why). The header is a guard against our own older builds. It is not a
security control; anyone can send a header.

**Order.**

| Step | Action | Gate |
|---|---|---|
| 0 | Read the deployed commit from production. Answer the facts in open question 7. | Recorded in the lane's decisions file before step 3. |
| 1 | Backend lane builds items 2–5 on `main`. | Tests: DA-7s and DA-11 (section 12), and the refusal tests of 7.3 run against the build-677 client sources. |
| 2 | Rehearse the bundle on synthetic staging with a build-677 simulator. | No marker in any of the three lists. A frozen synthetic account is refused. |
| 3 | Production phone: sync build 677 until nothing is pending, then close the app. Deploy the bundle with the floor unset and the marker suppressed. | Health check; marker absent; DA-11 green against the deployed build. |
| 4 | Reopen the phone. The first sync downloads every case again (first feed epoch); on 677 tap Sync Now until it finishes (7.4, rule 7). | No archive in the audit log for the window. |
| 5 | Release A0 passes its gates (section 8). Sync 677 to nothing pending, install A0 over it, run the DA-8 checks on the phone. | DA-8. |
| 6 | Set `IPHONE_MIN_WRITE_BUILD` to A0's build number. | From here no older build can write. Tina is told (section 14, answer 4). |
| 7 | Release B, same gates. Raise the floor to B's build. | |
| 8 | Release C's server prerequisites (6.21), then Release C, then `DEVICE_RECORD_PUSH_ADVERTISED`. | Phone archives are re-enabled only after DA-11 passes against the deployed build. |

A0 and the bundle do not depend on each other. If A0 is ready first it can ship against the older backend: its
only write is version-checked there too, and the header is ignored. The bundle goes first because it is the only
protection that covers build 677, which is what the phone runs today.

### 7.3 What a refusal does on installed clients

Round 2 said older builds "back off and retry with no state change". That was wrong for several paths (review 2,
"503 on installed clients"). The client, device-push and retry-policy sources are byte-identical from `59af7cbf`
(build 668) to `36f1a7e9` (`git diff --stat` is empty for the three files), so this table holds for 668–677.

| Path on the installed build | Effect of a whole-request 503 sent before any write |
|---|---|
| Case push | Mapped to `serverUnavailable` (`WebCDLSyncClient.swift:612-613`), which is retriable. `lastAttemptedAt` was already saved before the request (`WebCDLSyncCoordinator.swift:188-191`, `:401-403`). The runner then marks every pending change failed and advances its retry count and backoff (`WebCDLSyncManualActionRunner.swift:184-187`, `:569-591`). Queued changes stay queued and nothing is lost, but it is not "no state change", and it repeats for as long as the refusal stands. |
| Dashboard `PUT` | Throws inside the same `do` block as the sync (`WebCDLSyncManualActionRunner.swift:165-187`). A sync that succeeded is reported as failed and pending case changes get the same failure marks. |
| Device-record push | `.unconfirmedBatch` and the submitted revision are saved before the request (`WebCDLDeviceRecordPushService.swift:1012-1017`), and a 503 keeps both (`:1038-1043`): that record type is fenced until a full pull reconciles it. This is why the marker is suppressed instead: with no marker an installed phone never starts a device push, so it never reaches the refusal. |
| Review projection, command acknowledgement | Errors are swallowed (`WebCDLDeviceRecordPushService.swift:1125-1129`, `WebCDLSyncManualActionRunner.swift:462`). No state. |
| Backup upload to an import session | The view shows the server's message (`WebImportSessionUploadService.swift:286-291`). The session must stay unclaimed (7.2). |

**What the server must never use as a refusal.** A per-item rejection inside a 200:

- an unknown error string becomes a non-retriable validation rejection, a review item that blocks the phone's
  uploads (`WebCDLSyncChangeLedger.swift:572-589`);
- `insufficient_role` on an archive makes the phone remove the ledger entry and queue a local restore of the
  case (`WebCDLSyncModels.swift:315-318`, `WebCDLSyncStateStore.swift:131-137`);
- a new per-item code on a device batch fails the closed decoder (`WebCDLDeviceRecordPushService.swift:51-54`,
  `:86-100`) and leaves the fence above.

**Backend-lane tests.** Each row of the table is a test that runs the build-677 client sources against the
refusal and asserts the exact ledger and sidecar state afterwards, not "no change".

**On A0 and later** the same refusals decode as "refused before any write" (6.5): no marks, a clear status line.

### 7.4 Until then: rules for the production phone

These apply until the phone runs Release A0 **and** the minimum build is set to it. Items marked (B) apply until
Release B.

1. Install updates over the existing app only. Never delete the app, and never install an older build over a
   newer one.
2. Do not use Settings › Restore backup on the production phone (B). If a restore is unavoidable, do it with the
   integration owner, with the account frozen (or, before the bundle, with sync paused and the phone offline).
3. Do not tap **Use iPhone Version** on a review item for a case that is not on the phone. On builds up to 677 it
   can archive the case at the clinic.
4. Do not use the engineering web-backup **Commit** from the phone.
5. **Do not delete cases on the phone until the bundle is deployed.** Archive them on the web desk. On the older
   backend a phone delete can archive a revision that the web desk saved a moment earlier (7.1).
6. If the app ever looks empty or out of date after an update: close it, turn off Background App Refresh for the
   app, do not sync, and use the web desk (incident §8).
7. After the bundle deploy the first sync downloads every case again. On build 677 this stops every 10 pages:
   tap Sync Now until the "more to download" item clears, and do not treat the review items it shows as work to
   do until it has finished.
8. Before installing A0, sync until Web Sync shows nothing waiting to upload. A0 does not send what build 677
   queued (6.3).

### 7.5 State added, and rollback

All additive and optional. No SwiftData schema change. No contract change apart from the BE-31 header.

| Release | Where | What |
|---|---|---|
| A0 | Ledger entry | `ticket` |
| A0 | Ledger | `restoredNeedsCheck`, `ticketsSince` |
| A0 | Application Support | `SyncIntentJournal/` |
| A0 | Request header | `X-CCM-Client-Build` |
| B | Beside the store | `default.store.ccm-stamp` |
| B | Ledger | `binding`, `reconcile`, `replayStalled`, stored review copies |

| Lever | Available | Effect |
|---|---|---|
| Pause | today | Stops sync. From A0 no automatic path undoes it. |
| Account write freeze (BE-31b) | with the bundle | The server refuses that account's iPhone writes, whatever build is installed. |
| Minimum build (BE-31a) | with the bundle | The server refuses builds below the floor. |
| Server breaker (BE-29) | with the bundle | Bounds archives per window. |
| `WRITES_PAUSED` | `main` backend | Stops all writes, web desk included. Emergency only. |
| Reinstall an older build | always possible, **not a rollback** | The older build ignores every guard here. With the floor set it cannot write; without it this is the incident again. |

A0 has no separate "uploads off" switch on the phone. It sends one kind of request; pause and the account freeze
cover it. Rollback of a bad guarded build is: freeze the account, then ship a fixed build forward. Each release
has a compile-time level (`none`, `A0`, `B`) so slices merge dark, and `WebCDLSyncPhoneWriters` is the only place
a writer is switched.

---

## 8. Implementation slices: review units and release units

**Review unit:** one slice, at most about 400 changed source lines, tests extra (decision 12). Each gets the
independent "can this damage server data?" review the incident write-up requires.

**Release unit:** a whole release. Slices merge behind the compile-time level of 7.5, which stays at the previous
value until the last slice of the release. Nothing is built for a phone from a commit in between. A release
reaches a phone only when every slice in it is reviewed, CI is green including the UI smoke step, the end-to-end
plan in section 12 passes for that release on both backend fakes, and the signed-upgrade check (DA-8) is done.

Line counts are estimates of changed source lines.

### Release A0 (4 review units, about 1,230 lines)

The target was about 1,200. The estimate is 30 over; the piece that could move to Release B without weakening
containment is decoding the three refusal codes (about 25 lines in A0-3, open question 10).

**A0-1 — Writers off (~270).** S1, S2, S5. `WebCDLSyncPhoneWriters`; client refusals; the runner no longer calls
the dashboard, device-record push or commands; no sign-in dashboard upload; ledger scan and tracked branch emit no
archive; `recordArchive` deleted; delete buttons and the patient-delete guard; automatic resolver never returns
Use iPhone; Use iPhone off; import screen and service off; smoke push off; maintenance skips synced cases.

- `WebCDLSyncPhoneWritersTests.testOnlyCaseUpsertLeavesThePhone`
- `WebCDLSyncChangeLedgerTests.testMissingRowIsNeverArchived`
- `WebCDLSyncChangeLedgerTests.testQueuedArchiveFromOlderBuildIsNeverSentWhateverTheCount`
- `WebCDLSyncChangeLedgerTests.testTrackedRetryNeverEmitsArchive`
- `CaseDeletionUITests.testSyncedCaseShowsWebDeskMessageAndStaysOnThePhone`
- `CaseDeletionUITests.testNeverSentCaseCanStillBeDeletedLocally`
- `PatientDeletionTests.testPatientWithSyncedCasesCannotBeDeletedOnThePhone`
- `WebCDLSyncConflictResolutionServiceTests.testAutoResolverNeverReturnsUseIPhone`
- `WebCDLSyncConflictResolutionServiceTests.testUseIPhoneVersionSendsNothing`
- `WebCDLSyncManualActionRunnerTests.testNoDashboardDeviceRecordOrCommandRequestAfterSync`
- `WebCDLSyncSettingsViewTests.testSignInSendsNoDashboard`
- `WebImportSessionUploadServiceTests.testDryRunAndCommitSendNothing`
- `WebCDLDeviceRecordPushServiceTests.testNoUnconfirmedBatchIsWrittenWhileTheWriterIsOff`
- `CaseMaintenanceSyncTests.testMaintenanceLeavesSyncedCasesUnchanged`

**A0-2 — Edit tickets (~360).** S3. Ticket field and codec; `captureBase` and `staffEdit`; thirteen call sites and
the walk-over batch; both planners emit ticketed rows only; `fingerprintOrNil`.

- `WebCDLSyncChangeTrackerTests.testFirstEditOnClinicCopyGetsTicketWithExactBase`
- `WebCDLSyncChangeTrackerTests.testEditOnRowThatDiffersFromBaselineGetsNoTicket`
- `WebCDLSyncChangeTrackerTests.testFurtherEditChainsAndAddsOneToRevision`
- `WebCDLSyncChangeTrackerTests.testCreatedCaseTicketHasBaseZeroAndNeedsNoBaseline`
- `WebCDLSyncChangeTrackerTests.testRowChangedSinceDisplayedIsRefusedBeforeMutation`
- `WebCDLSyncChangeTrackerTests.testTicketIsSavedBeforeTheStoreSave`
- `WebCDLSyncChangeTrackerTests.testKillBeforeStoreSaveLeavesNothingToSend`
- `WebCDLSyncChangeTrackerTests.testKillAfterStoreSaveBeforeConfirmationStillSends`
- `WebCDLSyncChangeTrackerTests.testStoreSaveFailurePutsEntriesBack`
- `WebCDLSyncChangeTrackerTests.testUnencodableProjectionGetsNoTicket`
- `WebCDLSyncChangeLedgerTests.testFingerprintDifferenceAloneSendsNothing`
- `WebCDLSyncChangeLedgerTests.testRestoredBlankFieldIsNeverSent`
- `WebCDLSyncChangeLedgerTests.testStaffClearOfOptionalFieldOnClinicCopyIsSentAsNull`
- `WebCDLSyncChangeLedgerTests.testUpsertQueuedByOlderBuildIsNeverSent`
- `WebCDLSyncChangeLedgerTests.testLedgerSavedBy677CodecHasNoTickets`
- `CDLWalkoverBatchSaveTests.testEachSelectedRowGetsItsOwnTicket`
- `CDLWalkoverBatchSaveTests.testOneChangedRowStopsTheBatchBeforeAnyRowIsChanged`
- `StaffEditCallSiteTests.testEverySaveOfASyncedCaseFieldGoesThroughStaffEdit`
- `SyncSafetyUITests.testEditCaseThenSyncUploadsExactlyThatCase`

**A0-3 — Dispatch check and acknowledgement merge (~290).** S4, S7, S8, S9. `WebCDLSyncPushAuthorizer`; token
first, then check, encode and `willSend`; the required initialiser argument at seven sites; build header; merge
into fresh state in both coordinator paths; held and refused outcomes.

- `WebCDLSyncPushAuthorizerTests.testArchiveChangeHoldsTheWholeRequest`
- `WebCDLSyncPushAuthorizerTests.testUpsertWithoutTicketHoldsTheWholeRequest`
- `WebCDLSyncPushAuthorizerTests.testBaseVersionMustEqualTicketAndLedger`
- `WebCDLSyncPushAuthorizerTests.testRecordInRequestMustEqualSavedResult`
- `WebCDLSyncPushAuthorizerTests.testLiveRowMustEqualSavedResult`
- `WebCDLSyncPushAuthorizerTests.testEnvelopeWithDeletedAtIsHeld`
- `WebCDLSyncPushAuthorizerTests.testEditBetweenPlanAndDispatchHoldsAndTheNextRunSendsIt`
- `WebCDLSyncPushAuthorizerTests.testAccountChangeAfterTokenHolds`
- `WebCDLSyncPushAuthorizerTests.testPauseIsReadAtDispatch`
- `WebCDLSyncPushAuthorizerTests.testRestoredCaseHolds`
- `WebCDLSyncPushAuthorizerTests.testEpochChangeIsHonouredOnlyWhenBaseIsStillTheBaseline`
- `WebCDLSyncClientTests.testEditDuringTokenAcquisitionIsNotSentAsTheOldBody`
- `WebCDLSyncClientTests.testBytesSentAreTheAuthorisedRequest`
- `WebCDLSyncClientTests.testReadOnlyClientsRefuseEveryPush`
- `WebCDLSyncClientTests.testRefusalCodesAreServerPausedNotFailures`
- `WebCDLSyncCoordinatorTests.testAcknowledgementConsumesOnlyTheRevisionSent`
- `WebCDLSyncCoordinatorTests.testEditMadeDuringTheRequestIsKeptAndRebased`
- `WebCDLSyncCoordinatorTests.testUnrelatedCaseEditedDuringTheRequestKeepsItsTicket`
- `WebCDLSyncCoordinatorTests.testBaselineAfterAcceptIsTheRecordTheServerReturned`
- `WebCDLSyncCoordinatorTests.testHeldRequestWritesNoAttemptAndNoRetryMark`
- `WebCDLSyncCoordinatorTests.testTrackedPathMergesTheSameWay`

**A0-4 — Evidence, restore, pause, list (~310).** S6, S9, L6. Intent journal; hooks in the reset function, both
restores, disconnect and Use Web; `restoredNeedsCheck` and its three release sites; restore needs an admin, a
typed count and the run gate; recovery origin, `saveSettings`, background order; automatic Use Web skips ticketed
rows; the read-only list and status lines.

- `SyncIntentJournalTests.testSettingsRestoreJournalsTicketsWithValuesBeforeReplacingRows`
- `SyncIntentJournalTests.testSetAsideAndLaunchReplayJournalBeforeTheLedgerIsEmptied`
- `SyncIntentJournalTests.testDisconnectJournalsEveryScopeBeforeClearing`
- `SyncIntentJournalTests.testInactiveAccountsTicketsAreJournalled`
- `SyncIntentJournalTests.testFailedRestoreSaveLosesNothing`
- `SyncIntentJournalTests.testJournalIsScopedByBackendAndAccount`
- `SyncIntentJournalTests.testUseWebOnTicketedRowJournalsFirst`
- `AppBackupRestoreSafetyTests.testRestoreMarksEveryRestoredCaseBeforeTheStoreSave`
- `AppBackupRestoreSafetyTests.testMarkIsRemovedOnlyWhenTheClinicCopyIsApplied`
- `AppBackupRestoreSafetyTests.testRestoreRefusesWhileASyncRunIsActive`
- `StoreRecoveryUITests.testSettingsRestoreNeedsAdminAndTypedCaseCount`
- `WebCDLSyncConnectionSettingsTests.testAutomaticScopeRecoveryKeepsPauseAndSyncSwitches`
- `WebCDLSyncConnectionSettingsTests.testSaveSettingsDoesNotWritePauseOrSwitches`
- `WebCDLSyncConnectionSettingsTests.testPauseSetDuringRecoveryIsNotOverwritten`
- `WebCDLSyncConnectionSettingsTests.testInteractiveSignInStillResumes`
- `WebCDLSyncBackgroundRefreshSchedulerTests.testPausedPhoneSkipsBeforeScopeAndReviewRecovery`
- `WebCDLSyncBackgroundRefreshSchedulerTests.testRecoverableAccountIsRecoveredBeforeTheReadinessCheck`
- `WebCDLSyncConflictResolutionServiceTests.testAutomaticUseWebSkipsRowWithUnsentStaffEdit`
- `SyncNotSentListTests.testListIsReadOnlyAndHasNoSendAction`
- `SyncSafetyUITests.testOpenReviewShowsUploadsWaitingWithCount`

### Release B (9 review units, about 2,850 lines)

**B1 — Store identity (~300).** New `StoreIdentity.swift`; companion file; states; launch log; engineering
Settings row.

- `StoreIdentityTests.testUUIDIsStableAcrossReopenAndCheckpoint`
- `StoreIdentityTests.testNewStoreAtSameURLHasDifferentUUID`
- `StoreIdentityTests.testCopiedStoreKeepsUUID`
- `StoreIdentityTests.testTwoUnreadableIdentitiesAreNeverEqual`
- `StoreIdentityTests.testMissingCompanionOnPopulatedStoreIsAmbiguous`
- `StoreIdentityTests.testCompanionNamingAnotherUUIDIsAmbiguous`
- `StoreIdentityTests.testLockedAtLaunchRecoversAfterUnlock`
- `StoreIdentityTests.testCompanionMovesWithSetAsideStore`

**B2 — Binding, load results, session binding (~350).**

- `WebCDLSyncStateStoreTests.testCorruptLedgerIsPreservedAndNotTreatedAsNew`
- `WebCDLSyncBindingTests.testLegacyLedgerNeverBindsWithoutReconcile`
- `WebCDLSyncBindingTests.testMissingLedgerOnPopulatedStoreReconcilesFirst`
- `WebCDLSyncBindingTests.testOtherAccountsLedgerIsNotResetByThisAccountsReconcile`
- `WebCDLSyncBindingTests.testLedgerSavedByOlderBuildIsUnbound`
- `WebCDLSyncBindingTests.testSessionBindingIsKeyedToContainerAndLaunchNonce`
- `WebCDLSyncBindingTests.testSessionBindingIsNeverWrittenToDisk`
- `WebCDLSyncPushAuthorizerTests.testUnreadableAtDispatchHoldsWithoutSessionBinding`

**B3 — Journal extension and apply protocol (~330).** B-2.

- `SyncHeldJournalTests.testPreimageIsJournalledBeforeTheStoreSave`
- `SyncHeldJournalTests.testSameOperationIDIsWrittenOnce`
- `WebCDLSyncLocalApplyServiceTests.testRevalidationFailureChangesNothing`
- `WebCDLSyncLocalApplyServiceTests.testRowRevisionChangedSincePlanIsNotOverwritten`
- `WebCDLSyncLocalApplyServiceTests.testLedgerSaveCannotBeRejectedAfterStoreSave`
- `WebCDLSyncLocalApplyServiceTests.testKillAtEachOfFiveBoundariesIsIdempotent`
- `StoreRecoveryServiceTests.testSetAsideKeepsLedgersAndJournalsIntent`

**B4 — Reconcile (~400).** B-1. `WebCDLSyncApplyPlanner.swift` (rules R0–R18), `WebCDLSyncPullApplyWorkflow.swift`
(target, accounting, bind).

- `WebCDLSyncReconcileTests.testEveryInputCombinationMatchesExactlyOneRuleAndNeverR18`
- `WebCDLSyncReconcileTests.testAdoptsRowEqualToClinicCopy`
- `WebCDLSyncReconcileTests.testTakesClinicCopyOnlyWithReferenceTimeAndJournalsValues`
- `WebCDLSyncReconcileTests.testFirstLegacyBindWithNoReferenceTimeSendsDifferingRowsToReview`
- `WebCDLSyncReconcileTests.testSameVersionDifferentContentWithTicketGoesToReview`
- `WebCDLSyncReconcileTests.testLowerClinicVersionWithTicketGoesToReview`
- `WebCDLSyncReconcileTests.testEvidenceForCaseTheClinicLacksIsKeptNotDropped`
- `WebCDLSyncReconcileTests.testBackupOnlyRowIsListedAndNeverUploaded`
- `WebCDLSyncReconcileTests.testEmptyClinicFeedClassifiesEveryLocalRowThenBinds`
- `WebCDLSyncReconcileTests.testBindIsRefusedWhenStoreOrAccountChangedDuringPass`

**B5 — Replay driver (~300).**

- `WebCDLSyncReplayDriverTests.testFourteenPageReplayCompletesInOneForegroundRun`
- `WebCDLSyncReplayDriverTests.testPageBudgetExhaustionKeepsProgressAndIsNotAFailure`
- `WebCDLSyncReplayDriverTests.testRepeatedCursorRestartsOnceThenStopsWithStoredOutcome`
- `WebCDLSyncReplayDriverTests.testCaseReviewItemsDoNotStopReplay`
- `WebCDLSyncBackgroundRefreshSchedulerTests.testBackgroundReplayPullsAtMostTenPagesAndSendsNothing`
- `FirstRunSetupUITests.testLargeFirstDownloadFinishesInSetup`

**B6 — Untargeted reviews (~300).** B-3.

- `WebCDLSyncPullApplyWorkflowTests.testNewerCopyRefreshesReviewInTheSaveThatAdvancesTheCursor`
- `WebCDLSyncConflictResolutionServiceTests.testUseWebIsRefusedWhenRowChangedSinceReview`
- `WebCDLSyncConflictResolutionServiceTests.testUseWebNeverAppliesAnOlderStoredCopy`
- `WebCDLSyncConflictResolutionServiceTests.testNeedsRefreshDisablesDestructiveChoicesUntilNextPage`
- `WebCDLSyncConflictResolutionServiceTests.testClinicMissingResolutionStaysPendingWithoutAuthoritativeCheck`

**B7 — Stamped evidence, content check, recovery UI (~240).**

- `WebCDLSyncChangeLedgerTests.testTicketFromAnotherIdentityGoesToTheJournal`
- `WebCDLSyncContentCheckTests.testRolledBackRowUnderSameIdentityTriggersReconcile`
- `WebCDLSyncContentCheckTests.testHeldRowDoesNotTriggerTheCheckAgain`
- `WebCDLSyncContentCheckTests.testGenerationIsRewrittenAtMostOncePerLaunch`
- `StoreRecoveryUITests.testRestoreOfCurrentBackupLeavesNoReviewItems`

**B8 — Per-row isolation (~300).**

- `WebCDLSyncIsolationTests.testEachOfEightEntryPointsUploadsAroundAStandingReview`
- `WebCDLSyncIsolationTests.testReviewAndItsCursorAreUnchangedAfterAPushAroundIt`
- `WebCDLSyncCoordinatorTests.testCasesInPrePushPullAreExcludedNotBlocking`
- `WebCDLSyncForegroundAutoRunnerTests.testContinuationItemCausesARunNotASkip`

**B9 — Decision list and reviewed-revision decisions (~330).**

- `SyncDecisionListTests.testEachActionWritesOneTicketForTheDisplayedRevision`
- `SyncDecisionListTests.testClinicMovedAfterDisplayIsAConflictNotASend`
- `SyncDecisionListTests.testSendConfirmationListsFieldsThatWillBeBlank`
- `SyncDecisionListTests.testNoBulkActionAndNoArchiveAction`

### Summary

| Slice | Lines | Findings | Depends on |
|---|---:|---|---|
| A0-1 Writers off | 270 | R1: 3, 10, 11, 13. R2: critical 1–3, high 4, 6 | — |
| A0-2 Edit tickets | 360 | R1: 1, 2, 9. R2: high 5, 6, 7a | A0-1 |
| A0-3 Dispatch check, acknowledgement merge | 290 | R1: 6, 12. R2: high 5, 7c | A0-2 |
| A0-4 Evidence, restore, pause, list | 310 | R1: 9, 10. R2: high 7b, 8, 9 | A0-2 |
| **Release A0** | **1,230** | | ships as one unit |
| B1 Store identity | 300 | R1: 2, 8 | A0 |
| B2 Binding, load results, session binding | 350 | R1: 1, 7, 8. R2: B-1 | B1 |
| B3 Journal extension, apply protocol | 330 | R1: 4, 9. R2: B-2 | B2 |
| B4 Reconcile | 400 | R1: 1, 4. R2: B-1 | B2, B3 |
| B5 Replay driver | 300 | R1: 5. R2: B-3 | B4 |
| B6 Untargeted reviews | 300 | R1: 14. R2: B-3 | B3 |
| B7 Stamps, content check, recovery UI | 240 | R1: 2, 8. R2: B-1 | B4 |
| B8 Per-row isolation | 300 | R1: 5. R2: high 9 | B6 |
| B9 Decision list, reviewed-revision decisions | 330 | R1: 9. R2: critical 1 pattern | B6 |
| **Release B** | **2,850** | | ships as one unit |
| Deploy bundle (backend lane) | — | R2: critical 2, high 10 | independent |
| Release C | 1,400–1,800 | R2: critical 1–3, high 4 | B, and server work (6.21) |

---

## 9. Open questions for the owner

Round 2's twelve questions were answered (section 14). These are what round 3 leaves.

1. **"Use iPhone Version" is off in A0.** A conflict is resolved by "Use Web Version", after repeating the phone's
   change on the web desk if it is still wanted. It returns in Release B, bound to the revision staff reviewed.
   Recommended: accept. The alternative is to keep it for ticketed rows only, which adds a second way to send and
   about 120 lines to A0.
2. **A0 keeps the run-wide stops.** While any case is in review, the phone uploads nothing, as on build 677, and
   A0 makes reviews a little more frequent (no automatic iPhone win). Recommended: accept for A0; isolation is
   Release B (6.17).
3. **After a Settings restore on A0, edits to restored cases are not uploaded until Release B** (6.7).
   Recommended: accept, and keep rule 2 of 7.4. The alternative, comparing each restored row with the clinic feed
   in A0, is the first half of Release B's reconcile.
4. **Automatic maintenance no longer changes synced cases while connected** (6.1). Recommended: accept. Is there a
   maintenance fix the clinic relies on that the web desk does not make?
5. **No local "hide".** A synced case cannot be removed from the phone except by archiving it on the web desk; a
   patient with synced cases cannot be deleted on the phone. Recommended: accept.
6. **Fleet (still open, needs Tina).** Which builds are installed anywhere, and is there more than one production
   phone or account? This sets the first minimum build and tells us whether the two-account path is live.
7. **Production backend facts (integration owner, step 0 of 7.2).** The deployed commit; whether it advertises
   the device-record push marker; whether `stableIds` pulls, `GET /v1/cdl-cases/:id` and `WRITES_PAUSED` exist;
   and confirmation, by running DA-11 against it, that its archive path has the race described in 7.1.
8. **Web desk coverage.** Please confirm the web desk UI offers what 6.1 sends staff to: archive a case (admin),
   and import a backup file. The backend routes and the web client calls exist; the screens were not checked in
   this design.
9. **Freeze between the bundle deploy and A0.** Recommended: no standing freeze, because it would make the phone
   read-only for staff until A0; freeze only around a risky step. Agree?
10. **A0 size.** About 1,230 lines against a target of about 1,200. Move the refusal-code decoding (25 lines) to
    Release B, or keep it so the account freeze shows a clear message on A0? Recommended: keep.
11. **The web desk's iPhone dashboard panel stops updating in A0 and B** (6.1). Acceptable until the server
    stores it per device (Release C)?
12. **Why build 663 opened empty.** Still unknown. B1's launch log records which candidate locations hold a
    store.

---

## 10. Assumptions to prove

| Assumption | Proved in | If false |
|---|---|---|
| The projection fingerprint is deterministic across launches and builds for unchanged data | A0-2 test over the fixture set | A row shows as different: it gets no ticket and is not sent. Never an upload. |
| A record the server returns for an accepted upsert, applied to the row it came from, has the same fingerprint as the row (no server-side normalisation the phone does not mirror) | A0-3 test against both backend fakes and the contract fixtures | The baseline after an accept differs from the row; the next edit to that case gets no ticket and is listed. A counts-only diagnostic `accepted_record_differs` shows how often. |
| The detail form writes draft values to the row at Save, not field by field while typing | A0-2, by reading `saveCaseEdits` and the UI test | If a field is bound directly, the row changes before `staffEdit` runs and step 1 refuses the save. Visible in the first UI test run, not in production. |
| Every staff path that changes a synced case field is in 6.2's list | A0-2: `StaffEditCallSiteTests` | A missed path produces a row that is listed as not sent, never an upload. |
| Older builds drop unknown ledger keys on save (`WebCDLSyncStateStore.swift:76-115`, `WebCDLSyncChangeLedger.swift:52-81`) | A0-2 test with a 677-shaped ledger codec | A ticket could survive an older build's run. The dispatch check still requires the live row to equal the ticket's result, so a row the older build changed is not sent. |
| Both backends compare the phone's base inside the upsert write | Read at `14a38ab7` and `36f1a7e9` (6.4); DA-11 includes an upsert interleaving | A0 would need the bundle deployed first. |
| The Core Data store UUID is readable for a SwiftData store through the public metadata API, stable across reopen and a WAL checkpoint, and new for a newly created store | B1 tests, and once on the production phone in engineering Settings before Release B relies on it | The store is `unreadable`: uploads held, session binding after each launch's check (6.11, 6.12). Safe, slower. |
| An additive model change in a later build keeps the UUID | B1 test with a migrated fixture | One extra reconcile. |
| A 1,400-case reconcile finishes in one foreground session | B5 performance test | The driver resumes; nothing is lost. |

---

## 11. Integration-owner decisions (round 3, 2026-12-01)

Tina delegated engineering decisions on 2026-11-28 (`stage2-decisions-2026-11-28.md`). Decisions 1–16 are
round 2's, restated with what round 3 changed. Decisions 17–21 are the round 3 direction. Decision 8 still needs
Tina.

| # | Topic | Decision now | Changed in round 3? |
|---|---|---|---|
| 1 | Identity | Store UUID plus companion file, no schema change. An unreadable UUID holds uploads, with a banner; released per launch by a read-only check and a session binding keyed to the container and a launch nonce (6.11, 6.12). | **Clarified** (R2, status of finding 8). |
| 2 | Restore, differing rows | The clinic copy replaces a row automatically only when the row has no evidence and did not change after a reference time, and its values are journalled first. Everything else goes to review. With no reference time, review (6.14, R5–R6). Release B. | **Completed** (R2, B-1). |
| 3 | Cases the clinic has never seen | Never sent without a ticket. In A0 they are listed; in B one action per case. No bulk send. | Kept. |
| 4 | Archives queued by older builds | **Never sent by the phone.** Listed read-only in A0; in B the choices are to bring the case back or leave it and archive on the web desk. | **Changed.** Round 2 allowed one confirmed send per case. |
| 5 | First binding | No ledger binds on a health heuristic. Every legacy ledger gets a read-only reconcile first. Release B. | Kept. |
| 6 | Remote switch | Server-enforced: account freeze and minimum build, shipped in the deploy bundle with `main` (7.2). A0 has no separate phone "uploads off" switch; pause and the freeze cover its one writer. | **Changed.** Round 2 had a phone kill switch and BE-31 after the BE-29 deploy. |
| 7 | Production backend facts | Step 0 of the bundle order (7.2). | **Moved earlier.** |
| 8 | Fleet | Open. Tina to answer. | Kept. |
| 9 | Client archive cap | Not applicable until Release C: the phone sends no archive. | **Superseded.** |
| 10 | Restore permission | Admin only while connected, typed case count, inside the run gate. In A0 the restore also journals unsent edits and marks every restored case as needing a check before any upsert for it can be sent (6.7). | **Extended.** |
| 11 | Naming | IP-16.1–IP-16.9. Releases IP-16 A0, B and C; slices A0-1–A0-4 and B1–B9. | Slices renamed. |
| 12 | Slice budget | About 400 changed source lines per review unit, tests extra. A review unit is not a release unit. | Kept. |
| 13 | Automatic Use Web | Stays, and from **A0** skips a row with an unsent staff edit. | **Moved from B into A0.** |
| 14 | Release order | Deploy bundle; Release A0; minimum build; Release B; Release C after its server work. | **Changed.** |
| 15 | W7 | Dormant on the phone and the server until the command identity is redesigned. | Kept. |
| 16 | Device records | Off on the phone until Release C. The server does not advertise the marker until then. | **Strengthened** (R2, high 10). |
| 17 | Phone upload diet (new) | Where the web desk can do it, the phone does not send it. A0's only writer is the ticketed case upsert. | **New.** |
| 18 | Phone archives (new) | Off in A0 and B. Re-enabled in C only on a backend with the atomic archive transition, confirmed on the deployed build. | **New** (R2, critical 1, 2). |
| 19 | Import upload, dashboard, review projection (new) | Off in A0 and B. Release C, each after its server change (6.21). | **New** (R2, critical 3, high 4). |
| 20 | Derived changes (new) | Never sent. Automatic maintenance skips synced cases while connected. This replaces round 2's answer 3. | **New** (R2, high 6). |
| 21 | Run-wide stops (new) | Kept in A0. Per-row isolation is Release B. | **New** (R2, high 9). |

---

## 12. End-to-end acceptance test plan

**Name:** `StoreSafetyDecisiveAcceptanceTests`, in `Tests/Integration/`. Simulator XCTest. This is the reviewers'
decisive test, and it gates each release unit.

**Fake backend.** `FakeClinicBackend` implements `WebCDLSyncHTTPClient` (`WebCDLSyncClient.swift:121-123`) and is
also injected into the import service. It keeps version-checked case records, applies pushes with the server's
rules, and records every request (method, path, headers, decoded body). Two variants, and every scenario runs on
both:

| Variant | Behaviour |
|---|---|
| `prodOlder` | No `feedEpoch`. No bulk-archive breaker. No device-record push marker. `resolution-requests` returns 404. Targeted pulls and the single-case lookup switchable, default off. The archive path re-reads before archiving, as at `14a38ab7`. |
| `mainBundle` | Feed epochs. BE-29 allowance. `resolutionRequests` key. Marker suppressed by default, switchable. `writes_paused`, minimum build and account freeze switchable. One clinic-wide dashboard row, **seeded with another phone's snapshot**. |

**Driver.** `SyncRunScript` drives the real entry points in order: launch (`session(for:)`), foreground auto
sync, tracked retry, the retry scheduler, a background refresh tick, a second ordinary run. It uses the real
runners, run gate and ledger store on a temporary UserDefaults suite and an on-disk store.

**Fixture.** 100 synthetic cases with IDs between `SYN-0001` and `SYN-0500`, synced, with a ledger written by a
677-shaped codec (no tickets, no binding). A backup taken earlier: 99 rows. `SYN-0412` is not in it. `SYN-0377`
has status "sent" and a blank return date; the clinic has "received" and 12 Dec.

**Exact-request assertions.** Each scenario ends with `XCTAssertEqual(backend.writes, expected)`, where a write is
any request to a route in 7.2's list. A scenario fails if a write appears that the table does not name. In A0
`expected` can only ever contain case pushes whose every change is an upsert.

| ID | Scenario | Assert after Release A0 | Assert additionally after Release B |
|---|---|---|---|
| DA-1 | Settings restore of the fixture backup, then the full run script | **No write of any kind**, including no dashboard `PUT`. Server: 100 active cases; `SYN-0412` active at its old version; `SYN-0377` still "received", 12 Dec; the seeded dashboard row unchanged. Phone: every restored case marked; the list shows `SYN-0377` as changed and one case at the clinic only. | Phone converges: `SYN-0412` present, `SYN-0377` equals the clinic copy with "sent" in the journal, no review items, ledger bound. A third run sends nothing. |
| DA-1r | The same through the recovery-screen restore. **The ledger is empty when the restore starts**, because set-aside reset it; an edit ticket existed before the set-aside. | No write. The journal holds the ticket from before the set-aside. | Set-aside keeps the ledgers; reconcile and bind; the journalled edit is in the decision list. |
| DA-2 | The backup also holds `SYN-0900`, never at the clinic | Not uploaded. Listed as "Only on this iPhone". | Still listed after the bind. One explicit send writes one ticket and creates it at base 0, and nothing else. |
| DA-3 | (a) No restore: staff change the priority of `SYN-0050`. (b) The same after the store was rolled back under the app so `SYN-0377` is stale, then staff change both. (c) The same after a Settings restore. | (a) Exactly one push with exactly one upsert for `SYN-0050` at its ledger version, accepted; the baseline becomes the server's record. (b) One upsert for `SYN-0050`; nothing for `SYN-0377`. (c) Nothing for either: both are restored cases. Both listed. | (c) After the bind `SYN-0050`'s edit, made while the reconcile was downloading, is sent in the first run. |
| DA-4 | Two accounts: (a) disconnect A, connect B; (b) switch to B without disconnecting. A had an unsent ticket. | Nothing of A's rows is sent as B. A's ticket is in A's journal only. The seeded dashboard row is unchanged. | B reconciles and binds. A's ledger and binding are unchanged in (b). |
| DA-5 | Replay interrupted: process killed between the store save and the ledger save, and between the ledger save and the cursor save | No write in any run. | **Every persistence boundary of the apply protocol (6.13) is interrupted in turn**: revalidate, journal, store, ledger, cursor. Final rows and ledger equal an uninterrupted pass; no duplicate rows or journal entries. |
| DA-6 | `mainBundle` with, in turn, writes paused, the account frozen and the minimum build above this build, while a ticketed edit is pending | One attempt per run, classified "refused before any write". No attempt mark, retry count or failure count. Pulls continue. After the refusal is lifted the edit uploads. | Same. |
| DA-7 | **Old executable behaviour.** The build-677 sync sources at `36f1a7e9`, kept as a test-only module, run a restore with no hook and then a sync against each fake. Then the guarded build launches on the same store and defaults. | The 677 phase is recorded, not prevented: on `prodOlder` it sends what build 677 sends; on `mainBundle` with the floor set every write is refused and the local effects are exactly those in 7.3. The guarded phase: no tickets exist, nothing is sent, the 677 queue is listed. | The ledger is unbound, reconciles and binds. No push before the bind. |
| DA-7s | Server side of DA-7 (backend lane): the 677 request shapes against the bundle | All iPhone write routes refuse with the floor set; pulls succeed; no marker in any list; a refused import upload leaves the session unclaimed. | — |
| DA-8 | **Manual gate before production:** a signed IPA installed over a disposable populated store on a spare device or simulator, against synthetic staging | Checklist: store opens with all rows; one edit uploads as one upsert; the delete button shows the web-desk message and sends nothing; an edit queued by 677 is listed, not sent; engineering Settings shows the last dispatch outcome. | Identity `verified`; first-launch reconcile completes without taps; binding recorded; no review items for a healthy store. |
| DA-9 | **Current-data authorisation, through the UI** (review 2, acceptance 3) | See the six cases below. | (f) and the decision cases of 6.18. |
| DA-10 | **Liveness, observable** (review 2, acceptance 4) | See the four cases below. | See below. |
| DA-11 | **Archive interleaving, backend lane, real Postgres** (review 2, acceptance 2): a web edit commits version 8 between the phone archive's version check and its write. Run against `14a38ab7`, `main`, and the build to be deployed. An upsert interleaving runs beside it. | Recorded result: `14a38ab7` archives version 8; `main` answers with a conflict. Upserts conflict on both. Gate for step 3 of 7.2. | Gate for Release C, run against the deployed build. |

**DA-9 cases.**

| Case | Steps | Assert in A0 |
|---|---|---|
| a. Stale restored delete | Restore an old copy of `SYN-0200` while the ledger says version 7. Open it and use the delete button. | No request. The row stays. The message names the web desk. |
| b. Change between display and confirm | Open `SYN-0050` in the edit form. A pull applies clinic version 8 to the row. Tap Save. | The save is refused before any mutation; no ticket; no request. |
| c. Change between encode and token | A ticketed edit is planned. The token provider suspends; during it staff save the case again. | The request that leaves, if any, carries the second edit. The first body is never sent. |
| d. Change between dispatch and acknowledgement | The push is in flight; staff save the same case again and edit an unrelated case. The server accepts. | The first revision is consumed; the second is kept, re-based and sent by the next run; the unrelated case's ticket is intact and sent. |
| e. Backup upload | Open the backup upload screen with a valid session code. | No request to either upload route, with changed bytes, a changed revision or a changed actor. Release C adds the manifest tests for the same three changes. |
| f. Maintenance on a matching baseline | Launch with rows whose case type maintenance would repair, all equal to their baselines. | The rows are unchanged; no ticket; no request. |

**DA-10 cases.**

| Case | Steps | Assert in A0 | Assert in B |
|---|---|---|---|
| One standing review, one sendable edit | Run the retry scheduler and a background tick. | No push. The skip reason names the review. The status line shows the count. The ticket and the review are untouched. After "Use Web Version" on the review, the next run sends exactly the edit. | The edit is sent while the review stands. The review and its cursor are unchanged afterwards. |
| Last case gone, then launch | The delete button cannot do this in A0. Empty the store outside the app while a ticket is pending, then launch. | The launch replay runs. The journal holds the ticket. No push. | The reconcile refills; the journalled edit is in the decision list. |
| Save locally, then kill | Kill the process before the ticket write, between the ticket write and the store save, and between the store save and the confirmation. | The three outcomes of 6.2's table. In none is an edit sent that staff did not save, and in none is a saved edit lost. | Same. |
| Pause during recovery | Automatic sign-in recovery is in flight; staff pause sync. | Pause is still on afterwards. No switch was turned on. Nothing is sent. | Same. |

**Also run per release:** the existing `WebCDLSyncBidirectionalSmokeHarnessTests`, `AppBackupRestoreSafetyTests`
and `StoreRecoveryUITests`, and the UI smoke step, which did not run for build 668 (incident §5).

---

## 13. Review round 1 disposition

Each finding was checked against `36f1a7e9` before acceptance. None is disputed in substance. Two notes follow
the table.

This section is kept as round 2 recorded it. **Section numbers in its "Addressed in" column and notes are
round 2's.** Where round 3 moved or replaced a measure:

| Round 2 section | Round 3 |
|---|---|
| 6.1 dispatch policy, run context | 6.4 dispatch check. No run context: each change is checked against fresh state. |
| 6.2 three outcomes | 6.5 |
| 6.3 archives, archive intents | Off (6.1). Release C (6.21). |
| 6.4 edit chain | 6.2–6.4 edit ticket |
| 6.5 decision list | 6.9 read-only list in A0; 6.18 decision list in B |
| 6.6 conflict resolution, W7 | 6.6 |
| 6.7 per-row isolation | Not in A0 (6.8). Release B (6.17). |
| 6.8 pause | 6.8 |
| 6.9 import, dashboard, device records | All off (6.1). Release C (6.21). |
| 6.10–6.17 Release B | 6.11–6.20 |
| 7.2 BE-29 deploy, BE-31 | 7.2 deploy bundle |
| Slices A1–A8, B1–B7 | A0-1–A0-4, B1–B9 |

Section 15 gives the round 2 review's view of each of these findings and where it stands now.

| # | Severity | Finding | Result | Addressed in |
|---|---|---|---|---|
| 1 | Critical | Decision 5 can approve the mismatch it exists to catch | **Accepted.** Verified: the guard compares counts only (`StoreRecoveryService.swift:599-620`, `WebCDLSyncStateStore.swift:311-315`); 100 known and 99 local returns false. | Decision 5 replaced (6.11, 6.13). Independently of binding, 6.3 and 6.4 stop the archive and the stale null (Release A). |
| 2 | Critical | A matching identity survives a content rollback | **Accepted.** | Edit chain (6.4); content check and evidence stamps (6.10, 6.11); ambiguous companions (6.10); three older-build cases (6.17); server containment (7.2). |
| 3 | Critical | The import commit is a clinic write outside the gate | **Accepted.** Verified at `iphoneBackupImportService.ts:644-662`: updates are saved at the current server version. | 6.1, 6.9; slice A7; dry run documented and held too. |
| 4 | High | Round 1's first slice has no release path after either restore | **Accepted.** Verified: the unseen set comes from the ledger (`WebCDLSyncFeed.swift:51`), so backup-only rows get no review and upload at base 0. | Release A needs no release path: nothing is held run-wide by a restore. Release B: local-ID accounting, bind with holds in one save, both entry points (6.13, 6.16). |
| 5 | High | One review blocks every unrelated edit | **Accepted.** Verified at five sites (C6). | Push isolation in A6 (6.7); pull isolation and resumable replay in B5, B6 (6.14, 6.15). |
| 6 | High | "One client per run" is false | **Accepted.** Verified (C8). See note 1. | Shared run context, workflow-set latch, dispatch-time scope check (6.1); slice A1. |
| 7 | High | A new ledger does not prove a new store or an owner | **Accepted.** Verified: disconnect keeps rows (`WebCDLSyncConnectionSettings.swift:1060-1071`); corrupt loads as empty (`WebCDLSyncStateStore.swift:164-170`). | Release A: unrecorded rows are never uploaded (6.4). Release B: three load results, per-account binding, late-save rejection (6.11, 6.17). No entitlement behaviour is assumed (3.1). |
| 8 | High | The gate did the opposite of decision 1 | **Accepted.** | Explicit identity states, no optional equality, `locked` versus `unreadable`, session binding (6.10); four tests in B1, B2, B7. |
| 9 | High | Reset and reconcile discard staff intent | **Accepted.** Verified: reset writes `.empty` (`WebCDLSyncStateStore.swift:320-324`); the planner marks rows dirty from a difference (`WebCDLSyncChangeLedger.swift:174-175`). | No reset anywhere; held journal (6.12); edit records separate from planner output (6.4); decision 2 revised (6.13); held rows excluded from automatic Use Web (6.6). |
| 10 | High | Round 1's first slice leaves destructive pushes and un-pause active | **Accepted.** Verified, including that background refresh runs review recovery before its pause check (`WebCDLSyncBackgroundRefreshScheduler.swift:171-173`). | The whole of Release A: 6.3, 6.4, 6.6, 6.8. |
| 11 | High | Fixing the W7 decoder activates unsafe commands | **Accepted.** Verified: keyed by case ID only (`postgres.ts:2055-2063`); stale commands are acknowledged (`WebCDLSyncResolutionCommandService.swift:71-74`, `:119-121`). | W7 dormant on purpose (6.6); BE-31c (7.2); decision 15. |
| 12 | Medium | A held write can be recorded as uncertain | **Accepted.** Verified at `WebCDLDeviceRecordPushService.swift:1012-1017`, `:1038-1043`; `writes_paused` maps to `serverUnavailable`. | Three outcomes (6.2); slices A1, A7. |
| 13 | Medium | The writer inventory understates effects and external uploads | **Accepted, with one citation corrected** (note 2). | Inventory rewritten (3.2, 3.3); truthful kill-switch label (6.1); dashboard completeness and sign-in serialisation moved into Release A (6.9); W8 off (6.9). |
| 14 | Medium | The compatibility matrix overstates what is established | **Accepted.** Verified: `stableIds` at `WebCDLSyncConflictResolutionService.swift:791-798`, single-case lookup at `:897-902`, allowance formula at `bulkArchive.ts:55-57`. | Matrix rewritten (6.19); untargeted reviews (6.15); both variants tested from A1 (section 12); decision 8 stays open. |

**Citation corrections from the review:** all five applied. W5 lists the foreground, background and retry
callers. W6 names both archive conditions with full file references. W7–W9 state their real conditions and the
`refreshFromServerOnly` route. C2 states the empty case replay and `clearAllLocalDeletions: false`. C4 cites
`WebCDLSyncPullApplyWorkflow.swift:185`.

**Note 1 (finding 6).** The first example, a run that starts in a replay and returns straight from `applyPages`
(`WebCDLSyncTwoWayWorkflow.swift:115-116`), sends nothing today: the runner returns on `replayedFeed`
(`WebCDLSyncManualActionRunner.swift:173`). It is a correct description, not a defect by itself. The other three
examples are defects and are the reason for the shared context.

**Note 2 (finding 13).** `DoctorDailyReportDispatchView.swift:914` does not queue a case upsert. That handler
stamps photo records and saves a report log (`:945-956`); photo records are not in the sync projection, and it
calls no tracker. The follow-up path that does queue an upsert is `DailySummaryView.swift:1324-1326`. The
finding's point stands; 3.3 uses the corrected reference.

**Found while verifying, not in the review**

- C7: three paths change synced case fields with no tracker call, and automatic maintenance sets `updatedAt` to
  now on rows it repairs. A rule based only on "a tracker entry exists" would have stranded walk-over batches; a
  rule based on timestamps would have favoured restored rows. Covered by 6.4 and slice A4.
- Row-level edit evidence is not enough, because the upsert carries the whole record. Hence the chain (6.4).
- The phone sends no build header, so the server cannot tell builds apart today. Hence BE-31a (7.2).
- Device-record uploads share W2's inference. Hence W8 off until Release C (6.9, decision 16).

**On the reviewer's single release candidate.** The review asked for one first release containing adoption,
preserved edits, replay completion, suppression, scope-aware dispatch, both restore hooks and pause. The owner's
round 2 direction splits it: Release A carries suppression, scope-aware dispatch and pause, and is safe without
the rest because it removes the uploads the other items were guarding; Release B carries adoption, preserved
edits, replay and both restore hooks. Section 12 gates each release on the reviewer's decisive test.

---

## 14. Integration-owner answers to round-2 open questions (2026-12-01), and what round 3 did with them

| # | Answer given after round 2 | Status after the round 3 direction |
|---|---|---|
| 1 | Staff deletes in Release A archive at the next sync through a recorded intent. | **Superseded** (decision 18). The phone sends no archive in A0 or B. The delete button points to the web desk. |
| 2 | Device-record uploads stay off until Release C. | Kept. The server also stops advertising the marker (7.2). |
| 3 | Automatic maintenance changes upload only on a verified edit chain. | **Superseded** (decision 20). They are never sent, and maintenance skips synced cases while connected. |
| 4 | BE-31 numbering confirmed. Refusal: 503 with a stable code, once a test against the 677 client shows it is retriable and not permanent. Import routes in scope. The integration owner raises the minimum build and Tina is told. | Kept. 7.3 states the exact effect of that 503 on each installed path; the test asserts those effects. |
| 5 | Fleet: open. Tina must answer. | Open (question 6). |
| 6 | A populated phone that has never synced may exist. Holding its rows one case at a time is acceptable. | Kept. In A0 its rows are listed and not sent; Release B adds the per-case send. |
| 7 | A disconnected account's sealed journal is kept for 30 days, then purged by an explicit admin action, never automatically. | Kept. It applies from A0, where the journal starts. |
| 8 | The kill switch does not stop Google Sheets posting; the label must say so. | **No longer applies to A0**: there is no phone kill switch (decision 6). Sheets posting is unchanged and separate. |
| 9 | In Release B, automatic Use Web skips rows with a verified unsent staff edit. | **Moved into A0** (decision 13). |
| 10 | Production backend facts: open; confirmed from the deployed SHA before Release A ships. | Open (question 7). Now step 0 of the bundle order. |
| 11 | The restore confirmation stays in Release A. | Kept, in A0-4, with the journal and the marks. |
| 12 | B1 shows the candidate store locations read-only in engineering Settings. | Kept (6.11). |

---

## 15. Review round 2 disposition

Each finding was checked against `36f1a7e9`, and the backend findings against `14a38ab7`. **None is disputed.**
Two are narrowed by what the code shows, and four things were found that the review did not list; both follow
the tables.

### Release A findings

| # | Severity | Finding | Checked | Result in round 3 |
|---|---|---|---|---|
| C1 | Critical | Delete accepts a stale displayed row | Confirmed: the tracker takes the ledger's version, not the row's (`WebCDLSyncChangeTracker.swift:174`, `:186`), after the row is already deleted (`CDLCaseDetailView.swift:163-168`). | **Removed, not fixed.** A0 and B send no archive and have no delete for synced cases (6.1; S1). Release C lists the five fixes as conditions (6.21), including admin only. |
| C2 | Critical | The older backend can archive a newer revision from a perfect request | Confirmed at `14a38ab7`: check at `cdlCaseSyncService.ts:506`, `softDeleteCase` at `:511`, re-read and archive at `cdlCaseService.ts:176-195`. `main` passes the compared version (`cdlCaseSyncService.ts:672-679`). | A0 and B cannot reach it. Installed builds are covered by deploying `main` in the bundle (7.2) and, until then, rule 5 of 7.4. DA-11 tests the interleaving on `14a38ab7`, `main` and the deployed build. |
| C3 | Critical | W12 confirms one export and commits another | Confirmed: `upload` exports again for each operation (`WebImportSessionUploadService.swift:276`); the server re-runs the dry run at commit (`importSessionService.ts:181-190`). | **Off in A0 and B** (6.1). Release C: frozen preview bytes and a server-enforced manifest (6.21). |
| H4 | High | W9 replaces the shared dashboard | Confirmed: one row, `WHERE id = true` (`postgres.ts:1503-1510`); missing clinic state reads as finished (`WebCDLSyncStateStore.swift:234-237`). | **Off in A0 and B**, after sync and at sign-in (6.1). DA-1 and DA-4 seed another phone's snapshot and assert it survives. Release C: per-device storage first; W10 gets the same rule (6.21). |
| H5 | High | The fingerprint rule establishes continuity only under extra conditions | Confirmed: three sources of the base version (`WebCDLSyncChangeLedger.swift:138-143`, `:440-442`, `:561`); body built before the suspending check (`WebCDLSyncClient.swift:259-263`); empty-data hash on error (`WebCDLSyncStateStore.swift:367-368`). | The ticket holds backend, account, case, base version, base fingerprint, epoch and result (6.2). One base field for both planners (6.3). Token first, then check and encode with no suspension; request record and live row both compared (6.4). The server's returned record becomes the baseline (6.5). An encoding failure yields no fingerprint and no ticket. |
| H6 | High | Automatic maintenance can originate a server edit | Confirmed (`CDLCaseTypeRepairService.swift:63-100`, `CDLCasesView.swift:480-517`); walk-over has no tracker call (`CDLWalkoverBatchService.swift:200-257`). | Derived changes get no ticket and are never sent; maintenance skips synced cases while connected (6.1). Walk-over is ticketed per selected row with its own base (6.2). Round 2's section 14 exception is withdrawn (decision 20). |
| H7 | High | Staff intent can disappear in three ordinary sequences | (a) Confirmed: store save, then `recordUpsert` (`CDLCaseDetailView.swift:126-128`). (b) Confirmed (`WebCDLSyncConflictResolutionService.swift:1131-1132`). (c) Confirmed, see note 1. | (a) Ticket written before the store save, with a second fingerprint for the save in progress; four kill points tabled (6.2). (b) Automatic Use Web skips ticketed rows, in A0 (6.6). (c) Merge into freshly loaded state; consume only the revision sent (6.5). |
| H8 | High | Restore and disconnect erase the evidence A relies on | Confirmed: launch reset (`StoreRecoveryService.swift:599-620`), set-aside (`:293-294`), all accounts (`WebCDLSyncStateStore.swift:317-327`), restore replaces rows (`AppBackupService.swift:553-562`), disconnect clears (`WebCDLSyncConnectionSettings.swift:1060-1071`). | Intent journal in A0, written before each of those events, per backend and account, with row values, covering inactive accounts (6.7). Restore marks every restored case. |
| H9 | High | A6 leaves routes blocked, and can discard a review while routing around it | Confirmed: retry scheduler (`WebCDLSyncRetryScheduler.swift:84-88`), background check (`WebCDLSyncBackgroundRefreshScheduler.swift:319-322`), tracked push (`WebCDLSyncCoordinator.swift:313-366`), wholesale `pendingItems` saves (`:289`), `saveSettings` (`WebCDLSyncConnectionSettings.swift:674-677`). | **A0 does not route around a review at all**: all eight stops are kept (6.8), so no review can be discarded that way. Pause first, then recovery, then readiness; `saveSettings` no longer writes pause. Isolation moves to B with each point as a requirement (6.17). |
| H10 | High | Deploying BE-29 first can expose W8 on installed phones | Confirmed (`deviceRecords.ts:130-131`, `:327-330`; `WebCDLSyncManualActionRunner.swift:437-449`). | One deploy bundle with the marker behind its own setting, default off, and the device routes answering as disabled (7.2). |

### 503 on installed clients

| Point | Checked | Result |
|---|---|---|
| "Old clients only record retry marks" is false | Confirmed for each path. | 7.3 replaces the claim with a per-path table. Refusals are whole-request 503 before any store call, never per-item. |
| Case push: retriable, attempt already saved, failure count advances | Confirmed (`WebCDLSyncCoordinator.swift:188-191`; `WebCDLSyncManualActionRunner.swift:569-591`). | Stated in 7.3. On A0 the attempt is written only after the dispatch check (6.4) and refusals leave no marks (6.5). |
| Rejection inside a 200 | Confirmed (`WebCDLSyncChangeLedger.swift:572-589`; `WebCDLSyncModels.swift:315-318`). | Forbidden as a refusal shape (7.2, 7.3). |
| Device push fence | Confirmed (`WebCDLDeviceRecordPushService.swift:1012-1017`, `:1038-1043`, `:51-54`). | Avoided by suppressing the marker. |
| Phone import | Own error handling confirmed. | Refusal must precede the session claim; DA-7s asserts the session stays unclaimed. |
| Files identical from `59af7cbf` to HEAD | Confirmed: `git diff --stat 59af7cbf 36f1a7e9` is empty for the three files. | Used as the basis of 7.3. |

### Release B findings

| # | Finding | Result |
|---|---|---|
| B-1 | Reconcile has undefined and repeating outcomes | Accepted. Ordered rules R0–R18 with a completeness test; the first legacy bind is defined (no reference time: review); same-version and lower-version copies beside a ticket are R3; evidence for a case the clinic lacks is kept (R17); `unknown_lineage` is a durable review; held rows do not re-trigger the content check; the generation is rewritten at most once per launch; session binding keyed to the container and a launch nonce (6.11, 6.12, 6.14). |
| B-2 | A rejected ledger save can follow a local change that already committed | Accepted. Revalidate account, generation, epoch, target and row revision immediately before the mutation; stable operation ID and preimage; five idempotent steps; journal scoped by backend and account (6.13). |
| B-3 | A stored Use Web copy can outlive the cursor that would correct it | Accepted. The review copy is refreshed in the save that advances the cursor; compare-and-swap on apply; stored `needsRefresh` and `replayStalled` outcomes with one bounded restart (6.15, 6.16). |

### Round-1 findings the review marked partial

| R1 # | Round 2 gap | Now |
|---|---|---|
| 2 | Archive evidence did not identify the row staff saw; B's content scan missed a mismatching row that has an edit record | No archive (S1). A row that mismatches its ticket fails planning and dispatch (6.3, 6.4) and counts in B's content check. |
| 3 | What the confirmation authorises was still unsafe | The confirmations that authorised a send are gone from A0. In B a decision is a ticket for the displayed revision (6.18). |
| 4 | A kept the destructive reset; DA-1r assumed the wrong starting ledger | A0 journals before the reset (6.7). DA-1r starts from an empty ledger. B stops resetting (6.19). |
| 5, 9 | See H9 and H7–H8 above | |
| 6 | Also the OIDC client at `:815`; let the compiler find sites | Required initialiser argument; seven sites listed (6.4). |
| 7 | Ownership rules for shared local rows, manual release, the import-session actor and late pull responses | A0: nothing is sent without a ticket under the active scope, and the scope is rechecked at dispatch (6.4); the import upload is off. B: per-account binding and the apply protocol's revalidation (6.12, 6.13). |
| 8 | Session binding contradicted the binding predicate | Two predicates, stated separately (6.12). |
| 10 | Archive provenance, derived writes, indirect pause persistence | No archive; derived writes never sent; `saveSettings` fixed (6.1, 6.8). |
| 12 | Cases marked attempted before transport; installed device clients fence on 503 | `willSend` after the check (6.4); marker suppressed (7.2). |
| 13 | W9 is clinic-wide; W10 replaces a projection | Both off until Release C (6.1, 6.21). |
| 14 | Deployed archive transaction, marker exposure, legacy refusal effects, review liveness | 7.1–7.3; liveness made observable in DA-10. |

### Acceptance additions

| # | Asked | Where |
|---|---|---|
| 1 | Move intent preservation into A | 6.7; slice A0-4. |
| 2 | Test the archive interleaving against the historical backend and `main` with Postgres | DA-11. |
| 3 | Current-data authorisation through the UI, six cases | DA-9 a–f. |
| 4 | Make liveness observable, four cases | DA-10. |
| 5 | DA-1r from an empty ledger; DA-4 seeded with another phone's dashboard; DA-7 covers old executable behaviour; in B interrupt every persistence boundary | DA-1r, DA-1 and DA-4, DA-7, DA-5. |

### Notes

**Note 1 (H7c), narrowed.** The coordinator does save its pre-request copy over anything written during the
request (`WebCDLSyncCoordinator.swift:148`, `:231-263`). On build 677 this does not lose the edit: the next scan
sees the row differ from the new baseline and queues it again by inference (`WebCDLSyncChangeLedger.swift:155`,
`:174-175`). It becomes a loss only under a rule that sends from recorded evidence, which is why the merge is
part of A0 and not a separate fix.

**Note 2 (C2), dated.** `14a38ab7` is from 2026-11-10. The atomic transition landed in `df97949d` on 2026-11-26.
The incident write-up says production runs a Nov 25 build with no unarchive, which is consistent with the
non-atomic path, but the deployed commit has not been read. Step 0 of 7.2 and DA-11 settle it.

**Found while verifying, not in the review**

- **The older backend lets an upsert carry `deletedAt`.** At `14a38ab7` `normalizeIncomingEnvelope` does not
  clear it and `persistUpdatedCase` keeps `input.sync.deletedAt` when it is set; `main` forces null. The phone
  sets it to nil today (`WebCDLSyncModels.swift:487`, `:543`). Dispatch check 2 asserts it.
- **The upsert path is version-checked inside the write on both backends** (6.4). This is what makes "upserts
  only" safe before the bundle is deployed.
- **Deleting a patient deletes that patient's cases with no archive record** (`Sources/Models.swift:126`). On
  build 677 the scan then infers archives for them. A0 blocks it for synced cases (6.1).
- **A refused dashboard `PUT` marks pending case changes as failed** on installed builds, because it runs inside
  the sync's `do` block (`WebCDLSyncManualActionRunner.swift:165-187`). Listed in 7.3.
- **A draft in an open edit form overwrites a row that a pull changed underneath it**, and the stale values then
  upload with a valid base. Closed by the "still what staff saw" check (6.2, step 1; DA-9 b).
- **Maintenance and tickets interact.** A maintenance change to a synced row would make the next real staff edit
  unverifiable. Hence the skip in 6.1, not only "no ticket".

---

## 16. Integration-owner answers to round-3 open questions (2026-12-01)

1. **Use iPhone Version off in A0:** accepted.
2. **Run-wide stops kept in A0:** accepted. Same as build 677. Isolation ships in B.
3. **Edits to restored cases wait for Release B:** accepted. Restore is admin-only, with a typed count.
4. **Maintenance skips synced cases:** accepted. No clinic process depends on it changing synced cases.
5. **No local hide or delete for synced cases:** accepted.
6. **Fleet:** open. Tina must answer.
7. **Production backend facts:** open. The integration owner reads the deployed SHA once Tina authorizes access to
   the Render workspace.
8. **Web desk UI:**
   - On `main`, the case detail page has Archive (`web/src/pages/CaseDetailPage.tsx:350`, admin, hidden while an
     edit is queued) and an Import page (`web/src/App.tsx:1899`).
   - The archive UI landed on 2026-11-27, so a Nov 25 production web build likely lacks it.
   - **A0 therefore depends on a web deploy** (WEB-19a and WEB-19b, plus the R1 release condition) before phone
     archive is removed. Otherwise staff would have no way to archive.
   - Ship order: backend bundle, then web, then A0.
9. **Account freeze between the bundle deploy and A0:** no standing freeze, only around risky steps.
10. **Refusal-code decoding:** stays in A0.
11. **Stale dashboard panel until Release C:** accepted.
12. **Why build 663 opened an empty store:** still unknown. B1's read-only candidate-location view helps diagnose it.

---

## 17. Review round 3 and integration-owner decision (2026-12-01)

**Review round 3** (gpt-6.2-astra, read-only, sha256 46F082F3…):
- **A0: redesign needed for edit preservation.**
- **B: ready with listed changes**, conditional on the A0 fixes.

**What round 3 confirmed.** Every round-2 **critical** finding (C1–C3) and H4, H9 and H10 are eliminated for A0 builds. Upserts are
version-checked atomically on both backends: a web commit at v8 survives a phone push based on v7.

**Production facts, read from Render after the review:**
- The backend is live at `7ce4d0bd` (Nov 25).
- Its archive path still has the check-then-reread race: `cdlCaseSyncService.ts:508–513` → `cdlCaseService.ts:176–195`.
- It doesn't advertise the device-record marker and has no write pause.
- The web is live at `63862417` (Aug 24), which predates WEB-16.
- Tina confirmed hers is the **only phone** on live clinic data.
- Details: `ccm-lanes/reviews/production-facts-2026-12-01.md`.

**Round-3 findings and disposition.** This is the third round, so design review pauses here (conductor rule).

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | High | A0's journal keeps fingerprints, not values. It can't rebuild a saved edit after the store is lost. The Settings hook runs after `replaceRecords`. | A0 makes **no recovery promise** beyond build 677. Its guarantee is server safety. Value-preserving journal, correct hook order and abort-on-journal-failure move to the **first B unit**. A0 must not reorder `replaceRecords` in a way that loses more than 677 does. |
| 2 | High | An unticketed staff edit (a restored row, or one queued on 677) can be replaced by automatic Use Web. | **In A0:** automatic Use Web skips any row whose local fingerprint differs from the ledger's last confirmed projection, ticketed or not. It revalidates the live row immediately before applying. This is a small rule. Preserving displaced values goes to B. |
| 3 | High | Scope: a form opened under account A can save as B. A late pull or acknowledgement after a switch or disconnect lands in the shared store. | **In A0:** bind the displayed base and every in-flight request to a connection generation, and recheck it at Save, dispatch, response merge and before applying a pull. Practical exposure is low with one phone and one account, but the check is cheap. |
| 4 | High | A backend restore can produce different content at the same version. Version checks can't detect it. | **Operational rule, plus the bundle:** before any backend database restore, freeze phone writes server-side (BE-31b), and keep them frozen until the epoch-capable backend is live and the phone has re-baselined. A0 may ship before the epoch bundle **only** under that rule. |
| 5 | High | A staff Save can normalize an untouched synced field, such as clearing `cdlFollowUpRecordedAt` on a priority-only edit. Receive and walk-over ticket boundaries. | **In A0:** a per-action allow-list of synced fields. The ticket records the changed fields, and dispatch refuses (holds) a body that changes a field outside the action's list relative to the ticket base. Receive tickets inside the service commit; walk-over validates every row before mutating any. |
| 6 | Medium | The patient-delete claim names the wrong model (`CaseRecord`, not `CDLCaseLog`). | Correct the claim. A0's archive ban stands regardless. |
| BE | High | A per-account freeze can't identify the uploader on phone import routes. | BE-31: **a global legacy phone-import hold while any freeze is active**, plus a session-owner freeze checked before claim. Test different creator and uploader accounts. |
| BE | — | Rollout order. | **Backend bundle → verified web (archive and import UI) → A0 → minimum-build floor.** Don't drain the 677 queue blindly: inspect it first, and freeze the account during risky steps. DA-11 asserts the DB state and the HTTP outcome separately, against the deployed `7ce4d0bd` artifact, not `14a38ab7`. |

**Next:**
- Implement the **BE-31 backend bundle** first. It is server-side containment for build 677, which is what's actually installed.
- In parallel, revise A0's slice text for findings 2, 3, 5 and 6 before any phone code is written.
- Release B carries finding 1 and the round-3 B items.

### 17.1 BE-31 review outcome (2026-12-01)

- **High: doctor-contact authority feed.** Build 677 reads `GET /v1/doctor-contacts` with no marker check and can
  remove or replace doctor contacts that exist only on the phone. Production `7ce4d0bd` has no such route.
  **Fixed:** the new `DOCTOR_CONTACT_AUTHORITY_FEED_ENABLED` setting, default off, keeps `GET`, `PUT` and `DELETE`
  at 404 even when `DOCTOR_CONTACT_SYNC_ENABLED` is on.
- **Medium: the freeze is environment-only.** §7.2 asked for an audited admin endpoint. **Owner decision:** accept the
  environment-only freeze for now.
  - Production runs one Render instance, and a settings change restarts it in about a minute.
  - The runbook describes the restart and drain step.
  - An audited freeze endpoint is queued as BE-31e. Build it before a second instance or a second phone is added.
