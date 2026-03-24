import Foundation
import SwiftData
import UIKit

enum CDLWalkoverBatchError: LocalizedError {
    case noCasesSelected
    case missingRecipient
    case missingProofPhoto
    case proofPhotoSaveFailed
    case persistFailed(String)

    var errorDescription: String? {
        switch self {
        case .noCasesSelected:
            return "Select at least one case for this walkover batch."
        case .missingRecipient:
            return "Enter the CDL recipient or initials who accepted the batch."
        case .missingProofPhoto:
            return "Capture a proof photo before saving the batch."
        case .proofPhotoSaveFailed:
            return "The proof photo could not be stored. Please try another photo."
        case .persistFailed(let message):
            return "Couldn't save walkover proof: \(message)"
        }
    }
}

enum CDLWalkoverBatchService {
    private struct Snapshot {
        let direction: String
        let status: String
        let sentToCdlAt: Date?
        let deliveryMode: String?
        let handoffBatchCode: String?
        let handoffDeliveredAt: Date?
        let handoffDeliveredTo: String?
        let handoffBoxCount: Int?
        let handoffNote: String?
        let handoffProofAttachments: [String]?
        let updatedAt: Date
        let needsReview: Bool

        init(row: CDLCaseLog) {
            direction = row.direction
            status = row.status
            sentToCdlAt = row.sentToCdlAt
            deliveryMode = row.deliveryMode
            handoffBatchCode = row.handoffBatchCode
            handoffDeliveredAt = row.handoffDeliveredAt
            handoffDeliveredTo = row.handoffDeliveredTo
            handoffBoxCount = row.handoffBoxCount
            handoffNote = row.handoffNote
            handoffProofAttachments = row.handoffProofAttachments
            updatedAt = row.updatedAt
            needsReview = row.needsReview
        }

        func restore(on row: CDLCaseLog) {
            row.direction = direction
            row.status = status
            row.sentToCdlAt = sentToCdlAt
            row.deliveryMode = deliveryMode
            row.handoffBatchCode = handoffBatchCode
            row.handoffDeliveredAt = handoffDeliveredAt
            row.handoffDeliveredTo = handoffDeliveredTo
            row.handoffBoxCount = handoffBoxCount
            row.handoffNote = handoffNote
            row.handoffProofAttachments = handoffProofAttachments
            row.updatedAt = updatedAt
            row.needsReview = needsReview
        }
    }

    static func makeBatchCode(
        for handoffAt: Date,
        suffix: String = randomSuffix(),
        timeZone: TimeZone = .current
    ) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyyMMdd-HHmm"
        return "W-\(formatter.string(from: handoffAt))-\(suffix.uppercased())"
    }

    static func boxLabelPreview(batchCode: String, boxCount: Int) -> String {
        let resolvedBoxCount = max(1, boxCount)
        if resolvedBoxCount == 1 {
            return "Write on the outside: \(batchCode)"
        }
        return "Write on the outside: \(batchCode) | Box 1 of \(resolvedBoxCount)"
    }

    static func proofSummary(for row: CDLCaseLog) -> String? {
        guard let batchCode = trimmed(row.handoffBatchCode),
              let deliveredTo = trimmed(row.handoffDeliveredTo),
              let deliveredAt = row.handoffDeliveredAt else {
            return nil
        }

        var parts: [String] = []
        parts.append("Walkover batch \(batchCode)")
        parts.append(
            "delivered \(deliveredAt.formatted(date: .abbreviated, time: .shortened)) to \(deliveredTo)"
        )
        if let boxCount = row.handoffBoxCount, boxCount > 0 {
            parts.append("Boxes: \(boxCount)")
        }
        if let note = trimmed(row.handoffNote) {
            parts.append("Note: \(note)")
        }
        return parts.joined(separator: ". ") + "."
    }

    static func applyBatch(
        batchCode: String,
        to rows: [CDLCaseLog],
        handedTo: String,
        handoffAt: Date,
        boxCount: Int,
        note: String?,
        proofImage: UIImage?,
        in context: ModelContext
    ) throws {
        guard !rows.isEmpty else {
            throw CDLWalkoverBatchError.noCasesSelected
        }
        guard let recipient = trimmed(handedTo) else {
            throw CDLWalkoverBatchError.missingRecipient
        }
        guard let proofImage else {
            throw CDLWalkoverBatchError.missingProofPhoto
        }

        let resolvedBatchCode = trimmed(batchCode) ?? makeBatchCode(for: handoffAt)
        let resolvedBoxCount = max(1, boxCount)
        let resolvedNote = trimmed(note)
        let now = Date()

        var snapshots: [UUID: Snapshot] = [:]
        var savedProofFiles: [String] = []

        do {
            for row in rows {
                snapshots[row.id] = Snapshot(row: row)
                guard let filename = ImageStorageService.shared.save(image: proofImage, for: row.id) else {
                    throw CDLWalkoverBatchError.proofPhotoSaveFailed
                }
                savedProofFiles.append(filename)

                var proofAttachments = row.handoffProofAttachments ?? []
                proofAttachments.append(filename)

                row.direction = "Outgoing"
                row.status = "at-CDL"
                if row.sentToCdlAt == nil {
                    row.sentToCdlAt = handoffAt
                }
                row.deliveryMode = "walk-over"
                row.handoffBatchCode = resolvedBatchCode
                row.handoffDeliveredAt = handoffAt
                row.handoffDeliveredTo = recipient
                row.handoffBoxCount = resolvedBoxCount
                row.handoffNote = resolvedNote
                row.handoffProofAttachments = proofAttachments
                row.updatedAt = now
                CDLCaseQualityService.applyReviewFlag(to: row)
            }

            try context.save()
        } catch {
            for row in rows {
                snapshots[row.id]?.restore(on: row)
            }
            for filename in savedProofFiles {
                ImageStorageService.shared.delete(filename: filename)
            }
            if let walkoverError = error as? CDLWalkoverBatchError {
                throw walkoverError
            }
            throw CDLWalkoverBatchError.persistFailed(error.localizedDescription)
        }

        for row in rows {
            var details = proofSummary(for: row) ?? "Walkover proof captured."
            details += " Cases in batch: \(rows.count)."
            CDLCaseAuditService.log(action: "walkover-proof", row: row, details: details)
            SheetsService.shared.autoPostIfEnabled(row: row)
        }
    }

    private static func trimmed(_ value: String?) -> String? {
        CDLCaseLog.trimmedValue(value)
    }

    private static func randomSuffix() -> String {
        String(
            UUID()
                .uuidString
                .replacingOccurrences(of: "-", with: "")
                .prefix(4)
        )
        .uppercased()
    }
}
