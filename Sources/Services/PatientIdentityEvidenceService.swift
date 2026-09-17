import Foundation

enum PatientIdentityEvidenceService {
    static func aiConfirmedCanonicalPatientID(
        from value: String?,
        patientIdentityHint: PatientIdentityHint?,
        metadata: AIExtractionFieldMetadata?,
        minimumConfidence: Double = 0.85
    ) -> String? {
        guard metadata?.source == .ai,
              let confidence = metadata?.confidence,
              confidence >= minimumConfidence,
              let canonical = PatientIdentityFormatter.canonicalPatientID(from: value),
              let canonicalHint = PatientIdentityFormatter.hint(fromPatientID: canonical),
              let patientIdentityHint,
              canonicalHint.lastName == patientIdentityHint.lastName,
              canonicalHint.firstInitial == patientIdentityHint.firstInitial,
              canonicalHint.last4 == patientIdentityHint.last4 else {
            return nil
        }
        return canonical
    }

    static func evidenceBackedCanonicalPatientID(
        from value: String?,
        evidenceText: String,
        fallback: PatientIdentityHint? = nil,
        patientFirstName: String? = nil,
        requireInitialEvidence: Bool = true
    ) -> String? {
        let incomingHint =
            PatientIdentityFormatter.hint(fromPatientID: value, patientFirstName: patientFirstName)
            ?? PatientIdentityFormatter.hint(fromLabel: value, patientFirstName: patientFirstName)
        let mergedHint = fallback?.merging(incomingHint) ?? incomingHint ?? fallback

        guard let canonical =
            PatientIdentityFormatter.canonicalPatientID(from: value, fallback: mergedHint)
            ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(value, fallback: mergedHint),
            hasVisibleEvidence(
                for: canonical,
                in: evidenceText,
                requireInitialEvidence: requireInitialEvidence
            ) else {
            return nil
        }

        return canonical
    }

    static func hasVisibleEvidence(
        for canonicalPatientID: String?,
        in evidenceText: String,
        requireInitialEvidence: Bool = true
    ) -> Bool {
        guard let hint = PatientIdentityFormatter.hint(fromPatientID: canonicalPatientID),
              let rawLastName = hint.lastName,
              let last4 = hint.last4,
              last4.count == 4 else {
            return false
        }

        let lastName = normalizedNameToken(rawLastName)
        guard !lastName.isEmpty, !blockedLastNameTokens.contains(lastName) else {
            return false
        }

        let normalizedText = normalizedEvidenceText(evidenceText)
        guard !normalizedText.isEmpty,
              containsName(lastName, in: normalizedText),
              normalizedText.contains(last4) else {
            return false
        }

        guard requireInitialEvidence else { return true }
        guard let firstInitial = hint.firstInitial?.uppercased(),
              firstInitial.count == 1 else {
            return false
        }
        return containsInitialEvidence(
            firstInitial,
            lastName: lastName,
            in: normalizedText
        )
    }

    private static let blockedLastNameTokens: Set<String> = [
        "UNKNOWN", "LAST", "PATIENT", "DOCTOR", "DATE", "CASE", "DENTAL", "LABORATORY",
        "REQUESTED", "RETURN", "DIGITAL", "SHIP", "PRODUCT", "TOOTH", "SHADE", "CARD", "LAB",
        "CATEGORY", "COLOR", "CODE", "MOLD", "TIME", "TECH", "COMPLETE", "PARTIAL",
        "PARTIA", "DENTURE", "DENTURES", "FIXED", "PROSTHODONTIC", "PROSTHODONTICS",
        "APPLIANCE", "DESCRIPTION", "PROCEDURE", "PROCEDURES", "DIAGNOSTIC", "CUSTOM",
        "TRAY", "TRAYS", "TEMPORARY", "SPLINT", "WORKING", "CAST", "CASTS",
        "ARTICULATION", "POST", "CORE", "PORCELAIN", "VENEER", "CROWN", "GOLD",
        "FULL", "PONTIC", "PONTICS", "METAL", "FRAMEWORK", "SOLDERING", "BISQUE",
        "IMPLANT"
    ]

    private static func normalizedEvidenceText(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedNameToken(_ value: String) -> String {
        value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z]"#, with: "", options: .regularExpression)
    }

    private static func containsName(_ name: String, in normalizedText: String) -> Bool {
        if regexContains(#"\b\#(NSRegularExpression.escapedPattern(for: name))\b"#, in: normalizedText) {
            return true
        }
        // Allow a split surname (MC COMBS), never a fragment inside another
        // word (RD inside GUARD or TEN inside a longer name).
        let splitName = name.map { NSRegularExpression.escapedPattern(for: String($0)) }.joined(separator: " *")
        return regexContains(#"\b\#(splitName)\b"#, in: normalizedText)
    }

    private static func containsInitialEvidence(
        _ initial: String,
        lastName: String,
        in normalizedText: String
    ) -> Bool {
        let escapedInitial = NSRegularExpression.escapedPattern(for: initial)
        let escapedLastName = NSRegularExpression.escapedPattern(for: lastName)
        let patterns = [
            #"\b\#(escapedLastName)\s+\#(escapedInitial)[A-Z]*\b"#,
            #"\b\#(escapedInitial)[A-Z]*\s+\#(escapedLastName)\b"#,
            #"\b\#(escapedLastName)\s+\#(escapedInitial)[0-9]{4}\b"#,
            #"\b\#(escapedLastName)\s+\#(escapedInitial)\s+[0-9]{4}\b"#
        ]
        return patterns.contains { regexContains($0, in: normalizedText) }
    }

    private static func regexContains(_ pattern: String, in text: String) -> Bool {
        guard let regex = try? NSRegularExpression(pattern: pattern) else {
            return false
        }
        let range = NSRange(location: 0, length: (text as NSString).length)
        return regex.firstMatch(in: text, options: [], range: range) != nil
    }
}
