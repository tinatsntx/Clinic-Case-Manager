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

    /// Receive lookup prefers an exact number, then the explicitly suffixed
    /// family. A complete labeled suffix may also find a sole stored base.
    /// A bare number must not match a different, longer case number.
    static func receiveLookupMatches(
        query: String, rows: [CDLCaseLog], familyContext: [CDLCaseLog]? = nil
    ) -> [CDLCaseLog] {
        guard let key = receiveCaseNumber(query) else { return [] }
        let exact = rows.filter { receiveCaseNumber($0.docCaseId) == key }
        if !exact.isEmpty { return exact }
        // Receiving a filtered open list must still respect an exact closed
        // or received row. The context is not used by general list search.
        if let familyContext, familyContext.contains(where: { receiveCaseNumber($0.docCaseId) == key }) {
            return []
        }
        if key.contains("-") {
            guard CDLDocumentIdentifierService.normalizedCaseNumber(query) != nil,
                  let suffixKey = ReceiveBarcodeNormalizer.caseKey(key) else { return [] }
            let index = ReceiveKnownCaseIndex(
                knownCaseNumbers: rows.compactMap(\.docCaseId),
                allCaseNumbers: (familyContext ?? rows).compactMap(\.docCaseId)
            )
            guard let stored = index.uniqueStoredBase(forSuffixKey: suffixKey),
                  let baseKey = receiveCaseNumber(stored) else { return [] }
            return rows.filter { receiveCaseNumber($0.docCaseId) == baseKey }
        }
        return rows.filter { row in
            guard let number = receiveCaseNumber(row.docCaseId) else { return false }
            return number.hasPrefix(key + "-")
        }
    }

    private static func receiveCaseNumber(_ value: String?) -> String? {
        guard let value else { return nil }
        var number = String(value.uppercased().filter {
            !$0.isWhitespace && $0 != "#" && $0 != "_"
        })
        if number.hasPrefix("CN") {
            number.removeFirst(2)
            if number.hasPrefix("-") { number.removeFirst() }
        }
        guard isReceiveCaseNumberBody(number) else { return nil }
        return "CN" + number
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
