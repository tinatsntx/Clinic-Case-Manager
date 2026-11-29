# IP-08b two-simulator acceptance

Use two fresh iPhone simulators and one disposable PostgreSQL backend on the same Mac. Use fictional names, identifiers and contact data. Run from the repository root at a commit containing IP-08c and the BE-28 version-checked backend. Prerequisites are Xcode with an installed iOS 17+ simulator runtime, XcodeGen, Docker Compose and `jq`.

## Start the backend

In a Mac terminal at the repository root, create a Compose project with its own database and publish the API on Mac loopback. The stack migrates and seeds synthetic cases on startup.

```bash
export IP08_REPO="$PWD"
IP08_DIR="$(mktemp -d)"
IP08_PROJECT="ccm-ip08-$(date -u +%Y%m%d%H%M%S)"
cat > "$IP08_DIR/compose.yml" <<'YAML'
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: ccm_sync
      POSTGRES_USER: ccm_sync
      POSTGRES_PASSWORD: ccm_sync_dev
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ccm_sync -d ccm_sync"]
      interval: 2s
      timeout: 5s
      retries: 30
  sync-backend:
    build:
      context: "${IP08_REPO}/sync-backend"
    environment:
      NODE_ENV: development
      PORT: "8788"
      DATABASE_URL: postgres://ccm_sync:ccm_sync_dev@postgres:5432/ccm_sync
      RUN_MIGRATIONS_ON_START: "true"
      SEED_SYNTHETIC_DATA: "true"
      AUTH_MODE: token
      DEV_AUTH_ENABLED: "true"
      IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "true"
      PATIENT_SYNC_ENABLED: "true"
      TASK_ITEM_SYNC_ENABLED: "true"
      OPERATIONAL_ASSET_SYNC_ENABLED: "true"
      CLINIC_SETTINGS_SYNC_ENABLED: "true"
      DOCTOR_CONTACT_SYNC_ENABLED: "true"
      LOG_LEVEL: info
    ports:
      - "127.0.0.1:8788:8788"
    depends_on:
      postgres:
        condition: service_healthy
volumes:
  pgdata:
YAML

ip08_compose() { docker compose -p "$IP08_PROJECT" -f "$IP08_DIR/compose.yml" "$@"; }
ip08_compose up --build -d
API=http://127.0.0.1:8788
curl -fsS --retry 30 --retry-connrefused --retry-delay 2 "$API/health"
```

Dev authentication takes precedence when `DEV_AUTH_ENABLED=true`. Each request supplies its own `X-Dev-User` and `X-Dev-Role`. With dev auth off, `AUTH_MODE=token` accepts one `SYNC_API_TOKEN` and maps it to one `SYNC_API_ACTOR_ID` and `SYNC_API_ROLE`, so it cannot represent both users in one process.

```bash
for actor in synthetic-ip08-alice synthetic-ip08-bob; do
  curl -fsS -H "X-Dev-User: $actor" -H 'X-Dev-Role: admin' "$API/v1/me" |
    jq -e --arg actor "$actor" 'select(.id == $actor and .role == "admin" and .authMode == "dev")'
done
for resource in patients task-items operational-assets; do
  curl -fsS -H 'X-Dev-User: synthetic-ip08-alice' -H 'X-Dev-Role: admin' \
    "$API/v1/sync/$resource" | jq -e '.pushContract == "version-checked-v1"'
done
```

Expect both actor checks and all three capability checks to succeed before proceeding. Keep doctor-contact sync enabled for this run so the log check covers an available backend push route.

## Install and connect both simulators

Create two fresh iPhone simulators in Xcode’s **Window > Devices and Simulators > Simulators**. List the devices, then substitute their distinct UDIDs below.

```bash
xcrun simctl list devices available
A='<Alice simulator UDID>'
B='<Bob simulator UDID>'
test "$A" != "$B" || exit 1
xcrun simctl boot "$A"
xcrun simctl boot "$B"
xcrun simctl bootstatus "$A" -b
xcrun simctl bootstatus "$B" -b
open -a Simulator

xcodegen generate --spec project.yml
xcodebuild -project ClinicCaseManagerAgent.xcodeproj -scheme ClinicCaseManagerAgent \
  -configuration Debug -sdk iphonesimulator -destination "id=$A" \
  -derivedDataPath "$IP08_DIR/build" build
APP="$IP08_DIR/build/Build/Products/Debug-iphonesimulator/ClinicCaseManagerAgent.app"
BUNDLE=com.tinatsntx.cliniccasemanageragent
xcrun simctl install "$A" "$APP"
xcrun simctl install "$B" "$APP"
xcrun simctl launch "$A" "$BUNDLE"
xcrun simctl launch "$B" "$BUNDLE"
```

Build with Xcode's default local simulator signing ("Sign to Run Locally"; no Apple ID or team is needed). Do not pass `CODE_SIGNING_ALLOWED=NO`: an unsigned simulator app has no Keychain access, so it cannot save the session token ("Secure token storage failed"), and the unreadable Keychain also hides the first-run page (found on the Mac verification run at `b586ed4a`, 2026-11-29).


