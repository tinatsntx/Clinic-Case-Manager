import Foundation

enum LabCardPatientReason {
    static let noLabeledEvidence = "no-labeled-evidence"
    static let rectangleNotDetected = "rectangle-not-detected"
    static let identifierAmbiguous = "identifier-ambiguous"
    static let nameMissing = "name-missing"
    static let nameBlocked = "name-blocked"
    static let nameOrderAmbiguous = "name-order-ambiguous"
    static let storedMatchAmbiguous = "stored-match-ambiguous"
    static let last4Missing = "last4-missing"
    static let nameConflict = "name-conflict"
    static let aiNameOnly = "ai-name-only"
}
