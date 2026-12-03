import Foundation
import UIKit

enum DailyLabReportPDFService {
    static func export(rows: [CDLCaseLog], day: Date) throws -> URL {
        let calendar = Calendar.current
        let dayStart = calendar.startOfDay(for: day)
        let dayEnd = calendar.date(byAdding: .day, value: 1, to: dayStart) ?? dayStart.addingTimeInterval(86400)
        let asOf = min(Date(), dayEnd)

        let stillOut = rows
            .filter { isStillOutAtCDL($0, asOf: asOf) }
            .sorted { lhs, rhs in
                sortDate(lhs.requestedReturnDate, fallback: .distantFuture) < sortDate(rhs.requestedReturnDate, fallback: .distantFuture)
            }

        let returnedToday = rows
            .filter { isInDay($0.receivedFromCdlAt, dayStart: dayStart, dayEnd: dayEnd) }
            .sorted { lhs, rhs in
                sortDate(lhs.receivedFromCdlAt, fallback: .distantPast) > sortDate(rhs.receivedFromCdlAt, fallback: .distantPast)
            }

        let sentToday = rows
            .filter { isInDay($0.sentToCdlAt, dayStart: dayStart, dayEnd: dayEnd) }
            .sorted { lhs, rhs in
                sortDate(lhs.sentToCdlAt, fallback: .distantPast) > sortDate(rhs.sentToCdlAt, fallback: .distantPast)
            }

        let lines = buildLines(
            dayStart: dayStart,
            asOf: asOf,
            allRows: rows,
            stillOut: stillOut,
            returnedToday: returnedToday,
            sentToday: sentToday
        )

        let filename = "Clinic-Daily-Lab-Status-\(timestampForFilename(dayStart)).pdf"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        let pageRect = CGRect(x: 0, y: 0, width: 612, height: 792)
        let format = UIGraphicsPDFRendererFormat()
        format.documentInfo = [
            kCGPDFContextTitle as String: "Daily Lab Status",
            kCGPDFContextAuthor as String: "Clinic Case Manager",
            kCGPDFContextCreator as String: "Clinic Case Manager iOS App"
        ]

        let renderer = UIGraphicsPDFRenderer(bounds: pageRect, format: format)
        try renderer.writePDF(to: url) { context in
            drawDocument(
                lines: lines,
                dayLabel: dayLabel(dayStart),
                generatedLabel: generatedLabel(),
                context: context,
                pageRect: pageRect
            )
        }
        return url
    }

    private static func buildLines(
        dayStart: Date,
        asOf: Date,
        allRows: [CDLCaseLog],
        stillOut: [CDLCaseLog],
        returnedToday: [CDLCaseLog],
        sentToday: [CDLCaseLog]
    ) -> [String] {
        var lines: [String] = []
        lines.append("Summary: Out at CDL \(stillOut.count) | Returned today \(returnedToday.count) | Sent today \(sentToday.count)")
        lines.append("")
        lines.append(contentsOf: stillOutLines(stillOut, asOf: asOf, allRows: allRows))
        lines.append("")
        lines.append(contentsOf: returnedTodayLines(returnedToday))
        lines.append("")
        lines.append(contentsOf: sentTodayLines(sentToday))
        lines.append("")
        lines.append("Printed report for lab use. Keep at front desk or in the back lab binder.")
        lines.append("Date: \(dayLabel(dayStart))")
        return lines
    }

    private static func stillOutLines(_ rows: [CDLCaseLog], asOf: Date, allRows: [CDLCaseLog]) -> [String] {
        // Keep line width conservative so printers with tight non-printable margins do not clip the right edge.
        let widths = [11, 12, 12, 10, 10, 7, 8]
        var lines: [String] = []
        lines.append("STILL OUT AT CDL (as of \(timeLabel(asOf)))")
        lines.append(tableLine(["Case #", "Patient", "Doctor", "Sent", "Due", "DaysOut", "Status"], widths: widths))
        lines.append(tableDivider(widths: widths))

        if rows.isEmpty {
            lines.append("No cases currently out at CDL.")
            return lines
        }

        let turnaroundContext = CDLTurnaroundPolicyService.shared.evaluationContext(comparisonRows: allRows)
        for row in rows {
            lines.append(tableLine([
                caseDisplay(row),
                cleanText(row.patientId),
                cleanText(row.provider),
                dayOrDash(row.sentToCdlAt),
                dayOrDash(row.requestedReturnDate),
                daysOutText(row, asOf: asOf),
                outstandingStatusLabel(row, asOf: asOf, evaluationContext: turnaroundContext)
            ], widths: widths))
        }
        return lines
    }

