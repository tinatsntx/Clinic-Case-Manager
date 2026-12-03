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

private func labDurationLabel(_ value: Double?) -> String {
    guard let value else { return "-" }
    if value > 0, value < 1 {
        return "<1 min"
    }
    if value >= 120 {
        return String(format: "%.1f hr", value / 60)
    }
    return String(format: "%.0f min", value)
}

private func labBusinessDayLabel(_ value: Double) -> String {
    let roundedValue: String
    if abs(value.rounded() - value) < 0.05 {
        roundedValue = String(format: "%.0f", value.rounded())
    } else {
        roundedValue = String(format: "%.1f", value)
    }
    let numericValue = Double(roundedValue) ?? value
    return "\(roundedValue) business day\(abs(numericValue - 1) < 0.05 ? "" : "s")"
}

struct LabView: View {
    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse), SortDescriptor(\LabWorkLog.updatedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var cdlRows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @StateObject private var labSettings = LabSettingsService.shared
    @StateObject private var cardCaptureState = LabCardCaptureState.shared

    /// Held as a stored property: rebuilding the publisher inside `body` restarts
    /// the interval on every render, so the reminder check fires erratically.
    private let queueReminderTimer = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    @State private var selectedSection: LabTabSection = .quickLog
    @State private var queueFilter: LabQueueFilter = .all
    @State private var selectedDoctorFilter: String = "All"
    @State private var selectedTaskFilter: String = "All"
    @State private var queueSearchText: String = ""
    @State private var toastMessage: String?
    @State private var activeQueueReminder: LabQueueAgingReminder?
    @State private var queueReminderSnoozedUntil: [UUID: Date] = [:]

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
                        knownDoctors: doctorOptions,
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
            .clinicScreenSurface()
            .safeAreaInset(edge: .bottom) {
                Color.clear
                    .frame(height: 56)
                    .accessibilityHidden(true)
            }
            .navigationTitle("In-House Lab")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    if !runningBenchRows.isEmpty {
                        Button("Pause timers") {
                            pauseRunningBenchTimers()
                        }
                    }
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") {
                        dismissKeyboard()
                    }
                }
            }
            .alert("In-House Lab", isPresented: Binding(
                get: { toastMessage != nil },
                set: { if !$0 { toastMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(toastMessage ?? "")
            }
            .alert("Still working on this lab case?", isPresented: Binding(
                get: { activeQueueReminder != nil },
                set: { if !$0 { activeQueueReminder = nil } }
            )) {
                if let reminder = activeQueueReminder {
                    if reminder.status == .received {
                        Button("Begin Work") {
                            beginReminderCase(reminder)
                        }
                    } else {
                        Button("Still Working") {
                            snoozeQueueReminder(reminder)
                        }
                    }
                    if reminderCompletionStepKey(reminder) != nil {
                        Button("Complete Current Step") {
                            completeReminderStep(reminder)
                        }
                    }
                    Button("Complete Whole Case") {
                        completeReminderCase(reminder)
                    }
                    Button("Remind Later", role: .cancel) {
                        snoozeQueueReminder(reminder)
                    }
                }
            } message: {
                if let activeQueueReminder {
                    Text(queueReminderMessage(activeQueueReminder))
                }
            }
            .scrollDismissesKeyboard(.immediately)
            .onAppear {
                checkForAgedQueueCase()
            }
            .onChange(of: selectedSection) { _, _ in
                AppHaptics.selection()
                checkForAgedQueueCase()
            }
            .onChange(of: labRows.map(\.updatedAt)) { _, _ in
                checkForAgedQueueCase()
            }
            .onReceive(queueReminderTimer) { now in
                checkForAgedQueueCase(now: now)
            }
            .onChange(of: cardCaptureState.isCapturing) { _, isCapturing in
                if !isCapturing {
                    checkForAgedQueueCase()
                }
            }
        }
    }

    private var doctorOptions: [String] {
        LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: doctorContacts,
            labRows: labRows,
            cdlRows: cdlRows,
            presets: labSettings.doctorPresets,
            panColorMappings: labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings)
        )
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

    private var runningBenchRows: [LabWorkLog] {
        labRows.filter { $0.isTimerRunning && !$0.isArchived }
    }

    private func checkForAgedQueueCase(now: Date = Date()) {
        guard labSettings.queueAgingReminderEnabled else {
            activeQueueReminder = nil
            return
        }
        guard activeQueueReminder == nil, toastMessage == nil else { return }
        // Raising this alert while a photo picker or camera is up would dismiss
        // the picker out from under the user.
        guard !cardCaptureState.isCapturing else { return }

        queueReminderSnoozedUntil = queueReminderSnoozedUntil.filter { $0.value > now }
        let metrics = LabTaskPerformanceService.metricsByTask(labRows: labRows)
        activeQueueReminder = LabTaskPerformanceService
            .queueAgingReminders(for: labRows, metricsByTask: metrics, now: now)
            .first { reminder in
                (queueReminderSnoozedUntil[reminder.rowID] ?? .distantPast) <= now
            }

        if activeQueueReminder != nil {
            AppHaptics.selection()
        }
    }

    private func queueReminderMessage(_ reminder: LabQueueAgingReminder) -> String {
        let elapsed = labDurationLabel(reminder.elapsedMinutes)
        let expected = labDurationLabel(reminder.expectedMinutes)
        let agePhrase = reminder.status == .received ? "has been waiting" : "has been in progress"
        let base = "\(reminder.patientDisplayKey) for \(reminder.doctorName) \(agePhrase) \(elapsed). \(reminder.taskLabel) usually takes about \(expected)."
        if let stepLabel = reminderCompletionStepLabel(reminder) {
            return "\(base) Is the \(stepLabel) step finished, or is the whole case complete?"
        }
        return base
    }

    private func snoozeQueueReminder(_ reminder: LabQueueAgingReminder, minutes: Int = 30) {
        queueReminderSnoozedUntil[reminder.rowID] = Date().addingTimeInterval(TimeInterval(minutes * 60))
        activeQueueReminder = nil
        AppHaptics.selection()
    }

    private func beginReminderCase(_ reminder: LabQueueAgingReminder) {
        updateReminderCase(
            reminder,
            to: .inProgress,
            successMessage: "Started lab timer. I will check this case again later."
        )
    }

    private func completeReminderCase(_ reminder: LabQueueAgingReminder) {
        updateReminderCase(
            reminder,
            to: .completed,
            successMessage: "Marked whole lab case completed."
        )
    }

    private func completeReminderStep(_ reminder: LabQueueAgingReminder) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            activeQueueReminder = nil
            handleQuickLogSaved(message: SignedInIdentityStore.editingDeniedMessage, isError: true)
            return
        }
        guard let row = labRows.first(where: { $0.id == reminder.rowID }) else {
            activeQueueReminder = nil
            handleQuickLogSaved(message: "That lab case is no longer in the queue.", isError: true)
            return
        }
        guard let stepKey = reminderCompletionStepKey(for: row) else {
            completeReminderCase(reminder)
            return
        }

        let before = LabWorkSnapshot(row: row)
        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        if labSettings.autoPauseEnabled {
            _ = LabTimerAutoPauseService.applyEligibleTransitionsBeforeStatusChange(
                for: row,
                targetStatus: .inProgress,
                referenceDate: timestamp,
                cutoffMinutesAfterMidnight: labSettings.autoPauseCutoffMinutesAfterMidnight,
                resumeMinutesAfterMidnight: labSettings.autoResumeMinutesAfterMidnight,
                actorName: actorName
            )
        }
        guard let result = LabWorkStepCompletionService.completeStep(
            stepKey,
            for: row,
            actorName: actorName,
            timestamp: timestamp,
            pauseWhenRemaining: true
        ) else {
            activeQueueReminder = nil
            handleQuickLogSaved(message: "That lab step is no longer available.", isError: true)
            return
        }

        do {
            try modelContext.save()
            ImprovementInstrumentationService.recordLabTaskAction(.labTaskCompleted)
            let stepLabel = labSettings.displayName(forTaskKey: stepKey)
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(
                action: "step-completed",
                row: row,
                details: summary.isEmpty ? stepLabel : summary,
                actor: auditActor
            )
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: labSettings.labExportEnabled)
            queueReminderSnoozedUntil.removeValue(forKey: reminder.rowID)
            activeQueueReminder = nil
            let message = result.completedWholeCase
                ? "Completed \(stepLabel) and marked the whole lab case completed."
                : "Completed \(stepLabel). Case remains open for the remaining steps."
            handleQuickLogSaved(message: message, isError: false)
        } catch {
            activeQueueReminder = nil
            handleQuickLogSaved(message: "Could not update lab step: \(error.localizedDescription)", isError: true)
        }
    }

    private func reminderCompletionStepKey(_ reminder: LabQueueAgingReminder) -> String? {
        guard let row = labRows.first(where: { $0.id == reminder.rowID }) else { return nil }
        return reminderCompletionStepKey(for: row)
    }

    private func reminderCompletionStepKey(for row: LabWorkLog) -> String? {
        guard row.workflowTaskStepKeys.count > 1 else { return nil }
        return row.activeTaskStepKeyForTiming ?? row.incompleteTaskStepKeys.first
    }

    private func reminderCompletionStepLabel(_ reminder: LabQueueAgingReminder) -> String? {
        guard let stepKey = reminderCompletionStepKey(reminder) else { return nil }
        return labSettings.displayName(forTaskKey: stepKey)
    }

    private func updateReminderCase(
        _ reminder: LabQueueAgingReminder,
        to newStatus: LabWorkStatus,
        successMessage: String
    ) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            activeQueueReminder = nil
            handleQuickLogSaved(message: SignedInIdentityStore.editingDeniedMessage, isError: true)
            return
        }
        guard let row = labRows.first(where: { $0.id == reminder.rowID }) else {
            activeQueueReminder = nil
            handleQuickLogSaved(message: "That lab case is no longer in the queue.", isError: true)
            return
        }

        let before = LabWorkSnapshot(row: row)
        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        if labSettings.autoPauseEnabled {
            _ = LabTimerAutoPauseService.applyEligibleTransitionsBeforeStatusChange(
                for: row,
                targetStatus: newStatus,
                referenceDate: timestamp,
                cutoffMinutesAfterMidnight: labSettings.autoPauseCutoffMinutesAfterMidnight,
                resumeMinutesAfterMidnight: labSettings.autoResumeMinutesAfterMidnight,
                actorName: actorName
            )
        }
        row.updateStatus(newStatus, actorName: actorName, timestamp: timestamp)
        var startedTaskStep = false
        if row.status == .inProgress,
           row.activeTaskStepKeyForTiming == nil,
           let firstStep = row.incompleteTaskStepKeys.first {
            row.startTaskStep(firstStep, actorName: actorName, timestamp: timestamp)
            startedTaskStep = true
        }

        do {
            try modelContext.save()
            if startedTaskStep {
                ImprovementInstrumentationService.recordLabTaskAction(.labTaskStarted)
            }
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(action: "status-changed", row: row, details: summary.isEmpty ? newStatus.displayName : summary, actor: auditActor)
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: labSettings.labExportEnabled)
            queueReminderSnoozedUntil.removeValue(forKey: reminder.rowID)
            activeQueueReminder = nil
            handleQuickLogSaved(message: successMessage, isError: false)
        } catch {
            activeQueueReminder = nil
            handleQuickLogSaved(message: "Could not update lab case: \(error.localizedDescription)", isError: true)
        }
    }

    private func pauseRunningBenchTimers() {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            handleQuickLogSaved(message: SignedInIdentityStore.editingDeniedMessage, isError: true)
            return
        }
        let rows = runningBenchRows
        guard !rows.isEmpty else {
            toastMessage = "No running lab timers to pause."
            return
        }

        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        for row in rows {
            row.updateStatus(.onHold, actorName: actorName, timestamp: timestamp)
        }

        do {
            try modelContext.save()
            for row in rows {
                LabWorkAuditService.log(action: "paused", row: row, details: "Paused lab timer", actor: auditActor)
            }
            handleQuickLogSaved(
                message: "Paused \(rows.count) running lab timer\(rows.count == 1 ? "" : "s").",
                isError: false
            )
        } catch {
            handleQuickLogSaved(message: "Could not pause lab timers: \(error.localizedDescription)", isError: true)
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
    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse), SortDescriptor(\LabWorkLog.updatedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @StateObject private var labSettings = LabSettingsService.shared
    @StateObject private var cardCaptureState = LabCardCaptureState.shared
    @State private var doctorField = LabQuickLogDoctorField()
    @State private var showDoctorPicker = false
    @State private var selectedPanColorName: String = ""
    @State private var panSelectionIsProtected = false
    @State private var patientDisplayKey: String = ""
    @State private var selectedTaskKeys: Set<String> = []
    @State private var primaryTaskKey: String?
    @State private var workUnitCount: Int = 1
    @State private var selectedStatus: LabWorkStatus = .inProgress
    @State private var includeDueDate: Bool = false
    @State private var dueDate: Date = .now
    @State private var linkedCDLCaseNumber: String = ""
    @State private var instructionNote: String = ""
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var selectedPhotoImage: UIImage?
    @State private var showPhotoPicker: Bool = false
    @State private var showCamera: Bool = false
    @State private var hasActiveCapture: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var isSaving: Bool = false
    @State private var isScanningCaseCard: Bool = false
    @State private var activeCaseCardScanID: UUID?
    @State private var scanFilledPatientValue: String?
    @State private var detectedPanColorName: String?
    @State private var activePanDetectionID: UUID?
    @State private var isDetectingPanColor = false
    @State private var scanDiagnostics: LabCaseCardScanDiagnostics?
    @State private var caseCardScanMessage: String?
    @State private var caseCardScanDebugSummary: String?
    @State private var caseCardScanMessageIsError: Bool = false
    @State private var casePanColorDetectionMessage: String?
    @State private var casePanColorDetectionIsWarning: Bool = false
    @State private var scanSuggestions = LabScanSuggestions()
    @State private var usesSuggestedDueDate: Bool = true
    @State private var taskPerformanceMemo = LabTaskPerformanceMemo()

    let knownDoctors: [String]
    let onSaved: (String, Bool) -> Void

    private var doctorName: String { doctorField.value }

    private var taskPerformanceByKey: [String: LabTaskPerformanceMetrics] {
        taskPerformanceMemo.metrics(labRows: labRows)
    }

    private var selectedTaskPerformance: LabTaskPerformanceMetrics? {
        guard let primaryTaskKey else { return nil }
        return taskPerformanceByKey[primaryTaskKey]
    }

    private var suggestedDueDateForSelection: Date? {
        selectedTaskPerformance?.suggestedDueDate(from: Date())
    }

    @ViewBuilder
    private var caseCardSuggestions: some View {
        if let suggestion = doctorField.suggestion, suggestion.confirmedValue(currentValue: doctorName) != nil {
                Button("Best guess: \(suggestion.value). Tap to confirm.") {
                    doctorField.confirm(suggestion)
                }
            }
            if let suggestion = scanSuggestions.patient, suggestion.confirmedValue(currentValue: patientDisplayKey) != nil {
                Button("Best guess: \(suggestion.value). Tap to confirm.") {
                    guard suggestion.confirm(&patientDisplayKey) else { return }
                    scanFilledPatientValue = nil
                    scanSuggestions.patient = nil
                }
            }
    }

    private func doctorMappedToPanColor(for panColor: String) -> String? {
        let mappings = labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings)
        let matches = LabSettingsService.doctorNames(forPanColorName: panColor, in: mappings)
        return matches.count == 1 ? matches[0] : nil
    }

    var body: some View {
        Section("Quick Log") {
            VStack(alignment: .leading, spacing: 8) {
                Text("Case card scan")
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
                    Button {
                        showPhotoPicker = true
                    } label: {
                        Label(selectedPhotoImage == nil ? "Choose card photo" : "Replace card photo", systemImage: "photo")
                    }

                    Button("Take card photo") {
                        presentCamera()
                    }

                    if selectedPhotoImage != nil {
                        Button("Remove photo", role: .destructive) {
                            selectedPhotoItem = nil
                            scanDiagnostics = nil
                            scanSuggestions.clear()
                            doctorField.suggestion = nil
                            selectedPhotoImage = nil
                            caseCardScanMessage = nil
                            if !panSelectionIsProtected { selectedPanColorName = "" }
                            activePanDetectionID = nil
                            isDetectingPanColor = false
                            casePanColorDetectionMessage = nil
                            casePanColorDetectionIsWarning = false
                            scanSuggestions.clear()
                            doctorField.suggestion = nil
                        }
                    }
                }

                Button(isScanningCaseCard ? "Scanning case card..." : "Scan card to fill patient and doctor") {
                    guard let selectedPhotoImage else { return }
                    Task {
                        await scanCaseCard(using: selectedPhotoImage, overwriteExisting: true)
                    }
                }
                .disabled(selectedPhotoImage == nil || isScanningCaseCard)

                if isScanningCaseCard {
                    HStack(spacing: 8) {
                        ProgressView()
                            .controlSize(.small)
                        Text(caseCardScanMessage ?? LabCaseCardScanProgress.readingText.message)
                    }
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                } else if let caseCardScanMessage {
                    Text(caseCardScanStatusMessage(
                        caseCardScanMessage, debugSummary: caseCardScanDebugSummary,
                        visibility: syncSettings.staffVisibility
                    ))
                        .font(.caption2)
                        .foregroundStyle(caseCardScanMessageIsError ? .orange : .secondary)
                } else {
                    Text("Start here. The scanner reads the visible card first, then shows when AI handwriting assist is checking the image.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if syncSettings.staffVisibility.showsEngineering, let scanDiagnostics {
                LabCaseCardScanDetailsView(diagnostics: scanDiagnostics)
            }

            LabPanColorPicker(selection: panColorSelectionBinding, message: casePanColorDetectionMessage, isWarning: casePanColorDetectionIsWarning, isDetecting: isDetectingPanColor, suggestion: scanSuggestions.panColor)

            Button {
                showDoctorPicker = true
                syncCaptureState()
            } label: {
                Label("Choose doctor", systemImage: "person.crop.circle.badge.checkmark")
            }
            .accessibilityIdentifier("lab.doctor.choose")
            .sheet(isPresented: $showDoctorPicker) {
                LabDoctorPickerSheet(
                    doctorOptions: knownDoctors,
                    doctorContacts: doctorContacts,
                    selectedDoctor: doctorName
                ) { option in
                    doctorField.choose(option)
                    AppHaptics.selection()
                }
            }
            caseCardSuggestions
            TextField("Doctor", text: Binding(
                get: { doctorField.value },
                set: { doctorField.edit($0) }
            ))
                .accessibilityIdentifier("lab.doctor.name")
            Text("Choose or type the doctor for this case. The pan color and saved doctor mappings stay as entered.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            TextField("Patient ID", text: $patientDisplayKey)
                .textInputAutocapitalization(.characters)
                .accessibilityIdentifier("lab.patient")

            VStack(alignment: .leading, spacing: 8) {
                Text("Task types")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                LabTaskTypeSelector(
                    selectedTaskKeys: $selectedTaskKeys,
                    taskPerformanceByKey: taskPerformanceByKey
                )
                LabWorkloadEditor(
                    availableTaskKeys: sortedSelectedTaskKeys,
                    primaryTaskKey: $primaryTaskKey,
                    workUnitCount: $workUnitCount,
                    taskPerformanceByKey: taskPerformanceByKey
                )
                if let selectedTaskPerformance {
                    VStack(alignment: .leading, spacing: 4) {
                        if let estimatedBenchMinutes = selectedTaskPerformance.estimatedBenchMinutes(forWorkUnitCount: workUnitCount) {
                            Text("Estimated lab time: \(labDurationLabel(estimatedBenchMinutes))")
                        }
                        Text("Turnaround estimate: \(labBusinessDayLabel(selectedTaskPerformance.suggestedTurnaroundBusinessDays))")
                        if let suggestedDueDateForSelection {
                            Text("Suggested due: \(suggestedDueDateForSelection.formatted(date: .abbreviated, time: .omitted))")
                        }
                    }
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                }
            }

            Picker("Status", selection: $selectedStatus) {
                ForEach(LabWorkStatus.allCases) { status in
                    Text(status.displayName).tag(status)
                }
            }

            Toggle("Due date", isOn: $includeDueDate)
            if includeDueDate {
                DatePicker("Needed by", selection: $dueDate, displayedComponents: [.date])
                if usesSuggestedDueDate, let suggestedDueDateForSelection {
                    Text("Auto-updating from current task averages.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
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

            Button(isSaving ? "Saving..." : "Save quick log") {
                saveQuickLog()
            }
            .disabled(isSaving)
            .accessibilityIdentifier("lab.quickLog.save")
        }
        .photosPicker(isPresented: $showPhotoPicker, selection: $selectedPhotoItem, matching: .images)
        .fullScreenCover(isPresented: $showCamera) {
            CameraImagePicker { image in
                scanDiagnostics = nil
                scanSuggestions.clear()
                doctorField.suggestion = nil
                selectedPhotoImage = image
                detectAndApplyPanColor(from: image)
                showCamera = false
                Task {
                    await scanCaseCard(using: image, overwriteExisting: true)
                }
            } onCancel: {
                showCamera = false
            }
            .ignoresSafeArea()
        }
        .alert("Camera unavailable", isPresented: Binding(
            get: { cameraAlertMessage != nil },
            set: { if !$0 { cameraAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
        .task(id: selectedPhotoItem) {
            await loadSelectedPhoto()
        }
        .onAppear {
            syncPrimaryTaskSelection()
            syncSuggestedDueDateIfNeeded()
        }
        .onDisappear {
            syncCaptureState(isActive: false)
        }
        .onChange(of: showPhotoPicker) { _, _ in
            syncCaptureState()
        }
        .onChange(of: showDoctorPicker) { _, _ in
            syncCaptureState()
        }
        .onChange(of: showCamera) { _, _ in
            syncCaptureState()
        }
        .onChange(of: isScanningCaseCard) { _, _ in
            syncCaptureState()
        }
        .onChange(of: patientDisplayKey) { _, value in
            if scanSuggestions.patient?.confirmedValue(currentValue: value) == nil { scanSuggestions.patient = nil }
            if value != scanFilledPatientValue { scanFilledPatientValue = nil }
        }
        .onChange(of: selectedStatus) { _, _ in
            AppHaptics.selection()
        }
        .onChange(of: selectedPanColorName) { _, newValue in
            if newValue != detectedPanColorName {
                casePanColorDetectionMessage = nil
                casePanColorDetectionIsWarning = false
            }
            applyDoctorForPanColor(newValue)
        }
        .onChange(of: selectedTaskKeys) { _, _ in
            syncPrimaryTaskSelection()
            syncSuggestedDueDateIfNeeded()
        }
        .onChange(of: primaryTaskKey) { _, _ in
            workUnitCount = primaryTaskKey.map { labSettings.defaultWorkUnitCount(forTaskKey: $0) } ?? 1
            syncSuggestedDueDateIfNeeded()
        }
        .onChange(of: workUnitCount) { _, _ in
            syncSuggestedDueDateIfNeeded()
        }
        .onChange(of: includeDueDate) { _, isEnabled in
            if isEnabled {
                usesSuggestedDueDate = true
                syncSuggestedDueDateIfNeeded()
            }
        }
        .onChange(of: dueDate) { _, newValue in
            guard includeDueDate, let suggestedDueDateForSelection else { return }
            usesSuggestedDueDate = Calendar.current.isDate(newValue, inSameDayAs: suggestedDueDateForSelection)
        }
    }

    /// Keeps the shared capture flag in step with this screen's picker/scan state
    /// so the queue reminder alert cannot dismiss an open picker.
    private func syncCaptureState(isActive: Bool? = nil) {
        let active = isActive ?? (showDoctorPicker || showPhotoPicker || showCamera || isScanningCaseCard)
        guard active != hasActiveCapture else { return }
        hasActiveCapture = active
        if active {
            cardCaptureState.beginCapture()
        } else {
            cardCaptureState.endCapture()
        }
    }

    private func saveQuickLog() {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onSaved(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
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
            dueAt: includeDueDate ? Calendar.current.startOfDay(for: dueDate) : nil,
            doctorName: trimmedDoctor,
            patientDisplayKey: patientResolution.patientDisplayKey,
            patientRecordID: patientResolution.patientRecordID,
            taskTypeKeys: selectedTaskKeys.sorted {
                labSettings.displayName(forTaskKey: $0).localizedCaseInsensitiveCompare(
                    labSettings.displayName(forTaskKey: $1)
                ) == .orderedAscending
            },
            primaryTaskTypeKey: primaryTaskKey,
            workUnitCount: workUnitCount,
            statusKey: LabWorkStatus.received.rawValue,
            instructionNote: trimmedNote.isEmpty ? nil : trimmedNote,
            linkedCDLCaseNumber: trimmedLinkedCase.isEmpty ? nil : trimmedLinkedCase,
            createdByTech: technicianName,
            completedByTech: nil,
            sourceKey: WorkSource.inHouseLab.rawValue,
            cardPhotoRelativePath: photoFilename,
            isArchived: false,
            panColorName: LabWorkLog.trimmedValue(selectedPanColorName)
        )
        row.updateStatus(selectedStatus, actorName: technicianName, timestamp: receivedAt)
        if row.status == .inProgress,
           let firstStep = row.incompleteTaskStepKeys.first {
            row.startTaskStep(firstStep, actorName: technicianName, timestamp: receivedAt)
        }

        modelContext.insert(row)

        do {
            try modelContext.save()
            LabWorkAuditService.log(action: "created", row: row, details: "Created lab quick log", actor: auditActor)
            if let photoFilename {
                LabWorkAuditService.log(action: "photo-attached", row: row, details: "Attached card photo \(photoFilename)", actor: auditActor)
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
        activeCaseCardScanID = nil
        activePanDetectionID = nil
        isDetectingPanColor = false
        doctorField.reset(keeping: keepDoctor)
        scanFilledPatientValue = nil
        isScanningCaseCard = false
        patientDisplayKey = ""
        selectedTaskKeys = []
        primaryTaskKey = nil
        workUnitCount = 1
        selectedStatus = .inProgress
        includeDueDate = false
        dueDate = .now
        usesSuggestedDueDate = true
        linkedCDLCaseNumber = ""
        instructionNote = ""
        selectedPhotoItem = nil
        scanDiagnostics = nil
        scanSuggestions.clear()
        doctorField.suggestion = nil
        selectedPhotoImage = nil
        caseCardScanMessage = nil
        caseCardScanMessageIsError = false
        selectedPanColorName = ""
        panSelectionIsProtected = false
        casePanColorDetectionMessage = nil
        casePanColorDetectionIsWarning = false
        scanSuggestions.clear()
        doctorField.suggestion = nil
    }

    @MainActor
    private func loadSelectedPhoto() async {
        guard let selectedPhotoItem else { return }
        if let data = try? await selectedPhotoItem.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            guard self.selectedPhotoItem == selectedPhotoItem else { return }
            scanDiagnostics = nil
            scanSuggestions.clear()
            doctorField.suggestion = nil
            selectedPhotoImage = image
            detectAndApplyPanColor(from: image)
            await scanCaseCard(using: image, overwriteExisting: true)
        }
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    private var sortedSelectedTaskKeys: [String] {
        Array(selectedTaskKeys).sorted {
            labSettings.displayName(forTaskKey: $0).localizedCaseInsensitiveCompare(
                labSettings.displayName(forTaskKey: $1)
            ) == .orderedAscending
        }
    }

    private func syncPrimaryTaskSelection() {
        guard !sortedSelectedTaskKeys.isEmpty else {
            primaryTaskKey = nil
            workUnitCount = 1
            return
        }
        if let primaryTaskKey, sortedSelectedTaskKeys.contains(primaryTaskKey) {
            return
        }
        primaryTaskKey = sortedSelectedTaskKeys.first
    }

    private func syncSuggestedDueDateIfNeeded() {
        guard includeDueDate, usesSuggestedDueDate, let suggestedDueDateForSelection else { return }
        dueDate = suggestedDueDateForSelection
    }

    private func setProgrammaticDoctor(_ value: String, source: LabQuickLogDoctorField.Source) {
        doctorField.setProgrammatic(value, source: source)
    }

    private func applyDoctorForPanColor(_ panColorName: String) {
        guard let mappedDoctor = doctorMappedToPanColor(for: panColorName) else { return }
        if doctorField.source != .user {
            setProgrammaticDoctor(mappedDoctor, source: .panColor)
        }
        if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: mappedDoctor,
            scannedDoctor: doctorField.suggestion?.confirmedValue(currentValue: doctorName) ?? doctorName) {
            casePanColorDetectionMessage = conflict
            casePanColorDetectionIsWarning = true
        }
    }

    private var panColorSelectionBinding: Binding<String> {
        Binding(get: { selectedPanColorName }, set: { value in
            panSelectionIsProtected = true
            selectedPanColorName = value
            scanSuggestions.panColor = nil
            casePanColorDetectionMessage = nil
            casePanColorDetectionIsWarning = false
        })
    }

    private func detectAndApplyPanColor(from image: UIImage) {
        let detectionID = UUID()
        activePanDetectionID = detectionID
        isDetectingPanColor = true
        detectedPanColorName = nil
        Task { @MainActor in
            let observation = await LabCardPanColorIntake.observe(image: image)
            guard activePanDetectionID == detectionID, selectedPhotoImage === image else { return }
            isDetectingPanColor = false
            guard LabCardPanColorIntake.shouldApplyObservation(preservingChoice: panSelectionIsProtected) else { return }
            let outcome = LabCardPanColorIntake.outcome(observation: observation, mappings: labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings))
            detectedPanColorName = outcome.selectedPanColorName
            selectedPanColorName = outcome.selectedPanColorName ?? ""
            casePanColorDetectionMessage = outcome.message
            scanSuggestions.panColor = outcome.suggestedPanColorName
            casePanColorDetectionIsWarning = outcome.isWarning
            if let mappedDoctor = outcome.mappedDoctor {
                if doctorField.source == .empty || doctorField.source == .panColor {
                    setProgrammaticDoctor(mappedDoctor, source: .panColor)
                } else if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: mappedDoctor, scannedDoctor: doctorField.suggestion?.confirmedValue(currentValue: doctorName) ?? doctorName) {
                    casePanColorDetectionMessage = outcome.message + " " + conflict
                    casePanColorDetectionIsWarning = true
                }
            }
            if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: outcome.mappedDoctor,
                scannedDoctor: doctorField.suggestion?.confirmedValue(currentValue: doctorName) ?? doctorName) {
                casePanColorDetectionMessage = outcome.message + " " + conflict
                casePanColorDetectionIsWarning = true
            }
        }
    }

    @MainActor
    private func scanCaseCard(using image: UIImage, overwriteExisting: Bool) async {
        let trimmedPatient = patientDisplayKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDoctor = doctorName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !overwriteExisting, !trimmedPatient.isEmpty, !trimmedDoctor.isEmpty {
            return
        }

        isScanningCaseCard = true
        let scanID = UUID()
        scanSuggestions.clear()
        doctorField.suggestion = nil
        activeCaseCardScanID = scanID
        let patientAtScanStart = patientDisplayKey
        let doctorAtScanStart = doctorName
        caseCardScanMessageIsError = false
        caseCardScanDebugSummary = nil
        caseCardScanMessage = LabCaseCardScanProgress.readingText.message
        defer {
            if activeCaseCardScanID == scanID { isScanningCaseCard = false }
        }

        do {
            let result = try await LabCaseCardScanService.scanResult(
                from: image,
                patients: patients,
                knownDoctors: knownDoctors,
                progress: { progress in
                    guard activeCaseCardScanID == scanID, selectedPhotoImage === image else { return }
                    caseCardScanMessageIsError = false
                    caseCardScanMessage = progress.message
                }
            )

            guard activeCaseCardScanID == scanID, selectedPhotoImage === image else { return }
            let doctorUnchanged = doctorField.canOfferScanSuggestion(scanStartValue: doctorAtScanStart)
            let acceptedPatient = result.patientResolution.flatMap { resolution in
                caseCardScanCanApplyValue(existingValue: trimmedPatient, overwriteExisting: overwriteExisting, result: result)
                    ? LabCaseCardScanService.preferredPatientFieldValue(from: resolution) : nil
            }
            let patientUpdate = LabScanPatientUpdate(currentValue: patientDisplayKey,
                scanStartValue: patientAtScanStart, previousScanValue: scanFilledPatientValue,
                overwrite: overwriteExisting && result.patientResolution == nil, acceptedValue: acceptedPatient, suggestedValue: result.suggestedPatient)
            patientDisplayKey = patientUpdate.value
            scanFilledPatientValue = patientUpdate.scanFilledValue
            scanSuggestions.patient = patientUpdate.suggestion
            scanDiagnostics = result.diagnostics
            caseCardScanDebugSummary = LabCaseCardScanService.debugSummary(for: result)
            if let observation = result.diagnostics?.panColor {
                applyScanPanColorObservation(observation)
            }
            guard result.patientResolution != nil || result.doctorName != nil || result.suggestedDoctor != nil || result.suggestedPatient != nil else {
                caseCardScanMessageIsError = true
                caseCardScanMessage = caseCardScanDetailedMessage(
                    base: caseCardScanMissingMessage(
                        existingPatient: trimmedPatient,
                        existingDoctor: trimmedDoctor
                    ),
                    result
                )
                AppHaptics.error()
                return
            }

            let panDoctor = doctorMappedToPanColor(for: selectedPanColorName)
            let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: panDoctor, scannedDoctor: result.doctorName ?? result.suggestedDoctor)
            if let scannedDoctorName = result.doctorName,
               doctorName == doctorAtScanStart, doctorField.source != .user, panDoctor == nil,
               caseCardScanCanApplyValue(existingValue: trimmedDoctor, overwriteExisting: overwriteExisting, result: result) {
                setProgrammaticDoctor(scannedDoctorName, source: .scan)
            }
            if let conflict {
                casePanColorDetectionMessage = conflict
                casePanColorDetectionIsWarning = true
            }

            doctorField.suggestion = doctorUnchanged ? result.suggestedDoctor.map {
                LabScanFieldSuggestion(value: $0, fieldValue: doctorName)
            } : nil
            caseCardScanMessageIsError = false
            caseCardScanMessage = caseCardScanDetailedMessage(
                base: caseCardScanSuccessMessage(
                    result,
                    existingPatient: trimmedPatient,
                    existingDoctor: trimmedDoctor
                ),
                result
            )
            AppHaptics.success()
        } catch {
            guard activeCaseCardScanID == scanID, selectedPhotoImage === image else { return }
            caseCardScanMessageIsError = true
            caseCardScanMessage = "Case-card scan failed: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func applyScanPanColorObservation(_ observation: LabCasePanColorObservation) {
        guard LabCardPanColorIntake.shouldApplyObservation(preservingChoice: panSelectionIsProtected) else { return }
        let outcome = LabCardPanColorIntake.outcome(
            observation: observation,
            mappings: labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings)
        )
        guard outcome.selectedPanColorName != nil || detectedPanColorName == nil else { return }
        detectedPanColorName = outcome.selectedPanColorName
        selectedPanColorName = outcome.selectedPanColorName ?? ""
        casePanColorDetectionMessage = outcome.message
        scanSuggestions.panColor = outcome.suggestedPanColorName
        casePanColorDetectionIsWarning = outcome.isWarning
        if let mappedDoctor = outcome.mappedDoctor,
           doctorField.source == .empty || doctorField.source == .panColor {
            setProgrammaticDoctor(mappedDoctor, source: .panColor)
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
            LabDebouncedSearchField(title: "Search queue", appliedText: $searchText)
        }

        TechnicianDashboardSection(rows: dashboardRows) { row, status, message in
            update(row: row, to: status, successMessage: message)
        }

        Section("Open Queue") {
            if rows.isEmpty {
                Text("No open lab work matches the current filters.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(rows) { row in
                    VStack(alignment: .leading, spacing: 10) {
                        NavigationLink {
                            LabWorkDetailView(row: row, onUpdated: onUpdated)
                        } label: {
                            LabWorkRowView(row: row)
                        }
                        .accessibilityIdentifier("lab.queue.row.\(row.id.uuidString)")

                        if let action = LabQueueTimerAction(status: row.status) {
                            LabQueueTimerButton(action: action) {
                                update(row: row, to: action.targetStatus, successMessage: action.successMessage)
                            }
                        }
                    }
                    .swipeActions(edge: .leading, allowsFullSwipe: false) {
                        if row.status != .inProgress {
                            Button {
                                update(
                                    row: row,
                                    to: .inProgress,
                                    successMessage: "Marked in progress."
                                )
                            } label: {
                                Label("Start", systemImage: "play.fill")
                            }
                            .tint(ClinicVAColor.primaryBlue)
                        }

                        if row.status != .completed {
                            Button {
                                update(row: row, to: .completed, successMessage: "Marked whole case completed.")
                            } label: {
                                Label("Complete Case", systemImage: "checkmark.circle.fill")
                            }
                            .tint(ClinicVAColor.statusCompleted)
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        if row.status != .sentOut {
                            Button {
                                update(row: row, to: .sentOut, successMessage: "Marked sent out.")
                            } label: {
                                Label("Sent Out", systemImage: "paperplane.fill")
                            }
                            .tint(ClinicVAColor.statusOutsourced)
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

    private var dashboardRows: [LabWorkLog] {
        rows.filter { $0.status == .inProgress || $0.status == .onHold }
    }

    private func update(row: LabWorkLog, to newStatus: LabWorkStatus, successMessage: String) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
        let before = LabWorkSnapshot(row: row)
        let settings = LabSettingsService.shared
        let actorName = settings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        applyAutomaticTimerCatchUpIfNeeded(
            row: row,
            targetStatus: newStatus,
            timestamp: timestamp,
            actorName: actorName,
            settings: settings
        )
        row.updateStatus(newStatus, actorName: actorName, timestamp: timestamp)
        var startedTaskStep = false
        if newStatus == .inProgress,
           row.activeTaskStepKeyForTiming == nil,
           let nextStep = row.incompleteTaskStepKeys.first {
            row.startTaskStep(nextStep, actorName: actorName, timestamp: timestamp)
            startedTaskStep = true
        }

        do {
            try modelContext.save()
            if startedTaskStep {
                ImprovementInstrumentationService.recordLabTaskAction(.labTaskStarted)
            }
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(action: "status-changed", row: row, details: summary.isEmpty ? newStatus.displayName : summary, actor: auditActor)
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: LabSettingsService.shared.labExportEnabled)
            onUpdated(successMessage, false)
        } catch {
            onUpdated("Could not update lab status: \(error.localizedDescription)", true)
        }
    }

    private func applyAutomaticTimerCatchUpIfNeeded(
        row: LabWorkLog,
        targetStatus: LabWorkStatus,
        timestamp: Date,
        actorName: String?,
        settings: LabSettingsService
    ) {
        guard settings.autoPauseEnabled else { return }
        _ = LabTimerAutoPauseService.applyEligibleTransitionsBeforeStatusChange(
            for: row,
            targetStatus: targetStatus,
            referenceDate: timestamp,
            cutoffMinutesAfterMidnight: settings.autoPauseCutoffMinutesAfterMidnight,
            resumeMinutesAfterMidnight: settings.autoResumeMinutesAfterMidnight,
            actorName: actorName
        )
    }
}

private struct TechnicianDashboardSection: View {
    let rows: [LabWorkLog]
    let onStatusChange: (LabWorkLog, LabWorkStatus, String) -> Void

    var body: some View {
        Section("Technician Dashboard") {
            if rows.isEmpty {
                Text("No active lab timers.")
                    .foregroundStyle(.secondary)
            } else if rows.contains(where: \.isTimerRunning) {
                TimelineView(.periodic(from: .now, by: 15)) { context in
                    VStack(alignment: .leading, spacing: 12) {
                        ForEach(rows) { row in
                            TechnicianDashboardRow(
                                row: row,
                                now: context.date,
                                onStatusChange: onStatusChange
                            )
                            if row.id != rows.last?.id {
                                Divider()
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(rows) { row in
                        TechnicianDashboardRow(
                            row: row,
                            now: .now,
                            onStatusChange: onStatusChange
                        )
                        if row.id != rows.last?.id {
                            Divider()
                        }
                    }
                }
                .padding(.vertical, 4)
            }
        }
    }
}

private struct TechnicianDashboardRow: View {
    let row: LabWorkLog
    let now: Date
    let onStatusChange: (LabWorkLog, LabWorkStatus, String) -> Void

    private var taskKey: String? {
        row.activeTaskStepKeyForTiming
            ?? row.incompleteTaskStepKeys.first
            ?? row.primaryTaskKeyForAnalytics
    }

    private var taskLabel: String {
        guard let taskKey else { return row.primaryTaskLabel ?? "Lab work" }
        return LabSettingsService.shared.displayName(forTaskKey: taskKey)
    }

    private var expectedMinutes: Double {
        guard let taskKey else {
            return LabTimingSanityService.defaultExpectedBenchMinutes(for: row) ?? 60
        }
        let perCase = LabTimingSanityService.defaultExpectedBenchMinutes(
            forTaskKey: taskKey,
            workUnitCount: row.workUnitCountForTimingAnalytics(taskKey: taskKey)
        )
        return perCase * Double(row.resolvedBatchWorkCount)
    }

    private var elapsedMinutes: Double {
        if let activeDuration = row.currentActiveTaskStepDurationMinutes(referenceDate: now) {
            return activeDuration
        }
        guard row.status == .inProgress, let startedAt = row.startedAt, now > startedAt else { return 0 }
        return now.timeIntervalSince(startedAt) / 60
    }

    private var remainingMinutes: Double {
        expectedMinutes - elapsedMinutes
    }

    private var progressValue: Double {
        guard expectedMinutes > 0 else { return 0 }
        return min(max(elapsedMinutes / expectedMinutes, 0), 1)
    }

    private var timerTint: Color {
        if remainingMinutes < 0 { return ClinicVAColor.statusLate }
        if remainingMinutes <= 5 { return ClinicVAColor.statusDueSoon }
        return ClinicVAColor.healthAccent
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(row.patientDisplayKey)
                        .font(.subheadline.weight(.semibold))
                    Text("\(row.doctorName) - \(taskLabel)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Text(row.status == .onHold ? "Paused" : countdownLabel)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(row.status == .onHold ? ClinicVAColor.statusDueSoon : timerTint)
                    .monospacedDigit()
            }

            ProgressView(value: progressValue)
                .tint(timerTint)

            HStack(spacing: 8) {
                Label(labDurationLabel(elapsedMinutes), systemImage: "timer")
                Text("of \(labDurationLabel(expectedMinutes))")
                if row.resolvedBatchWorkCount > 1 {
                    Text("Batch x\(row.resolvedBatchWorkCount)")
                        .font(.caption2.weight(.semibold))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 3)
                        .background(ClinicVAColor.primaryBlue.opacity(0.12), in: Capsule())
                        .foregroundStyle(ClinicVAColor.primaryBlue)
                }
                Spacer()
                Button {
                    if row.status == .onHold {
                        onStatusChange(row, .inProgress, "Resumed lab timer.")
                    } else {
                        onStatusChange(row, .onHold, "Paused lab timer.")
                    }
                } label: {
                    Label(row.status == .onHold ? "Resume" : "Pause", systemImage: row.status == .onHold ? "play.fill" : "pause.fill")
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
    }

    private var countdownLabel: String {
        if remainingMinutes < 0 {
            return "Over by \(labDurationLabel(abs(remainingMinutes)))"
        }
        return "\(labDurationLabel(remainingMinutes)) left"
    }
}

private struct LabQueueTimerButton: View {
    let action: LabQueueTimerAction
    let perform: () -> Void

    var body: some View {
        Group {
            if action.isPrimary {
                button
                    .buttonStyle(.borderedProminent)
            } else {
                button
                    .buttonStyle(.bordered)
            }
        }
        .controlSize(.small)
        .tint(action.tint)
        .accessibilityHint(Text(action.accessibilityHint))
    }

    private var button: some View {
        Button(action: perform) {
            Label(action.title, systemImage: action.systemImage)
        }
    }
}

private struct LabQueueTimerAction {
    let title: String
    let systemImage: String
    let targetStatus: LabWorkStatus
    let successMessage: String
    let tint: Color
    let isPrimary: Bool
    let accessibilityHint: String

    init?(status: LabWorkStatus) {
        switch status {
        case .received:
            title = "Begin work"
            systemImage = "play.fill"
            targetStatus = .inProgress
            successMessage = "Marked in progress."
            tint = ClinicVAColor.healthAccent
            isPrimary = true
            accessibilityHint = "Begins tracked lab time for this in-house case."
        case .inProgress:
            title = "Pause timer"
            systemImage = "pause.fill"
            targetStatus = .onHold
            successMessage = "Paused lab timer."
            tint = ClinicVAColor.statusDueSoon
            isPrimary = false
            accessibilityHint = "Stops counting tracked lab time until the timer is resumed."
        case .onHold:
            title = "Resume timer"
            systemImage = "play.fill"
            targetStatus = .inProgress
            successMessage = "Resumed lab timer."
            tint = ClinicVAColor.healthAccent
            isPrimary = true
            accessibilityHint = "Restarts tracked lab time for this in-house case."
        default:
            return nil
        }
    }
}

private struct CompletedSection: View {
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @StateObject private var labSettings = LabSettingsService.shared
    @StateObject private var emailPresenter = LabCaseDoctorEmailPresenter()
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
            LabDebouncedSearchField(title: "Search completed", appliedText: $searchText)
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
                    .accessibilityIdentifier("lab.completed.row.\(row.id.uuidString)")
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        if row.status == .completed {
                            Button(emailPresenter.isPreparing ? "Preparing email..." : (LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row) ? "Email again" : "Email doctor")) {
                                emailPresenter.start(row: row, contacts: doctorContacts, taskLabel: { labSettings.displayName(forTaskKey: $0) }, technicianName: labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName) ?? "Lab technician")
                            }
                            .tint(.blue)
                            .disabled(emailPresenter.isPreparing)
                            .accessibilityIdentifier("lab.emailDoctor")
                        }
                    }
                }
            }
        }
        .labCaseDoctorEmailPresentation(emailPresenter)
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

            Text(workSummary)
                .font(.caption)

            if row.isTimerRunning {
                TimelineView(.periodic(from: .now, by: 60)) { context in
                    if let timingSummary = timingSummary(referenceDate: context.date) {
                        Text(timingSummary)
                            .font(.caption2)
                            .monospacedDigit()
                            .foregroundStyle(.secondary)
                    }
                }
            } else if let timingSummary = timingSummary(referenceDate: .now) {
                Text(timingSummary)
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 10) {
                Text("Received \(row.receivedAt.formatted(date: .abbreviated, time: .shortened))")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                if let dueAt = row.dueAt {
                    Text("Due \(dueAt.formatted(date: .abbreviated, time: .omitted))")
                        .font(.caption2)
                        .foregroundStyle(row.isOverdue() ? ClinicVAColor.statusLate : .secondary)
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

    private func timingSummary(referenceDate: Date) -> String? {
        if row.isTimerRunning {
            let runningDuration = row.currentBenchDurationMinutes(referenceDate: referenceDate)
            if runningDuration == nil {
                return "Timer running"
            }
            return "Timer running • \(labDurationLabel(runningDuration)) tracked"
        }

        if row.status == .onHold {
            return "On hold"
        }
        if row.status == .sentOut {
            return "Sent out"
        }

        guard let duration = row.benchDurationMinutes else { return nil }

        switch row.status {
        case .completed:
            return "Lab time \(labDurationLabel(duration))"
        default:
            return "Tracked \(labDurationLabel(duration))"
        }
    }

    private var workSummary: String {
        var parts = [
            row.taskLabels.joined(separator: " / "),
            row.workUnitSummary
        ]
        if row.resolvedBatchWorkCount > 1 {
            parts.append("Batch x\(row.resolvedBatchWorkCount)")
        }
        if !row.taskStepTimings.isEmpty {
            parts.append("\(row.taskStepTimings.count)/\(row.taskKeysForTimingAnalytics.count) steps done")
        }
        return parts.joined(separator: " • ")
    }

    private func statusColor(for status: LabWorkStatus) -> Color {
        ClinicVAColor.labStatus(status)
    }
}

private struct LabWorkDetailView: View {
    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @ObservedObject private var syncSettings = WebCDLSyncConnectionSettings.shared
    @Environment(\.modelContext) private var modelContext
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse), SortDescriptor(\LabWorkLog.updatedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var cdlRows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @StateObject private var labSettings = LabSettingsService.shared
    @StateObject private var cardCaptureState = LabCardCaptureState.shared
    @StateObject private var emailPresenter = LabCaseDoctorEmailPresenter()

    let row: LabWorkLog
    let onUpdated: (String, Bool) -> Void

    @State private var selectedPanColorName: String
    @State private var panSelectionIsProtected = false
    @State private var activePanDetectionID: UUID?
    @State private var isDetectingPanColor = false
    @State private var casePanColorDetectionMessage: String?
    @State private var casePanColorDetectionIsWarning = false
    @State private var scanSuggestions = LabScanSuggestions()
    @State private var lastProgrammaticDoctorValue: String?
    @State private var doctorEditRevision = 0
    @State private var doctorName: String
    @State private var patientDisplayKey: String
    @State private var selectedTaskKeys: Set<String>
    @State private var primaryTaskKey: String?
    @State private var workUnitCount: Int
    @State private var batchWorkCount: Int
    @State private var selectedStatus: LabWorkStatus
    @State private var includeDueDate: Bool
    @State private var dueDate: Date
    @State private var linkedCDLCaseNumber: String
    @State private var instructionNote: String
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var selectedPhotoImage: UIImage?
    @State private var markPhotoForRemoval: Bool = false
    @State private var showPhotoPicker: Bool = false
    @State private var showCamera: Bool = false
    @State private var hasActiveCapture: Bool = false
    @State private var cameraAlertMessage: String?
    @State private var auditEvents: [LabWorkAuditEvent] = []
    @State private var isScanningCaseCard: Bool = false
    @State private var activeCaseCardScanID: UUID?
    @State private var scanFilledPatientValue: String?
    @State private var scanDiagnostics: LabCaseCardScanDiagnostics?
    @State private var caseCardScanMessage: String?
    @State private var caseCardScanDebugSummary: String?
    @State private var caseCardScanMessageIsError: Bool = false
    @State private var usesSuggestedDueDate: Bool = false
    @State private var isChoosingNextStep: Bool = false
    @State private var taskPerformanceMemo = LabTaskPerformanceMemo()

    private var doctorOptions: [String] {
        LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: doctorContacts,
            labRows: labRows,
            cdlRows: cdlRows,
            presets: labSettings.doctorPresets
        )
    }

    private var taskPerformanceByKey: [String: LabTaskPerformanceMetrics] {
        taskPerformanceMemo.metrics(labRows: labRows)
    }

    private var selectedTaskPerformance: LabTaskPerformanceMetrics? {
        guard let primaryTaskKey else { return nil }
        return taskPerformanceByKey[primaryTaskKey]
    }

    private var suggestedDueDateForSelection: Date? {
        selectedTaskPerformance?.suggestedDueDate(from: row.receivedAt)
    }

    init(row: LabWorkLog, onUpdated: @escaping (String, Bool) -> Void) {
        self.row = row
        self.onUpdated = onUpdated
        _doctorName = State(initialValue: row.doctorName)
        _selectedPanColorName = State(initialValue: row.panColorName ?? "")
        _panSelectionIsProtected = State(initialValue: LabWorkLog.trimmedValue(row.panColorName) != nil)
        _patientDisplayKey = State(initialValue: row.patientDisplayKey)
        _selectedTaskKeys = State(initialValue: Set(row.taskTypeKeys))
        _primaryTaskKey = State(initialValue: row.primaryTaskTypeKey ?? row.taskTypeKeys.first)
        _workUnitCount = State(initialValue: row.resolvedWorkUnitCount)
        _batchWorkCount = State(initialValue: row.resolvedBatchWorkCount)
        _selectedStatus = State(initialValue: row.status)
        _includeDueDate = State(initialValue: row.dueAt != nil)
        _dueDate = State(initialValue: row.dueAt ?? row.receivedAt)
        _linkedCDLCaseNumber = State(initialValue: row.linkedCDLCaseNumber ?? "")
        _instructionNote = State(initialValue: row.instructionNote ?? "")
    }

    @ViewBuilder
    private var caseCardSuggestions: some View {
        if let suggestion = scanSuggestions.doctor, suggestion.confirmedValue(currentValue: doctorName) != nil {
                    Button("Best guess: \(suggestion.value). Tap to confirm.") {
                        guard suggestion.confirm(&doctorName) else { return }
                        scanSuggestions.doctor = nil
                    }
                }
                if let suggestion = scanSuggestions.patient, suggestion.confirmedValue(currentValue: patientDisplayKey) != nil {
                    Button("Best guess: \(suggestion.value). Tap to confirm.") {
                        guard suggestion.confirm(&patientDisplayKey) else { return }
                        scanFilledPatientValue = nil
                        scanSuggestions.patient = nil
                    }
                }
    }

    private var detailForm: some View {
        Form {
            Section("Case card") {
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
                    Button {
                        showPhotoPicker = true
                    } label: {
                        Label(row.cardPhotoRelativePath == nil ? "Choose card photo" : "Replace card photo", systemImage: "photo")
                    }
                    Button("Take card photo") {
                        presentCamera()
                    }
                    if row.cardPhotoRelativePath != nil || selectedPhotoImage != nil {
                        Button("Remove photo", role: .destructive) {
                            scanDiagnostics = nil
                            scanSuggestions.clear()
                            selectedPhotoImage = nil
                            selectedPhotoItem = nil
                            activePanDetectionID = nil
                            isDetectingPanColor = false
                            markPhotoForRemoval = true
                            caseCardScanMessage = nil
                        }
                    }
                }

                Button(isScanningCaseCard ? "Scanning case card..." : "Scan card to fill patient and doctor") {
                    guard let currentCardImage else { return }
                    Task {
                        selectedPhotoImage = currentCardImage
                        detectAndApplyPanColor(from: currentCardImage)
                        await scanCaseCard(using: currentCardImage, overwriteExisting: true)
                    }
                }
                .disabled(currentCardImage == nil || isScanningCaseCard)

                if isScanningCaseCard {
                    HStack(spacing: 8) {
                        ProgressView()
                            .controlSize(.small)
                        Text(caseCardScanMessage ?? LabCaseCardScanProgress.readingText.message)
                    }
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                } else if let caseCardScanMessage {
                    Text(caseCardScanStatusMessage(
                        caseCardScanMessage, debugSummary: caseCardScanDebugSummary,
                        visibility: syncSettings.staffVisibility
                    ))
                        .font(.caption2)
                        .foregroundStyle(caseCardScanMessageIsError ? .orange : .secondary)
                } else {
                    Text("Uses on-device OCR first, then AI handwriting assist if your proxy is enabled.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            if syncSettings.staffVisibility.showsEngineering, let scanDiagnostics {
                LabCaseCardScanDetailsView(diagnostics: scanDiagnostics)
            }

            Section("Details") {
                LabPanColorPicker(selection: panColorSelectionBinding, message: casePanColorDetectionMessage, isWarning: casePanColorDetectionIsWarning, isDetecting: isDetectingPanColor, suggestion: scanSuggestions.panColor)
                caseCardSuggestions
                TextField("Doctor", text: $doctorName)
                TextField("Patient ID", text: $patientDisplayKey)
                    .textInputAutocapitalization(.characters)

                LabTaskTypeSelector(
                    selectedTaskKeys: $selectedTaskKeys,
                    taskPerformanceByKey: taskPerformanceByKey
                )
                LabWorkloadEditor(
                    availableTaskKeys: sortedSelectedTaskKeys,
                    primaryTaskKey: $primaryTaskKey,
                    workUnitCount: $workUnitCount,
                    taskPerformanceByKey: taskPerformanceByKey
                )
                if let selectedTaskPerformance {
                    VStack(alignment: .leading, spacing: 4) {
                        if let estimatedBenchMinutes = selectedTaskPerformance.estimatedBenchMinutes(forWorkUnitCount: workUnitCount) {
                            Text("Estimated lab time: \(labDurationLabel(estimatedBenchMinutes))")
                        }
                        Text("Turnaround estimate: \(labBusinessDayLabel(selectedTaskPerformance.suggestedTurnaroundBusinessDays))")
                        if let suggestedDueDateForSelection {
                            Text("Suggested due: \(suggestedDueDateForSelection.formatted(date: .abbreviated, time: .omitted))")
                        }
                    }
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                }

                Picker("Status", selection: $selectedStatus) {
                    ForEach(LabWorkStatus.allCases) { status in
                        Text(status.displayName).tag(status)
                    }
                }

                Toggle("Due date", isOn: $includeDueDate)
                if includeDueDate {
                    DatePicker("Needed by", selection: $dueDate, displayedComponents: [.date])
                    if usesSuggestedDueDate, let suggestedDueDateForSelection {
                        Text("Auto-updating from current task averages.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                TextField("Linked CDL case number", text: $linkedCDLCaseNumber)
                    .textInputAutocapitalization(.characters)

                TextEditor(text: $instructionNote)
                    .frame(minHeight: 100)
            }

            Section("Lab timing") {
                TimelineView(.periodic(from: .now, by: 60)) { context in
                    HStack {
                        Text("Tracked lab time")
                        Spacer()
                        Text(labDurationLabel(row.currentBenchDurationMinutes(referenceDate: context.date)))
                            .monospacedDigit()
                    }
                }

                if row.benchDurationWasAutoAdjusted,
                   let rawBenchDurationMinutes = row.rawBenchDurationMinutes {
                    Text("Auto-adjusted from \(labDurationLabel(rawBenchDurationMinutes / Double(row.resolvedBatchWorkCount))) because it was far above the expected task time.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                Stepper(value: $batchWorkCount, in: 1...12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Batch count: \(batchWorkCount)")
                        Text("Use this when several cases were processed together; tracked time is divided per case.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                if let startedAt = row.startedAt {
                    HStack {
                        Text("Started")
                        Spacer()
                        Text(startedAt.formatted(date: .abbreviated, time: .shortened))
                            .foregroundStyle(.secondary)
                    }
                }

                if let completedAt = row.completedAt {
                    HStack {
                        Text("Completed")
                        Spacer()
                        Text(completedAt.formatted(date: .abbreviated, time: .shortened))
                            .foregroundStyle(.secondary)
                    }
                }

                if row.isTimerPaused, let pausedAt = row.pausedAt {
                    HStack {
                        Text("Paused")
                        Spacer()
                        Text(pausedAt.formatted(date: .abbreviated, time: .shortened))
                            .foregroundStyle(.secondary)
                    }
                    if let autoResumeAt = row.autoResumeAt {
                        HStack {
                            Text("Auto-resumes")
                            Spacer()
                            Text(autoResumeAt.formatted(date: .abbreviated, time: .shortened))
                                .foregroundStyle(.secondary)
                        }
                    }
                }

                Text(timingStatusMessage)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                Text("Lunch from 12:00 to 12:30 is excluded automatically.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)

                HStack {
                    switch row.status {
                    case .inProgress:
                        Button("Pause timer") {
                            saveChanges(statusOverride: .onHold, successMessage: "Paused lab timer.")
                        }
                        .buttonStyle(.bordered)
                        .tint(ClinicVAColor.statusDueSoon)

                        Button("Complete whole case") {
                            saveChanges(statusOverride: .completed, successMessage: "Marked whole case completed.")
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(ClinicVAColor.statusCompleted)
                    case .onHold:
                        Button("Resume timer") {
                            saveChanges(statusOverride: .inProgress, successMessage: "Resumed lab timer.")
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(ClinicVAColor.healthAccent)

                        Button("Complete whole case") {
                            saveChanges(statusOverride: .completed, successMessage: "Marked whole case completed.")
                        }
                        .buttonStyle(.bordered)
                    case .sentOut:
                        Button("Mark in progress") {
                            saveChanges(statusOverride: .inProgress, successMessage: "Marked in progress.")
                        }
                        .buttonStyle(.bordered)
                        .tint(ClinicVAColor.healthAccent)

                        Button("Complete whole case") {
                            saveChanges(statusOverride: .completed, successMessage: "Marked whole case completed.")
                        }
                        .buttonStyle(.bordered)
                    case .received:
                        Button("Begin work") {
                            saveChanges(statusOverride: .inProgress, successMessage: "Marked in progress.")
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(ClinicVAColor.healthAccent)

                        Button("Complete whole case") {
                            saveChanges(statusOverride: .completed, successMessage: "Marked whole case completed.")
                        }
                        .buttonStyle(.bordered)
                    case .completed, .cancelled:
                        Button("Reopen") {
                            saveChanges(statusOverride: .inProgress, successMessage: "Reopened and marked in progress.")
                        }
                        .buttonStyle(.bordered)
                    }
                }

                if row.taskKeysForTimingAnalytics.count > 1 {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Service steps")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        if let activeStep = row.activeTaskStepKeyForTiming {
                            HStack {
                                Label("Timing \(labSettings.displayName(forTaskKey: activeStep))", systemImage: "timer")
                                Spacer()
                                Text(labDurationLabel(row.currentActiveTaskStepDurationMinutes(referenceDate: .now)))
                                    .monospacedDigit()
                                    .foregroundStyle(.secondary)
                            }
                            .font(.caption)
                        }
                        ForEach(row.workflowTaskStepKeys, id: \.self) { taskKey in
                            let timing = row.taskStepTiming(for: taskKey)
                            let isActive = row.activeTaskStepKeyForTiming == taskKey
                            HStack(alignment: .firstTextBaseline) {
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 6) {
                                        Text(labSettings.displayName(forTaskKey: taskKey))
                                        if isActive {
                                            Text("Active")
                                                .font(.caption2.weight(.semibold))
                                                .foregroundStyle(ClinicVAColor.healthAccent)
                                        }
                                    }
                                    if let timing {
                                        Text("Completed \(labDurationLabel(timing.durationMinutes))")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    } else if isActive,
                                              let duration = row.currentActiveTaskStepDurationMinutes(referenceDate: .now) {
                                        Text("Running \(labDurationLabel(duration))")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                                Spacer()
                                if timing == nil {
                                    if isActive {
                                        Button("Complete step") {
                                            completeTaskStep(taskKey)
                                        }
                                        .buttonStyle(.borderedProminent)
                                        .controlSize(.small)
                                    } else {
                                        Button("Start step") {
                                            startTaskStep(taskKey)
                                        }
                                        .buttonStyle(.bordered)
                                        .controlSize(.small)
                                        .disabled(row.activeTaskStepKeyForTiming != nil)
                                    }
                                } else {
                                    Button("Reopen step") {
                                        reopenTaskStep(taskKey)
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                }
                            }
                        }
                    }
                }
            }

            Section("Actions") {
                if row.status == .completed {
                    Button(emailPresenter.isPreparing ? "Preparing email..." : (LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row) ? "Email again" : "Email doctor")) {
                        emailPresenter.start(row: row, contacts: doctorContacts, taskLabel: { labSettings.displayName(forTaskKey: $0) }, technicianName: labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName) ?? "Lab technician", onSent: { refreshAuditEvents() })
                    }
                    .disabled(emailPresenter.isPreparing)
                    .accessibilityIdentifier("lab.emailDoctor")
                    if LabCaseDoctorEmailService.isNotifiedForCurrentCompletion(row), let sentAt = row.doctorNotifiedAt {
                        Text("Emailed \(sentAt.formatted(date: .abbreviated, time: .shortened)) to \(row.doctorNotifiedRecipients ?? "")")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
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
        .labCaseDoctorEmailPresentation(emailPresenter)
        .clinicScreenSurface()
        .navigationTitle(row.patientDisplayKey)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") {
                    dismissKeyboard()
                }
            }
        }
    }

    private var detailPresentation: some View {
        detailForm
        .photosPicker(isPresented: $showPhotoPicker, selection: $selectedPhotoItem, matching: .images)
        .fullScreenCover(isPresented: $showCamera) {
            CameraImagePicker { image in
                scanDiagnostics = nil
                scanSuggestions.clear()
                selectedPhotoImage = image
                detectAndApplyPanColor(from: image)
                markPhotoForRemoval = false
                showCamera = false
                Task {
                    await scanCaseCard(using: image, overwriteExisting: false)
                }
            } onCancel: {
                showCamera = false
            }
            .ignoresSafeArea()
        }
        .alert("Camera unavailable", isPresented: Binding(
            get: { cameraAlertMessage != nil },
            set: { if !$0 { cameraAlertMessage = nil } }
        )) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(cameraAlertMessage ?? "")
        }
        .confirmationDialog("Start next step", isPresented: $isChoosingNextStep, titleVisibility: .visible) {
            ForEach(row.incompleteTaskStepKeys, id: \.self) { taskKey in
                Button(labSettings.displayName(forTaskKey: taskKey)) {
                    startTaskStep(taskKey)
                }
            }
            Button("Pause case for now", role: .cancel) {
                pauseCaseAfterStep()
            }
        } message: {
            Text("Choose the next service step to time for this case.")
        }
        .task(id: selectedPhotoItem) {
            await loadSelectedPhoto()
        }
    }

    private func doctorMappedToPanColor(for panColor: String) -> String? {
        let mappings = labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings)
        let matches = LabSettingsService.doctorNames(forPanColorName: panColor, in: mappings)
        return matches.count == 1 ? matches[0] : nil
    }

    var body: some View {
        detailPresentation
        .onAppear {
            syncPrimaryTaskSelection()
            syncSuggestedDueDatePreference()
            syncSuggestedDueDateIfNeeded()
            refreshAuditEvents()
        }
        .onDisappear {
            syncCaptureState(isActive: false)
        }
        .scrollDismissesKeyboard(.immediately)
        .onChange(of: showPhotoPicker) { _, _ in
            syncCaptureState()
        }
        .onChange(of: showCamera) { _, _ in
            syncCaptureState()
        }
        .onChange(of: isScanningCaseCard) { _, _ in
            syncCaptureState()
        }
        .onChange(of: selectedPanColorName) { _, value in
            guard let mappedDoctor = doctorMappedToPanColor(for: value) else { return }
            if doctorName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    scanSuggestions.doctor = scanSuggestions.doctor?.rebased(from: doctorName, to: mappedDoctor)
                    lastProgrammaticDoctorValue = mappedDoctor
                    doctorName = mappedDoctor
                }
            else if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: mappedDoctor, scannedDoctor: scanSuggestions.doctor?.confirmedValue(currentValue: doctorName) ?? doctorName) {
                casePanColorDetectionMessage = conflict
                casePanColorDetectionIsWarning = true
            }
        }
        .onChange(of: row.updatedAt) { _, _ in clearTransientScanState() }
        .onChange(of: doctorName) { _, value in
            if value != lastProgrammaticDoctorValue { doctorEditRevision += 1 }
            if scanSuggestions.doctor?.confirmedValue(currentValue: value) == nil { scanSuggestions.doctor = nil }
        }
        .onChange(of: patientDisplayKey) { _, value in
            if scanSuggestions.patient?.confirmedValue(currentValue: value) == nil { scanSuggestions.patient = nil }
            if value != scanFilledPatientValue { scanFilledPatientValue = nil }
        }
        .onChange(of: selectedStatus) { _, _ in
            AppHaptics.selection()
        }
        .onChange(of: selectedTaskKeys) { _, _ in
            syncPrimaryTaskSelection()
            syncSuggestedDueDateIfNeeded()
        }
        .onChange(of: primaryTaskKey) { _, _ in
            syncSuggestedDueDateIfNeeded()
        }
        .onChange(of: workUnitCount) { _, _ in
            syncSuggestedDueDateIfNeeded()
        }
        .onChange(of: includeDueDate) { _, isEnabled in
            if isEnabled {
                usesSuggestedDueDate = true
                syncSuggestedDueDateIfNeeded()
            } else {
                usesSuggestedDueDate = false
            }
        }
        .onChange(of: dueDate) { _, newValue in
            guard includeDueDate, let suggestedDueDateForSelection else { return }
            usesSuggestedDueDate = Calendar.current.isDate(newValue, inSameDayAs: suggestedDueDateForSelection)
        }
    }

    private func saveChanges(statusOverride: LabWorkStatus? = nil, successMessage: String? = nil) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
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

        row.panColorName = LabWorkLog.trimmedValue(selectedPanColorName)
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
        row.setPrimaryTaskTypeKey(primaryTaskKey)
        row.setWorkUnitCount(workUnitCount)
        row.setBatchWorkCount(batchWorkCount)
        row.dueAt = includeDueDate ? Calendar.current.startOfDay(for: dueDate) : nil
        row.instructionNote = trimmedInstructionNote.isEmpty ? nil : trimmedInstructionNote
        row.linkedCDLCaseNumber = trimmedLinkedCDLCaseNumber.isEmpty ? nil : trimmedLinkedCDLCaseNumber
        let resolvedStatus = statusOverride ?? selectedStatus
        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        applyAutomaticTimerCatchUpIfNeeded(targetStatus: resolvedStatus, timestamp: timestamp, actorName: actorName)
        row.updateStatus(resolvedStatus, actorName: actorName, timestamp: timestamp)
        if resolvedStatus == .inProgress,
           row.activeTaskStepKeyForTiming == nil,
           let nextStep = row.incompleteTaskStepKeys.first {
            row.startTaskStep(nextStep, actorName: actorName, timestamp: timestamp)
        }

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
                LabWorkAuditService.log(action: "photo-removed", row: row, details: "Removed card photo", actor: auditActor)
            } else if let previousPhoto,
                      let replacementFilename,
                      previousPhoto != replacementFilename {
                ImageStorageService.shared.delete(filename: previousPhoto)
                LabWorkAuditService.log(action: "photo-attached", row: row, details: "Replaced card photo \(replacementFilename)", actor: auditActor)
            } else if let replacementFilename {
                LabWorkAuditService.log(action: "photo-attached", row: row, details: "Attached card photo \(replacementFilename)", actor: auditActor)
            }
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(action: "updated", row: row, details: summary.isEmpty ? "Updated lab work entry" : summary, actor: auditActor)
            SheetsService.shared.autoPostLabIfEnabled(row: row, exportEnabled: labSettings.labExportEnabled)
            if row.panColorName != nil { panSelectionIsProtected = true }
            markPhotoForRemoval = false
            selectedPhotoItem = nil
            scanFilledPatientValue = nil
            clearTransientScanState()
            selectedPhotoImage = nil
            patientDisplayKey = patientResolution.patientDisplayKey
            batchWorkCount = row.resolvedBatchWorkCount
            selectedStatus = row.status
            syncSuggestedDueDatePreference()
            refreshAuditEvents()
            onUpdated(
                successMessage ?? (
                    patientResolution.matchedExistingPatient
                        ? "Lab work updated and matched to existing patient."
                        : "Lab work updated."
                ),
                false
            )
        } catch {
            if let replacementFilename {
                ImageStorageService.shared.delete(filename: replacementFilename)
            }
            onUpdated("Could not update lab work: \(error.localizedDescription)", true)
        }
    }

    private func applyAutomaticTimerCatchUpIfNeeded(
        targetStatus: LabWorkStatus,
        timestamp: Date,
        actorName: String?
    ) {
        guard labSettings.autoPauseEnabled else { return }
        _ = LabTimerAutoPauseService.applyEligibleTransitionsBeforeStatusChange(
            for: row,
            targetStatus: targetStatus,
            referenceDate: timestamp,
            cutoffMinutesAfterMidnight: labSettings.autoPauseCutoffMinutesAfterMidnight,
            resumeMinutesAfterMidnight: labSettings.autoResumeMinutesAfterMidnight,
            actorName: actorName
        )
    }

    private func toggleArchive() {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
        row.isArchived.toggle()
        row.updatedAt = .now
        do {
            try modelContext.save()
            LabWorkAuditService.log(
                action: row.isArchived ? "archived" : "unarchived",
                row: row,
                details: row.isArchived ? "Archived lab work entry" : "Restored lab work entry",
                actor: auditActor
            )
            refreshAuditEvents()
            onUpdated(row.isArchived ? "Lab work archived." : "Lab work restored.", false)
        } catch {
            row.isArchived.toggle()
            onUpdated("Could not update archive state: \(error.localizedDescription)", true)
        }
    }

    private func startTaskStep(_ taskKey: String) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
        let before = LabWorkSnapshot(row: row)
        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        row.startTaskStep(taskKey, actorName: actorName, timestamp: timestamp)

        do {
            try modelContext.save()
            ImprovementInstrumentationService.recordLabTaskAction(.labTaskStarted)
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(
                action: "step-started",
                row: row,
                details: summary.isEmpty ? labSettings.displayName(forTaskKey: taskKey) : summary,
                actor: auditActor
            )
            refreshAuditEvents()
            AppHaptics.success()
            selectedStatus = row.status
            onUpdated("Started \(labSettings.displayName(forTaskKey: taskKey)).", false)
        } catch {
            onUpdated("Could not update service step: \(error.localizedDescription)", true)
        }
    }

    private func completeTaskStep(_ taskKey: String) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
        let before = LabWorkSnapshot(row: row)
        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        let timestamp = Date()
        guard let result = LabWorkStepCompletionService.completeStep(
            taskKey,
            for: row,
            actorName: actorName,
            timestamp: timestamp,
            pauseWhenRemaining: false
        ) else {
            onUpdated("Could not update service step: step is no longer available.", true)
            return
        }

        do {
            try modelContext.save()
            ImprovementInstrumentationService.recordLabTaskAction(.labTaskCompleted)
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(
                action: "step-completed",
                row: row,
                details: summary.isEmpty ? labSettings.displayName(forTaskKey: taskKey) : summary,
                actor: auditActor
            )
            refreshAuditEvents()
            AppHaptics.success()
            selectedStatus = row.status
            onUpdated("Completed \(labSettings.displayName(forTaskKey: taskKey)).", false)
            if !result.remainingStepKeys.isEmpty {
                isChoosingNextStep = true
            }
        } catch {
            onUpdated("Could not update service step: \(error.localizedDescription)", true)
        }
    }

    private func reopenTaskStep(_ taskKey: String) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
        let before = LabWorkSnapshot(row: row)
        row.reopenTaskStep(taskKey)

        do {
            try modelContext.save()
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(
                action: "step-reopened",
                row: row,
                details: summary.isEmpty ? labSettings.displayName(forTaskKey: taskKey) : summary,
                actor: auditActor
            )
            refreshAuditEvents()
            AppHaptics.success()
            onUpdated("Reopened \(labSettings.displayName(forTaskKey: taskKey)).", false)
        } catch {
            onUpdated("Could not update service step: \(error.localizedDescription)", true)
        }
    }

    private func pauseCaseAfterStep() {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            onUpdated(SignedInIdentityStore.editingDeniedMessage, true)
            return
        }
        let before = LabWorkSnapshot(row: row)
        let actorName = labSettings.resolvedTechnicianName(fallback: CDLCaseAuditService.actorName)
        row.updateStatus(.onHold, actorName: actorName, timestamp: Date())

        do {
            try modelContext.save()
            let summary = LabWorkAuditService.changeSummary(from: before, to: row)
            LabWorkAuditService.log(
                action: "step-idle",
                row: row,
                details: summary.isEmpty ? "Paused after completed service step" : summary,
                actor: auditActor
            )
            refreshAuditEvents()
            selectedStatus = row.status
            AppHaptics.selection()
            onUpdated("Paused case until the next step is ready.", false)
        } catch {
            onUpdated("Could not pause lab work: \(error.localizedDescription)", true)
        }
    }

    @MainActor
    private func loadSelectedPhoto() async {
        guard let selectedPhotoItem else { return }
        if let data = try? await selectedPhotoItem.loadTransferable(type: Data.self),
           let image = UIImage(data: data) {
            guard self.selectedPhotoItem == selectedPhotoItem else { return }
            scanDiagnostics = nil
            scanSuggestions.clear()
            selectedPhotoImage = image
            detectAndApplyPanColor(from: image)
            markPhotoForRemoval = false
            await scanCaseCard(using: image, overwriteExisting: false)
        }
    }

    private func refreshAuditEvents() {
        auditEvents = LabWorkAuditService.events(for: row.id)
    }

    private func clearTransientScanState() {
        scanDiagnostics = nil
        scanSuggestions.clear()
        activeCaseCardScanID = nil
        isScanningCaseCard = false
        activePanDetectionID = nil
        isDetectingPanColor = false
        caseCardScanMessage = nil
        caseCardScanMessageIsError = false
    }

    private func dismissKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }

    private func presentCamera() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            cameraAlertMessage = "This device does not have an available camera."
            return
        }
        showCamera = true
    }

    /// Keeps the shared capture flag in step with this screen's picker/scan state
    /// so the queue reminder alert cannot dismiss an open picker.
    private func syncCaptureState(isActive: Bool? = nil) {
        let active = isActive ?? (showPhotoPicker || showCamera || isScanningCaseCard)
        guard active != hasActiveCapture else { return }
        hasActiveCapture = active
        if active {
            cardCaptureState.beginCapture()
        } else {
            cardCaptureState.endCapture()
        }
    }

    private var sortedSelectedTaskKeys: [String] {
        Array(selectedTaskKeys).sorted {
            labSettings.displayName(forTaskKey: $0).localizedCaseInsensitiveCompare(
                labSettings.displayName(forTaskKey: $1)
            ) == .orderedAscending
        }
    }

    private var currentCardImage: UIImage? {
        if let selectedPhotoImage {
            return selectedPhotoImage
        }
        guard !markPhotoForRemoval,
              let filename = row.cardPhotoRelativePath else {
            return nil
        }
        return ImageStorageService.shared.load(filename: filename)
    }

    private func syncPrimaryTaskSelection() {
        guard !sortedSelectedTaskKeys.isEmpty else {
            primaryTaskKey = nil
            workUnitCount = 1
            return
        }
        if let primaryTaskKey, sortedSelectedTaskKeys.contains(primaryTaskKey) {
            return
        }
        primaryTaskKey = sortedSelectedTaskKeys.first
    }

    private func syncSuggestedDueDateIfNeeded() {
        guard includeDueDate, usesSuggestedDueDate, let suggestedDueDateForSelection else { return }
        dueDate = suggestedDueDateForSelection
    }

    private func syncSuggestedDueDatePreference() {
        guard includeDueDate, let suggestedDueDateForSelection else {
            usesSuggestedDueDate = false
            return
        }
        usesSuggestedDueDate = Calendar.current.isDate(dueDate, inSameDayAs: suggestedDueDateForSelection)
    }

    private var timingStatusMessage: String {
        switch row.status {
        case .received:
            return "This older row has not been marked in progress yet. New lab rows start tracking automatically."
        case .inProgress:
            return "Timer is running. Pause it if you are interrupted or leaving for the day."
        case .onHold:
            return "Timer is paused. Resume when work restarts; paused time will not count."
        case .sentOut:
            return "This case is marked as sent out."
        case .completed:
            return "Completed rows feed the Lab timing report and learned turnaround estimates automatically."
        case .cancelled:
            return "Cancelled rows can be reopened if needed."
        }
    }

    private var panColorSelectionBinding: Binding<String> {
        Binding(get: { selectedPanColorName }, set: { value in
            panSelectionIsProtected = true
            selectedPanColorName = value
            scanSuggestions.panColor = nil
            casePanColorDetectionMessage = nil
            casePanColorDetectionIsWarning = false
        })
    }

    private func detectAndApplyPanColor(from image: UIImage) {
        let detectionID = UUID()
        activePanDetectionID = detectionID
        isDetectingPanColor = true
        Task { @MainActor in
            let observation = await LabCardPanColorIntake.observe(image: image)
            guard activePanDetectionID == detectionID, selectedPhotoImage === image else { return }
            isDetectingPanColor = false
            guard LabCardPanColorIntake.shouldApplyObservation(preservingChoice: panSelectionIsProtected) else { return }
            let outcome = LabCardPanColorIntake.outcome(observation: observation, mappings: labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings))
            selectedPanColorName = outcome.selectedPanColorName ?? ""
            casePanColorDetectionMessage = outcome.message
            scanSuggestions.panColor = outcome.suggestedPanColorName
            casePanColorDetectionIsWarning = outcome.isWarning
            if let mappedDoctor = outcome.mappedDoctor {
                if doctorName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    scanSuggestions.doctor = scanSuggestions.doctor?.rebased(from: doctorName, to: mappedDoctor)
                    lastProgrammaticDoctorValue = mappedDoctor
                    doctorName = mappedDoctor
                }
                else if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: mappedDoctor, scannedDoctor: scanSuggestions.doctor?.confirmedValue(currentValue: doctorName) ?? doctorName) {
                    casePanColorDetectionMessage = outcome.message + " " + conflict
                    casePanColorDetectionIsWarning = true
                }
            }
            if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: outcome.mappedDoctor,
                scannedDoctor: scanSuggestions.doctor?.confirmedValue(currentValue: doctorName) ?? doctorName) {
                casePanColorDetectionMessage = outcome.message + " " + conflict
                casePanColorDetectionIsWarning = true
            }
        }
    }

    @MainActor
    private func scanCaseCard(using image: UIImage, overwriteExisting: Bool) async {
        let trimmedPatient = patientDisplayKey.trimmingCharacters(in: .whitespacesAndNewlines)
        let trimmedDoctor = doctorName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !overwriteExisting, !trimmedPatient.isEmpty, !trimmedDoctor.isEmpty {
            return
        }

        isScanningCaseCard = true
        let scanID = UUID()
        scanSuggestions.clear()
        activeCaseCardScanID = scanID
        if selectedPhotoImage == nil { selectedPhotoImage = image }
        let patientAtScanStart = patientDisplayKey
        let doctorAtScanStart = doctorName
        let doctorRevisionAtScanStart = doctorEditRevision
        caseCardScanMessageIsError = false
        caseCardScanDebugSummary = nil
        caseCardScanMessage = LabCaseCardScanProgress.readingText.message
        defer { if activeCaseCardScanID == scanID { isScanningCaseCard = false } }

        do {
            let result = try await LabCaseCardScanService.scanResult(
                from: image,
                patients: patients,
                knownDoctors: doctorOptions,
                progress: { progress in
                    guard activeCaseCardScanID == scanID, selectedPhotoImage === image else { return }
                    caseCardScanMessageIsError = false
                    caseCardScanMessage = progress.message
                }
            )

            guard activeCaseCardScanID == scanID, selectedPhotoImage === image else { return }
            let doctorUnchanged = LabScanFieldSuggestion.canOffer(currentValue: doctorName,
                scanStartValue: doctorAtScanStart, programmaticValue: lastProgrammaticDoctorValue,
                userEdited: doctorEditRevision != doctorRevisionAtScanStart)
            let acceptedPatient = result.patientResolution.flatMap { resolution in
                caseCardScanCanApplyValue(existingValue: trimmedPatient, overwriteExisting: overwriteExisting, result: result)
                    ? LabCaseCardScanService.preferredPatientFieldValue(from: resolution) : nil
            }
            let patientUpdate = LabScanPatientUpdate(currentValue: patientDisplayKey,
                scanStartValue: patientAtScanStart, previousScanValue: scanFilledPatientValue,
                overwrite: overwriteExisting && result.patientResolution == nil, acceptedValue: acceptedPatient, suggestedValue: result.suggestedPatient)
            patientDisplayKey = patientUpdate.value
            scanFilledPatientValue = patientUpdate.scanFilledValue
            scanSuggestions.patient = patientUpdate.suggestion
            scanDiagnostics = result.diagnostics
            caseCardScanDebugSummary = LabCaseCardScanService.debugSummary(for: result)
            if let observation = result.diagnostics?.panColor,
               LabCardPanColorIntake.shouldApplyObservation(preservingChoice: panSelectionIsProtected) {
                let outcome = LabCardPanColorIntake.outcome(
                    observation: observation,
                    mappings: labSettings.effectivePanColors(for: doctorContacts, clinic: clinicSettings)
                )
                if let panColorName = outcome.selectedPanColorName {
                    selectedPanColorName = panColorName
                }
                casePanColorDetectionMessage = outcome.message
                scanSuggestions.panColor = outcome.suggestedPanColorName
                casePanColorDetectionIsWarning = outcome.isWarning
                if let mappedDoctor = outcome.mappedDoctor,
                   doctorName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    scanSuggestions.doctor = scanSuggestions.doctor?.rebased(from: doctorName, to: mappedDoctor)
                    lastProgrammaticDoctorValue = mappedDoctor
                    doctorName = mappedDoctor
                }
            }
            guard result.patientResolution != nil || result.doctorName != nil || result.suggestedDoctor != nil || result.suggestedPatient != nil else {
                caseCardScanMessageIsError = true
                caseCardScanMessage = caseCardScanDetailedMessage(
                    base: caseCardScanMissingMessage(
                        existingPatient: trimmedPatient,
                        existingDoctor: trimmedDoctor
                    ),
                    result
                )
                AppHaptics.error()
                return
            }

            if let scannedDoctorName = result.doctorName,
               doctorName == doctorAtScanStart, trimmedDoctor.isEmpty,
               caseCardScanCanApplyValue(existingValue: trimmedDoctor, overwriteExisting: overwriteExisting, result: result) {
                doctorName = scannedDoctorName
            }

            if let conflict = LabCardPanColorIntake.doctorConflictMessage(panDoctor: doctorMappedToPanColor(for: selectedPanColorName), scannedDoctor: result.doctorName ?? result.suggestedDoctor) {
                casePanColorDetectionMessage = conflict
                casePanColorDetectionIsWarning = true
            }

            scanSuggestions.doctor = doctorUnchanged ? result.suggestedDoctor.map {
                LabScanFieldSuggestion(value: $0, fieldValue: doctorName)
            } : nil
            caseCardScanMessageIsError = false
            caseCardScanMessage = caseCardScanDetailedMessage(
                base: caseCardScanSuccessMessage(
                    result,
                    existingPatient: trimmedPatient,
                    existingDoctor: trimmedDoctor
                ),
                result
            )
            AppHaptics.success()
        } catch {
            guard activeCaseCardScanID == scanID, selectedPhotoImage === image else { return }
            caseCardScanMessageIsError = true
            caseCardScanMessage = "Case-card scan failed: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }


}

