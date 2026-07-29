import Foundation
import SwiftData
import UIKit

enum ExecutiveReportPeriod: String, CaseIterable, Identifiable {
    case week = "Week"
    case month = "Month"
    case quarter = "Quarter"
    case year = "Year"

    var id: String { rawValue }

    func interval(anchorDate: Date, calendar: Calendar = .current) -> DateInterval {
        switch self {
        case .week:
            return calendar.dateInterval(of: .weekOfYear, for: anchorDate)
                ?? DateInterval(start: calendar.startOfDay(for: anchorDate), duration: 7 * 86400)
        case .month:
            return calendar.dateInterval(of: .month, for: anchorDate)
                ?? DateInterval(start: calendar.startOfDay(for: anchorDate), duration: 30 * 86400)
        case .quarter:
            let comps = calendar.dateComponents([.year, .month], from: anchorDate)
            let year = comps.year ?? calendar.component(.year, from: anchorDate)
            let month = comps.month ?? calendar.component(.month, from: anchorDate)
            let startMonth = ((month - 1) / 3) * 3 + 1
            let start = calendar.date(from: DateComponents(year: year, month: startMonth, day: 1))
                ?? calendar.startOfDay(for: anchorDate)
            let end = calendar.date(byAdding: .month, value: 3, to: start) ?? start.addingTimeInterval(90 * 86400)
            return DateInterval(start: start, end: end)
        case .year:
            return calendar.dateInterval(of: .year, for: anchorDate)
                ?? DateInterval(start: calendar.startOfDay(for: anchorDate), duration: 365 * 86400)
        }
    }

    func previousInterval(anchorDate: Date, calendar: Calendar = .current) -> DateInterval {
        let current = interval(anchorDate: anchorDate, calendar: calendar)
        switch self {
        case .week:
            let start = calendar.date(byAdding: .weekOfYear, value: -1, to: current.start) ?? current.start.addingTimeInterval(-7 * 86400)
            return DateInterval(start: start, end: current.start)
        case .month:
            let start = calendar.date(byAdding: .month, value: -1, to: current.start) ?? current.start.addingTimeInterval(-30 * 86400)
            return DateInterval(start: start, end: current.start)
        case .quarter:
            let start = calendar.date(byAdding: .month, value: -3, to: current.start) ?? current.start.addingTimeInterval(-90 * 86400)
            return DateInterval(start: start, end: current.start)
        case .year:
            let start = calendar.date(byAdding: .year, value: -1, to: current.start) ?? current.start.addingTimeInterval(-365 * 86400)
            return DateInterval(start: start, end: current.start)
        }
    }

    func rangeLabel(anchorDate: Date, calendar: Calendar = .current) -> String {
        let interval = interval(anchorDate: anchorDate, calendar: calendar)
        let endInclusive = calendar.date(byAdding: .day, value: -1, to: interval.end) ?? interval.end
        let startText = interval.start.formatted(date: .abbreviated, time: .omitted)
        let endText = endInclusive.formatted(date: .abbreviated, time: .omitted)
        return "\(startText) - \(endText)"
    }
}

enum ExecutiveReportPDFService {
    static func executiveBrief(rows: [CDLCaseLog], labRows: [LabWorkLog] = [], period: ExecutiveReportPeriod, anchorDate: Date) -> String {
        let calendar = Calendar.current
        let current = Snapshot(rows: rows, interval: period.interval(anchorDate: anchorDate, calendar: calendar))
        let previous = Snapshot(rows: rows, interval: period.previousInterval(anchorDate: anchorDate, calendar: calendar))
        let currentInterval = period.interval(anchorDate: anchorDate, calendar: calendar)
        let providerStats = buildProviderStats(from: current)
        let labSnapshot = LabSnapshot(rows: labRows, interval: currentInterval)
        let combinedSnapshot = CombinedOperationalSnapshot(cdlSnapshot: current, labSnapshot: labSnapshot)
        let highlights = buildHighlights(current: current, previous: previous, topProvider: providerStats.first)
        let actionItems = buildActionItems(current: current, previous: previous, period: period, labSnapshot: labSnapshot, combinedSnapshot: combinedSnapshot)

        var lines: [String] = []
        lines.append("\(period.rawValue) Executive Brief (\(period.rangeLabel(anchorDate: anchorDate)))")
        lines.append("")
        lines.append("Performance Highlights")
        for line in highlights {
            lines.append("- \(line)")
        }
        lines.append("- In-House Lab received \(labSnapshot.receivedCount) items and completed \(labSnapshot.completedCount), with \(labSnapshot.openQueueCount) still open.")
        lines.append("- Combined operations closed \(combinedSnapshot.totalCompleted) items and carry \(combinedSnapshot.totalOpenQueue) open work items.")
        lines.append("")
        lines.append("Recommended Actions")
        for action in actionItems {
            lines.append("- \(action)")
        }
        return lines.joined(separator: "\n")
    }

    static func export(rows: [CDLCaseLog], labRows: [LabWorkLog] = [], period: ExecutiveReportPeriod, anchorDate: Date) throws -> URL {
        let calendar = Calendar.current
        let interval = period.interval(anchorDate: anchorDate, calendar: calendar)
        let previousInterval = period.previousInterval(anchorDate: anchorDate, calendar: calendar)

        let current = Snapshot(rows: rows, interval: interval)
        let previous = Snapshot(rows: rows, interval: previousInterval)
        let providerStats = buildProviderStats(from: current)
        let labSnapshot = LabSnapshot(rows: labRows, interval: interval)
        let combinedSnapshot = CombinedOperationalSnapshot(cdlSnapshot: current, labSnapshot: labSnapshot)
        let providerRows = OperationalReportingService.buildProviderRows(cdlRows: rows, labRows: labRows, interval: interval)
        let cdlInAddendumRows = buildCDLInAddendumRows(rows: rows, interval: interval)
        let caseTypeStats = buildCaseTypeStats(from: current)
        let labTaskMix = OperationalReportingService.groupedCounts(
            labRows
                .filter { $0.receivedAt >= interval.start && $0.receivedAt < interval.end }
                .flatMap(\.taskLabels),
            limit: 10
        )
        let riskCases = buildRiskCases(from: current, labRows: labRows, interval: interval)
        let highlights = buildHighlights(current: current, previous: previous, topProvider: providerStats.first)
        let actionItems = buildActionItems(current: current, previous: previous, period: period, labSnapshot: labSnapshot, combinedSnapshot: combinedSnapshot)

        let filename = "Clinic-Executive-Report-\(period.rawValue)-\(timestampForFilename(Date())).pdf"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)

