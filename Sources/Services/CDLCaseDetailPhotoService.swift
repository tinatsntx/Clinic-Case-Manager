import Foundation
import SwiftData

enum CDLCaseDetailPhotoService {
    enum Change {
        case add(String)
        case remove(String)
    }

    static func save(
        _ change: Change, rowID: UUID, displayedPatientID: String, displayedCaseNumber: String?, in context: ModelContext
    ) throws -> (row: CDLCaseLog, context: ModelContext) {
        let latest = try CDLCaseReceiveService.loadPersistedCase(
            rowID: rowID, displayedPatientID: displayedPatientID, displayedCaseNumber: displayedCaseNumber, in: context
        )
        let row = latest.row
        let now = Date()
        switch change {
        case let .add(filename):
            row.attachments = (row.attachments ?? []) + [filename]
            CDLCasePhotoRecordService.appendRecord(filename: filename, kind: .detail, recordedAt: now, to: row)
        case let .remove(filename):
            let attachments = (row.attachments ?? []).filter { $0 != filename }
            row.attachments = attachments.isEmpty ? nil : attachments
            CDLCasePhotoRecordService.pruneRecord(filename: filename, from: row)
        }
        row.updatedAt = now
        try latest.context.save()
        return latest
    }
}