private func caseCardScanSuccessMessage(
    _ result: LabCaseCardScanResult,
    existingPatient: String,
    existingDoctor: String
) -> String {
    var parts: [String] = []

    if let patientResolution = result.patientResolution {
        parts.append(caseCardScanPatientSuccessMessage(patientResolution))
    } else if existingPatient.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        parts.append("Patient ID still needs confirmation.")
    }

    if result.doctorName != nil {
        parts.append(
            result.matchedKnownDoctor
                ? (result.usedStructuredScan ? "Doctor matched from Dentist field." : "Doctor selected from your saved list.")
                : "Doctor filled from the case card."
        )
    } else if existingDoctor.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        parts.append("Doctor still needs confirmation.")
    }

    return parts.isEmpty ? "Case card scanned." : parts.joined(separator: " ")
}

private func caseCardScanPatientSuccessMessage(_ patientResolution: LabPatientResolution) -> String {
    if LabCaseCardScanService.nameOnlyDraft(from: patientResolution) != nil {
        return "Patient name filled; replace ???? with the last 4 digits from the card."
    }
    if LabPatientLinkService.isPartialIdentifierResolution(patientResolution) {
        return "Patient last 4 filled; patient name still needs confirmation."
    }
    if patientResolution.matchedExistingPatient {
        return patientResolution.canonicalPatientID == nil
            ? "Patient name matched; patient ID still needs confirmation."
            : "Patient matched to an existing patient."
    }
    return "Patient filled in CDL format."
}

