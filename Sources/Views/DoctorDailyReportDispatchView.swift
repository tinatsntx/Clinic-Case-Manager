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
    @State private var activeConsolidatedReport: ConsolidatedDoctorDailyReport?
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

    private var allDrafts: [DoctorDailyReportDraft] {
        DoctorDailyReportService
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
            .map { snapshot in
                DoctorDailyReportDraft(snapshot: snapshot, reportDate: snapshot.reportDate)
            }
            .sorted { $0.snapshot.doctor.name < $1.snapshot.doctor.name }
    }

    private var sendableDrafts: [DoctorDailyReportDraft] {
        DoctorDailyReportService.buildSendableSnapshots(
            doctors: doctors,
            cases: rows,
            labWorkLogs: labRows,
            logs: logs,
            reportDate: reportDate,
            resendOverride: resendAnyway
        )
        .map { snapshot in
            DoctorDailyReportDraft(snapshot: snapshot, reportDate: snapshot.reportDate)
        }
    }

    private var consolidatedReport: ConsolidatedDoctorDailyReport? {
        DoctorDailyReportService.buildConsolidatedReport(
            doctors: doctors,
            cases: rows,
            labWorkLogs: labRows,
            logs: logs,
            reportDate: reportDate,
            resendOverride: resendAnyway
        )
    }

    private var previewableConsolidatedReport: ConsolidatedDoctorDailyReport? {
        DoctorDailyReportService.buildConsolidatedReport(
            snapshots: allDrafts.map(\.snapshot),
            reportDate: reportDate
        )
    }

    private var reportDateLabel: String {
        DoctorDailyReportService.dayLabel(reportDate, timeZone: DoctorDailyReportService.defaultTimeZone)
    }

    private var remainingCount: Int {
        sendableDrafts.count
    }

    var body: some View {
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

                    if let previewableConsolidatedReport {
                        Text("\(previewableConsolidatedReport.snapshots.count) doctor section\(previewableConsolidatedReport.snapshots.count == 1 ? "" : "s") available. \(previewableConsolidatedReport.bccRecipients.count) Bcc recipient\(previewableConsolidatedReport.bccRecipients.count == 1 ? "" : "s") and \(previewableConsolidatedReport.ccRecipients.count) CC recipient\(previewableConsolidatedReport.ccRecipients.count == 1 ? "" : "s").")
                            .font(.caption2)
                            .foregroundStyle(.secondary)

                        if consolidatedReport != nil {
                            Button("Send One Combined Morning Report") {
                                startConsolidatedDispatch()
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(activeDraft != nil || activeConsolidatedReport != nil)
                        } else {
                            Text("No remaining combined report to send for this date.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }

                        Button("Preview combined report") {
                            previewConsolidatedReport = previewableConsolidatedReport
                        }
                        .buttonStyle(.bordered)
                    } else {
                        Text("No eligible combined report for this date.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                Section("Individual reports") {
                    Text(remainingCount == 0
                        ? "No remaining individual doctor reports to send for this date."
                        : "\(remainingCount) individual doctor report\(remainingCount == 1 ? "" : "s") remaining.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)

                    Button("Send Remaining Individual Reports") {
                        startDispatch()
                    }
                    .disabled(sendableDrafts.isEmpty)
                }

                Section("Doctors") {
                    if allDrafts.isEmpty {
                        Text("No doctor reports to send for this day.")
                            .foregroundStyle(.secondary)
                    } else {
                        Text("Preview any draft, or send just one doctor's report without rerunning the full batch.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)

                        ForEach(allDrafts) { draft in
                            let alreadySent = DoctorDailyReportService.alreadySent(
                                doctor: draft.snapshot.doctor,
                                reportDate: draft.reportDate,
                                logs: logs
                            )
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
                                    Button(alreadySent ? "Resend just this report" : "Send just this report") {
                                        startSingleDispatch(draft, alreadySent: alreadySent)
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)
                                    .disabled(!canSendThisReport || activeDraft != nil)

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
            .sheet(item: $activeConsolidatedReport) { report in
                if let selfRecipient = deliverySettings.resolvedSelfRecipientAddress() {
                    ConsolidatedDoctorDailyReportMailComposeView(
                        report: report,
                        selfRecipient: selfRecipient,
                        preferredFromAddress: deliverySettings.resolvedFromAddress()
                    ) { result, error in
                        handleConsolidatedComposerResult(result: result, error: error, report: report)
                    }
                } else {
                    Text("Set your doctor report delivery email in Settings before sending the combined report.")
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
                            startConsolidatedDispatch()
                        case .individual:
                            startDispatch()
                        }
                    }
                }
            }
        }
    }

    private func startDispatch() {
        dispatchMode = .batch
        beginDispatch(
            drafts: sendableDrafts,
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

        guard let consolidatedReport else {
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

        activeConsolidatedReport = consolidatedReport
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
            activeConsolidatedReport = nil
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

        activeConsolidatedReport = nil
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

    func makeUIView(context _: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        return webView
    }

    func updateUIView(_ webView: WKWebView, context _: Context) {
        webView.loadHTMLString(html, baseURL: nil)
    }
}

private struct ConsolidatedDoctorDailyReportMailComposeView: UIViewControllerRepresentable {
    let report: ConsolidatedDoctorDailyReport
    let selfRecipient: String
    let preferredFromAddress: String
    let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

    private var bccRecipients: [String] {
        let selfKey = DoctorDailyReportService.emailRecipientKey(selfRecipient)
        return report.bccRecipients.filter {
            DoctorDailyReportService.emailRecipientKey($0) != selfKey
        }
    }

    private var ccRecipients: [String] {
        var usedRecipientKeys = Set(bccRecipients.map(DoctorDailyReportService.emailRecipientKey))
        usedRecipientKeys.insert(DoctorDailyReportService.emailRecipientKey(selfRecipient))
        return report.ccRecipients.filter {
            !usedRecipientKeys.contains(DoctorDailyReportService.emailRecipientKey($0))
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish)
    }

    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setToRecipients([selfRecipient])
        controller.setBccRecipients(bccRecipients)
        if !ccRecipients.isEmpty {
            controller.setCcRecipients(ccRecipients)
        }
        if preferredFromAddress.isLikelyEmail {
            controller.setPreferredSendingEmailAddress(preferredFromAddress)
        }
        controller.setSubject(report.subject)
        controller.setMessageBody(report.htmlBody, isHTML: true)
        controller.addAttachmentData(
            Data(report.htmlBody.utf8),
            mimeType: "text/html",
            fileName: report.htmlAttachmentFileName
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
