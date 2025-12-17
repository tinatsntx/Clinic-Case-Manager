# Clinic Case Manager Agent (iOS • SwiftUI • SwiftData)

A small, self-contained iPhone app that demonstrates a **Clinic Case Manager Agent**. It includes:

- Patient registry (de-identified label: `LASTNAME FIRST_INITIAL LAST4`, where `LAST4` is the last 4 digits of the DoD ID from the work ticket)
- Tasks with due dates and status
- Notes and simple appointments
- A lightweight, on-device **Agent** that can convert natural instructions into tasks/notes via simple rules
- Sample data seeding for instant exploration
- Optional biometric **App Lock**
- Basic file protection configuration applied to app's Documents directory

> **Platform:** iOS 17+ (SwiftUI, SwiftData).  
> **Xcode:** 15+ recommended.

> **Compliance notice:** This sample is for demonstration only and is **not** a complete HIPAA-compliant system. You are responsible for security, privacy, and regulatory compliance in production.

---

## Quick start

1. Open Xcode and create a new iOS **App** project named `ClinicCaseManagerAgent` using **SwiftUI** lifecycle. Minimum iOS 17.
2. In the created project, add the files from `Sources/` into your Xcode target:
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
   - `AppLock.swift`
   - `FileProtection.swift`
3. Build & run on an iPhone simulator or device. The app seeds sample data on first launch.
4. Visit the **Agent** tab and try messages like:
   - `follow up with DOE J 1234 in 3 days about lab results`
   - `create task call DOE J 1234 tomorrow`
   - `add note for DOE J 1234: discussed benefits application`
   - `schedule appointment for DOE J 1234 on 2025-11-05 14:00 at Clinic A`

---

## What the Agent understands (rule-based demo)

- `follow up with <patient label> in <N> days`
- `create task <title> [for <patient label>] [tomorrow|in <N> days|on YYYY-MM-DD [HH:MM]]`
- `add note [for <patient label>]: <free text>`
- `schedule appointment [for <patient label>] on YYYY-MM-DD [HH:MM] [at <location>]`

If a patient name is omitted, the agent logs a general task/note without patient linkage.

---

## Next steps / Production hardening

- Replace `RuleBasedAgentService` with a server-backed LLM agent; keep the same `AgentService` protocol.
- Add authentication, encrypted at-rest storage, and secure sync if you need multi-device access.
- Expand the data model (insurance, eligibility, referrals, documents). Consider FHIR resources for interoperability.
- Add audit logs and role-based access control.
