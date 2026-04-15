import Foundation

struct CaseCoveragePrintoutService {
    static func buildItems(rows: [CDLCaseLog], patients: [Patient]) -> [CaseStatusPrintoutItem] {
        let patientLookup = buildPatientLookup(patients: patients)

        return rows
            .sorted { lhs, rhs in
                let leftName = printableSortName(for: lhs, patientLookup: patientLookup)
                let rightName = printableSortName(for: rhs, patientLookup: patientLookup)
                let nameOrder = leftName.localizedCaseInsensitiveCompare(rightName)
                if nameOrder != .orderedSame {
                    return nameOrder == .orderedAscending
                }
                return DoctorDailyReportService.caseNumber(lhs) < DoctorDailyReportService.caseNumber(rhs)
            }
            .map { row in
                let matchedPatient = matchedPatient(for: row, patientLookup: patientLookup)
                return CaseStatusPrintoutItem(
                    caseNumber: DoctorDailyReportService.caseNumber(row),
                    patientName: printablePatientName(for: row, matchedPatient: matchedPatient),
                    provider: row.provider.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Unknown" : row.provider,
                    locationStatus: CaseStatusPrintoutPDFService.locationStatusLabel(for: row),
                    sentDate: row.sentToCdlAt,
                    receivedDate: row.receivedFromCdlAt
                )
            }
    }

    private static func buildPatientLookup(patients: [Patient]) -> [PatientLookupKey: Patient] {
        var lookup: [PatientLookupKey: Patient] = [:]
        lookup.reserveCapacity(patients.count)

        for patient in patients {
            guard let key = patientLookupKey(for: patient), lookup[key] == nil else { continue }
            lookup[key] = patient
        }

        return lookup
    }

    private static func matchedPatient(
        for row: CDLCaseLog,
        patientLookup: [PatientLookupKey: Patient]
    ) -> Patient? {
        guard let key = patientLookupKey(for: row) else { return nil }
        return patientLookup[key]
    }

    private static func patientLookupKey(for patient: Patient) -> PatientLookupKey? {
        let lastName = patient.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
        let last4 = String(patient.last4.filter(\.isNumber).prefix(4))

        guard !lastName.isEmpty, !firstInitial.isEmpty, !last4.isEmpty else { return nil }
        return PatientLookupKey(lastName: lastName, firstInitial: firstInitial, last4: last4)
    }

    private static func patientLookupKey(for row: CDLCaseLog) -> PatientLookupKey? {
        guard let components = PatientCaseLinker.components(from: row) else { return nil }
        let lastName = components.lastName.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let firstInitial = components.firstInitial.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let last4 = String(components.last4.filter(\.isNumber).prefix(4))

        guard !lastName.isEmpty, !firstInitial.isEmpty, !last4.isEmpty else { return nil }
        return PatientLookupKey(lastName: lastName, firstInitial: firstInitial, last4: last4)
    }

    private static func printableSortName(
        for row: CDLCaseLog,
        patientLookup: [PatientLookupKey: Patient]
    ) -> String {
        let matchedPatient = matchedPatient(for: row, patientLookup: patientLookup)
        if let matchedPatient {
            let lastName = matchedPatient.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty {
                return lastName
            }
        }

        if let components = PatientCaseLinker.components(from: row) {
            let lastName = components.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty {
                return lastName
            }
        }

        let patientID = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines)
        if !patientID.isEmpty {
            return patientID
        }

        let label = (row.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return label.isEmpty ? "Unknown patient" : label
    }

    private static func printablePatientName(for row: CDLCaseLog, matchedPatient: Patient?) -> String {
        if let matchedPatient {
            let lastName = matchedPatient.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            let firstName = matchedPatient.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !lastName.isEmpty, !firstName.isEmpty {
                return "\(lastName), \(firstName)"
            }

            let fullName = matchedPatient.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
            if !fullName.isEmpty {
                return fullName
            }
        }

        if let components = PatientCaseLinker.components(from: row) {
            let lastName = components.lastName.trimmingCharacters(in: .whitespacesAndNewlines)
            let firstInitial = components.firstInitial.trimmingCharacters(in: .whitespacesAndNewlines)
            let last4 = components.last4.trimmingCharacters(in: .whitespacesAndNewlines)
            let compactIdentifier = "\(lastName), \(firstInitial)\(last4)"
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !compactIdentifier.isEmpty {
                return compactIdentifier
            }
        }

        let patientID = row.patientId.trimmingCharacters(in: .whitespacesAndNewlines)
        if !patientID.isEmpty {
            return patientID
        }

        let label = (row.label ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !label.isEmpty {
            return label
        }

        return "Unknown patient"
    }
}

private struct PatientLookupKey: Hashable {
    let lastName: String
    let firstInitial: String
    let last4: String
}
