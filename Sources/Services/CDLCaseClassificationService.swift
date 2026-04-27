import Foundation

enum CDLCaseClassificationService {
    static func normalizedCaseType(_ value: String?) -> String? {
        guard let cleaned = cleanedDisplayValue(value) else { return nil }
        guard !invalidCaseTypeKeys.contains(comparisonKey(cleaned)) else { return nil }
        return canonicalCaseType(cleaned)
    }

    static func reportableCaseMixLabel(product: String?, caseType: String?) -> String? {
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
}
