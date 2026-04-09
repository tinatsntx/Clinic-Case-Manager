import Foundation
import PhotosUI
import SwiftData
import SwiftUI
import UIKit
import os

private let labLogger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "LabView")

private enum LabTabSection: String, CaseIterable, Identifiable {
    case quickLog = "Quick Log"
    case queue = "Queue"
    case completed = "Completed"

    var id: String { rawValue }
}

private enum LabQueueFilter: String, CaseIterable, Identifiable {
    case all = "All"
    case overdue = "Overdue"
    case dueToday = "Due Today"
    case linkedCDL = "Linked CDL"
    case unlinked = "Unlinked"

    var id: String { rawValue }
}

struct LabView: View {
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse), SortDescriptor(\LabWorkLog.updatedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @StateObject private var labSettings = LabSettingsService.shared

    @State private var selectedSection: LabTabSection = .quickLog
    @State private var queueFilter: LabQueueFilter = .all
    @State private var selectedDoctorFilter: String = "All"
    @State private var selectedTaskFilter: String = "All"
    @State private var queueSearchText: String = ""
    @State private var toastMessage: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("Section", selection: $selectedSection) {
                        ForEach(LabTabSection.allCases) { section in
                            Text(section.rawValue).tag(section)
                        }
                    }
                    .pickerStyle(.segmented)
                }

                switch selectedSection {
                case .quickLog:
                    QuickLogSection(
                        doctorOptions: doctorOptions,
                        onSaved: handleQuickLogSaved(message:isError:)
                    )
                case .queue:
                    QueueSection(
                        rows: filteredOpenRows,
                        doctorOptions: doctorFilterOptions,
                        taskOptions: taskFilterOptions,
                        queueFilter: $queueFilter,
                        selectedDoctorFilter: $selectedDoctorFilter,
                        selectedTaskFilter: $selectedTaskFilter,
                        searchText: $queueSearchText,
                        onUpdated: handleQuickLogSaved(message:isError:)
                    )
                case .completed:
                    CompletedSection(
                        rows: filteredCompletedRows,
                        doctorOptions: doctorFilterOptions,
                        taskOptions: taskFilterOptions,
                        selectedDoctorFilter: $selectedDoctorFilter,
                        selectedTaskFilter: $selectedTaskFilter,
                        searchText: $queueSearchText,
                        onUpdated: handleQuickLogSaved(message:isError:)
                    )
                }
            }
            .navigationTitle("Lab")
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") {
                        dismissKeyboard()
                    }
                }
            }
            .alert("Lab", isPresented: Binding(
                get: { toastMessage != nil },
                set: { if !$0 { toastMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(toastMessage ?? "")
            }
            .scrollDismissesKeyboard(.immediately)
            .onChange(of: selectedSection) { _, _ in
                AppHaptics.selection()
            }
        }
    }

    private var doctorOptions: [String] {
        let doctorNames = doctorContacts.map(\.name)
        let labDoctorNames = labRows.map(\.doctorName)
        return Array(Set(labSettings.doctorPresets + doctorNames + labDoctorNames))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .sorted()
    }

    private var doctorFilterOptions: [String] {
        ["All"] + doctorOptions
    }

    private var taskFilterOptions: [String] {
        ["All"] + labSettings.taskDisplayNames
    }

    private var filteredOpenRows: [LabWorkLog] {
        filterRows(labRows.filter { $0.isOpen && !$0.isArchived })
    }

    private var filteredCompletedRows: [LabWorkLog] {
        filterRows(
            labRows.filter {
                !$0.isArchived && (!$0.isOpen || $0.status == .completed || $0.status == .cancelled)
            }
        )
    }

    private func filterRows(_ rows: [LabWorkLog]) -> [LabWorkLog] {
        let trimmedSearch = queueSearchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let filtered = rows.filter { row in
            if selectedDoctorFilter != "All",
               row.doctorName.compare(selectedDoctorFilter, options: .caseInsensitive) != .orderedSame {
                return false
            }

            if selectedTaskFilter != "All",
               !row.taskLabels.contains(where: { $0.compare(selectedTaskFilter, options: .caseInsensitive) == .orderedSame }) {
                return false
            }

            if !trimmedSearch.isEmpty {
                let haystack = [
                    row.doctorName,
                    row.patientDisplayKey,
                    row.linkedCDLCaseNumber ?? "",
                    row.instructionNote ?? "",
                    row.taskLabels.joined(separator: " ")
                ].joined(separator: " ").lowercased()
                guard haystack.contains(trimmedSearch) else { return false }
            }

            switch queueFilter {
            case .all:
                return true
            case .overdue:
                return row.isOverdue()
            case .dueToday:
                guard let dueAt = row.dueAt else { return false }
                return Calendar.current.isDateInToday(dueAt)
            case .linkedCDL:
                return LabWorkLog.trimmedValue(row.linkedCDLCaseNumber) != nil
            case .unlinked:
                return LabWorkLog.trimmedValue(row.linkedCDLCaseNumber) == nil
            }
        }

        return filtered.sorted { lhs, rhs in
            if lhs.isOverdue() != rhs.isOverdue() {
                return lhs.isOverdue() && !rhs.isOverdue()
            }
            if lhs.receivedAt != rhs.receivedAt {
                return lhs.receivedAt > rhs.receivedAt
            }
            return lhs.updatedAt > rhs.updatedAt
        }
    }

    private func handleQuickLogSaved(message: String, isError: Bool) {
        toastMessage = message
        if isError {
            AppHaptics.error()
        } else {
            AppHaptics.success()
        }
    }

    private func dismissKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
}