private func caseCardScanCanApplyValue(
    existingValue: String,
    overwriteExisting: Bool,
    result: LabCaseCardScanResult
) -> Bool {
    if existingValue.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        return true
    }
    return overwriteExisting
}

private func caseCardScanDetailedMessage(
    base: String,
    _ result: LabCaseCardScanResult
) -> String {
    let parts = [base] + result.warnings

    var output: [String] = []
    var seen: Set<String> = []
    for part in parts {
        let trimmed = part.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, seen.insert(trimmed).inserted else { continue }
        output.append(trimmed)
    }
    return output.joined(separator: " ")
}

func caseCardScanStatusMessage(_ message: String, debugSummary: String?, visibility: StaffVisibility) -> String {
    guard visibility.showsEngineering, let debugSummary else { return message }
    return "\(message) \(debugSummary)"
}

private func caseCardScanMissingMessage(existingPatient: String, existingDoctor: String) -> String {
    let hasExistingPatient = !existingPatient.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    let hasExistingDoctor = !existingDoctor.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty

    switch (hasExistingPatient, hasExistingDoctor) {
    case (false, false):
        return "Couldn't read a patient ID or doctor from the case card. You can type them manually."
    case (false, true):
        return "Couldn't read a patient ID from the case card. You can type it manually."
    case (true, false):
        return "Couldn't read a doctor from the case card. You can type it manually."
    case (true, true):
        return "Couldn't read new values from the case card."
    }
}

