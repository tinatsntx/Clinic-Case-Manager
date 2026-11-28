# Stage 2 owner decisions (2026-11-28)

On 2026-11-28 Tina delegated the open Stage 2 decisions (D1–D14 in `stage2-plan-2026-11-27.md`, section 1) to the integration owner: "for my decisions go ahead and decide what is best." The decisions below are recorded with their reasons. Tina can override any of them; an override reopens the affected slices.

Some items cannot be decided here because they need Tina's accounts, money, devices or facts only she has. They are listed at the end as **actions for Tina**. Engineering continues around them.

## Release, rollback and restore

**D1. Rollback target.**
- **First promotion:** rolls back to the build that is serving now: API `7ce4d0bd` with web `63862417`. No other known-good build exists yet.
- **Before that promotion:**
  - every connected clinic iPhone must run a build that contains IP-02 (cursor recovery);
  - BE-13 ships, so updates written by the old release during a rollback window are still stamped for sync. It is migration 048, a `sync_xid` UPDATE trigger.
- **After the first promotion:** the promoted tag becomes the known-good rollback target.
- *Why:* rolling back means returning to what was last known to work, which is the build serving today. BE-13 closes the gap in which phones miss updates made during a rollback window.

**D2. Installed phone builds.**
- **Policy:** the minimum supported build is the first one that contains IP-02 and the admin-only delete changes: `656e4d9a` or later. A snapshot restore also needs IP-09: `3de2c3e2` or later. *(Corrected 2026-11-28 after the BE-17 fact-check: the earlier text said `1d716a44`, which has the admin-only delete changes but predates IP-02.)*
- A phone below that build must update before any promotion or restore.
- Disconnecting and reconnecting does not count as recovery.
- *Why:* older builds cannot recover from a cursor reset and would stop syncing.
- *Action for Tina:* report which builds are actually installed.

**D3. Web build `63862417`.**
- It is replaced at promotion. It is protected only for the rollback window, as the rollback pair with `7ce4d0bd`.
- WEB-10 therefore checks only that `63862417` works against the candidate API during that window.

**D4. Release tags.**
- Tag a candidate when it is deployed to the practice copy: `ccm-candidate-YYYYMMDD-<sha8>`.
- Tag the promoted build `ccm-release-YYYYMMDD-<sha8>`.
- Tags are pushed with the deploy and never moved.
- The current rollback target is tagged `ccm-rollback-target-7ce4d0bd` (annotated, pushed 2026-11-28, never moved). It keeps API `7ce4d0bd` reachable for the BE-14/BE-15 version-matrix job, which otherwise depended on a lane branch.

**D5. Ledger reads.**
- Approved: run the read-only `npm run migrate:verify` against the practice copy and production using a read-only database role (`default_transaction_read_only=on`, SELECT-only).
- The output is counts and labels only.
- *Action for Tina:* run it, or provide the read-only URL through the secret prompt.

**D8. A phone holds a case the restored server does not have.**
- Keep the implemented default:
  - "Use iPhone Version" re-sends the case for review.
  - "Use Web Version" removes it from that phone after an explicit confirmation, and keeps its local audit history.
- Before any restore, every phone exports a `.ccmbackup`. This is a required drill step.
- *Why:* re-sending loses nothing, and removing a case needs a deliberate confirmation.

**D9. Restore setup.**
- Use a logical export (`pg_dump`) restored into an isolated scratch database. Use point-in-time recovery as well where the Render plan includes it.
- The scratch database exists only for the drill and is deleted afterwards.
- *Action for Tina:* approve the small cost of the drill database.

## Operations and support

**D10. Write pause.**
- **Who:** only admins may pause or resume writes, which means Tina and the clinic lead.
- **During downtime:** staff record cases on the paper downtime slip and enter them after writes reopen.
- **Web desk:** shows a clear "writes are paused" banner. That is a new web slice.
- **Phones:** keep queuing locally.

