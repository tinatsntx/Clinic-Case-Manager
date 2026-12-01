import Foundation
import MessageUI
import PDFKit
import SwiftData
import SwiftUI
import WebKit

private struct DoctorDailyReportDraft: Identifiable {
    let snapshot: DoctorDailyReportSnapshot
    let reportDate: Date

    var id: UUID { snapshot.id }
}

enum DoctorDailyReportAutoStartMode {
    case consolidated
    case individual
}

private enum DoctorDailyReportDispatchMode {
    case batch
    case single(doctorName: String, isResend: Bool)
}

/// Which send button is currently building its report, so it can show a busy state.
private enum DoctorDailyReportPreparation: Equatable {
    case combined
    case individualBatch
    case single(doctorID: UUID)
}

/// Everything one render pass of this screen needs.
///
/// Building snapshots walks every case row for every doctor, so deriving these
/// values inside `body` meant a tap that only flips UI state rebuilt every report
/// several times over and froze the main thread with no visible feedback.
private struct DoctorDailyReportDispatchModel {
    let allDrafts: [DoctorDailyReportDraft]
    let sendableDrafts: [DoctorDailyReportDraft]
    let consolidatedReport: ConsolidatedDoctorDailyReport?
    let previewableConsolidatedReport: ConsolidatedDoctorDailyReport?
    let alreadySentDoctorIDs: Set<UUID>
    let newCasesForInactiveDoctors: Int
}

/// Holds the last built model so repeat renders with unchanged data are free.
final class DoctorDailyReportDispatchModelCache<Model> {
    private var cachedKey: Int?
    private var cachedModel: Model?

    func model(
        for baseKey: Int,
        activityEntries: [InactiveDoctorEntry],
        build: () -> Model
    ) -> Model {
        var hasher = Hasher()
        hasher.combine(baseKey)
        hasher.combine(activityEntries)
        let key = hasher.finalize()
        if let cachedModel, cachedKey == key {
            return cachedModel
        }
        let model = build()
        cachedKey = key
        cachedModel = model
        return model
    }
}

/// A combined report rendered ahead of presenting the mail sheet.
private struct PreparedConsolidatedDispatch: Identifiable {
    let id = UUID()
    let report: ConsolidatedDoctorDailyReport
    let selfRecipient: String
    let bccRecipients: [String]
    let ccRecipients: [String]
    let subject: String
    let htmlBody: String
    let htmlAttachmentFileName: String
    /// Frozen when prepared; only these photos are marked sent on `.sent`.
    let photoAttachment: CasePhotoReportAttachment?
    /// Captured when prepared, so a sign-in lapse while composing still records the sent photos.
    let auditActor: CaseLabAuditActor?
    /// Photos were left out because this iPhone needed sign-in; they stay waiting.
    let photosWithheldForSignIn: Bool
}

private struct ConsolidatedRecipients {
    let selfRecipient: String
    let bccRecipients: [String]
    let ccRecipients: [String]
}

/// Choices the user made after a case-photo problem stopped a combined send.
private struct ConsolidatedPhotoOptions: Equatable {
    var photoLimit: Int?
    var leaveOutUnreadable = false
    var withoutPhotos = false
}

private enum ConsolidatedPhotoProblem: Equatable {
    case unreadable(caseNumbers: [String], count: Int)
    case overCap(total: Int, fitCount: Int)
}

private struct CasePhotoPreview: Identifiable {
    let id = UUID()
    let attachment: CasePhotoReportAttachment
}

