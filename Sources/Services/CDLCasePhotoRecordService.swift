import Foundation

/// What a saved case photo shows, fixed when the photo is saved.
///
/// A case's `direction` changes over its life (receiving flips it to
/// "Incoming"), so it cannot tell what an older photo shows.
enum CDLCasePhotoKind: String {
    case received
    case outgoing
}

/// Facts about one receive or send photo listed in `CDLCaseLog.attachments`.
struct CDLCasePhotoRecord: Codable, Equatable {
    var filename: String
    /// Raw `CDLCasePhotoKind` value, stored as text so an unknown kind still decodes.
    var kind: String
    var recordedAt: Date
    /// First time a sent combined doctor report carried this photo.
    var reportedAt: Date?
    /// When the photo was deliberately left out of a sent report.
    var skippedAt: Date?

    var photoKind: CDLCasePhotoKind? {
        CDLCasePhotoKind(rawValue: kind)
    }
}

/// Reads and edits `CDLCaseLog.photoRecords`, one JSON string per photo.
///
/// Only photos saved by a receive or send workflow get a record. Photos added
/// from case detail get none, so they are never sent automatically. Edits
/// rewrite only the matching entry and keep entries this version cannot read
/// exactly as stored.
enum CDLCasePhotoRecordService {
    static func records(for row: CDLCaseLog) -> [CDLCasePhotoRecord] {
        guard let values = row.photoRecords, !values.isEmpty else { return [] }
        let decoder = makeDecoder()
        return values.compactMap { decodedRecord(from: $0, decoder: decoder) }
    }

    static func record(forFilename filename: String, on row: CDLCaseLog) -> CDLCasePhotoRecord? {
        records(for: row).first { $0.filename == filename }
    }

    /// Adds a record for a photo already listed in `attachments`.
    @discardableResult
    static func appendRecord(
        filename: String,
        kind: CDLCasePhotoKind,
        recordedAt: Date,
        to row: CDLCaseLog
    ) -> Bool {
        guard (row.attachments ?? []).contains(filename) else { return false }
        guard record(forFilename: filename, on: row) == nil else { return false }
        let newRecord = CDLCasePhotoRecord(
            filename: filename,
            kind: kind.rawValue,
            recordedAt: recordedAt,
            reportedAt: nil,
            skippedAt: nil
        )
        guard let stored = storedValue(for: newRecord) else { return false }
        var values = row.photoRecords ?? []
        values.append(stored)
        row.photoRecords = values
        return true
    }

    @discardableResult
    static func pruneRecord(filename: String, from row: CDLCaseLog) -> Bool {
        guard let values = row.photoRecords else { return false }
        let decoder = makeDecoder()
        let kept = values.filter { decodedRecord(from: $0, decoder: decoder)?.filename != filename }
        guard kept.count != values.count else { return false }
        row.photoRecords = kept.isEmpty ? nil : kept
        return true
    }

    /// Marks photos as carried by a sent report. An existing date is kept, so
    /// `reportedAt` always means the first report.
    @discardableResult
    static func stampReported(filenames: Set<String>, at date: Date, on row: CDLCaseLog) -> Int {
        updateRecords(on: row) { record in
            guard filenames.contains(record.filename), record.reportedAt == nil else { return false }
            record.reportedAt = date
            return true
        }
    }

    @discardableResult
    static func stampSkipped(filenames: Set<String>, at date: Date, on row: CDLCaseLog) -> Int {
        updateRecords(on: row) { record in
            guard filenames.contains(record.filename), record.skippedAt == nil else { return false }
            record.skippedAt = date
            return true
        }
    }

    /// Rewrites record filenames after a backup restore renames photo files.
    /// Records whose file was not restored are dropped; unreadable entries are
    /// kept as stored.
    static func remappedStoredValues(_ values: [String]?, mapping: [String: String]) -> [String]? {
        guard let values else { return nil }
        let decoder = makeDecoder()
        var remapped: [String] = []
        for value in values {
            guard var record = decodedRecord(from: value, decoder: decoder) else {
                remapped.append(value)
                continue
            }
            guard let restoredFilename = mapping[record.filename] else { continue }
            record.filename = restoredFilename
            if let stored = storedValue(for: record) {
                remapped.append(stored)
            }
        }
        return remapped.isEmpty ? nil : remapped
    }

    private static func updateRecords(
        on row: CDLCaseLog,
        _ change: (inout CDLCasePhotoRecord) -> Bool
    ) -> Int {
        guard var values = row.photoRecords else { return 0 }
        let decoder = makeDecoder()
        var changed = 0
        for index in values.indices {
            guard var record = decodedRecord(from: values[index], decoder: decoder) else { continue }
            guard change(&record), let stored = storedValue(for: record) else { continue }
            values[index] = stored
            changed += 1
        }
        if changed > 0 {
            row.photoRecords = values
        }
        return changed
    }

    private static func decodedRecord(from value: String, decoder: JSONDecoder) -> CDLCasePhotoRecord? {
        guard let data = value.data(using: .utf8) else { return nil }
        return try? decoder.decode(CDLCasePhotoRecord.self, from: data)
    }

    private static func storedValue(for record: CDLCasePhotoRecord) -> String? {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.sortedKeys]
        guard let data = try? encoder.encode(record) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func makeDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }
}
