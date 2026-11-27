import Foundation
import UIKit

enum LabCardPanColorIntake {
    /// Manual and saved choices survive late scans, including manual clear.
    /// Automatically detected colors remain replaceable by a newer scan.
    static func shouldApplyObservation(preservingChoice: Bool) -> Bool {
        !preservingChoice
    }

    struct Outcome: Equatable {
        let selectedPanColorName: String?
        let mappedDoctor: String?
        let message: String
        let isWarning: Bool
        /// Best guess shown for confirmation when confidence is low. It is
        /// never applied without the user tapping it.
        var suggestedPanColorName: String? = nil
    }

    static func outcome(observation: LabCasePanColorObservation?, mappings: [LabDoctorPanColorMapping]) -> Outcome {
        guard let observation else {
            return Outcome(selectedPanColorName: nil, mappedDoctor: nil, message: "Pan color was not clear enough from the photo. Choose it manually if needed.", isWarning: true)
        }
        let family = observation.family.rawValue
        let confidence = "\(Int((observation.confidence * 100).rounded()))%"
        let cleanMappings = LabSettingsService.sanitizedDoctorPanColorMappings(mappings)
        guard observation.isConfident else {
            let guess = LabCasePanColorDetectionService.configuredName(forFamily: observation.family, configuredColorNames: cleanMappings.map(\.panColorName)) ?? family
            return Outcome(
                selectedPanColorName: nil,
                mappedDoctor: nil,
                message: "Possible \(family) pan (\(confidence)). Confirm the best guess or choose the color manually.",
                isWarning: true,
                suggestedPanColorName: guess
            )
        }
        let name = LabCasePanColorDetectionService.configuredName(forFamily: observation.family, configuredColorNames: cleanMappings.map(\.panColorName)) ?? family
        let doctors = cleanMappings.filter { LabCasePanColorDetectionService.configuredFamily(for: $0.panColorName) == observation.family }.map(\.doctorName)
        if doctors.count == 1 {
            return Outcome(selectedPanColorName: name, mappedDoctor: doctors[0], message: "Detected \(family) pan (\(confidence)); maps to \(doctors[0]).", isWarning: false)
        }
        let message = doctors.isEmpty
            ? "Detected \(family) pan (\(confidence)); no doctor is assigned to \(family) yet. Add it under Settings > Doctor contacts."
            : "Detected \(family) pan (\(confidence)), but that color is assigned to more than one doctor. Choose the doctor manually."
        return Outcome(selectedPanColorName: name, mappedDoctor: nil, message: message, isWarning: true)
    }

    static func doctorConflictMessage(panDoctor: String?, scannedDoctor: String?) -> String? {
        guard let panDoctor, let scannedDoctor else { return nil }
        let panKey = DoctorDailyReportService.doctorIdentityKey(panDoctor)
        let scannedKey = DoctorDailyReportService.doctorIdentityKey(scannedDoctor)
        guard !panKey.isEmpty, !scannedKey.isEmpty, panKey != scannedKey else { return nil }
        let panTokens = panKey.split(separator: " ")
        let scannedTokens = scannedKey.split(separator: " ")
        // Titles share an identity key. A surname-only reading may be the
        // same doctor, but different full names must still raise a conflict.
        if (panTokens.count == 1 || scannedTokens.count == 1), panTokens.last == scannedTokens.last { return nil }

        return "Pan color maps to \(panDoctor), but the card reads \(scannedDoctor). Check the doctor before saving."
    }

    static func observe(image: UIImage) async -> LabCasePanColorObservation? {
        await Task.detached(priority: .userInitiated) {
            LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: LabCardImageNormalizer.cardBounds(in: image))
        }.value
    }
}
