import Foundation
import SwiftData
import UIKit

struct CDLWalkoverBatchSaveResult {
    let batchCode: String
    let caseCount: Int
}

struct CDLWalkoverBatchOperations {
    var writeImage: (Data, String) -> Bool
    var deleteImage: (String) -> Void
    var save: (ModelContext) throws -> Void
    var didSave: (CDLCaseLog, Int) -> Void

    static let live: CDLWalkoverBatchOperations = .live(auditActor: nil)

    static func live(auditActor: CaseLabAuditActor?) -> CDLWalkoverBatchOperations {
        CDLWalkoverBatchOperations(
            writeImage: { ImageStorageService.shared.write(data: $0, filename: $1) },
            deleteImage: { ImageStorageService.shared.delete(filename: $0) },
            save: { try $0.save() },
            didSave: { row, caseCount in
                var details = CDLWalkoverBatchService.proofSummary(for: row) ?? "Walkover proof captured."
                details += " Cases in batch: \(caseCount)."
                CDLCaseAuditService.log(action: "walkover-proof", row: row, details: details, actor: auditActor)
                SheetsService.shared.autoPostIfEnabled(row: row)
            }
        )
    }
}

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
        let nextWalkoverDate: Date?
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
            nextWalkoverDate = row.nextWalkoverDate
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
            row.nextWalkoverDate = nextWalkoverDate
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

    static func suggestedWalkoverDate(from createdAt: Date, calendar: Calendar = .current) -> Date {
        let nextDay = calendar.date(byAdding: .day, value: 1, to: createdAt) ?? createdAt
        let nextBusinessDay = BusinessDayCalendar.nextBusinessDay(onOrAfter: nextDay, calendar: calendar)
        return calendar.date(bySettingHour: 9, minute: 0, second: 0, of: nextBusinessDay) ?? nextBusinessDay
    }

    static func isEligibleForBatchSelection(_ row: CDLCaseLog) -> Bool {
        guard row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != "completed" else {
            return false
        }
        return (row.isWalkoverDelivery && !row.hasWalkoverProof)
            || isPendingPhysicalWalkover(row)
    }

    static func isRecommendedForBatch(_ row: CDLCaseLog) -> Bool {
        guard isEligibleForBatchSelection(row) else { return false }
        return row.isQueuedForWalkover
    }

    static func isFallbackPendingPhysicalWalkover(_ row: CDLCaseLog) -> Bool {
        guard isEligibleForBatchSelection(row) else { return false }
        return isPendingPhysicalWalkover(row)
    }

    static func shouldShowInDefaultBatchList(_ row: CDLCaseLog) -> Bool {
        isRecommendedForBatch(row)
    }

    static func shouldPreselectForBatch(_ row: CDLCaseLog) -> Bool {
        isRecommendedForBatch(row)
    }

    static func shouldShowInDefaultBatchList(
        _ row: CDLCaseLog,
        handoffAt: Date,
        calendar: Calendar = .current
    ) -> Bool {
        guard isRecommendedForBatch(row) else { return false }
        guard let nextWalkoverDate = row.nextWalkoverDate else { return false }
        return calendar.isDate(nextWalkoverDate, inSameDayAs: handoffAt)
    }

    static func shouldPreselectForBatch(
        _ row: CDLCaseLog,
        handoffAt: Date,
        calendar: Calendar = .current
    ) -> Bool {
        shouldShowInDefaultBatchList(row, handoffAt: handoffAt, calendar: calendar)
    }

    static func isCarryoverQueuedWalkover(
        _ row: CDLCaseLog,
        handoffAt: Date,
        calendar: Calendar = .current
    ) -> Bool {
        guard isRecommendedForBatch(row) else { return false }
        guard let nextWalkoverDate = row.nextWalkoverDate else { return false }
        return calendar.startOfDay(for: nextWalkoverDate) < calendar.startOfDay(for: handoffAt)
    }

    static func batchLabelPreview(batchCode: String, caseCount: Int) -> String {
        let resolvedCaseCount = max(0, caseCount)
        return "Write on bag/sticky note: \(batchCode) | \(resolvedCaseCount) case\(resolvedCaseCount == 1 ? "" : "s")"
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
        note: String?,
        proofImage: UIImage?,
        in context: ModelContext,
        operations: CDLWalkoverBatchOperations = .live
    ) throws -> CDLWalkoverBatchSaveResult {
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
        let resolvedNote = trimmed(note)
        let now = Date()
        guard let proofData = ImageStorageService.shared.managedJPEGData(for: proofImage) else {
            throw CDLWalkoverBatchError.proofPhotoSaveFailed
        }

        var snapshots: [UUID: Snapshot] = [:]
        var savedProofFiles: [String] = []

        do {
            for row in rows {
                snapshots[row.id] = Snapshot(row: row)
                let filename = "\(row.id.uuidString)_\(UUID().uuidString).jpg"
                guard operations.writeImage(proofData, filename) else {
                    throw CDLWalkoverBatchError.proofPhotoSaveFailed
                }
                savedProofFiles.append(filename)

                var proofAttachments = row.handoffProofAttachments ?? []
                proofAttachments.append(filename)

                row.direction = "Outgoing"
                row.status = "at-CDL"
                row.sentToCdlAt = handoffAt
                row.nextWalkoverDate = nil
                row.deliveryMode = "walk-over"
                row.handoffBatchCode = resolvedBatchCode
                row.handoffDeliveredAt = handoffAt
                row.handoffDeliveredTo = recipient
                row.handoffBoxCount = nil
                row.handoffNote = resolvedNote
                row.handoffProofAttachments = proofAttachments
                row.updatedAt = now
                CDLCaseQualityService.applyReviewFlag(to: row)
            }

            try operations.save(context)
        } catch {
            for row in rows {
                snapshots[row.id]?.restore(on: row)
            }
            for filename in savedProofFiles {
                operations.deleteImage(filename)
            }
            if let walkoverError = error as? CDLWalkoverBatchError {
                throw walkoverError
            }
            throw CDLWalkoverBatchError.persistFailed(error.localizedDescription)
        }

        for row in rows {
            operations.didSave(row, rows.count)
        }
        // Saving changes eligibility, so the UI must use this committed batch
        // snapshot rather than recomputing its now-empty selection.
        return CDLWalkoverBatchSaveResult(batchCode: resolvedBatchCode, caseCount: rows.count)
    }

    private static func trimmed(_ value: String?) -> String? {
        CDLCaseLog.trimmedValue(value)
    }

    private static func isPendingPhysicalWalkover(_ row: CDLCaseLog) -> Bool {
        let normalizedDirection = row.direction.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let normalizedStatus = row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return normalizedDirection == "outgoing"
            && normalizedStatus != "completed"
            && row.digitalCase != true
            && row.sentToCdlAt == nil
            && row.receivedFromCdlAt == nil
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
