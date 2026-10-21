import CryptoKit
import Foundation

enum CDLQCPhase: String, Codable, CaseIterable, Identifiable {
    case outgoing, incoming
    var id: String { rawValue }
    var title: String { self == .outgoing ? "Outgoing" : "Received" }
}

enum CDLQCState: String, Codable, CaseIterable, Identifiable {
    case unassessed, pass, fail, notApplicable
    var id: String { rawValue }
    var title: String {
        switch self {
        case .unassessed: return "Unassessed"
        case .pass: return "Pass"
        case .fail: return "Fail"
        case .notApplicable: return "Not applicable"
        }
    }
}

struct CDLQCItem: Identifiable {
    let id: String
    let title: String
    var handsOn = false
}

struct CDLQCCheck: Codable, Equatable {
    var version = 1
    var itemKey: String
    var phase: CDLQCPhase
    var state: CDLQCState
    var photoFilenames: [String]
    var evidenceFingerprint: String
    var note: String
    var checkedAt: Date
    var checkedBy: String
}

struct CDLQCAssessment {
    let recorded: CDLQCCheck?
    let stale: Bool
    var state: CDLQCState { stale ? .unassessed : recorded?.state ?? .unassessed }
}

/// Manual observations only. This service never changes workflow/needsReview,
/// reads image bytes, infers identity, calls AI, or grants clinical approval.
enum CDLCaseQCCheckService {
    static let enabledKey = "caseproof.localQC.enabled"

    static func items(for phase: CDLQCPhase) -> [CDLQCItem] {
        let identity = [
            CDLQCItem(id: "patient_display_key", title: "Labeled patient identity matches case"),
            CDLQCItem(id: "doctor_case_id", title: "Case number matches")
        ]
        if phase == .outgoing {
            return identity + [
                CDLQCItem(id: "rx_document", title: "Prescription and requested work included"),
                CDLQCItem(id: "scan_or_impression", title: "Expected scan, impression or model included"),
                CDLQCItem(id: "opposing", title: "Opposing evidence included when required"),
                CDLQCItem(id: "bite", title: "Bite record included when required"),
                CDLQCItem(id: "components", title: "Expected components and packing checked"),
                CDLQCItem(id: "impression_quality", title: "Impression / scan detail inspected", handsOn: true)
            ]
        }
        return identity + [
            CDLQCItem(id: "rx_consistency", title: "Returned work matches prescription and stage"),
            CDLQCItem(id: "tooth_or_site", title: "Tooth / arch / site matches order"),
            CDLQCItem(id: "components_returned", title: "Expected returned components checked"),
            CDLQCItem(id: "visible_condition", title: "Visible damage and packaging checked"),
            CDLQCItem(id: "shade", title: "Shade on paperwork matches prescription"),
            CDLQCItem(id: "clinical_inspection", title: "Fit, margins, contacts, bite and shade inspected", handsOn: true)
        ]
    }

    static func records(from values: [String]?) -> [CDLQCCheck] {
        (values ?? []).compactMap(decode)
    }

    static func assessment(itemKey: String, phase: CDLQCPhase, values: [String]?, row: CDLCaseLog) -> CDLQCAssessment {
        let matches = records(from: values).filter { $0.itemKey == itemKey && $0.phase == phase }
        guard matches.count == 1, let record = matches.first else {
            return CDLQCAssessment(recorded: nil, stale: false)
        }
        let available = Set(photos(for: phase, row: row))
        let stale = record.evidenceFingerprint != fingerprint(for: phase, row: row)
            || !Set(record.photoFilenames).isSubset(of: available)
        return CDLQCAssessment(recorded: record, stale: stale)
    }

    static func summary(phase: CDLQCPhase, values: [String]?, row: CDLCaseLog) -> String {
        let states = items(for: phase).map { assessment(itemKey: $0.id, phase: phase, values: values, row: row).state }
        return "\(states.filter { $0 == .pass }.count) pass · \(states.filter { $0 == .fail }.count) fail · \(states.filter { $0 == .unassessed }.count) unassessed · \(states.filter { $0 == .notApplicable }.count) N/A"
    }