private struct QuickLogSection: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @StateObject private var labSettings = LabSettingsService.shared
    @State private var doctorName: String = ""
    @State private var patientDisplayKey: String = ""
    @State private var selectedTaskKeys: Set<String> = []
    @State private var selectedStatus: LabWorkStatus = .received
    @State private var includeDueDate: Bool = false
    @State private var dueDate: Date = .now
    @State private var linkedCDLCaseNumber: String = ""
    @State private var instructionNote: String = ""
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var selectedPhotoImage: UIImage?
    @State private var showCamera: Bool = false
    @State private var isSaving: Bool = false

    let doctorOptions: [String]
    let onSaved: (String, Bool) -> Void

    var body: some View {
        Section("Quick Log") {
            if !doctorOptions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(doctorOptions, id: \.self) { option in
                            Button(option) {
                                doctorName = option
                                AppHaptics.selection()
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }
                    }
                    .padding(.vertical, 2)
                }
                .listRowInsets(EdgeInsets(top: 8, leading: 14, bottom: 8, trailing: 14))
            }

            TextField("Doctor", text: $doctorName)
            TextField("Patient ID", text: $patientDisplayKey)
                .textInputAutocapitalization(.characters)

            VStack(alignment: .leading, spacing: 8) {
                Text("Task types")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                LabTaskTypeSelector(selectedTaskKeys: $selectedTaskKeys)
            }

            Picker("Status", selection: $selectedStatus) {
                ForEach(LabWorkStatus.allCases) { status in
                    Text(status.displayName).tag(status)
                }
            }

            Toggle("Due date", isOn: $includeDueDate)
            if includeDueDate {
                DatePicker("Needed by", selection: $dueDate, displayedComponents: [.date])
            }

            TextField("Linked CDL case number (optional)", text: $linkedCDLCaseNumber)
                .textInputAutocapitalization(.characters)

            VStack(alignment: .leading, spacing: 8) {
                Text("Note")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                TextEditor(text: $instructionNote)
                    .frame(minHeight: 88)
            }

            VStack(alignment: .leading, spacing: 8) {
                Text("Card photo")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)

                if let selectedPhotoImage {
                    Image(uiImage: selectedPhotoImage)
                        .resizable()
                        .scaledToFit()
                        .frame(maxHeight: 180)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                HStack {
                    PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                        Label(selectedPhotoImage == nil ? "Choose photo" : "Replace photo", systemImage: "photo")
                    }

                    Button("Take photo") {
                        showCamera = true
                    }

                    if selectedPhotoImage != nil {
                        Button("Remove photo", role: .destructive) {
                            selectedPhotoItem = nil
                            selectedPhotoImage = nil
                        }
                    }
                }
            }

            Button(isSaving ? "Saving..." : "Save quick log") {
                saveQuickLog()
            }
            .disabled(isSaving)
        }
        .sheet(isPresented: $showCamera) {
            CameraImagePicker { image in
                selectedPhotoImage = image
                showCamera = false
            } onCancel: {
                showCamera = false
            }
        }
        .task(id: selectedPhotoItem) {
            await loadSelectedPhoto()
        }
        .onChange(of: selectedStatus) { _, _ in
            AppHaptics.selection()
        }
    }

    private func saveQuickLog() {
        let trimmedDoctor = doctorName.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedPatient = patientDisplayKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedNote = instructionNote.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedLinkedCase = linkedCDLCaseNumber.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let patientResolution = LabPatientLinkService.resolve(input: trimmedPatient, patients: patients) else {
            onSaved("Patient ID is required.", true)
            return
        }

        guard !trimmedDoctor.isEmpty else {
            onSaved("Doctor is required.", true)
            return
        }
        guard !selectedTaskKeys.isEmpty else {
            onSaved("Choose at least one task type.", true)
            return
        }

        isSaving = true
        defer { isSaving = false }

        let workID = UUID()
        var photoFilename: String?
        if let selectedPhotoImage {
            photoFilename = ImageStorageService.shared.save(image: selectedPhotoImage, for: workID)
        }

        let technicianName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let receivedAt = Date()
        let row = LabWorkLog(
            id: workID,
            createdAt: receivedAt,
            updatedAt: receivedAt,
            receivedAt: receivedAt,
            dueAt: includeDueDate ? dueDate : nil,
            doctorName: trimmedDoctor,
            patientDisplayKey: patientResolution.patientDisplayKey,
            patientRecordID: patientResolution.patientRecordID,
            taskTypeKeys: selectedTaskKeys.sorted {
                labSettings.displayName(forTaskKey: $0).localizedCaseInsensitiveCompare(
                    labSettings.displayName(forTaskKey: $1)
                ) == .orderedAscending
            },
            statusKey: selectedStatus.rawValue,
            instructionNote: trimmedNote.isEmpty ? nil : trimmedNote,
            linkedCDLCaseNumber: trimmedLinkedCase.isEmpty ? nil : trimmedLinkedCase,
            createdByTech: technicianName,
            completedByTech: nil,
            sourceKey: WorkSource.inHouseLab.rawValue,
            cardPhotoRelativePath: photoFilename,
            isArchived: false
        )
        if selectedStatus != .received {
            row.updateStatus(selectedStatus, actorName: technicianName, timestamp: receivedAt)
        }

        modelContext.insert(row)

        do {
            try modelContext.save()
            LabWorkAuditService.log(action: "created", row: row, details: "Created lab quick log")
            if let photoFilename {
                LabWorkAuditService.log(action: "photo-attached", row: row, details: "Attached card photo \(photoFilename)")
            }
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: labSettings.labExportEnabled)
            resetAfterSave(keepDoctor: trimmedDoctor)
            onSaved(
                patientResolution.matchedExistingPatient
                    ? "Lab quick log saved and matched to existing patient."
                    : "Lab quick log saved.",
                false
            )
        } catch {
            if let photoFilename {
                ImageStorageService.shared.delete(filename: photoFilename)
            }
            labLogger.error("Failed to save quick log: \(error.localizedDescription, privacy: .public)")
            onSaved("Could not save lab quick log: \(error.localizedDescription)", true)
        }
    }

    private func resetAfterSave(keepDoctor: String) {
        doctorName = keepDoctor
        patientDisplayKey = ""
        selectedTaskKeys = []
        selectedStatus = .received
        includeDueDate = false
        dueDate = .now
        linkedCDLCaseNumber = ""
        instructionNote = ""
        selectedPhotoItem = nil
        selectedPhotoImage = nil
    }

    @MainActor
    private func loadSelectedPhoto() async {
        guard let selectedPhotoItem else { return }
        if let data = try? await selectedPhotoItem.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            selectedPhotoImage = image
        }
    }
}

