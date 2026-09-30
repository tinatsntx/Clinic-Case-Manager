import Foundation
import UIKit

/// Transient scan evidence. Never write this from the app, sync it, include it
/// in a backup, or send it to the audit log. Only synthetic fixture tests export.
struct LabCaseCardScanDiagnostics: Codable, Equatable {
    struct FieldLine: Codable, Equatable {
        let field: LabCardField
        let text: String
        let confidence: Float
        let pass: String
        let boundingBox: CGRect
        let source: LabCardFieldEvidence.Source
    }
    let rectangleDetected: Bool
    let rectangleConfidence: Float?
    let cardBounds: CGRect?
    let cardThumbnailPNG: Data?
    let fieldLines: [FieldLine]
    let patientReasonCodes: [String]
    let conflictingPatientReadings: [String]
    let warnings: [String]
    let aiAssist: String
    var panColor: LabCasePanColorObservation?

    static func make(normalized: LabCardNormalizedImage, result: LabCaseCardScanResult, panColor: LabCasePanColorObservation?, aiAssist: String) -> Self {
        let size = normalized.cardImage.size
        let scale = min(1, 600 / max(1, max(size.width, size.height)))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let thumbnail = UIGraphicsImageRenderer(size: CGSize(width: max(1, size.width * scale), height: max(1, size.height * scale)), format: format).image { _ in
            normalized.cardImage.draw(in: CGRect(x: 0, y: 0, width: max(1, size.width * scale), height: max(1, size.height * scale)))
        }
        let fieldLines = result.debugEvidence.flatMap { evidence in
            evidence.lines.map { FieldLine(field: evidence.field, text: $0.text, confidence: $0.confidence, pass: String(describing: $0.pass), boundingBox: $0.boundingBox, source: evidence.source) }
        }
        var reasons = result.patientReasonCodes
        if !normalized.metadata.rectangleDetected { reasons.append(LabCardPatientReason.rectangleNotDetected) }
        if !result.debugEvidence.contains(where: { $0.field == .patientName && $0.source == .labeled }) { reasons.append(LabCardPatientReason.noLabeledEvidence) }
        return Self(rectangleDetected: normalized.metadata.rectangleDetected, rectangleConfidence: normalized.metadata.rectangleConfidence, cardBounds: normalized.metadata.cardBounds, cardThumbnailPNG: thumbnail.pngData(), fieldLines: fieldLines, patientReasonCodes: Array(Set(reasons)).sorted(), conflictingPatientReadings: result.conflictingPatientReadings, warnings: result.warnings, aiAssist: aiAssist, panColor: panColor)
    }

    static let reasonMessages: [String: String] = [
        LabCardPatientReason.noLabeledEvidence: "No labeled patient name was read.",
        LabCardPatientReason.rectangleNotDetected: "The card edges were not found; template name regions were skipped.",
        LabCardPatientReason.identifierAmbiguous: "More than one patient identifier was read.",
        LabCardPatientReason.nameMissing: "The patient name was not readable.",
        LabCardPatientReason.nameBlocked: "Form words or a short fragment were rejected as a name.",
        LabCardPatientReason.nameOrderAmbiguous: "The name order needs confirmation.",
        LabCardPatientReason.storedMatchAmbiguous: "More than one saved patient matches; no stored identifier was chosen.",
        LabCardPatientReason.last4Missing: "The name was read; confirm the last four digits.",
        LabCardPatientReason.nameConflict: "Different patient readings need review.",
        LabCardPatientReason.aiNameOnly: "AI read a name without an identifier; the draft remains unlinked."
    ]
}