**D11. Monitoring.**
- Render's health checks and notifications, plus one external uptime monitor, polling `/ready` on the practice copy and production.
- **Responders:** Tina is primary and the clinic lead is backup.
- **Alert channel:** email and SMS to both.
- Client IPs in Render logs are accepted.
- The failure drill runs only on synthetic staging and in CI, never on the practice copy (see the support runbook).
- **Health check:** approved to switch to `healthCheckPath: /ready`, in the runbook's order:
  1. deploy a `/ready`-capable backend to rehearsal while it still uses `/health`;
  2. switch the rehearsal blueprint;
  3. verify a migrate-then-deploy and a rollback stay healthy;
  4. only then switch the production blueprint.

  The blueprint is not edited ahead of the deploy, because an older backend would answer `/ready` with 404 and be marked unhealthy.
- *Action for Tina:* create the uptime-monitor account. It is a free tier, and it sends no patient data.

## Shared settings and data scope

**D6. Shared settings.**
- **Clinic-wide and server-owned:** doctor contacts (name, practice, phone and email), the lab list, the pan color palette and turnaround rules.
- **Per device:** sync connection, app lock, display preferences and diagnostics.
- **Editing:** admins edit on the web; phones read.
- **Turnaround:** the cap stays at **90 days**. There is no change to 60, so overdue counts do not shift. There are no per-lab turnaround rules in Stage 2.
- **Pan colors:** they keep the iPhone's current model.
- **Doctor contacts:** they become server-owned. Older builds' doctor-contact pushes are version-checked, and conflicts are surfaced. Device-record push stays off until IP-08.

**D6 addendum (2026-11-28, after the BE-04/BE-05 review).** The review found that D6 as first written would drop data the phone and web already hold. These choices keep today's data representable:
- **Turnaround overrides:** any case type may have an override, as on the phone and web today. Keys are normalized (lowercase, runs of non-letters and non-digits collapsed to one space; "unspecified" allowed), with at most 200 entries and keys of at most 80 characters. Clients compare keys after the same normalization.
- **Pan colors:** a doctor's pan color is a bounded free-text name (1–40 characters, no control characters), not only the 10 built-in families. Each client derives the family from the name as it does today. One color per doctor contact, at most 500 entries.
- **Doctor contacts without an email:** these are allowed on the server. The authoritative contact has `name` (1–160, raised from 120 in the BE-04 round-2 decisions to match the legacy and CDL bounds), and optional `practice` (≤120), `phone` (≤40) and `email` (≤200, valid when present). The legacy iPhone push schema stays email-required, so older builds are unchanged.
- **Creating and removing contacts:** an admin creates a contact with `PUT /v1/doctor-contacts/:id` and `If-Match: "0"` on a new UUID, and removes one with `DELETE` and `If-Match`, which writes a tombstone. The audit actions are `doctor_contact_web_create`, `doctor_contact_web_update` and `doctor_contact_web_delete`. They are added in BE-08's superset.
- **Contact feed:** a GET without `since` is an authoritative snapshot of live contacts, paged at up to 200 with `nextCursor`, without tombstones. A `since` read also returns tombstones. A stale or invalid cursor returns 410 `{ "error": "cursor_reset" }`, and the phone then re-reads the snapshot. A contact the phone got from the server that is missing from the snapshot is removed locally, unless it has unsent local edits, in which case it is held for review. Contacts that only exist on the phone stay local until an admin creates them on the server.
- **Rejected push items:** a repeated `stableId` rejects the second and later copies per item with `duplicate_stable_id`. An `updateSource` other than `"iphone"` is a 400 for the whole batch, as the existing web PUT does.
- **Lab list:** names are unique without regard to case. Clients always offer the built-in default lab "CDL" even when the list is empty. Existing cases whose lab is not on the list stay valid.

**D7. Patient projection scope.** Unchanged: `displayKey`, last 4 and risk only. Widening it would need the PHI gate and is not part of Stage 2.

## Shared workstation and access

