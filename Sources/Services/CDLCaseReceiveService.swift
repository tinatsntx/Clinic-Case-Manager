import Foundation
import SwiftData
import UIKit

enum CDLCaseReceiveService {
    enum Return {
        case full(CDLReceiveDisposition)
        case component(CDLPartialReturnComponent)
    }

    enum ReceiveError: Error {
        case caseUnavailable
        case componentUnavailable
        case componentChoiceRequired
    }

    static let unavailableMessage = "The selected case is no longer open for Receive."

    private struct Snapshot {
        let direction: String
        let status: String
        let receivedFromCdlAt: Date?
        let completedAt: Date?
        let nextWalkoverDate: Date?
        let cdlPartialReturnRecords: [String]?
        let notes: String?
        let updatedAt: Date
        let needsReview: Bool
        let attachments: [String]?
        let photoRecords: [String]?

        init(row: CDLCaseLog) {
            direction = row.direction
            status = row.status
            receivedFromCdlAt = row.receivedFromCdlAt
            completedAt = row.completedAt
            nextWalkoverDate = row.nextWalkoverDate
            cdlPartialReturnRecords = row.cdlPartialReturnRecords
            notes = row.notes
            updatedAt = row.updatedAt
            needsReview = row.needsReview
            attachments = row.attachments
            photoRecords = row.photoRecords
        }

        func restore(on row: CDLCaseLog) {
            row.direction = direction
            row.status = status
            row.receivedFromCdlAt = receivedFromCdlAt
            row.completedAt = completedAt
            row.nextWalkoverDate = nextWalkoverDate
            row.cdlPartialReturnRecords = cdlPartialReturnRecords
            row.notes = notes
            row.updatedAt = updatedAt
            row.needsReview = needsReview
            row.attachments = attachments
            row.photoRecords = photoRecords
        }
    }

    static func quickReceive(
        rowID: UUID,
        rows: [CDLCaseLog],
        in context: ModelContext
    ) throws -> (row: CDLCaseLog, before: CDLCaseSnapshot) {
        guard let row = ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: rows) else {
            throw ReceiveError.caseUnavailable
        }
        guard CDLCaseComponentService.outstandingComponents(for: row).isEmpty else {
            throw ReceiveError.componentChoiceRequired
        }

        let before = CDLCaseSnapshot(row: row)
        try saveReturn(.full(.completed), to: row, receivedAt: .now, note: nil, in: context)
        return (row, before)
    }

    @discardableResult
    static func saveReturn(
        _ returned: Return,
        to row: CDLCaseLog,
        receivedAt: Date,
        note: String?,
        proofImage: UIImage? = nil,
        in context: ModelContext,
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) throws -> String? {
        let before = Snapshot(row: row)
        switch returned {
        case let .full(disposition):
            CDLCaseWorkflowService.applyReceive(to: row, disposition: disposition, receivedAt: receivedAt, note: note)
        case let .component(component):
            guard CDLCaseComponentService.recordPartialReturn(
                componentKey: component.key, on: row, receivedAt: receivedAt, note: note
            ) else {
                throw ReceiveError.componentUnavailable
            }
        }

        row.updatedAt = .now
        let savedPhoto = proofImage.flatMap { ImageStorageService.shared.save(image: $0, for: row.id) }
        if let savedPhoto {
            row.attachments = (row.attachments ?? []) + [savedPhoto]
            CDLCasePhotoRecordService.appendRecord(filename: savedPhoto, kind: .received, recordedAt: .now, to: row)
        }
        CDLCaseQualityService.applyReviewFlag(to: row)
        _ = PatientCaseLinker.ensurePatientExists(for: row, in: context)

        do {
            try save(context)
        } catch {
            // The shared context can hold other pending edits.
            before.restore(on: row)
            if let savedPhoto {
                ImageStorageService.shared.delete(filename: savedPhoto)
            }
            throw error
        }
        return savedPhoto
    }
}
