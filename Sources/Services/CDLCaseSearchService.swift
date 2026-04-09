import Foundation

enum CDLCaseSearchService {
    static func normalizedSearchText(_ value: String) -> String {
        value
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            .replacingOccurrences(of: #"[^A-Za-z0-9]+"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
    }

    static func searchHaystack(for row: CDLCaseLog, patientSearchText: String) -> String {
        normalizedSearchText(
            [
                row.patientId,
                row.label ?? "",
                patientSearchText,
                row.provider,
                row.caseType,
                row.product ?? "",
                row.notes ?? "",
                row.docCaseId ?? "",
                row.handoffBatchCode ?? "",
                row.handoffDeliveredTo ?? "",
                clipped(row.rxInstructionsRaw),
                clipped(row.chartingNotesRaw)
            ]
            .joined(separator: " ")
        )
    }

    private static func clipped(_ value: String?, limit: Int = 1200) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        return String(trimmed.prefix(limit))
    }
}
