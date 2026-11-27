import Foundation
import SwiftData
import UIKit
import os

enum CDLCaseReceiveService {
    enum Return {
        case full(CDLReceiveDisposition)
        case component(CDLPartialReturnComponent)
    }

    enum ReceiveError: LocalizedError {
        case caseUnavailable
        case paperworkMatchNeedsReview
        case componentUnavailable
        case componentChoiceRequired
        case proofPhotoSaveFailed

        var errorDescription: String? {
            switch self {
            case .caseUnavailable:
                return CDLCaseReceiveService.unavailableMessage
            case .componentUnavailable, .componentChoiceRequired:
                return nil
            case .paperworkMatchNeedsReview:
                return "A similar or duplicate case number exists. Verify the full CN and review the case in Cases before importing."
            case .proofPhotoSaveFailed:
                return "The receive photo could not be saved. Try again."
            }
        }
    }

    static let unavailableMessage = "The selected case is no longer open for Receive."
    private static let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "CDLCaseReceiveService")

    struct PaperworkFields {
        var provider: String
        var patientId: String
        var caseType: String
        var label: String?
        var digitalCase: Bool?
        var labName: String?
        var docCaseId: String?
        var doctorNumber: String?
        var product: String?
        var tooth: String?
        var shade: String?
        var requestedReturnDate: Date?
        var rxInstructionsRaw: String?
        var chartingNotesRaw: String?

        init(row: CDLCaseLog) {
            provider = row.provider
            patientId = row.patientId
            caseType = row.caseType
            label = row.label
            digitalCase = row.digitalCase
            labName = row.labName
            docCaseId = row.docCaseId
            doctorNumber = row.doctorNumber
            product = row.product
            tooth = row.tooth
            shade = row.shade
            requestedReturnDate = row.requestedReturnDate
            rxInstructionsRaw = row.rxInstructionsRaw
            chartingNotesRaw = row.chartingNotesRaw
        }

        fileprivate func apply(to row: CDLCaseLog) {
            row.provider = provider
            row.patientId = patientId
            row.caseType = caseType
            row.label = label
            row.digitalCase = digitalCase
            row.labName = labName
            row.docCaseId = docCaseId
            row.doctorNumber = doctorNumber
            row.product = product
            row.tooth = tooth
            row.shade = shade
            row.requestedReturnDate = requestedReturnDate
            row.rxInstructionsRaw = rxInstructionsRaw
            row.chartingNotesRaw = chartingNotesRaw
        }
    }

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

    static func receiveAndKeepOpen(
        rowID: UUID,
        receivedAt: Date = .now,
        in context: ModelContext,
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) throws -> (row: CDLCaseLog, before: CDLCaseSnapshot) {
        let descriptor = FetchDescriptor<CDLCaseLog>(predicate: #Predicate<CDLCaseLog> { row in
            row.id == rowID
        })
        // A pull can save through another context while detail is showing a registered row.
        let persistedContext = ModelContext(context.container)
        let persistedRows = try persistedContext.fetch(descriptor)
        guard ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: persistedRows) != nil,
              let current = ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: try context.fetch(descriptor)) else {
            throw ReceiveError.caseUnavailable
        }
        let before = CDLCaseSnapshot(row: current)
        try saveReturn(.full(.returned), to: current, receivedAt: receivedAt, note: nil, in: context, save: save)
        return (current, before)
    }

    static func incomingPaperworkCase(caseNumber: String, in context: ModelContext) throws -> CDLCaseLog? {
        let descriptor = FetchDescriptor<CDLCaseLog>()
        let persistedContext = ModelContext(context.container)
        let persistedRows = try persistedContext.fetch(descriptor)
        let persisted = try incomingPaperworkMatch(caseNumber: caseNumber, rows: persistedRows)
        let currentRows = try context.fetch(descriptor)
        let current = try incomingPaperworkMatch(caseNumber: caseNumber, rows: currentRows)
        guard persisted?.id == current?.id else { throw ReceiveError.paperworkMatchNeedsReview }
        return current
    }

    private static func incomingPaperworkMatch(caseNumber: String, rows: [CDLCaseLog]) throws -> CDLCaseLog? {
        let strictKey = ReceiveBarcodeNormalizer.strictCaseKey(caseNumber)
        let family = CDLCaseSearchService.receiveLookupKey(caseNumber)
        let compactKey = CDLCaseSearchService.receiveCaseNumber(caseNumber)?.replacingOccurrences(of: "-", with: "")
        let familyRows = rows.filter {
            family != nil && CDLCaseSearchService.receiveLookupKey($0.docCaseId) == family
        }
        // The old import key could identify a different row. Treat that collision as
        // a reason to stop the import, never as evidence for selecting a case.
        let hasFlattenedCollision = rows.contains { row in
            let fullKey = ReceiveBarcodeNormalizer.strictCaseKey(row.docCaseId)
                ?? CDLCaseSearchService.receiveCaseNumber(row.docCaseId)
            return compactKey != nil && fullKey != strictKey
                && fullKey?.replacingOccurrences(of: "-", with: "") == compactKey
        }
        guard !familyRows.isEmpty || hasFlattenedCollision else { return nil }
        let exactRows = familyRows.filter {
            strictKey != nil && ReceiveBarcodeNormalizer.strictCaseKey($0.docCaseId) == strictKey
        }
        if exactRows.count == 1, let exact = exactRows.first,
           !CDLCaseWorkflowService.isAwaitingCDLReturn(exact) {
            throw ReceiveError.caseUnavailable
        }
        let openMatches = familyRows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)
        guard !hasFlattenedCollision,
              let row = ReceiveKnownCaseIndex.automaticMatch(query: caseNumber, openMatches: openMatches, rows: rows) else {
            throw ReceiveError.paperworkMatchNeedsReview
        }
        return row
    }

    @discardableResult
    static func saveReturn(
        _ returned: Return,
        to row: CDLCaseLog,
        receivedAt: Date,
        note: String?,
        proofImage: UIImage? = nil,
        paperwork: PaperworkFields? = nil,
        patientFirstNameHint: String? = nil,
        in context: ModelContext,
        stagePhoto: (UIImage, UUID) -> String? = { ImageStorageService.shared.save(image: $0, for: $1) },
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) throws -> String? {
        guard CDLCaseWorkflowService.isAwaitingCDLReturn(row) else { throw ReceiveError.caseUnavailable }

        let savedPhoto: String?
        if let proofImage {
            guard let filename = stagePhoto(proofImage, row.id) else {
                throw ReceiveError.proofPhotoSaveFailed
            }
            savedPhoto = filename
        } else {
            savedPhoto = nil
        }
        var receiptSaved = false
        defer {
            if !receiptSaved, let savedPhoto {
                ImageStorageService.shared.delete(filename: savedPhoto)
            }
        }

        let before = Snapshot(row: row)
        let previousPaperwork = paperwork.map { _ in PaperworkFields(row: row) }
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

        paperwork?.apply(to: row)
        row.updatedAt = .now
        if let savedPhoto {
            row.attachments = (row.attachments ?? []) + [savedPhoto]
            CDLCasePhotoRecordService.appendRecord(filename: savedPhoto, kind: .received, recordedAt: .now, to: row)
        }
        CDLCaseQualityService.applyReviewFlag(to: row)

        do {
            try save(context)
        } catch {
            // The shared context can hold other pending edits.
            before.restore(on: row)
            previousPaperwork?.apply(to: row)
            throw error
        }
        receiptSaved = true

        // Linking can use the Receive note, so only link after the receipt is durable.
        do {
            try PatientCaseLinker.savePatientLink(for: row, firstNameHint: patientFirstNameHint, in: context, save: save)
        } catch {
            logger.error("Patient linking could not be saved after Receive.")
        }
        return savedPhoto
    }
}