/// Owns the typed text so a keystroke redraws only this field; the whole Lab
/// screen, which re-filters and re-ranks every lab row, updates once typing
/// pauses.
private struct LabDebouncedSearchField: View {
    let title: String
    @Binding var appliedText: String
    @State private var text: String = ""

    var body: some View {
        TextField(title, text: $text)
            .onAppear {
                if text != appliedText { text = appliedText }
            }
            // Leaving mid-pause keeps the last letters typed.
            .onDisappear {
                if text != appliedText { appliedText = text }
            }
            .task(id: text) {
                guard text != appliedText else { return }
                if !text.isEmpty {
                    try? await Task.sleep(for: .milliseconds(250))
                    guard !Task.isCancelled else { return }
                }
                appliedText = text
            }
    }
}

private struct LabTaskTypeSelector: View {
    @StateObject private var labSettings = LabSettingsService.shared
    @State private var showsTaskDefaults = false
    @Binding var selectedTaskKeys: Set<String>
    let taskPerformanceByKey: [String: LabTaskPerformanceMetrics]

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

                            Text(turnaroundText(for: task))
                                .font(.caption2)
                                .foregroundStyle(.secondary)

                            Text(workloadText(for: task))
                                .font(.caption2)
                                .foregroundStyle(.secondary)

