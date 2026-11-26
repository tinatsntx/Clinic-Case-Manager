import Foundation
import SwiftData

enum PatientCaseLinker {
    private static let backfillBatchSize = 200
    // Like the existing doctor-number note, this survives backups and sync
    // without changing the stored model. It contains no rejected identity.
    static let identityReviewNote = "Patient identity review required. Verify identity before removing this note."

    static func identityReviewRequired(for row: CDLCaseLog) -> Bool {
        (row.notes ?? "").components(separatedBy: .newlines).contains {
            $0.trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare(identityReviewNote) == .orderedSame
        }
    }

    private static func flagIdentityReview(_ row: CDLCaseLog) {
        if !identityReviewRequired(for: row) {
            let notes = (row.notes ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            row.notes = notes.isEmpty ? identityReviewNote : notes + "\n" + identityReviewNote
        }
        row.needsReview = true
    }

    struct Components {
        let lastName: String
        let firstInitial: String
        let last4: String
        var hasKnownInitial: Bool = true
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
        guard !identityReviewRequired(for: row), let c = components(from: row), c.hasKnownInitial else { return false }
        let patientInitial = String(patient.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1))
        return normalized(patient.lastName) == normalized(c.lastName)
            && normalized(patientInitial) == normalized(c.firstInitial)
            && normalizedDigits(patient.last4) == normalizedDigits(c.last4)
    }

    @discardableResult
    static func backfillPatientsFromCases(in context: ModelContext) -> Int {
        var patients = (try? context.fetch(FetchDescriptor<Patient>())) ?? []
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
                // Existing records are not migrated or marked by this maintenance pass.
                if ensurePatientExists(for: row, in: context, patients: &patients, flagReview: false) != nil {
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
        return ensurePatientExists(for: row, firstNameHint: firstNameHint, in: context, patients: &patients)
    }

    @discardableResult
    private static func ensurePatientExists(
        for row: CDLCaseLog,
        firstNameHint: String? = nil,
        in context: ModelContext,
        patients: inout [Patient],
        flagReview: Bool = true
    ) -> Patient? {
        guard !identityReviewRequired(for: row) else {
            if flagReview { row.needsReview = true }
            return nil
        }
        guard let c = components(from: row) else { return nil }
        let initial = c.firstInitial.prefix(1).uppercased()
        let hint = (firstNameHint ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard c.hasKnownInitial,
              hint.isEmpty || hint.prefix(1).uppercased() == initial else {
            if flagReview { flagIdentityReview(row) }
            return nil
        }

        let matches = patients.filter { patient in
            normalized(patient.lastName) == normalized(c.lastName)
                && normalizedDigits(patient.last4) == normalizedDigits(c.last4)
        }

        if matches.count > 1 {
            // Multiple patients map to the same identity key; skip auto-link to avoid bad merges.
            if flagReview { flagIdentityReview(row) }
            return nil
        }

        if let existing = matches.first {
            let existingInitial = String(existing.firstName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
            guard existingInitial == initial else {
                if flagReview { flagIdentityReview(row) }
                return nil
            }
            let storedFirstName = existing.firstName.trimmingCharacters(in: .whitespacesAndNewlines)
            let hintedFirstName = resolvedFirstName(firstNameHint, expectedInitial: initial)
            var changed = false
            if let hintedFirstName, hintedFirstName.count > 1 {
                if storedFirstName.count <= 1 {
                    // Stored name is a bare initial; fill it from the matching hint.
                    existing.firstName = hintedFirstName
                    changed = true
                } else if storedFirstName.caseInsensitiveCompare(hintedFirstName) != .orderedSame {
                    // Different full first name (e.g. Jane vs Janet): never overwrite; require identity review.
                    if flagReview { flagIdentityReview(row) }
                    return nil
                }
            }
            if existing.lastName != c.lastName { existing.lastName = c.lastName; changed = true }
            if existing.last4 != c.last4 { existing.last4 = c.last4; changed = true }
            if changed { existing.updatedAt = .now }
            return existing
        }

        let newPatient = Patient(
            firstName: resolvedFirstName(firstNameHint, expectedInitial: c.firstInitial.prefix(1).uppercased()) ?? c.firstInitial.prefix(1).uppercased(),
            lastName: c.lastName,
            last4: c.last4,
            risk: .low
        )
        context.insert(newPatient)
        patients.append(newPatient)
        return newPatient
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

    private static func components(fromLabel label: String?) -> Components? {
        guard let label, !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        let pattern = #"(?i)^\s*([A-Z][A-Z'\-]{1,})\s+([A-Z])\s+(\d{4})\s*$"#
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
                last4: normalizedDigits(m[1]),
                hasKnownInitial: false
            )
        }
        return nil
    }

    private static func components(fromCaseText row: CDLCaseLog) -> Components? {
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
                return Components(lastName: lastName, firstInitial: "X", last4: last4, hasKnownInitial: false)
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
        String(value.filter(\.isNumber).prefix(4))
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