        let title = "Clinic Case Manager Executive Report"
        let subtitle = "\(period.rawValue) Report (\(period.rangeLabel(anchorDate: anchorDate)))"
        let generated = "Generated \(Date().formatted(date: .abbreviated, time: .shortened))"

        let pageRect = CGRect(x: 0, y: 0, width: 612, height: 792)
        let format = UIGraphicsPDFRendererFormat()
        format.documentInfo = [
            kCGPDFContextTitle as String: title,
            kCGPDFContextAuthor as String: "Clinic Case Manager",
            kCGPDFContextCreator as String: "Clinic Case Manager iOS App"
        ]

        let renderer = UIGraphicsPDFRenderer(bounds: pageRect, format: format)
        try renderer.writePDF(to: url) { context in
            let builder = PDFBuilder(
                context: context,
                pageRect: pageRect,
                title: title,
                subtitle: subtitle,
                generatedLine: generated
            )

            builder.start()

            let completionRate = ratio(current.completedCount, of: max(current.createdCount, 1))
            let previousCompletionRate = ratio(previous.completedCount, of: max(previous.createdCount, 1))
            let onTimeText = percentStringOrNA(current.onTimeRate, samples: current.onTimeSamples)
            let completionDelta = percentagePointDelta(current: completionRate, previous: previousCompletionRate)
            let createdDelta = percentDelta(current: current.createdCount, previous: previous.createdCount)
            let completedDelta = percentDelta(current: current.completedCount, previous: previous.completedCount)
            let receivedDelta = percentDelta(current: current.receivedCount, previous: previous.receivedCount)
            let lateReturnRate = ratio(current.lateReturnCount, of: max(current.onTimeSamples, 1))
            let digitalMix = ratio(current.digitalCreatedCount, of: max(current.createdCount, 1))

            builder.drawSectionTitle("CDL Operations Snapshot")
            builder.drawMetricCards([
                MetricCard(
                    title: "Cases Created",
                    value: "\(current.createdCount)",
                    subtitle: "\(createdDelta) vs prior \(period.rawValue.lowercased())"
                ),
                MetricCard(
                    title: "Cases Completed",
                    value: "\(current.completedCount)",
                    subtitle: "\(completedDelta) vs prior \(period.rawValue.lowercased())"
                ),
                MetricCard(
                    title: "Completion Rate",
                    value: percentString(completionRate),
                    subtitle: "\(completionDelta) vs prior period"
                ),
                MetricCard(
                    title: "Received from CDL",
                    value: "\(current.receivedCount)",
                    subtitle: "\(receivedDelta) vs prior \(period.rawValue.lowercased())"
                ),
                MetricCard(
                    title: "Open Backlog",
                    value: "\(current.openBacklogCount)",
                    subtitle: "\(current.overdueOpenCount) overdue at CDL"
                ),
                MetricCard(
                    title: "Needs Review",
                    value: "\(current.reviewOpenCount)",
                    subtitle: "Open cases flagged for quality"
                ),
                MetricCard(
                    title: "On-Time Returns",
                    value: onTimeText,
                    subtitle: "\(current.onTimeSamples) completed cases with return targets"
                ),
                MetricCard(
                    title: "Late Returns",
                    value: "\(current.lateReturnCount)",
                    subtitle: current.onTimeSamples == 0 ? "No timed return targets" : "\(percentString(lateReturnRate)) of timed returns"
                ),
                MetricCard(
                    title: "Avg Turnaround",
                    value: dayString(current.avgTurnaroundDays),
                    subtitle: "Sent-to-received/completed cycle"
                ),
                MetricCard(
                    title: "Digital Case Mix",
                    value: percentString(digitalMix),
                    subtitle: "\(current.digitalCreatedCount) digital cases in period"
                )
            ])

            builder.drawSectionTitle("In-House Lab Snapshot")
            builder.drawMetricCards([
                MetricCard(
                    title: "In-House Lab Items Received",
                    value: "\(labSnapshot.receivedCount)",
                    subtitle: "New in-house lab work logged in period"
                ),
                MetricCard(
                    title: "In-House Lab Items Completed",
                    value: "\(labSnapshot.completedCount)",
                    subtitle: "Closed in-house lab work"
                ),
                MetricCard(
                    title: "Open In-House Lab Queue",
                    value: "\(labSnapshot.openQueueCount)",
                    subtitle: "\(labSnapshot.overdueCount) overdue in-house lab items"
                ),
                MetricCard(
                    title: "Completion Rate",
                    value: percentString(labSnapshot.completionRate),
                    subtitle: "Completed vs received"
                ),
                MetricCard(
                    title: "Same-Day Completion",
                    value: percentString(labSnapshot.sameDayCompletionRate),
                    subtitle: "Share of completed in-house lab items"
                ),
                MetricCard(
                    title: "Avg In-House Lab Turnaround",
                    value: dayString(labSnapshot.avgBenchTurnaroundDays),
                    subtitle: "Received-to-completed cycle"
                ),
                MetricCard(
                    title: "Repair Volume",
                    value: "\(labSnapshot.repairVolume)",
                    subtitle: "Denture, partial, and add-tooth work"
                ),
                MetricCard(
                    title: "Scan / Send-Out",
                    value: "\(labSnapshot.scanSendOutVolume)",
                    subtitle: "Scan impression / send-out tasks"
                ),
                MetricCard(
                    title: "Custom Tray",
                    value: "\(labSnapshot.customTrayVolume)",
                    subtitle: "Custom tray work items"
                )
            ])

            if LabSettingsService.shared.combinedSectionsEnabled {
                builder.drawSectionTitle("Combined Operations Snapshot")
                builder.drawMetricCards([
                    MetricCard(
                        title: "Total Operational Work",
                        value: "\(combinedSnapshot.totalWorkItems)",
                        subtitle: "CDL created + in-house lab received"
                    ),
                    MetricCard(
                        title: "Total Completed",
                        value: "\(combinedSnapshot.totalCompleted)",
                        subtitle: "CDL completed + in-house lab completed"
                    ),
                    MetricCard(
                        title: "Total Open Queue",
                        value: "\(combinedSnapshot.totalOpenQueue)",
                        subtitle: "All open operational work"
                    ),
                    MetricCard(
                        title: "Total Overdue",
                        value: "\(combinedSnapshot.totalOverdue)",
                        subtitle: "CDL and in-house lab overdue items"
                    ),
                    MetricCard(
                        title: "Technician Throughput",
                        value: "\(combinedSnapshot.technicianThroughput)",
                        subtitle: "In-House Lab completions this period"
                    ),
                    MetricCard(
                        title: "Provider Request Volume",
                        value: "\(combinedSnapshot.providerRequestVolume)",
                        subtitle: "Doctors with recorded work"
                    )
                ])
            }

            builder.drawSectionTitle("Executive Highlights")
            builder.drawBullets(highlights)

            builder.drawSectionTitle("Leadership Actions")
            builder.drawBullets(actionItems)

            builder.drawSectionTitle("Provider Workload")
            if providerRows.isEmpty {
                builder.drawParagraph("No provider activity recorded in this period.")
            } else {
                builder.drawParagraph("CDL In counts cases whose Sent to CDL date falls inside this report period.")
                builder.drawParagraph("Patients counts distinct patients across CDL and in-house lab in this period. Rework counts remake/redo cases and is included in CDL In. A case entered more than once counts once.")
                let rows = providerRows.prefix(10).map { stat in
                    [
                        stat.doctorName,
                        "\(stat.patientsServed)",
                        "\(stat.cdlCreated)",
                        "\(stat.reworkCount)",
                        "\(stat.cdlCompleted)",
                        "\(stat.labReceived)",
                        "\(stat.labCompleted)",
                        "\(stat.openTotal)",
                        "\(stat.overdueTotal)"
                    ]
                }
                builder.drawTable(
                    headers: ["Doctor", "Patients", "CDL In", "Rework", "CDL Done", "Lab In", "Lab Done", "Open", "Overdue"],
                    rows: rows,
                    columnWidths: [96, 50, 46, 50, 52, 46, 52, 44, 54]
                )
            }

            builder.drawSectionTitle("Task Mix / Case Mix")
            if caseTypeStats.isEmpty {
                builder.drawParagraph("No completed cases with turnaround data in this period.")
            } else {
                let rows = caseTypeStats.prefix(10).map { stat in
                    [
                        stat.caseType,
                        "\(stat.count)",
                        String(format: "%.1f wd", stat.avgDays)
                    ]
                }
                builder.drawTable(
                    headers: ["CDL Case Type", "Completed", "Avg Turnaround"],
                    rows: rows,
                    columnWidths: [320, 100, 112]
                )
            }

            if labTaskMix.isEmpty {
                builder.drawParagraph("No in-house lab task activity recorded in this period.")
            } else {
                let rows = labTaskMix.map { item in
                    [item.name, "\(item.count)"]
                }
                builder.drawTable(
                    headers: ["In-House Lab Task", "Count"],
                    rows: rows,
                    columnWidths: [420, 112]
                )
            }

            builder.drawSectionTitle("Operational Risk Register")
            if riskCases.isEmpty {
                builder.drawParagraph("No overdue or needs-review open cases in this reporting window.")
            } else {
                let rows = riskCases.prefix(12).map { item in
                    [
                        item.sourceLabel,
                        item.referenceLabel,
                        item.doctorName,
                        item.riskLabel,
                        item.nextAction
                    ]
                }
                builder.drawTable(
                    headers: ["Source", "Item", "Doctor", "Risk", "Suggested Action"],
                    rows: rows,
                    columnWidths: [64, 142, 108, 90, 132]
                )
            }

            if !cdlInAddendumRows.isEmpty {
                builder.startNewPage()
                builder.drawSectionTitle("CDL In Addendum")
                builder.drawParagraph("These are the case-level source rows behind Provider Workload > CDL In. A case is counted here only when its Sent to CDL date falls inside this report period.")
                let rows = cdlInAddendumRows.map { item in
                    [
                        item.doctorName,
                        reportDateString(item.sentToCdlAt),
                        reportDateString(item.enteredAt),
                        item.caseNumber,
                        item.patientID,
                        item.caseType
                    ]
                }
                builder.drawTable(
                    headers: ["Doctor", "Sent to CDL", "Entered", "Case #", "Patient", "Case Type"],
                    rows: rows,
                    columnWidths: [92, 78, 70, 96, 100, 100]
                )
            }

            builder.drawFooter(
                "Prepared by Clinic Case Manager. This report contains operational metrics derived from CDL case logs and in-house lab work logs."
            )
        }

