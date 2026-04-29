import Foundation

struct PatientIdentityHint: Equatable {
    let lastName: String?
    let firstInitial: String?
    let last4: String?

    func merging(_ newer: PatientIdentityHint?) -> PatientIdentityHint {
        guard let newer else { return self }
        return PatientIdentityHint(
            lastName: preferredLastName(newer.lastName, fallback: lastName),
            firstInitial: newer.firstInitial ?? firstInitial,
            last4: newer.last4 ?? last4
        )
    }

    var draftFieldValue: String? {
        guard let lastName else { return nil }
        if let firstInitial, let last4 {
            return "\(lastName), \(firstInitial)\(last4)"
        }
        if let firstInitial {
            return "\(lastName), \(firstInitial)????"
        }
        if let last4 {
            return "\(lastName), ?\(last4)"
        }
        return nil
    }

    private func preferredLastName(_ candidate: String?, fallback: String?) -> String? {
        if let candidate, !candidate.isEmpty, candidate.uppercased() != "UNKNOWN" {
            return candidate
        }
        if let fallback, !fallback.isEmpty {
            return fallback
        }
        return candidate ?? fallback
    }
}

enum PatientIdentityFormatter {
    static func draftPatientID(
        from value: String?,
        fallback: PatientIdentityHint? = nil,
        patientFirstName: String? = nil
    ) -> String? {
        if let canonical = canonicalPatientID(from: value, fallback: fallback)
            ?? canonicalPatientIDFromLabel(value, fallback: fallback) {
            return canonical
        }

        let hinted =
            hint(fromPatientID: value, patientFirstName: patientFirstName)
            ?? hint(fromLabel: value, patientFirstName: patientFirstName)

        return fallback?.merging(hinted).draftFieldValue
            ?? hinted?.draftFieldValue
            ?? fallback?.draftFieldValue
    }

