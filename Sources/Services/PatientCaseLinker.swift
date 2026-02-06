import Foundation
import SwiftData

enum PatientCaseLinker {
    struct Components {
        let lastName: String
        let firstInitial: String
        let last4: String
    }

    static func components(from row: CDLCaseLog) -> Components? {
        if let fromLabel = components(fromLabel: row.label) {
            return fromLabel
        }
        if let fromPatientID = components(fromPatientID: row.patientId) {
            return fromPatientID
        }
        return nil
    }

    static func matches(_ row: CDLCaseLog, patient: Patient) -> Bool {
        guard let c = components(from: row) else { return false }
        let patientInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1))
        return normalized(patient.lastName) == normalized(c.lastName)
            && normalized(patientInitial) == normalized(c.firstInitial)
            && normalizedDigits(patient.last4) == normalizedDigits(c.last4)
    }

    @discardableResult
    static func ensurePatientExists(for row: CDLCaseLog, in context: ModelContext) -> Patient? {
        guard let c = components(from: row) else { return nil }
        let patients = (try? context.fetch(FetchDescriptor<Patient>())) ?? []

        if let existing = patients.first(where: { patient in
            normalized(patient.lastName) == normalized(c.lastName)
                && normalizedDigits(patient.last4) == normalizedDigits(c.last4)
        }) {
            let initial = c.firstInitial.prefix(1).uppercased()
            let existingInitial = String(existing.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
            if existingInitial != initial { existing.firstName = initial }
            if existing.lastName != c.lastName { existing.lastName = c.lastName }
            if existing.last4 != c.last4 { existing.last4 = c.last4 }
            existing.updatedAt = .now
            return existing
        }

        let newPatient = Patient(
            firstName: c.firstInitial.prefix(1).uppercased(),
            lastName: c.lastName,
            last4: c.last4,
            risk: .low
        )
        context.insert(newPatient)
        return newPatient
    }

    private static func components(fromLabel label: String?) -> Components? {
        guard let label, !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        let pattern = #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+(\d{4})\s*$"#
        guard let m = capture(label, pattern: pattern), m.count >= 3 else { return nil }
        return Components(
            lastName: m[0].uppercased(),
            firstInitial: m[1].uppercased(),
            last4: normalizedDigits(m[2])
        )
    }

    private static func components(fromPatientID patientID: String?) -> Components? {
        guard let patientID else { return nil }

        let patternPrimary = #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#
        if let m = capture(patientID, pattern: patternPrimary), m.count >= 3 {
            return Components(
                lastName: m[0].uppercased(),
                firstInitial: m[1].uppercased(),
                last4: normalizedDigits(m[2])
            )
        }

        let patternFallback = #"(?i)\b([A-Z][A-Z'\-]{1,})\b.*?\b([0-9]{4})\b"#
        if let m = capture(patientID, pattern: patternFallback), m.count >= 2 {
            return Components(
                lastName: m[0].uppercased(),
                firstInitial: "X",
                last4: normalizedDigits(m[1])
            )
        }
        return nil
    }

    private static func normalized(_ value: String) -> String {
        value.uppercased().trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedDigits(_ value: String) -> String {
        String(value.filter(\.isNumber).prefix(4))
    }

    private static func capture(_ s: String, pattern: String) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = s as NSString
        guard let m = re.firstMatch(in: s, options: [], range: NSRange(location: 0, length: ns.length)) else {
            return nil
        }
        var groups: [String] = []
        for i in 1..<m.numberOfRanges {
            let r = m.range(at: i)
            if r.location != NSNotFound { groups.append(ns.substring(with: r)) }
        }
        return groups
    }
}