        return url
    }

    private static func timestampForFilename(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        return formatter.string(from: date)
    }

    private static func ratio(_ numerator: Int, of denominator: Int) -> Double {
        guard denominator > 0 else { return 0 }
        return Double(numerator) / Double(denominator)
    }

    private static func percentString(_ value: Double) -> String {
        String(format: "%.0f%%", value * 100)
    }

    private static func percentStringOrNA(_ value: Double, samples: Int) -> String {
        guard samples > 0 else { return "N/A" }
        return percentString(value)
    }

    private static func dayString(_ value: Double?) -> String {
        guard let value else { return "-" }
        return String(format: "%.1f wd", value)
    }

    private static func percentDelta(current: Int, previous: Int) -> String {
        if previous == 0 {
            return current == 0 ? "0%" : "New"
        }
        let change = (Double(current - previous) / Double(previous)) * 100
        if change >= 0 {
            return String(format: "+%.0f%%", change)
        }
        return String(format: "%.0f%%", change)
    }

    private static func percentagePointDelta(current: Double, previous: Double) -> String {
        let delta = (current - previous) * 100
        if delta >= 0 {
            return String(format: "+%.1f pp", delta)
        }
        return String(format: "%.1f pp", delta)
    }

    private static func buildProviderStats(from snapshot: Snapshot) -> [ProviderStat] {
        let createdByProvider = Dictionary(grouping: snapshot.createdRows) { normalizeProvider($0.provider) }
        let completedByProvider = Dictionary(grouping: snapshot.completedRows) { normalizeProvider($0.provider) }
        let openByProvider = Dictionary(grouping: snapshot.openRows) { normalizeProvider($0.provider) }

        let providers = Set(createdByProvider.keys)
            .union(completedByProvider.keys)
            .union(openByProvider.keys)

        return providers.map { provider in
            // Deduped so one case entered twice is not two units of production.
            let createdRows = DoctorProductionStatsService.dedupedProductionRows(createdByProvider[provider] ?? [])
            let completedRows = DoctorProductionStatsService.dedupedProductionRows(completedByProvider[provider] ?? [])
            let openRows = DoctorProductionStatsService.dedupedProductionRows(openByProvider[provider] ?? [])
            let overdue = openRows.filter {
                isOverdue(row: $0, referenceDate: snapshot.referenceDate, evaluationContext: snapshot.turnaroundContext)
            }.count
            let review = openRows.filter { needsReview($0) }.count
            return ProviderStat(
                provider: provider,
                patients: DoctorProductionStatsService.distinctPatientCount(cdlRows: createdRows),
                created: createdRows.count,
                rework: createdRows.filter(DoctorProductionStatsService.isReworkProduction).count,
                completed: completedRows.count,
                overdue: overdue,
                review: review
            )
        }
        .sorted { lhs, rhs in
            if lhs.created != rhs.created { return lhs.created > rhs.created }
            if lhs.completed != rhs.completed { return lhs.completed > rhs.completed }
            if lhs.review != rhs.review { return lhs.review > rhs.review }
            return lhs.provider < rhs.provider
        }
    }

    private static func buildCaseTypeStats(from snapshot: Snapshot) -> [CaseTypeStat] {
        let completed = snapshot.completedRows.compactMap { row -> (label: String, turnaroundDays: Double)? in
            guard let label = CDLCaseClassificationService.reportableCaseMixLabel(product: row.product, caseType: row.caseType),
                  let turnaroundDays = row.turnaroundDays else {
                return nil
            }
            return (label, turnaroundDays)
        }
        let grouped = Dictionary(grouping: completed) { $0.label }
        return grouped.compactMap { caseType, rows in
            let values = rows.map { $0.turnaroundDays }
            guard !values.isEmpty else { return nil }
            let avg = values.reduce(0, +) / Double(values.count)
            return CaseTypeStat(caseType: caseType, count: rows.count, avgDays: avg)
        }
        .sorted { lhs, rhs in
            if lhs.avgDays != rhs.avgDays { return lhs.avgDays > rhs.avgDays }
            return lhs.caseType < rhs.caseType
        }
    }

    private static func buildRiskCases(from snapshot: Snapshot, labRows: [LabWorkLog], interval: DateInterval) -> [RiskCase] {
        let cdlCases = snapshot.openRows
            .filter { isOverdue(row: $0, referenceDate: snapshot.referenceDate, evaluationContext: snapshot.turnaroundContext) || needsReview($0) }
            .sorted { lhs, rhs in
                let leftOverdue = isOverdue(row: lhs, referenceDate: snapshot.referenceDate, evaluationContext: snapshot.turnaroundContext)
                let rightOverdue = isOverdue(row: rhs, referenceDate: snapshot.referenceDate, evaluationContext: snapshot.turnaroundContext)
                if leftOverdue != rightOverdue { return leftOverdue && !rightOverdue }
                return lhs.date < rhs.date
            }
            .map { row in
                let overdue = isOverdue(row: row, referenceDate: snapshot.referenceDate, evaluationContext: snapshot.turnaroundContext)
                let review = needsReview(row)
                let riskLabel: String
                if overdue && review {
                    riskLabel = "Overdue + Review"
                } else if overdue {
                    riskLabel = "Overdue"
                } else {
                    riskLabel = "Needs review"
                }
                let action = overdue ? "Prioritize closeout with provider/CDL" : "Validate required case fields"
                return RiskCase(
                    sourceLabel: "CDL",
                    referenceLabel: trimmedCaseLabel(for: row),
                    doctorName: normalizeProvider(row.provider),
                    riskLabel: riskLabel,
                    nextAction: action
                )
            }

        let labCases = labRows
            .filter { !$0.isArchived && $0.receivedAt < interval.end && ($0.isOverdue(referenceDate: snapshot.referenceDate) || $0.status == .onHold) }
            .sorted { lhs, rhs in
                if lhs.isOverdue(referenceDate: snapshot.referenceDate) != rhs.isOverdue(referenceDate: snapshot.referenceDate) {
                    return lhs.isOverdue(referenceDate: snapshot.referenceDate) && !rhs.isOverdue(referenceDate: snapshot.referenceDate)
                }
                return lhs.receivedAt < rhs.receivedAt
            }
            .map { row in
                let riskLabel = row.isOverdue(referenceDate: snapshot.referenceDate) ? "Overdue" : "On hold"
                let action = row.status == .sentOut
                    ? "Confirm send-out status and linked CDL case number"
                    : "Review technician queue and close or escalate"
                return RiskCase(
                    sourceLabel: "In-House Lab",
                    referenceLabel: row.linkedCDLCaseNumber ?? row.patientDisplayKey,
                    doctorName: normalizeProvider(row.doctorName),
                    riskLabel: riskLabel,
                    nextAction: action
                )
            }

        return cdlCases + labCases
    }

    static func buildCDLInAddendumRows(rows: [CDLCaseLog], interval: DateInterval) -> [CDLInAddendumRow] {
        rows.compactMap { row in
            guard let sentToCdlAt = row.sentToCdlAt, sentToCdlAt >= interval.start, sentToCdlAt < interval.end else {
                return nil
            }

            return CDLInAddendumRow(
                doctorName: normalizeProvider(row.provider),
                sentToCdlAt: sentToCdlAt,
                enteredAt: row.date,
                caseNumber: trimmedCaseLabel(for: row),
                patientID: reportDisplayValue(row.patientId, fallback: "Unknown Patient"),
                caseType: CDLCaseClassificationService.reportableCaseMixLabel(product: row.product, caseType: row.caseType)
                    ?? "Unspecified"
            )
        }
        .sorted { lhs, rhs in
            if lhs.doctorName != rhs.doctorName { return lhs.doctorName < rhs.doctorName }
            if lhs.sentToCdlAt != rhs.sentToCdlAt { return lhs.sentToCdlAt < rhs.sentToCdlAt }
            return lhs.caseNumber < rhs.caseNumber
        }
    }

    private static func buildHighlights(current: Snapshot, previous: Snapshot, topProvider: ProviderStat?) -> [String] {
        var lines: [String] = []
        let completionRate = ratio(current.completedCount, of: max(current.createdCount, 1))
        let previousCompletionRate = ratio(previous.completedCount, of: max(previous.createdCount, 1))
        let digitalMix = ratio(current.digitalCreatedCount, of: max(current.createdCount, 1))

        lines.append("Created \(current.createdCount) cases and completed \(current.completedCount), with a completion rate of \(percentString(completionRate)) (\(percentagePointDelta(current: completionRate, previous: previousCompletionRate)) vs prior period).")
        lines.append("Those created cases cover \(current.distinctPatientCount) distinct patient\(current.distinctPatientCount == 1 ? "" : "s") and include \(current.reworkCreatedCount) remake/redo case\(current.reworkCreatedCount == 1 ? "" : "s").")
        lines.append("Open backlog stands at \(current.openBacklogCount), including \(current.overdueOpenCount) overdue at CDL and \(current.reviewOpenCount) flagged for quality review.")
        lines.append("Received \(current.receivedCount) cases from CDL in the period; on-time return rate is \(percentStringOrNA(current.onTimeRate, samples: current.onTimeSamples)) across \(current.onTimeSamples) completed cases with requested return targets.")
        if current.onTimeSamples > 0 {
            lines.append("Late returns totaled \(current.lateReturnCount) cases (\(percentString(ratio(current.lateReturnCount, of: max(current.onTimeSamples, 1)))) of timed returns).")
        }
        lines.append("Digital workflow mix is \(percentString(digitalMix)) (\(current.digitalCreatedCount) of \(current.createdCount) created cases).")
        if let topProvider {
            lines.append("Top volume provider: \(topProvider.provider) (\(topProvider.patients) patients, \(topProvider.created) created, \(topProvider.rework) rework, \(topProvider.completed) completed).")
        } else {
            lines.append("No provider activity was recorded in this reporting window.")
        }
        if let avg = current.avgTurnaroundDays {
            lines.append(String(format: "Average turnaround is %.1f workdays for completed cases in this period.", avg))
        }
        return lines
    }

    private static func buildActionItems(
        current: Snapshot,
        previous: Snapshot,
        period: ExecutiveReportPeriod,
        labSnapshot: LabSnapshot,
        combinedSnapshot: CombinedOperationalSnapshot
    ) -> [String] {
        var lines: [String] = []
        let completionRate = ratio(current.completedCount, of: max(current.createdCount, 1))
        let previousCompletionRate = ratio(previous.completedCount, of: max(previous.createdCount, 1))

        if current.overdueOpenCount > 0 {
            lines.append("Escalate and close \(current.overdueOpenCount) overdue at-CDL cases within 48 hours.")
        }
        if current.reviewOpenCount > 0 {
            lines.append("Assign owners for \(current.reviewOpenCount) open quality-review cases and clear required data fields.")
        }
        if current.onTimeSamples > 0 && current.onTimeRate < 0.85 {
            lines.append("On-time return performance is \(percentString(current.onTimeRate)); validate requested-return dates and in-house lab handoff timing.")
        }
        if completionRate + 0.03 < previousCompletionRate {
            lines.append("Completion rate declined \(percentagePointDelta(current: completionRate, previous: previousCompletionRate)); schedule extra closeout capacity for next \(period.rawValue.lowercased()).")
        }
        if current.createdCount > current.completedCount {
            lines.append("Intake exceeded closures by \(current.createdCount - current.completedCount) cases this period; rebalance work queues next cycle.")
        }
        if labSnapshot.overdueCount > 0 {
            lines.append("Clear \(labSnapshot.overdueCount) overdue in-house lab item\(labSnapshot.overdueCount == 1 ? "" : "s") and review due-date discipline.")
        }
        if combinedSnapshot.totalOpenQueue > max(0, combinedSnapshot.totalCompleted) {
            lines.append("Combined open work exceeds completed work; rebalance staffing across CDL follow-up and in-house lab work.")
        }
        if lines.isEmpty {
            lines.append("Operational indicators are stable. Maintain cadence and continue weekly quality-review sweeps.")
        }
        return lines
    }

    private static func normalizeProvider(_ value: String) -> String {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "Unknown Provider" : trimmed
    }

    private static func dateInInterval(_ date: Date?, _ interval: DateInterval) -> Bool {
        guard let date else { return false }
        return date >= interval.start && date < interval.end
    }

    private static func reportDateString(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateStyle = .medium
        formatter.timeStyle = .none
        return formatter.string(from: date)
    }

    private static func reportDisplayValue(_ value: String?, fallback: String) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? fallback : trimmed
    }

    fileprivate static func needsReview(_ row: CDLCaseLog) -> Bool {
        row.needsReview || !CDLCaseQualityService.issues(for: row).isEmpty
    }

    static func isOverdue(row: CDLCaseLog, referenceDate: Date, comparisonRows: [CDLCaseLog] = []) -> Bool {
        CDLTurnaroundPolicyService.shared.isOverdueAtCDL(
            row,
            asOf: referenceDate,
            calendar: Calendar.current,
            comparisonRows: comparisonRows
        )
    }

    fileprivate static func isOverdue(
        row: CDLCaseLog,
        referenceDate: Date,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> Bool {
        CDLTurnaroundPolicyService.shared.isOverdueAtCDL(
            row,
            asOf: referenceDate,
            calendar: Calendar.current,
            evaluationContext: evaluationContext
        )
    }

    private static func trimmedCaseLabel(for row: CDLCaseLog) -> String {
        let doc = (row.docCaseId ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !doc.isEmpty { return doc }
        let patient = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines)
        return patient.isEmpty ? "Unknown Case" : patient
    }
}