struct DoctorDailyReportDispatchView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctors: [DoctorContact]
    @Query(sort: [SortDescriptor(\DoctorDailyReportLog.sentAt, order: .reverse)]) private var logs: [DoctorDailyReportLog]

    @ObservedObject private var doctorActivity = DoctorActivityStore.shared
    @StateObject private var deliverySettings = DoctorReportDeliverySettingsService.shared
    @State private var resendAnyway: Bool = false
    @State private var activeDraft: DoctorDailyReportDraft?
    @State private var activeConsolidatedDispatch: PreparedConsolidatedDispatch?
    @State private var preparation: DoctorDailyReportPreparation?
    @State private var modelCache = DoctorDailyReportDispatchModelCache<DoctorDailyReportDispatchModel>()
    @State private var pendingQueue: [DoctorDailyReportDraft] = []
    @State private var previewDraft: DoctorDailyReportDraft?
    @State private var previewConsolidatedReport: ConsolidatedDoctorDailyReport?
    @State private var dispatchMessage: String?
    @State private var dispatchMessageIsError: Bool = false
    @State private var sentCount: Int = 0
    @State private var failedCount: Int = 0
    @State private var didAutoStart: Bool = false
    @State private var dispatchMode: DoctorDailyReportDispatchMode = .batch
    @State private var isPreparingPhotos: Bool = false
    @State private var photoOptions = ConsolidatedPhotoOptions()
    @State private var photoProblem: ConsolidatedPhotoProblem?
    @State private var photoPlanSummary: CasePhotoReportPlan?
    @State private var photoBuildTask: Task<Void, Never>?
    @State private var isPreparingPhotoPreview: Bool = false
    @State private var casePhotoPreview: CasePhotoPreview?
    @State private var strayContacts: [StrayDoctorContact] = []

    let reportDate: Date
    let autoStartOnAppear: Bool
    let dismissWhenFinished: Bool
    let autoStartMode: DoctorDailyReportAutoStartMode

    init(
        reportDate: Date,
        autoStartOnAppear: Bool = false,
        dismissWhenFinished: Bool = false,
        autoStartMode: DoctorDailyReportAutoStartMode = .individual
    ) {
        self.reportDate = reportDate
        self.autoStartOnAppear = autoStartOnAppear
        self.dismissWhenFinished = dismissWhenFinished
        self.autoStartMode = autoStartMode
    }

    /// The current model, rebuilt only when the underlying data actually changed.
    private var currentModel: DoctorDailyReportDispatchModel {
        modelCache.model(for: modelCacheKey, activityEntries: doctorActivity.entries, build: buildModel)
    }

    /// Cheap fingerprint of everything `buildModel()` reads.
    private var modelCacheKey: Int {
        var hasher = Hasher()
        hasher.combine(reportDate)
        hasher.combine(resendAnyway)
        hasher.combine(rows.count)
        hasher.combine(labRows.count)
        hasher.combine(doctors.count)
        hasher.combine(logs.count)
        hasher.combine(newestTimestamp(rows) { $0.updatedAt })
        hasher.combine(newestTimestamp(labRows) { $0.updatedAt })
        hasher.combine(newestTimestamp(doctors) { $0.updatedAt })
        for doctor in doctors where doctor.isPendingClinicRemoval {
            hasher.combine(doctor.id)
        }
        hasher.combine(newestTimestamp(logs) { $0.sentAt })
        return hasher.finalize()
    }

    private func newestTimestamp<Item>(_ items: [Item], _ timestamp: (Item) -> Date) -> Date {
        var newest = Date.distantPast
        for item in items {
            let value = timestamp(item)
            if value > newest {
                newest = value
            }
        }
        return newest
    }

    private var activityResolver: DoctorActivityResolver {
        doctorActivity.resolver(contacts: doctors)
    }

    private func buildModel() -> DoctorDailyReportDispatchModel {
        let activity = activityResolver
        let allSnapshots = DoctorDailyReportService
            .dedupedSnapshots(
                doctors
                    .filter { $0.dailyReportEnabled && !activity.isInactive($0) }
                    .compactMap { doctor in
                        let snapshot = DoctorDailyReportService.buildSnapshot(
                            doctor: doctor,
                            cases: rows,
                            labWorkLogs: labRows,
                            reportDate: reportDate,
                            allDoctors: doctors,
                            isInactiveProvider: activity.isInactive(providerName:)
                        )
                        return snapshot.hasAnyCases ? snapshot : nil
                    }
            )
            .sorted { $0.doctor.name < $1.doctor.name }

        let sendableSnapshots = DoctorDailyReportService.buildSendableSnapshots(
            doctors: doctors,
            cases: rows,
            labWorkLogs: labRows,
            logs: logs,
            reportDate: reportDate,
            resendOverride: resendAnyway,
            isInactive: activity.isInactive,
            isInactiveProvider: activity.isInactive(providerName:)
        )

        let alreadySentDoctorIDs = Set(
            allSnapshots
                .filter {
                    DoctorDailyReportService.alreadySent(
                        doctor: $0.doctor,
                        reportDate: $0.reportDate,
                        logs: logs
                    )
                }
                .map(\.doctor.id)
        )

        let day = DoctorDailyReportService.dayInterval(for: reportDate, timeZone: DoctorDailyReportService.defaultTimeZone)
        let dayRange = day.start..<day.end
        let inactiveCaseCount = rows.filter {
            dayRange.contains($0.createdAt) && activity.isInactive(providerName: $0.provider)
        }.count + labRows.filter {
            !$0.isArchived && dayRange.contains($0.receivedAt) && activity.isInactive(providerName: $0.doctorName)
        }.count

        return DoctorDailyReportDispatchModel(
            allDrafts: allSnapshots.map { DoctorDailyReportDraft(snapshot: $0, reportDate: $0.reportDate) },
            sendableDrafts: sendableSnapshots.map { DoctorDailyReportDraft(snapshot: $0, reportDate: $0.reportDate) },
            consolidatedReport: DoctorDailyReportService.buildConsolidatedReport(
                snapshots: sendableSnapshots,
                reportDate: reportDate
            ),
            previewableConsolidatedReport: DoctorDailyReportService.buildConsolidatedReport(
                snapshots: allSnapshots,
                reportDate: reportDate
            ),
            alreadySentDoctorIDs: alreadySentDoctorIDs,
            newCasesForInactiveDoctors: inactiveCaseCount
        )
    }

    private var reportDateLabel: String {
        DoctorDailyReportService.dayLabel(reportDate, timeZone: DoctorDailyReportService.defaultTimeZone)
    }

    private var isDispatchBusy: Bool {
        preparation != nil
            || activeDraft != nil
            || activeConsolidatedDispatch != nil
            || isPreparingPhotos
            || isPreparingPhotoPreview
    }

    @ViewBuilder
    private func dispatchButtonLabel(
        _ title: String,
        isPreparing: Bool,
        busyTitle: String = "Preparing..."
    ) -> some View {
        HStack(spacing: 6) {
            if isPreparing {
                ProgressView()
                    .controlSize(.mini)
            }
            Text(isPreparing ? busyTitle : title)
        }
    }

    private var includeCasePhotosBinding: Binding<Bool> {
        Binding(
            get: { deliverySettings.includeCasePhotos },
            set: { enabled in
                deliverySettings.setIncludeCasePhotos(enabled)
                photoProblem = nil
                refreshPhotoPlanSummary()
            }
        )
    }

    var body: some View {
        let model = currentModel

        NavigationStack {
            List {
                if doctorActivity.hasLoadFailure {
                    Text(DoctorActivityStore.loadWarning)
                        .font(.caption)
                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                }
                if model.newCasesForInactiveDoctors > 0 {
                    let count = model.newCasesForInactiveDoctors
                    Text(count == 1
                         ? "1 case today for an inactive doctor is not in these reports."
                         : "\(count) cases today for inactive doctors are not in these reports.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .accessibilityIdentifier("doctorReports.inactiveCases")
                }
                if !strayContacts.isEmpty {
                    Section("Fix before sending") {
                        ForEach(strayContacts) { item in
                            Text("Cases under \"\(item.stray.name)\" are left out because that doctor contact has no email. They belong with \(item.doctor.name).")
                                .font(.caption)
                                .foregroundStyle(ClinicVAColor.statusDueSoon)
                        }
                        Button(mergeStrayContactsTitle) {
                            mergeStrayContacts()
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(isDispatchBusy)
                        .accessibilityIdentifier("doctorReports.strayContacts.merge")
                    }
                }

                Section("One combined report") {
                    Toggle("Resend even if already sent today", isOn: $resendAnyway)

                    Toggle("Attach case photos (PDF)", isOn: includeCasePhotosBinding)
                        .disabled(isDispatchBusy)
                        .accessibilityIdentifier("doctorReports.photos.toggle")
                    Text(DoctorReportDeliverySettingsService.casePhotosPrivacyNote)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    if deliverySettings.includeCasePhotos, let photoPlanSummary {
                        Text(photoPlanSummary.statusText)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .accessibilityIdentifier("doctorReports.photos.status")
                        Button {
                            previewCasePhotos(photoPlanSummary.included)
                        } label: {
                            dispatchButtonLabel(
                                "Preview case photos",
                                isPreparing: isPreparingPhotoPreview,
                                busyTitle: "Preparing photos..."
                            )
                        }
                        .buttonStyle(.bordered)
                        .disabled(isDispatchBusy || photoPlanSummary.included.isEmpty)
                        .accessibilityIdentifier("doctorReports.photos.preview")
                    }

                    Text("Report date (America/Chicago): \(reportDateLabel)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if let dispatchMessage {
                        Text(dispatchMessage)
                            .font(.caption)
                            .foregroundStyle(dispatchMessageIsError ? ClinicVAColor.statusDueSoon : ClinicVAColor.statusCompleted)
                    }

                    if let photoProblem {
                        photoProblemActions(photoProblem)
                    }

                    if let previewableReport = model.previewableConsolidatedReport {
                        Text("\(previewableReport.snapshots.count) doctor section\(previewableReport.snapshots.count == 1 ? "" : "s") available. \(previewableReport.bccRecipients.count) Bcc recipient\(previewableReport.bccRecipients.count == 1 ? "" : "s") and \(previewableReport.ccRecipients.count) CC recipient\(previewableReport.ccRecipients.count == 1 ? "" : "s").")
                            .font(.caption2)
                            .foregroundStyle(.secondary)

                        if model.consolidatedReport != nil {
                            Button {
                                prepareConsolidatedDispatch()
                            } label: {
                                dispatchButtonLabel(
                                    "Send One Combined Morning Report",
                                    isPreparing: preparation == .combined || isPreparingPhotos,
                                    busyTitle: isPreparingPhotos ? "Preparing photos..." : "Preparing..."
                                )
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(isDispatchBusy)
                        } else {
                            Text("No remaining combined report to send for this date.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }

                        Button("Preview combined report") {
                            previewConsolidatedReport = previewableReport
                        }
                        .buttonStyle(.bordered)
                    } else {
                        Text("No eligible combined report for this date.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Individual reports") {
                    Text(model.sendableDrafts.isEmpty
                        ? "No remaining individual doctor reports to send for this date."
                        : "\(model.sendableDrafts.count) individual doctor report\(model.sendableDrafts.count == 1 ? "" : "s") remaining.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Button {
                        prepareBatchDispatch()
                    } label: {
                        dispatchButtonLabel(
                            "Send Remaining Individual Reports",
                            isPreparing: preparation == .individualBatch
                        )
                    }
                    .disabled(model.sendableDrafts.isEmpty || isDispatchBusy)
                }

                Section("Doctors") {
                    if model.allDrafts.isEmpty {
                        Text("No doctor reports to send for this day.")
                            .foregroundStyle(.secondary)
                    } else {
                        Text("Preview any draft, or send just one doctor's report without rerunning the full batch.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)

                        ForEach(model.allDrafts) { draft in
                            let alreadySent = model.alreadySentDoctorIDs.contains(draft.snapshot.doctor.id)
                            let canSendThisReport = !draft.snapshot.toRecipients.isEmpty

                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    Text(draft.snapshot.doctor.name).bold()
                                    Spacer()
                                    if alreadySent {
                                        Text("Already sent")
                                            .font(.caption2.weight(.semibold))
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 4)
                                            .background(ClinicVAColor.statusCompleted.opacity(0.15), in: Capsule())
                                            .foregroundStyle(ClinicVAColor.statusCompleted)
                                    }
                                }

                                Text("To: \(draft.snapshot.doctor.emailTo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Not set" : draft.snapshot.doctor.emailTo)")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)

                                Text("CDL \(draft.snapshot.receivedToday.count + draft.snapshot.atCDL.count) | In-House Lab \(draft.snapshot.labReceivedToday.count + draft.snapshot.labOpenItems.count) | Late \(draft.snapshot.lateCases.count + draft.snapshot.labOverdueItems.count)")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)

                                if draft.snapshot.toRecipients.isEmpty {
                                    Text("Set doctor email in Settings -> Doctor contacts before sending.")
                                        .font(.caption2)
                                        .foregroundStyle(ClinicVAColor.statusDueSoon)
                                }

                                HStack {
                                    Button {
                                        prepareSingleDispatch(draft, alreadySent: alreadySent)
                                    } label: {
                                        dispatchButtonLabel(
                                            alreadySent ? "Resend just this report" : "Send just this report",
                                            isPreparing: preparation == .single(doctorID: draft.snapshot.doctor.id)
                                        )
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)
                                    .disabled(!canSendThisReport || isDispatchBusy)

                                    Button("Preview email") {
                                        previewDraft = draft
                                    }
                                    .buttonStyle(.bordered)
                                    .controlSize(.small)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
            .clinicScreenSurface()
            .navigationTitle("Daily Doctor Reports")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") {
                        dismiss()
                    }
                }
            }
            .sheet(item: $activeDraft) { draft in
                DoctorDailyReportMailComposeView(
                    draft: draft,
                    preferredFromAddress: deliverySettings.resolvedFromAddress()
                ) { result, error in
                    handleComposerResult(result: result, error: error, draft: draft)
                }
            }
            .sheet(item: $activeConsolidatedDispatch) { dispatch in
                ConsolidatedDoctorDailyReportMailComposeView(
                    dispatch: dispatch,
                    preferredFromAddress: deliverySettings.resolvedFromAddress()
                ) { result, error in
                    handleConsolidatedComposerResult(result: result, error: error, dispatch: dispatch)
                }
            }
            .sheet(item: $previewDraft) { draft in
                DoctorDailyReportPreviewSheet(snapshot: draft.snapshot)
            }
            .sheet(item: $previewConsolidatedReport) { report in
                ConsolidatedDoctorDailyReportPreviewSheet(report: report)
            }
            .sheet(item: $casePhotoPreview) { preview in
                CasePhotoPreviewSheet(preview: preview)
            }
            .onAppear {
                let created = DoctorContactSyncService.backfillFromCases(in: modelContext)
                if created > 0 {
                    dispatchMessageIsError = false
                    dispatchMessage = "Added \(created) doctor contact\(created == 1 ? "" : "s") from case history."
                }
                refreshStrayContacts()
                refreshPhotoPlanSummary()
                if autoStartOnAppear, !didAutoStart {
                    didAutoStart = true
                    guard !doctorActivity.hasLoadFailure else { return }
                    // Sending now would silently leave those doctors' cases out.
                    guard strayContacts.isEmpty else {
                        dispatchMessageIsError = true
                        dispatchMessage = "Some cases are filed under a doctor contact with no email and would be left out of this report. Merge them below, then send."
                        return
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                        switch autoStartMode {
                        case .consolidated:
                            prepareConsolidatedDispatch()
                        case .individual:
                            prepareBatchDispatch()
                        }
                    }
                }
            }
            .onChange(of: doctorActivity.entries) { _, _ in
                let activity = activityResolver
                pendingQueue.removeAll { activity.isInactive($0.snapshot.doctor) }
                if let draft = activeDraft, activity.isInactive(draft.snapshot.doctor) { activeDraft = nil }
                if let dispatch = activeConsolidatedDispatch,
                   dispatch.report.snapshots.contains(where: { activity.isInactive($0.doctor) }) {
                    activeConsolidatedDispatch = nil
                }
                previewDraft = nil
                previewConsolidatedReport = nil
                casePhotoPreview = nil
                photoBuildTask?.cancel()
                photoProblem = nil
                refreshStrayContacts()
                refreshPhotoPlanSummary()
            }
            .onChange(of: resendAnyway) { _, _ in
                refreshPhotoPlanSummary()
            }
            .onDisappear {
                photoBuildTask?.cancel()
            }
        }
    }

    /// Flags the tapped button as busy, then builds the report one paint later.
    ///
    /// Report building blocks the main thread, so without the hand-off the tap
    /// highlight never renders and the screen looks frozen or unresponsive.
    private func beginPreparation(
        _ action: DoctorDailyReportPreparation,
        work: @escaping () -> Void
    ) {
        guard !isDispatchBusy else { return }
        preparation = action
        dispatchMessage = nil
        dispatchMessageIsError = false

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            work()
            preparation = nil
        }
    }

    private func prepareConsolidatedDispatch(options: ConsolidatedPhotoOptions = ConsolidatedPhotoOptions()) {
        beginPreparation(.combined) {
            photoOptions = options
            photoProblem = nil
            startConsolidatedDispatch()
        }
    }

    private func prepareBatchDispatch() {
        beginPreparation(.individualBatch) {
            startDispatch()
        }
    }

    private func prepareSingleDispatch(_ draft: DoctorDailyReportDraft, alreadySent: Bool) {
        beginPreparation(.single(doctorID: draft.snapshot.doctor.id)) {
            startSingleDispatch(draft, alreadySent: alreadySent)
        }
    }

    private func startDispatch() {
        dispatchMode = .batch
        beginDispatch(
            drafts: currentModel.sendableDrafts,
            emptyMessage: "No eligible reports to send. Check doctor contacts and resend toggle."
        )
    }

    private func startConsolidatedDispatch() {
        dispatchMessage = nil
        dispatchMessageIsError = false
        sentCount = 0
        failedCount = 0

        guard MFMailComposeViewController.canSendMail() else {
            dispatchMessageIsError = true
            dispatchMessage = "Mail is not configured on this device."
            return
        }

        guard let selfRecipient = deliverySettings.resolvedSelfRecipientAddress() else {
            dispatchMessageIsError = true
            dispatchMessage = "Set your doctor report delivery email in Settings so the combined report can be addressed from you to you."
            return
        }

        guard let consolidatedReport = currentModel.consolidatedReport else {
            dispatchMessageIsError = true
            dispatchMessage = "No eligible combined report to send. Check doctor contacts, case activity, and the resend toggle."
            return
        }

        let selfRecipientKey = DoctorDailyReportService.emailRecipientKey(selfRecipient)
        let doctorBccRecipients = consolidatedReport.bccRecipients.filter {
            DoctorDailyReportService.emailRecipientKey($0) != selfRecipientKey
        }
        guard !doctorBccRecipients.isEmpty else {
            dispatchMessageIsError = true
            dispatchMessage = "Add at least one doctor email that is different from your To-self address before sending the combined report."
            return
        }

        var usedRecipientKeys = Set(doctorBccRecipients.map(DoctorDailyReportService.emailRecipientKey))
        usedRecipientKeys.insert(selfRecipientKey)
        let doctorCcRecipients = consolidatedReport.ccRecipients.filter {
            !usedRecipientKeys.contains(DoctorDailyReportService.emailRecipientKey($0))
        }
        let recipients = ConsolidatedRecipients(
            selfRecipient: selfRecipient,
            bccRecipients: doctorBccRecipients,
            ccRecipients: doctorCcRecipients
        )

        guard deliverySettings.includeCasePhotos, !photoOptions.withoutPhotos else {
            presentConsolidatedDispatch(consolidatedReport, recipients: recipients, photoAttachment: nil)
            return
        }
        startCasePhotoPreparation(for: consolidatedReport, recipients: recipients)
    }

    /// Chooses photos and reads their files on the main thread, then resizes
    /// and draws the PDF in the background while the button stays busy.
    private func startCasePhotoPreparation(
        for report: ConsolidatedDoctorDailyReport,
        recipients: ConsolidatedRecipients
    ) {
        let plan = CasePhotoReportPlanner.plan(
            cases: rows,
            reportDoctors: report.snapshots.map(\.doctor),
            allDoctors: doctors,
            reportDate: report.reportDate,
            includeReportedOnReportDay: resendAnyway,
            doctorActivity: activityResolver
        )
        photoPlanSummary = plan
        var items = plan.included
        if let photoLimit = photoOptions.photoLimit {
            items = CasePhotoReportPlanner.oldestItems(items, limit: photoLimit)
        }
        guard !items.isEmpty else {
            presentConsolidatedDispatch(report, recipients: recipients, photoAttachment: nil)
            return
        }
        guard items.count <= CasePhotoReportPolicy.maxPhotoCount else {
            showPhotoProblem(.overCap(total: items.count, fitCount: CasePhotoReportPolicy.maxPhotoCount))
            return
        }

        var storedData: [String: Data] = [:]
        for item in items {
            storedData[item.filename] = ImageStorageService.shared.readData(filename: item.filename)
        }
        let photoItems = items
        let photoData = storedData
        let leaveOutUnreadable = photoOptions.leaveOutUnreadable
        isPreparingPhotos = true
        photoBuildTask = Task { @MainActor in
            let outcome = await CasePhotoReportPDFService.buildInBackground(
                items: photoItems,
                storedData: photoData,
                reportDate: report.reportDate,
                leaveOutUnreadable: leaveOutUnreadable
            )
            defer {
                isPreparingPhotos = false
                photoBuildTask = nil
            }
            guard !Task.isCancelled else { return }
            finishCasePhotoPreparation(outcome, report: report, recipients: recipients, plannedCount: photoItems.count)
        }
    }

    private func finishCasePhotoPreparation(
        _ outcome: CasePhotoReportBuildOutcome,
        report: ConsolidatedDoctorDailyReport,
        recipients: ConsolidatedRecipients,
        plannedCount: Int
    ) {
        switch outcome {
        case .nothingToAttach:
            presentConsolidatedDispatch(report, recipients: recipients, photoAttachment: nil)
        case let .built(attachment):
            presentConsolidatedDispatch(report, recipients: recipients, photoAttachment: attachment)
        case let .unreadable(items):
            var caseNumbers: [String] = []
            for item in items where !caseNumbers.contains(item.caseNumber) {
                caseNumbers.append(item.caseNumber)
            }
            showPhotoProblem(.unreadable(caseNumbers: caseNumbers, count: items.count))
        case let .overCap(fitCount):
            showPhotoProblem(.overCap(total: plannedCount, fitCount: fitCount))
        }
    }

    /// Stops the automatic flow on this screen until the user picks how to send.
    private func showPhotoProblem(_ problem: ConsolidatedPhotoProblem) {
        photoProblem = problem
        dispatchMessageIsError = true
        switch problem {
        case let .unreadable(caseNumbers, count):
            let listed = caseNumbers.prefix(5).joined(separator: ", ")
            let more = caseNumbers.count > 5 ? ", and more" : ""
            dispatchMessage = "\(count) case photo\(count == 1 ? "" : "s") could not be read (\(listed)\(more)). Send with the readable photos or without photos; unsent photos stay waiting. Delete or retake a broken photo from its case."
        case let .overCap(total, fitCount):
            dispatchMessage = fitCount > 0
                ? "\(total) case photos are too many for one email. Send the oldest \(fitCount) now and the rest with the next report, or send without photos."
                : "The case photos are too large for one email. Send without photos; they stay waiting."
        }
    }

    private func presentConsolidatedDispatch(
        _ report: ConsolidatedDoctorDailyReport,
        recipients: ConsolidatedRecipients,
        photoAttachment: CasePhotoReportAttachment?
    ) {
        guard !report.snapshots.contains(where: { $0.doctor.isPendingClinicRemoval }) else {
            dispatchMessageIsError = true
            dispatchMessage = "A doctor contact was removed by the clinic. Review the remaining recipients and try again."
            return
        }
        let activity = activityResolver
        guard !report.snapshots.contains(where: { activity.isInactive($0.doctor) }) else {
            dispatchMessageIsError = true
            dispatchMessage = "A doctor was marked inactive. Review the remaining recipients and try again."
            return
        }
        let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor
        let photosWithheldForSignIn = auditActor == nil && !(photoAttachment?.items.isEmpty ?? true)
        let attachedPhotos = photosWithheldForSignIn ? nil : photoAttachment
        let finalReport = report.withCasePhotos(attachedPhotos)
        // Render the email body here, while the button still shows its busy state,
        // so the mail sheet opens immediately instead of stalling mid-presentation.
        activeConsolidatedDispatch = PreparedConsolidatedDispatch(
            report: finalReport,
            selfRecipient: recipients.selfRecipient,
            bccRecipients: recipients.bccRecipients,
            ccRecipients: recipients.ccRecipients,
            subject: finalReport.subject,
            htmlBody: finalReport.htmlBody,
            htmlAttachmentFileName: finalReport.htmlAttachmentFileName,
            photoAttachment: attachedPhotos,
            auditActor: auditActor,
            photosWithheldForSignIn: photosWithheldForSignIn
        )
    }

    @ViewBuilder
    private func photoProblemActions(_ problem: ConsolidatedPhotoProblem) -> some View {
        switch problem {
        case .unreadable:
            Button("Send With Readable Photos") {
                var options = photoOptions
                options.leaveOutUnreadable = true
                prepareConsolidatedDispatch(options: options)
            }
            .disabled(isDispatchBusy)
            .accessibilityIdentifier("doctorReports.photos.sendReadable")
        case let .overCap(total, fitCount):
            if fitCount > 0 {
                Button("Send Oldest \(fitCount) Photos (\(total - fitCount) Wait)") {
                    var options = photoOptions
                    options.photoLimit = fitCount
                    prepareConsolidatedDispatch(options: options)
                }
                .disabled(isDispatchBusy)
                .accessibilityIdentifier("doctorReports.photos.sendOldest")
            }
        }
        Button("Send Without Photos") {
            var options = photoOptions
            options.withoutPhotos = true
            prepareConsolidatedDispatch(options: options)
        }
        .disabled(isDispatchBusy)
        .accessibilityIdentifier("doctorReports.photos.sendWithout")
    }

    private var mergeStrayContactsTitle: String {
        guard strayContacts.count == 1, let only = strayContacts.first else {
            return "Merge All \(strayContacts.count) Into Their Doctors"
        }
        return "Merge Into \(only.doctor.name)"
    }

    /// Reads contacts from the context so contacts the backfill just saved count.
    private func refreshStrayContacts() {
        let contacts = (try? modelContext.fetch(FetchDescriptor<DoctorContact>())) ?? doctors
        strayContacts = DoctorContactDedupeService.strayContacts(
            in: contacts, activity: doctorActivity.resolver(contacts: contacts)
        )
    }

    private func mergeStrayContacts() {
        do {
            let merged = try DoctorContactDedupeService.mergeStrayContacts(in: modelContext)
            dispatchMessageIsError = false
            dispatchMessage = "Merged \(merged) doctor contact\(merged == 1 ? "" : "s"). Their cases are back in the report."
            AppHaptics.success()
        } catch {
            dispatchMessageIsError = true
            dispatchMessage = "Could not merge doctor contacts: \(error.localizedDescription)"
            AppHaptics.error()
        }
        refreshStrayContacts()
        // Let the contact query pick up the merge before re-planning photos.
        DispatchQueue.main.async {
            refreshPhotoPlanSummary()
        }
    }

    /// Builds the same PDF a send would attach and shows it without opening Mail.
    private func previewCasePhotos(_ plannedItems: [CasePhotoReportItem]) {
        guard !isDispatchBusy, !plannedItems.isEmpty else { return }
        isPreparingPhotoPreview = true
        dispatchMessage = nil
        dispatchMessageIsError = false
        let items = CasePhotoReportPlanner.oldestItems(plannedItems, limit: CasePhotoReportPolicy.maxPhotoCount)
        let previewDate = reportDate
        let activityEntries = doctorActivity.entries

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            guard activityEntries == doctorActivity.entries else {
                isPreparingPhotoPreview = false
                return
            }
            var storedData: [String: Data] = [:]
            for item in items {
                storedData[item.filename] = ImageStorageService.shared.readData(filename: item.filename)
            }
            let photoData = storedData
            photoBuildTask = Task { @MainActor in
                let outcome = await CasePhotoReportPDFService.buildInBackground(
                    items: items,
                    storedData: photoData,
                    reportDate: previewDate,
                    leaveOutUnreadable: true
                )
                defer {
                    isPreparingPhotoPreview = false
                    photoBuildTask = nil
                }
                guard !Task.isCancelled else { return }
                switch outcome {
                case let .built(attachment):
                    casePhotoPreview = CasePhotoPreview(attachment: attachment)
                case .unreadable:
                    dispatchMessageIsError = true
                    dispatchMessage = "None of the ready case photos could be read."
                case .overCap, .nothingToAttach:
                    dispatchMessageIsError = true
                    dispatchMessage = "The case photos could not be previewed."
                }
            }
        }
    }

    private func refreshPhotoPlanSummary() {
        guard deliverySettings.includeCasePhotos else {
            photoPlanSummary = nil
            return
        }
        let report = currentModel.consolidatedReport
        photoPlanSummary = CasePhotoReportPlanner.plan(
            cases: rows,
            reportDoctors: report?.snapshots.map(\.doctor) ?? [],
            allDoctors: doctors,
            reportDate: report?.reportDate ?? reportDate,
            includeReportedOnReportDay: resendAnyway,
            doctorActivity: activityResolver
        )
    }

    private func startSingleDispatch(_ draft: DoctorDailyReportDraft, alreadySent: Bool) {
        dispatchMode = .single(
            doctorName: draft.snapshot.doctor.name,
            isResend: alreadySent
        )
        beginDispatch(
            drafts: [draft],
            emptyMessage: "Doctor email is not set. Update it in Settings -> Doctor contacts."
        )
    }

    private func beginDispatch(
        drafts: [DoctorDailyReportDraft],
        emptyMessage: String
    ) {
        dispatchMessage = nil
        dispatchMessageIsError = false
        sentCount = 0
        failedCount = 0

        guard MFMailComposeViewController.canSendMail() else {
            dispatchMessageIsError = true
            dispatchMessage = "Mail is not configured on this device."
            return
        }

        let activity = activityResolver
        let eligibleDrafts = drafts.filter {
            !$0.snapshot.doctor.isPendingClinicRemoval && !activity.isInactive($0.snapshot.doctor)
        }
        guard !eligibleDrafts.isEmpty else {
            dispatchMessageIsError = true
            dispatchMessage = drafts.isEmpty ? emptyMessage : "The doctor contact is inactive or was removed by the clinic."
            return
        }

        pendingQueue = eligibleDrafts
        activeDraft = pendingQueue.removeFirst()
    }

    private func handleConsolidatedComposerResult(
        result: MFMailComposeResult,
        error: Error?,
        dispatch: PreparedConsolidatedDispatch
    ) {
        let report = dispatch.report
        let status: String
        let errorMessage: String?
        switch result {
        case .sent:
            status = "sent"
            errorMessage = nil
        case .saved:
            status = "failed"
            errorMessage = "Combined mail draft saved but not sent."
        case .cancelled:
            status = "failed"
            errorMessage = "Combined mail send canceled."
        case .failed:
            status = "failed"
            errorMessage = error?.localizedDescription ?? "Combined mail send failed."
        @unknown default:
            status = "failed"
            errorMessage = "Unknown mail composer result."
        }

        let logs = report.snapshots.map { snapshot in
            DoctorDailyReportLog(
                doctorID: snapshot.doctor.id,
                doctorName: snapshot.doctor.name,
                reportDate: snapshot.reportDate,
                sentAt: .now,
                sentTo: snapshot.toRecipients.joined(separator: ","),
                status: status,
                errorMessage: errorMessage
            )
        }
        for log in logs { modelContext.insert(log) }

        let photoItems = dispatch.photoAttachment?.items ?? []
        let auditActor = result == .sent && !photoItems.isEmpty ? dispatch.auditActor : nil
        var stampedCaseIDs: [UUID] = []
        var originalPhotoRecords: [(row: CDLCaseLog, records: [String]?)] = []
        if auditActor != nil {
            let caseIDs = Set(photoItems.map(\.caseID))
            let candidateRows = rows.filter { caseIDs.contains($0.id) }
            originalPhotoRecords = candidateRows.map { ($0, $0.photoRecords) }
            stampedCaseIDs = CasePhotoReportPlanner.stampReported(photoItems, in: candidateRows, at: .now)
        }

        do {
            try modelContext.save()
        } catch {
            for original in originalPhotoRecords { original.row.photoRecords = original.records }
            for log in logs { modelContext.delete(log) }
            dispatchMessageIsError = true
            dispatchMessage = "Could not save combined report logs: \(error.localizedDescription)"
            activeConsolidatedDispatch = nil
            return
        }
        if let auditActor, !stampedCaseIDs.isEmpty {
            CDLCaseAuditService.log(
                caseIDs: Set(stampedCaseIDs), action: "photos-reported",
                details: "Marked case photos as sent in a combined doctor report.", actor: auditActor
            )
        }
        refreshPhotoPlanSummary()

        switch result {
        case .sent:
            let photoCount = dispatch.photoAttachment?.items.count ?? 0
            let photoNote = photoCount > 0 ? ", with \(photoCount) case photo\(photoCount == 1 ? "" : "s") attached" : ""
            dispatchMessageIsError = false
            dispatchMessage = "Combined doctor report sent to \(report.snapshots.count) doctor section\(report.snapshots.count == 1 ? "" : "s") in one Bcc email\(photoNote)."
            if dispatch.photosWithheldForSignIn {
                dispatchMessageIsError = true
                dispatchMessage = "Combined report sent without case photos. Sign in under Settings > Web Sync to send them; they stay waiting for the next report."
            } else if dismissWhenFinished {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                    dismiss()
                }
            }
        case .saved, .cancelled, .failed:
            dispatchMessageIsError = true
            dispatchMessage = errorMessage ?? "Combined doctor report was not sent."
        @unknown default:
            dispatchMessageIsError = true
            dispatchMessage = "Combined doctor report finished with an unknown result."
        }

        activeConsolidatedDispatch = nil
    }

    private func handleComposerResult(
        result: MFMailComposeResult,
        error: Error?,
        draft: DoctorDailyReportDraft
    ) {
        let status: String
        let errorMessage: String?
        switch result {
        case .sent:
            status = "sent"
            errorMessage = nil
            sentCount += 1
        case .saved:
            status = "failed"
            errorMessage = "Mail draft saved but not sent."
            failedCount += 1
        case .cancelled:
            status = "failed"
            errorMessage = "Mail send canceled."
            failedCount += 1
        case .failed:
            status = "failed"
            errorMessage = error?.localizedDescription ?? "Mail send failed."
            failedCount += 1
        @unknown default:
            status = "failed"
            errorMessage = "Unknown mail composer result."
            failedCount += 1
        }

        let sentTo = draft.snapshot.toRecipients.joined(separator: ",")
        let log = DoctorDailyReportLog(
            doctorID: draft.snapshot.doctor.id,
            doctorName: draft.snapshot.doctor.name,
            reportDate: draft.reportDate,
            sentAt: .now,
            sentTo: sentTo,
            status: status,
            errorMessage: errorMessage
        )
        modelContext.insert(log)
        do {
            try modelContext.save()
        } catch {
            dispatchMessageIsError = true
            dispatchMessage = "Could not save report log: \(error.localizedDescription)"
        }

        let activity = activityResolver
        let completedDoctorKey = dispatchDoctorKey(for: draft)
        pendingQueue.removeAll {
            $0.snapshot.doctor.isPendingClinicRemoval || activity.isInactive($0.snapshot.doctor) ||
                dispatchDoctorKey(for: $0) == completedDoctorKey
        }

        if pendingQueue.isEmpty {
            switch dispatchMode {
            case .batch:
                if failedCount == 0 {
                    dispatchMessageIsError = false
                    dispatchMessage = "Daily doctor report dispatch finished. Sent \(sentCount) report\(sentCount == 1 ? "" : "s")."
                    if dismissWhenFinished {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                            dismiss()
                        }
                    }
                } else {
                    dispatchMessageIsError = true
                    dispatchMessage = "Dispatch finished: sent \(sentCount), failed \(failedCount). Check report logs."
                }
            case let .single(doctorName, isResend):
                if failedCount == 0 {
                    dispatchMessageIsError = false
                    dispatchMessage = "\(isResend ? "Resent" : "Sent") daily doctor report for \(doctorName)."
                } else {
                    dispatchMessageIsError = true
                    dispatchMessage = errorMessage ?? "\(isResend ? "Resend" : "Send") failed for \(doctorName). Check report logs."
                }
            }

            activeDraft = nil
            return
        }

        activeDraft = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            guard activeDraft == nil else { return }
            let activity = activityResolver
            pendingQueue.removeAll { $0.snapshot.doctor.isPendingClinicRemoval || activity.isInactive($0.snapshot.doctor) }
            guard !pendingQueue.isEmpty else { return }
            activeDraft = pendingQueue.removeFirst()
        }
    }

    private func dispatchDoctorKey(for draft: DoctorDailyReportDraft) -> String {
        DoctorDailyReportService.doctorIdentityKey(draft.snapshot.doctor.name)
    }
}

private struct DoctorDailyReportPreviewSheet: View {
    @Environment(\.dismiss) private var dismiss
    let snapshot: DoctorDailyReportSnapshot

    var body: some View {
        NavigationStack {
            DoctorDailyReportHTMLPreview(html: snapshot.htmlBody)
            .navigationTitle("Preview")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }
}

private struct CasePhotoPreviewSheet: View {
    @Environment(\.dismiss) private var dismiss
    let preview: CasePhotoPreview

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                CasePhotoPDFView(data: preview.attachment.pdfData)
                Text(summary)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(10)
            }
            .navigationTitle("Case Photos Preview")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
        }
    }

    private var summary: String {
        let attachment = preview.attachment
        let size = ByteCountFormatter.string(fromByteCount: Int64(attachment.pdfData.count), countStyle: .file)
        let photoNoun = attachment.items.count == 1 ? "photo" : "photos"
        var text = "\(attachment.fileName): \(attachment.items.count) \(photoNoun), \(size). Sending the combined report attaches this PDF."
        if !attachment.leftOut.isEmpty {
            text += " \(attachment.leftOut.count) unreadable photo\(attachment.leftOut.count == 1 ? " was" : "s were") left out."
        }
        return text
    }
}