private struct QueueSection: View {
    @Environment(\.modelContext) private var modelContext

    let rows: [LabWorkLog]
    let doctorOptions: [String]
    let taskOptions: [String]
    @Binding var queueFilter: LabQueueFilter
    @Binding var selectedDoctorFilter: String
    @Binding var selectedTaskFilter: String
    @Binding var searchText: String
    let onUpdated: (String, Bool) -> Void

    var body: some View {
        Section("Filters") {
            Picker("Queue Filter", selection: $queueFilter) {
                ForEach(LabQueueFilter.allCases) { filter in
                    Text(filter.rawValue).tag(filter)
                }
            }
            Picker("Doctor", selection: $selectedDoctorFilter) {
                ForEach(doctorOptions, id: \.self) { option in
                    Text(option).tag(option)
                }
            }
            Picker("Task", selection: $selectedTaskFilter) {
                ForEach(taskOptions, id: \.self) { option in
                    Text(option).tag(option)
                }
            }
            TextField("Search queue", text: $searchText)
        }

        Section("Open Queue") {
            if rows.isEmpty {
                Text("No open lab work matches the current filters.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(rows) { row in
                    NavigationLink {
                        LabWorkDetailView(row: row, onUpdated: onUpdated)
                    } label: {
                        LabWorkRowView(row: row)
                    }
                    .swipeActions(edge: .leading, allowsFullSwipe: false) {
                        if row.status != .inProgress {
                            Button {
                                update(row: row, to: .inProgress, successMessage: "Marked in progress.")
                            } label: {
                                Label("Start", systemImage: "play.fill")
                            }
                            .tint(.blue)
                        }

                        if row.status != .completed {
                            Button {
                                update(row: row, to: .completed, successMessage: "Marked completed.")
                            } label: {
                                Label("Complete", systemImage: "checkmark.circle.fill")
                            }
                            .tint(.green)
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        if row.status != .sentOut {
                            Button {
                                update(row: row, to: .sentOut, successMessage: "Marked sent out.")
                            } label: {
                                Label("Sent Out", systemImage: "paperplane.fill")
                            }
                            .tint(.orange)
                        }
                    }
                }
            }
        }
        .onChange(of: queueFilter) { _, _ in
            AppHaptics.selection()
        }
        .onChange(of: selectedDoctorFilter) { _, _ in
            AppHaptics.selection()
        }
        .onChange(of: selectedTaskFilter) { _, _ in
            AppHaptics.selection()
        }
    }

    private func update(row: LabWorkLog, to newStatus: LabWorkStatus, successMessage: String) {
        let before = LabWorkSnapshot(row: row)
        row.updateStatus(newStatus, actorName: LabSettingsService.shared.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName))

        do {
            try modelContext.save()
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(action: "status-changed", row: row, details: summary.isEmpty ? newStatus.displayName : summary)
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: LabSettingsService.shared.labExportEnabled)
            onUpdated(successMessage, false)
        } catch {
            onUpdated("Could not update lab status: \(error.localizedDescription)", true)
        }
    }
}