    private static func returnedTodayLines(_ rows: [CDLCaseLog]) -> [String] {
        let widths = [11, 12, 12, 10, 10, 9]
        var lines: [String] = []
        lines.append("RETURNED TODAY")
        lines.append(tableLine(["Case #", "Patient", "Doctor", "Returned", "Sent", "Status"], widths: widths))
        lines.append(tableDivider(widths: widths))

        if rows.isEmpty {
            lines.append("No cases were marked returned today.")
            return lines
        }

        for row in rows {
            lines.append(tableLine([
                caseDisplay(row),
                cleanText(row.patientId),
                cleanText(row.provider),
                dayOrDash(row.receivedFromCdlAt),
                dayOrDash(row.sentToCdlAt),
                cleanText(row.status).uppercased()
            ], widths: widths))
        }
        return lines
    }

    private static func sentTodayLines(_ rows: [CDLCaseLog]) -> [String] {
        let widths = [11, 12, 12, 10, 10, 9]
        var lines: [String] = []
        lines.append("SENT TO CDL TODAY")
        lines.append(tableLine(["Case #", "Patient", "Doctor", "Sent", "Due", "Delivery"], widths: widths))
        lines.append(tableDivider(widths: widths))

        if rows.isEmpty {
            lines.append("No cases were sent to CDL today.")
            return lines
        }

        for row in rows {
            lines.append(tableLine([
                caseDisplay(row),
                cleanText(row.patientId),
                cleanText(row.provider),
                dayOrDash(row.sentToCdlAt),
                dayOrDash(row.requestedReturnDate),
                cleanText(row.deliveryMode ?? (row.digitalCase == true ? "digital" : "walk-over"))
            ], widths: widths))
        }
        return lines
    }

    private static func drawDocument(
        lines: [String],
        dayLabel: String,
        generatedLabel: String,
        context: UIGraphicsPDFRendererContext,
        pageRect: CGRect
    ) {
        let margin: CGFloat = 48
        let titleFont = UIFont.systemFont(ofSize: 20, weight: .bold)
        let subtitleFont = UIFont.systemFont(ofSize: 12, weight: .regular)
        let bodyFont = UIFont.monospacedSystemFont(ofSize: 9.0, weight: .regular)
        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: titleFont,
            .foregroundColor: ClinicVAPrintColor.text
        ]
        let subtitleAttrs: [NSAttributedString.Key: Any] = [
            .font: subtitleFont,
            .foregroundColor: ClinicVAPrintColor.secondaryText
        ]
        let bodyAttrs: [NSAttributedString.Key: Any] = [
            .font: bodyFont,
            .foregroundColor: ClinicVAPrintColor.text
        ]

        let contentWidth = pageRect.width - (margin * 2)
        let lineHeight = bodyFont.lineHeight + 2
        let footerY = pageRect.height - margin - 12
        var pageNumber = 1

        context.beginPage()
        var cursorY = drawPageHeader(
            dayLabel: dayLabel,
            generatedLabel: generatedLabel,
            pageNumber: pageNumber,
            in: pageRect,
            margin: margin,
            contentWidth: contentWidth,
            titleAttrs: titleAttrs,
            subtitleAttrs: subtitleAttrs
        )

        for line in lines {
            if cursorY + lineHeight > footerY {
                drawPageFooter(pageNumber: pageNumber, pageRect: pageRect, margin: margin, subtitleAttrs: subtitleAttrs)
                pageNumber += 1
                context.beginPage()
                cursorY = drawPageHeader(
                    dayLabel: dayLabel,
                    generatedLabel: generatedLabel,
                    pageNumber: pageNumber,
                    in: pageRect,
                    margin: margin,
                    contentWidth: contentWidth,
                    titleAttrs: titleAttrs,
                    subtitleAttrs: subtitleAttrs
                )
            }

            NSString(string: line).draw(
                in: CGRect(x: margin, y: cursorY, width: contentWidth, height: lineHeight + 2),
                withAttributes: bodyAttrs
            )
            cursorY += lineHeight
        }

