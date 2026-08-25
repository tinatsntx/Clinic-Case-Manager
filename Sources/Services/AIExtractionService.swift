import Foundation
import UIKit

enum AIExtractionField: String, CaseIterable, Codable, Identifiable, Hashable {
    case patientID = "patient_id"
    case doctor = "doctor"
    case product = "product"
    case caseType = "case_type"
    case tooth = "tooth"
    case shade = "shade"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .patientID: return "Patient ID"
        case .doctor: return "Doctor"
        case .product: return "Product"
        case .caseType: return "Case Type"
        case .tooth: return "Tooth"
        case .shade: return "Shade"
        }
    }
}

enum AIExtractionFieldSource: String, Codable {
    case parser
    case ai
    case unknown

    init(serverValue: String?) {
        let normalized = (serverValue ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch normalized {
        case "parser":
            self = .parser
        case "ai":
            self = .ai
        default:
            self = .unknown
        }
    }
}

struct AIExtractionFieldMetadata: Equatable {
    var source: AIExtractionFieldSource
    var confidence: Double?
}

struct AIExtractionDraftFields: Codable {
    var patientID: String?
    var doctor: String?
    var product: String?
    var caseType: String?
    var tooth: String?
    var shade: String?

    enum CodingKeys: String, CodingKey {
        case patientID = "patient_id"
        case doctor
        case product
        case caseType = "case_type"
        case tooth
        case shade
    }
}

struct AIExtractionResult {
    var values: [AIExtractionField: String]
    var metadata: [AIExtractionField: AIExtractionFieldMetadata]
    var patientIdentityHint: PatientIdentityHint?
    var patientIdentityMetadata: AIExtractionFieldMetadata?
    var patientLast4Hint: String?

    var isEmpty: Bool {
        values.isEmpty && patientIdentityHint == nil && patientLast4Hint == nil
    }
}

/// Keeps the OCR-assist request narrow while still making patient identity a
/// verification task. A parser-shaped patient ID can be syntactically valid
/// even when Vision misread one character, so identity must not be fill-only.
enum AIExtractionPolicy {
    static func requiredFields(
        patientIDNeedsFallback: Bool,
        doctorNeedsFallback: Bool,
        productNeedsFallback: Bool,
        caseTypeNeedsFallback: Bool,
        toothNeedsFallback: Bool,
        shadeNeedsFallback: Bool,
        verifyPatientIdentity: Bool = true
    ) -> [AIExtractionField] {
        var requested: Set<AIExtractionField> = []
        if verifyPatientIdentity || patientIDNeedsFallback { requested.insert(.patientID) }
        if doctorNeedsFallback { requested.insert(.doctor) }
        if productNeedsFallback { requested.insert(.product) }
        if caseTypeNeedsFallback { requested.insert(.caseType) }
        if toothNeedsFallback { requested.insert(.tooth) }
        if shadeNeedsFallback { requested.insert(.shade) }
        return AIExtractionField.allCases.filter { requested.contains($0) }
    }
}

protocol AIExtractionService {
    func extractFields(
        ocrText: String,
        image: UIImage,
        draftFields: AIExtractionDraftFields,
        requiredFields: [AIExtractionField]
    ) async throws -> AIExtractionResult
}