private struct CompletedSection: View {
    let rows: [LabWorkLog]
    let doctorOptions: [String]
    let taskOptions: [String]
    @Binding var selectedDoctorFilter: String
    @Binding var selectedTaskFilter: String
    @Binding var searchText: String
    let onUpdated: (String, Bool) -> Void

    var body: some View {
        Section("Filters") {
            Picker("Doctor", selection: $selectedDoctorFilter) {
                ForEach(doctorOptions, id: \.self) { option in
                    Text(option).tag(option)
                }
            }
            Picker("Task", selection: $selectedTaskFilter) {
                ForEach(taskOptions, id: \.self) { option in
                    Text(option).tag(option)
                }
            }
            TextField("Search completed", text: $searchText)
        }

        Section("Completed") {
            if rows.isEmpty {
                Text("No completed or cancelled lab work matches the current filters.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(rows) { row in
                    NavigationLink {
                        LabWorkDetailView(row: row, onUpdated: onUpdated)
                    } label: {
                        LabWorkRowView(row: row)
                    }
                }
            }
        }
        .onChange(of: selectedDoctorFilter) { _, _ in
            AppHaptics.selection()
        }
        .onChange(of: selectedTaskFilter) { _, _ in
            AppHaptics.selection()
        }
    }
}

private struct LabWorkRowView: View {
    let row: LabWorkLog

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(row.patientDisplayKey)
                        .font(.headline)
                    Text(row.doctorName)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Text(row.statusDisplayName)
                    .font(.caption2.weight(.semibold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .background(statusColor(for: row.status).opacity(0.18), in: Capsule())
            }

            Text(row.taskLabels.joined(separator: " / "))
                .font(.caption)

            HStack(spacing: 10) {
                Text("Received \(row.receivedAt.formatted(date: .abbreviated, time: .shortened))")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                if let dueAt = row.dueAt {
                    Text("Due \(dueAt.formatted(date: .abbreviated, time: .omitted))")
                        .font(.caption2)
                        .foregroundStyle(row.isOverdue() ? .red : .secondary)
                }
                if let linkedCDLCaseNumber = row.linkedCDLCaseNumber {
                    Text(linkedCDLCaseNumber)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if let note = row.instructionNote, !note.isEmpty {
                Text(note)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
        }
    }

    private func statusColor(for status: LabWorkStatus) -> Color {
        switch status {
        case .received:
            return .blue
        case .inProgress:
            return .indigo
        case .completed:
            return .green
        case .sentOut:
            return .orange
        case .onHold:
            return .yellow
        case .cancelled:
            return .gray
        }
    }
}

private struct LabWorkDetailView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @StateObject private var labSettings = LabSettingsService.shared

    let row: LabWorkLog
    let onUpdated: (String, Bool) -> Void

    @State private var doctorName: String
    @State private var patientDisplayKey: String
    @State private var selectedTaskKeys: Set<String>
    @State private var selectedStatus: LabWorkStatus
    @State private var includeDueDate: Bool
    @State private var dueDate: Date
    @State private var linkedCDLCaseNumber: String
    @State private var instructionNote: String
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var selectedPhotoImage: UIImage?
    @State private var markPhotoForRemoval: Bool = false
    @State private var showCamera: Bool = false
    @State private var auditEvents: [LabWorkAuditEvent] = []

    init(row: LabWorkLog, onUpdated: @escaping (String, Bool) -> Void) {
        self.row = row
        self.onUpdated = onUpdated
        _doctorName = State(initialValue: row.doctorName)
        _patientDisplayKey = State(initialValue: row.patientDisplayKey)
        _selectedTaskKeys = State(initialValue: Set(row.taskTypeKeys))
        _selectedStatus = State(initialValue: row.status)
        _includeDueDate = State(initialValue: row.dueAt != nil)
        _dueDate = State(initialValue: row.dueAt ?? row.receivedAt)
        _linkedCDLCaseNumber = State(initialValue: row.linkedCDLCaseNumber ?? "")
        _instructionNote = State(initialValue: row.instructionNote ?? "")
    }

    var body: some View {
        Form {
            Section("Details") {
                TextField("Doctor", text: $doctorName)
                TextField("Patient ID", text: $patientDisplayKey)
                    .textInputAutocapitalization(.characters)

                LabTaskTypeSelector(selectedTaskKeys: $selectedTaskKeys)

                Picker("Status", selection: $selectedStatus) {
                    ForEach(LabWorkStatus.allCases) { status in
                        Text(status.displayName).tag(status)
                    }
                }

                Toggle("Due date", isOn: $includeDueDate)
                if includeDueDate {
                    DatePicker("Needed by", selection: $dueDate, displayedComponents: [.date])
                }

                TextField("Linked CDL case number", text: $linkedCDLCaseNumber)
                    .textInputAutocapitalization(.characters)

                TextEditor(text: $instructionNote)
                    .frame(minHeight: 100)
            }

            Section("Photo") {
                if let selectedPhotoImage {
                    Image(uiImage: selectedPhotoImage)
                        .resizable()
                        .scaledToFit()
                        .frame(maxHeight: 180)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                } else if !markPhotoForRemoval,
                          let filename = row.cardPhotoRelativePath,
                          let image = ImageStorageService.shared.load(filename: filename) {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFit()
                        .frame(maxHeight: 180)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                HStack {
                    PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                        Label(row.cardPhotoRelativePath == nil ? "Choose photo" : "Replace photo", systemImage: "photo")
                    }
                    Button("Take photo") {
                        showCamera = true
                    }
                    if row.cardPhotoRelativePath != nil || selectedPhotoImage != nil {
                        Button("Remove photo", role: .destructive) {
                            selectedPhotoImage = nil
                            selectedPhotoItem = nil
                            markPhotoForRemoval = true
                        }
                    }
                }
            }

            Section("Actions") {
                Button("Save Changes") {
                    saveChanges()
                }
                Button(row.isArchived ? "Unarchive" : "Archive", role: row.isArchived ? nil : .destructive) {
                    toggleArchive()
                }
            }

            Section("Audit History") {
                if auditEvents.isEmpty {
                    Text("No audit entries yet.")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(auditEvents) { event in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(event.action)
                                .font(.caption.weight(.semibold))
                            Text(event.details)
                                .font(.caption)
                            Text("\(event.actor) | \(event.timestamp.formatted(date: .abbreviated, time: .shortened))")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle(row.patientDisplayKey)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") {
                    dismissKeyboard()
                }
            }
        }
        .sheet(isPresented: $showCamera) {
            CameraImagePicker { image in
                selectedPhotoImage = image
                markPhotoForRemoval = false
                showCamera = false
            } onCancel: {
                showCamera = false
            }
        }
        .task(id: selectedPhotoItem) {
            await loadSelectedPhoto()
        }
        .onAppear {
            refreshAuditEvents()
        }
        .scrollDismissesKeyboard(.immediately)
        .onChange(of: selectedStatus) { _, _ in
            AppHaptics.selection()
        }
    }

    private func saveChanges() {
        let trimmedDoctor = doctorName.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedPatient = patientDisplayKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedLinkedCDLCaseNumber = linkedCDLCaseNumber.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedInstructionNote = instructionNote.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let patientResolution = LabPatientLinkService.resolve(input: trimmedPatient, patients: patients) else {
            onUpdated("Patient ID is required.", true)
            return
        }

        guard !trimmedDoctor.isEmpty else {
            onUpdated("Doctor is required.", true)
            return
        }
        guard !selectedTaskKeys.isEmpty else {
            onUpdated("Choose at least one task type.", true)
            return
        }

        let before = LabWorkSnapshot(row: row)
        let previousPhoto = row.cardPhotoRelativePath
        var replacementFilename: String?

        if let selectedPhotoImage {
            replacementFilename = ImageStorageService.shared.save(image: selectedPhotoImage, for: row.id)
        }

        row.doctorName = trimmedDoctor
        row.patientDisplayKey = patientResolution.patientDisplayKey
        row.patientRecordID = patientResolution.patientRecordID
        row.setTaskTypes(
            Array(selectedTaskKeys).sorted {
                labSettings.displayName(forTaskKey: $0).localizedCaseInsensitiveCompare(
                    labSettings.displayName(forTaskKey: $1)
                ) == .orderedAscending
            }
        )
        row.dueAt = includeDueDate ? dueDate : nil
        row.instructionNote = trimmedInstructionNote.isEmpty ? nil : trimmedInstructionNote
        row.linkedCDLCaseNumber = trimmedLinkedCDLCaseNumber.isEmpty ? nil : trimmedLinkedCDLCaseNumber
        row.updateStatus(selectedStatus, actorName: labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName))

        if markPhotoForRemoval {
            row.cardPhotoRelativePath = nil
        }
        if let replacementFilename {
            row.cardPhotoRelativePath = replacementFilename
        }

        do {
            try modelContext.save()
            if markPhotoForRemoval, let previousPhoto {
                ImageStorageService.shared.delete(filename: previousPhoto)
                LabWorkAuditService.log(action: "photo-removed", row: row, details: "Removed card photo")
            } else if let previousPhoto,
                      let replacementFilename,
                      previousPhoto != replacementFilename {
                ImageStorageService.shared.delete(filename: previousPhoto)
                LabWorkAuditService.log(action: "photo-attached", row: row, details: "Replaced card photo \(replacementFilename)")
            } else if let replacementFilename {
                LabWorkAuditService.log(action: "photo-attached", row: row, details: "Attached card photo \(replacementFilename)")
            }
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(action: "updated", row: row, details: summary.isEmpty ? "Updated lab work entry" : summary)
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: labSettings.labExportEnabled)
            markPhotoForRemoval = false
            selectedPhotoItem = nil
            selectedPhotoImage = nil
            patientDisplayKey = patientResolution.patientDisplayKey
            refreshAuditEvents()
            onUpdated(
                patientResolution.matchedExistingPatient
                    ? "Lab work updated and matched to existing patient."
                    : "Lab work updated.",
                false
            )
        } catch {
            if let replacementFilename {
                ImageStorageService.shared.delete(filename: replacementFilename)
            }
            onUpdated("Could not update lab work: \(error.localizedDescription)", true)
        }
    }

