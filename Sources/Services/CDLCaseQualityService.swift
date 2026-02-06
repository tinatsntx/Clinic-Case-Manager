import Foundation

enum CDLCaseQualityService {
    static func issues(for row: CDLCaseLog) -> [String] {
        issues(
            direction: row.direction,
            label: row.label,
            patientId: row.patientId,
            provider: row.provider,
            docCaseId: row.docCaseId,
            product: row.product,
            caseType: row.caseType,
            requestedReturnDate: row.requestedReturnDate,
            sentToCdlAt: row.sentToCdlAt,
            receivedFromCdlAt: row.receivedFromCdlAt
        )
    }

    static func issues(
        direction: String,
        label: String?,
        patientId: String?,
        provider: String?,
        docCaseId: String?,
        product: String?,
        caseType: String?,
        requestedReturnDate: Date?,
        sentToCdlAt: Date?,
        receivedFromCdlAt: Date?
    ) -> [String] {
        var out: [String] = []
        let dir = direction.lowercased()

        if normalized(label).isEmpty && normalized(patientId).isEmpty {
            out.append("Missing patient label/ID")
        }
        if normalized(label).uppercased().hasPrefix("LAST ") || normalized(patientId).uppercased().contains("UNKNOWN") {
            out.append("Patient identity likely OCR placeholder")
        }
        if normalized(provider).isEmpty || normalized(provider) == "DR" {
            out.append("Missing doctor/provider")
        }
        if normalized(docCaseId).isEmpty {
            out.append("Missing case number (CN/DOC)")
        }
        if normalized(product).isEmpty && normalized(caseType).isEmpty {
            out.append("Missing product/case type")
        }
        if requestedReturnDate == nil {
            out.append("Missing requested return date")
        }

        if dir == "outgoing" && sentToCdlAt == nil {
            out.append("Missing sent-to-CDL date")
        }
        if dir == "incoming" && receivedFromCdlAt == nil {
            out.append("Missing received-from-CDL date")
        }

        if let sentToCdlAt, let requestedReturnDate, requestedReturnDate < sentToCdlAt {
            out.append("Requested return date is before sent date")
        }

        if let receivedFromCdlAt, let sentToCdlAt, receivedFromCdlAt < sentToCdlAt {
            out.append("Received date is before sent date")
        }

        return out
    }

    static func applyReviewFlag(to row: CDLCaseLog) {
        row.needsReview = !issues(for: row).isEmpty
    }

    private static func normalized(_ value: String?) -> String {
        (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
