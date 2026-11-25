import Foundation

struct LabCardStructuredScanResult {
    let patientResolution: LabPatientResolution?
    let doctorName: String?
    let matchedKnownDoctor: Bool
    let confidence: Float
    let warnings: [String]
    let debugEvidence: [LabCardFieldEvidence]
    var patientReasonCodes: [String] = []
    var conflictingPatientReadings: [String] = []
}

enum LabCardSemanticResolver {
    private enum PatientNameOrder: Hashable {
        case explicitLastFirst
        case inferredLastFirst
        case inferredFirstLast
    }

    private struct ParsedPatientName: Hashable {
        let lastName: String
        let firstInitial: String?
        let order: PatientNameOrder

        var canCreateUnknownPatient: Bool {
            order != .inferredFirstLast
        }
    }

    private struct IdentifierResolution {
        let last4: String?
        let ambiguous: Bool
        var score: Int = 0
    }

    private struct IdentifierCandidate {
        let last4: String
        let score: Int
    }

    private struct DoctorMatch {
        let name: String?
        let matchedKnownDoctor: Bool
        let ambiguousAlias: String?
        let confidence: Float?
    }

    static func resolve(
        evidence: [LabCardFieldEvidence],
        patients: [Patient],
        knownDoctors: [String]
    ) -> LabCardStructuredScanResult {
        let patientEvidence = evidence.filter { $0.field == .patientName }
        let identifierEvidence = evidence.filter { $0.field == .patientIdentifier }
        let dentistEvidence = evidence.filter { $0.field == .dentist }

        let patient = resolvePatient(
            patientNameEvidence: patientEvidence,
            patientIdentifierEvidence: identifierEvidence,
            patients: patients
        )
        let doctor = resolveDoctor(
            dentistEvidence: dentistEvidence,
            knownDoctors: knownDoctors
        )

        var warnings: [String] = []
        if let warning = patient.warning { warnings.append(warning) }
        if patient.resolution == nil, patient.warning == nil { warnings.append("Patient needs confirmation.") }
        if patientEvidence.contains(where: { $0.source == .unlabeledRegion }) {
            warnings.append("Patient name read without its label; check it.")
        }
        if let ambiguousAlias = doctor.ambiguousAlias {
            warnings.append("Doctor needs confirmation: \(ambiguousAlias) matches more than one saved doctor.")
        } else if doctor.name == nil, !dentistEvidence.isEmpty {
            warnings.append("Doctor needs confirmation.")
        }

        let confidenceInputs = [patient.confidence, doctor.confidence].compactMap { $0 }
        let confidence = confidenceInputs.isEmpty
            ? Float(0)
            : confidenceInputs.reduce(0, +) / Float(confidenceInputs.count)

        return LabCardStructuredScanResult(
            patientResolution: patient.resolution,
            doctorName: doctor.name,
            matchedKnownDoctor: doctor.matchedKnownDoctor,
            confidence: confidence,
            warnings: uniqueWarnings(warnings),
            debugEvidence: evidence,
            patientReasonCodes: patient.reasons,
            conflictingPatientReadings: patient.readings
        )
    }

    private struct PatientOutcome {
        let resolution: LabPatientResolution?
        var warning: String? = nil
        var confidence: Float? = nil
        var reasons: [String] = []
        var readings: [String] = []
    }

