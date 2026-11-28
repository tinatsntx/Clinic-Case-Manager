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

    @State private var original: DoctorContactEditorDraft
    @State private var draft: DoctorContactEditorDraft
    @State private var originalPanColor: String
    @State private var casePanColor: String
    @State private var openedAsClinicContact: Bool
    @State private var validationMessage: String?

    init(doctor: DoctorContact?, initialName: String = "", onSaved: (() -> Void)? = nil) {
        self.doctor = doctor
        self.onSaved = onSaved
        let opening = DoctorContactEditorDraft(doctor, initialName: initialName)
        _original = State(initialValue: opening)
        _draft = State(initialValue: opening)
        let color = doctor.flatMap { LabSettingsService.shared.panColor(for: $0) } ?? ""
        _originalPanColor = State(initialValue: color)
        _casePanColor = State(initialValue: color)
        _openedAsClinicContact = State(initialValue: doctor.map(ClinicSettingsCache.shared.manages) ?? false)
    }

    private var isClinicContact: Bool {
        doctor.map(clinicSettings.manages) ?? false
    }

    private var isClinicPanColor: Bool {
        doctor.map(clinicSettings.managesPanColor) ?? false
    }

    private var canSave: Bool {
        guard let doctor else { return true }
        return !doctor.isDeleted && doctor.modelContext != nil && !doctor.isPendingClinicRemoval &&
            (!openedAsClinicContact || clinicSettings.canEditContact(doctor))
    }

    private var title: String {
        doctor == nil ? "Add Doctor" : "Edit Doctor"
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Doctor") {
                    TextField("Name", text: $draft.name)
                    TextField("Email To (comma separated)", text: $draft.emailTo)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                    TextField("Email CC (optional)", text: $draft.emailCC)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.emailAddress)
                    TextField("Phone (optional)", text: $draft.phone)
                        .keyboardType(.phonePad)
                    TextField("Timezone", text: $draft.preferredTimezone)
                        .textInputAutocapitalization(.never)
                    Toggle("Send daily report", isOn: $draft.sendDailyReport)
                    if isClinicContact {
                        Text("Set by clinic admin").foregroundStyle(.secondary)
                    }
                }
                .disabled(isClinicContact || openedAsClinicContact)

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
        if let doctor, doctor.id != original.revision?.id {
            validationMessage = "This contact changed identity while you were editing."
            return
        }
        if openedAsClinicContact, let doctor {
            do {
                if casePanColor != originalPanColor {
                    guard try labSettings.setLocalPanColor(
                        casePanColor, for: doctor, clinic: clinicSettings, in: modelContext
                    ) else { return }
                    labSettings.saveSettings()
                }
                onSaved?()
                dismiss()
            } catch {
                validationMessage = "Could not save doctor contact: \(error.localizedDescription)"
            }
            return
        }

        let trimmedName = draft.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedName.isEmpty else {
            validationMessage = "Doctor name is required."
            return
        }
        let trimmedTo = draft.emailTo.trimmingCharacters(in: .whitespacesAndNewlines)
        if (doctor == nil || draft.emailTo != original.emailTo), !trimmedTo.isEmpty,
           DoctorDailyReportService.parseEmailList(draft.emailTo).isEmpty {
            validationMessage = "Email To must contain valid email addresses separated by commas."
            return
        }

        let tz = draft.preferredTimezone.trimmingCharacters(in: .whitespacesAndNewlines)
        if (doctor == nil || draft.preferredTimezone != original.preferredTimezone),
           !tz.isEmpty, TimeZone(identifier: tz) == nil {
            validationMessage = "Timezone must be a valid identifier (for example America/Chicago)."
            return
        }

        do {
            if modelContext.hasChanges { try modelContext.save() }
            let originalDoctorName = doctor?.name
            let currentPanColor = doctor.flatMap { labSettings.panColor(for: $0) } ?? ""
            let savedDoctor: DoctorContact
            var conflicts: [String] = []
            if let doctor {
                savedDoctor = doctor
                conflicts = draft.apply(to: doctor, opened: original)
            } else {
                savedDoctor = draft.makeContact()
                modelContext.insert(savedDoctor)
            }
            do {
                let sidecar = clinicSettings.currentDeviceRecordStore() ??
                    WebCDLSyncStateStore.currentClinicStore().deviceRecordStore
                try DeviceRecordEditorMerge.recordReview(conflicts, for: savedDoctor, type: .doctorContact, in: sidecar)
                if !isClinicPanColor, doctor == nil || casePanColor != originalPanColor ||
                    savedDoctor.name != originalDoctorName {
                    let color = casePanColor == originalPanColor ? currentPanColor : casePanColor
                    guard try labSettings.setLocalPanColor(
                        color, for: savedDoctor, previousDoctorName: originalDoctorName,
                        clinic: clinicSettings, in: modelContext
                    ) else { return }
                    labSettings.saveSettings()
                } else {
                    try modelContext.save()
                }
            } catch {
                modelContext.rollback()
                throw error
            }
            onSaved?()
            dismiss()
        } catch {
            validationMessage = "Could not save doctor contact: \(error.localizedDescription)"
        }
    }
}

