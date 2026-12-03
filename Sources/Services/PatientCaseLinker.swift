import Foundation
import SwiftData

enum PatientCaseLinker {
    private static let backfillBatchSize = 200

    struct Components {
        let lastName: String
        let firstInitial: String
        let last4: String
    }

    struct IdentityKey: Hashable {
        let lastName: String
        let firstInitial: String
        let last4: String
    }

    static func identityKey(for row: CDLCaseLog) -> IdentityKey? {
        guard let c = components(from: row) else { return nil }
        return IdentityKey(
            lastName: normalized(c.lastName),
            firstInitial: normalized(c.firstInitial),
            last4: normalizedDigits(c.last4)
        )
    }

    static func identityKey(for patient: Patient) -> IdentityKey {
        if let key = components(fromClinicDisplayKey: patient.clinicDisplayKey) {
            return IdentityKey(
                lastName: key.lastName,
                firstInitial: key.firstInitial,
                last4: normalizedDigits(key.last4)
            )
        }
        let patientInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1))
        return IdentityKey(
            lastName: normalized(patient.lastName),
            firstInitial: normalized(patientInitial),
            last4: normalizedDigits(patient.last4)
        )
    }

    static func components(from row: CDLCaseLog) -> Components? {
        if let fromText = components(fromCaseText: row) {
            return fromText
        }
        if let fromPatientID = components(fromPatientID: row.patientId) {
            return fromPatientID
        }
        if let fromLabel = components(fromLabel: row.label) {
            return fromLabel
        }
        return nil
    }

    static func matches(_ row: CDLCaseLog, patient: Patient) -> Bool {
        guard let rowKey = identityKey(for: row) else { return false }
        return rowKey == identityKey(for: patient)
    }

    @discardableResult
    static func backfillPatientsFromCases(in context: ModelContext) -> Int {
        var patients = (try? context.fetch(FetchDescriptor<Patient>())) ?? []
        var patientsByBucket = buildPatientBucketIndex(from: patients)
        guard let suppressed = try? suppressedIdentities(in: context) else { return 0 }
        var touched = 0
        var offset = 0

        while true {
            var descriptor = FetchDescriptor<CDLCaseLog>(
                sortBy: [SortDescriptor(\.date), SortDescriptor(\.caseKey)]
            )
            descriptor.fetchLimit = backfillBatchSize
            descriptor.fetchOffset = offset

            let rows = (try? context.fetch(descriptor)) ?? []
            guard !rows.isEmpty else { break }

            for row in rows {
                if linkPatient(
                    for: row,
                    in: context,
                    patients: &patients,
                    patientsByBucket: &patientsByBucket,
                    suppressed: suppressed
                ) != nil {
                    touched += 1
                }
            }

            offset += rows.count
            guard rows.count == backfillBatchSize else { break }
        }

        if touched > 0 {
            try? context.save()
        }
        return touched
    }

    @discardableResult
    static func ensurePatientExists(for row: CDLCaseLog, firstNameHint: String? = nil, in context: ModelContext) -> Patient? {
        var patients = (try? context.fetch(FetchDescriptor<Patient>())) ?? []
        var patientsByBucket = buildPatientBucketIndex(from: patients)
        guard let suppressed = try? suppressedIdentities(in: context) else { return nil }
        return linkPatient(
            for: row,
            firstNameHint: firstNameHint,
            in: context,
            patients: &patients,
            patientsByBucket: &patientsByBucket,
            suppressed: suppressed
        )?.patient
    }

    static func savePatientLink(
        for row: CDLCaseLog, firstNameHint: String? = nil, in context: ModelContext,
        savePendingChanges: Bool = false, save: (ModelContext) throws -> Void
    ) throws {
        var patients = try context.fetch(FetchDescriptor<Patient>())
        var patientsByBucket = buildPatientBucketIndex(from: patients)
        let suppressed = try suppressedIdentities(in: context)
        let undo = linkPatient(
            for: row,
            firstNameHint: firstNameHint,
            in: context,
            patients: &patients,
            patientsByBucket: &patientsByBucket,
            suppressed: suppressed
        )?.undo
        guard savePendingChanges || undo != nil else { return }
        do {
            try save(context)
        } catch {
            undo?()
            throw error
        }
    }

    private static func patientBucketKey(lastName: String, last4: String) -> String {
        "\(normalized(lastName))|\(normalizedDigits(last4))"
    }

    private static func patientBucketKey(for patient: Patient) -> String {
        if let key = components(fromClinicDisplayKey: patient.clinicDisplayKey) {
            return patientBucketKey(lastName: key.lastName, last4: key.last4)
        }
        return patientBucketKey(lastName: patient.lastName, last4: patient.last4)
    }

    private static func buildPatientBucketIndex(from patients: [Patient]) -> [String: [Patient]] {
        var index: [String: [Patient]] = [:]
        index.reserveCapacity(patients.count)
        for patient in patients {
            index[patientBucketKey(for: patient), default: []].append(patient)
        }
        return index
    }

    private static func linkPatient(
        for row: CDLCaseLog,
        firstNameHint: String? = nil,
        in context: ModelContext,
        patients: inout [Patient],
        patientsByBucket: inout [String: [Patient]],
        suppressed: Set<String>
    ) -> (patient: Patient, undo: (() -> Void)?)? {
        guard let c = components(from: row), Patient.isValidLast4(c.last4) else { return nil }

        let targetLastName = normalized(c.lastName)
        let targetFirstInitial = normalized(c.firstInitial)
        let targetLast4 = normalizedDigits(c.last4)
        let bucketKey = "\(targetLastName)|\(targetLast4)"
        let bucketCandidates = patientsByBucket[bucketKey] ?? []

        let matches = bucketCandidates.filter { patient in
            if let key = components(fromClinicDisplayKey: patient.clinicDisplayKey) {
                return key.lastName == targetLastName && key.firstInitial == targetFirstInitial
                    && key.last4 == c.last4
            }
            return normalized(patient.lastName) == targetLastName
                && normalizedDigits(patient.last4) == targetLast4
        }

        if matches.count > 1 {
            // Multiple patients map to the same identity key; skip auto-link to avoid bad merges.
            return nil
        }

        if let existing = matches.first {
            if existing.clinicDisplayKey != nil { return (existing, nil) }
            let before = (
                firstName: existing.firstName, lastName: existing.lastName,
                last4: existing.last4, clinicDisplayKey: existing.clinicDisplayKey, updatedAt: existing.updatedAt
            )
            let initial = c.firstInitial.prefix(1).uppercased()
            let existingInitial = String(before.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
            let firstName = resolvedFirstName(firstNameHint, expectedInitial: initial)
                ?? (existingInitial == initial ? before.firstName : initial)
            guard firstName != before.firstName || c.lastName != before.lastName || c.last4 != before.last4 else {
                return (existing, nil)
            }
            existing.updateDisplayIdentity(firstName: firstName, lastName: c.lastName, last4: c.last4)
            existing.updatedAt = .now
            return (existing, {
                existing.firstName = before.firstName
                existing.lastName = before.lastName
                existing.last4 = before.last4
                existing.clinicDisplayKey = before.clinicDisplayKey
                existing.updatedAt = before.updatedAt
            })
        }

        guard !suppressed.contains(removalIdentity(lastName: c.lastName, last4: c.last4)) else { return nil }
        let newPatient = Patient(
            firstName: resolvedFirstName(firstNameHint, expectedInitial: c.firstInitial.prefix(1).uppercased()) ?? c.firstInitial.prefix(1).uppercased(),
            lastName: c.lastName,
            last4: c.last4,
            risk: .low
        )
        context.insert(newPatient)
        patients.append(newPatient)
        patientsByBucket[bucketKey, default: []].append(newPatient)
        return (newPatient, { context.delete(newPatient) })
    }

    private static func resolvedFirstName(_ value: String?, expectedInitial: String) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let normalizedExpectedInitial = expectedInitial.prefix(1).uppercased()
        let candidateInitial = String(trimmed.prefix(1)).uppercased()
        guard candidateInitial == normalizedExpectedInitial else { return nil }
        if trimmed.count <= 1 {
            return normalizedExpectedInitial
        }
        return trimmed
    }

    private static func suppressedIdentities(in context: ModelContext) throws -> Set<String> {
        // Some feature-specific in-memory contexts include only the models under test.
        let entityName = String(describing: DeviceRecordLocalDeletion.self)
        guard context.container.schema.entities.contains(where: { $0.name == entityName }) else { return [] }
        return Set(try context.fetch(FetchDescriptor<DeviceRecordLocalDeletion>()).compactMap(\.caseIdentity))
    }

    static func removalIdentity(for patient: Patient) -> String? {
        if let key = components(fromClinicDisplayKey: patient.clinicDisplayKey) {
            return removalIdentity(lastName: key.lastName, last4: key.last4)
        }
        guard !normalized(patient.lastName).isEmpty, Patient.isValidLast4(patient.last4) else { return nil }
        return removalIdentity(lastName: patient.lastName, last4: patient.last4)
    }

    private static func removalIdentity(lastName: String, last4: String) -> String {
        // Backfill also uses surname and suffix when the case has no first initial.
        "\(normalized(lastName))|\(last4)"
    }

    static func components(fromClinicDisplayKey key: String?) -> Components? {
        if let components = components(fromLabel: key) { return components }
        guard let key, let m = capture(key, pattern: #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#),
              m.count == 3, isMeaningfulLastName(m[0]) else { return nil }
        return Components(lastName: normalized(m[0]), firstInitial: normalized(m[1]), last4: m[2])
    }

    private static func components(fromLabel label: String?) -> Components? {
        guard let label, !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        let pattern = #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+([0-9]{4})\s*$"#
        guard let m = capture(label, pattern: pattern), m.count >= 3 else { return nil }
        let lastName = m[0].uppercased()
        guard isMeaningfulLastName(lastName) else { return nil }
        return Components(
            lastName: lastName,
            firstInitial: m[1].uppercased(),
            last4: normalizedDigits(m[2])
        )
    }

    private static func components(fromPatientID patientID: String?) -> Components? {
        guard let patientID else { return nil }

        let patternPrimary = #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s*,\s*([A-Z])\s*([0-9]{4})\s*$"#
        if let m = capture(patientID, pattern: patternPrimary), m.count >= 3 {
            let lastName = m[0].uppercased()
            guard isMeaningfulLastName(lastName) else { return nil }
            return Components(
                lastName: lastName,
                firstInitial: m[1].uppercased(),
                last4: normalizedDigits(m[2])
            )
        }

        let patternFallback = #"(?i)\b([A-Z][A-Z'\-]{1,})\b.*?\b([0-9]{4})\b"#
        if let m = capture(patientID, pattern: patternFallback), m.count >= 2 {
            let lastName = m[0].uppercased()
            guard isMeaningfulLastName(lastName) else { return nil }
            return Components(
                lastName: lastName,
                firstInitial: "X",
                last4: normalizedDigits(m[1])
            )
        }
        return nil
    }

    private static func components(fromCaseText row: CDLCaseLog) -> Components? {
        // Both case-text patterns require an opening parenthesis before "Last,".
        let rxHasParen = row.rxInstructionsRaw?.contains("(") == true
        let chartHasParen = row.chartingNotesRaw?.contains("(") == true
        let notesHasParen = row.notes?.contains("(") == true
        guard rxHasParen || chartHasParen || notesHasParen else { return nil }

        let text = [row.rxInstructionsRaw, row.chartingNotesRaw, row.notes]
            .compactMap { $0 }
            .joined(separator: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }

        let last4 = extractLast4(from: text)

        let namePattern = #"(?i)Patient'?s?\s+Name[^\n\r]*\(\s*Last\s*,\s*([A-Za-z'\-]{2,})\s*,\s*([A-Za-z'\-]{1,})"#
        if let m = capture(text, pattern: namePattern), m.count >= 2 {
            let lastName = m[0].uppercased()
            let firstInitial = String(m[1].prefix(1)).uppercased()
            if isMeaningfulLastName(lastName), let last4 {
                return Components(lastName: lastName, firstInitial: firstInitial, last4: last4)
            }
        }

        let lastOnlyPattern = #"(?i)\(\s*Last\s*,\s*([A-Za-z'\-]{2,})"#
        if let m = capture(text, pattern: lastOnlyPattern), m.count >= 1 {
            let lastName = m[0].uppercased()
            if isMeaningfulLastName(lastName), let last4 {
                return Components(lastName: lastName, firstInitial: "X", last4: last4)
            }
        }

        return nil
    }

    private static func extractLast4(from text: String) -> String? {
        let maskedPattern = #"\*{2,}\s*([0-9]{4})\b"#
        if let m = capture(text, pattern: maskedPattern), m.count >= 1 {
            return normalizedDigits(m[0])
        }

        let idPattern = #"(?i)\b(?:DOD|ID)\D*([0-9]{4})\b"#
        if let m = capture(text, pattern: idPattern), m.count >= 1 {
            return normalizedDigits(m[0])
        }
        return nil
    }

    private static func normalized(_ value: String) -> String {
        value.uppercased().trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func normalizedDigits(_ value: String) -> String {
        Patient.last4Input(value)
    }

    // Cases search runs this for every case on each keystroke; compiling the
    // same few patterns every call was a large share of that cost.
    private static let compiledPatterns = NSCache<NSString, NSRegularExpression>()

    private static func capture(_ s: String, pattern: String) -> [String]? {
        let re: NSRegularExpression
        if let cached = compiledPatterns.object(forKey: pattern as NSString) {
            re = cached
        } else {
            guard let compiled = try? NSRegularExpression(pattern: pattern) else { return nil }
            compiledPatterns.setObject(compiled, forKey: pattern as NSString)
            re = compiled
        }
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

    private static func isMeaningfulLastName(_ value: String) -> Bool {
        let cleaned = normalized(value)
        if cleaned.count < 2 { return false }
        let blocked = ["LAST", "FIRST", "PATIENT", "UNKNOWN", "NAME"]
        return !blocked.contains(cleaned)
    }
}
