import Foundation

/// Case barcodes and doctor barcodes are separate identifiers. Never repair a
/// suffix by guessing: an unreadable CN must remain available for review.
enum CDLDocumentIdentifierService {
    static func caseNumber(in text: String) -> String? {
        // A valid numeric suffix may wrap to the next OCR line. If that
        // continuation is malformed, do not quietly fall back to the bare
        // base CN. Short letter/number fragments are OCR of a suffix; a
        // longer word (for example, a following "- HOME" heading) is not.
        return uniqueCaseNumber(caseNumbers(in: text))
    }

    private static let caseNumberPattern = #"(?i)\b(C[ \t]*N\s*[0-9]{4,}(?:\s*-\s*[0-9]{1,8})?)(?![A-Z0-9]|[ \t]*-|\s*-\s*(?:[0-9]|[A-Z0-9]{1,3}(?![A-Z0-9])))\b"#

    // Receive Return joins whitespace inside a suffix. Consume all of those
    // digits so a partial suffix can never be treated as an exact scanned ID.
    static let receiveSuffixPattern = #"[0-9]+(?:\s+[0-9]+)*(?!\s+[0-9])"#
    private static let receiveCaseNumberPattern = #"(?i)\b(C[ \t]*N\s*[0-9]{4,}(?:\s*-\s*\#(receiveSuffixPattern))?)(?![A-Z0-9]|[ \t]*-|\s*-\s*(?:[0-9]|[A-Z0-9]{1,3}(?![A-Z0-9])))\b"#

    static func receiveCaseNumber(in text: String) -> String? {
        uniqueCaseNumber(receiveCaseNumbers(in: text))
    }

    static func receiveCaseNumbers(in text: String) -> Set<String> {
        matches(in: normalizedDashes(text), pattern: receiveCaseNumberPattern)
    }

    static func doctorNumber(in text: String) -> String? {
        let values = matches(in: text, pattern: #"(?i)\b(D[ \t]*[O0][ \t]*C\s*[0-9]{3,})(?![A-Z0-9])\b"#)
            .map { $0.replacingOccurrences(of: "D0C", with: "DOC") }
        return unique(Set(values))
    }

    static func normalizedCaseNumber(_ value: String?) -> String? {
        guard let value else { return nil }
        let compact = compact(value)
        guard let number = caseNumber(in: value), number == compact else { return nil }
        return number
    }

    /// Every visible CN in one OCR block.
    static func caseNumbers(in text: String) -> Set<String> {
        matches(in: normalizedDashes(text), pattern: caseNumberPattern)
    }

    static func caseNumber(ocrText: String, barcodes: [String]) -> String? {
        let numbers = Set(barcodes.compactMap(normalizedCaseNumber))
        // An exact decoded CN barcode outranks a transcription of its caption.
        if numbers.count == 1 { return numbers.first }
        if numbers.count > 1 { return nil }
        return caseNumber(in: ocrText)
    }

    static func doctorNumber(ocrText: String, barcodes: [String]) -> String? {
        let numbers = Set(barcodes.compactMap { value -> String? in
            guard let number = doctorNumber(in: value), number == compact(value) else { return nil }
            return number
        })
        if !numbers.isEmpty { return unique(numbers) }
        return doctorNumber(in: ocrText)
    }

    static let legacyDoctorNumberLabel = "Doctor number: "

    static func storedDoctorNumber(_ value: String?) -> String? {
        guard let value else { return nil }
        let number = compact(value)
        return number.isEmpty ? nil : number
    }

    /// Legacy rows and legacy backup records only. Removes the first line that is exactly
    /// what the retired writer produced (label + non-empty compact token).
    static func extractingLegacyDoctorNumber(from notes: String?) -> (notes: String?, doctorNumber: String?) {
        guard let source = notes else { return (nil, nil) }
        let lines = source.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        guard let line = lines.first(where: { isLegacyDoctorNumberLine($0) }) else { return (source, nil) }
        var lower = line.startIndex
        var upper = line.endIndex
        if lower > source.startIndex {
            lower = source.index(before: lower)
        } else {
            var dropped = 0
            while dropped < 2, upper < source.endIndex, source[upper].isNewline {
                upper = source.index(after: upper)
                dropped += 1
            }
        }
        let remaining = String(source[..<lower]) + String(source[upper...])
        return (remaining.isEmpty ? nil : remaining, String(line.dropFirst(legacyDoctorNumberLabel.count)))
    }

    private static func isLegacyDoctorNumberLine(_ line: Substring) -> Bool {
        guard line.hasPrefix(legacyDoctorNumberLabel) else { return false }
        let token = String(line.dropFirst(legacyDoctorNumberLabel.count))
        return !token.isEmpty && compact(token) == token
    }

    /// Pre-field layout for readers that predate `doctorNumber` (older builds, Sheets).
    static func legacyNotes(_ notes: String?, doctorNumber: String?) -> String? {
        guard let number = storedDoctorNumber(doctorNumber) else { return notes }
        let line = legacyDoctorNumberLabel + number
        guard let notes, !notes.isEmpty else { return line }
        // Older builds read the first labeled line. Two separators keep leading note
        // newlines intact when a current build extracts this legacy layout.
        return line + "\n\n" + notes
    }

    private static func matches(in text: String, pattern: String) -> Set<String> {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let source = text as NSString
        return Set(regex.matches(in: text, range: NSRange(location: 0, length: source.length)).map {
            compact(source.substring(with: $0.range(at: 1)))
        })
    }

    private static func unique(_ values: Set<String>) -> String? {
        return values.count == 1 ? values.first : nil
    }

    private static func uniqueCaseNumber(_ values: Set<String>) -> String? {
        if values.count <= 1 { return unique(values) }
        // OCR may read the same caption once with its suffix and once without.
        // Keep the complete, visibly read value only when every base agrees.
        let complete = values.filter { $0.contains("-") }
        guard complete.count == 1, let number = complete.first,
              let base = number.split(separator: "-").first.map(String.init),
              values.allSatisfy({ $0 == base || $0 == number }) else { return nil }
        return number
    }

    private static func normalizedDashes(_ value: String) -> String {
        value.replacingOccurrences(of: #"[‐‑‒–—−]"#, with: "-", options: .regularExpression)
    }

    private static func compact(_ value: String) -> String {
        normalizedDashes(value).uppercased()
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
    }
}
