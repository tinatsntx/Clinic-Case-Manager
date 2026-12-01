import Foundation
import SwiftUI
import SwiftData
import UniformTypeIdentifiers
import UIKit
import MessageUI

private enum LabTimingWindow: String, CaseIterable, Identifiable {
    case last30Days = "30d"
    case last90Days = "90d"
    case allTime = "All"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .last30Days:
            return "Last 30 days"
        case .last90Days:
            return "Last 90 days"
        case .allTime:
            return "All time"
        }
    }

    func interval(referenceDate: Date, calendar: Calendar = .current) -> DateInterval? {
        let end = referenceDate
        switch self {
        case .last30Days:
            guard let start = calendar.date(byAdding: .day, value: -30, to: end) else { return nil }
            return DateInterval(start: start, end: end)
        case .last90Days:
            guard let start = calendar.date(byAdding: .day, value: -90, to: end) else { return nil }
            return DateInterval(start: start, end: end)
        case .allTime:
            return nil
        }
    }
}

/// Which daily doctor report button is opening the dispatch screen.
private enum DailyDoctorReportLaunch: Equatable {
    case combined
    case individual
    case review
}

private struct CDLLateRequestListData {
    let lateDaysByID: [UUID: Int]
    let requestRows: [CDLCaseLog]
    let holdRows: [CDLCaseLog]
}

private enum ReportsPage: String, CaseIterable, Identifiable {
    case overview = "Overview"
    case documents = "Documents"
    case followUp = "Follow-up"

    var id: String { rawValue }
}