private struct Snapshot {
    let interval: DateInterval
    let referenceDate: Date
    let createdRows: [CDLCaseLog]
    let completedRows: [CDLCaseLog]
    let openRows: [CDLCaseLog]
    let createdCount: Int
    let completedCount: Int
    let distinctPatientCount: Int
    let reworkCreatedCount: Int
    let openBacklogCount: Int
    let overdueOpenCount: Int
    let reviewOpenCount: Int
    let rushCount: Int
    let receivedCount: Int
    let lateReturnCount: Int
    let digitalCreatedCount: Int
    let onTimeRate: Double
    let onTimeSamples: Int
    let avgTurnaroundDays: Double?
    let rows: [CDLCaseLog]
    let turnaroundContext: CDLTurnaroundPolicyEvaluationContext

    init(rows: [CDLCaseLog], interval: DateInterval) {
        self.rows = rows
        let turnaroundContext = CDLTurnaroundPolicyService.shared.evaluationContext(comparisonRows: rows)
        self.turnaroundContext = turnaroundContext
        let referenceDate = min(Date(), interval.end)
        // Deduped here so every downstream count - totals, provider stats,
        // highlights - shares one definition of a case.
        let createdRows = DoctorProductionStatsService.dedupedProductionRows(
            rows.filter { $0.date >= interval.start && $0.date < interval.end }
        )
        let completedRows = DoctorProductionStatsService.dedupedProductionRows(
            rows.filter {
                guard let completedAt = $0.completedAt else { return false }
                return completedAt >= interval.start && completedAt < interval.end
            }
        )
        let openRows = DoctorProductionStatsService.dedupedProductionRows(
            rows.filter {
                $0.status.lowercased() != "completed"
                    && $0.date < interval.end
            }
        )

        let createdCount = createdRows.count
        let completedCount = completedRows.count
        let distinctPatientCount = DoctorProductionStatsService.distinctPatientCount(cdlRows: createdRows)
        let reworkCreatedCount = createdRows.filter(DoctorProductionStatsService.isReworkProduction).count
        let openBacklogCount = openRows.count
        let overdueOpenCount = openRows.filter {
            ExecutiveReportPDFService.isOverdue(row: $0, referenceDate: referenceDate, evaluationContext: turnaroundContext)
        }.count
        let reviewOpenCount = openRows.filter { ExecutiveReportPDFService.needsReview($0) }.count
        let rushCount = createdRows.filter { $0.priority.lowercased() == "rush" }.count
        let receivedCount = rows.filter {
            guard let received = $0.receivedFromCdlAt else { return false }
            return received >= interval.start && received < interval.end
        }.count
        let digitalCreatedCount = createdRows.filter { row in
            if row.digitalCase == true { return true }
            return row.deliveryMode?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "digital"
        }.count

        let onTimeChecks: [Bool] = completedRows.compactMap { row in
            guard let requested = row.requestedReturnDate else { return nil }
            let dueBusinessDay = BusinessDayCalendar.nextBusinessDay(onOrAfter: requested, calendar: Calendar.current)
            if let received = row.receivedFromCdlAt {
                return Calendar.current.startOfDay(for: received) <= dueBusinessDay
            }
            if let completed = row.completedAt {
                return Calendar.current.startOfDay(for: completed) <= dueBusinessDay
            }
            return nil
        }
        let lateReturnCount = onTimeChecks.filter { !$0 }.count
        let onTimeSamples = onTimeChecks.count
        let onTimeRate: Double
        if onTimeChecks.isEmpty {
            onTimeRate = 0
        } else {
            onTimeRate = Double(onTimeChecks.filter { $0 }.count) / Double(onTimeChecks.count)
        }

        let turnarounds = completedRows.compactMap(\.turnaroundDays)
        let avgTurnaroundDays: Double?
        if turnarounds.isEmpty {
            avgTurnaroundDays = nil
        } else {
            avgTurnaroundDays = turnarounds.reduce(0, +) / Double(turnarounds.count)
        }

        self.interval = interval
        self.referenceDate = referenceDate
        self.createdRows = createdRows
        self.completedRows = completedRows
        self.openRows = openRows
        self.createdCount = createdCount
        self.completedCount = completedCount
        self.distinctPatientCount = distinctPatientCount
        self.reworkCreatedCount = reworkCreatedCount
        self.openBacklogCount = openBacklogCount
        self.overdueOpenCount = overdueOpenCount
        self.reviewOpenCount = reviewOpenCount
        self.rushCount = rushCount
        self.receivedCount = receivedCount
        self.lateReturnCount = lateReturnCount
        self.digitalCreatedCount = digitalCreatedCount
        self.onTimeRate = onTimeRate
        self.onTimeSamples = onTimeSamples
        self.avgTurnaroundDays = avgTurnaroundDays
    }
}

