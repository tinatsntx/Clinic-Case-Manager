import Foundation

/// Resolves an AI suggestion independently of the editable draft. Missing AI
/// components can use labeled parser evidence, never pieces of an old guess.
enum CDLPatientIdentityReviewService {
    struct Review {
        var hint: PatientIdentityHint?
        var metadata: AIExtractionFieldMetadata?
        var warning: String?
    }

    static func review(
        _ result: AIExtractionResult,
        parsed: CDLParseResult,
        patientAtRequest: String,
        currentPatient: String
    ) -> Review {
        // A late response must leave the user's correction alone.
        guard currentPatient == patientAtRequest else { return Review() }
        guard !parsed.patientNameConflict else {
            return Review(warning: "Patient-name readings disagree. Enter the name and last four digits from the script.")
        }
        guard !parsed.patientIdentifierConflict else {
            return Review(warning: "Patient identifier readings disagree. Check the last four digits against the script before saving.")
        }

        let local = localHint(from: parsed)
        var ai = result.patientIdentityHint
        var metadata = result.patientIdentityMetadata
        if ai == nil, let value = result.values[.patientID],
           let hint = PatientIdentityFormatter.hint(fromPatientID: value),
           hint.lastName == local?.lastName, hint.firstInitial == local?.firstInitial,
           hint.last4 == parsed.patientLast4 {
            ai = hint
            metadata = result.metadata[.patientID]
        }
        guard let ai, let last = ai.lastName, let initial = ai.firstInitial,
              CDLPatientNameParser.isPlausible(last: last, first: initial),
              metadata?.source == .ai,
              (metadata?.confidence ?? 0) >= (local?.last4 == nil ? 0.85 : 0.90) else { return Review() }

        if let local, local.lastName != ai.lastName || local.firstInitial != ai.firstInitial {
            return Review(warning: "OCR and AI read different patient names. Check the patient ID against the script before saving.")
        }
        let aiLast4 = ai.last4 ?? result.patientLast4Hint
        let identifiers = [ai.last4, result.patientLast4Hint, parsed.patientLast4].compactMap { $0 }
        guard Set(identifiers).count <= 1 else {
            return Review(warning: "Patient identifier readings disagree. Check the last four digits against the script before saving.")
        }
        let hint = PatientIdentityHint(lastName: last, firstInitial: initial, last4: aiLast4 ?? parsed.patientLast4)
        return Review(hint: hint, metadata: metadata)
    }

    static func localHint(from result: CDLParseResult) -> PatientIdentityHint? {
        guard !result.patientNameConflict else { return nil }
        let canonical = PatientIdentityFormatter.hint(fromPatientID: result.patientId)
        guard let last = result.patientLastName ?? canonical?.lastName,
              let first = result.patientFirstName ?? canonical?.firstInitial,
              CDLPatientNameParser.isPlausible(last: last, first: first) else { return nil }
        return PatientIdentityHint(lastName: last.uppercased(), firstInitial: String(first.prefix(1)).uppercased(),
                                   last4: result.patientIdentifierConflict ? nil : (result.patientLast4 ?? canonical?.last4))
    }

    static func reviewWarning(for patient: String, conflict: String?) -> String? {
        if let conflict { return conflict }
        guard PatientIdentityFormatter.canonicalPatientID(from: patient) != nil else {
            return "Patient name or last four digits still need review. Check the script and complete Patient ID before saving."
        }
        return nil
    }
}