        drawPageFooter(pageNumber: pageNumber, pageRect: pageRect, margin: margin, subtitleAttrs: subtitleAttrs)
    }

    private static func drawPageHeader(
        dayLabel: String,
        generatedLabel: String,
        pageNumber: Int,
        in pageRect: CGRect,
        margin: CGFloat,
        contentWidth: CGFloat,
        titleAttrs: [NSAttributedString.Key: Any],
        subtitleAttrs: [NSAttributedString.Key: Any]
    ) -> CGFloat {
        let title = "Daily Lab Status Report"
        let subtitle = "For quick lab visibility: case out vs returned"
        let pageLine = "Page \(pageNumber)"
        let topY = margin

        NSString(string: title).draw(
            in: CGRect(x: margin, y: topY, width: contentWidth, height: 24),
            withAttributes: titleAttrs
        )

        NSString(string: subtitle).draw(
            in: CGRect(x: margin, y: topY + 24, width: contentWidth, height: 18),
            withAttributes: subtitleAttrs
        )

        NSString(string: "Report date: \(dayLabel)").draw(
            in: CGRect(x: margin, y: topY + 40, width: contentWidth * 0.7, height: 18),
            withAttributes: subtitleAttrs
        )
        NSString(string: generatedLabel).draw(
            in: CGRect(x: margin, y: topY + 54, width: contentWidth * 0.7, height: 18),
            withAttributes: subtitleAttrs
        )
        NSString(string: pageLine).draw(
            in: CGRect(x: margin + contentWidth - 90, y: topY + 54, width: 90, height: 18),
            withAttributes: subtitleAttrs
        )

        return topY + 78
    }

    private static func drawPageFooter(
        pageNumber: Int,
        pageRect: CGRect,
        margin: CGFloat,
        subtitleAttrs: [NSAttributedString.Key: Any]
    ) {
        let footer = "Clinic Case Manager • Daily Lab Status • Page \(pageNumber)"
        NSString(string: footer).draw(
            in: CGRect(x: margin, y: pageRect.height - margin, width: pageRect.width - (margin * 2), height: 14),
            withAttributes: subtitleAttrs
        )
    }

    private static func isInDay(_ value: Date?, dayStart: Date, dayEnd: Date) -> Bool {
        guard let value else { return false }
        return value >= dayStart && value < dayEnd
    }

    private static func isStillOutAtCDL(_ row: CDLCaseLog, asOf: Date) -> Bool {
        guard let sent = row.sentToCdlAt, sent <= asOf else { return false }
        if let received = row.receivedFromCdlAt, received <= asOf { return false }
        if row.status.lowercased() == "completed", let completedAt = row.completedAt, completedAt <= asOf { return false }
        return true
    }

    private static func outstandingStatusLabel(
        _ row: CDLCaseLog,
        asOf: Date,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> String {
        if isOverdue(row, asOf: asOf, evaluationContext: evaluationContext) {
            return "OVERDUE"
        }
        return cleanText(row.status).uppercased()
    }

    private static func isOverdue(
        _ row: CDLCaseLog,
        asOf: Date,
        evaluationContext: CDLTurnaroundPolicyEvaluationContext
    ) -> Bool {
        CDLTurnaroundPolicyService.shared.isOverdueAtCDL(
            row,
            asOf: asOf,
            calendar: Calendar.current,
            evaluationContext: evaluationContext
        )
    }

    private static func daysOutText(_ row: CDLCaseLog, asOf: Date) -> String {
        guard let sent = row.sentToCdlAt else { return "-" }
        return "\(BusinessDayCalendar.elapsedBusinessDays(from: sent, to: asOf, calendar: Calendar.current))"
    }

    private static func dayOrDash(_ value: Date?) -> String {
        guard let value else { return "-" }
        return dayLabel(value)
    }

    private static let formatterLock = NSLock()
    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "h:mm a"
        return formatter
    }()
    private static let filenameTimestampFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmmss"
        return formatter
    }()

    private static func dayLabel(_ value: Date) -> String {
        formatterLock.lock()
        defer { formatterLock.unlock() }
        return dayFormatter.string(from: value)
    }

    private static func timeLabel(_ value: Date) -> String {
        formatterLock.lock()
        defer { formatterLock.unlock() }
        return timeFormatter.string(from: value)
    }

    private static func generatedLabel() -> String {
        "Generated \(Date().formatted(date: .abbreviated, time: .shortened))"
    }

    private static func timestampForFilename(_ value: Date) -> String {
        formatterLock.lock()
        defer { formatterLock.unlock() }
        return filenameTimestampFormatter.string(from: value)
    }

    private static func sortDate(_ value: Date?, fallback: Date) -> Date {
        value ?? fallback
    }

    private static func tableLine(_ columns: [String], widths: [Int]) -> String {
        zip(columns, widths)
            .map { fit($0.0, width: $0.1) }
            .joined(separator: " | ")
    }

    private static func tableDivider(widths: [Int]) -> String {
        let lineLength = widths.reduce(0, +) + ((widths.count - 1) * 3)
        return String(repeating: "-", count: lineLength)
    }

    private static func fit(_ value: String, width: Int) -> String {
        let compact = cleanText(value)
        if compact.count == width {
            return compact
        }
        if compact.count < width {
            return compact + String(repeating: " ", count: width - compact.count)
        }
        if width <= 3 {
            return String(compact.prefix(width))
        }
        return String(compact.prefix(width - 3)) + "..."
    }

    private static func caseDisplay(_ row: CDLCaseLog) -> String {
        let caseId = cleanText(row.docCaseId)
        if caseId != "-" {
            return caseId
        }
        return cleanText(row.patientId)
    }

    private static func cleanText(_ value: String?) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "-" : trimmed.replacingOccurrences(of: "\n", with: " ")
    }
}