private struct CasePhotoPDFView: UIViewRepresentable {
    let data: Data

    func makeUIView(context _: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.document = PDFDocument(data: data)
        return view
    }

    func updateUIView(_: PDFView, context _: Context) {}
}

private struct ConsolidatedDoctorDailyReportPreviewSheet: View {
    @Environment(\.dismiss) private var dismiss
    let report: ConsolidatedDoctorDailyReport

    var body: some View {
        NavigationStack {
            DoctorDailyReportHTMLPreview(html: report.htmlBody)
                .navigationTitle("Combined Preview")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Close") { dismiss() }
                    }
                }
        }
    }
}

private struct DoctorDailyReportHTMLPreview: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context _: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        return webView
    }

    // Reloading on every update pass restarts the render and drops the reader's
    // scroll position, so only load when the report itself changed.
    func updateUIView(_ webView: WKWebView, context: Context) {
        guard context.coordinator.loadedHTML != html else { return }
        context.coordinator.loadedHTML = html
        webView.loadHTMLString(html, baseURL: nil)
    }

    final class Coordinator {
        var loadedHTML: String?
    }
}

private struct ConsolidatedDoctorDailyReportMailComposeView: UIViewControllerRepresentable {
    let dispatch: PreparedConsolidatedDispatch
    let preferredFromAddress: String
    let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish)
    }

    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setToRecipients([dispatch.selfRecipient])
        controller.setBccRecipients(dispatch.bccRecipients)
        if !dispatch.ccRecipients.isEmpty {
            controller.setCcRecipients(dispatch.ccRecipients)
        }
        if preferredFromAddress.isLikelyEmail {
            controller.setPreferredSendingEmailAddress(preferredFromAddress)
        }
        controller.setSubject(dispatch.subject)
        controller.setMessageBody(dispatch.htmlBody, isHTML: true)
        controller.addAttachmentData(
            Data(dispatch.htmlBody.utf8),
            mimeType: "text/html",
            fileName: dispatch.htmlAttachmentFileName
        )
        if let photoAttachment = dispatch.photoAttachment {
            controller.addAttachmentData(
                photoAttachment.pdfData,
                mimeType: "application/pdf",
                fileName: photoAttachment.fileName
            )
        }
        return controller
    }

    func updateUIViewController(_: MFMailComposeViewController, context _: Context) {}

    final class Coordinator: NSObject, MFMailComposeViewControllerDelegate {
        private let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

        init(onFinish: @escaping (_ result: MFMailComposeResult, _ error: Error?) -> Void) {
            self.onFinish = onFinish
        }

        func mailComposeController(
            _ controller: MFMailComposeViewController,
            didFinishWith result: MFMailComposeResult,
            error: Error?
        ) {
            controller.dismiss(animated: true) {
                self.onFinish(result, error)
            }
        }
    }
}

private struct DoctorDailyReportMailComposeView: UIViewControllerRepresentable {
    let draft: DoctorDailyReportDraft
    let preferredFromAddress: String
    let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish)
    }

    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setToRecipients(draft.snapshot.toRecipients)
        if !draft.snapshot.ccRecipients.isEmpty {
            controller.setCcRecipients(draft.snapshot.ccRecipients)
        }
        if preferredFromAddress.isLikelyEmail {
            controller.setPreferredSendingEmailAddress(preferredFromAddress)
        }
        controller.setSubject(draft.snapshot.subject)
        controller.setMessageBody(draft.snapshot.htmlBody, isHTML: true)
        return controller
    }

    func updateUIViewController(_: MFMailComposeViewController, context _: Context) {}

    final class Coordinator: NSObject, MFMailComposeViewControllerDelegate {
        private let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

        init(onFinish: @escaping (_ result: MFMailComposeResult, _ error: Error?) -> Void) {
            self.onFinish = onFinish
        }

        func mailComposeController(
            _ controller: MFMailComposeViewController,
            didFinishWith result: MFMailComposeResult,
            error: Error?
        ) {
            controller.dismiss(animated: true) {
                self.onFinish(result, error)
            }
        }
    }
}