private struct LabSnapshot {
    let interval: DateInterval
    let receivedRows: [LabWorkLog]
    let completedRows: [LabWorkLog]
    let openRows: [LabWorkLog]
    let receivedCount: Int
    let completedCount: Int
    let openQueueCount: Int
    let overdueCount: Int
    let completionRate: Double
    let sameDayCompletionRate: Double
    let avgBenchTurnaroundDays: Double?
    let repairVolume: Int
    let scanSendOutVolume: Int
    let customTrayVolume: Int

    init(rows: [LabWorkLog], interval: DateInterval) {
        let activeRows = rows.filter { !$0.isArchived }
        let receivedRows = activeRows.filter { $0.receivedAt >= interval.start && $0.receivedAt < interval.end }
        let completedRows = activeRows.filter {
            guard let completedAt = $0.completedAt else { return false }
            return completedAt >= interval.start && completedAt < interval.end
        }
        let openRows = activeRows.filter { $0.isOpen && $0.receivedAt < interval.end }

        let turnarounds = completedRows.compactMap(\.turnaroundBusinessDays)
        let avgBenchTurnaroundDays: Double?
        if turnarounds.isEmpty {
            avgBenchTurnaroundDays = nil
        } else {
            avgBenchTurnaroundDays = turnarounds.reduce(0, +) / Double(turnarounds.count)
        }

        let completionRate = receivedRows.isEmpty ? 0 : Double(completedRows.count) / Double(receivedRows.count)
        let sameDayCompletionRate = completedRows.isEmpty ? 0 : Double(completedRows.filter(\.sameDayCompletion).count) / Double(completedRows.count)

        self.interval = interval
        self.receivedRows = receivedRows
        self.completedRows = completedRows
        self.openRows = openRows
        self.receivedCount = receivedRows.count
        self.completedCount = completedRows.count
        self.openQueueCount = openRows.count
        self.overdueCount = openRows.filter { $0.isOverdue(referenceDate: min(Date(), interval.end)) }.count
        self.completionRate = completionRate
        self.sameDayCompletionRate = sameDayCompletionRate
        self.avgBenchTurnaroundDays = avgBenchTurnaroundDays
        self.repairVolume = receivedRows.filter {
            let tasks = Set($0.taskTypes)
            return tasks.contains(.dentureRepair) || tasks.contains(.partialRepair) || tasks.contains(.addTooth)
        }.count
        self.scanSendOutVolume = receivedRows.filter { $0.taskTypes.contains(.scanImpressionSendOut) }.count
        self.customTrayVolume = receivedRows.filter { $0.taskTypes.contains(.customTray) }.count
    }
}