struct DailySummaryView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Query(sort: [SortDescriptor(\Patient.lastName), SortDescriptor(\Patient.firstName), SortDescriptor(\Patient.last4)]) private var patients: [Patient]
    @Query(sort: [SortDescriptor(\CDLCaseLog.date)]) private var rows: [CDLCaseLog]
    @Query(sort: [SortDescriptor(\LabWorkLog.receivedAt, order: .reverse)]) private var labRows: [LabWorkLog]
    @Query(sort: [SortDescriptor(\DoctorContact.name)]) private var doctorContacts: [DoctorContact]
    @AppStorage("ExecutiveReportPeriodRawValue") private var storedExecutiveReportPeriodRawValue: String = ExecutiveReportPeriod.week.rawValue
    @StateObject private var dailyLabDelivery = DailyLabReportDeliveryService.shared
    @ObservedObject private var doctorActivity = DoctorActivityStore.shared
    @StateObject private var executiveReportDelivery = ExecutiveReportDeliverySettingsService.shared
    @StateObject private var cdlLateCaseDelivery = CDLLateCaseRequestDeliveryService.shared
    @StateObject private var doctorReportDelivery = DoctorReportDeliverySettingsService.shared
    @StateObject private var turnaroundPolicy = CDLTurnaroundPolicyService.shared
    @State private var selectedPage: ReportsPage = .overview
    @State private var executivePreviewExpanded = false
    @State private var weeklyPreviewExpanded = false
    @State private var selectedDay: Date = Calendar.current.startOfDay(for: Date())
    @State private var weekAnchor: Date = Date()
    @State private var reportPeriod: ExecutiveReportPeriod = .week
    @State private var reportAnchorDate: Date = Date()
    @State private var didLoadStoredExecutivePeriod: Bool = false
    @State private var generatedExecutivePeriod: ExecutiveReportPeriod?
    @State private var generatedExecutiveAnchorDate: Date?
    @State private var reportURL: URL?
    @State private var dailyLabReportURL: URL?
    @State private var caseCoveragePrintoutURL: URL?
    @State private var reportErrorMessage: String?
    @State private var exportingReport: Bool = false
    @State private var exportingDailyLabReport: Bool = false
    @State private var exportingCaseCoveragePrintout: Bool = false
    @State private var executiveReportMailDraft: ExecutiveReportMailDraft?
    @State private var showDailyLabMailComposer: Bool = false
    @State private var dailyLabMailAttachmentURL: URL?
    @State private var dailyLabMailRecipient: String = DailyLabReportDeliveryService.defaultRecipientEmail
    @State private var showLateCaseMailComposer: Bool = false
    @State private var lateCaseMailDraft: CDLLateCaseMailDraft?
    @State private var lateFollowUpEditorRow: CDLCaseLog?
    @State private var showDoctorReportDispatch: Bool = false
    @State private var doctorReportAutoStart: Bool = false
    @State private var doctorReportAutoStartMode: DoctorDailyReportAutoStartMode = .consolidated
    @State private var doctorReportLaunch: DailyDoctorReportLaunch?
    @State private var preparingLateCaseRequest: Bool = false
    @State private var selectedSourceFilter: OperationalSourceFilter = .all
    @State private var selectedLabTimingWindow: LabTimingWindow = .allTime

    private var activityResolver: DoctorActivityResolver {
        doctorActivity.resolver(contacts: doctorContacts)
    }

    private var executiveBriefText: String {
        ExecutiveReportPDFService.executiveBrief(
            rows: rows,
            labRows: labRows,
            period: reportPeriod,
            anchorDate: reportAnchorDate,
            doctorActivity: activityResolver
        )
    }

    private var monthlyExecutiveReportRecipients: [String] {
        ExecutiveReportDeliverySettingsService.resolvedRecipients(
            doctors: doctorContacts,
            extraRecipientsText: executiveReportDelivery.extraRecipientsText,
            isExcluded: activityResolver.isInactive
        )
    }

    private var monthlyExecutiveReportRecipientCount: Int { monthlyExecutiveReportRecipients.count }

    private var hasCurrentExecutiveReport: Bool {
        guard reportURL != nil else { return false }
        guard let generatedExecutivePeriod, let generatedExecutiveAnchorDate else { return false }
        guard generatedExecutivePeriod == reportPeriod else { return false }
        return Calendar.current.isDate(generatedExecutiveAnchorDate, inSameDayAs: reportAnchorDate)
    }

    private var day: Date {
        Calendar.current.startOfDay(for: selectedDay)
    }

    private var nextDay: Date {
        Calendar.current.date(byAdding: .day, value: 1, to: day)!
    }

    private var dayRows: [CDLCaseLog] {
        let start = day
        let end = nextDay
        return rows.filter { $0.date >= start && $0.date < end }
    }

    private var operationalSnapshot: OperationalDailySnapshot {
        OperationalReportingService.buildDailySnapshot(
            day: selectedDay,
            cdlRows: rows,
            labRows: labRows,
            sourceFilter: selectedSourceFilter.workSource
        )
    }

    private var incoming: Int { dayRows.filter { $0.direction.lowercased() == "incoming" }.count }
    private var outgoing: Int { dayRows.filter { $0.direction.lowercased() == "outgoing" }.count }
    private var completed: Int {
        rows.filter { ($0.completedAt ?? .distantPast) >= day && ($0.completedAt ?? .distantPast) < nextDay }.count
    }
    private var overdueCount: Int {
        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: rows)
        return rows.filter { turnaroundPolicy.isOverdueAtCDL($0, evaluationContext: evaluationContext) }.count
    }
    private var newReworks: Int { dayRows.filter { $0.status.lowercased() == "rework" }.count }

    private var avgTurnaroundByCaseType: [(String, Double)] {
        let start = day
        let end = nextDay
        let completedToday = rows.filter { ($0.completedAt ?? .distantPast) >= start && ($0.completedAt ?? .distantPast) < end }
        let grouped = Dictionary(grouping: completedToday, by: { $0.caseType })
        return grouped.map { (k, arr) in
            let values = arr.compactMap { $0.turnaroundDays }
            let avg = values.isEmpty ? 0.0 : (values.reduce(0, +) / Double(values.count))
            return (k, avg)
        }.sorted { $0.0 < $1.0 }
    }

    private var labTimingAnalytics: LabTimingAnalytics {
        OperationalReportingService.buildLabTimingAnalytics(
            labRows: labRows,
            interval: selectedLabTimingWindow.interval(referenceDate: Date())
        )
    }

    private var weekInterval: DateInterval {
        Calendar.current.dateInterval(of: .weekOfYear, for: weekAnchor)
            ?? DateInterval(start: Calendar.current.startOfDay(for: weekAnchor), duration: 7 * 86400)
    }

    private var weekRows: [CDLCaseLog] {
        let interval = weekInterval
        func isInWeek(_ value: Date?) -> Bool {
            guard let value else { return false }
            return value >= interval.start && value < interval.end
        }
        return rows.filter { row in
            isInWeek(row.date)
                || isInWeek(row.sentToCdlAt)
                || isInWeek(row.receivedFromCdlAt)
                || isInWeek(row.completedAt)
                || isInWeek(row.updatedAt)
        }
    }

    private var weeklyStats: [DoctorWeeklyStat] {
        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: rows)
        let activity = activityResolver
        let start = weekInterval.start
        let activeRows = weekRows.filter { !activity.isHidden(providerName: $0.provider, periodStart: start) }
        let grouped = Dictionary(grouping: activeRows, by: { normalizeDoctor($0.provider) })
        return grouped.map { doctor, items in
            let outgoing = items.filter { $0.direction.lowercased() == "outgoing" }.count
            let incoming = items.filter { $0.direction.lowercased() == "incoming" }.count
            let open = items.filter { $0.status.lowercased() != "completed" }.count
            let completed = items.filter { $0.status.lowercased() == "completed" }.count
            let overdue = items.filter { turnaroundPolicy.isOverdueAtCDL($0, evaluationContext: evaluationContext) }.count
            let needsReview = items.filter { $0.needsReview }.count
            let lateReturns = items.filter { row in
                guard let due = row.requestedReturnDate, let received = row.receivedFromCdlAt else { return false }
                let dueBusinessDay = BusinessDayCalendar.nextBusinessDay(onOrAfter: due, calendar: Calendar.current)
                return Calendar.current.startOfDay(for: received) > dueBusinessDay
            }.count
            let noteHighlights = items
                .compactMap(\.notes)
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
                .prefix(2)
                .map { summarize($0, max: 90) }

            return DoctorWeeklyStat(
                doctor: doctor,
                outgoing: outgoing,
                incoming: incoming,
                open: open,
                completed: completed,
                overdue: overdue,
                needsReview: needsReview,
                lateReturns: lateReturns,
                notes: Array(noteHighlights)
            )
        }
        .sorted { lhs, rhs in
            if lhs.needsReview != rhs.needsReview { return lhs.needsReview > rhs.needsReview }
            if lhs.overdue != rhs.overdue { return lhs.overdue > rhs.overdue }
            return lhs.doctor < rhs.doctor
        }
    }

    private var cdlLateRequestAsOf: Date {
        Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: selectedDay))?.addingTimeInterval(-1)
            ?? Date()
    }

    private var cdlLateListData: CDLLateRequestListData {
        let evaluationContext = turnaroundPolicy.evaluationContext(comparisonRows: rows)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = DoctorDailyReportService.defaultTimeZone
        let asOf = cdlLateRequestAsOf
        let candidates = rows.filter {
            isAtCDL($0)
                && $0.resolvedLabName.compare(CDLCaseLog.defaultLabName, options: .caseInsensitive) == .orderedSame
        }
        var lateDaysByID: [UUID: Int] = [:]
        for row in candidates {
            if let lateDays = turnaroundPolicy.lateBusinessDays(
                for: row,
                asOf: asOf,
                calendar: calendar,
                evaluationContext: evaluationContext
            ) {
                lateDaysByID[row.id] = lateDays
            }
        }
        let requestRows = candidates.filter { row in
            CDLLateCaseFollowUpService.shouldIncludeInLateRequest(
                row: row,
                lateBusinessDays: lateDaysByID[row.id],
                asOf: selectedDay
            )
        }.sorted { sortLateRequestRows($0, $1, lateDaysByID: lateDaysByID) }
        let holdRows = candidates.filter { row in
            guard (lateDaysByID[row.id] ?? 0) > 0 else { return false }
            return CDLLateCaseFollowUpService.isOnFollowUpHold(row: row, asOf: selectedDay)
        }.sorted(by: sortFollowUpHoldRows)
        return CDLLateRequestListData(lateDaysByID: lateDaysByID, requestRows: requestRows, holdRows: holdRows)
    }

    private var cdlLateCases: [CDLLateCaseMailItem] {
        let data = cdlLateListData
        let lateDaysByID = data.lateDaysByID
        return data.requestRows
            .map { row in
                CDLLateCaseMailItem(
                    id: row.id,
                    caseNumber: doctorCaseNumber(row),
                    patientInfo: doctorPatientInfo(row),
                    provider: normalizeDoctor(row.provider),
                    sentAt: row.sentToCdlAt,
                    dueAt: row.requestedReturnDate,
                    status: row.status.uppercased(),
                    lateBusinessDays: lateDaysByID[row.id],
                    lastStatusRequestSentAt: row.cdlLastStatusRequestSentAt,
                    promisedReturnDate: row.cdlPromisedReturnDate,
                    followUpStatus: CDLLateCaseFollowUpService.followUpStatusLabel(for: row, asOf: selectedDay),
                    priorCdlResponse: CDLCaseLog.trimmedValue(row.cdlFollowUpResponseSummary)
                )
            }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Report section", selection: $selectedPage) {
                    ForEach(ReportsPage.allCases) { page in
                        Text(page.rawValue).tag(page)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 12)
                .accessibilityIdentifier("reports.sectionPicker")

                ScrollView {
                    VStack(alignment: .leading, spacing: 24) {
                        switch selectedPage {
                        case .overview:
                            overviewPage
                        case .documents:
                            documentsPage
                        case .followUp:
                            followUpPage
                        }
                    }
                    .frame(maxWidth: 760)
                    .padding(.horizontal, 20)
                    .padding(.top, 8)
                    .padding(.bottom, 28)
                    .frame(maxWidth: .infinity)
                }
                .id(selectedPage)
            }
            .clinicScreenSurface()
            .navigationTitle("Reports")
            .navigationBarTitleDisplayMode(.inline)
            .alert("Report action failed", isPresented: Binding(
                get: { reportErrorMessage != nil },
                set: { if !$0 { reportErrorMessage = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(reportErrorMessage ?? "")
            }
            .sheet(item: $executiveReportMailDraft) { draft in
                ExecutiveReportMailComposeView(
                    draft: draft,
                    preferredFromAddress: doctorReportDelivery.resolvedFromAddress()
                ) { _, error in
                    if let error {
                        reportErrorMessage = "Could not open executive report email: \(error.localizedDescription)"
                    }
                }
            }
            .sheet(isPresented: $showDailyLabMailComposer, onDismiss: {
                dailyLabMailAttachmentURL = nil
            }) {
                if let dailyLabMailAttachmentURL {
                    DailyLabReportMailComposeView(
                        recipient: dailyLabMailRecipient,
                        reportDate: selectedDay,
                        attachmentURL: dailyLabMailAttachmentURL
                    ) { _, error in
                        if let error {
                            reportErrorMessage = "Could not open mail composer: \(error.localizedDescription)"
                        }
                    }
                } else {
                    Text("Unable to load daily report email composer.")
                }
            }
            .sheet(isPresented: $showLateCaseMailComposer, onDismiss: {
                lateCaseMailDraft = nil
            }) {
                if let lateCaseMailDraft {
                    CDLLateCaseRequestMailComposeView(draft: lateCaseMailDraft) { result, error in
                        if let error {
                            reportErrorMessage = "Could not open late-case request email: \(error.localizedDescription)"
                        }
                        if result == .sent {
                            markLateCaseRequestSent(lateCaseMailDraft)
                        }
                    }
                } else {
                    Text("Unable to load late-case request email composer.")
                }
            }
            .sheet(isPresented: $showDoctorReportDispatch, onDismiss: {
                doctorReportAutoStart = false
                doctorReportAutoStartMode = .consolidated
            }) {
                DoctorDailyReportDispatchView(
                    reportDate: selectedDay,
                    autoStartOnAppear: doctorReportAutoStart,
                    dismissWhenFinished: doctorReportAutoStart,
                    autoStartMode: doctorReportAutoStartMode
                )
            }
            .sheet(item: $lateFollowUpEditorRow) { row in
                CDLLateCaseFollowUpEditorSheet(
                    row: row,
                    defaultDate: selectedDay
                ) { responseSummary, promisedReturnDate, followUpAfterDate in
                    saveLateCaseFollowUp(
                        row: row,
                        responseSummary: responseSummary,
                        promisedReturnDate: promisedReturnDate,
                        followUpAfterDate: followUpAfterDate
                    )
                }
            }
            .onAppear {
                guard !didLoadStoredExecutivePeriod else { return }
                didLoadStoredExecutivePeriod = true
                reportPeriod = ExecutiveReportPeriod(rawValue: storedExecutiveReportPeriodRawValue) ?? .week
            }
            .onChange(of: doctorActivity.entries) { _, _ in
                reportURL = nil
                executiveReportMailDraft = nil
            }
            .onChange(of: reportPeriod) { _, newValue in
                storedExecutiveReportPeriodRawValue = newValue.rawValue
            }
        }
    }

    private var reportColumns: [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 12), count: dynamicTypeSize.isAccessibilitySize ? 1 : 2)
    }

    @ViewBuilder
    private var overviewPage: some View {
        let snapshot = operationalSnapshot
        let selectedDayRows = dayRows
        let incoming = selectedDayRows.filter { $0.direction.lowercased() == "incoming" }.count
        let outgoing = selectedDayRows.filter { $0.direction.lowercased() == "outgoing" }.count
        let reworks = selectedDayRows.filter { $0.status.lowercased() == "rework" }.count

        VStack(alignment: .leading, spacing: 5) {
            Text("Clinic performance")
                .font(.title2.weight(.bold))
            Text("Workload, progress, and the details behind them.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("reports.overview")

        ReportGroup(title: "Daily view", symbol: "calendar") {
            DatePicker("Date", selection: $selectedDay, displayedComponents: .date)
            reportDateNavigation(previous: { shiftSelectedDay(by: -1) },
                                 today: { selectedDay = Calendar.current.startOfDay(for: Date()) },
                                 next: { shiftSelectedDay(by: 1) })
            Picker("Source", selection: $selectedSourceFilter) {
                ForEach(OperationalSourceFilter.allCases) { filter in
                    Text(filter.rawValue).tag(filter)
                }
            }
            .pickerStyle(.segmented)
        }

        LazyVGrid(columns: reportColumns, spacing: 12) {
            ReportMetric(title: "Open work", value: snapshot.totalOpenWork, symbol: "tray.full.fill", tint: ClinicVAColor.primaryBlue)
            ReportMetric(title: "Completed today", value: snapshot.totalCompletedToday, symbol: "checkmark.circle.fill", tint: ClinicVAColor.primaryBlue)
            ReportMetric(title: "CDL open", value: snapshot.cdlOpen, symbol: "shippingbox.fill", tint: ClinicVAColor.healthAccent)
            ReportMetric(title: "Lab open", value: snapshot.labOpen, symbol: "flask.fill", tint: ClinicVAColor.statusInHouseLab)
            ReportMetric(title: "Due today", value: snapshot.dueToday, symbol: "calendar.badge.clock", tint: ClinicVAColor.primaryBlue)
            ReportMetric(title: "Overdue", value: snapshot.overdue, symbol: "clock.badge.exclamationmark.fill", tint: ClinicVAColor.statusLate)
        }

        ReportGroup(title: "CDL activity", symbol: "arrow.left.arrow.right") {
            ReportValueRow(title: "Incoming", value: "\(incoming)")
            ReportValueRow(title: "Outgoing", value: "\(outgoing)")
            ReportValueRow(title: "New reworks", value: "\(reworks)")
        }
        ReportGroup(title: "Doctor workload", symbol: "stethoscope") {
            let activity = activityResolver
            let visibleRows = snapshot.doctorRows.filter { !activity.isHidden(providerName: $0.doctorName, periodStart: day) }
            if visibleRows.isEmpty {
                Text("No doctor activity matched the current daily filter.")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(visibleRows) { row in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.doctorName)
                            .font(.headline)
                        Text("CDL \(row.cdlCount) | Lab \(row.labCount) | Combined \(row.combinedCount)")
                            .font(.caption)
                        Text("Open \(row.openCount) | Completed today \(row.completedToday) | Overdue \(row.overdueCount)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        labTimingSection
        turnaroundSection
    }

    @ViewBuilder
    private var labTimingSection: some View {
        let labTimingAnalytics = self.labTimingAnalytics
        ReportGroup(title: "Lab timing by task type", symbol: "stopwatch") {
            Picker("Window", selection: $selectedLabTimingWindow) {
                ForEach(LabTimingWindow.allCases) { window in
                    Text(window.rawValue).tag(window)
                }
            }
            .pickerStyle(.segmented)

            if labTimingAnalytics.trackedCases == 0 {
                Text("No completed lab jobs with tracked lab time in this window yet.")
                    .foregroundStyle(.secondary)
            } else {
                HStack {
                    Text("Tracked completed jobs")
                    Spacer()
                    Text("\(labTimingAnalytics.trackedCases)")
                }
                HStack {
                    Text("Completed without timing")
                    Spacer()
                    Text("\(labTimingAnalytics.untrackedCompletedCases)")
                }
                HStack {
                    Text("Tracked work units")
                    Spacer()
                    Text("\(labTimingAnalytics.totalWorkUnits)")
                }
                HStack {
                    Text("Avg time per case")
                    Spacer()
                    Text(minutesLabel(labTimingAnalytics.averageMinutesPerCase))
                }
                HStack {
                    Text("Avg time per unit")
                    Spacer()
                    Text(minutesLabel(labTimingAnalytics.averageMinutesPerUnit))
                }

                ForEach(labTimingAnalytics.taskRows) { row in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.taskLabel)
                            .font(.headline)
                        Text("\(row.trackedCases) case\(row.trackedCases == 1 ? "" : "s") • \(row.totalWorkUnits) \(LabWorkLog.pluralizedWorkUnitLabel(row.workUnitLabel, count: row.totalWorkUnits))")
                            .font(.caption)
                        Text("Avg \(minutesLabel(row.averageMinutesPerCase)) per case • \(minutesLabel(row.averageMinutesPerUnit)) per \(row.workUnitLabel)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                if labTimingAnalytics.untrackedCompletedCases > 0 {
                    Text("Timing averages use completed lab jobs with at least 1 minute of tracked lab time.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Text("Multi-part lab jobs split tracked time across selected task types using learned single-task averages when available, otherwise by work units.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private var turnaroundSection: some View {
        let avgTurnaroundByCaseType = self.avgTurnaroundByCaseType
        ReportGroup(title: "Average turnaround", symbol: "clock.arrow.circlepath") {
            if avgTurnaroundByCaseType.isEmpty {
                Text("No cases completed on this date.").foregroundStyle(.secondary)
            } else {
                ForEach(avgTurnaroundByCaseType, id: \.0) { (t, avg) in
                    HStack { Text(t); Spacer(); Text(String(format: "%.1f wd", avg)) }
                }
            }
        }
    }

    @ViewBuilder
    private var documentsPage: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text("Create & share")
                .font(.title2.weight(.bold))
            Text("Choose a report, then generate, email, or print.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("reports.documents")

        executiveDocuments
        doctorDocuments
        labDocuments
        coverageDocuments
        weeklyDocuments
    }

    @ViewBuilder
    private var executiveDocuments: some View {
        let monthlyExecutiveReportRecipientCount = self.monthlyExecutiveReportRecipientCount
        ReportGroup(title: "Executive PDF", symbol: "doc.richtext") {
            Picker("Period", selection: $reportPeriod) {
                ForEach(ExecutiveReportPeriod.allCases) { period in
                    Text(period.rawValue).tag(period)
                }
            }
            .pickerStyle(.segmented)

            DatePicker("Anchor date", selection: $reportAnchorDate, displayedComponents: .date)
            reportDateNavigation(previous: { shiftReportAnchor(by: -1) },
                                 today: { reportAnchorDate = Date() },
                                 next: { shiftReportAnchor(by: 1) })

            Text("Reporting range: \(reportPeriod.rangeLabel(anchorDate: reportAnchorDate))")
                .font(.caption)
                .foregroundStyle(.secondary)

            Button(exportingReport ? "Generating PDF..." : "Generate \(reportPeriod.rawValue) Executive PDF", systemImage: "doc.badge.plus") {
                generateExecutiveReportPDF()
            }
            .buttonStyle(ReportPrimaryButtonStyle())
            .accessibilityIdentifier("reports.executive.generate")
            .disabled(exportingReport)

            Button(exportingReport ? "Generating PDF..." : "Generate & Email Monthly Executive Report", systemImage: "envelope") {
                generateAndEmailMonthlyExecutiveReport()
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
            .disabled(exportingReport)

            Text("\(monthlyExecutiveReportRecipientCount) doctor/executive recipient\(monthlyExecutiveReportRecipientCount == 1 ? "" : "s") configured. Recipients are added as Bcc.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            if hasCurrentExecutiveReport, let reportURL {
                ShareLink(item: reportURL) {
                    Label("Share latest report", systemImage: "square.and.arrow.up")
                }
                Text(reportURL.lastPathComponent)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            } else if reportURL != nil {
                Text("Period/date changed. Generate again to save/share the \(reportPeriod.rawValue.lowercased()) report.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            DisclosureGroup("Executive brief preview", isExpanded: $executivePreviewExpanded) {
                if executivePreviewExpanded {
                    Text(executiveBriefText)
                        .font(.subheadline.monospaced())
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top, 8)
                }
            }
            .accessibilityIdentifier("reports.executive.preview")

            Button("Copy executive brief", systemImage: "doc.on.doc") {
                UIPasteboard.general.setValue(executiveBriefText, forPasteboardType: UTType.plainText.identifier)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
        }
    }

    private var doctorDocuments: some View {
        ReportGroup(title: "Daily doctor reports", symbol: "stethoscope") {
            DatePicker("Report date", selection: $selectedDay, displayedComponents: .date)
            Text("Create one polished doctor-indexed report, addressed to you, Bcc'd to eligible doctors, and CC'd to configured assistants.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            Button {
                launchDoctorReportDispatch(.combined)
            } label: {
                doctorReportLaunchLabel(
                    "Send One Combined Morning Report",
                    isLaunching: doctorReportLaunch == .combined
                )
            }
            .buttonStyle(ReportPrimaryButtonStyle())
            .accessibilityIdentifier("reports.doctors.combined")
            .disabled(doctorReportLaunch != nil)
            Button {
                launchDoctorReportDispatch(.individual)
            } label: {
                doctorReportLaunchLabel(
                    "Send Remaining Individual Reports",
                    isLaunching: doctorReportLaunch == .individual
                )
            }
            .buttonStyle(.bordered)
            .disabled(doctorReportLaunch != nil)
            Button {
                launchDoctorReportDispatch(.review)
            } label: {
                doctorReportLaunchLabel(
                    "Review / Preview Daily Doctor Reports",
                    isLaunching: doctorReportLaunch == .review
                )
            }
            .buttonStyle(.bordered)
            .accessibilityIdentifier("reports.doctors.review")
            .disabled(doctorReportLaunch != nil)
            Text("Review / Preview shows the combined report plus each individual doctor report for single-doctor resends.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    private var labDocuments: some View {
        ReportGroup(title: "Daily lab printout", symbol: "printer") {
            DatePicker("Report date", selection: $selectedDay, displayedComponents: .date)
            Text("Generate report, auto-attach to email, and keep a printed copy at the lab.")
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text("Recipient: \(dailyLabDelivery.resolvedRecipientEmail())")
                .font(.caption2)
                .foregroundStyle(.secondary)

            Button(exportingDailyLabReport ? "Generating Daily Lab PDF..." : "Generate + Email Daily Lab Report", systemImage: "envelope.badge") {
                generateAndEmailDailyLabReport()
            }
            .buttonStyle(ReportPrimaryButtonStyle())
            .accessibilityIdentifier("reports.lab.generate")
            .disabled(exportingDailyLabReport)

            if let dailyLabReportURL {
                ShareLink(item: dailyLabReportURL) {
                    Label("Share / Print Daily Lab Report", systemImage: "printer.fill")
                }
                Button("Open Print Dialog", systemImage: "printer.fill") {
                    printDailyLabReport()
                }
                Text(dailyLabReportURL.lastPathComponent)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var coverageDocuments: some View {
        ReportGroup(title: "Doctor coverage", symbol: "person.2") {
            Text("Print a doctor-facing case list for coverage when the app is unavailable.")
                .font(.caption2)
                .foregroundStyle(.secondary)

            Button(exportingCaseCoveragePrintout ? "Generating case list..." : "Generate doctor case list", systemImage: "printer") {
                generateCaseCoveragePrintout()
            }
            .buttonStyle(ReportPrimaryButtonStyle())
            .accessibilityIdentifier("reports.coverage.generate")
            .disabled(exportingCaseCoveragePrintout || rows.isEmpty)

            if let caseCoveragePrintoutURL {
                ShareLink(item: caseCoveragePrintoutURL) {
                    Label("Share / Print doctor case list", systemImage: "square.and.arrow.up")
                }
                Button("Open Print Dialog", systemImage: "printer.fill") {
                    printCaseCoveragePrintout()
                }
                Text(caseCoveragePrintoutURL.lastPathComponent)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var weeklyDocuments: some View {
        ReportGroup(title: "Weekly doctor update", symbol: "calendar.badge.clock") {
            DatePicker("Week of", selection: $weekAnchor, displayedComponents: .date)
            Text("Range: \(weekInterval.start.formatted(date: .abbreviated, time: .omitted)) - \(Calendar.current.date(byAdding: .day, value: -1, to: weekInterval.end)!.formatted(date: .abbreviated, time: .omitted))")
                .font(.caption)
                .foregroundStyle(.secondary)

            DisclosureGroup("Preview weekly doctor update", isExpanded: $weeklyPreviewExpanded) {
                if weeklyPreviewExpanded {
                    weeklyPreview
                }
            }
            .accessibilityIdentifier("reports.weekly.preview")

            Button("Copy weekly doctor update", systemImage: "doc.on.doc") {
                UIPasteboard.general.setValue(weeklyDoctorUpdateText(stats: weeklyStats), forPasteboardType: UTType.plainText.identifier)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
        }
    }

    @ViewBuilder
    private var weeklyPreview: some View {
        let stats = weeklyStats
        VStack(alignment: .leading, spacing: 16) {
            if stats.isEmpty {
                if weekRows.isEmpty {
                    Text("No weekly case activity.")
                        .foregroundStyle(.secondary)
                }
            } else {
                ForEach(stats) { row in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.doctor).font(.headline)
                        Text("Out \(row.outgoing) · In \(row.incoming) · Open \(row.open) · Done \(row.completed)")
                            .font(.caption)
                        Text("Overdue \(row.overdue) · Needs review \(row.needsReview) · Late returns \(row.lateReturns)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            Text(weeklyDoctorUpdateText(stats: stats))
                .font(.subheadline.monospaced())
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.top, 8)
    }

    @ViewBuilder
    private var followUpPage: some View {
        let lateData = cdlLateListData
        VStack(alignment: .leading, spacing: 5) {
            Text("Keep cases on track")
                .font(.title2.weight(.bold))
            Text("Request updates and record return dates from CDL.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("reports.followUp")

        LazyVGrid(columns: reportColumns, spacing: 12) {
            ReportMetric(title: "Request now", value: lateData.requestRows.count,
                         symbol: "envelope.badge", tint: ClinicVAColor.statusLate)
            ReportMetric(title: "Promise hold", value: lateData.holdRows.count,
                         symbol: "calendar.badge.clock", tint: ClinicVAColor.primaryBlue)
        }
        ReportGroup(title: "CDL late-case request", symbol: "shippingbox") {
            DatePicker("As-of date", selection: $selectedDay, displayedComponents: .date)
            Text("Request now: \(lateData.requestRows.count) | On CDL promise hold: \(lateData.holdRows.count)")
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text("To: \(cdlLateCaseDelivery.resolvedToRecipients().joined(separator: ", "))")
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text("CC: \(cdlLateCaseDelivery.resolvedCCRecipients().joined(separator: ", "))")
                .font(.caption2)
                .foregroundStyle(.secondary)

            Button {
                beginLateCaseRequestEmail()
            } label: {
                doctorReportLaunchLabel(
                    "Generate + Email CDL Late Case Request",
                    isLaunching: preparingLateCaseRequest
                )
            }
            .buttonStyle(ReportPrimaryButtonStyle())
            .accessibilityIdentifier("reports.followUp.generate")
            .disabled(preparingLateCaseRequest)

            if !lateData.requestRows.isEmpty {
                ForEach(lateData.requestRows.prefix(6)) { row in
                    VStack(alignment: .leading, spacing: 8) {
                        NavigationLink {
                            CDLCaseDetailView(row: row)
                        } label: {
                            lateCaseReportRow(row, lateDays: lateData.lateDaysByID[row.id] ?? 0)
                        }
                        Button {
                            lateFollowUpEditorRow = row
                        } label: {
                            Label("Record CDL response / ETA", systemImage: "calendar")
                        }
                        .font(.caption.weight(.semibold))
                        .buttonStyle(.bordered)
                    }
                }
            }

            if !lateData.holdRows.isEmpty {
                DisclosureGroup("Waiting on CDL responses") {
                    ForEach(lateData.holdRows.prefix(8)) { row in
                        VStack(alignment: .leading, spacing: 8) {
                            NavigationLink {
                                CDLCaseDetailView(row: row)
                            } label: {
                                followUpHoldReportRow(row)
                            }
                            Button {
                                lateFollowUpEditorRow = row
                            } label: {
                                Label("Update CDL response / ETA", systemImage: "calendar")
                            }
                            .font(.caption.weight(.semibold))
                            .buttonStyle(.bordered)
                        }
                    }
                }
            }
        }
    }

    private func shiftSelectedDay(by days: Int) {
        selectedDay = Calendar.current.date(byAdding: .day, value: days, to: selectedDay) ?? selectedDay
    }

    private func reportDateNavigation(previous: @escaping () -> Void,
                                      today: @escaping () -> Void,
                                      next: @escaping () -> Void) -> some View {
        HStack(spacing: 8) {
            Button(action: previous) {
                if dynamicTypeSize.isAccessibilitySize {
                    Image(systemName: "chevron.left")
                        .frame(minWidth: 44, minHeight: 44)
                } else {
                    Label("Previous", systemImage: "chevron.left")
                        .frame(maxWidth: .infinity, minHeight: 32)
                }
            }
            .accessibilityLabel("Previous")
            Button(action: today) {
                Text("Today")
                    .frame(maxWidth: .infinity, minHeight: dynamicTypeSize.isAccessibilitySize ? 44 : 32)
            }
            Button(action: next) {
                if dynamicTypeSize.isAccessibilitySize {
                    Image(systemName: "chevron.right")
                        .frame(minWidth: 44, minHeight: 44)
                } else {
                    Label("Next", systemImage: "chevron.right")
                        .frame(maxWidth: .infinity, minHeight: 32)
                }
            }
            .accessibilityLabel("Next")
        }
        .font(.subheadline.weight(.semibold))
        .buttonStyle(.bordered)
    }

    @ViewBuilder
    private func lateCaseReportRow(_ row: CDLCaseLog, lateDays: Int) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("\(doctorCaseNumber(row)) - \(doctorPatientInfo(row))")
                .font(.subheadline.weight(.semibold))
            Text("\(normalizeDoctor(row.provider)) | \(lateDays) workday\(lateDays == 1 ? "" : "s") late")
                .font(.caption)
                .foregroundStyle(.secondary)
            if let sentAt = row.cdlLastStatusRequestSentAt {
                Text("Last CDL request sent \(sentAt.formatted(date: .abbreviated, time: .omitted))")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func followUpHoldReportRow(_ row: CDLCaseLog) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("\(doctorCaseNumber(row)) - \(doctorPatientInfo(row))")
                .font(.subheadline.weight(.semibold))
            Text("\(normalizeDoctor(row.provider)) | \(CDLLateCaseFollowUpService.followUpStatusLabel(for: row, asOf: selectedDay) ?? "Waiting")")
                .font(.caption)
                .foregroundStyle(.secondary)
            if let summary = CDLCaseLog.trimmedValue(row.cdlFollowUpResponseSummary) {
                Text(summarize(summary, max: 96))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder
    private func doctorReportLaunchLabel(_ title: String, isLaunching: Bool) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "envelope")
                .opacity(isLaunching ? 0 : 1)
                .overlay {
                    if isLaunching {
                        ProgressView()
                            .controlSize(.mini)
                    }
                }
                .accessibilityHidden(true)
            Text(title)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(title))
        .accessibilityValue(isLaunching ? Text("Opening…") : Text(""))
    }

    /// Marks the tapped button as busy, then does the contact backfill and sheet
    /// presentation one paint later so the tap registers visibly on screen.
    private func launchDoctorReportDispatch(_ launch: DailyDoctorReportLaunch) {
        guard doctorReportLaunch == nil else { return }
        doctorReportLaunch = launch

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            _ = DoctorContactSyncService.backfillFromCases(in: modelContext)
            switch launch {
            case .combined:
                doctorReportAutoStart = true
                doctorReportAutoStartMode = .consolidated
            case .individual:
                doctorReportAutoStart = true
                doctorReportAutoStartMode = .individual
            case .review:
                doctorReportAutoStart = false
                doctorReportAutoStartMode = .consolidated
            }
            showDoctorReportDispatch = true
            doctorReportLaunch = nil
        }
    }

    private func weeklyDoctorUpdateText(stats: [DoctorWeeklyStat]) -> String {
        let start = weekInterval.start.formatted(date: .abbreviated, time: .omitted)
        let end = Calendar.current.date(byAdding: .day, value: -1, to: weekInterval.end)!.formatted(date: .abbreviated, time: .omitted)

        let activity = activityResolver
        let hiddenCount = weekRows.filter { activity.isHidden(providerName: $0.provider, periodStart: weekInterval.start) }.count
        if stats.isEmpty && hiddenCount == 0 {
            return """
Weekly CDL Update (\(start) - \(end))

No case activity recorded this week.
"""
        }

        var body: [String] = []
        body.append("Weekly CDL Update (\(start) - \(end))")
        body.append("")

        for stat in stats {
            body.append("\(stat.doctor)")
            body.append("- Outgoing: \(stat.outgoing), Incoming: \(stat.incoming), Open: \(stat.open), Completed: \(stat.completed)")
            body.append("- Overdue at CDL: \(stat.overdue), Needs review: \(stat.needsReview), Late returns: \(stat.lateReturns)")
            if !stat.notes.isEmpty {
                for note in stat.notes {
                    body.append("- Note: \(note)")
                }
            }
            body.append("")
        }
        if hiddenCount > 0 {
            body.append("Inactive doctors not listed: \(hiddenCount) case\(hiddenCount == 1 ? "" : "s").")
        }
        return body.joined(separator: "\n")
    }

    private func normalizeDoctor(_ value: String) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "Unknown Provider" : trimmed
    }

    private func summarize(_ value: String, max: Int) -> String {
        if value.count <= max { return value }
        return String(value.prefix(max)) + "..."
    }

    private func generateExecutiveReportPDF() {
        exportingReport = true
        let period = reportPeriod
        let anchorDate = reportAnchorDate

        Task { @MainActor in
            defer { exportingReport = false }

            do {
                let url = try await exportExecutiveReport(period: period, anchorDate: anchorDate)
                keepGeneratedExecutiveReport(url, period: period, anchorDate: anchorDate)
            } catch {
                reportErrorMessage = "Could not generate report: \(error.localizedDescription)"
            }
        }
    }

    private func generateAndEmailMonthlyExecutiveReport() {
        let invalidRecipients = ExecutiveReportDeliverySettingsService.invalidEmailTokens(executiveReportDelivery.extraRecipientsText)
        guard invalidRecipients.isEmpty else {
            reportErrorMessage = "Fix invalid executive report recipients in Settings: \(invalidRecipients.joined(separator: ", "))"
            return
        }

        guard monthlyExecutiveReportRecipientCount > 0 else {
            reportErrorMessage = "Add doctor contact emails or executive report recipients in Settings before emailing the monthly report."
            return
        }

        guard MFMailComposeViewController.canSendMail() else {
            reportErrorMessage = "Mail is not configured on this device. Use Share latest report after generating the PDF."
            return
        }

        exportingReport = true
        let period = ExecutiveReportPeriod.month
        let anchorDate = reportAnchorDate

        Task { @MainActor in
            defer { exportingReport = false }

            do {
                let url = try await exportExecutiveReport(period: period, anchorDate: anchorDate)
                reportPeriod = period
                keepGeneratedExecutiveReport(url, period: period, anchorDate: anchorDate)
                let recipients = monthlyExecutiveReportRecipients
                guard !recipients.isEmpty else {
                    reportErrorMessage = "No eligible recipients remain for the monthly report."
                    return
                }
                executiveReportMailDraft = ExecutiveReportMailDraft(
                    period: period,
                    anchorDate: anchorDate,
                    attachmentURL: url,
                    bccRecipients: recipients
                )
            } catch {
                reportErrorMessage = "Could not generate monthly executive report email: \(error.localizedDescription)"
            }
        }
    }

    @MainActor
    private func exportExecutiveReport(period: ExecutiveReportPeriod, anchorDate: Date) async throws -> URL {
        let settings = WebCDLSyncConnectionSettings.shared
        if let auditActor = settings.caseAndLabEditor {
            var changedIDs: Set<UUID> = []
            _ = await CDLCaseTypeRepairService.repairInvalidCaseTypesUsingStoredEvidence(
                in: rows,
                canEdit: { settings.caseAndLabEditor == auditActor },
                didChange: { row in changedIDs.insert(row.id) }
            )
            if !changedIDs.isEmpty {
                try modelContext.save()
                if auditActor.id != nil {
                    CDLCaseAuditService.log(
                        caseIDs: changedIDs, action: "case-maintenance",
                        details: "Refreshed case classification for the executive report", actor: auditActor
                    )
                }
            }
        }
        return try ExecutiveReportPDFService.export(
            rows: rows,
            labRows: labRows,
            period: period,
            anchorDate: anchorDate,
            doctorActivity: activityResolver
        )
    }

    private func keepGeneratedExecutiveReport(_ url: URL, period: ExecutiveReportPeriod, anchorDate: Date) {
        if let previous = reportURL, previous != url {
            try? FileManager.default.removeItem(at: previous)
        }
        reportURL = url
        generatedExecutivePeriod = period
        generatedExecutiveAnchorDate = Calendar.current.startOfDay(for: anchorDate)
    }

    private func generateDailyLabReportPDF() {
        exportingDailyLabReport = true
        defer { exportingDailyLabReport = false }

        do {
            let url = try DailyLabReportPDFService.export(rows: rows, day: selectedDay)
            if let previous = dailyLabReportURL {
                try? FileManager.default.removeItem(at: previous)
            }
            dailyLabReportURL = url
        } catch {
            reportErrorMessage = "Could not generate daily lab report: \(error.localizedDescription)"
        }
    }

    private func generateAndEmailDailyLabReport() {
        generateDailyLabReportPDF()
        guard let dailyLabReportURL else { return }
        presentDailyLabReportEmailComposer(for: dailyLabReportURL)
    }

    private func presentDailyLabReportEmailComposer(for url: URL) {
        let recipient = dailyLabDelivery.resolvedRecipientEmail()
        guard recipient.isLikelyEmail else {
            reportErrorMessage = "Daily report recipient email is invalid. Update it in Settings."
            return
        }
        guard MFMailComposeViewController.canSendMail() else {
            reportErrorMessage = "Mail is not configured on this device. Use Share / Print Daily Lab Report instead."
            return
        }
        dailyLabMailRecipient = recipient
        dailyLabMailAttachmentURL = url
        showDailyLabMailComposer = true
    }

    private func printDailyLabReport() {
        guard let dailyLabReportURL else { return }
        guard UIPrintInteractionController.isPrintingAvailable else {
            reportErrorMessage = "Printing is not available on this device."
            return
        }
        let printController = UIPrintInteractionController.shared
        let printInfo = UIPrintInfo.printInfo()
        printInfo.outputType = .general
        printInfo.jobName = "Daily Lab Status \(selectedDay.formatted(date: .abbreviated, time: .omitted))"
        printController.printInfo = printInfo
        printController.printingItem = dailyLabReportURL
        printController.present(animated: true, completionHandler: nil)
    }

    private func generateCaseCoveragePrintout() {
        exportingCaseCoveragePrintout = true
        defer { exportingCaseCoveragePrintout = false }

        do {
            let items = CaseCoveragePrintoutService.buildItems(rows: rows, patients: patients)
            let url = try CaseStatusPrintoutPDFService.export(items: items)
            if let previous = caseCoveragePrintoutURL {
                try? FileManager.default.removeItem(at: previous)
            }
            caseCoveragePrintoutURL = url
            AppHaptics.success()
        } catch {
            reportErrorMessage = "Could not generate doctor case list: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func printCaseCoveragePrintout() {
        guard let caseCoveragePrintoutURL else { return }
        guard UIPrintInteractionController.isPrintingAvailable else {
            reportErrorMessage = "Printing is not available on this device."
            AppHaptics.error()
            return
        }

        let printController = UIPrintInteractionController.shared
        let printInfo = UIPrintInfo.printInfo()
        printInfo.outputType = .general
        printInfo.jobName = "Doctor Case List"
        printController.printInfo = printInfo
        printController.printingItem = caseCoveragePrintoutURL
        AppHaptics.selection()
        printController.present(animated: true, completionHandler: nil)
    }

    /// Shows the busy state before building the draft, which walks every late
    /// case and renders the email body on the main thread.
    private func beginLateCaseRequestEmail() {
        guard !preparingLateCaseRequest else { return }
        preparingLateCaseRequest = true
        reportErrorMessage = nil

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
            presentLateCaseRequestEmailComposer()
            preparingLateCaseRequest = false
        }
    }

    private func presentLateCaseRequestEmailComposer() {
        // Capture the editor now, so a sign-in lapse while composing still stamps the sent request.
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            reportErrorMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        let toRecipients = cdlLateCaseDelivery.resolvedToRecipients()
        let ccRecipients = cdlLateCaseDelivery.resolvedCCRecipients()
        if toRecipients.isEmpty || ccRecipients.isEmpty {
            reportErrorMessage = "Configure CDL and government recipients in Settings first."
            return
        }
        guard MFMailComposeViewController.canSendMail() else {
            reportErrorMessage = "Mail is not configured on this device. Configure Mail to send the late-case request."
            return
        }

        lateCaseMailDraft = CDLLateCaseMailDraft(
            reportDate: selectedDay,
            toRecipients: toRecipients,
            ccRecipients: ccRecipients,
            items: cdlLateCases,
            auditActor: auditActor
        )
        showLateCaseMailComposer = true
    }

    private func markLateCaseRequestSent(_ draft: CDLLateCaseMailDraft) {
        let auditActor = draft.auditActor
        let sentAt = Date()
        let caseIDs = Set(draft.items.map(\.id))
        let matchingRows = rows.filter { caseIDs.contains($0.id) }
        for row in matchingRows {
            row.cdlLastStatusRequestSentAt = sentAt
            row.updatedAt = sentAt
        }

        do {
            try modelContext.save()
            CDLCaseAuditService.log(
                caseIDs: Set(matchingRows.map(\.id)), action: "cdl-request-sent",
                details: "Included in CDL late-case status request", actor: auditActor
            )
            AppHaptics.success()
        } catch {
            reportErrorMessage = "Sent email, but could not stamp CDL request date: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func saveLateCaseFollowUp(
        row: CDLCaseLog,
        responseSummary: String?,
        promisedReturnDate: Date?,
        followUpAfterDate: Date?
    ) {
        guard let auditActor = WebCDLSyncConnectionSettings.shared.caseAndLabEditor else {
            reportErrorMessage = SignedInIdentityStore.editingDeniedMessage
            return
        }
        let before = CDLCaseSnapshot(row: row)
        let recordedAt = Date()
        CDLLateCaseFollowUpService.recordResponse(
            on: row,
            responseSummary: responseSummary,
            promisedReturnDate: promisedReturnDate,
            followUpAfterDate: followUpAfterDate,
            recordedAt: recordedAt
        )
        row.updatedAt = recordedAt
        CDLCaseQualityService.applyReviewFlag(to: row)

        do {
            try modelContext.save()
            WebCDLSyncChangeTracker.recordUpsert(row: row)
            let summary = CDLCaseAuditService.changeSummary(from: before, to: row)
            CDLCaseAuditService.log(
                action: summary.isEmpty ? "cdl-follow-up-reviewed" : "cdl-follow-up-updated",
                row: row,
                details: summary.isEmpty ? "Reviewed CDL follow-up response without field changes" : summary,
                actor: auditActor
            )
            lateFollowUpEditorRow = nil
            AppHaptics.success()
        } catch {
            reportErrorMessage = "Could not save CDL follow-up response: \(error.localizedDescription)"
            AppHaptics.error()
        }
    }

    private func doctorCaseNumber(_ row: CDLCaseLog) -> String {
        DoctorDailyReportService.caseNumber(row)
    }

    private func doctorPatientInfo(_ row: CDLCaseLog) -> String {
        DoctorDailyReportService.patientInfo(row)
    }

    private func isAtCDL(_ row: CDLCaseLog) -> Bool {
        let status = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if status == "completed" { return false }
        if row.receivedFromCdlAt != nil { return false }
        if status == "at-cdl" || status == "at cdl" || status == "atcdl" {
            return true
        }
        if row.sentToCdlAt != nil && row.direction.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "outgoing" {
            return true
        }
        return false
    }

    private func sortLateRequestRows(_ lhs: CDLCaseLog, _ rhs: CDLCaseLog, lateDaysByID: [UUID: Int]) -> Bool {
        let lhsLateDays = lateDaysByID[lhs.id] ?? 0
        let rhsLateDays = lateDaysByID[rhs.id] ?? 0
        if lhsLateDays != rhsLateDays {
            return lhsLateDays > rhsLateDays
        }
        return (lhs.requestedReturnDate ?? .distantFuture) < (rhs.requestedReturnDate ?? .distantFuture)
    }

    private func sortFollowUpHoldRows(_ lhs: CDLCaseLog, _ rhs: CDLCaseLog) -> Bool {
        let lhsEligible = CDLLateCaseFollowUpService.nextRequestEligibleDate(for: lhs) ?? .distantFuture
        let rhsEligible = CDLLateCaseFollowUpService.nextRequestEligibleDate(for: rhs) ?? .distantFuture
        if lhsEligible != rhsEligible {
            return lhsEligible < rhsEligible
        }
        return doctorCaseNumber(lhs) < doctorCaseNumber(rhs)
    }

    private func shiftReportAnchor(by step: Int) {
        let calendar = Calendar.current
        let shifted: Date?
        switch reportPeriod {
        case .week:
            shifted = calendar.date(byAdding: .weekOfYear, value: step, to: reportAnchorDate)
        case .month:
            shifted = calendar.date(byAdding: .month, value: step, to: reportAnchorDate)
        case .quarter:
            shifted = calendar.date(byAdding: .month, value: step * 3, to: reportAnchorDate)
        case .year:
            shifted = calendar.date(byAdding: .year, value: step, to: reportAnchorDate)
        }
        if let shifted {
            reportAnchorDate = shifted
        }
    }

    private func minutesLabel(_ value: Double?) -> String {
        guard let value else { return "-" }
        if value >= 120 {
            return String(format: "%.1f hr", value / 60)
        }
        return String(format: "%.0f min", value)
    }
}

private struct DoctorWeeklyStat: Identifiable {
    var id: String { doctor }
    let doctor: String
    let outgoing: Int
    let incoming: Int
    let open: Int
    let completed: Int
    let overdue: Int
    let needsReview: Int
    let lateReturns: Int
    let notes: [String]
}

private struct ExecutiveReportMailDraft: Identifiable {
    let id = UUID()
    let period: ExecutiveReportPeriod
    let anchorDate: Date
    let attachmentURL: URL
    let bccRecipients: [String]

    var subject: String {
        "\(period.rawValue) Executive Report - \(period.rangeLabel(anchorDate: anchorDate))"
    }

    var body: String {
        """
        Attached is the \(period.rawValue.lowercased()) executive report generated from Clinic Case Manager.

        Reporting range: \(period.rangeLabel(anchorDate: anchorDate))
        """
    }
}

private struct ExecutiveReportMailComposeView: UIViewControllerRepresentable {
    let draft: ExecutiveReportMailDraft
    let preferredFromAddress: String
    let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish)
    }

    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setBccRecipients(draft.bccRecipients)
        if preferredFromAddress.isLikelyEmail {
            controller.setPreferredSendingEmailAddress(preferredFromAddress)
        }
        controller.setSubject(draft.subject)
        controller.setMessageBody(draft.body, isHTML: false)
        if let data = try? Data(contentsOf: draft.attachmentURL) {
            controller.addAttachmentData(data, mimeType: "application/pdf", fileName: draft.attachmentURL.lastPathComponent)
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
            onFinish(result, error)
            controller.dismiss(animated: true)
        }
    }
}

private struct DailyLabReportMailComposeView: UIViewControllerRepresentable {
    let recipient: String
    let reportDate: Date
    let attachmentURL: URL
    let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish)
    }

    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setToRecipients([recipient])
        controller.setSubject("Daily Lab Status Report - \(reportDate.formatted(date: .abbreviated, time: .omitted))")
        controller.setMessageBody(
            "Attached is the daily lab status report generated from Clinic Case Manager.",
            isHTML: false
        )
        if let data = try? Data(contentsOf: attachmentURL) {
            controller.addAttachmentData(data, mimeType: "application/pdf", fileName: attachmentURL.lastPathComponent)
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
            onFinish(result, error)
            controller.dismiss(animated: true)
        }
    }
}

private struct CDLLateCaseFollowUpEditorSheet: View {
    @Environment(\.dismiss) private var dismiss

    let row: CDLCaseLog
    let defaultDate: Date
    let onSave: (_ responseSummary: String?, _ promisedReturnDate: Date?, _ followUpAfterDate: Date?) -> Void

    @State private var responseSummary: String
    @State private var hasPromisedReturnDate: Bool
    @State private var promisedReturnDate: Date
    @State private var hasFollowUpAfterDate: Bool
    @State private var followUpAfterDate: Date

    init(
        row: CDLCaseLog,
        defaultDate: Date,
        onSave: @escaping (_ responseSummary: String?, _ promisedReturnDate: Date?, _ followUpAfterDate: Date?) -> Void
    ) {
        self.row = row
        self.defaultDate = defaultDate
        self.onSave = onSave
        _responseSummary = State(initialValue: row.cdlFollowUpResponseSummary ?? "")
        _hasPromisedReturnDate = State(initialValue: row.cdlPromisedReturnDate != nil)
        _promisedReturnDate = State(initialValue: row.cdlPromisedReturnDate ?? row.requestedReturnDate ?? defaultDate)
        _hasFollowUpAfterDate = State(initialValue: row.cdlFollowUpAfterDate != nil)
        _followUpAfterDate = State(initialValue: row.cdlFollowUpAfterDate ?? row.cdlPromisedReturnDate ?? row.requestedReturnDate ?? defaultDate)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Case") {
                    LabeledContent("Case #", value: DoctorDailyReportService.caseNumber(row))
                    LabeledContent("Provider", value: row.provider)
                    LabeledContent("Patient", value: DoctorDailyReportService.patientInfo(row))
                    if let status = CDLLateCaseFollowUpService.followUpStatusLabel(for: row, asOf: defaultDate) {
                        LabeledContent("Current hold", value: status)
                    }
                }

                Section("CDL response") {
                    TextEditor(text: $responseSummary)
                        .frame(minHeight: 96)
                }

                Section("ETA") {
                    Toggle("CDL gave return ETA", isOn: $hasPromisedReturnDate)
                    if hasPromisedReturnDate {
                        DatePicker("Promised return", selection: $promisedReturnDate, displayedComponents: .date)
                    }
                    Toggle("Recheck on a later date", isOn: $hasFollowUpAfterDate)
                    if hasFollowUpAfterDate {
                        DatePicker("Recheck on/after", selection: $followUpAfterDate, displayedComponents: .date)
                    }
                }
            }
            .navigationTitle("CDL Response")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        onSave(
                            responseSummary,
                            hasPromisedReturnDate ? promisedReturnDate : nil,
                            hasFollowUpAfterDate ? followUpAfterDate : nil
                        )
                    }
                }
            }
        }
    }
}

private struct CDLLateCaseMailItem: Identifiable {
    let id: UUID
    let caseNumber: String
    let patientInfo: String
    let provider: String
    let sentAt: Date?
    let dueAt: Date?
    let status: String
    let lateBusinessDays: Int?
    let lastStatusRequestSentAt: Date?
    let promisedReturnDate: Date?
    let followUpStatus: String?
    let priorCdlResponse: String?
}

private struct CDLLateCaseMailDraft: Identifiable {
    let id: UUID = UUID()
    let reportDate: Date
    let toRecipients: [String]
    let ccRecipients: [String]
    let items: [CDLLateCaseMailItem]
    let auditActor: CaseLabAuditActor

    var subject: String {
        "CDL Late Cases Status Request - \(DoctorDailyReportService.dayLabel(reportDate, timeZone: DoctorDailyReportService.defaultTimeZone))"
    }

    var htmlBody: String {
        let reportDayLabel = DoctorDailyReportService.dayLabel(reportDate, timeZone: DoctorDailyReportService.defaultTimeZone)
        let rowsHtml = items.enumerated().map { index, item in
            let background = index.isMultiple(of: 2) ? "#ffffff" : "#ECF1F7"
            let late = item.lateBusinessDays ?? 0
            return """
            <tr style="background: \(background);">
              <td data-label="Case #">\(htmlEscaped(item.caseNumber))</td>
              <td data-label="Patient">\(htmlEscaped(item.patientInfo))</td>
              <td data-label="Doctor">\(htmlEscaped(item.provider))</td>
              <td data-label="Status">\(htmlEscaped(item.status))</td>
              <td data-label="Sent">\(htmlEscaped(dayLabel(item.sentAt)))</td>
              <td data-label="Due">\(htmlEscaped(dayLabel(item.dueAt)))</td>
              <td data-label="Last Asked">\(htmlEscaped(dayLabel(item.lastStatusRequestSentAt)))</td>
              <td data-label="Prior ETA">\(htmlEscaped(dayLabel(item.promisedReturnDate)))</td>
              <td data-label="Late">\(late > 0 ? "\(late) workday\(late == 1 ? "" : "s")" : "-")</td>
              <td data-label="Prior CDL Response">\(htmlEscaped(item.priorCdlResponse ?? item.followUpStatus ?? "-"))</td>
            </tr>
            """
        }.joined(separator: "\n")

        let summaryLine: String
        if items.isEmpty {
            summaryLine = "No late cases were found for this date."
        } else {
            summaryLine = "\(items.count) late case\(items.count == 1 ? "" : "s") listed below."
        }

        return """
        <html>
          <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <style>
              body { margin: 0; padding: 0; background: #F0F0F0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #1B1B1B; line-height: 1.45; }
              .container { max-width: 980px; margin: 0 auto; padding: 20px; }
              .header { background: #162E51; color: #ffffff; border-radius: 8px; padding: 20px; }
              .header h1 { margin: 0 0 8px 0; font-size: 24px; }
              .header p { margin: 4px 0; font-size: 14px; opacity: 0.92; }
              .panel { margin-top: 16px; background: #ffffff; border: 1px solid #DFE1E2; border-top: 4px solid #D54309; border-radius: 8px; padding: 14px; }
              .panel h3 { margin: 0; font-size: 18px; }
              .panel p { margin: 8px 0; font-size: 13px; color: #565C65; }
              table.data { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
              table.data th { text-align: left; background: #ECF1F7; border-bottom: 1px solid #DFE1E2; padding: 9px; }
              table.data td { border-bottom: 1px solid #DFE1E2; padding: 8px 9px; vertical-align: top; }
              .footer { margin-top: 16px; font-size: 12px; color: #565C65; }
              @media (max-width: 720px) {
                body { background: #F0F0F0; }
                .container { padding: 10px; }
                .header { border-radius: 10px; padding: 14px; }
                .header h1 { font-size: 20px; }
                .header p { font-size: 13px; }
                .panel { padding: 12px; border-radius: 10px; }
                table.data thead { display: none; }
                table.data, table.data tbody, table.data tr, table.data td { display: block; width: 100%; box-sizing: border-box; }
                table.data tr { border: 1px solid #DFE1E2; border-radius: 8px; margin-bottom: 10px; overflow: hidden; }
                table.data td { border: 0; border-bottom: 1px solid #DFE1E2; padding: 8px 10px; }
                table.data td:last-child { border-bottom: 0; }
                table.data td::before {
                  content: attr(data-label);
                  display: block;
                  margin-bottom: 2px;
                  font-size: 11px;
                  font-weight: 600;
                  letter-spacing: 0;
                  text-transform: uppercase;
                  color: #565C65;
                }
              }
            </style>
          </head>
          <body>
            <div class="container">
              <div class="header">
                <h1>CDL Late Cases Status Request</h1>
                <p><strong>As-of Date:</strong> \(htmlEscaped(reportDayLabel))</p>
              </div>

              <div class="panel">
                <h3>Request</h3>
                <p>Please research all late cases listed below and reply with each case's current status, ETA for return to our clinic, and the next date we should follow up if the case is still not back.</p>
                <p><strong>Summary:</strong> \(htmlEscaped(summaryLine))</p>
                <table class="data">
                  <thead>
                    <tr>
                      <th>Case #</th>
                      <th>Patient</th>
                      <th>Doctor</th>
                      <th>Status</th>
                      <th>Sent</th>
                      <th>Due</th>
                      <th>Last Asked</th>
                      <th>Prior ETA</th>
                      <th>Late</th>
                      <th>Prior CDL Response</th>
                    </tr>
                  </thead>
                  <tbody>
                    \(rowsHtml.isEmpty ? "<tr><td colspan=\"10\">No late cases found.</td></tr>" : rowsHtml)
                  </tbody>
                </table>
              </div>

              <div class="footer">
                <p>Generated by Clinic Case Manager.</p>
              </div>
            </div>
          </body>
        </html>
        """
    }

    private func dayLabel(_ value: Date?) -> String {
        guard let value else { return "-" }
        return DoctorDailyReportService.dayLabel(value, timeZone: DoctorDailyReportService.defaultTimeZone)
    }

    private func htmlEscaped(_ value: String) -> String {
        value
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "'", with: "&#39;")
    }
}

private struct CDLLateCaseRequestMailComposeView: UIViewControllerRepresentable {
    let draft: CDLLateCaseMailDraft
    let onFinish: (_ result: MFMailComposeResult, _ error: Error?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFinish: onFinish)
    }

    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let controller = MFMailComposeViewController()
        controller.mailComposeDelegate = context.coordinator
        controller.setToRecipients(draft.toRecipients)
        controller.setCcRecipients(draft.ccRecipients)
        controller.setSubject(draft.subject)
        controller.setMessageBody(draft.htmlBody, isHTML: true)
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
            onFinish(result, error)
            controller.dismiss(animated: true)
        }
    }
}

private struct ReportGroup<Content: View>: View {
    let title: String
    let symbol: String
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(title, systemImage: symbol)
                .font(.title3.weight(.bold))
                .foregroundStyle(.primary)
                .accessibilityAddTraits(.isHeader)
            VStack(alignment: .leading, spacing: 16) {
                content
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .reportCard()
        }
    }
}

private struct ReportMetric: View {
    let title: String
    let value: Int
    let symbol: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Image(systemName: symbol)
                .font(.title3.weight(.semibold))
                .foregroundStyle(tint)
                .frame(width: 38, height: 38)
                .background(tint.opacity(0.10), in: RoundedRectangle(cornerRadius: 11))
                .accessibilityHidden(true)
            Text(value, format: .number)
                .font(.largeTitle.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(.primary)
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(16)
        .reportCard()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue("\(value)")
    }
}

private struct ReportValueRow: View {
    let title: String
    let value: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(title).foregroundStyle(.secondary)
            Spacer(minLength: 8)
            Text(value)
                .fontWeight(.semibold)
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }
}

private struct ReportPrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 13)
            .foregroundStyle(.white)
            .background(Color(hex: 0x005EA2), in: RoundedRectangle(cornerRadius: 12))
            .opacity(isEnabled ? (configuration.isPressed ? 0.75 : 1) : 0.45)
    }
}

private extension View {
    func reportCard() -> some View {
        background(ClinicVAColor.card, in: RoundedRectangle(cornerRadius: 18))
            .overlay {
                RoundedRectangle(cornerRadius: 18)
                    .strokeBorder(ClinicVAColor.divider.opacity(0.65), lineWidth: 0.75)
            }
    }
}