    private static func resolvePatient(
        patientNameEvidence: [LabCardFieldEvidence],
        patientIdentifierEvidence: [LabCardFieldEvidence],
        patients: [Patient]
    ) -> PatientOutcome {
        let names = patientNameEvidence.flatMap { parsedPatientNames(from: $0.rawText) }
        let identifier = patientIdentifierLast4(from: patientIdentifierEvidence)
        let unlabeled = patientNameEvidence.contains { $0.source == .unlabeledRegion }
        if identifier.ambiguous {
            return PatientOutcome(resolution: nil, warning: "Patient needs confirmation.", reasons: [LabCardPatientReason.identifierAmbiguous])
        }
        guard !names.isEmpty else {
            let partial = identifier.score >= 50 ? LabPatientLinkService.partialIdentifierResolution(last4: identifier.last4) : nil
            return PatientOutcome(resolution: partial, warning: "Patient needs confirmation.", reasons: [patientNameEvidence.isEmpty ? LabCardPatientReason.nameMissing : LabCardPatientReason.nameBlocked])
        }
        // A name region without its printed label can combine only with an
        // explicitly labeled or masked identifier, never a bare number.
        if let visibleLast4 = identifier.last4, !unlabeled || identifier.score >= 50 {
            let storedMatches = storedPatientMatches(for: names, visibleLast4: visibleLast4, patients: patients)
            if storedMatches.count == 1, let patient = storedMatches.first {
                return PatientOutcome(resolution: matchedPatientResolution(for: patient, includeStoredIdentifier: true), confidence: averageConfidence(patientNameEvidence + patientIdentifierEvidence))
            } else if storedMatches.count > 1 {
                return PatientOutcome(resolution: nil, warning: "Patient needs confirmation.", reasons: [LabCardPatientReason.storedMatchAmbiguous])
            }
            let possibleNames = Set(names.filter { $0.canCreateUnknownPatient && isSafeUnknownPatientName($0, visibleLast4: visibleLast4, patients: patients) }
                .map { "\($0.lastName)|\($0.firstInitial ?? "")" })
            guard possibleNames.count == 1 else {
                return PatientOutcome(resolution: nil, warning: "Patient needs confirmation.", reasons: [LabCardPatientReason.nameConflict])
            }
            for name in names where name.canCreateUnknownPatient && isSafeUnknownPatientName(name, visibleLast4: visibleLast4, patients: patients) {
                if let initial = name.firstInitial {
                    return PatientOutcome(resolution: unknownPatientResolution(lastName: name.lastName, firstInitial: initial, last4: visibleLast4), confidence: averageConfidence(patientNameEvidence + patientIdentifierEvidence))
                }
            }
            return PatientOutcome(resolution: nil, warning: "Patient needs confirmation.", reasons: [LabCardPatientReason.nameOrderAmbiguous])
        }
        let storedMatches = unlabeled ? [] : storedPatientMatches(for: names, visibleLast4: nil, patients: patients)
        if storedMatches.count == 1, let patient = storedMatches.first {
            return PatientOutcome(resolution: matchedPatientResolution(for: patient, includeStoredIdentifier: false), warning: "Patient ID still needs confirmation.", confidence: averageConfidence(patientNameEvidence), reasons: [LabCardPatientReason.last4Missing])
        }
        let eligible = names.filter { $0.canCreateUnknownPatient && isSafePatientLastName($0.lastName) && $0.firstInitial != nil }
        let readings = Array(Set(eligible.map { "\($0.lastName), \($0.firstInitial!)????" })).sorted()
        if readings.count > 1 {
            return PatientOutcome(resolution: nil, warning: "Two different patient readings: \(readings.joined(separator: " and ")). Check the card before saving.", reasons: [LabCardPatientReason.nameConflict], readings: readings)
        }
        guard readings.count == 1, let name = eligible.first, let initial = name.firstInitial else {
            return PatientOutcome(resolution: nil, warning: "Patient needs confirmation.", reasons: [LabCardPatientReason.nameBlocked])
        }
        return PatientOutcome(
            resolution: LabPatientLinkService.nameOnlyResolution(lastName: name.lastName, firstInitial: initial),
            warning: "Patient name filled; confirm the last 4 digits.", confidence: averageConfidence(patientNameEvidence),
            reasons: [LabCardPatientReason.last4Missing] + (storedMatches.count > 1 ? [LabCardPatientReason.storedMatchAmbiguous] : [])
        )
    }

