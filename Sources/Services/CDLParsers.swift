import Foundation

struct CDLParseResult {
    var patientId: String?
    var patientLastName: String?
    var patientFirstName: String?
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
    var blockingIssue: String?
}

enum CDLFreeTextParser {

    static func parse(text: String) -> CDLParseResult {
        var res = CDLParseResult()
        let normalized = normalizeWhitespace(text)
        let lower = normalized.lowercased()
        let lines = nonEmptyLines(from: normalized)
        let draftDetected = containsDraftMarker(in: normalized)
        res.ocrTextRaw = text

        if let parsedDigital = extractDigitalCase(from: normalized, lines: lines) {
            res.digitalCase = parsedDigital
        } else if lower.contains("digital: yes") || lower.contains("digital case yes") {
            res.digitalCase = true
        } else if lower.contains("digital: no") || lower.contains("digital case no") {
            res.digitalCase = false
        }

        res.docCaseId = extractDocCaseId(from: normalized)

        let last4 = extractLast4(from: normalized, lines: lines)
        if let (last, first) = extractPatientName(from: normalized, lines: lines) {
            let cleanLast = sanitizeName(last, forceUppercase: true)
            let cleanFirst = sanitizeName(first, forceUppercase: false)
            res.patientLastName = cleanLast
            res.patientFirstName = cleanFirst
            if let last4 {
                res.patientId = "\(cleanLast), \(cleanFirst.prefix(1).uppercased())\(last4)"
                res.label = LabelBuilder.panLabel(lastName: cleanLast, firstName: cleanFirst, last4: last4)
            }
        } else if let identity = extractPatientIdentityFallback(from: normalized, lines: lines) {
            res.patientLastName = identity.last
            res.patientId = "\(identity.last), \(identity.firstInitial)\(identity.last4)"
            res.label = LabelBuilder.panLabel(lastName: identity.last, firstName: identity.firstInitial, last4: identity.last4)
        }

        if let doctor = extractDoctor(from: normalized, lines: lines) {
            res.doctor = doctor
        }

        if let product = extractProduct(from: normalized, lines: lines) {
            res.product = product
        }
        res.caseType = classifyCaseType(from: res.product ?? normalized)

        let toothCandidates: [String?] = [
            // Single-line: "Tooth: 13" / "Teeth: 11 13 14"
            capture(normalized, pattern: #"(?im)^\s*(?:Tooth|Teeth)\s*#?\s*[:\-]?\s*([^\n]+)"#)?[0],
            // Multi-line: "Tooth #" label followed by value on later line(s)
            valueAfterToothLabel(in: lines),
            // Multi-line tooth blocks sometimes span more than one line
            extractToothBlock(in: lines),
            // OCR may place tooth values near crown/implant charting lines
            extractToothNearChartingNotes(in: lines)
        ]
        for candidate in toothCandidates {
            guard let candidate else { continue }
            let expanded = expandToothField(candidate)
            if !expanded.isEmpty {
                res.tooth = expanded
                break
            }
        }
        if res.tooth == nil {
            let hasUpperJaw = lower.contains("upper arch") || lower.contains("upper jaw")
            let hasLowerJaw = lower.contains("lower arch") || lower.contains("lower jaw")
            if hasUpperJaw || hasLowerJaw {
                var jaws: [String] = []
                if hasUpperJaw { jaws.append("Upper Jaw") }
                if hasLowerJaw { jaws.append("Lower Jaw") }
                res.tooth = jaws
            }
        }

        if let shade = extractShade(from: normalized, lines: lines) {
            res.shade = shade
        }

        for label in ["Requested Return", "Return Date", "Due Date", "Date Needed", "Need By"] {
            if let d = parseAnyDate(afterLabel: label, in: normalized) {
                res.requestedReturnDate = d
                break
            }
        }

        if res.requestedReturnDate == nil {
            let pattern = #"(?i)\b([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/(?:\d{2}|\d{4})|\d{1,2}-\d{1,2}-(?:\d{2}|\d{4}))\b"#
            if let matches = captureAll(normalized, pattern: pattern) {
                let dates = matches.compactMap(parseDate)
                res.requestedReturnDate = dates.max()
            }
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
        if draftDetected {
            res.blockingIssue = "RX is marked DRAFT. Do not enter this case until the doctor submits it online."
        }
        if !missing.isEmpty {
            res.warning = "Needs review: missing \(missing.joined(separator: ", "))."
        }
        res.needsReview = draftDetected || !missing.isEmpty

        return res
    }

    private static func containsDraftMarker(in text: String) -> Bool {
        capture(text, pattern: #"(?i)\bdraft\b"#) != nil
    }

    private static func extractLast4(from text: String, lines: [String]) -> String? {
        let patterns = [
            #"(?:\*{2,})(\d{4})"#,
            #"(?i)\b(?:DoD|EDIPI|Patient(?:\s*ID)?)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*(?:\*{0,12}|X{0,12})?(\d{4})\b"#,
            #"(?i)\b(?:DoD|Patient(?:\s*ID)?)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*(?:\*{0,12})?(\d{4})\b"#,
            #"(?i)\b(?:last\s*4|last4)\s*[:\-]?\s*(\d{4})\b"#,
            #"(?is)Patient'?s?\s+Nam[e]?\s*\(\s*Last\s*,\s*[A-Za-z][A-Za-z'\-]{1,}\s*,\s*[A-Za-z][A-Za-z'\-]{1,}\s+([0-9]{4})\s*First"#,
            #"(?im)^\s*Patient'?s?\s+Nam[e]?[^\n\r]*\n+\s*[A-Za-z0-9'\-]{2,}\s*,\s*[A-Za-z0-9'\-]{1,}(?:\s+[A-Za-z0-9'\-]{1,})*\s+([0-9]{4})\s*$"#
        ]
        for pattern in patterns {
            if let m = capture(text, pattern: pattern) {
                return m[0]
            }
        }

        if let dodLast4 = DodIdParser.extractLast4(from: text) {
            return dodLast4
        }

        for i in lines.indices {
            let lower = lines[i].lowercased()
            let hasExplicitNameLabel =
                lower.contains("patient name")
                || lower.contains("patient nam")
                || lower.contains("patient's name")
                || lower.contains("patient's nam")
            guard hasExplicitNameLabel else { continue }

            let upper = min(i + 3, lines.count - 1)
            guard upper > i else { continue }
            for j in (i + 1)...upper {
                let candidate = lines[j]
                if capture(
                    candidate,
                    pattern: #"(?i)^\s*[A-Za-z0-9'\-]{2,}\s*,\s*[A-Za-z0-9'\-]{1,}(?:\s+[A-Za-z0-9'\-]{1,})*\s+([0-9]{4})\s*$"#
                ) != nil,
                   let m = capture(candidate, pattern: #"(?i)\b([0-9]{4})\b"#), m.count >= 1 {
                    return m[0]
                }
            }
        }

        return nil
    }

    private static func extractPatientName(from text: String, lines: [String]) -> (last: String, first: String)? {
        // Explicit OCR form example:
        // "Patient's Name (Last, Olivas, Sergio 4926 First)"
        if let m = capture(
            text,
            pattern: #"(?is)Patient'?s?\s+Nam[e]?\s*\(\s*Last\s*,\s*([A-Za-z][A-Za-z'\-]{1,})\s*,\s*([A-Za-z][A-Za-z'\-]{1,}(?:\s+[A-Za-z][A-Za-z'\-]{1,})*)(?:\s+\d{2,})?\s*First"#
        ), m.count >= 2 {
            let last = m[0]
            let first = m[1]
            if isLikelyPatientName(last: last, first: first) {
                return (last, first)
            }
        }

        // Common table format where the value is on the next line:
        // Patient's Name (Last, First)
        // OLIVAS, SERGIO
        if let m = capture(
            text,
            pattern: #"(?is)Patient'?s?\s+Nam[e]?[^\n\r]*\n+\s*([A-Za-z0-9'\-]{2,})\s*,\s*([A-Za-z0-9'\-]{1,})(?:\s+[A-Za-z0-9'\-]{1,})*"#
        ), m.count >= 2 {
            let last = m[0]
            let first = m[1]
            if isLikelyPatientName(last: last, first: first) {
                return (last, first)
            }
        }

        // Prefer explicit patient-name fields to avoid address fallback like "Dallas, TX".
        let patterns = [
            #"(?im)Patient'?s?\s+Nam[e]?(?:\s*\(.*?\))?\s*[:\-]?\s*(?:Last,?\s*)?([A-Za-z0-9][A-Za-z0-9'\-]{1,})\s*,\s*(?:First,?\s*)?([A-Za-z0-9][A-Za-z0-9'\-]{1,})"#,
            #"(?im)^\s*Patient\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9'\-]{1,})\s*,\s*([A-Za-z0-9][A-Za-z0-9'\-]{1,})"#
        ]

        for pattern in patterns {
            if let m = capture(text, pattern: pattern), m.count >= 2 {
                let last = m[0]
                let first = m[1]
                if isLikelyPatientName(last: last, first: first) {
                    return (last, first)
                }
            }
        }

        for line in lines {
            if line.lowercased().contains("patient") && line.contains(",") {
                if let parsed = parsePatientNameLine(line) {
                    return parsed
                }
            }
        }

        // OCR sometimes splits "Patient" and the actual name across adjacent lines.
        for i in lines.indices {
            let line = lines[i].lowercased()
            let isGenericPatientLabel = line == "patient" || line.hasPrefix("patient:")
            let hasExplicitNameLabel =
                line.contains("patient name")
                || line.contains("patient nam")
                || line.contains("patient's name")
                || line.contains("patient's nam")
            let looksLikePatientLabel = isGenericPatientLabel || hasExplicitNameLabel
            guard looksLikePatientLabel else { continue }

            let upper = min(i + 3, lines.count - 1)
            if upper <= i { continue }
            for j in (i + 1)...upper {
                let candidate = lines[j]
                if let parsed = parsePatientNameLine(candidate) {
                    return parsed
                }
                // Only allow "Last First" fallback when label explicitly says patient name.
                if hasExplicitNameLabel,
                   let m = capture(
                    candidate,
                    pattern: #"(?i)^\s*([A-Za-z0-9][A-Za-z0-9'\-]{1,})\s+([A-Za-z0-9][A-Za-z0-9'\-]{1,})\b"#
                   ), m.count >= 2 {
                    let last = m[0]
                    let first = m[1]
                    if isLikelyPatientName(last: last, first: first) {
                        return (last, first)
                    }
                }
            }
        }
        if let fallback = fallbackPatientNameCandidate(from: text) {
            return fallback
        }
        return nil
    }

    private static func parsePatientNameLine(_ line: String) -> (last: String, first: String)? {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.contains(",") else { return nil }
        let parts = trimmed.split(separator: ",", maxSplits: 1, omittingEmptySubsequences: true)
        guard parts.count == 2 else { return nil }
        let rawLast = String(parts[0])
        let rawRight = String(parts[1])
        let cleanedRight = sanitizeName(rawRight, forceUppercase: false)
        let first = cleanedRight
            .split(separator: " ")
            .map(String.init)
            .first ?? ""
        let last = sanitizeName(rawLast, forceUppercase: true)
        guard !first.isEmpty, !last.isEmpty else { return nil }
        guard isLikelyPatientName(last: last, first: first) else { return nil }
        return (last, first)
    }

    private static func extractPatientIdentityFallback(from text: String, lines: [String]) -> (last: String, firstInitial: String, last4: String)? {
        let prioritizedPatterns = [
            #"(?im)\b(?:Patient(?:\s*(?:ID|Label))?|Pt\.?\s*ID)\s*[:\-]?\s*([A-Za-z][A-Za-z'\-]{1,})\s*,\s*([A-Za-z])\s*([0-9]{4})\b"#,
            #"(?im)\b([A-Za-z][A-Za-z'\-]{1,})\s*,\s*([A-Za-z])\s*([0-9]{4})\b"#
        ]

        for pattern in prioritizedPatterns {
            if let m = capture(text, pattern: pattern), m.count >= 3 {
                let last = sanitizeName(m[0], forceUppercase: true)
                let first = sanitizeName(m[1], forceUppercase: false)
                let digits = String(m[2].filter(\.isNumber).prefix(4))
                guard digits.count == 4 else { continue }
                guard isLikelyPatientName(last: last, first: first) else { continue }
                return (last: last, firstInitial: String(first.prefix(1)).uppercased(), last4: digits)
            }
        }

        for line in lines {
            guard line.contains(",") else { continue }
            if let m = capture(line, pattern: #"(?i)\b([A-Za-z][A-Za-z'\-]{1,})\s*,\s*([A-Za-z])\s*([0-9]{4})\b"#), m.count >= 3 {
                let last = sanitizeName(m[0], forceUppercase: true)
                let first = sanitizeName(m[1], forceUppercase: false)
                let digits = String(m[2].filter(\.isNumber).prefix(4))
                guard digits.count == 4 else { continue }
                guard isLikelyPatientName(last: last, first: first) else { continue }
                return (last: last, firstInitial: String(first.prefix(1)).uppercased(), last4: digits)
            }
        }
        return nil
    }

    private static func extractDoctor(from text: String, lines: [String]) -> String? {
        // Prefer explicit line-level doctor/provider extraction, which is more resilient
        // when OCR joins neighboring column headers (e.g., "... Enclosures").
        for line in lines {
            if let parsed = doctorFromLabeledLine(line) {
                return parsed
            }
        }

        if let m = capture(
            text,
            pattern: #"(?im)^\s*(?:(?:Doctor|Provider|Dentist)|(?:Prescribing|Attending)\s+(?:Doctor|Provider|Dentist))\s*[:\-]?\s*(.+)$"#
        ), let candidate = normalizedDoctorCandidate(m[0]) {
            return candidate
        }

        if let m = capture(
            text,
            pattern: #"(?im)^\s*(?:From|Dr\.?)\s+(.+)$"#
        ), let candidate = normalizedDoctorCandidate(m[0]) {
            return candidate
        }

        if let doctor = valueAfterLabel(in: lines, labels: ["doctor", "provider", "dentist"]) {
            return doctor
        }
        if let doctor = doctorFromHonorific(in: lines) {
            return doctor
        }
        return nil
    }

    private static func extractDigitalCase(from text: String, lines: [String]) -> Bool? {
        if let m = capture(
            text,
            pattern: #"(?is)\bDigital\s*C[a-z]{2,5}\??\s*[:\-]?\s*(YES|NO|Y|N|TRUE|FALSE)\b"#
        ) {
            return ["YES", "Y", "TRUE"].contains(m[0].uppercased())
        }

        for i in lines.indices {
            let lower = lines[i].lowercased()
            let hasDigitalLabel =
                lower.contains("digital case")
                || lower.contains("digital cas")
                || lower.contains("digital cace")
                || lower.contains("digital cax")
            guard hasDigitalLabel else { continue }

            let upper = min(i + 3, lines.count - 1)
            for j in i...upper {
                if let parsed = parseDigitalToken(from: lines[j]) {
                    return parsed
                }
            }
        }
        return nil
    }

    private static func parseDigitalToken(from line: String) -> Bool? {
        if capture(line, pattern: #"(?i)\b(YES|Y|TRUE)\b"#) != nil {
            return true
        }
        if capture(line, pattern: #"(?i)\b(NO|N|FALSE)\b"#) != nil {
            return false
        }
        return nil
    }

    private static func extractShade(from text: String, lines: [String]) -> String? {
        let inlinePatterns = [
            #"(?im)^\s*(?:Try[\s\-]?In\s+Tooth\s+Shade|Tooth\s+Shade|Shade)\s*[:\-]\s*([^\n]{1,40})$"#,
            #"(?im)^\s*(?:Gold\s+Color|Color)\s*[:\-]\s*([^\n]{1,40})$"#
        ]
        for pattern in inlinePatterns {
            if let m = capture(text, pattern: pattern),
               let normalized = normalizeShadeCandidate(m[0]) {
                return normalized
            }
        }

        let labelPattern = #"(?i)^\s*(?:Try[\s\-]?In\s+Tooth\s+Shade|Tooth\s+Shade|Shade|Gold\s+Color|Color)\s*[:\-]?\s*$"#
        for i in lines.indices {
            let line = lines[i].trimmingCharacters(in: .whitespacesAndNewlines)
            guard capture(line, pattern: labelPattern) != nil else { continue }
            let upper = min(i + 3, lines.count - 1)
            guard upper > i else { continue }
            for j in (i + 1)...upper {
                if let normalized = normalizeShadeCandidate(lines[j]) {
                    return normalized
                }
            }
        }

        // Fallback for compact inline OCR strings (e.g. "Gold Color: Yellow Gold")
        if let m = capture(text, pattern: #"(?i)\bGold\s+Color\s*[:\-]?\s*([A-Za-z][A-Za-z\s\-]{1,30})\b"#),
           let normalized = normalizeShadeCandidate(m[0]) {
            return normalized
        }

        // Narrative notes fallback (e.g. "final shade A2", "shade selected: A3.5")
        let narrativePatterns = [
            #"(?i)\b(?:final\s+shade|shade\s+selected|selected\s+shade|match(?:ed)?\s+shade|shade\s+match|shade\s+in\s+notes)\b\s*[:\-]?\s*([A-Za-z0-9\./\-\s]{1,30})"#,
            #"(?i)\b(?:shade|stump\s+shade|vita)\b[^A-Za-z0-9]{0,10}((?:A[1-4](?:\.5)?|B[1-4]|C[1-4]|D[2-4]))\b"#
        ]
        for pattern in narrativePatterns {
            if let m = capture(text, pattern: pattern),
               let normalized = normalizeShadeCandidate(m[0]) {
                return normalized
            }
        }

        if let code = canonicalShadeCode(from: text) {
            return code
        }

        return nil
    }

    private static func normalizeShadeCandidate(_ raw: String) -> String? {
        let stripped = raw
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"^[\-\:\s]+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"[\-\:\s]+$"#, with: "", options: .regularExpression)
        guard !stripped.isEmpty, stripped.count <= 30 else { return nil }

        let lowered = stripped.lowercased()
        let blockedPrefixes = [
            "product", "charting", "notes", "tooth", "digital", "class",
            "patient", "doctor", "ship", "requested", "follow up", "basis for"
        ]
        if blockedPrefixes.contains(where: { lowered.hasPrefix($0) }) {
            return nil
        }

        if let canonical = canonicalShadeCode(from: stripped) {
            return canonical
        }

        if capture(stripped, pattern: #"(?i)^[A-Za-z]+(?:[\s\-][A-Za-z]+){0,3}$"#) != nil {
            return stripped
                .split(separator: " ")
                .map { $0.lowercased().capitalized }
                .joined(separator: " ")
        }

        return nil
    }

    private static func canonicalShadeCode(from text: String) -> String? {
        if let m = capture(text, pattern: #"(?i)\b(A[1-4](?:\.5)?|B[1-4]|C[1-4]|D[2-4])\b"#) {
            return m[0].uppercased()
        }
        return nil
    }

    private static func extractProduct(from text: String, lines: [String]) -> String? {
        if let m = capture(text, pattern: #"(?im)^\s*(?:Product|Appliance|Case Type|Rx Type)\s*[:\-]\s*([^\n]{2,120})"#) {
            if let cleaned = cleanProductLine(m[0]) {
                return cleaned
            }
        }

        for i in lines.indices {
            let line = lines[i].trimmingCharacters(in: .whitespacesAndNewlines)
            let isLabel = isLikelyProductLabel(line)
            guard isLabel else { continue }

            if let inline = capture(line, pattern: #"(?i)^(?:Product|Appliance|Case Type|Rx Type)\s*[:\-]\s*(.+)$"#)?[0],
               let cleaned = cleanProductLine(inline) {
                return cleaned
            }

            let upper = min(i + 12, lines.count - 1)
            if upper <= i { continue }
            for j in (i + 1)...upper {
                let candidate = lines[j]
                let lowerCandidate = candidate.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                if lowerCandidate == "tooth #"
                    || lowerCandidate == "tooth"
                    || lowerCandidate == "teeth #"
                    || lowerCandidate == "teeth"
                    || lowerCandidate == "charting notes:"
                    || lowerCandidate == "charting notes" {
                    continue
                }
                if isLikelyProductLine(candidate), let cleaned = cleanProductLine(candidate) {
                    return cleaned
                }
                if isLikelyProductValueLine(candidate), let cleaned = cleanProductLine(candidate) {
                    return cleaned
                }
            }
        }

        if let m = capture(
            text,
            pattern: #"(?i)\b(FPD\s*-\s*[^\n]+|FPD\s+[^\n]{3,90}|RPD\s*-\s*[^\n]+|Template/Vacuformed\s*\(\d+\)|Retainer[^\n]*|Night\s*Guard[^\n]*|Flipper[^\n]*|Partial[^\n]*|Crown[^\n]*|Implant[^\n]*|Acrylic[^\n]*|CAD\s*Print\s*Model[^\n]*|Model\s*Rx[^\n]*|Porcelain[^\n]*Occlusion[^\n]*)"#
        ), let cleaned = cleanProductLine(m[0]) {
            return cleaned
        }

        for line in lines {
            if isLikelyProductLine(line), let cleaned = cleanProductLine(line) {
                return cleaned
            }
        }
        return nil
    }

    private static func extractDocCaseId(from text: String) -> String? {
        if let all = captureAll(text, pattern: #"(?i)\b(CN\d{4,}(?:\s*-\s*[A-Za-z0-9]{1,8})?)\b"#) {
            let normalized = all.map { $0.uppercased().replacingOccurrences(of: " ", with: "") }
            if let preferred = normalized.first(where: { $0.contains("-") }) {
                return preferred
            }
            if let first = normalized.first {
                return first
            }
        }
        if let m = capture(text, pattern: #"(?i)\bDOC\s*(?:ID)?\s*[:#]?\s*([A-Za-z0-9]{4,}(?:\s*-\s*[A-Za-z0-9]{1,8})?)\b"#) {
            return "DOC\(m[0].uppercased().replacingOccurrences(of: " ", with: ""))"
        }
        if let m = capture(text, pattern: #"(?i)\bDOC/CN\s*(?:ID)?\s*[:#\-]?\s*([A-Za-z0-9\-]{3,})\b"#) {
            return m[0].uppercased().replacingOccurrences(of: " ", with: "")
        }
        return nil
    }

    private static func sanitizeName(_ value: String, forceUppercase: Bool) -> String {
        let correctedOCR = value
            .replacingOccurrences(of: "0", with: "O")
            .replacingOccurrences(of: "1", with: "I")
            .replacingOccurrences(of: "5", with: "S")
            .replacingOccurrences(of: "8", with: "B")
        let cleaned = correctedOCR
            .replacingOccurrences(of: "\n", with: " ")
            .replacingOccurrences(of: #"[^\p{L}'\-\s]"#, with: " ", options: .regularExpression)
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

    private static func isLikelyNamePart(_ token: String) -> Bool {
        let cleaned = sanitizeName(token, forceUppercase: false)
            .components(separatedBy: .whitespaces)
            .first ?? ""
        if cleaned.isEmpty { return false }
        return capture(cleaned, pattern: #"(?i)^[A-Za-z][A-Za-z'\-]{1,}$"#) != nil
    }

    private static func isLikelyInitialOrNamePart(_ token: String) -> Bool {
        let cleaned = sanitizeName(token, forceUppercase: false)
            .components(separatedBy: .whitespaces)
            .first ?? ""
        if cleaned.isEmpty { return false }
        return capture(cleaned, pattern: #"(?i)^[A-Za-z][A-Za-z'\-]{0,}$"#) != nil
    }

    private static func isLikelyPatientName(last: String, first: String) -> Bool {
        guard isLikelyNamePart(last), isLikelyInitialOrNamePart(first) else { return false }
        guard !isNameLabelToken(last), !isNameLabelToken(first) else { return false }
        guard !containsPatientNameLabelText(last), !containsPatientNameLabelText(first) else { return false }

        let blocked: Set<String> = [
            "SHIP", "DATE", "DOCTOR", "PATIENT", "REQUESTED", "RETURN", "DIGITAL", "CASE",
            "DENTAL", "ELIGIBILITY", "CLASS", "FROM", "TO", "CENTRAL", "LABORATORY",
            "UPPER", "LOWER", "RIGHT", "LEFT", "CHARTING", "NOTES", "DOCUMENTS", "ATTACHED",
            "SIGNATURE", "LICENSE", "ENCLOSURES"
        ]

        let upperLast = sanitizeName(last, forceUppercase: true)
        let upperFirst = sanitizeName(first, forceUppercase: true)
        if blocked.contains(upperLast) || blocked.contains(upperFirst) {
            return false
        }
        return true
    }

    private static func containsPatientNameLabelText(_ token: String) -> Bool {
        let words = token
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z\s]"#, with: " ", options: .regularExpression)
            .split(separator: " ")
            .map(String.init)
        guard !words.isEmpty else { return false }
        let wordSet = Set(words)
        if wordSet.contains("PATIENT") || wordSet.contains("PATIENTS") {
            return true
        }
        return wordSet.contains("NAME") && (wordSet.contains("LAST") || wordSet.contains("FIRST"))
    }

    private static func isNameLabelToken(_ token: String) -> Bool {
        let t = token.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return t == "last" || t == "first" || t == "name"
    }

    private static func isLikelyDoctorName(_ candidate: String) -> Bool {
        let c = candidate.trimmingCharacters(in: .whitespacesAndNewlines)
        guard capture(c, pattern: #"(?i)^[A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){1,4}$"#) != nil else {
            return false
        }
        let banned: Set<String> = [
            "patient", "ship", "date", "estimated", "arrive",
            "return", "requested", "laboratory", "central", "dental",
            "va", "case", "notes", "first", "last", "signature", "license", "document", "attached"
        ]
        let tokens = c
            .split(separator: " ")
            .map { token in
                String(token)
                    .replacingOccurrences(of: #"[^\p{L}'\-]"#, with: "", options: .regularExpression)
                    .lowercased()
            }
            .filter { !$0.isEmpty }
        return !tokens.contains { banned.contains($0) }
    }

    private static func nonEmptyLines(from text: String) -> [String] {
        text
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    private static func cleanProductLine(_ value: String?) -> String? {
        guard let value else { return nil }
        let stripped = value
            .replacingOccurrences(of: #"^\s*(?:Product|Appliance|Case Type|Rx Type)\s*[:\-]?\s*"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"(?i)\s+Tooth\s*#?.*$"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard stripped.count >= 2 else { return nil }
        let lower = stripped.lowercased()
        let blockedExact: Set<String> = [
            "product", "tooth #", "tooth", "teeth #", "teeth", "charting notes", "enclosures"
        ]
        if blockedExact.contains(lower) { return nil }
        let blockedSubstrings = [
            "rx upload",
            "dental laboratory prescription form",
            "va central dental laboratory",
            "central dental laboratory"
        ]
        if blockedSubstrings.contains(where: { lower.contains($0) }) {
            return nil
        }
        return stripped
    }

    private static func isLikelyProductLine(_ line: String) -> Bool {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 3 else { return false }
        let lower = trimmed.lowercased()

        let excludedPrefixes = [
            "patient", "doctor", "provider", "ship date", "estimated", "requested return",
            "charting", "enclosures", "documents attached", "case notes",
            "tooth", "shade", "digital case", "class", "dental eligibility",
            "va central", "u.s.", "department", "from "
        ]
        if excludedPrefixes.contains(where: { lower.hasPrefix($0) }) {
            return false
        }
        let excludedContains = [
            "rx upload",
            "dental laboratory prescription form",
            "central dental laboratory"
        ]
        if excludedContains.contains(where: { lower.contains($0) }) {
            return false
        }

        let productKeywords = [
            "fpd", "rpd", "crown", "bridge", "implant", "retainer",
            "night guard", "guard", "flipper", "partial", "denture",
            "vacuformed", "vacuform", "template", "porcelain", "zirconia",
            "pfm", "occlusion", "abutment", "acrylic", "cad", "model rx", "print model"
        ]
        if productKeywords.contains(where: { lower.contains($0) }) {
            return true
        }

        if capture(trimmed, pattern: #"(?i)\b(?:FPD|RPD)\b"#) != nil {
            return true
        }

        return false
    }

    private static func isLikelyProductLabel(_ line: String) -> Bool {
        let lower = line.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let exact = ["product", "appliance", "case type", "rx type"]
        if exact.contains(lower) { return true }
        if exact.contains(where: { lower.hasPrefix($0 + ":") || lower.hasPrefix($0 + "-") }) { return true }
        // OCR misspellings of "product"
        if capture(lower, pattern: #"^prod[a-z]{0,3}$"#) != nil { return true }
        if lower.hasPrefix("prod") && lower.count <= 12 { return true }
        return false
    }

    private static func isLikelyProductValueLine(_ line: String) -> Bool {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 3, trimmed.count <= 120 else { return false }
        guard trimmed.contains(where: \.isLetter) else { return false }

        let lower = trimmed.lowercased()
        let blockedPrefixes = [
            "please ", "doctor", "provider", "patient", "ship date", "estimated",
            "requested return", "enclosures", "charting", "documents attached", "case notes",
            "digital case", "class", "dental eligibility", "tooth", "shade"
        ]
        if blockedPrefixes.contains(where: { lower.hasPrefix($0) }) {
            return false
        }

        if capture(trimmed, pattern: #"^\d{1,2}(?:\s*-\s*\d{1,2})?(?:[\s,]+\d{1,2}(?:\s*-\s*\d{1,2})?)*$"#) != nil {
            return false
        }

        return true
    }

    private static func valueAfterToothLabel(in lines: [String]) -> String? {
        let labels = ["tooth #", "tooth", "teeth #", "teeth"]
        for i in lines.indices {
            let raw = lines[i].trimmingCharacters(in: .whitespacesAndNewlines)
            let lower = raw.lowercased()
            let hasToothLabel = capture(lower, pattern: #"\b(?:tooth|teeth)\s*#?\b"#) != nil && !lower.contains("tooth shade")
            let isLabel = labels.contains(lower) || labels.contains(where: { lower.hasPrefix($0 + ":") || lower.hasPrefix($0 + "-") }) || hasToothLabel
            guard isLabel else { continue }

            if let inline = capture(raw, pattern: #"(?i)\b(?:Tooth|Teeth)\s*#?\s*(?!Shade\b)[:\-]?\s*(.+)$"#)?[0] {
                let value = inline.trimmingCharacters(in: .whitespacesAndNewlines)
                if isLikelyToothValueLine(value) {
                    return value
                }
            }

            let upper = min(i + 8, lines.count - 1)
            if upper <= i { continue }
            for j in (i + 1)...upper {
                let candidate = lines[j].trimmingCharacters(in: .whitespacesAndNewlines)
                let lowerCandidate = candidate.lowercased()
                if isToothSectionBoundary(lowerCandidate) {
                    break
                }
                if lowerCandidate.contains("charting notes") {
                    continue
                }
                if !expandToothField(candidate).isEmpty {
                    return candidate
                }
            }
        }
        return nil
    }

    private static func isToothSectionBoundary(_ lower: String) -> Bool {
        let boundaries = [
            "documents attached", "case notes", "requested return", "patient's name",
            "patient name", "dental eligibility", "digital case", "doctor", "provider"
        ]
        return boundaries.contains(where: { lower.contains($0) })
    }

    private static func isLikelyToothNumberLine(_ line: String) -> Bool {
        let normalized = line
            .replacingOccurrences(of: "\u{2013}", with: "-")
            .replacingOccurrences(of: "\u{2014}", with: "-")
            .replacingOccurrences(of: "\u{2012}", with: "-")
            .replacingOccurrences(of: "\u{2212}", with: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if normalized.isEmpty || normalized.count > 48 { return false }
        return capture(
            normalized,
            pattern: #"^#?\d{1,2}\*?(?:\s*-\s*#?\d{1,2}\*?)?(?:[\s,]+#?\d{1,2}\*?(?:\s*-\s*#?\d{1,2}\*?)?)*[.]?$"#
        ) != nil
    }

    private static func isDirectionalToothLine(_ line: String) -> Bool {
        capture(
            line.trimmingCharacters(in: .whitespacesAndNewlines),
            pattern: #"(?i)^(?:upper|lower)(?:\s+(?:arch|jaw))?(?:\s*(?:,|/|&|and|\s)\s*(?:upper|lower)(?:\s+(?:arch|jaw))?)*[.]?$"#
        ) != nil
    }

    private static func isLikelyToothValueLine(_ line: String) -> Bool {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty || trimmed.count > 48 { return false }
        if trimmed.lowercased().contains("charting") { return false }
        if isDirectionalToothLine(trimmed) { return true }
        if capture(trimmed, pattern: #"^#?\d{1,2}\*?(?:\s*-\s*#?\d{1,2}\*?)?(?:[\s,]+#?\d{1,2}\*?(?:\s*-\s*#?\d{1,2}\*?)?)*[.]?$"#) != nil {
            return true
        }
        return false
    }

    /// When OCR outputs a multi-line tooth section, e.g.:
    /// "Tooth #" then next line "11 13 14".
    /// This is a more aggressive collector than valueAfterToothLabel (it can grab multiple lines).
    private static func extractToothBlock(in lines: [String]) -> String? {
        let headers = ["tooth #", "tooth#", "tooth", "teeth #", "teeth"]

        func isHeader(_ s: String) -> Bool {
            let low = s.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if headers.contains(low) { return true }
            if low.contains("tooth shade") { return false }
            return capture(low, pattern: #"\b(?:tooth|teeth)\s*#?\b"#) != nil
        }

        func isStop(_ s: String) -> Bool {
            let low = s.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if low.isEmpty { return true }
            let stopPrefixes = [
                "shade", "tooth shade", "product", "charting", "charting notes", "documents", "case notes",
                "requested return", "ship date", "estimated", "privacy", "doctor", "patient",
                "digital case", "class", "arch"
            ]
            return stopPrefixes.contains { low.hasPrefix($0) }
        }

        for i in lines.indices {
            let line = lines[i]
            guard isHeader(line) else { continue }

            var collected: [String] = []
            var j = i + 1
            while j < lines.count {
                let next = lines[j].trimmingCharacters(in: .whitespacesAndNewlines)
                if isStop(next) { break }

                if !expandToothField(next).isEmpty {
                    collected.append(next)
                }

                if collected.count >= 3 { break }
                j += 1
            }

            let block = collected.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
            if !expandToothField(block).isEmpty { return block }
        }

        return nil
    }

    /// Fallback: if we see a charting/product line mentioning crown/implant, and the
    /// next line is a lone tooth number (e.g. "13"), treat that as the tooth.
    private static func extractToothNearChartingNotes(in lines: [String]) -> String? {
        func isAnchor(_ s: String) -> Bool {
            let low = s.lowercased()
            return low.hasPrefix("charting notes") || low.contains("crown") || low.contains("implant")
        }

        func isStop(_ s: String) -> Bool {
            let low = s.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if low.isEmpty { return true }
            let stopPrefixes = [
                "shade", "tooth shade", "product", "documents", "case notes",
                "requested return", "ship date", "estimated", "privacy", "doctor", "patient",
                "digital case", "class"
            ]
            return stopPrefixes.contains { low.hasPrefix($0) }
        }

        for i in lines.indices {
            let line = lines[i].trimmingCharacters(in: .whitespacesAndNewlines)
            guard isAnchor(line) else { continue }

            if !expandToothField(line).isEmpty {
                return line
            }

            var collected: [String] = []
            var j = i + 1
            while j < lines.count {
                let next = lines[j].trimmingCharacters(in: .whitespacesAndNewlines)
                if isStop(next) { break }

                if !expandToothField(next).isEmpty {
                    collected.append(next)
                }

                if collected.count >= 2 { break }
                j += 1
            }

            let block = collected.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
            if !expandToothField(block).isEmpty { return block }
        }

        return nil
    }

    private static func valueAfterLabel(in lines: [String], labels: [String]) -> String? {
        let labelSet = Set(labels.map { $0.lowercased() })
        for i in lines.indices {
            let line = lines[i].lowercased()
            if labelSet.contains(line) || labels.contains(where: { line.hasPrefix($0.lowercased() + ":") }) {
                let current = lines[i]
                if let inlineRaw = capture(current, pattern: #"(?i)^(?:doctor|provider|dentist)\s*[:\-]?\s*(.+)$"#)?[0],
                   let inline = normalizedDoctorCandidate(inlineRaw) {
                    return inline
                }
                let upper = min(i + 5, lines.count - 1)
                if upper > i {
                    for j in (i + 1)...upper {
                        let candidate = lines[j]
                        let lower = candidate.lowercased()
                        if lower == "patient" || lower.contains("ship date") || lower.contains("estimated") {
                            continue
                        }
                        if let parsed = normalizedDoctorCandidate(candidate) {
                            return parsed
                        }
                        if isLikelyDoctorName(candidate) {
                            return candidate
                        }
                    }
                }
            }
        }
        return nil
    }

    private static func doctorFromLabeledLine(_ line: String) -> String? {
        guard let raw = capture(
            line,
            pattern: #"(?i)^\s*(?:(?:Doctor|Provider|Dentist)|(?:Prescribing|Attending)\s+(?:Doctor|Provider|Dentist))\s*[:\-]?\s*(.+)$"#
        )?[0] else {
            return nil
        }
        return normalizedDoctorCandidate(raw)
    }

    private static func normalizedDoctorCandidate(_ raw: String) -> String? {
        let compact = raw
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !compact.isEmpty else { return nil }

        let stopTokens: Set<String> = [
            "ENCLOSURES", "PATIENT", "SHIP", "DATE", "ESTIMATED", "ARRIVE", "REQUESTED", "RETURN",
            "DIGITAL", "CASE", "CLASS", "DOCUMENTS", "ATTACHED", "CHARTING", "NOTES",
            "PRODUCT", "TOOTH", "SHADE", "SIGNATURE", "LICENSE", "FROM", "TO",
            "DDS", "DMD", "MD", "DO", "NPI", "DEA"
        ]

        var tokens: [String] = []
        for token in compact.split(separator: " ") {
            let cleaned = String(token)
                .replacingOccurrences(of: #"[^\p{L}'\-]"#, with: "", options: .regularExpression)
            guard !cleaned.isEmpty else { continue }
            if stopTokens.contains(cleaned.uppercased()) {
                break
            }
            tokens.append(cleaned)
            if tokens.count >= 5 {
                break
            }
        }

        guard tokens.count >= 2 else { return nil }
        let candidate = tokens.joined(separator: " ")
        return isLikelyDoctorName(candidate) ? candidate : nil
    }

    private static func doctorFromHonorific(in lines: [String]) -> String? {
        for line in lines {
            guard let m = capture(line, pattern: #"(?i)\bDr\.?\s+([A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*){0,3})\b"#),
                  let rawName = m.first else { continue }
            let candidate = "Dr \(rawName)"
            if let normalized = normalizedDoctorCandidate(candidate) {
                return normalized
            }
            if isLikelyDoctorName(candidate) {
                return candidate
            }
        }
        return nil
    }

    private static func fallbackPatientNameCandidate(from text: String) -> (last: String, first: String)? {
        guard let re = try? NSRegularExpression(pattern: #"(?i)\b([A-Za-z0-9][A-Za-z0-9'\-]{1,})\s*,\s*([A-Za-z0-9][A-Za-z0-9'\-]{1,})\b"#) else {
            return nil
        }
        let ns = text as NSString
        let matches = re.matches(in: text, options: [], range: NSRange(location: 0, length: ns.length))

        let stateCodes: Set<String> = [
            "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME",
            "MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA",
            "RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC","PR"
        ]

        for match in matches {
            guard match.numberOfRanges >= 3 else { continue }
            let rawLast = ns.substring(with: match.range(at: 1))
            let rawFirst = ns.substring(with: match.range(at: 2))
            let last = sanitizeName(rawLast, forceUppercase: true)
            let first = sanitizeName(rawFirst, forceUppercase: false)

            guard isLikelyPatientName(last: last, first: first) else {
                continue
            }
            let firstUpper = first.uppercased()
            if stateCodes.contains(firstUpper) {
                continue
            }

            let contextStart = max(0, match.range.location - 120)
            let contextLen = min(ns.length - contextStart, 240)
            let context = ns.substring(with: NSRange(location: contextStart, length: contextLen)).lowercased()
            let nearPatientLabel = context.contains("patient") || context.contains("last, first") || context.contains("patient's nam") || context.contains("patient name")

            if nearPatientLabel {
                return (last, first)
            }
        }
        return nil
    }

    private static func expandToothField(_ s: String) -> [String] {
        let cleaned = s
            .replacingOccurrences(of: "\u{2013}", with: "-")
            .replacingOccurrences(of: "\u{2014}", with: "-")
            .replacingOccurrences(of: "\u{2012}", with: "-")
            .replacingOccurrences(of: "\u{2212}", with: "-")
            .replacingOccurrences(of: "/", with: " ")
            .replacingOccurrences(of: "&", with: " ")
            .replacingOccurrences(of: ",", with: " ")
            .replacingOccurrences(of: ";", with: " ")
            .replacingOccurrences(of: "#", with: " ")
        var out: [String] = []
        for token in cleaned.split(separator: " ") {
            let t = String(token)
                .trimmingCharacters(in: .whitespacesAndNewlines)
                .replacingOccurrences(of: #"[^\p{L}\p{N}\-]"#, with: "", options: .regularExpression)
            if t.isEmpty { continue }
            if let m = capture(t, pattern: #"(?i)^(upper|lower)(?:arch|jaw)?$"#) {
                out.append(m[0].lowercased() == "upper" ? "Upper Jaw" : "Lower Jaw")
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
        // Dedupe, preserve order
        var seen = Set<String>()
        var deduped: [String] = []
        for x in out {
            if seen.insert(x).inserted { deduped.append(x) }
        }
        return deduped
    }

    private static func classifyCaseType(from text: String?) -> String? {
        guard let t = text?.lowercased() else { return nil }
        if CDLCaseClassificationService.derivedCaseType(fromProduct: text) == CDLCaseClassificationService.dentureRPDComboCaseType {
            return CDLCaseClassificationService.dentureRPDComboCaseType
        }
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
        let pattern = #"(?is)\b#(label)#\b[\s:\-]*([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/(?:\d{2}|\d{4})|\d{1,2}-\d{1,2}-(?:\d{2}|\d{4}))"#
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

    private static func captureAll(_ s: String, pattern: String, options: NSRegularExpression.Options = []) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern, options: options) else { return nil }
        let ns = s as NSString
        let matches = re.matches(in: s, options: [], range: NSRange(location: 0, length: ns.length))
        let vals = matches.compactMap { m -> String? in
            let r = m.range(at: 1)
            if r.location == NSNotFound { return nil }
            return ns.substring(with: r)
        }
        return vals.isEmpty ? nil : vals
    }
}
