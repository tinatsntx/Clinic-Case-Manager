# Clinic Case Manager Agent (iOS • SwiftUI • SwiftData)

A small, self-contained iPhone app that demonstrates a **Clinic Case Manager Agent**. It includes:

- Patient registry (de-identified label: `LASTNAME FIRST_INITIAL LAST4`, where `LAST4` is the last 4 digits of the DoD ID from the work ticket)
- Tasks with due dates and status
- Notes and simple appointments
- A lightweight, on-device **Agent** that can convert natural instructions into tasks/notes via simple rules
- Optional photo-based **DoD ID last4** extraction from a scanned ticket (on-device OCR)
- Sample data seeding for instant exploration
- Optional biometric **App Lock**
- Basic file protection configuration applied to app's Documents directory

> **Platform:** iOS 17+ (SwiftUI, SwiftData).  
> **Xcode:** 15+ recommended.

> **Compliance notice:** This sample is for demonstration only and is **not** a complete HIPAA-compliant system. You are responsible for security, privacy, and regulatory compliance in production.

---

## Quick start

This repo doesn't include an `.xcodeproj`. Create one and add the source files:

1. Open Xcode and create a new iOS **App** project named `ClinicCaseManagerAgent` using **SwiftUI** lifecycle. Minimum iOS 17.
2. In the created project, add these files from `Sources/` into your Xcode target:
   - `ClinicCaseManagerAgentApp.swift`
   - `RootView.swift`
   - `Models.swift`
   - `Seed.swift`
   - `DashboardView.swift`
   - `PatientsView.swift`
   - `PatientDetailView.swift`
   - `TasksView.swift`
   - `AgentView.swift`
   - `AgentService.swift`
   - `RuleBasedAgentService.swift`
   - `DodIdParser.swift`
   - `OcrParser.swift`
   - `AppLock.swift`
   - `FileProtection.swift`
3. Build & run on an iPhone simulator or device. The app seeds sample data on first launch.

---

## Using the DoD scan

- Go to **Patients** → **+** (New Patient).
- Under **Work ticket scan**, select a ticket photo, then tap **Extract DoD ID last4**.
- The app does not store the ticket image or OCR text—only the last4 you save.

---

## CDL workflow (cases + daily summary)

### Access CDL cases
- Open the **CDL** tab in the tab bar to view **CDL Cases**.
- Use **Open only** and **at‑CDL older than 7 days** to filter, and use **Search cases…** to find by patient, provider, case type, product, notes, or doc case ID.
- Tap **＋** to add a case manually, or the **doc.text.viewfinder** button to import paperwork (OCR) and save as “Received from CDL.”

### Access Daily Summary
- Open the **Summary** tab to view the **Daily Summary** dashboard.
- Pick a date to see totals, turnaround averages, watch‑outs (overdue at‑CDL, reworks), and a pre‑filled provider email draft you can copy.

### CDL case data captured
CDL cases store the core fields below (plus timestamps and optional metadata). At minimum you’ll see:
- **Status** (ex: `at‑CDL`, `Received from CDL`, `completed`)
- **Provider** (doctor)
- **Patient label / ID** (pan label format)
- **Case type** (e.g., C/C)
- **Product** (optional)
- **Priority** (routine/rush)
- **Direction** (incoming/outgoing)
- **Requested return date**
- **Sent to CDL** date (and optional **received from CDL** / **completed** dates)
- Optional details: delivery mode, digital case flag, doc case ID, tooth, shade, notes, attachments, and review flag

---

## Sheets webhook (SettingsView)

To enable Google Sheets posting:
1. Open the **Settings** tab.
2. Under **Google Sheets Webhook**, paste your **Apps Script Web App URL**.
3. Toggle **Auto‑post to Sheets on save** if you want automatic posting.
4. Tap **Save** to persist the webhook URL and toggle.

### Payload posted to Sheets
When auto‑post is enabled, every saved CDL case posts JSON with:
- `direction` (incoming/outgoing)
- `doctor` (provider)
- `case_type`
- `priority`
- `due_date` (requested return date, ISO `yyyy-MM-dd`)
- `delivery_mode` (explicit delivery mode or inferred digital/walk‑over)
- `notes`
- `attachments` (array)

---

## What the Agent understands (rule-based demo)

- `follow up with <patient label> in <N> days`
- `create task <title> [for <patient label>] [tomorrow|in <N> days|on YYYY-MM-DD [HH:MM]]`
- `add note [for <patient label>]: <free text>`
- `schedule appointment [for <patient label>] on YYYY-MM-DD [HH:MM] [at <location>]`

Try:
- `follow up with DOE J 1234 in 3 days about lab results`
- `create task call DOE J 1234 tomorrow`
- `add note for DOE J 1234: discussed benefits application`
- `schedule appointment for DOE J 1234 on 2025-11-05 14:00 at Clinic A`

If a patient label is omitted, the agent logs a general task/note without patient linkage.

---

## Next steps / Production hardening

- Replace `RuleBasedAgentService` with a server-backed LLM agent; keep the same `AgentService` protocol.
- Add authentication, encrypted at-rest storage, and secure sync if you need multi-device access.
- Add audit logs and role-based access control.
