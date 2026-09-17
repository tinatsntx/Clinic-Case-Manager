import Foundation

/// Case barcodes and doctor barcodes are separate identifiers. Never repair a
/// suffix by guessing: an unreadable CN must remain available for review.
enum CDLDocumentIdentifierService {
    static func caseNumber(in text: String) -> String? {
        uniqueMatch(in: text, pattern: #"(?i)\b(CN[ \t]*[0-9]{4,}(?:[ \t]*[-–—][ \t]*[0-9]{1,8})?)(?![A-Z0-9]|[ \t]*[-–—])\b"#)
    }

    static func doctorNumber(in text: String) -> String? {
        uniqueMatch(in: text, pattern: #"(?i)\b(DOC[ \t]*[0-9]{3,})\b"#)
    }

    static func normalizedCaseNumber(_ value: String?) -> String? {
        guard let value else { return nil }
        let compact = compact(value)
        guard let number = caseNumber(in: value), number == compact else { return nil }
        return number
    }

    static func caseNumber(ocrText: String, barcodes: [String]) -> String? {
        let numbers = Set(barcodes.compactMap(normalizedCaseNumber))
        // An exact decoded CN barcode outranks a transcription of its caption.
        if numbers.count == 1 { return numbers.first }
        if numbers.count > 1 { return nil }
        return caseNumber(in: ocrText)
    }

    // A labeled note survives existing backups and web sync without changing
    // their contracts. The UI presents it as its own doctor-number field.
    static func savedDoctorNumber(in notes: String?) -> String? {
        (notes ?? "").components(separatedBy: .newlines)
            .first { $0.hasPrefix("Doctor number: ") }
            .map { String($0.dropFirst("Doctor number: ".count)) }
    }

    static func notes(_ notes: String?, settingDoctorNumber value: String?) -> String? {
        var lines = (notes ?? "").components(separatedBy: .newlines)
            .filter { !$0.hasPrefix("Doctor number: ") }
        if let number = value.map({ compact($0) }), !number.isEmpty {
            lines.append("Doctor number: \(number)")
        }
        let result = lines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        return result.isEmpty ? nil : result
    }

    private static func uniqueMatch(in text: String, pattern: String) -> String? {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let source = text as NSString
        let values = Set(regex.matches(in: text, range: NSRange(location: 0, length: source.length)).map {
            compact(source.substring(with: $0.range(at: 1)))
        })
        return values.count == 1 ? values.first : nil
    }

    private static func compact(_ value: String) -> String {
        value.uppercased()
            .replacingOccurrences(of: "–", with: "-")
            .replacingOccurrences(of: "—", with: "-")
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
    }
}
