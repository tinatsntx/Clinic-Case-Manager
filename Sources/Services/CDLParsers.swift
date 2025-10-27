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
    var needsReview: Bool?
    var receivedDate: Date?      // NEW: stamped date at top, e.g., OCT 23 2025
    var warning: String?
}

enum CDLFreeTextParser {

    static func parse(text: String) -> CDLParseResult {
        var res = CDLParseResult()
        let lower = text.lowercased()

        // --- Digital flag ---
        if let m = capture(text, pattern: #"(?i)Digital\s*Case\?\s*(YES|NO)"#) {
            res.digitalCase = (m[0].uppercased() == "YES")
        } else if lower.contains("digital: yes") { res.digitalCase = true }
        else if lower.contains("digital: no") { res.digitalCase = false }

        // --- DOC / CN id (top right) ---
        if let m = capture(text, pattern: #"(?i)\b(CN|DOC)[#:\-\s]*([A-Za-z0-9\-]{3,})"#) {
            res.docCaseId = "\(m[0].uppercased())\(m[1])"
        }

        // --- Patient last-4: *****6789 or similar ---
        var last4: String? = nil
        if let m = capture(text, pattern: #"(?:\*{2,})(\d{4})"#) {
            last4 = m[0]
        } else if let m = capture(text, pattern: #"(?i)Patient\s*[:#]?\s*[\*\s]*([0-9]{4})"#) {
            last4 = m[0]
        }

        // --- Patient LAST, FIRST ---
        // Prefer explicit "Patient's Name (Last, First)"
        if let m = capture(text, pattern: #"(?im)Patient'?s\s+Name.*?:\s*([A-Z,\-\s]+?)\s*$"#) {
            let parts = m[0].uppercased().split(separator: ",").map { String($0).trimmingCharacters(in: .whitespaces) }
            if parts.count >= 2 {
                let last = parts[0]; let first = parts[1]
                res.patientId = "\(last), \(first.prefix(1))\(last4 ?? "????")"
                res.label = LabelBuilder.panLabel(lastName: last, firstName: first, last4: last4 ?? "????")
            }
        }
        // Fallback "LAST, FIRST" anywhere
        if res.label == nil, let m = capture(text, pattern: #"(?i)\b([A-Z][A-Z]+),\s*([A-Z][A-Za-z\-]+)"#) {
            let last = m[0].uppercased(); let first = m[1]
            res.patientId = "\(last), \(first.prefix(1).uppercased())\(last4 ?? "????")"
            res.label = LabelBuilder.panLabel(lastName: last, firstName: first, last4: last4 ?? "????")
        }

        // --- Doctor ---
        if let m = capture(text, pattern: #"(?im)^Doctor[:\s]+([A-Za-z][A-Za-z\-]+(?:\s+[A-Za-z][A-Za-z\-]+)*)"#) {
            res.doctor = m[0]
        } else if let m = capture(text, pattern: #"(?i)Dr\.?\s+([A-Za-z][\w\-]+(?:\s+[A-Za-z][\w\-]+)*)"#) {
            res.doctor = m[0]
        }

        // --- Product / Case type ---
        if let m = capture(text, pattern: #"(?is)Product[:\s]+(.{3,120}?)\s*(?:Tooth|Charting|Documents|Case\s+Notes|Dr\.|$)"#) {
            res.product = m[0].trimmingCharacters(in: .whitespacesAndNewlines)
        } else if let m = capture(text, pattern: #"(?i)(RPD\s*\-\s*[^\n]+|Template/Vacuformed\s*\(\d+\)|Retainer[^\n]*)"#) {
            res.product = m[0].trimmingCharacters(in: .whitespacesAndNewlines)
        }

        res.caseType = classifyCaseType(from: res.product)

        // --- Tooth / Arch ---
        if let m = capture(text, pattern: #"(?im)^Tooth\s*#?\s*[:\-]?\s*([^\n]+)"#) {
            res.tooth = expandToothField(m[0])
        } else if lower.contains("upper arch") || lower.contains("upper") && !lower.contains("lower") {
            res.tooth = ["upper"]
        } else if lower.contains("lower arch") || lower.contains("lower") {
            res.tooth = ["lower"]
        }

        // --- Shade (simple) ---
        if let m = capture(text, pattern: #"(?i)Shade[:\s]+([A-Z][0-9])"#) { res.shade = m[0].uppercased() }

        // --- Requested return date ---
        if let d = parseAnyDate(afterLabel: "Requested Return", in: text) { res.requestedReturnDate = d }

        // --- Received stamp date (e.g., OCT 23 2025) ---
        if let d = parseStampedMonthDate(text) { res.receivedDate = d }

        // --- Raw RX block (bounded) ---
        if let m = capture(text, pattern: #"(?is)(?:RX|Instructions?)[:\s]*([\s\S]{0,800})$"#) {
            res.rxInstructionsRaw = m[0].trimmingCharacters(in: .whitespacesAndNewlines)
        }

        return res
    }

    // Expand tokens like "03 12-14 lower" -> ["03","12","13","14"] or ["lower"]
    private static func expandToothField(_ s: String) -> [String] {
        let cleaned = s.replacingOccurrences(of: ",", with: " ").replacingOccurrences(of: ";", with: " ")
        var out: [String] = []
        for token in cleaned.split(separator: " ") {
            let t = token.trimmingCharacters(in: .whitespacesAndNewlines)
            if t.isEmpty { continue }
            if let m = capture(t, pattern: #"(?i)^(upper|lower)$"#) {
                out.append(m[0].lowercased()); continue
            }
            if let m = capture(t, pattern: #"^(\d{1,2})-(\d{1,2})$"#) {
                if let a = Int(m[0]), let b = Int(m[1]), a <= b {
                    for n in a...b { out.append(String(format: "%02d", n)) }
                    continue
                }
            }
            if let _ = capture(t, pattern: #"^(0?[1-9]|1[0-9]|2[0-9]|3[0-2])$"#) {
                let n = Int(t) ?? 0
                out.append(String(format: "%02d", n)); continue
            }
        }
        return out.isEmpty ? [] : out
    }

    private static func classifyCaseType(from product: String?) -> String? {
        guard let p = product?.lowercased() else { return nil }
        if p.contains("rpd") { return "RPD" }
        if p.contains("template") || p.contains("vacuform") || p.contains("retainer") { return "Retainer" }
        if p.contains("crown") { return "Crown" }
        if p.contains("implant") { return "Implant" }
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
        // Try "Requested Return" line: capture the rest of the line
        if let m = capture(s, pattern: #"(?is)\b\#(label)#\b[^\n]*?([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4})"#.replacingOccurrences(of: "#(label)#", with: label)) {
            return parseDate(m[0])
        }
        return nil
    }

    private static func parseDate(_ s: String) -> Date? {
        let str = s.trimmingCharacters(in: .whitespacesAndNewlines)
        let df = DateFormatter(); df.locale = Locale(identifier: "en_US_POSIX")
        // ISO
        df.dateFormat = "yyyy-MM-dd"
        if let d = df.date(from: str) { return d }
        // M/D/Y
        df.dateFormat = "MM/dd/yyyy"
        if let d = df.date(from: str) { return d }
        // Month D, YYYY and Month D YYYY (October 29 2025)
        df.dateFormat = "MMMM d, yyyy"
        if let d = df.date(from: str) { return d }
        df.dateFormat = "MMMM d yyyy"
        if let d = df.date(from: str) { return d }
        // Abbrev month stamp: OCT 23 2025
        df.dateFormat = "MMM d yyyy"
        df.locale = Locale(identifier: "en_US_POSIX")
        if let d = df.date(from: str.capitalized) { return d }
        return nil
    }

    private static func parseStampedMonthDate(_ s: String) -> Date? {
        if let m = capture(s, pattern: #"(?i)\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s+\d{1,2}\s+\d{4}\b"#) {
            return parseDate(m[0])
        }
        return nil
    }

    // Convenience: return all matches for a pattern (not used now but kept for parity)
    private static func captureAll(_ s: String, pattern: String) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = s as NSString
        let matches = re.matches(in: s, options: [], range: NSRange(location: 0, length: ns.length))
        let vals = matches.map { ns.substring(with: $0.range(at: 1)) }
        return vals.isEmpty ? nil : vals
    }
}