private struct CombinedOperationalSnapshot {
    let totalWorkItems: Int
    let totalCompleted: Int
    let totalOpenQueue: Int
    let totalOverdue: Int
    let technicianThroughput: Int
    let providerRequestVolume: Int

    init(cdlSnapshot: Snapshot, labSnapshot: LabSnapshot) {
        totalWorkItems = cdlSnapshot.createdCount + labSnapshot.receivedCount
        totalCompleted = cdlSnapshot.completedCount + labSnapshot.completedCount
        totalOpenQueue = cdlSnapshot.openBacklogCount + labSnapshot.openQueueCount
        totalOverdue = cdlSnapshot.overdueOpenCount + labSnapshot.overdueCount
        technicianThroughput = labSnapshot.completedCount

        let cdlDoctors = Set(cdlSnapshot.createdRows.map(\.provider))
        let labDoctors = Set(labSnapshot.receivedRows.map(\.doctorName))
        providerRequestVolume = cdlDoctors.union(labDoctors).count
    }
}

private struct ProviderStat {
    let provider: String
    let patients: Int
    let created: Int
    let rework: Int
    let completed: Int
    let overdue: Int
    let review: Int
}

private struct CaseTypeStat {
    let caseType: String
    let count: Int
    let avgDays: Double
}

private struct RiskCase {
    let sourceLabel: String
    let referenceLabel: String
    let doctorName: String
    let riskLabel: String
    let nextAction: String
}