    static func canonicalPatientID(from value: String?, fallback: PatientIdentityHint? = nil) -> String? {
        guard let value else { return nil }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#
        ), groups.count >= 3 {
            return "\(groups[0].uppercased()), \(groups[1].uppercased())\(groups[2])"
        }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z][A-Z'\-]{1,})\s*([0-9]{4})\s*$"#
        ), groups.count >= 3 {
            return "\(groups[0].uppercased()), \(String(groups[1].prefix(1)).uppercased())\(groups[2])"
        }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+([0-9]{4})\s*$"#
        ), groups.count >= 3 {
            return "\(groups[0].uppercased()), \(groups[1].uppercased())\(groups[2])"
        }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])([0-9]{4})\s*$"#
        ), groups.count >= 3 {
            return "\(groups[0].uppercased()), \(groups[1].uppercased())\(groups[2])"
        }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,?\s*(?:\*{2,}|\?+)\s*([0-9]{4})\s*$"#
        ), groups.count >= 2,
           let recovered = recoveredInitial(from: fallback, expectedLastName: groups[0], expectedLast4: groups[1]) {
            return "\(groups[0].uppercased()), \(recovered)\(groups[1])"
        }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*(?:\?{4}|\*{4})\s*$"#
        ), groups.count >= 2,
           let recoveredLast4 = recoveredLast4(from: fallback, expectedLastName: groups[0]) {
            return "\(groups[0].uppercased()), \(groups[1].uppercased())\(recoveredLast4)"
        }

        return nil
    }

    static func canonicalPatientIDFromLabel(_ value: String?, fallback: PatientIdentityHint? = nil) -> String? {
        guard let value else { return nil }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        if let canonical = canonicalPatientID(from: trimmed, fallback: fallback) {
            return canonical
        }

        if let groups = firstMatchGroups(
            in: trimmed,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+(?:\?{4}|\*{4})\s*$"#
        ), groups.count >= 2,
           let recoveredLast4 = recoveredLast4(from: fallback, expectedLastName: groups[0]) {
            return "\(groups[0].uppercased()), \(groups[1].uppercased())\(recoveredLast4)"
        }

        return nil
    }

    static func label(from value: String?, fallback: PatientIdentityHint? = nil) -> String? {
        guard let canonical = canonicalPatientID(from: value, fallback: fallback)
            ?? canonicalPatientIDFromLabel(value, fallback: fallback) else {
            return nil
        }
        guard let groups = firstMatchGroups(
            in: canonical,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#
        ), groups.count >= 3 else {
            return nil
        }
        return "\(groups[0].uppercased()) \(groups[1].uppercased()) \(groups[2])"
    }

    static func hint(fromPatientID value: String?, patientFirstName: String? = nil) -> PatientIdentityHint? {
        let firstNameInitial = initial(from: patientFirstName)

        if let groups = firstMatchGroups(
            in: value,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4}|\?{4}|\*{4})\s*$"#
        ), groups.count >= 3 {
            return PatientIdentityHint(
                lastName: groups[0].uppercased(),
                firstInitial: groups[1].uppercased(),
                last4: normalizedLast4(groups[2])
            )
        }

        if let groups = firstMatchGroups(
            in: value,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+([0-9]{4}|\?{4}|\*{4})\s*$"#
        ), groups.count >= 3 {
            return PatientIdentityHint(
                lastName: groups[0].uppercased(),
                firstInitial: groups[1].uppercased(),
                last4: normalizedLast4(groups[2])
            )
        }

        if let groups = firstMatchGroups(
            in: value,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])([0-9]{4}|\?{4}|\*{4})\s*$"#
        ), groups.count >= 3 {
            return PatientIdentityHint(
                lastName: groups[0].uppercased(),
                firstInitial: groups[1].uppercased(),
                last4: normalizedLast4(groups[2])
            )
        }

        if let groups = firstMatchGroups(
            in: value,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*(?:[A-Z]|\?|\*+)([0-9]{4})\s*$"#
        ), groups.count >= 2 {
            return PatientIdentityHint(
                lastName: groups[0].uppercased(),
                firstInitial: firstNameInitial,
                last4: groups[1]
            )
        }

        if let groups = firstMatchGroups(
            in: value,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*$"#
        ), groups.count >= 2 {
            return PatientIdentityHint(
                lastName: groups[0].uppercased(),
                firstInitial: groups[1].uppercased(),
                last4: nil
            )
        }

        if let firstNameInitial {
            if let groups = firstMatchGroups(
                in: value,
                pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*$"#
            ), groups.count >= 1 {
                return PatientIdentityHint(lastName: groups[0].uppercased(), firstInitial: firstNameInitial, last4: nil)
            }
        }

        return nil
    }

    static func hint(fromLabel value: String?, patientFirstName: String? = nil) -> PatientIdentityHint? {
        if let groups = firstMatchGroups(
            in: value,
            pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+([0-9]{4}|\?{4}|\*{4})\s*$"#
        ), groups.count >= 3 {
            return PatientIdentityHint(
                lastName: groups[0].uppercased(),
                firstInitial: groups[1].uppercased(),
                last4: normalizedLast4(groups[2])
            )
        }

        if let patientFirstName {
            return hint(fromPatientID: value?.replacingOccurrences(of: " ", with: ", "), patientFirstName: patientFirstName)
        }

        return nil
    }

    static func hint(fromPatientName value: String?, last4: String? = nil) -> PatientIdentityHint? {
        guard let value else { return nil }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        let parts = trimmed.split(separator: ",", maxSplits: 1, omittingEmptySubsequences: true)
        guard parts.count == 2 else { return nil }
        guard let lastName = cleanedNamePart(String(parts[0]), uppercase: true),
              let firstName = cleanedNamePart(String(parts[1]), uppercase: false),
              let firstInitial = initial(from: firstName) else {
            return nil
        }

        return PatientIdentityHint(
            lastName: lastName,
            firstInitial: firstInitial,
            last4: normalizedLast4(last4 ?? "")
        )
    }

    private static func recoveredInitial(from fallback: PatientIdentityHint?, expectedLastName: String, expectedLast4: String) -> String? {
        guard let fallback else { return nil }
        guard let fallbackInitial = fallback.firstInitial else { return nil }
        if let fallbackLastName = fallback.lastName, fallbackLastName != expectedLastName.uppercased() {
            return nil
        }
        if let fallbackLast4 = fallback.last4, fallbackLast4 != expectedLast4 {
            return nil
        }
        return fallbackInitial.uppercased()
    }

    private static func recoveredLast4(from fallback: PatientIdentityHint?, expectedLastName: String) -> String? {
        guard let fallback else { return nil }
        guard let fallbackLast4 = fallback.last4 else { return nil }
        if let fallbackLastName = fallback.lastName, fallbackLastName != expectedLastName.uppercased() {
            return nil
        }
        return fallbackLast4
    }

    private static func initial(from patientFirstName: String?) -> String? {
        let trimmed = (patientFirstName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard let first = trimmed.first else { return nil }
        return String(first).uppercased()
    }

    private static func cleanedNamePart(_ value: String, uppercase: Bool) -> String? {
        let cleaned = value
            .replacingOccurrences(of: #"[^A-Za-z'\-\s]"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .components(separatedBy: .whitespaces)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        guard firstMatchGroups(in: cleaned, pattern: #"(?i)^[A-Z][A-Z'\-\s]{1,}$"#) != nil else {
            return nil
        }
        return uppercase ? cleaned.uppercased() : cleaned
    }

    private static func normalizedLast4(_ value: String) -> String? {
        let digits = String(value.filter(\.isNumber).prefix(4))
        if digits.count == 4 {
            return digits
        }
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed == "????" || trimmed == "****" {
            return nil
        }
        return nil
    }

    private static func firstMatchGroups(in text: String?, pattern: String) -> [String]? {
        guard let text else { return nil }
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let nsText = text as NSString
        guard let match = regex.firstMatch(in: text, options: [], range: NSRange(location: 0, length: nsText.length)) else {
            return nil
        }
        var groups: [String] = []
        for index in 1..<match.numberOfRanges {
            let range = match.range(at: index)
            if range.location != NSNotFound {
                groups.append(nsText.substring(with: range))
            }
        }
        return groups
    }
}
