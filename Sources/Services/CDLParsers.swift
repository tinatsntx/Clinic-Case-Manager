import Foundation

struct CDLParseResult {
    var patientId: String?
    var label: String?
    var doctor: String?
    var caseType: String?
    var product: String?
    var tooth: [String]?
    var shade: String?
    var requestedReturnDate: Date?
    var digitalCase: Bool?
    var docCaseId: String?
    var rxInstructionsRaw: String?
    var chartingNotesRaw: String?
    var ocrTextRaw: String?
    var needsReview: Bool?
    var receivedDate: Date?
    var warning: String?
}

enum CDLFreeTextParser {

    static func parse(text: String) -> CDLParseResult {
        var res = CDLParseResult()
        let normalized = normalizeWhitespace(text)
        let lower = normalized.lowercased()
        res.ocrTextRaw = text

        if let m = capture(normalized, pattern: #"(?i)\bDigital\s*Case\??\s*[:\-]?\s*(YES|NO|Y|N|TRUE|FALSE)\b"#) {
            let token = m[0].uppercased()
            res.digitalCase = ["YES", "Y", "TRUE"].contains(token)
        } else if lower.contains("digital: yes") || lower.contains("digital case yes") {
            res.digitalCase = true
        } else if lower.contains("digital: no") || lower.contains("digital case no") {
            res.digitalCase = false
        }

        if let m = capture(normalized, pattern: #"(?i)\b(DOC|CN)\s*(?:ID)?\s*[:#\-]?\s*([A-Za-z0-9\-]{3,})\b"#) {
            res.docCaseId = "\(m[0].uppercased())\(m[1].uppercased())"
        } else if let m = capture(normalized, pattern: #"(?i)\bDOC/CN\s*(?:ID)?\s*[:#\-]?\s*([A-Za-z0-9\-]{3,})\b"#) {
            res.docCaseId = m[0].uppercased()
        }

        let last4 = extractLast4(from: normalized)
        if let (last, first) = extractPatientName(from: text) {
            let cleanLast = sanitizeName(last, forceUppercase: true)
            let cleanFirst = sanitizeName(first, forceUppercase: false)
            let safeLast4 = last4 ?? "????"
            res.patientId = "\(cleanLast), \(cleanFirst.prefix(1).uppercased())\(safeLast4)"
            res.label = LabelBuilder.panLabel(lastName: cleanLast, firstName: cleanFirst, last4: safeLast4)
        } else if let last4 {
            res.patientId = "UNKNOWN, ?\(last4)"
        }

        if let doctor = extractDoctor(from: text) {
            res.doctor = doctor
        }

        if let product = extractProduct(from: text) {
            res.product = product
        }
        res.caseType = classifyCaseType(from: res.product ?? normalized)

        if let line = capture(normalized, pattern: #"(?im)^\s*(?:Tooth|Teeth)\s*#?\s*[:\-]?\s*([^\n]+)"#)?[0] {
            let expanded = expandToothField(line)
            res.tooth = expanded.isEmpty ? nil : expanded
        } else if lower.contains("upper arch") {
            res.tooth = ["upper"]
        } else if lower.contains("lower arch") {
            res.tooth = ["lower"]
        }

        if let shade = capture(normalized, pattern: #"(?i)\bShade\s*[:\-]?\s*([A-D]\d(?:\.5)?)\b"#)?[0] {
            res.shade = shade.uppercased()
        }

        for label in ["Requested Return", "Return Date", "Due Date", "Date Needed", "Need By"] {
            if let d = parseAnyDate(afterLabel: label, in: normalized) {
                res.requestedReturnDate = d
                break
            }
        }

        if res.requestedReturnDate == nil, let m = capture(
            normalized,
            pattern: #"(?i)\b([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/(?:\d{2}|\d{4})|\d{1,2}-\d{1,2}-(?:\d{2}|\d{4}))\b"#
        ) {
            res.requestedReturnDate = parseDate(m[0])
        }

        if let d = parseStampedMonthDate(normalized) {
            res.receivedDate = d
        }

        if let rx = capture(
            text,
            pattern: #"(?is)(?:\bRX\b|\bRx Instructions?\b|\bInstructions?\b)\s*[:\-]?\s*(.+?)(?=\n\s*(?:Chart(?:ing)?(?:\s+Notes?)?|Doctor|Provider|Requested\s+Return|Return\s+Date|Date\s+Needed|Need\s+By|Shade|Tooth|Teeth)\b|$)"#
        )?[0] {
            res.rxInstructionsRaw = rx.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        if let chart = capture(
            text,
            pattern: #"(?is)\bChart(?:ing)?(?:\s+Notes?)?\b\s*[:\-]?\s*(.+?)(?=\n\s*(?:RX|Instructions?|Doctor|Provider|Requested\s+Return|Return\s+Date|Date\s+Needed|Need\s+By|Shade|Tooth|Teeth)\b|$)"#
        )?[0] {
            res.chartingNotesRaw = chart.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        if res.rxInstructionsRaw == nil && res.chartingNotesRaw == nil {
            res.rxInstructionsRaw = String(normalized.prefix(2500))
        }

        var missing: [String] = []
        if res.label == nil { missing.append("patient label") }
        if res.product == nil { missing.append("product") }
        if res.requestedReturnDate == nil { missing.append("return date") }
        if !missing.isEmpty {
            res.needsReview = true
            res.warning = "Needs review: missing \(missing.joined(separator: ", "))."
        } else {
            res.needsReview = false
        }

        return res
    }

    private static func extractLast4(from text: String) -> String? {
        let patterns = [
            #"(?:\*{2,})(\d{4})"#,
            #"(?i)\b(?:DoD|Patient(?:\s*ID)?|ID)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*(?:\*{0,12})?(\d{4})\b"#,
            #"(?i)\b(?:last\s*4|last4)\s*[:\-]?\s*(\d{4})\b"#
        ]
        for pattern in patterns {
            if let m = capture(text, pattern: pattern) {
                return m[0]
            }
        }
        return nil
    }

    private static func extractPatientName(from text: String) -> (last: String, first: String)? {
        let patterns = [
            #"(?im)Patient'?s?\s+Name(?:\s*\(.*?\))?\s*[:\-]\s*([A-Za-z][A-Za-z'\-\s]{1,}),\s*([A-Za-z][A-Za-z'\-\s]{0,})"#,
            #"(?im)^\s*Patient\s*[:\-]\s*([A-Za-z][A-Za-z'\-\s]{1,}),\s*([A-Za-z][A-Za-z'\-\s]{0,})"#,
            #"(?im)\b([A-Za-z][A-Za-z'\-]{1,})\s*,\s*([A-Za-z][A-Za-z'\-]{0,})\b"#
        ]

        for pattern in patterns {
            if let m = capture(text, pattern: pattern), m.count >= 2 {
                return (m[0], m[1])
            }
        }
        return nil
    }

    private static func extractDoctor(from text: String) -> String? {
        if let m = capture(text, pattern: #"(?im)^\s*(?:Doctor|Provider)\s*[:\-]\s*([^\n]{2,80})"#) {
            return m[0].trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let m = capture(text, pattern: #"(?i)\bDr\.?\s+([A-Za-z][A-Za-z'\-]+(?:\s+[A-Za-z][A-Za-z'\-]+){0,2})"#) {
            return "Dr. \(m[0].trimmingCharacters(in: .whitespacesAndNewlines))"
        }
        return nil
    }

    private static func extractProduct(from text: String) -> String? {
        if let m = capture(text, pattern: #"(?im)^\s*(?:Product|Appliance|Case Type|Rx Type)\s*[:\-]\s*([^\n]{2,120})"#) {
            return m[0].trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let m = capture(text, pattern: #"(?i)\b(RPD\s*-\s*[^\n]+|Template/Vacuformed\s*\(\d+\)|Retainer[^\n]*|Night\s*Guard[^\n]*|Flipper[^\n]*|Partial[^\n]*|Crown[^\n]*|Implant[^\n]*)"#) {
            return m[0].trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return nil
    }

    private static func sanitizeName(_ value: String, forceUppercase: Bool) -> String {
        let cleaned = value
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .components(separatedBy: .whitespaces)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        return forceUppercase ? cleaned.uppercased() : cleaned
    }

    private static func normalizeWhitespace(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .replacingOccurrences(of: "\t", with: " ")
    }

    private static func expandToothField(_ s: String) -> [String] {
        let cleaned = s.replacingOccurrences(of: ",", with: " ").replacingOccurrences(of: ";", with: " ")
        var out: [String] = []
        for token in cleaned.split(separator: " ") {
            let t = token.trimmingCharacters(in: .whitespacesAndNewlines)
            if t.isEmpty { continue }
            if let m = capture(t, pattern: #"(?i)^(upper|lower)$"#) {
                out.append(m[0].lowercased())
                continue
            }
            if let m = capture(t, pattern: #"^(\d{1,2})-(\d{1,2})$"#), let a = Int(m[0]), let b = Int(m[1]), a <= b {
                for n in a...b { out.append(String(format: "%02d", n)) }
                continue
            }
            if capture(t, pattern: #"^(0?[1-9]|1[0-9]|2[0-9]|3[0-2])$"#) != nil {
                out.append(String(format: "%02d", Int(t) ?? 0))
            }
        }
        return out
    }

    private static func classifyCaseType(from text: String?) -> String? {
        guard let t = text?.lowercased() else { return nil }
        if t.contains("implant") { return "Implant" }
        if t.contains("crown") { return "Crown" }
        if t.contains("rpd") || t.contains("partial") { return "RPD" }
        if t.contains("retainer") || t.contains("vacuform") || t.contains("template") { return "Retainer" }
        if t.contains("night guard") || t.contains("guard") { return "Night Guard" }
        if t.contains("flipper") { return "Flipper" }
        return nil
    }

    private static func capture(_ s: String, pattern: String, options: NSRegularExpression.Options = []) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern, options: options) else { return nil }
        let ns = s as NSString
        guard let m = re.firstMatch(in: s, options: [], range: NSRange(location: 0, length: ns.length)) else { return nil }
        var groups: [String] = []
        for i in 1..<m.numberOfRanges {
            let r = m.range(at: i)
            if r.location != NSNotFound { groups.append(ns.substring(with: r)) }
        }
        return groups
    }

    private static func parseAnyDate(afterLabel label: String, in s: String) -> Date? {
        let pattern = #"(?is)\b#(label)#\b[^\n]*?([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/(?:\d{2}|\d{4})|\d{1,2}-\d{1,2}-(?:\d{2}|\d{4}))"#
            .replacingOccurrences(of: "#(label)#", with: NSRegularExpression.escapedPattern(for: label))
        if let m = capture(s, pattern: pattern) { return parseDate(m[0]) }
        return nil
    }

    private static func parseDate(_ s: String) -> Date? {
        let str = s.trimmingCharacters(in: .whitespacesAndNewlines)
        let formats = [
            "yyyy-MM-dd", "MM/dd/yyyy", "M/d/yyyy", "MM/dd/yy", "M/d/yy",
            "MM-dd-yyyy", "M-d-yyyy", "MM-dd-yy", "M-d-yy",
            "MMMM d, yyyy", "MMMM d yyyy", "MMM d, yyyy", "MMM d yyyy"
        ]
        let df = DateFormatter()
        df.locale = Locale(identifier: "en_US_POSIX")
        for f in formats {
            df.dateFormat = f
            if let d = df.date(from: str) { return d }
        }
        return nil
    }

    private static func parseStampedMonthDate(_ s: String) -> Date? {
        if let m = capture(s, pattern: #"(?i)\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+\d{1,2}\s+\d{4}\b"#) {
            return parseDate(m[0])
        }
        return nil
    }
}