                            if !task.isBuiltIn {
                                Text("Custom")
                                    .font(.caption2.weight(.semibold))
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 4)
                                    .background(ClinicVAColor.healthAccent.opacity(0.14), in: Capsule())
                                    .foregroundStyle(ClinicVAColor.healthAccent)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(isSelected ? ClinicVAColor.selectedField : ClinicVAColor.divider.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("lab.task.\(task.key)")
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }

            Button("Task units & default quantities") { showsTaskDefaults = true }
                .font(.caption)
                .accessibilityIdentifier("lab.taskDefaults.open")
        }
        .sheet(isPresented: $showsTaskDefaults) { LabTaskDefaultsSheet() }
    }

    private func turnaroundText(for task: LabTaskCatalogItem) -> String {
        guard let metrics = taskPerformanceByKey[task.key] else {
            return "\(task.defaultTurnaroundDays) business day\(task.defaultTurnaroundDays == 1 ? "" : "s")"
        }
        return "Avg \(labBusinessDayLabel(metrics.suggestedTurnaroundBusinessDays))"
    }

    private func workloadText(for task: LabTaskCatalogItem) -> String {
        guard let metrics = taskPerformanceByKey[task.key] else {
            return "Track by \(task.defaultWorkUnitLabel)"
        }
        if let averageMinutesPerUnit = metrics.averageMinutesPerUnit {
            return "Avg \(labDurationLabel(averageMinutesPerUnit)) per \(metrics.workUnitLabel)"
        }
        if let averageMinutesPerCase = metrics.averageMinutesPerCase {
            return "Avg \(labDurationLabel(averageMinutesPerCase)) per case"
        }
        return "Track by \(task.defaultWorkUnitLabel)"
    }
}

