import Foundation

/// Transient Quick Log ownership. Choosing a doctor never writes pan settings.
struct LabQuickLogDoctorField {
    enum Source { case empty, user, panColor, scan }

    private(set) var value = ""
    private(set) var source: Source = .empty
    private(set) var lastProgrammaticValue: String?
    var suggestion: LabScanFieldSuggestion?

    /// Also handles selecting the already displayed name: no onChange is needed.
    mutating func choose(_ name: String) {
        value = name
        source = .user
        lastProgrammaticValue = nil
        suggestion = nil
    }

    mutating func edit(_ name: String) {
        choose(name)
        if name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { source = .empty }
    }

    mutating func confirm(_ renderedSuggestion: LabScanFieldSuggestion) {
        guard suggestion == renderedSuggestion,
              let confirmed = renderedSuggestion.confirmedValue(currentValue: value) else { return }
        choose(confirmed)
    }

    mutating func setProgrammatic(_ name: String, source: Source) {
        guard self.source != .user else { return }
        suggestion = suggestion?.rebased(from: value, to: name)
        value = name
        self.source = source
        lastProgrammaticValue = name
    }

    func canOfferScanSuggestion(scanStartValue: String) -> Bool {
        LabScanFieldSuggestion.canOffer(currentValue: value, scanStartValue: scanStartValue,
            programmaticValue: source == .panColor ? lastProgrammaticValue : nil,
            userEdited: source == .user)
    }

    mutating func reset(keeping name: String) {
        self = Self()
        value = name
    }
}
