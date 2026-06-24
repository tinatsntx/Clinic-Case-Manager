import Foundation

enum WebCDLSyncLocalCaseMapperError: Error, Equatable {
    case stableIdMismatch
}

enum WebCDLSyncLocalCaseMapper {
    static func validateStableIds(_ change: WebCDLSyncPulledCaseChange) throws {
        let syncStableId = change.caseRecord.sync.stableId
        guard change.stableId == syncStableId,
              change.caseRecord.record.id == syncStableId else {
            throw WebCDLSyncLocalCaseMapperError.stableIdMismatch
        }
    }

    static func makeLocalCase(from change: WebCDLSyncPulledCaseChange) throws -> CDLCaseLog {
        try validateStableIds(change)
        let record = change.caseRecord.record
        let sync = change.caseRecord.sync
        let row = CDLCaseLog(
            id: sync.stableId,
            date: record.caseDate,
            direction: record.direction,
            status: record.status,
            provider: record.providerName,
            patientId: record.patientIdentifier,
            caseType: record.caseType,
            priority: record.priority,
            sentToCdlAt: record.sentToCdlAt,
            receivedFromCdlAt: record.receivedFromCdlAt,
            completedAt: record.completedAt,
            notes: nil,
            label: nil,
            digitalCase: record.digitalCase,
            deliveryMode: record.deliveryMode,
            labName: record.labName,
            docCaseId: record.doctorCaseId,
            product: record.product,
            tooth: record.tooth,
            shade: record.shade,
            shipDate: record.shipDate,
            estimatedArrivalAtCdl: record.estimatedArrivalAtCdl,
            requestedReturnDate: record.requestedReturnDate,
            nextWalkoverDate: record.nextWalkoverDate,
            cdlLastStatusRequestSentAt: record.cdlLastStatusRequestSentAt,
            cdlFollowUpResponseSummary: record.cdlFollowUpResponseSummary,
            cdlPromisedReturnDate: record.cdlPromisedReturnDate,
            cdlFollowUpAfterDate: record.cdlFollowUpAfterDate,
            cdlFollowUpRecordedAt: record.cdlFollowUpRecordedAt,
            cdlPartialReturnRecords: record.cdlPartialReturnRecords,
            needsReview: record.needsReview,
            attachments: nil,
            handoffBatchCode: nil,
            handoffDeliveredAt: nil,
            handoffDeliveredTo: nil,
            handoffBoxCount: nil,
            handoffNote: nil,
            handoffProofAttachments: nil,
            createdAt: sync.createdAt,
            updatedAt: sync.updatedAt
        )
        row.caseKey = caseKey(for: record)
        return row
    }

    static func apply(_ change: WebCDLSyncPulledCaseChange, to row: CDLCaseLog) throws {
        try validateStableIds(change)
        let record = change.caseRecord.record
        let sync = change.caseRecord.sync
        guard row.id == sync.stableId else {
            throw WebCDLSyncLocalCaseMapperError.stableIdMismatch
        }

        row.date = record.caseDate
        row.direction = record.direction
        row.status = record.status
        row.provider = record.providerName
        row.patientId = record.patientIdentifier
        row.caseType = record.caseType
        row.priority = record.priority
        row.sentToCdlAt = record.sentToCdlAt
        row.receivedFromCdlAt = record.receivedFromCdlAt
        row.completedAt = record.completedAt
        row.digitalCase = record.digitalCase
        row.deliveryMode = record.deliveryMode
        row.labName = CDLCaseLog.normalizedLabName(record.labName)
        row.docCaseId = record.doctorCaseId
        row.product = record.product
        row.tooth = record.tooth
        row.shade = record.shade
        row.shipDate = record.shipDate
        row.estimatedArrivalAtCdl = record.estimatedArrivalAtCdl
        row.requestedReturnDate = record.requestedReturnDate
        row.nextWalkoverDate = record.nextWalkoverDate
        row.cdlLastStatusRequestSentAt = record.cdlLastStatusRequestSentAt
        row.cdlFollowUpResponseSummary = record.cdlFollowUpResponseSummary
        row.cdlPromisedReturnDate = record.cdlPromisedReturnDate
        row.cdlFollowUpAfterDate = record.cdlFollowUpAfterDate
        row.cdlFollowUpRecordedAt = record.cdlFollowUpRecordedAt
        row.cdlPartialReturnRecords = record.cdlPartialReturnRecords
        row.needsReview = record.needsReview
        row.createdAt = sync.createdAt
        row.updatedAt = sync.updatedAt
        row.caseKey = caseKey(for: record)
    }

    private static func caseKey(for record: WebCDLCaseSyncEnvelope.Record) -> String {
        let ymd = CDLCaseLog.isoDayFormatter.string(from: record.caseDate)
        return "\(ymd) | \(record.patientIdentifier) | \(record.providerName) | \(record.caseType)".lowercased()
    }

}
