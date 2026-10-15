import Foundation

/// A read-only report of the surname/last-four groups used by the legacy linker.
/// It does not infer a correct identity, change records, or emit patient data.
enum PatientInitialReviewService {
    struct Finding: Identifiable {
        let id: UUID
        let patientLabel: String
        let patientInitial: String
        let caseInitials: [String]
        let caseCount: Int
    }

    private struct Key: Hashable {
        let lastName: String
        let last4: String
    }

    static func findings(patients: [Patient], cases: [CDLCaseLog]) -> [Finding] {
        var groups: [Key: [String]] = [:]
        for row in cases {
            guard let identity = PatientCaseLinker.components(from: row), identity.hasKnownInitial else { continue }
            let key = Key(lastName: normalized(identity.lastName), last4: identity.last4)
            groups[key, default: []].append(identity.firstInitial)
        }
        return patients.compactMap { patient in
            let key = Key(lastName: normalized(patient.lastName), last4: String(patient.last4.filter(\.isNumber).prefix(4)))
            guard let initials = groups[key], !initials.isEmpty else { return nil }
            let distinct = Set(initials).sorted()
            let patientInitial = String(normalized(patient.firstName).prefix(1))
            guard distinct.count > 1 || distinct.contains(where: { $0 != patientInitial }) else { return nil }
            return Finding(id: patient.id, patientLabel: patient.displayLabel, patientInitial: patientInitial,
                           caseInitials: distinct, caseCount: initials.count)
        }
    }

    private static func normalized(_ value: String) -> String {
        value.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    }
}