**D12. Shared workstation.**
- **Drafts:**
  - Case drafts may be kept in the browser's IndexedDB, scoped to the signed-in user (the v2 scope).
  - They expire after 12 hours and are deleted when that user discards or explicitly signs out.
  - They are never shown to another user, and the first user can recover them later (script 8).
- **Idle lock:** after **10 minutes** idle, the desk shows a "sign in again" lock screen. That is a lock, not a full sign-out; the session ends at its own expiry or on explicit sign-out.
- **Offline edits to existing cases:** these queue (WEB-16).
- **Sign-out:** uses the identity provider's end-session endpoint with a post-logout redirect to the desk. Re-sign-in after a lock uses `prompt=login`.

**D13. Doctor links and access.**
- **Doctor link:** an in-app table, where an admin maps a login to a doctor.
- **Viewing:** all staff can view all cases.
- **Editing:** operators and admins edit, receive and send to rework. Viewers read only.
- **"My cases":** the doctor link drives the default "My cases" filter. It does not restrict access.
- **Revocation:** takes effect on the next request (server-side role check), and within one token lifetime at worst.
- **Coverage grants:** deferred.
- *Why:* a small clinic gains little from per-doctor walls, and they would slow covering for each other.

**D14. iPhone setup.**
- **Connection:** first sign-in approves the phone and turns on foreground sync automatically.
- **Screens:** engineering screens (diagnostics, CaseProof, sync internals) are hidden from non-admins. "Admin" means the backend `admin` role.
- **Attribution:** every change records the signed-in person's display name or email. On a connected phone, editing requires a signed-in session. Local-only phones are unchanged.
- **Technician field:** stays separate from the signed-in person.
- **App lock:**
  - on by default, and staff cannot turn it off;
  - it requires a device passcode;
  - no MDM is assumed.
- **Backups:** encrypted with a clinic backup passphrase that Tina holds in her password manager. They are saved to Files.
- **Export compliance:** confirmed, `ITSAppUsesNonExemptEncryption=false`. The app uses only standard HTTPS/TLS, Keychain and hashing.
- **Background refresh:** wanted. The data protection class is "complete until first user authentication".
- *Action for Tina:* the Entra tenant and app registration for the staff build, the practice-copy URL, and staff accounts and roles.

## Actions for Tina (not decisions)

| Item | Why it needs Tina |
|---|---|
| C1 | Apple Developer Program as an organization (D-U-N-S number), Team ID, App Store Connect app, API key as runner secrets |
| C2 | The second staff member's Apple ID or device |
| E1 | Deploy the practice copy on Render (cost and deploy rights) |
| D9 | Approve the drill database |
| D11 | Create the uptime-monitor account |
| D2 | List the installed iPhone builds |
| D5 | Run, or provide the read-only URL for, the production ledger check |
| P1, P2 | Two physical iPhones; the shared workstation and fictional staff accounts for the timed run |
| Photos | The lab-card photos (see `lab-card-photos/README.md`) |
| Eddie | The CaseProof browser check is flaky. Pass the CaseProof-lane notes in `shared-files.md` to Eddie |

## Slices these decisions unblock

| Lane | Slices |
|---|---|
| Backend | BE-13 (migration 048), BE-04 (contract), BE-05/06 (clinic settings), BE-08–10 (version-checked device records), BE-23 (staff–doctor link). BE-24 needs no per-doctor policy beyond the role check (D13) |
| Web | WEB-04b (durable per-user drafts), WEB-05 (10-minute idle lock), WEB-06 (complete sign-out, after BE-07), writes-paused banner (D10), WEB-08 (after BE-06), WEB-14 (after BE-23) |
| iPhone | IP-03 (identity on every change), IP-04 (app lock on by default), IP-11a/11b (hide engineering screens, first-run setup), IP-05b (encrypted backup), IP-06 (after BE-06) |
| Deploy | `healthCheckPath: /ready` in the rehearsal blueprint at the next rehearsal deploy (after a `/ready`-capable backend is running), then production after rehearsal |