    /// Unclassified detail photos are offered explicitly, never assigned a kind.
    static func photos(for phase: CDLQCPhase, row: CDLCaseLog) -> [String] {
        let records = CDLCasePhotoRecordService.records(for: row)
        return Array(Set(row.attachments ?? [])).sorted().filter { filename in
            let kinds = records.filter { $0.filename == filename }.compactMap(\.photoKind)
            guard !kinds.isEmpty else { return true }
            let wanted: CDLCasePhotoKind = phase == .outgoing ? .outgoing : .received
            return kinds.allSatisfy { $0 == wanted }
        }
    }

    /// Returns a draft; caller persists it with the case's normal validated Save.
    static func setting(
        itemKey: String, phase: CDLQCPhase, state: CDLQCState, photos: [String], note: String,
        actor: String, at date: Date = .now, values: [String]?, row: CDLCaseLog
    ) -> [String]? {
        guard let item = items(for: phase).first(where: { $0.id == itemKey }),
              Set(photos).isSubset(of: Set(self.photos(for: phase, row: row))) else { return nil }
        let trimmedNote = note.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !(item.handsOn && state == .pass && trimmedNote.isEmpty),
              !(state == .notApplicable && trimmedNote.isEmpty),
              !actor.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        var kept = (values ?? []).filter { value in
            guard let record = decode(value) else { return true }
            return record.itemKey != itemKey || record.phase != phase
        }
        let record = CDLQCCheck(
            itemKey: itemKey, phase: phase, state: state, photoFilenames: Array(Set(photos)).sorted(),
            evidenceFingerprint: fingerprint(for: phase, row: row), note: trimmedNote,
            checkedAt: date, checkedBy: actor.trimmingCharacters(in: .whitespacesAndNewlines)
        )
        guard let encoded = encode(record) else { return nil }
        kept.append(encoded)
        return kept
    }

    /// Preserve history, remap links, and require reassessment after restore.
    /// Restored photos have new filenames; never mint a new approval fingerprint.
    static func restoredValues(_ values: [String]?, mapping: [String: String]) -> [String]? {
        values.map { entries in
            entries.map { value in
                guard var record = decode(value) else { return value }
                record.photoFilenames = record.photoFilenames.compactMap { mapping[$0] }.sorted()
                record.evidenceFingerprint = ""
                return encode(record) ?? value
            }
        }
    }

    static func fingerprint(for phase: CDLQCPhase, row: CDLCaseLog) -> String {
        // Only a digest is retained: no duplicate Rx/OCR/identity snapshot.
        var facts: [String?] = [
            "qc.v1", phase.rawValue, row.id.uuidString, row.patientId, row.provider, row.docCaseId,
            row.caseType, row.product, row.tooth, row.shade, row.labName, row.deliveryMode,
            row.digitalCase.map(String.init), row.rxInstructionsRaw, row.chartingNotesRaw, row.notes,
            row.requestedReturnDate.map { String($0.timeIntervalSince1970) }
        ]
        if phase == .incoming {
            facts += [row.status, row.receivedFromCdlAt.map { String($0.timeIntervalSince1970) }]
            facts += (row.cdlPartialReturnRecords ?? []).sorted().map { Optional($0) }
        }
        let photoRecords = CDLCasePhotoRecordService.records(for: row)
        for filename in photos(for: phase, row: row) {
            facts.append(filename)
            // Report-delivery timestamps are not QC evidence changes.
            facts += photoRecords.filter { $0.filename == filename }
                .map { "\($0.kind)|\($0.recordedAt.timeIntervalSince1970)" }.sorted().map { Optional($0) }
        }
        let data = (try? JSONEncoder().encode(facts)) ?? Data()
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    private static func decode(_ value: String) -> CDLQCCheck? {
        guard let data = value.data(using: .utf8),
              let record = try? JSONDecoder().decode(CDLQCCheck.self, from: data), record.version == 1 else { return nil }
        return record
    }

    private static func encode(_ record: CDLQCCheck) -> String? {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        guard let data = try? encoder.encode(record) else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
