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
                row.doctorNumber ?? "",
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

    /// Receive compares the six main digits, ignoring a numeric suffix on either
    /// side. Keep other legacy lengths intact so a longer number is never truncated.
    /// All matching records are returned; the caller must resolve open-case choices.
    static func receiveLookupMatches(query: String, rows: [CDLCaseLog]) -> [CDLCaseLog] {
        guard let key = receiveLookupKey(query) else { return [] }
        let exact = rows.filter { receiveLookupKey($0.docCaseId) == key }
        if !exact.isEmpty { return exact }
        // Preserve the previous labeled family lookup for legacy number lengths.
        guard !key.contains("-") else { return [] }
        return rows.filter { row in
            guard let number = receiveLookupKey(row.docCaseId) else { return false }
            return number.hasPrefix(key + "-")
        }
    }

    static func receiveLookupKey(_ value: String?) -> String? {
        guard let number = receiveCaseNumber(value) else { return nil }
        let base = number.split(separator: "-")[0]
        return base.count == 6 ? String(base) : number
    }

    /// Shared by camera warnings, typed Return and hardware scans. Check open
    /// records first so a received sibling cannot hide a case still awaiting return.
    static func receiveLookupNotice(query: String, rows: [CDLCaseLog]) -> String {
        let found = receiveLookupMatches(query: query, rows: rows)
        if found.isEmpty {
            return "\(query) isn't in your case list. Scan again or type the main six-digit case number."
        }
        if found.contains(where: CDLCaseWorkflowService.isAwaitingCDLReturn) {
            return "An open case matches \(query). Close the scanner to select it."
        }
        if found.contains(where: { $0.receivedFromCdlAt != nil }) {
            return "\(query) was already received."
        }
        return "\(query) is already closed."
    }

    static func receiveCaseNumber(_ value: String?) -> String? {
        guard let value else { return nil }
        let dashed = String(value.map { "‐‑‒–—−".contains($0) ? Character("-") : $0 })
        var number = String(dashed.uppercased().filter {
            !$0.isWhitespace && $0 != "#" && $0 != "_"
        })
        if number.hasPrefix("CN") {
            number.removeFirst(2)
            if number.hasPrefix("-") { number.removeFirst() }
        }
        guard isReceiveCaseNumberBody(number) else { return nil }
        return number
    }

    /// `^[0-9]{3,}(?:-[0-9]+)?$` without a regex: Receive runs this for every
    /// case on each keystroke.
    static func isReceiveCaseNumberBody(_ value: String) -> Bool {
        let parts = value.split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 1 || parts.count == 2 else { return false }
        func isASCIIDigits(_ part: Substring) -> Bool {
            !part.isEmpty && part.unicodeScalars.allSatisfy { $0.value >= 48 && $0.value <= 57 }
        }
        guard parts[0].count >= 3, isASCIIDigits(parts[0]) else { return false }
        return parts.count == 1 || isASCIIDigits(parts[1])
    }

    private static func clipped(_ value: String?, limit: Int = 1200) -> String {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        return String(trimmed.prefix(limit))
    }
}