    private func toggleArchive() {
        row.isArchived.toggle()
        row.updatedAt = .now
        do {
            try modelContext.save()
            LabWorkAuditService.log(
                action: row.isArchived ? "archived" : "unarchived",
                row: row,
                details: row.isArchived ? "Archived lab work entry" : "Restored lab work entry"
            )
            refreshAuditEvents()
            onUpdated(row.isArchived ? "Lab work archived." : "Lab work restored.", false)
        } catch {
            row.isArchived.toggle()
            onUpdated("Could not update archive state: \(error.localizedDescription)", true)
        }
    }

    @MainActor
    private func loadSelectedPhoto() async {
        guard let selectedPhotoItem else { return }
        if let data = try? await selectedPhotoItem.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            selectedPhotoImage = image
            markPhotoForRemoval = false
        }
    }

    private func refreshAuditEvents() {
        auditEvents = LabWorkAuditService.events(for: row.id)
    }

    private func dismissKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
}

private struct LabTaskTypeSelector: View {
    @StateObject private var labSettings = LabSettingsService.shared
    @Binding var selectedTaskKeys: Set<String>

    private let columns: [GridItem] = [
        GridItem(.adaptive(minimum: 140), spacing: 8)
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            LazyVGrid(columns: columns, alignment: .leading, spacing: 8) {
                ForEach(labSettings.taskCatalog) { task in
                    let isSelected = selectedTaskKeys.contains(task.key)

                    Button {
                        if isSelected {
                            selectedTaskKeys.remove(task.key)
                        } else {
                            selectedTaskKeys.insert(task.key)
                        }
                        AppHaptics.selection()
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                Text(task.displayName)
                                    .multilineTextAlignment(.leading)
                                Spacer(minLength: 0)
                            }

                            Text("\(task.defaultTurnaroundDays) business day\(task.defaultTurnaroundDays == 1 ? "" : "s")")
                                .font(.caption2)
                                .foregroundStyle(.secondary)

                            if !task.isBuiltIn {
                                Text("Custom")
                                    .font(.caption2.weight(.semibold))
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 4)
                                    .background(Color.teal.opacity(0.14), in: Capsule())
                                    .foregroundStyle(.teal)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(isSelected ? Color.indigo.opacity(0.15) : Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                }
            }

            Text("Add or change lab task types in Settings -> In-House Lab.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }
}
