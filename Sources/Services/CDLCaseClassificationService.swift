import Foundation

enum CDLCaseClassificationService {
    static let dentureRPDComboCaseType = "Denture + RPD Combo"

    static func normalizedCaseType(_ value: String?) -> String? {
        guard let cleaned = cleanedDisplayValue(value) else { return nil }
        guard !invalidCaseTypeKeys.contains(comparisonKey(cleaned)) else { return nil }
        return canonicalCaseType(cleaned)
    }

    static func reportableCaseMixLabel(product: String?, caseType: String?) -> String? {
        if isDentureRPDCombo(product: product, caseType: caseType) {
            return dentureRPDComboCaseType
        }

        if let cleanedCaseType = normalizedCaseType(caseType) {
            return cleanedCaseType
        }

        if let derivedCaseType = derivedCaseType(fromProduct: product) {
            return derivedCaseType
        }

        return nil
    }

    static func normalizedProduct(_ value: String?) -> String? {
        guard let cleaned = cleanedDisplayValue(value) else { return nil }
        guard !invalidCaseTypeKeys.contains(comparisonKey(cleaned)) else { return nil }
        return cleaned
    }

    static func derivedCaseType(fromProduct product: String?) -> String? {
        guard let cleaned = cleanedDisplayValue(product) else { return nil }
        let key = comparisonKey(cleaned)

        if isDentureRPDCombo(product: cleaned, caseType: nil) {
            return dentureRPDComboCaseType
        }
        if key.contains("implant") { return "Implant" }
        if key.contains("denture")
            || key.contains("avadent")
            || key.contains("acrylic setup")
            || key.contains("setup process") {
            return "Denture"
        }
        if key.contains("crown") { return "Crown" }
        if key.contains("bridge") || key.contains("fpd") { return "Bridge" }
        if key.contains("rpd") || key.contains("partial") { return "RPD" }
        if key.contains("retainer") || key.contains("vacuform") || key.contains("template") { return "Retainer" }
        if key.contains("night guard") || key.contains("nightguard") || key.contains("guard") { return "Night Guard" }
        if key.contains("flipper") { return "Flipper" }
        if key.contains("model") { return "Model" }
        return nil
    }

    private static let invalidCaseTypeKeys: Set<String> = [
        "at cdl",
        "case",
        "case type",
        "cdl",
        "completed",
        "digital",
        "digital case",
        "incoming",
        "intake",
        "n a",
        "na",
        "new case",
        "none",
        "open",
        "outgoing",
        "product",
        "rework",
        "routine",
        "rush",
        "unknown",
        "unspecified"
    ]

    private static let canonicalCaseTypes: [String: String] = [
        "bridge": "Bridge",
        "crown": "Crown",
        "denture": "Denture",
        "denture rpd combo": dentureRPDComboCaseType,
        "flipper": "Flipper",
        "implant": "Implant",
        "model": "Model",
        "night guard": "Night Guard",
        "partial": "RPD",
        "retainer": "Retainer",
        "rpd": "RPD"
    ]

    private static func cleanedDisplayValue(_ value: String?) -> String? {
        let cleaned = (value ?? "")
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty ? nil : cleaned
    }

    private static func comparisonKey(_ value: String) -> String {
        value
            .lowercased()
            .replacingOccurrences(of: #"[^a-z0-9]+"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func canonicalCaseType(_ value: String) -> String {
        canonicalCaseTypes[comparisonKey(value)] ?? value
    }

    private static func isDentureRPDCombo(product: String?, caseType: String?) -> Bool {
        let text = [caseType, product]
            .compactMap(cleanedDisplayValue)
            .joined(separator: " ")
        let key = comparisonKey(text)
        guard !key.isEmpty, hasPartialSignal(key) else { return false }
        return hasCompleteDentureSignal(key)
    }

    private static func hasPartialSignal(_ key: String) -> Bool {
        key.contains("rpd")
            || key.contains("partial")
            || key.contains("partials")
    }

    private static func hasCompleteDentureSignal(_ key: String) -> Bool {
        let completeDentureSignals = [
            "complete denture",
            "complete dentures",
            "full denture",
            "full dentures",
            "upper denture",
            "lower denture",
            "denture upper",
            "denture lower",
            "maxillary denture",
            "mandibular denture",
            "denture maxillary",
            "denture mandibular",
            "avadent",
            "acrylic setup",
            "setup process"
        ]
        return completeDentureSignals.contains { key.contains($0) }
    }
}