private struct LabTaskDefaultsSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var tasks = LabSettingsService.shared.taskCatalog

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Choose how each task is counted. These defaults apply when selecting the workload for a new case; existing case quantities stay as entered.")
                }
                ForEach($tasks) { $task in
                    Section(task.displayName) {
                        LabeledContent("Count by") {
                            TextField("unit, arch, tray...", text: $task.defaultWorkUnitLabel)
                                .textInputAutocapitalization(.never)
                        }
                        HStack {
                            Button("Units") { task.defaultWorkUnitLabel = "unit" }
                            Button("Arches") { task.defaultWorkUnitLabel = "arch" }
                                .accessibilityIdentifier("lab.taskDefaults.arch.\(task.key)")
                        }
                        .buttonStyle(.bordered)
                        Stepper(value: $task.defaultWorkUnitCount, in: 1...24) {
                            Text("Default: \(task.defaultWorkUnitCount) \(LabWorkLog.pluralizedWorkUnitLabel(task.defaultWorkUnitLabel, count: task.defaultWorkUnitCount))")
                        }
                        .accessibilityIdentifier("lab.taskDefaults.count.\(task.key)")
                    }
                }
            }
            .navigationTitle("Task defaults")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        LabSettingsService.shared.taskCatalog = tasks
                        LabSettingsService.shared.saveSettings()
                        dismiss()
                    }
                    .accessibilityIdentifier("lab.taskDefaults.save")
                }
            }
        }
    }
}