    private static func storedPatientMatches(
        for names: [ParsedPatientName],
        visibleLast4: String?,
        patients: [Patient]
    ) -> [Patient] {
        var output: [Patient] = []
        var seen: Set<UUID> = []

        for name in names {
            guard isSafePatientLastName(name.lastName) else { continue }
            for patient in patients where normalizedNameToken(patient.lastName) == name.lastName {
                if let firstInitial = name.firstInitial,
                   normalizedFirstInitial(patient.firstName) != firstInitial { continue }
                if let visibleLast4 {
                    guard String(patient.last4.filter(\.isNumber).prefix(4)) == visibleLast4 else {
                        continue
                    }
                } else {
                    guard let firstInitial = name.firstInitial,
                          normalizedFirstInitial(patient.firstName) == firstInitial else {
                        continue
                    }
                }

                guard seen.insert(patient.id).inserted else { continue }
                output.append(patient)
            }
        }

        return output
    }

    private static func patientIdentifierLast4(
        from evidence: [LabCardFieldEvidence]
    ) -> IdentifierResolution {
        var candidates: [IdentifierCandidate] = []

        for item in evidence {
            let hasIdentifierLabel = item.lines.contains { line in
                line.text.range(of: #"(?i)\b(?:SSN|DOD(?:\s+ID)?|DODID|EDIPI|LAST\s*4|PATIENT)\b"#, options: .regularExpression) != nil
            }
            candidates += patientIdentifierCandidates(from: item.rawText).map {
                IdentifierCandidate(last4: $0.last4, score: hasIdentifierLabel ? max(50, $0.score) : $0.score)
            }
        }

        guard let bestScore = candidates.map(\.score).max() else {
            return IdentifierResolution(last4: nil, ambiguous: false)
        }
        let best = Set(candidates.filter { $0.score == bestScore }.map(\.last4))
        guard best.count == 1 else {
            return IdentifierResolution(last4: nil, ambiguous: true)
        }
        return IdentifierResolution(last4: best.first, ambiguous: false, score: bestScore)
    }

    private static func patientIdentifierCandidates(from rawText: String) -> [IdentifierCandidate] {
        var candidates: [IdentifierCandidate] = []
        var seen: Set<String> = []
        let dateLike = isDateLikeIdentifierContext(rawText)

        func append(_ value: String, score: Int) {
            let digits = String(value.filter(\.isNumber))
            let last4 = String(digits.suffix(4))
            guard last4.count == 4 else { return }
            let key = "\(last4):\(score)"
            guard seen.insert(key).inserted else { return }
            candidates.append(IdentifierCandidate(last4: last4, score: score))
        }

        for group in firstCaptureMatches(
            pattern: #"(?i)\b(?:PATIENT|SSN|DOD(?:\s+ID)?|DODID|LAST\s*4|LAST4)\b\s*[:#\-]?\s*(?:[\*\?]+\s*)?([0-9]{4})(?![0-9\/\-])\b"#,
            in: rawText
        ) {
            append(group, score: 60)
        }

        // A DoD/EDIPI number outranks an SSN when both are written on the card.
        for group in firstCaptureMatches(
            pattern: #"(?i)\b(?:DOD(?:\s+ID)?|DODID|EDIPI)\b\s*[:#\-]?\s*([0-9][0-9\-\s]{6,}[0-9])\b"#,
            in: rawText
        ) {
            append(group, score: 58)
        }

        for group in firstCaptureMatches(
            pattern: #"(?i)\b(?:SSN|DOD(?:\s+ID)?|DODID|LAST\s*4|LAST4)\b\s*[:#\-]?\s*([0-9][0-9\-\s]{6,}[0-9])\b"#,
            in: rawText
        ) {
            append(group, score: 55)
        }

        for group in firstCaptureMatches(
            pattern: #"(?i)(?:[\*\?]{2,}\s*)+([0-9]{4})(?![0-9\/\-])\b"#,
            in: rawText
        ) {
            append(group, score: 50)
        }

        if !dateLike {
            for match in regexMatches(pattern: #"\b[0-9](?:[0-9\-\s]{6,}[0-9])\b"#, in: rawText) {
                for digits in identifierDigitRuns(in: match) {
                    guard digits.count >= 8, digits.count <= 12 else { continue }
                    append(digits, score: unlabeledIdentifierScore(digitCount: digits.count))
                }
            }

            for match in regexMatches(pattern: #"\b[0-9]{4}(?![0-9\/\-])\b"#, in: rawText) {
                append(match, score: 30)
            }
        } else {
            for match in regexMatches(pattern: #"\b[0-9]{4}(?![0-9\/\-])\b"#, in: rawText) where !isYearLikeIdentifier(match) {
                append(match, score: 25)
            }
        }

        return candidates
    }

    /// Unlabeled runs are ranked by what their length implies: a 10-12 digit
    /// DoD/EDIPI first, then a 9 digit SSN. Without the split, a card showing
    /// both scored them equally, the tie read as ambiguous, and no identifier
    /// came back at all.
    private static func unlabeledIdentifierScore(digitCount: Int) -> Int {
        switch digitCount {
        case 10 ... 12:
            return 45
        case 9:
            return 42
        default:
            return 40
        }
    }

    /// Splits an over-long match back into its separate numbers.
    ///
    /// The run pattern allows internal spaces and dashes so an SSN written as
    /// `123 45 6789` stays whole, but that also lets a match swallow an SSN row
    /// and the DoD row beside it. The merged digits then exceed any real
    /// identifier and both numbers were dropped.
    private static func identifierDigitRuns(in match: String) -> [String] {
        let whole = String(match.filter(\.isNumber))
        guard whole.count > 12 else { return [whole] }
        return match
            .split(whereSeparator: \.isWhitespace)
            .map { String($0.filter(\.isNumber)) }
            .filter { !$0.isEmpty }
    }

    private static func parsedPatientNames(from rawText: String) -> [ParsedPatientName] {
        let candidates = ([rawText] + rawText.components(separatedBy: .newlines))
            .flatMap { line -> [String] in
                let stripped = stripPatientNameLabels(line)
                let stopped = stopAtKnownField(stripped)
                if !stopped.isEmpty,
                   normalizedNameCandidate(stopped) != normalizedNameCandidate(stripped) {
                    return [stopped]
                }
                return [stripped]
            }

        var output: [ParsedPatientName] = []
        var seen: Set<ParsedPatientName> = []
        for candidate in candidates {
            for parsed in parsedPatientNamesFromCandidate(candidate) {
                guard seen.insert(parsed).inserted else {
                    continue
                }
                output.append(parsed)
            }
        }
        return output
    }

    private static func parsedPatientNamesFromCandidate(_ rawText: String) -> [ParsedPatientName] {
        let upper = rawText
            .uppercased()
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !upper.isEmpty else { return [] }

        if upper.contains(",") {
            let pieces = upper.split(separator: ",", maxSplits: 1).map(String.init)
            guard pieces.count == 2 else { return [] }
            let lastTokens = cleanedNameTokens(pieces[0])
            let firstTokens = cleanedNameTokens(pieces[1])
            guard !lastTokens.isEmpty, !firstTokens.isEmpty else { return [] }
            let lastName = mergedCompoundLastName(from: lastTokens, startIndex: 0).lastName
            let firstInitial = firstTokens.first.map { String($0.prefix(1)) }
            return [ParsedPatientName(lastName: lastName, firstInitial: firstInitial, order: .explicitLastFirst)]
        }

        let tokens = cleanedNameTokens(upper)
        guard tokens.count >= 2 else { return [] }
        let merged = mergedCompoundLastName(from: tokens, startIndex: 0)
        guard merged.nextIndex < tokens.count else { return [] }
        let firstInitial = String(tokens[merged.nextIndex].prefix(1))
        var parsed = [
            ParsedPatientName(lastName: merged.lastName, firstInitial: firstInitial, order: .inferredLastFirst)
        ]

        if let firstToken = tokens.first,
           let lastToken = tokens.last,
           firstToken != lastToken,
           lastToken.count >= 2 {
            parsed.append(
                ParsedPatientName(
                    lastName: lastToken,
                    firstInitial: String(firstToken.prefix(1)),
                    order: .inferredFirstLast
                )
            )
        }

        return parsed
    }

    private static func cleanedNameTokens(_ value: String) -> [String] {
        let blocked: Set<String> = [
            "MR", "MRS", "MS", "MISS", "PT", "PATIENT", "PATIENTS", "NAME", "FIRST", "LAST",
            "SSN", "DOD", "ID", "LAST4", "DENTIST", "DOCTOR", "DR", "PROVIDER", "CASE",
            "PRODUCT", "TOOTH", "CATEGORY", "COLOR", "CODE", "MOLD", "SHADE", "DATE", "TIME",
            "TECH", "SHIP", "ESTIMATED", "ARRIVE", "ARRIVED", "REQUESTED", "RETURN",
            "VA", "CENTRAL", "DENTAL", "LABORATORY", "CARD", "LAB", "FORM", "PRESCRIPTION",
            "ONLINE", "UPLOAD", "DEPARTMENT", "VETERANS", "AFFAIRS", "TOR", "CTOR",
            "COMPLETE", "PARTIAL", "PARTIA", "DENTURE", "DENTURES", "FIXED", "PROSTHODONTIC",
            "PROSTHODONTICS", "APPLIANCE", "DESCRIPTION", "PROCEDURE", "PROCEDURES",
            "DIAGNOSTIC", "CUSTOM", "TRAY", "TRAYS", "TEMPORARY", "SPLINT", "WORKING",
            "CAST", "CASTS", "ARTICULATION", "POST", "CORE", "PORCELAIN", "VENEER",
            "CROWN", "GOLD", "FULL", "PONTIC", "PONTICS", "METAL", "FRAMEWORK",
            "SOLDERING", "BISQUE", "IMPLANT",
            "JAN", "JANUARY", "FEB", "FEBRUARY", "MAR", "MARCH", "APR", "APRIL",
            "MAY", "JUN", "JUNE", "JUL", "JULY", "AUG", "AUGUST", "SEP", "SEPT",
            "SEPTEMBER", "OCT", "OCTOBER", "NOV", "NOVEMBER", "DEC", "DECEMBER"
        ]
        return value
            .replacingOccurrences(of: #"[^A-Z\s]"#, with: " ", options: .regularExpression)
            .split(separator: " ")
            .map(String.init)
            .filter { !blocked.contains($0) }
    }

    private static func mergedCompoundLastName(
        from tokens: [String],
        startIndex: Int
    ) -> (lastName: String, nextIndex: Int) {
        let compoundPrefixes: Set<String> = ["MC", "MAC"]
        guard tokens.indices.contains(startIndex) else { return ("", startIndex) }
        let first = tokens[startIndex]
        let next = startIndex + 1
        if compoundPrefixes.contains(first),
           tokens.indices.contains(next),
           tokens[next].count >= 2 {
            return (first + tokens[next], next + 1)
        }
        return (first, next)
    }

    private static func isSafeUnknownPatientName(
        _ name: ParsedPatientName,
        visibleLast4: String,
        patients: [Patient]
    ) -> Bool {
        if isSafePatientLastName(name.lastName), name.firstInitial != nil {
            return true
        }

        let exactMatches = patients.filter { patient in
            normalizedNameToken(patient.lastName) == name.lastName
                && String(patient.last4.filter(\.isNumber).prefix(4)) == visibleLast4
        }
        return exactMatches.count == 1
    }

    private static func isSafePatientLastName(_ value: String) -> Bool {
        guard value.count >= 3, !blockedPatientNameWords.contains(value) else { return false }
        return !resemblesBlockedLastNameToken(value)
    }

    /// Catches printed form words the OCR misread by a character, such as DENTAI
    /// or OENTAL for DENTAL.
    ///
    /// Only long tokens are compared loosely: at six characters or more a real
    /// surname is unlikely to sit one edit away from a form word, while shorter
    /// entries like CROWN would wrongly reject names such as CROWNE. Turning a
    /// header into a patient record is worse than asking for the name by hand.
    private static func resemblesBlockedLastNameToken(_ value: String) -> Bool {
        guard value.count >= 6 else { return false }
        return blockedPatientLastNameTokens.contains { blocked in
            guard blocked.count >= 6, abs(blocked.count - value.count) <= 1 else { return false }
            return isWithinOneEdit(value, blocked)
        }
    }

    private static func isWithinOneEdit(_ lhs: String, _ rhs: String) -> Bool {
        if lhs == rhs { return true }
        let left = Array(lhs)
        let right = Array(rhs)
        if left.count == right.count {
            var differences = 0
            for index in left.indices where left[index] != right[index] {
                differences += 1
                if differences > 1 { return false }
            }
            return differences == 1
        }

        let shorter = left.count < right.count ? left : right
        let longer = left.count < right.count ? right : left
        var shorterIndex = 0
        var longerIndex = 0
        var skipped = false
        while shorterIndex < shorter.count, longerIndex < longer.count {
            if shorter[shorterIndex] == longer[longerIndex] {
                shorterIndex += 1
                longerIndex += 1
                continue
            }
            if skipped { return false }
            skipped = true
            longerIndex += 1
        }
        return true
    }

    static var blockedPatientNameWords: Set<String> {
        blockedPatientLastNameTokens.union(["TREATMENT", "PLAN", "INSTRUCTIONS", "NAME", "FIRST", "LAST", "MIDDLE", "MI", "SSN", "DOD", "ID", "DR", "DOCTOR", "UPPER", "LOWER", "POUR", "UP", "WAX", "RIM", "RIMS", "SET", "FINISHING", "POLISHING", "ACRYLIC"])
    }

    private static var blockedPatientLastNameTokens: Set<String> {
        [
            "DATE", "SHIP", "ESTIMATED", "ARRIVE", "ARRIVED", "REQUESTED", "RETURN",
            "VA", "CENTRAL", "DENTAL", "LABORATORY", "LAB", "FORM", "PRESCRIPTION",
            "ONLINE", "UPLOAD", "DEPARTMENT", "VETERANS", "AFFAIRS", "DOCTOR", "DENTIST",
            "PROVIDER", "PATIENT", "CASE", "PRODUCT", "TOOTH", "CATEGORY", "COLOR", "CODE",
            "MOLD", "SHADE", "TIME", "TECH", "CARD", "COMPLETE", "PARTIAL", "PARTIA",
            "DENTURE", "DENTURES",
            "FIXED", "PROSTHODONTIC", "PROSTHODONTICS", "APPLIANCE", "DESCRIPTION",
            "PROCEDURE", "PROCEDURES", "DIAGNOSTIC", "CUSTOM", "TRAY", "TRAYS",
            "TEMPORARY", "SPLINT", "WORKING", "CAST", "CASTS", "ARTICULATION", "POST",
            "CORE", "PORCELAIN", "VENEER", "CROWN", "GOLD", "FULL", "PONTIC",
            "PONTICS", "METAL", "FRAMEWORK", "SOLDERING", "BISQUE", "IMPLANT",
            "TOR", "CTOR",
            "JAN", "JANUARY", "FEB", "FEBRUARY", "MAR", "MARCH", "APR", "APRIL",
            "MAY", "JUN", "JUNE", "JUL", "JULY", "AUG", "AUGUST", "SEP", "SEPT",
            "SEPTEMBER", "OCT", "OCTOBER", "NOV", "NOVEMBER", "DEC", "DECEMBER"
        ]
    }

    private static func resolveDoctor(
        dentistEvidence: [LabCardFieldEvidence],
        knownDoctors: [String]
    ) -> DoctorMatch {
        let aliasMap = doctorAliasMap(knownDoctors: knownDoctors)
        let candidates = dentistEvidence.flatMap { doctorCandidates(from: $0.rawText) }

        for candidate in candidates {
            let alias = normalizedDoctorAlias(candidate)
            guard !alias.isEmpty else { continue }

            if let matches = aliasMap[alias] {
                if matches.count == 1, let match = matches.first {
                    return DoctorMatch(
                        name: match,
                        matchedKnownDoctor: true,
                        ambiguousAlias: nil,
                        confidence: averageConfidence(dentistEvidence)
                    )
                }
                return DoctorMatch(name: nil, matchedKnownDoctor: false, ambiguousAlias: candidate, confidence: nil)
            }

            for token in alias.split(separator: " ").map(String.init) where token.count >= 2 {
                if let matches = aliasMap[token] {
                    if matches.count == 1, let match = matches.first {
                        return DoctorMatch(
                            name: match,
                            matchedKnownDoctor: true,
                            ambiguousAlias: nil,
                            confidence: averageConfidence(dentistEvidence)
                        )
                    }
                    return DoctorMatch(name: nil, matchedKnownDoctor: false, ambiguousAlias: token, confidence: nil)
                }
            }

            if knownDoctors.isEmpty, alias.split(separator: " ").count >= 2 {
                return DoctorMatch(
                    name: candidate,
                    matchedKnownDoctor: false,
                    ambiguousAlias: nil,
                    confidence: averageConfidence(dentistEvidence)
                )
            }
        }

        return DoctorMatch(name: nil, matchedKnownDoctor: false, ambiguousAlias: nil, confidence: nil)
    }

    private static func doctorAliasMap(knownDoctors: [String]) -> [String: Set<String>] {
        var aliases: [String: Set<String>] = [:]
        for doctor in knownDoctors {
            let trimmed = doctor.trimmingCharacters(in: .whitespacesAndNewlines)
            let normalized = normalizedDoctorAlias(trimmed)
            guard !trimmed.isEmpty, !normalized.isEmpty else { continue }

            func add(_ alias: String) {
                let key = normalizedDoctorAlias(alias)
                guard !key.isEmpty else { return }
                aliases[key, default: []].insert(trimmed)
            }

            add(trimmed)
            add(stripDoctorTitle(from: trimmed))

            let tokens = normalized.split(separator: " ").map(String.init)
            if let surname = tokens.last {
                add(surname)
            }
            let initials = tokens.map { String($0.prefix(1)) }.joined()
            if initials.count >= 2 {
                add(initials)
            }
        }
        return aliases
    }

    private static func doctorCandidates(from rawText: String) -> [String] {
        let stopped = stopAtKnownField(stripDoctorTitle(from: rawText))
        let normalized = normalizedDoctorAlias(stopped)
        guard !normalized.isEmpty else { return [] }
        var candidates = [normalized]
        candidates += normalized.split(separator: " ").map(String.init).filter { $0.count >= 2 }
        var output: [String] = []
        var seen: Set<String> = []
        for candidate in candidates {
            let key = normalizedDoctorAlias(candidate)
            guard !key.isEmpty, seen.insert(key).inserted else { continue }
            output.append(candidate)
        }
        return output
    }

    private static func matchedPatientResolution(
        for patient: Patient,
        includeStoredIdentifier: Bool
    ) -> LabPatientResolution {
        let displayKey = includeStoredIdentifier ? patient.displayLabel : visiblePatientDisplayKey(for: patient)
        return LabPatientResolution(
            patientRecordID: patient.id,
            patientDisplayKey: displayKey,
            canonicalPatientID: includeStoredIdentifier ? LabPatientLinkService.canonicalPatientID(for: patient) : nil,
            matchedExistingPatient: true
        )
    }

    private static func unknownPatientResolution(
        lastName: String,
        firstInitial: String,
        last4: String
    ) -> LabPatientResolution {
        LabPatientResolution(
            patientRecordID: nil,
            patientDisplayKey: "\(lastName) \(firstInitial) \(last4)",
            canonicalPatientID: "\(lastName), \(firstInitial)\(last4)",
            matchedExistingPatient: false
        )
    }

    private static func visiblePatientDisplayKey(for patient: Patient) -> String {
        let lastName = normalizedNameToken(patient.lastName)
        let firstInitial = normalizedFirstInitial(patient.firstName)
        return [lastName, firstInitial].filter { !$0.isEmpty }.joined(separator: " ")
    }

    private static func normalizedNameToken(_ value: String?) -> String {
        (value ?? "")
            .uppercased()
            .replacingOccurrences(of: #"[^\p{L}]"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedFirstInitial(_ value: String?) -> String {
        String((value ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .uppercased()
            .prefix(1))
    }

    private static func stripPatientNameLabels(_ value: String) -> String {
        value.replacingOccurrences(
            of: #"\b(?:PATIENT\s*S\s+NAME|PATIENT(?:S|'S)?\s+NAME|PATIENT|PT\.?\s*NAME)\b\s*[:#\-]?"#,
            with: "",
            options: [.regularExpression, .caseInsensitive]
        )
    }

    private static func stripDoctorTitle(from value: String) -> String {
        value.replacingOccurrences(
            of: #"\b(?:DR\.?|DOCTOR|DENTIST|PROVIDER)\b\s*[:#\-]?"#,
            with: "",
            options: [.regularExpression, .caseInsensitive]
        )
    }

    private static func stopAtKnownField(_ value: String) -> String {
        value.replacingOccurrences(
            of: #"\b(?:SSN|DOD ID|DODID|DOD|LAST 4|LAST4|PATIENT|PATIENT NAME|DENTIST|DOCTOR|PROVIDER|CATEGORY|COLOR CODE|MOLD|DATE|TIME|TECH)\b.*$"#,
            with: "",
            options: [.regularExpression, .caseInsensitive]
        )
        .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedDoctorAlias(_ value: String) -> String {
        stripDoctorTitle(from: value)
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func averageConfidence(_ evidence: [LabCardFieldEvidence]) -> Float? {
        guard !evidence.isEmpty else { return nil }
        return evidence.map(\.confidence).reduce(0, +) / Float(evidence.count)
    }

    private static func uniqueWarnings(_ warnings: [String]) -> [String] {
        var output: [String] = []
        var seen: Set<String> = []
        for warning in warnings where seen.insert(warning).inserted {
            output.append(warning)
        }
        return output
    }

    private static func regexMatches(pattern: String, in text: String) -> [String] {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let nsText = text as NSString
        return regex
            .matches(in: text, options: [], range: NSRange(location: 0, length: nsText.length))
            .compactMap { match in
                guard match.range.location != NSNotFound else { return nil }
                return nsText.substring(with: match.range)
            }
    }

    private static func firstCaptureMatches(pattern: String, in text: String) -> [String] {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let nsText = text as NSString
        return regex
            .matches(in: text, options: [], range: NSRange(location: 0, length: nsText.length))
            .compactMap { match in
                guard match.numberOfRanges > 1 else { return nil }
                let range = match.range(at: 1)
                guard range.location != NSNotFound else { return nil }
                return nsText.substring(with: range)
            }
    }

    private static func isDateLikeIdentifierContext(_ value: String) -> Bool {
        if value.range(
            of: #"\b[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}\b"#,
            options: .regularExpression
        ) != nil {
            return true
        }

        let normalized = value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
        return normalized.range(
            of: #"\b(?:SHIP\s+DATE|DATE|ESTIMATED|ARRIVE|ARRIVED|REQUESTED|RETURN|JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER|JAN|FEB|MAR|APR|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)\b"#,
            options: .regularExpression
        ) != nil
    }

    private static func isYearLikeIdentifier(_ value: String) -> Bool {
        guard let number = Int(value) else { return false }
        return (1900...2099).contains(number)
    }

    private static func normalizedNameCandidate(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
