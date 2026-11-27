# Dec 11 desk run-through (Stage 1 exit)

Manual pass on the combined candidate before the Dec 11 demo. It checks the Stage 1 exit criteria in the readiness plan by hand. CI covers the same loop automatically; this pass is with real people and browsers.

Use fictional data only. Patient **SYNTHETIC, SAM** (or any SYNTHETIC/SAMPLE name) and dentist **Sample Alpha**. No real patients.

## Before you start

- **Candidate:** the latest combined candidate in `docs/lanes/shared-files.md`. Write its SHA at the top of your notes.
- **People:** two. **A** is the coordinator, signed in as admin. **B** is the receiver, signed in as an operator. Use two computers, or two separate Chrome profiles.
- **Phone:** an iPhone with the candidate build, for the phone subchecks at the end.
- **Notes:** for each step, record pass or fail, what you saw, and anything that had to be corrected. A step that fails is fixed and retested before the stage closes.

## 1. Desk loop with tracking working

1. A creates a fictional case: patient, doctor, lab, requested return date and case type.
2. B finds the same case and receives it.
3. Both A and B refresh. Both see the received status and a history entry naming B.
4. Repeat with a second case. This time B sends it to rework instead of receiving it. After refreshing, both see rework and its history.

## 2. Desk loop with tracking unavailable

1. On B's computer, open Chrome DevTools > Network > **Request blocking**, then block `*/v1/improvement/events/batch*`.
2. Repeat step 1.2 to step 1.4 with new cases.
3. Receive and rework still save promptly, and the status shows without waiting on tracking. Remove the block afterwards.

## 3. Offline save survives reopening

1. On A's computer, open DevTools > Network and set the throttle to **Offline**.
2. Create a fictional case. It shows as queued or pending, not "saved".
3. Close the tab and reopen the site, still offline. The queued case is still there.
4. Go back online. The case sends once, and B sees it after refreshing. There is no duplicate.

## 4. Storage failure is visible and retryable

1. Make browser storage fail for the site. One way is Chrome site settings: set **On-device site data** to "Don't allow" for the clinic site, then reload.
   - This method has not yet been confirmed on the practice copy. If sign-in also stops working, note it and tell Claude.
2. Try to save a case offline. The user sees a failure they can retry, never "saved".
3. Restore the setting and retry. The save goes through.

## 5. Phone subchecks (scripts 1, 2, 6 and 13)

- **Note preservation (script 1):** save a staff note longer than 500 characters with more than eight line breaks. Reopen it, and after a backup and restore check that it is still identical.
- **Archive permissions and audit (script 2):**
  - As an operator, try to archive a case by editing it, in a batch, through sync and with the archive action. Every attempt is refused.
  - As admin, archive the case. Its history records who archived it, which case and the archive action.
  - A viewer or operator can't open the archived case's contents.
- **Canceled swipe (script 6):** swipe to delete a case, cancel, and reopen the app. The case, its status and its history are intact.
- **Empty first install (script 13):** a fresh install starts with no sample patients or cases.

## Record

Add the candidate SHA, testers and roles, browsers and phone, results and retests to `docs/lanes/shared-files.md` under the combined candidate row. Alternatively, send them to Claude to record.
