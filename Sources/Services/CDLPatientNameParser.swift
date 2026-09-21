import Foundation

/// A prescription name must belong to a patient-name field. A nearby comma
/// (for example in an enclosures list or an address) is not identity evidence.
enum CDLPatientNameParser {
    struct Name: Equatable {
        let last: String
        let first: String
        var last4: String? = nil
    }

    struct Resolution {
        let name: Name?
        let hasExplicitLabel: Bool
        let hasConflict: Bool
        let last4Values: Set<String>
    }

    static func resolve(text: String, ocrPages: [[OCRLine]] = []) -> Resolution {
        let lines = normalized(text).components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let explicitIndices = lines.indices.filter { isNameLabel(lines[$0]) }
        let spatialNames = ocrPages.flatMap(namesOnLabeledRows)
        if !spatialNames.isEmpty {
            return resolution(spatialNames, explicit: true)
        }

        var names: [Name] = []
        // A generic "Patient" row in this form holds a masked identifier.
        // Prefer all explicit name fields, even when they occur much later.
        let indices = explicitIndices.isEmpty
            ? lines.indices.filter { matches(#"(?i)^Patient\s*(?:[:\-]|$)"#, lines[$0]) }
            : explicitIndices
        for index in indices {
            let explicit = isNameLabel(lines[index])
            let inline = removingLabel(lines[index], explicit: explicit)
            if let name = nameValue(inline) { names.append(name); continue }
            let end = min(index + (explicit ? 3 : 1), lines.count - 1)
            guard end > index else { continue }
            for next in (index + 1)...end {
                let candidate = lines[next]
                if isLabelContinuation(candidate) { continue }
                // Never cross another table field while searching for a name.
                if matches(#"(?i)^(?:Patient|Doctor|Dentist|Enclosures?|Ship|Estimated|Requested|Digital|Dental|Product|Tooth|Shade|DoD|SSN|EDIPI|From|Documents|---)\b"#, candidate) { break }
                if let name = nameValue(candidate, allowSpaceSeparated: explicit) {
                    names.append(name)
                }
                break
            }
        }
        return resolution(names, explicit: !explicitIndices.isEmpty)
    }

    static func isPlausible(last: String, first: String) -> Bool {
        guard matches(#"^[A-Za-z][A-Za-z'\-]*(?: [A-Za-z][A-Za-z'\-]*)*$"#, last),
              matches(#"^[A-Za-z][A-Za-z'\-]*(?: [A-Za-z][A-Za-z'\-]*)*$"#, first),
              last.filter(\.isLetter).count >= 2 else { return false }
        let words = (last + " " + first).uppercased().split(separator: " ").map(String.init)
        let blocked: Set<String> = [
            "UNKNOWN", "LAST", "FIRST", "NAME", "PATIENT", "PATIENTS", "DOCTOR", "DENTIST",
            "ENCLOSURE", "ENCLOSURES", "DIGITAL", "STL", "FILE", "FILES", "PHOTO", "PHOTOS",
            "SHIP", "DATE", "REQUESTED", "RETURN", "CASE", "DENTAL", "ELIGIBILITY", "CLASS",
            "FROM", "CENTRAL", "LABORATORY", "UPPER", "LOWER", "CHARTING", "NOTES",
            "DOCUMENTS", "ATTACHED", "SIGNATURE", "LICENSE", "PRODUCT", "TOOTH", "SHADE"
        ]
        return words.allSatisfy { !blocked.contains($0) }
    }

    static func identifierRows(in pages: [[OCRLine]]) -> String {
        pages.flatMap { lines in
            lines.flatMap { label -> [String] in
                guard matches(#"(?i)^\s*(?:Patient(?: ID)?|DoD(?: ID)?|SSN|EDIPI)\s*[:#]?\s*$"#, label.text) else { return [] }
                return lines.filter {
                    $0.pass == label.pass && $0 != label
                        && $0.boundingBox.minX >= label.boundingBox.maxX - 0.02
                        && $0.boundingBox.minX - label.boundingBox.maxX < 0.30
                        && abs($0.boundingBox.midY - label.boundingBox.midY)
                            < max(label.boundingBox.height, $0.boundingBox.height) * 1.2
                        && matches(#"^\s*(?:[*Xx\u2022\u25CF]\s*)*[0-9]{4,10}\s*$"#, $0.text)
                }.map { "Patient: \($0.text)" }
            }
        }.joined(separator: "\n")
    }

    private static func resolution(_ names: [Name], explicit: Bool) -> Resolution {
        let unique = names.reduce(into: [Name]()) { result, name in
            if !result.contains(where: { $0.last == name.last && $0.first == name.first }) {
                result.append(name)
            }
        }
        return Resolution(name: unique.count == 1 ? unique[0] : nil,
                          hasExplicitLabel: explicit, hasConflict: unique.count > 1,
                          last4Values: Set(names.compactMap(\.last4)))
    }

    private static func namesOnLabeledRows(_ lines: [OCRLine]) -> [Name] {
        var names: [Name] = []
        for label in lines where isNameLabel(normalized(label.text)) {
            if let inline = nameValue(removingLabel(normalized(label.text), explicit: true)) {
                names.append(inline)
                continue
            }
            // Keep each OCR pass independent so conflicting readings require
            // review. Preserve coordinates instead of trusting flattened order.
            let candidates = lines.filter { $0.pass == label.pass && $0 != label }
            let right = candidates.filter {
                let gap = $0.boundingBox.minX - label.boundingBox.maxX
                return gap >= -0.02 && gap <= 0.22
                    && abs($0.boundingBox.midY - label.boundingBox.midY)
                        <= max(label.boundingBox.height, $0.boundingBox.height) * 1.5
            }.sorted { $0.boundingBox.minX < $1.boundingBox.minX }
            if let name = right.compactMap({ nameValue(normalized($0.text)) }).first {
                names.append(name)
                continue
            }
            let below = candidates.filter {
                let gap = label.boundingBox.minY - $0.boundingBox.maxY
                return gap >= -0.005 && gap <= label.boundingBox.height * 2.5
                    && abs($0.boundingBox.minX - label.boundingBox.minX) < 0.12
            }.sorted { $0.boundingBox.maxY > $1.boundingBox.maxY }
            if let name = below.compactMap({ nameValue(normalized($0.text)) }).first {
                names.append(name)
            }
        }
        return names
    }

    private static func nameValue(_ value: String, allowSpaceSeparated: Bool = false) -> Name? {
        var candidate = value.trimmingCharacters(in: .whitespacesAndNewlines)
        candidate = candidate.replacingOccurrences(of: #"(?i)^\(?\s*Last\s*,\s*First\s*\)?\s*"#, with: "", options: .regularExpression)
        candidate = candidate.replacingOccurrences(of: #"(?i)^\(?\s*Last\s*,\s*"#, with: "", options: .regularExpression)
        candidate = candidate.replacingOccurrences(of: #"(?i)\s+First\s*\)?\s*$"#, with: "", options: .regularExpression)
        candidate = candidate.trimmingCharacters(in: CharacterSet(charactersIn: " ():"))
        let word = #"[A-Za-z][A-Za-z'\-]*"#
        let pattern = "^(\(word)(?: \(word))*)\\s*,\\s*(\(word)(?: \(word))*)(?:\\s*[0-9]{4})?$"
        if let parts = groups(pattern, candidate), isPlausible(last: parts[0], first: parts[1]) {
            // Keep digits attached to the labeled name even when OCR places
            // the value before its label in the flattened text.
            let last4 = groups(#"([0-9]{4})$"#, candidate)?.first
            return Name(last: parts[0].uppercased(), first: parts[1].uppercased(), last4: last4)
        }
        if allowSpaceSeparated,
           let parts = groups("^(\(word)) (\(word)(?: \(word))*)$", candidate),
           isPlausible(last: parts[0], first: parts[1]) {
            return Name(last: parts[0].uppercased(), first: parts[1].uppercased())
        }
        return nil
    }

    private static let labelPattern = #"(?i)^Patient'?s?\s+Nam[e]?\b\s*[:\-]?\s*"#

    private static func isNameLabel(_ line: String) -> Bool { matches(labelPattern, line) }

    private static func removingLabel(_ line: String, explicit: Bool) -> String {
        line.replacingOccurrences(of: explicit ? labelPattern : #"(?i)^Patient\s*[:\-]?\s*"#,
                                  with: "", options: .regularExpression)
    }

    private static func isLabelContinuation(_ line: String) -> Bool {
        matches(#"(?i)^\(?\s*(?:Last\s*,\s*)?First\s*\)?$"#, line)
    }

    private static func normalized(_ text: String) -> String {
        text.replacingOccurrences(of: "\u{2019}", with: "'")
            .replacingOccurrences(of: "\u{2018}", with: "'")
            .replacingOccurrences(of: "\r", with: "\n")
            .replacingOccurrences(of: #"[^\S\n]+"#, with: " ", options: .regularExpression)
    }

    private static func matches(_ pattern: String, _ value: String) -> Bool {
        value.range(of: pattern, options: .regularExpression) != nil
    }

    private static func groups(_ pattern: String, _ value: String) -> [String]? {
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)) else { return nil }
        let ns = value as NSString
        return (1..<match.numberOfRanges).map { ns.substring(with: match.range(at: $0)) }
    }
}
