import Foundation
import UIKit

enum LabCardPanColorIntake {
    struct Outcome: Equatable {
        let selectedPanColorName: String?
        let mappedDoctor: String?
        let message: String
        let isWarning: Bool
    }

    static func outcome(observation: LabCasePanColorObservation?, mappings: [LabDoctorPanColorMapping]) -> Outcome {
        guard let observation else {
            return Outcome(selectedPanColorName: nil, mappedDoctor: nil, message: "Pan color was not clear enough from the photo. Choose it manually if needed.", isWarning: true)
        }
        let family = observation.family.rawValue
        let confidence = "\(Int((observation.confidence * 100).rounded()))%"
        guard observation.isConfident else {
            return Outcome(selectedPanColorName: nil, mappedDoctor: nil, message: "Possible \(family) pan (\(confidence)); choose the color manually to confirm.", isWarning: true)
        }
        let cleanMappings = LabSettingsService.sanitizedDoctorPanColorMappings(mappings)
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
        guard let panDoctor, let scannedDoctor,
              !panDoctor.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !scannedDoctor.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              DoctorDailyReportService.doctorIdentityKey(panDoctor) != DoctorDailyReportService.doctorIdentityKey(scannedDoctor),
              !DoctorDailyReportService.caseMatchesDoctor(providerName: scannedDoctor, doctor: DoctorContact(name: panDoctor, emailTo: ""), allDoctors: []) else { return nil }
        return "Pan color maps to \(panDoctor), but the card reads \(scannedDoctor). Check the doctor before saving."
    }

    static func observe(image: UIImage) async -> LabCasePanColorObservation? {
        await Task.detached(priority: .userInitiated) {
            LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: LabCardImageNormalizer.cardBounds(in: image))
        }.value
    }
}
