import Foundation
import SwiftData
import SwiftUI

struct DoctorContactEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    let doctor: DoctorContact?
    let onSaved: (() -> Void)?

    @State private var name: String
    @State private var emailTo: String
    @State private var emailCC: String
    @State private var phone: String
    @State private var sendDailyReport: Bool
    @State private var preferredTimezone: String
    @State private var validationMessage: String?

    init(doctor: DoctorContact?, onSaved: (() -> Void)? = nil) {
        self.doctor = doctor
        self.onSaved = onSaved
        _name = State(initialValue: doctor?.name ?? "")
        _emailTo = State(initialValue: doctor?.emailTo ?? "")
        _emailCC = State(initialValue: doctor?.emailCC ?? "")
        _phone = State(initialValue: doctor?.phone ?? "")
        _sendDailyReport = State(initialValue: doctor?.sendDailyReport ?? true)
        _preferredTimezone = State(initialValue: doctor?.preferredTimezone ?? "America/Chicago")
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
                }

                if let validationMessage {
                    Section {
                        Text(validationMessage)
                            .font(.caption)
                            .foregroundStyle(.orange)
                    }
                }
            }
            .navigationTitle(title)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }
                }
            }
        }
    }

    private func save() {
        let trimmedName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            validationMessage = "Doctor name is required."
            return
        }
        let toList = DoctorDailyReportService.parseEmailList(emailTo)
        guard !toList.isEmpty else {
            validationMessage = "Enter at least one valid recipient email in Email To."
            return
        }

        let normalizedCC = DoctorDailyReportService.parseEmailList(emailCC).joined(separator: ",")
        let tz = preferredTimezone.trimmingCharacters(in: .whitespacesAndNewlines)
        if !tz.isEmpty, TimeZone(identifier: tz) == nil {
            validationMessage = "Timezone must be a valid identifier (for example America/Chicago)."
            return
        }

        if let doctor {
            doctor.name = trimmedName
            doctor.emailTo = toList.joined(separator: ",")
            doctor.emailCC = normalizedCC.isEmpty ? nil : normalizedCC
            doctor.phone = phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : phone.trimmingCharacters(in: .whitespacesAndNewlines)
            doctor.sendDailyReport = sendDailyReport
            doctor.preferredTimezone = tz.isEmpty ? "America/Chicago" : tz
            doctor.updatedAt = .now
        } else {
            let created = DoctorContact(
                name: trimmedName,
                emailTo: toList.joined(separator: ","),
                emailCC: normalizedCC.isEmpty ? nil : normalizedCC,
                phone: phone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : phone.trimmingCharacters(in: .whitespacesAndNewlines),
                sendDailyReport: sendDailyReport,
                preferredTimezone: tz.isEmpty ? "America/Chicago" : tz
            )
            modelContext.insert(created)
        }

        do {
            try modelContext.save()
            onSaved?()
            dismiss()
        } catch {
            validationMessage = "Could not save doctor contact: \(error.localizedDescription)"
        }
    }
}