If App Lock prompts for Face ID, select that device’s Simulator window, enable **Features > Face ID > Enrolled**, then choose **Matching Face** when the prompt appears. Use the Simulator authentication prompt if the runtime presents a simulated passcode. Repeat for each simulator.

On both phones, choose **Use this phone without a clinic connection** on the first-run page to reach Settings. Open **Settings > Sync & Import > Open live two-way sync**. The normal simulator app uses the real HTTP client. Launch it with the commands above, without UI-test arguments.

| Setting | Simulator A | Simulator B |
| --- | --- | --- |
| Backend API URL | `http://127.0.0.1:8788` | `http://127.0.0.1:8788` |
| Local account label | `synthetic-ip08-alice` | `synthetic-ip08-bob` |
| Session token | `simulator-dev:synthetic-ip08-alice` | `simulator-dev:synthetic-ip08-bob` |

Tap **Save Connection Settings** on each phone and wait for the backend role check. Under **Sync target approval**, turn on **Approve this iPhone for this backend**. Keep **Push patients, tasks and assets** on. Keep foreground auto-sync and both background sync switches off on both phones so you control when each device reads and writes. Tap **Resume Manual Sync**, then **Sync Now** on each phone and wait for both runs to finish.

## Run the six checks

1. **Shared task.** On A, go to **Tasks > New Task**, enter `Synthetic IP08 task`, leave it **Unassigned**, turn off **Set due date**, and save. Run **Sync Now** on A, then on B. Find the pending task on both under the **All** filter. A retains its local title. B displays **Clinic task** because the shared projection omits the title. Record the task’s stable UUID, starting sync version and status from `GET /v1/sync/task-items`, using one of the dev header pairs above.
2. **Conflicting status edits.** Before syncing either phone, swipe right on A’s task and tap **Start**. Swipe left on B’s copy and tap **Done**. Run **Sync Now** on A first, then B. Record the order, A’s uploaded `inProgress` status, B’s retained local `completed` status and the stable UUID. Both edits must come from the version recorded in step 1.
3. **Needs review.** On B, go to **Home**, open the **records need review** banner and verify that the **Needs review** screen lists `status` as the changed field. Capture the banner and review row. The review row’s field list must omit both status values, titles and patient data. Leave **Identify phone record** closed for this capture.
4. **Resolve both ways.** On B, choose **Keep mine** and confirm. Run **Sync Now** on B to upload its rebased edit, then on A to receive it. Check that both show `completed` and B’s review clears. From that common version, choose **Start** on A and **Reopen** on B before either syncs. Sync A, then B. On B, choose **Use clinic copy** and confirm. Check both now show `inProgress` and the review clears. Record both actions and server status/version after each. A preserved its accepted update until B chose to replace it in the first round. B kept its pending edit until explicitly choosing the clinic copy in the second round.
5. **D7 patient edit arrives.** On A, open **Patients > New Patient** and enter last name `SYNTHETIC`, initial `S`, last four `1234` and risk **Low**. Save and sync A, then B. On A, open that patient, tap **Edit**, change the last four to `5678` and risk to **High**, then save and sync A, then B. Record the stable UUID, B’s updated identity display and High risk. Check the matching `GET /v1/sync/patients` entry for `displayKey`, exact four-digit `last4`, `riskLevel` and the new version. Confirm the record omits full identifiers, birth date, phone, email and insurance.
6. **No phone doctor-contact push.** On A, go to **Settings > Doctors > Add doctor contact**, save a fictional name and use `ip08@example.invalid` if needed. Leave report sending off. Run **Sync Now** on both phones. Save the backend log and check it contains patient and task pushes and zero doctor-contact pushes. A missing or empty log cannot pass this step.

```bash
ip08_compose logs --no-color --no-log-prefix sync-backend > "$IP08_DIR/backend.log"
jq -Rr 'fromjson? | select(.req.method == "POST") | .req.url' "$IP08_DIR/backend.log" |
  sort | uniq -c | tee "$IP08_DIR/post-counts.txt"
grep -E ' /v1/sync/task-items/push$' "$IP08_DIR/post-counts.txt"
grep -E ' /v1/sync/patients/push$' "$IP08_DIR/post-counts.txt"
if grep -E ' /v1/sync/doctor-contacts/push$' "$IP08_DIR/post-counts.txt"; then
  echo 'FAIL: a phone sent a doctor-contact push'
fi
```

Record the repository SHA, Xcode and simulator versions, both UDIDs, timestamps and results for all six checks. Keep the task and patient UUIDs, version and status transitions, review screenshots and POST counts with the run. To confirm attribution, query the disposable database for both actors’ task events.

```bash
ip08_compose exec -T postgres psql -U ccm_sync -d ccm_sync -c \
  "SELECT timestamp, actor_id, action, record_id, changed_fields FROM audit_events
   WHERE actor_id IN ('synthetic-ip08-alice', 'synthetic-ip08-bob')
   ORDER BY timestamp;"
```

After recording the evidence, stop the disposable project with `ip08_compose down -v`. The project name scopes this command to the database created for this run.