struct DoctorContactEditorDraft: Equatable {
    let revision: DeviceRecordEditorRevision?
    var name: String
    var emailTo: String
    var emailCC: String
    var phone: String
    var sendDailyReport: Bool
    var preferredTimezone: String

    init(_ doctor: DoctorContact?, initialName: String = "") {
        revision = doctor.map {
            DeviceRecordEditorRevision($0, projection: WebCDLDeviceRecordPushService.projection(
                of: $0, formatter: WebCDLDeviceRecordPushService.isoFormatter()
            ))
        }
        name = doctor?.name ?? initialName
        emailTo = doctor?.emailTo ?? ""
        emailCC = doctor?.emailCC ?? ""
        phone = doctor?.phone ?? ""
        sendDailyReport = doctor?.sendDailyReport ?? true
        preferredTimezone = doctor?.preferredTimezone ?? "America/Chicago"
    }

    func makeContact() -> DoctorContact {
        DoctorContact(
            name: name.trimmingCharacters(in: .whitespacesAndNewlines),
            emailTo: DoctorDailyReportService.parseEmailList(emailTo).joined(separator: ","),
            emailCC: Self.nonBlank(DoctorDailyReportService.parseEmailList(emailCC).joined(separator: ",")),
            phone: Self.nonBlank(phone),
            sendDailyReport: sendDailyReport,
            preferredTimezone: Self.nonBlank(preferredTimezone) ?? "America/Chicago"
        )
    }

    func apply(to doctor: DoctorContact, opened: Self, at date: Date = .now) -> [String] {
        var merge = DeviceRecordEditorMerge(hasConcurrentChanges: Self(doctor) != opened)
        var changed = false

        func apply<Value: Equatable>(
            _ path: ReferenceWritableKeyPath<DoctorContact, Value>, _ original: Value, _ draft: Value, _ field: String
        ) {
            let current = doctor[keyPath: path]
            let merged = merge.value(opened: original, current: current, draft: draft, field: field)
            if merged != current {
                doctor[keyPath: path] = merged
                changed = true
            }
        }

        if name != opened.name {
            apply(\.name, opened.name, name.trimmingCharacters(in: .whitespacesAndNewlines), "doctorDisplayName")
        }
        if emailTo != opened.emailTo {
            apply(\.emailTo, opened.emailTo, DoctorDailyReportService.parseEmailList(emailTo).joined(separator: ","), "emailTo")
        }
        if emailCC != opened.emailCC {
            let cleaned = Self.nonBlank(DoctorDailyReportService.parseEmailList(emailCC).joined(separator: ","))
            apply(\.emailCC, Self.nonBlank(opened.emailCC), cleaned, "emailCC")
        }
        if phone != opened.phone {
            apply(\.phone, Self.nonBlank(opened.phone), Self.nonBlank(phone), "phone")
        }
        apply(\.sendDailyReport, opened.sendDailyReport, sendDailyReport, "sendDailyReport")
        if preferredTimezone != opened.preferredTimezone {
            let current = doctor.preferredTimezone ?? "America/Chicago"
            let cleaned = Self.nonBlank(preferredTimezone) ?? "America/Chicago"
            let merged = merge.value(opened: opened.preferredTimezone, current: current, draft: cleaned,
                                     field: "preferredTimezone")
            if merged != current {
                doctor.preferredTimezone = merged
                changed = true
            }
        }
        if changed { doctor.updatedAt = date }
        if !merge.conflictFields.isEmpty, doctor.clinicAuthorityScope != nil, doctor.clinicReviewReason == nil {
            doctor.clinicReviewReason = "Local changes need review"
        }
        return merge.conflictFields
    }

    private static func nonBlank(_ value: String) -> String? {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }
}