private struct LabWorkloadEditor: View {
    @StateObject private var labSettings = LabSettingsService.shared

    let availableTaskKeys: [String]
    @Binding var primaryTaskKey: String?
    @Binding var workUnitCount: Int
    let taskPerformanceByKey: [String: LabTaskPerformanceMetrics]

    var body: some View {
        if !availableTaskKeys.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                if availableTaskKeys.count > 1 {
                    Picker("Workload count applies to", selection: selectedPrimaryTaskKey) {
                        ForEach(availableTaskKeys, id: \.self) { key in
                            Text(labSettings.displayName(forTaskKey: key)).tag(key)
                        }
                    }
                }

                Stepper(value: $workUnitCount, in: 1...24) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Workload: \(workUnitSummary)")
                            .accessibilityIdentifier("lab.workload.summary")
                        Text("For multi-part cases, the timer is split across selected task types. This count applies to the selected workload type; other selected parts count as 1 unit.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        if let selectedMetrics, let estimatedBenchMinutes = selectedMetrics.estimatedBenchMinutes(forWorkUnitCount: workUnitCount) {
                            Text("Current average: \(labDurationLabel(estimatedBenchMinutes)) for this workload.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                .accessibilityIdentifier("lab.workload.count")
            }
            .onChange(of: primaryTaskKey) { _, _ in
                AppHaptics.selection()
            }
        }
    }

