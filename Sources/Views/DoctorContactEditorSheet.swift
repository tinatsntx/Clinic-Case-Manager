import Foundation
import SwiftData
import SwiftUI

struct DoctorContactEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext
    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @StateObject private var labSettings = LabSettingsService.shared

    let doctor: DoctorContact?
    let onSaved: (() -> Void)?

    @State private var name: String
    @State private var emailTo: String
    @State private var emailCC: String
    @State private var phone: String
    @State private var casePanColor: String
    @State private var sendDailyReport: Bool
    @State private var preferredTimezone: String
    @State private var validationMessage: String?

    init(doctor: DoctorContact?, initialName: String = "", onSaved: (() -> Void)? = nil) {
        self.doctor = doctor
        self.onSaved = onSaved
        _name = State(initialValue: doctor?.name ?? initialName)
        _emailTo = State(initialValue: doctor?.emailTo ?? "")
        _emailCC = State(initialValue: doctor?.emailCC ?? "")
        _phone = State(initialValue: doctor?.phone ?? "")
        _casePanColor = State(initialValue: doctor.flatMap { LabSettingsService.shared.panColor(for: $0) } ?? "")
        _sendDailyReport = State(initialValue: doctor?.sendDailyReport ?? true)
        _preferredTimezone = State(initialValue: doctor?.preferredTimezone ?? "America/Chicago")
    }

    private var isClinicContact: Bool {
        doctor.map(clinicSettings.manages) ?? false
    }

    private var isClinicPanColor: Bool {
        doctor.map(clinicSettings.managesPanColor) ?? false
    }

    private var canSave: Bool {
        doctor.map(clinicSettings.canEditContact) ?? true
    }

    private var title: String {
        doctor == nil ? "Add Doctor" : "Edit Doctor"
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Doctor") {
                    TextField("Name", text: $name)
                    TextField("Email To (comma separated)", text: $emailTo)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                    TextField("Email CC (optional)", text: $emailCC)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                    TextField("Phone (optional)", text: $phone)
                        .keyboardType(.phonePad)
                    TextField("Timezone", text: $preferredTimezone)
                        .textInputAutocapitalization(.never)
                    Toggle("Send daily report", isOn: $sendDailyReport)
                    if isClinicContact {
                        Text("Set by clinic admin").foregroundStyle(.secondary)
                    }
                }
                .disabled(isClinicContact)

                Section {
                    TextField("Case pan color", text: $casePanColor)
                        .textInputAutocapitalization(.words)
                        .disabled(isClinicPanColor)
                    if isClinicPanColor {
                        Text("Set by clinic admin").foregroundStyle(.secondary)
                    } else {
                        Text("Use clear labels like Metal, Red, Pink, Purple, Blue, Yellow, Black, White, or Green so Quick Log can match the photo.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                if let validationMessage {
                    Section {
                        Text(validationMessage)
                            .font(.caption)
                            .foregroundStyle(ClinicVAColor.statusDueSoon)
                    }
                }
            }
            .clinicScreenSurface()
            .navigationTitle(title)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }.disabled(!canSave)
                }
            }
        }
    }

    @MainActor
    private func save() {
        guard canSave else { return }
        if isClinicContact, let doctor {
            do {
                guard try labSettings.setLocalPanColor(
                    casePanColor, for: doctor, clinic: clinicSettings, in: modelContext
                ) else { return }
                labSettings.saveSettings()
                onSaved?()
                dismiss()
            } catch {
                validationMessage = "Could not save doctor contact: \(error.localizedDescription)"
            }
            return
        }

        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            validationMessage = "Doctor name is required."
            return
        }
        let trimmedTo = emailTo.trimmingCharacters(in: .whitespacesAndNewlines)
        let toList = DoctorDailyReportService.parseEmailList(emailTo)
        if !trimmedTo.isEmpty, toList.isEmpty {
            validationMessage = "Email To must contain valid email addresses separated by commas."
            return
        }

        let normalizedCC = DoctorDailyReportService.parseEmailList(emailCC).joined(separator: ",")
        let tz = preferredTimezone.trimmingCharacters(in: .whitespacesAndNewlines)
        if !tz.isEmpty, TimeZone(identifier: tz) == nil {
            validationMessage = "Timezone must be a valid identifier (for example America/Chicago)."
            return
        }

        let originalDoctorName = doctor?.name
        if let doctor {
            doctor.name = trimmedName
            doctor.emailTo = trimmedTo.isEmpty ? "" : toList.joined(separator: ",")
            doctor.emailCC = normalizedCC.isEmpty ? nil : normalizedCC
            doctor.phone = phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : phone.trimmingCharacters(in: .whitespacesAndNewlines)
            doctor.sendDailyReport = sendDailyReport
            doctor.preferredTimezone = tz.isEmpty ? "America/Chicago" : tz
            doctor.updatedAt = .now
        } else {
            let created = DoctorContact(
                name: trimmedName,
                emailTo: trimmedTo.isEmpty ? "" : toList.joined(separator: ","),
                emailCC: normalizedCC.isEmpty ? nil : normalizedCC,
                phone: phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : phone.trimmingCharacters(in: .whitespacesAndNewlines),
                sendDailyReport: sendDailyReport,
                preferredTimezone: tz.isEmpty ? "America/Chicago" : tz
            )
            modelContext.insert(created)
        }

        do {
            try modelContext.save()
            if !isClinicPanColor, let originalDoctorName,
               DoctorDailyReportService.doctorIdentityKey(originalDoctorName) != DoctorDailyReportService.doctorIdentityKey(trimmedName) {
                labSettings.setPanColor("", forDoctorName: originalDoctorName)
            }
            if !isClinicPanColor { labSettings.setPanColor(casePanColor, forDoctorName: trimmedName) }
            labSettings.saveSettings()
            onSaved?()
            dismiss()
        } catch {
            validationMessage = "Could not save doctor contact: \(error.localizedDescription)"
        }
    }
}