struct CDLInAddendumRow: Equatable {
    let doctorName: String
    let sentToCdlAt: Date
    let enteredAt: Date
    let caseNumber: String
    let patientID: String
    let caseType: String
}

private struct MetricCard {
    let title: String
    let value: String
    let subtitle: String
}

private final class PDFBuilder {
    private let context: UIGraphicsPDFRendererContext
    private let pageRect: CGRect
    private let title: String
    private let subtitle: String
    private let generatedLine: String

    private let margin: CGFloat = 38
    private var cursorY: CGFloat = 0

    init(context: UIGraphicsPDFRendererContext, pageRect: CGRect, title: String, subtitle: String, generatedLine: String) {
        self.context = context
        self.pageRect = pageRect
        self.title = title
        self.subtitle = subtitle
        self.generatedLine = generatedLine
    }

    func start() {
        beginPage()
    }

    func startNewPage() {
        beginPage()
    }

    func drawSectionTitle(_ text: String) {
        ensureSpace(30)
        let attrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 16, weight: .semibold),
            .foregroundColor: ClinicVAColor.uiText
        ]
        (text as NSString).draw(
            in: CGRect(x: margin, y: cursorY, width: contentWidth, height: 24),
            withAttributes: attrs
        )
        cursorY += 26
    }

    func drawParagraph(_ text: String) {
        let font = UIFont.systemFont(ofSize: 11)
        let attrs: [NSAttributedString.Key: Any] = [
            .font: font,
            .foregroundColor: ClinicVAColor.uiSecondaryText
        ]
        let height = textHeight(text, font: font, width: contentWidth)
        ensureSpace(height + 8)
        (text as NSString).draw(
            in: CGRect(x: margin, y: cursorY, width: contentWidth, height: height),
            withAttributes: attrs
        )
        cursorY += height + 10
    }

    func drawMetricCards(_ cards: [MetricCard]) {
        let columns = 2
        let spacing: CGFloat = 10
        let cardHeight: CGFloat = 86
        let cardWidth = (contentWidth - spacing) / CGFloat(columns)
        let rows = Int(ceil(Double(cards.count) / Double(columns)))
        ensureSpace(CGFloat(rows) * (cardHeight + spacing))

        for (index, card) in cards.enumerated() {
            let row = index / columns
            let col = index % columns
            let x = margin + CGFloat(col) * (cardWidth + spacing)
            let y = cursorY + CGFloat(row) * (cardHeight + spacing)
            drawCard(card, rect: CGRect(x: x, y: y, width: cardWidth, height: cardHeight))
        }

        cursorY += CGFloat(rows) * (cardHeight + spacing) + 2
    }

    func drawBullets(_ bullets: [String]) {
        let bulletIndent: CGFloat = 12
        let font = UIFont.systemFont(ofSize: 11)
        let attrs: [NSAttributedString.Key: Any] = [
            .font: font,
            .foregroundColor: ClinicVAColor.uiText
        ]

        for bullet in bullets {
            let line = "• \(bullet)"
            let height = textHeight(line, font: font, width: contentWidth - bulletIndent)
            ensureSpace(height + 6)
            (line as NSString).draw(
                in: CGRect(x: margin, y: cursorY, width: contentWidth - bulletIndent, height: height),
                withAttributes: attrs
            )
            cursorY += height + 6
        }
        cursorY += 2
    }

    func drawTable(headers: [String], rows: [[String]], columnWidths: [CGFloat]) {
        guard !headers.isEmpty else { return }
        guard headers.count == columnWidths.count else { return }

        let headerFont = UIFont.systemFont(ofSize: 10, weight: .semibold)
        let rowFont = UIFont.systemFont(ofSize: 10)
        let rowHeight: CGFloat = 24
        let headerHeight: CGFloat = 26

        func drawHeader() {
            ensureSpace(headerHeight + rowHeight)
            let cg = context.cgContext
            let headerRect = CGRect(x: margin, y: cursorY, width: contentWidth, height: headerHeight)
            cg.saveGState()
            cg.setFillColor(ClinicVAColor.uiNavy.withAlphaComponent(0.12).cgColor)
            cg.fill(headerRect)
            cg.restoreGState()

            var x = margin
            for (idx, header) in headers.enumerated() {
                let width = columnWidths[idx]
                (header as NSString).draw(
                    in: CGRect(x: x + 6, y: cursorY + 7, width: width - 10, height: headerHeight - 8),
                    withAttributes: [
                        .font: headerFont,
                        .foregroundColor: ClinicVAColor.uiText
                    ]
                )
                x += width
            }
            cursorY += headerHeight
        }

        drawHeader()
        let cg = context.cgContext
        for row in rows {
            if row.count != headers.count { continue }
            ensureSpace(rowHeight)
            if cursorY + rowHeight > pageRect.height - margin {
                beginPage()
                drawHeader()
            }

            cg.saveGState()
            cg.setStrokeColor(ClinicVAColor.uiDivider.cgColor)
            cg.setLineWidth(0.6)
            cg.move(to: CGPoint(x: margin, y: cursorY + rowHeight))
            cg.addLine(to: CGPoint(x: margin + contentWidth, y: cursorY + rowHeight))
            cg.strokePath()
            cg.restoreGState()

            var x = margin
            for (idx, cellValue) in row.enumerated() {
                let width = columnWidths[idx]
                let clipped = clippedText(cellValue, max: idx == row.count - 1 ? 36 : 28)
                (clipped as NSString).draw(
                    in: CGRect(x: x + 6, y: cursorY + 6, width: width - 10, height: rowHeight - 8),
                    withAttributes: [
                        .font: rowFont,
                        .foregroundColor: ClinicVAColor.uiText
                    ]
                )
                x += width
            }
            cursorY += rowHeight
        }

        cursorY += 12
    }

    func drawFooter(_ text: String) {
        ensureSpace(30)
        let font = UIFont.systemFont(ofSize: 9)
        let attrs: [NSAttributedString.Key: Any] = [
            .font: font,
            .foregroundColor: ClinicVAColor.uiSecondaryText
        ]
        let height = textHeight(text, font: font, width: contentWidth)
        (text as NSString).draw(
            in: CGRect(x: margin, y: pageRect.height - margin - max(18, height), width: contentWidth, height: max(18, height)),
            withAttributes: attrs
        )
    }

    private var contentWidth: CGFloat {
        pageRect.width - (margin * 2)
    }

    private func beginPage() {
        context.beginPage()
        cursorY = margin
        drawHeader()
    }

    private func drawHeader() {
        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 20, weight: .bold),
            .foregroundColor: ClinicVAColor.uiText
        ]
        let subtitleAttrs: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 11, weight: .regular),
            .foregroundColor: ClinicVAColor.uiSecondaryText
        ]

        (title as NSString).draw(
            in: CGRect(x: margin, y: cursorY, width: contentWidth, height: 28),
            withAttributes: titleAttrs
        )
        (subtitle as NSString).draw(
            in: CGRect(x: margin, y: cursorY + 24, width: contentWidth, height: 18),
            withAttributes: subtitleAttrs
        )
        (generatedLine as NSString).draw(
            in: CGRect(x: margin, y: cursorY + 40, width: contentWidth, height: 16),
            withAttributes: subtitleAttrs
        )

        let cg = context.cgContext
        cg.saveGState()
        cg.setFillColor(ClinicVAColor.uiNavy.cgColor)
        cg.fill(CGRect(x: margin, y: cursorY + 60, width: contentWidth, height: 2))
        cg.restoreGState()

        cursorY += 72
    }

    private func ensureSpace(_ needed: CGFloat) {
        if cursorY + needed > pageRect.height - margin {
            beginPage()
        }
    }

    private func drawCard(_ card: MetricCard, rect: CGRect) {
        let cg = context.cgContext
        cg.saveGState()
        let path = UIBezierPath(roundedRect: rect, cornerRadius: 8)
        ClinicVAColor.uiPrimaryBlue.withAlphaComponent(0.10).setFill()
        path.fill()
        cg.restoreGState()

        (card.title as NSString).draw(
            in: CGRect(x: rect.minX + 10, y: rect.minY + 10, width: rect.width - 16, height: 16),
            withAttributes: [
                .font: UIFont.systemFont(ofSize: 10, weight: .semibold),
                .foregroundColor: ClinicVAColor.uiSecondaryText
            ]
        )
        (card.value as NSString).draw(
            in: CGRect(x: rect.minX + 10, y: rect.minY + 26, width: rect.width - 16, height: 26),
            withAttributes: [
                .font: UIFont.systemFont(ofSize: 22, weight: .bold),
                .foregroundColor: ClinicVAColor.uiText
            ]
        )
        (card.subtitle as NSString).draw(
            in: CGRect(x: rect.minX + 10, y: rect.minY + 54, width: rect.width - 16, height: 24),
            withAttributes: [
                .font: UIFont.systemFont(ofSize: 9),
                .foregroundColor: ClinicVAColor.uiSecondaryText
            ]
        )
    }

    private func textHeight(_ text: String, font: UIFont, width: CGFloat) -> CGFloat {
        let rect = (text as NSString).boundingRect(
            with: CGSize(width: width, height: .greatestFiniteMagnitude),
            options: [.usesLineFragmentOrigin, .usesFontLeading],
            attributes: [.font: font],
            context: nil
        )
        return ceil(rect.height)
    }

    private func clippedText(_ text: String, max: Int) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count > max else { return trimmed }
        return String(trimmed.prefix(max - 1)) + "…"
    }
}
