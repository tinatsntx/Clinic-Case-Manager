import Foundation

struct LabPatientResolution: Equatable {
    let patientRecordID: UUID?
    let patientDisplayKey: String
    let canonicalPatientID: String?
    let matchedExistingPatient: Bool
}

enum LabPatientLinkService {
    static func resolve(input: String, patients: [Patient]) -> LabPatientResolution? {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        let canonicalPatientID =
            PatientIdentityFormatter.canonicalPatientID(from: trimmed)
            ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(trimmed)
        let hint =
            PatientIdentityFormatter.hint(fromPatientID: trimmed)
            ?? PatientIdentityFormatter.hint(fromLabel: trimmed)

        if let canonicalPatientID,
           let patient = exactPatientMatch(for: canonicalPatientID, patients: patients) {
            return matchedResolution(for: patient)
        }

        if let hint,
           let patient = hintedPatientMatch(for: hint, patients: patients) {
            return matchedResolution(for: patient)
        }

        let normalizedDisplayKey =
            canonicalPatientID.flatMap { PatientIdentityFormatter.label(from: $0) }
            ?? hintDisplayKey(from: hint)
            ?? trimmed.uppercased()

        return LabPatientResolution(
            patientRecordID: nil,
            patientDisplayKey: normalizedDisplayKey,
            canonicalPatientID: canonicalPatientID,
            matchedExistingPatient: false
        )
    }

    static func matches(_ row: LabWorkLog, patient: Patient) -> Bool {
        if row.patientRecordID == patient.id {
            return true
        }

        guard let patientCanonicalID = canonicalPatientID(for: patient) else {
            return false
        }

        return row.canonicalPatientID == patientCanonicalID
    }

    static func canonicalPatientID(for patient: Patient) -> String? {
        let lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1).uppercased()
        let last4 = String(patient.last4.filter(\.isNumber).prefix(4))

        guard !lastName.isEmpty, !firstInitial.isEmpty, last4.count == 4 else {
            return nil
        }

        return "\(lastName), \(firstInitial)\(last4)"
    }

    private static func exactPatientMatch(for canonicalID: String, patients: [Patient]) -> Patient? {
        let matches = patients.filter { canonicalPatientID(for: $0) == canonicalID }
        guard matches.count == 1 else { return nil }
        return matches.first
    }

    private static func hintedPatientMatch(for hint: PatientIdentityHint, patients: [Patient]) -> Patient? {
        guard let last4 = hint.last4,
              last4.count == 4 else {
            return nil
        }

        let last4Matches = patients.filter { patient in
            String(patient.last4.filter(\.isNumber).prefix(4)) == last4
        }

        if let expectedLastName = normalizedLastName(hint.lastName) {
            let surnameMatches = last4Matches.filter {
                normalizedLastName($0.lastName) == expectedLastName
            }
            if surnameMatches.count == 1 {
                return surnameMatches.first
            }
        }

        guard let firstInitial = hint.firstInitial?.uppercased() else {
            return nil
        }

        let primaryCandidates = last4Matches.filter { patient in
            String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased() == firstInitial
        }

        if primaryCandidates.count == 1 {
            return primaryCandidates.first
        }

        guard let expectedLastName = normalizedLastName(hint.lastName) else {
            return nil
        }

        let narrowedSurnameMatches = primaryCandidates.filter {
            normalizedLastName($0.lastName) == expectedLastName
        }

        guard narrowedSurnameMatches.count == 1 else { return nil }
        return narrowedSurnameMatches.first
    }

    private static func matchedResolution(for patient: Patient) -> LabPatientResolution {
        LabPatientResolution(
            patientRecordID: patient.id,
            patientDisplayKey: patient.displayLabel,
            canonicalPatientID: canonicalPatientID(for: patient),
            matchedExistingPatient: true
        )
    }

    private static func hintDisplayKey(from hint: PatientIdentityHint?) -> String? {
        guard let hint else { return nil }
        let lastName = hint.lastName?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = hint.firstInitial?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let last4 = hint.last4?.trimmingCharacters(in: .whitespacesAndNewlines)

        guard let lastName, !lastName.isEmpty else { return nil }

        var parts: [String] = [lastName]
        if let firstInitial, !firstInitial.isEmpty {
            parts.append(firstInitial)
        }
        if let last4, !last4.isEmpty {
            parts.append(last4)
        }

        return parts.joined(separator: " ")
    }

    private static func normalizedLastName(_ value: String?) -> String? {
        let normalized = (value ?? "")
            .uppercased()
            .replacingOccurrences(of: #"[^\p{L}]"#, with: "", options: .regularExpression)
        return normalized.isEmpty ? nil : normalized
    }
}
