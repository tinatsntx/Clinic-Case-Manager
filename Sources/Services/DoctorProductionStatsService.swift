import Foundation

/// Fair counting rules for doctor production reporting.
///
/// Production counts drive how doctors are compared to each other, so they have
/// to resist three ways a raw row count overstates the work done: the same case
/// entered twice, a remake or redo entered as a brand new case, and one
/// patient's treatment split across several case rows. This service is the one
/// place those rules live, so the import screen and the executive report can
/// never disagree about what counts as rework.
enum DoctorProductionStatsService {
    /// Shared with the import screen's redo detection so a case tagged at intake
    /// and a case classified at report time always use the same wording.
    static let reworkKeywordPattern = #"(?i)\b(?:redo|re[-\s]?do|redone|remake|re[-\s]?make|rework|re[-\s]?work)\b"#

    private static let unknownPatientTokens: Set<String> = ["", "UNKNOWN", "UNKNOWN PATIENT", "N/A", "NA", "-", "--"]

    // MARK: - Identity

    /// Counting key for a case: the lab's case number when present, otherwise
    /// the row's own identity. Two rows sharing a case number are one case.
    static func caseIdentityKey(for row: CDLCaseLog) -> String {
        let trimmed = (row.docCaseId ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .uppercased()
        return trimmed.isEmpty ? row.id.uuidString : trimmed
    }

    /// Counting key for a patient, as `LASTNAME|1234`.
    ///
    /// When the identifier cannot be read the row falls back to its own case
    /// key, so two unreadable patients stay two patients. Counting toward more
    /// patients is the safe direction: a doctor must never lose credit for real
    /// treatment because the OCR missed an ID.
    static func patientProductionKey(for row: CDLCaseLog) -> String {
        normalizedPatientKey(row.patientId)
            ?? normalizedPatientKey(row.label)
            ?? caseIdentityKey(for: row)
    }

    static func patientProductionKey(forLab row: LabWorkLog) -> String {
        if let normalizedKey = normalizedPatientKey(row.patientDisplayKey) {
            return normalizedKey
        }
        if let patientRecordID = row.patientRecordID {
            return "PATIENT_RECORD|\(patientRecordID.uuidString)"
        }
        return row.id.uuidString
    }

    /// Accepts the shapes the app stores patients in - `DOE, J1234`,
    /// `DOE J 1234`, `DOE, JOHN 1234` - and reduces them to one key.
    static func normalizedPatientKey(_ value: String?) -> String? {
        guard let value else { return nil }
        let upper = value.uppercased().trimmingCharacters(in: .whitespacesAndNewlines)
        guard !unknownPatientTokens.contains(upper) else { return nil }

        let digits = String(upper.filter(\.isNumber).suffix(4))
        guard digits.count == 4 else { return nil }

        let letters = upper.filter { $0.isLetter || $0 == "," || $0 == " " }
        let lastNameSource = letters.split(separator: ",").first ?? Substring(letters)
        let lastName = lastNameSource
            .split(separator: " ")
            .first
            .map(String.init)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        guard lastName.count >= 2, !unknownPatientTokens.contains(lastName) else { return nil }

        return "\(lastName)|\(digits)"
    }

    // MARK: - Rework

    /// True when the case represents work being done again rather than new
    /// production.
    ///
    /// The intake status is not enough on its own: `applyReceive` and the
    /// direction-change helper overwrite `rework` as the case moves through the
    /// workflow, so a finished remake looks like first-time production by the
    /// time it reaches a report. The RX and charting text that triggered the
    /// original tag is stored on the row, so classification is re-derived here
    /// and works on cases saved before this rule existed.
    static func isReworkProduction(_ row: CDLCaseLog) -> Bool {
        if row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "rework" {
            return true
        }
        let candidates = [row.caseType, row.product, row.notes, row.rxInstructionsRaw, row.chartingNotesRaw]
        return candidates.contains { containsReworkKeyword($0) }
    }

    static func containsReworkKeyword(_ value: String?) -> Bool {
        guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return false }
        return value.range(of: reworkKeywordPattern, options: .regularExpression) != nil
    }

    // MARK: - Aggregation

    /// Collapses duplicate entries of the same case, keeping the earliest row so
    /// the case counts in the period it was first entered.
    static func dedupedProductionRows(_ rows: [CDLCaseLog]) -> [CDLCaseLog] {
        var earliestByKey: [String: CDLCaseLog] = [:]
        for row in rows {
            let key = caseIdentityKey(for: row)
            guard let existing = earliestByKey[key] else {
                earliestByKey[key] = row
                continue
            }
            if row.date < existing.date {
                earliestByKey[key] = row
            }
        }
        return earliestByKey.values.sorted { $0.date < $1.date }
    }

    static func distinctPatientCount(cdlRows: [CDLCaseLog], labRows: [LabWorkLog] = []) -> Int {
        var keys = Set(cdlRows.map { patientProductionKey(for: $0) })
        for row in labRows {
            keys.insert(patientProductionKey(forLab: row))
        }
        return keys.count
    }

    static func reworkCount(in rows: [CDLCaseLog]) -> Int {
        dedupedProductionRows(rows).filter(isReworkProduction).count
    }
}
