import Foundation
import UIKit

struct CaseStatusPrintoutItem {
    let caseNumber: String
    let patientName: String
    let provider: String
    let locationStatus: String
    let sentDate: Date?
    let receivedDate: Date?
}

enum CaseStatusPrintoutPDFService {
    static func export(items: [CaseStatusPrintoutItem], generatedAt: Date = Date()) throws -> URL {
        let sortedItems = items.sorted { lhs, rhs in
            let patientOrder = lhs.patientName.localizedCaseInsensitiveCompare(rhs.patientName)
            if patientOrder != .orderedSame {
                return patientOrder == .orderedAscending
            }
            let caseOrder = lhs.caseNumber.localizedCaseInsensitiveCompare(rhs.caseNumber)
            if caseOrder != .orderedSame {
                return caseOrder == .orderedAscending
            }
            return lhs.provider.localizedCaseInsensitiveCompare(rhs.provider) == .orderedAscending
        }

        let lines = buildLines(items: sortedItems)
        let filename = "Clinic-Doctor-Case-List-\(timestampForFilename(generatedAt)).pdf"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        let pageRect = CGRect(x: 0, y: 0, width: 612, height: 792)
        let format = UIGraphicsPDFRendererFormat()
        format.documentInfo = [
            kCGPDFContextTitle as String: "Doctor Coverage Case List",
            kCGPDFContextAuthor as String: "Clinic Case Manager",
            kCGPDFContextCreator as String: "Clinic Case Manager iOS App"
        ]

        let renderer = UIGraphicsPDFRenderer(bounds: pageRect, format: format)
        try renderer.writePDF(to: url) { context in
            drawDocument(
                lines: lines,
                generatedLabel: generatedLabel(generatedAt),
                context: context,
                pageRect: pageRect
            )
        }
        return url
    }

    static func locationStatusLabel(for row: CDLCaseLog) -> String {
        let normalizedStatus = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        if normalizedStatus == "completed" || row.completedAt != nil {
            return "Completed"
        }
        if row.isQueuedForWalkover {
            return "Queued walkover"
        }
        if row.receivedFromCdlAt != nil {
            return "Received"
        }
        if isAtCDL(row) {
            return "At \(row.resolvedLabName)"
        }
        if normalizedStatus == "rework" {
            return "Needs rework"
        }
        return "In clinic"
    }

    private static func isAtCDL(_ row: CDLCaseLog) -> Bool {
        let normalizedStatus = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if normalizedStatus == "completed" || row.completedAt != nil {
            return false
        }
        if row.receivedFromCdlAt != nil {
            return false
        }
        if normalizedStatus == "at-cdl" || normalizedStatus == "at cdl" || normalizedStatus == "atcdl" {
            return true
        }
        return row.sentToCdlAt != nil
            && row.direction.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "outgoing"
    }

    private static func buildLines(items: [CaseStatusPrintoutItem]) -> [String] {
        let widths = [11, 20, 10, 12, 8, 8]
        var lines: [String] = []

        let openCount = items.filter { !$0.locationStatus.localizedCaseInsensitiveContains("completed") }.count
        let atCDLCount = items.filter { $0.locationStatus.localizedCaseInsensitiveContains("CDL") }.count
        let receivedCount = items.filter { $0.receivedDate != nil }.count
        let completedCount = items.filter { $0.locationStatus.localizedCaseInsensitiveContains("completed") }.count

        lines.append("Summary: Total \(items.count) | Open \(openCount) | At CDL \(atCDLCount) | Received \(receivedCount) | Completed \(completedCount)")
        lines.append("")
        lines.append(tableLine(["Case #", "Patient", "Doctor", "Where", "Sent", "Recv"], widths: widths))
        lines.append(tableDivider(widths: widths))

        if items.isEmpty {
            lines.append("No cases are available to print.")
        } else {
            for item in items {
                lines.append(tableLine([
                    item.caseNumber,
                    item.patientName,
                    cleanText(item.provider),
                    item.locationStatus,
                    dayOrDash(item.sentDate),
                    dayOrDash(item.receivedDate)
                ], widths: widths))
            }
        }

        lines.append("")
        lines.append("Printed for doctor coverage while Clinic Case Manager is unavailable.")
        lines.append("Use Sent / Recv to confirm whether a case has already gone to CDL or come back.")
        return lines
    }

    private static func drawDocument(
        lines: [String],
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
        generatedLabel: String,
        pageNumber: Int,
        in pageRect: CGRect,
        margin: CGFloat,
        contentWidth: CGFloat,
        titleAttrs: [NSAttributedString.Key: Any],
        subtitleAttrs: [NSAttributedString.Key: Any]
    ) -> CGFloat {
        let title = "Doctor Coverage Case List"
        let subtitle = "All cases sorted by patient for quick paper lookup"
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

        NSString(string: generatedLabel).draw(
            in: CGRect(x: margin, y: topY + 44, width: contentWidth * 0.7, height: 18),
            withAttributes: subtitleAttrs
        )
        NSString(string: pageLine).draw(
            in: CGRect(x: margin + contentWidth - 90, y: topY + 44, width: 90, height: 18),
            withAttributes: subtitleAttrs
        )

        let rulePath = UIBezierPath()
        rulePath.move(to: CGPoint(x: margin, y: topY + 70))
        rulePath.addLine(to: CGPoint(x: margin + contentWidth, y: topY + 70))
        ClinicVAPrintColor.divider.setStroke()
        rulePath.lineWidth = 1
        rulePath.stroke()
        return topY + 82
    }

    private static func drawPageFooter(
        pageNumber: Int,
        pageRect: CGRect,
        margin: CGFloat,
        subtitleAttrs: [NSAttributedString.Key: Any]
    ) {
        let footer = "Clinic Case Manager"
        NSString(string: footer).draw(
            in: CGRect(x: margin, y: pageRect.height - margin, width: 160, height: 18),
            withAttributes: subtitleAttrs
        )
        NSString(string: "Page \(pageNumber)").draw(
            in: CGRect(x: pageRect.width - margin - 60, y: pageRect.height - margin, width: 60, height: 18),
            withAttributes: subtitleAttrs
        )
    }

    private static func tableLine(_ values: [String], widths: [Int]) -> String {
        zip(values, widths)
            .map { fittedText(cleanText($0.0), width: $0.1) }
            .joined(separator: " | ")
    }

    private static func tableDivider(widths: [Int]) -> String {
        widths
            .map { String(repeating: "-", count: $0) }
            .joined(separator: "-+-")
    }

    private static func fittedText(_ value: String, width: Int) -> String {
        let trimmed = cleanText(value)
        if trimmed.count >= width {
            return String(trimmed.prefix(width))
        }
        return trimmed.padding(toLength: width, withPad: " ", startingAt: 0)
    }

    private static func cleanText(_ value: String) -> String {
        let collapsed = value
            .replacingOccurrences(of: "\n", with: " ")
            .replacingOccurrences(of: "\r", with: " ")
        return collapsed.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func dayOrDash(_ date: Date?) -> String {
        guard let date else { return "-" }
        return dayFormatter.string(from: date)
    }

    private static func generatedLabel(_ date: Date) -> String {
        "Generated: \(timestampFormatter.string(from: date))"
    }

    private static func timestampForFilename(_ date: Date) -> String {
        filenameTimestampFormatter.string(from: date)
    }

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "M/d/yy"
        return formatter
    }()

    private static let timestampFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "M/d/yy h:mm a"
        return formatter
    }()

    private static let filenameTimestampFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmm"
        return formatter
    }()
}
