import SwiftData
import SwiftUI

private enum DoctorCaseReassignmentMode: String, CaseIterable, Identifiable {
    case allToOne = "All to One Doctor"
    case perCase = "Choose Per Case"

    var id: String { rawValue }
}

private struct DoctorCaseReassignmentTargetOption: Identifiable, Hashable {
    let id: String
    let name: String
    let isCustom: Bool
}

private struct DoctorCaseReassignmentSheetError: Identifiable {
    let id = UUID()
    let message: String
}

@MainActor
struct DoctorCaseReassignmentSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var cases: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse)]) private var labRows: [LabWorkLog]

    let sourceDoctorName: String
    let sourceDoctorKey: String

    @State private var mode: DoctorCaseReassignmentMode = .allToOne
    @State private var allToOneTargetID: String?
    @State private var targetIDByCaseID: [UUID: String] = [:]
    @State private var customTargetNames: [String] = []
    @State private var newCustomTargetName: String = ""
    @State private var customTargetMessage: String?
    @State private var showConfirmation: Bool = false
    @State private var isSaving: Bool = false
    @State private var result: DoctorCaseReassignmentResult?
    @State private var presentedError: DoctorCaseReassignmentSheetError?

    private var activeCases: [CDLCaseLog] {
        cases.filter {
            DoctorDailyReportService.doctorIdentityKey($0.provider) == sourceDoctorKey
                && $0.normalizedStatus != "completed"
        }
        .sorted { lhs, rhs in
            if lhs.date != rhs.date { return lhs.date > rhs.date }
            return lhs.id.uuidString < rhs.id.uuidString
        }
    }

    private var preview: DoctorCaseReassignmentPreview {
        DoctorCaseReassignmentService.preview(
            sourceDoctorName: sourceDoctorName,
            cases: cases,
            labRows: labRows
        )
    }

    private var baseTargetOptions: [DoctorCaseReassignmentTargetOption] {
        var byKey: [String: DoctorCaseReassignmentTargetOption] = [:]

        for contact in doctorContacts.sorted(by: preferredContactOrder) {
            let trimmed = contact.name.trimmingCharacters(in: .whitespacesAndNewlines)
            let key = DoctorDailyReportService.doctorIdentityKey(trimmed)
            guard !key.isEmpty, key != sourceDoctorKey, byKey[key] == nil else { continue }
            byKey[key] = DoctorCaseReassignmentTargetOption(id: key, name: trimmed, isCustom: false)
        }

        for provider in cases
            .map(\.provider)
            .map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) })
            .filter({ !$0.isEmpty })
            .sorted(by: { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }) {
            let key = DoctorDailyReportService.doctorIdentityKey(provider)
            guard !key.isEmpty, key != sourceDoctorKey, byKey[key] == nil else { continue }
            byKey[key] = DoctorCaseReassignmentTargetOption(id: key, name: provider, isCustom: false)
        }

        return byKey.values.sorted {
            $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending
        }
    }

    private var targetOptions: [DoctorCaseReassignmentTargetOption] {
        var byKey = Dictionary(uniqueKeysWithValues: baseTargetOptions.map { ($0.id, $0) })
        for customName in customTargetNames {
            let key = DoctorDailyReportService.doctorIdentityKey(customName)
            guard !key.isEmpty, key != sourceDoctorKey, byKey[key] == nil else { continue }
            byKey[key] = DoctorCaseReassignmentTargetOption(id: key, name: customName, isCustom: true)
        }
        return byKey.values.sorted {
            $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending
        }
    }

    private var selectedTargetOptions: [DoctorCaseReassignmentTargetOption] {
        let selectedIDs: Set<String>
        switch mode {
        case .allToOne:
            selectedIDs = Set([allToOneTargetID].compactMap { $0 })
        case .perCase:
            selectedIDs = Set(activeCases.compactMap { targetIDByCaseID[$0.id] })
        }
        return targetOptions.filter { selectedIDs.contains($0.id) }
    }

    private var canReviewAssignment: Bool {
        guard !activeCases.isEmpty, !isSaving else { return false }
        switch mode {
        case .allToOne:
            return allToOneTargetID.flatMap { targetOption(id: $0) } != nil
        case .perCase:
            return activeCases.allSatisfy { row in
                guard let targetID = targetIDByCaseID[row.id] else { return false }
                return targetOption(id: targetID) != nil
            }
        }
    }

    private var confirmationMessage: String {
        switch mode {
        case .allToOne:
            let targetName = allToOneTargetID.flatMap { targetOption(id: $0) }?.name ?? "the selected doctor"
            return "Move all \(activeCases.count) active case\(activeCases.count == 1 ? "" : "s") from \(sourceDoctorName) to \(targetName)? Completed history and in-house lab work will not move."
        case .perCase:
            return "Move all \(activeCases.count) active case\(activeCases.count == 1 ? "" : "s") to their selected doctors? Completed history and in-house lab work will not move."
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                if let result {
                    resultSections(result)
                } else {
                    assignmentSections
                }
            }
            .clinicScreenSurface()
            .navigationTitle(result == nil ? "Reassign Cases" : "Reassignment Complete")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if result == nil {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancel") {
                            dismiss()
                        }
                        .disabled(isSaving)
                    }
                } else {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") {
                            dismiss()
                        }
                    }
                }
            }
            .interactiveDismissDisabled(isSaving)
            .confirmationDialog(
                "Confirm doctor case reassignment",
                isPresented: $showConfirmation,
                titleVisibility: .visible
            ) {
                Button("Reassign \(activeCases.count) Case\(activeCases.count == 1 ? "" : "s")") {
                    performReassignment()
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text(confirmationMessage)
            }
            .alert(item: $presentedError) { error in
                Alert(
                    title: Text("Reassignment Failed"),
                    message: Text(error.message),
                    dismissButton: .default(Text("OK"))
                )
            }
        }
    }

    @ViewBuilder
    private var assignmentSections: some View {
        Section("Departing doctor") {
            LabeledContent("Doctor", value: sourceDoctorName)
            LabeledContent("Active cases", value: String(activeCases.count))
            Text("Only active cases are reassigned. \(preview.completedCaseCount) completed case\(preview.completedCaseCount == 1 ? "" : "s") will stay with \(sourceDoctorName) as historical record.")
                .font(.caption)
                .foregroundStyle(.secondary)
            Text("To keep iPhone and web ownership identical, no case moves unless every change can be queued for Web Sync.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }

        if activeCases.isEmpty {
            Section {
                ContentUnavailableView(
                    "No Active Cases",
                    systemImage: "checkmark.circle",
                    description: Text("Completed case history remains with \(sourceDoctorName).")
                )
            }
        } else {
            Section("Assignment method") {
                Picker("Method", selection: $mode) {
                    ForEach(DoctorCaseReassignmentMode.allCases) { option in
                        Text(option.rawValue).tag(option)
                    }
                }
                .pickerStyle(.segmented)
            }

            Section("Add another doctor") {
                TextField("Doctor name", text: $newCustomTargetName)
                    .textInputAutocapitalization(.words)
                Button("Add as target") {
                    addCustomTarget()
                }
                .disabled(newCustomTargetName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                if let customTargetMessage {
                    Text(customTargetMessage)
                        .font(.caption2)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                } else {
                    Text("A truly new doctor will be added to Doctors with no report email. Add their email in Settings after reassignment.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            switch mode {
            case .allToOne:
                allToOneSection
            case .perCase:
                perCaseSection
            }

            warningSections

            Section {
                Button {
                    showConfirmation = true
                } label: {
                    if isSaving {
                        HStack {
                            ProgressView()
                            Text("Reassigning cases...")
                        }
                    } else {
                        Label("Review Reassignment", systemImage: "arrow.left.arrow.right")
                    }
                }
                .disabled(!canReviewAssignment)
            }
        }
    }

    private var allToOneSection: some View {
        Section("Target doctor") {
            Picker("Assign all active cases to", selection: $allToOneTargetID) {
                Text("Choose a doctor").tag(Optional<String>.none)
                ForEach(targetOptions) { option in
                    Text(option.name).tag(Optional(option.id))
                }
            }
            .pickerStyle(.menu)
        }
    }

    private var perCaseSection: some View {
        Section("Assign every active case") {
            ForEach(activeCases) { row in
                VStack(alignment: .leading, spacing: 8) {
                    Text(DoctorDailyReportService.caseNumber(row))
                        .font(.headline)
                    Text(DoctorDailyReportService.patientInfo(row))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Picker(
                        "Target doctor",
                        selection: Binding<String?>(
                            get: { targetIDByCaseID[row.id] },
                            set: { targetIDByCaseID[row.id] = $0 }
                        )
                    ) {
                        Text("Choose a doctor").tag(Optional<String>.none)
                        ForEach(targetOptions) { option in
                            Text(option.name).tag(Optional(option.id))
                        }
                    }
                    .pickerStyle(.menu)
                }
                .padding(.vertical, 4)
            }

            let assignedCount = activeCases.filter { targetIDByCaseID[$0.id] != nil }.count
            Text("\(assignedCount) of \(activeCases.count) active cases assigned. Every case needs a target before continuing.")
                .font(.caption2)
                .foregroundStyle(assignedCount == activeCases.count ? ClinicVAColor.statusCompleted : ClinicVAColor.statusDueSoon)
        }
    }

    @ViewBuilder
    private var warningSections: some View {
        if preview.activeLabWorkCount > 0 {
            Section("In-house lab work stays put") {
                Label(
                    "\(preview.activeLabWorkCount) active in-house lab item\(preview.activeLabWorkCount == 1 ? " still lists" : "s still list") \(sourceDoctorName).",
                    systemImage: "exclamationmark.triangle.fill"
                )
                .foregroundStyle(ClinicVAColor.statusDueSoon)
                Text("Those rows are not moved because in-house lab work is not cross-platform synced. The departing doctor contact will not be deleted or paused.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }

        let warnings = selectedReportDeliveryWarnings
        if !warnings.isEmpty {
            Section("Report delivery needs attention") {
                ForEach(warnings, id: \.self) { warning in
                    Label(warning, systemImage: "envelope.badge")
                        .font(.caption)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }
            }
        }
    }

    @ViewBuilder
    private func resultSections(_ result: DoctorCaseReassignmentResult) -> some View {
        Section {
            Label(
                "\(result.reassignedCaseCount) active case\(result.reassignedCaseCount == 1 ? "" : "s") reassigned",
                systemImage: "checkmark.circle.fill"
            )
            .foregroundStyle(ClinicVAColor.statusCompleted)
            Text("\(result.completedCaseCount) completed case\(result.completedCaseCount == 1 ? "" : "s") remain with \(sourceDoctorName) as historical record.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }

        if !result.createdDoctorContactNames.isEmpty {
            Section("New doctor contacts") {
                ForEach(result.createdDoctorContactNames, id: \.self) { doctorName in
                    Text("\(doctorName) was added to Doctors. Add a report email in Settings.")
                        .font(.caption)
                }
            }
        }

        if !result.targetsMissingReportEmail.isEmpty || !result.targetsWithReportsPaused.isEmpty {
            Section("Report delivery needs attention") {
                ForEach(result.targetsMissingReportEmail, id: \.self) { doctorName in
                    Label("\(doctorName) has no report email.", systemImage: "envelope.badge")
                }
                ForEach(result.targetsWithReportsPaused, id: \.self) { doctorName in
                    Label("\(doctorName) has daily reports paused.", systemImage: "pause.circle")
                }
            }
        }

        if result.activeLabWorkCount > 0 {
            Section("In-house lab work not moved") {
                Text("\(result.activeLabWorkCount) active lab item\(result.activeLabWorkCount == 1 ? "" : "s") still list \(sourceDoctorName). Lab work was left unchanged to preserve web/iPhone consistency.")
                    .font(.caption)
            }
        }

        Section("Web sync") {
            LabeledContent("Queued", value: String(result.syncRecordedCount))
        }
    }

    private var selectedReportDeliveryWarnings: [String] {
        selectedTargetOptions.compactMap { option in
            let matchingContacts = doctorContacts.filter {
                DoctorDailyReportService.doctorIdentityKey($0.name) == option.id
            }
            let contactsWithEmail = matchingContacts.filter {
                !DoctorDailyReportService.parseEmailList($0.emailTo).isEmpty
            }
            if contactsWithEmail.isEmpty {
                if option.isCustom {
                    return "\(option.name) will be added without a report email."
                }
                return "\(option.name) has no report email configured."
            }
            if !contactsWithEmail.contains(where: \.sendDailyReport) {
                return "\(option.name) has daily reports paused."
            }
            return nil
        }
        .sorted()
    }

    private func preferredContactOrder(_ lhs: DoctorContact, _ rhs: DoctorContact) -> Bool {
        let lhsHasEmail = !DoctorDailyReportService.parseEmailList(lhs.emailTo).isEmpty
        let rhsHasEmail = !DoctorDailyReportService.parseEmailList(rhs.emailTo).isEmpty
        if lhsHasEmail != rhsHasEmail { return lhsHasEmail }
        if lhs.updatedAt != rhs.updatedAt { return lhs.updatedAt > rhs.updatedAt }
        return lhs.name.localizedCaseInsensitiveCompare(rhs.name) == .orderedAscending
    }

    private func targetOption(id: String) -> DoctorCaseReassignmentTargetOption? {
        targetOptions.first { $0.id == id }
    }

    private func addCustomTarget() {
        let trimmed = newCustomTargetName.trimmingCharacters(in: .whitespacesAndNewlines)
        let key = DoctorDailyReportService.doctorIdentityKey(trimmed)
        guard !key.isEmpty else {
            customTargetMessage = "Enter a doctor name."
            return
        }
        guard key != sourceDoctorKey else {
            customTargetMessage = "Choose a doctor other than \(sourceDoctorName)."
            return
        }
        if let existing = targetOptions.first(where: { $0.id == key }) {
            allToOneTargetID = existing.id
            customTargetMessage = "\(existing.name) is already available and has been selected."
            newCustomTargetName = ""
            return
        }

        customTargetNames.append(trimmed)
        allToOneTargetID = key
        newCustomTargetName = ""
        customTargetMessage = "\(trimmed) added as a target. Their report email will need to be configured."
    }

    private func performReassignment() {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            presentedError = DoctorCaseReassignmentSheetError(message: SignedInIdentityStore.editingDeniedMessage)
            return
        }
        guard canReviewAssignment else {
            presentedError = DoctorCaseReassignmentSheetError(
                message: "Choose a target doctor for every active case before continuing."
            )
            return
        }

        let plan: DoctorCaseReassignmentPlan
        switch mode {
        case .allToOne:
            guard let targetID = allToOneTargetID,
                  let option = targetOption(id: targetID) else {
                presentedError = DoctorCaseReassignmentSheetError(message: "Choose a target doctor.")
                return
            }
            plan = .allToOne(
                DoctorCaseReassignmentTarget(
                    doctorName: option.name,
                    createContactIfNeeded: option.isCustom
                )
            )
        case .perCase:
            var assignments: [UUID: DoctorCaseReassignmentTarget] = [:]
            for row in activeCases {
                guard let targetID = targetIDByCaseID[row.id],
                      let option = targetOption(id: targetID) else {
                    presentedError = DoctorCaseReassignmentSheetError(
                        message: "Choose a target doctor for every active case."
                    )
                    return
                }
                assignments[row.id] = DoctorCaseReassignmentTarget(
                    doctorName: option.name,
                    createContactIfNeeded: option.isCustom
                )
            }
            plan = .perCase(assignments)
        }

        isSaving = true
        defer { isSaving = false }
        do {
            result = try DoctorCaseReassignmentService.reassign(
                sourceDoctorName: sourceDoctorName,
                plan: plan,
                in: modelContext,
                auditLogger: { row, oldDoctor, newDoctor in
                    CDLCaseAuditService.log(
                        action: "case-reassigned", row: row,
                        details: "\(oldDoctor) -> \(newDoctor)", actor: auditActor
                    )
                }
            )
            AppHaptics.success()
        } catch {
            AppHaptics.error()
            presentedError = DoctorCaseReassignmentSheetError(message: error.localizedDescription)
        }
    }
}
