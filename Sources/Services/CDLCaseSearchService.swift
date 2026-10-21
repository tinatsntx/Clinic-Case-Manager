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

    /// Canonical CN case-number key for a typed query, or nil when the query is
    /// not a case number. "12345", "CN12345", "cn 12345", "CN-12345" and
    /// "#12345" all map to "CN12345". Requires at least 3 digits so short
    /// numbers do not match every case.
    static func caseNumberSearchKey(_ query: String) -> String? {
        var compact = String(query.uppercased().filter { character in
            !character.isWhitespace && character != "-" && character != "_" && character != "#"
        })
        if compact.hasPrefix("CN") {
            compact.removeFirst(2)
        }
        guard compact.count >= 3,
              compact.allSatisfy({ $0.isASCII && $0.isNumber }) else {
            return nil
        }
        return "CN" + compact
    }

    /// Uppercased ASCII letters and digits only, e.g. "CN870254-1" -> "CN8702541".
    static func compactCaseNumber(_ value: String?) -> String? {
        guard let value else { return nil }
        let compact = String(value.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) })
        return compact.isEmpty ? nil : compact
    }

    /// True when the query is a case number (CN prefix optional) and the case's
    /// CN number starts with it.
    static func caseNumberMatches(query: String, docCaseId: String?) -> Bool {
        guard let key = caseNumberSearchKey(query),
              let caseNumber = compactCaseNumber(docCaseId),
              caseNumber.hasPrefix("CN") else {
            return false
        }
        return caseNumber.hasPrefix(key)
    }

    private static func clipped(_ value: String?, limit: Int = 1200) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        return String(trimmed.prefix(limit))
    }
}
