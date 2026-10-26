import Foundation

/// A guess is valid only for the field value against which it was offered.
/// Both Lab forms use this guard at display, change notification and tap time.
struct LabScanFieldSuggestion: Equatable {
    let value: String
    let fieldValue: String

    static func canOffer(currentValue: String, scanStartValue: String,
                         programmaticValue: String?, userEdited: Bool = false) -> Bool {
        !userEdited && (currentValue == scanStartValue || currentValue == programmaticValue)
    }

    func confirmedValue(currentValue: String) -> String? {
        currentValue == fieldValue ? value : nil
    }

    /// Shared by the real confirmation buttons and their state tests. Only the
    /// explicitly passed field can change; stale rendered buttons are no-ops.
    @discardableResult
    func confirm(_ currentValue: inout String) -> Bool {
        guard let confirmed = confirmedValue(currentValue: currentValue) else { return false }
        currentValue = confirmed
        return true
    }

    func rebased(from oldValue: String, to newValue: String) -> Self? {
        guard confirmedValue(currentValue: oldValue) != nil else { return nil }
        return Self(value: value, fieldValue: newValue)
    }
}

/// Compute eligibility before clearing a previous scan value. Installing the
/// suggestion against the resulting value also survives SwiftUI's deferred onChange.
struct LabScanPatientUpdate {
    let value: String
    let scanFilledValue: String?
    let suggestion: LabScanFieldSuggestion?

    init(currentValue: String, scanStartValue: String, previousScanValue: String?,
         overwrite: Bool, acceptedValue: String?, suggestedValue: String?) {
        let unchanged = currentValue == scanStartValue
        if unchanged, let acceptedValue {
            value = acceptedValue
            scanFilledValue = acceptedValue
        } else if unchanged, overwrite, previousScanValue == currentValue {
            value = ""
            scanFilledValue = nil
        } else {
            value = currentValue
            scanFilledValue = previousScanValue
        }
        if unchanged, acceptedValue == nil, let suggestedValue {
            suggestion = LabScanFieldSuggestion(value: suggestedValue, fieldValue: value)
        } else {
            suggestion = nil
        }
    }
}

struct LabScanSuggestions {
    var patient: LabScanFieldSuggestion?
    var doctor: LabScanFieldSuggestion?
    var panColor: String?

    mutating func clear() {
        patient = nil
        doctor = nil
        panColor = nil
    }
}
