import Foundation

enum DodIdParser {
    static func extractLast4(from ocrText: String) -> String? {
        let text = ocrText.replacingOccurrences(of: "\n", with: " ")

        // Prefer an explicit "DoD" / "EDIPI" label.
        let labeledPatterns = [
            #"(?i)\b(?:DOD|DoD)\s*(?:ID|NUMBER|#)?\s*[:\-]?\s*([0-9][0-9\-\s]{3,24})"#,
            #"(?i)\bEDIPI\s*[:\-]?\s*([0-9][0-9\-\s]{3,24})"#,
        ]
        for pattern in labeledPatterns {
            if let match = capture(text, pattern: pattern),
               let last4 = digits(match).suffix(4).asStringIfCountIs4 {
                return last4
            }
        }

        // Fallback: look for a 10-digit DoD ID number anywhere.
        if let match = capture(text, pattern: #"\b(\d{10})\b"#),
           let last4 = digits(match).suffix(4).asStringIfCountIs4 {
            return last4
        }

        return nil
    }

    private static func digits(_ s: String) -> String {
        String(s.filter(\.isNumber))
    }

    private static func capture(_ s: String, pattern: String) -> String? {
        guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = s as NSString
        guard let m = re.firstMatch(in: s, options: [], range: NSRange(location: 0, length: ns.length)) else { return nil }
        guard m.numberOfRanges > 1 else { return nil }
        let r = m.range(at: 1)
        guard r.location != NSNotFound else { return nil }
        return ns.substring(with: r)
    }
}

private extension String.SubSequence {
    var asStringIfCountIs4: String? {
        count == 4 ? String(self) : nil
    }
}

