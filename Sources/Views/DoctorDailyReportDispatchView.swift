import Foundation
import MessageUI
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
}

/// Holds the last built model so repeat renders with unchanged data are free.
private final class DoctorDailyReportDispatchModelCache {
    private var cachedKey: Int?
    private var cachedModel: DoctorDailyReportDispatchModel?

    func model(
        for key: Int,
        build: () -> DoctorDailyReportDispatchModel
    ) -> DoctorDailyReportDispatchModel {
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
}

struct DoctorDailyReportDispatchView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var modelContext

    @Query(sort: [SortDescriptor(\CDLCaseLog.date, order: .reverse)]) private var rows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctors: [DoctorContact]
    @Query(sort: [SortDescriptor(\DoctorDailyReportLog.sentAt, order: .reverse)]) private var logs: [DoctorDailyReportLog]

    @StateObject private var deliverySettings = DoctorReportDeliverySettingsService.shared
    @State private var resendAnyway: Bool = false
    @State private var activeDraft: DoctorDailyReportDraft?
    @State private var activeConsolidatedDispatch: PreparedConsolidatedDispatch?
    @State private var preparation: DoctorDailyReportPreparation?
    @State private var modelCache = DoctorDailyReportDispatchModelCache()
    @State private var pendingQueue: [DoctorDailyReportDraft] = []
    @State private var previewDraft: DoctorDailyReportDraft?
    @State private var previewConsolidatedReport: ConsolidatedDoctorDailyReport?
    @State private var dispatchMessage: String?
    @State private var dispatchMessageIsError: Bool = false
    @State private var sentCount: Int = 0
    @State private var failedCount: Int = 0
    @State private var didAutoStart: Bool = false
    @State private var dispatchMode: DoctorDailyReportDispatchMode = .batch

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
        modelCache.model(for: modelCacheKey, build: buildModel)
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

    private func buildModel() -> DoctorDailyReportDispatchModel {
        let allSnapshots = DoctorDailyReportService
            .dedupedSnapshots(
                doctors
                    .filter { $0.sendDailyReport }
                    .compactMap { doctor in
                        let snapshot = DoctorDailyReportService.buildSnapshot(
                            doctor: doctor,
                            cases: rows,
                            labWorkLogs: labRows,
                            reportDate: reportDate,
                            allDoctors: doctors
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
            resendOverride: resendAnyway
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
            alreadySentDoctorIDs: alreadySentDoctorIDs
        )
    }

    private var reportDateLabel: String {
        DoctorDailyReportService.dayLabel(reportDate, timeZone: DoctorDailyReportService.defaultTimeZone)
    }

    private var isDispatchBusy: Bool {
        preparation != nil || activeDraft != nil || activeConsolidatedDispatch != nil
    }

    @ViewBuilder
    private func dispatchButtonLabel(_ title: String, isPreparing: Bool) -> some View {
        HStack(spacing: 6) {
            if isPreparing {
                ProgressView()
                    .controlSize(.mini)
            }
            Text(isPreparing ? "Preparing..." : title)
        }
    }

    var body: some View {
        let model = currentModel

        NavigationStack {
            List {
                Section("One combined report") {
                    Toggle("Resend even if already sent today", isOn: $resendAnyway)

                    Text("Report date (America/Chicago): \(reportDateLabel)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    if let dispatchMessage {
                        Text(dispatchMessage)
                            .font(.caption)
                            .foregroundStyle(dispatchMessageIsError ? ClinicVAColor.statusDueSoon : ClinicVAColor.statusCompleted)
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
                                    isPreparing: preparation == .combined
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
                    handleConsolidatedComposerResult(result: result, error: error, report: dispatch.report)
                }
            }
            .sheet(item: $previewDraft) { draft in
                DoctorDailyReportPreviewSheet(snapshot: draft.snapshot)
            }
            .sheet(item: $previewConsolidatedReport) { report in
                ConsolidatedDoctorDailyReportPreviewSheet(report: report)
            }
            .onAppear {
                let created = DoctorContactSyncService.backfillFromCases(in: modelContext)
                if created > 0 {
                    dispatchMessageIsError = false
                    dispatchMessage = "Added \(created) doctor contact\(created == 1 ? "" : "s") from case history."
                }
                if autoStartOnAppear, !didAutoStart {
                    didAutoStart = true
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
        guard preparation == nil, activeDraft == nil, activeConsolidatedDispatch == nil else { return }
        preparation = action
        dispatchMessage = nil
        dispatchMessageIsError = false

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            work()
            preparation = nil
        }
    }

    private func prepareConsolidatedDispatch() {
        beginPreparation(.combined) {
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

        // Render the email body here, while the button still shows its busy state,
        // so the mail sheet opens immediately instead of stalling mid-presentation.
        activeConsolidatedDispatch = PreparedConsolidatedDispatch(
            report: consolidatedReport,
            selfRecipient: selfRecipient,
            bccRecipients: doctorBccRecipients,
            ccRecipients: doctorCcRecipients,
            subject: consolidatedReport.subject,
            htmlBody: consolidatedReport.htmlBody,
            htmlAttachmentFileName: consolidatedReport.htmlAttachmentFileName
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

        guard !drafts.isEmpty else {
            dispatchMessageIsError = true
            dispatchMessage = emptyMessage
            return
        }

        pendingQueue = drafts
        activeDraft = pendingQueue.removeFirst()
    }

    private func handleConsolidatedComposerResult(
        result: MFMailComposeResult,
        error: Error?,
        report: ConsolidatedDoctorDailyReport
    ) {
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

        for snapshot in report.snapshots {
            let log = DoctorDailyReportLog(
                doctorID: snapshot.doctor.id,
                doctorName: snapshot.doctor.name,
                reportDate: snapshot.reportDate,
                sentAt: .now,
                sentTo: snapshot.toRecipients.joined(separator: ","),
                status: status,
                errorMessage: errorMessage
            )
            modelContext.insert(log)
        }

        do {
            try modelContext.save()
        } catch {
            dispatchMessageIsError = true
            dispatchMessage = "Could not save combined report logs: \(error.localizedDescription)"
            activeConsolidatedDispatch = nil
            return
        }

        switch result {
        case .sent:
            dispatchMessageIsError = false
            dispatchMessage = "Combined doctor report sent to \(report.snapshots.count) doctor section\(report.snapshots.count == 1 ? "" : "s") in one Bcc email."
            if dismissWhenFinished {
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

        let completedDoctorKey = dispatchDoctorKey(for: draft)
        pendingQueue.removeAll { dispatchDoctorKey(for: $0) == completedDoctorKey }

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
