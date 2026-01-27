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
- Optional **CDL case tracking**, including OCR import and Google Sheets posting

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
   - `Models_CDL.swift`
   - `DashboardView.swift`
   - `CDLCasesView.swift`
   - `CDLCaseDetailView.swift`
   - `DailySummaryView.swift`
   - `PatientsView.swift`
   - `PatientDetailView.swift`
   - `SettingsView.swift`
   - `TasksView.swift`
   - `AgentView.swift`
   - `AgentService.swift`
   - `CDLParsers.swift`
   - `SheetsService.swift`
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

## CDL cases & daily summary

The app includes a lightweight CDL case tracker that supports:

- Logging incoming/outgoing CDL cases (direction, status, provider, patient label)
- Capturing product, tooth/arch, return date, and notes
- Flagging cases that are **at‑CDL** longer than 7 days
- Importing paperwork via photo/OCR (optional)

Open the **CDL** tab to add and review cases. Use **Settings → Google Sheets Webhook**
to configure an Apps Script endpoint for posting a case summary when a record is saved.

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