    private var selectedPrimaryTaskKey: Binding<String> {
        Binding(
            get: { primaryTaskKey ?? availableTaskKeys.first ?? "" },
            set: { primaryTaskKey = $0 }
        )
    }

    private var workUnitSummary: String {
        let unitLabel = labSettings.defaultWorkUnitLabel(forTaskKey: selectedPrimaryTaskKey.wrappedValue)
        return "\(workUnitCount) \(LabWorkLog.pluralizedWorkUnitLabel(unitLabel, count: workUnitCount))"
    }

    private var selectedMetrics: LabTaskPerformanceMetrics? {
        let key = selectedPrimaryTaskKey.wrappedValue
        guard !key.isEmpty else { return nil }
        return taskPerformanceByKey[key]
    }
}


private struct LabPanColorPicker: View {
    @ObservedObject private var clinicSettings = ClinicSettingsCache.shared
    @StateObject private var settings = LabSettingsService.shared
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @Binding var selection: String
    let message: String?
    let isWarning: Bool
    let isDetecting: Bool
    /// Low-confidence best guess. Shown for the user to confirm; never
    /// selected automatically.
    var suggestion: String? = nil

    private var mappings: [LabDoctorPanColorMapping] {
        settings.effectivePanColors(for: doctorContacts, clinic: clinicSettings)
    }

    private var options: [String] {
        let palette = LabSettingsService.panColorPickerOptions(from: mappings)
        return selection.isEmpty || palette.contains(selection) ? palette : palette + [selection]
    }

    var body: some View {
        Picker("Case pan color", selection: $selection) {
            Text("None").tag("")
            ForEach(options, id: \.self) { Text($0).tag($0) }
        }
        .accessibilityIdentifier("lab.panColor")
        .accessibilityValue(selection.isEmpty ? "None" : selection)
        if !isDetecting, selection.isEmpty, let suggestion {
            Button {
                selection = suggestion
            } label: {
                Label("Best guess: \(suggestion). Tap to confirm.", systemImage: "questionmark.circle")
            }
            .font(.caption)
            .accessibilityIdentifier("lab.panColor.confirmSuggestion")
        }
        if isDetecting {
            HStack { ProgressView().controlSize(.small); Text("Detecting pan color...") }.font(.caption2)
        } else if let message {
            Text(message).font(.caption2).foregroundStyle(isWarning ? ClinicVAColor.statusDueSoon : .secondary)
        } else if !selection.isEmpty {
            let doctors = LabSettingsService.doctorNames(forPanColorName: selection, in: mappings)
            Text(doctors.count == 1 ? "Pan color maps to \(doctors[0])." : "Choose the doctor manually; this color has no unique doctor mapping.")
                .font(.caption2).foregroundStyle(.secondary)
        }
    }
}
