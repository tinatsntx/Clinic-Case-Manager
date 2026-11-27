import Foundation
import SwiftData
import UIKit
import os

enum CDLCaseReceiveService {
    enum Return {
        case full(CDLReceiveDisposition)
        case component(CDLPartialReturnComponent)
    }

    enum ReceiveError: LocalizedError, Equatable {
        case caseUnavailable
        case paperworkMatchChanged
        case paperworkPatientMismatch
        case invalidPatientID
        case missingProvider
        case missingCaseType
        case componentUnavailable
        case componentChoiceRequired
        case proofPhotoSaveFailed

        var errorDescription: String? {
            switch self {
            case .caseUnavailable:
                return CDLCaseReceiveService.unavailableMessage
            case .componentUnavailable, .componentChoiceRequired:
                return nil
            case .paperworkMatchChanged:
                return "Matching cases changed. Check the case number and tap Save Case again."
            case .paperworkPatientMismatch:
                return "The patient ID does not match the existing case. Verify the patient and case number before saving."
            case .invalidPatientID:
                return "Patient ID must be in LAST, X1234 format."
            case .missingProvider:
                return "Enter a provider before saving."
            case .missingCaseType:
                return "Enter a case type before saving."
            case .proofPhotoSaveFailed:
                return "The receive photo could not be saved. Try again."
            }
        }
    }

    static let unavailableMessage = "The selected case is no longer open for Receive."
    private static let logger = Logger(subsystem: "com.tinatsntx.cliniccasemanageragent", category: "CDLCaseReceiveService")

    struct DetailEdits {
        let patientID: String
        let provider: String
        let caseType: String

        init(patientID: String, provider: String, caseType: String) throws {
            guard let canonicalID = PatientIdentityFormatter.canonicalPatientID(from: patientID)
                ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(patientID) else {
                throw ReceiveError.invalidPatientID
            }
            let provider = provider.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !provider.isEmpty else { throw ReceiveError.missingProvider }
            let caseType = caseType.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !caseType.isEmpty else { throw ReceiveError.missingCaseType }
            self.patientID = canonicalID
            self.provider = provider
            self.caseType = caseType
        }

        private var label: String? { PatientIdentityFormatter.label(from: patientID) }

        func apply(to row: CDLCaseLog) {
            row.patientId = patientID
            row.label = label
            row.provider = provider
            row.caseType = caseType
        }

        fileprivate func paperwork(for row: CDLCaseLog) -> PaperworkFields {
            var fields = PaperworkFields(row: row)
            fields.patientId = patientID
            fields.label = label
            fields.provider = provider
            fields.caseType = caseType
            return fields
        }
    }

    enum PaperworkChoice {
        case existing(UUID)
        case createNew
    }

    struct PaperworkReview {
        struct Candidate: Identifiable {
            let id: UUID
            let caseNumber: String
            let patientID: String
        }

        let candidates: [Candidate]
        let canCreate: Bool
    }

    enum PaperworkMatch {
        case existing(CDLCaseLog)
        case createNew
        case review(PaperworkReview)
    }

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

    static func receiveFromDetail(
        rowID: UUID,
        disposition: CDLReceiveDisposition,
        edits: DetailEdits,
        receivedAt: Date = .now,
        in context: ModelContext,
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) throws -> (row: CDLCaseLog, before: CDLCaseSnapshot) {
        let descriptor = FetchDescriptor<CDLCaseLog>(predicate: #Predicate<CDLCaseLog> { row in
            row.id == rowID
        })
        // A pull can save through another context while detail shows a registered row.
        let persistedContext = ModelContext(context.container)
        guard let persisted = try persistedContext.fetch(descriptor).first,
              !CDLCaseWorkflowService.isClosed(persisted),
              let current = try context.fetch(descriptor).first,
              !CDLCaseWorkflowService.isClosed(current) else {
            throw ReceiveError.caseUnavailable
        }
        if disposition == .returned || persisted.receivedFromCdlAt == nil {
            guard CDLCaseWorkflowService.isAwaitingCDLReturn(persisted),
                  CDLCaseWorkflowService.isAwaitingCDLReturn(current) else {
                throw ReceiveError.caseUnavailable
            }
        }

        let before = CDLCaseSnapshot(row: persisted)
        try persistReturn(
            .full(disposition), to: current, receivedAt: persisted.receivedFromCdlAt ?? receivedAt,
            note: nil, paperwork: edits.paperwork(for: current), in: context, save: save
        )
        return (current, before)
    }

    static func incomingPaperworkMatch(
        caseNumber: String, patientID: String, choice: PaperworkChoice? = nil, in context: ModelContext
    ) throws -> PaperworkMatch {
        let descriptor = FetchDescriptor<CDLCaseLog>()
        let persistedContext = ModelContext(context.container)
        let persisted = PaperworkMatches(caseNumber: caseNumber, rows: try persistedContext.fetch(descriptor))
        let current = PaperworkMatches(caseNumber: caseNumber, rows: try context.fetch(descriptor))

        switch choice {
        case let .some(.existing(id)):
            guard let storedRow = persisted.openRows.first(where: { $0.id == id }),
                  let editingRow = current.openRows.first(where: { $0.id == id }) else {
                throw ReceiveError.caseUnavailable
            }
            return try checkedPaperworkMatch(storedRow, editingRow, patientID: patientID)
        case .some(.createNew):
            guard persisted.exactRows.isEmpty, current.exactRows.isEmpty else {
                throw ReceiveError.paperworkMatchChanged
            }
            return .createNew
        case nil:
            if persisted.hasUnavailableExactMatch || current.hasUnavailableExactMatch {
                throw ReceiveError.caseUnavailable
            }
            if let storedRow = persisted.automatic, let editingRow = current.automatic, storedRow.id == editingRow.id {
                return try checkedPaperworkMatch(storedRow, editingRow, patientID: patientID)
            }
            if persisted.rows.isEmpty, current.rows.isEmpty {
                return .createNew
            }

            let currentIDs = Set(current.openRows.map(\.id))
            let candidates = persisted.openRows.filter { currentIDs.contains($0.id) }.map {
                PaperworkReview.Candidate(id: $0.id, caseNumber: $0.docCaseId ?? "", patientID: $0.patientId)
            }.sorted {
                ($0.caseNumber, $0.patientID, $0.id.uuidString) < ($1.caseNumber, $1.patientID, $1.id.uuidString)
            }
            return .review(PaperworkReview(
                candidates: candidates, canCreate: persisted.exactRows.isEmpty && current.exactRows.isEmpty
            ))
        }
    }

    private static func checkedPaperworkMatch(
        _ persisted: CDLCaseLog, _ current: CDLCaseLog, patientID: String
    ) throws -> PaperworkMatch {
        guard let draftID = canonicalPatientID(patientID),
              canonicalPatientID(persisted.patientId) == draftID,
              canonicalPatientID(current.patientId) == draftID else {
            throw ReceiveError.paperworkPatientMismatch
        }
        guard persisted.docCaseId == current.docCaseId else {
            throw ReceiveError.paperworkMatchChanged
        }
        return .existing(current)
    }

    private static func canonicalPatientID(_ value: String) -> String? {
        PatientIdentityFormatter.canonicalPatientID(from: value)
            ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(value)
    }

    private struct PaperworkMatches {
        let rows: [CDLCaseLog]
        let exactRows: [CDLCaseLog]
        let openRows: [CDLCaseLog]
        let automatic: CDLCaseLog?

        var hasUnavailableExactMatch: Bool {
            exactRows.count == 1 && exactRows.first.map { !CDLCaseWorkflowService.isAwaitingCDLReturn($0) } == true
        }

        init(caseNumber: String, rows allRows: [CDLCaseLog]) {
            let number = CDLDocumentIdentifierService.normalizedCaseNumber(caseNumber) ?? caseNumber
            let fullKey = Self.fullKey(number)
            let family = CDLCaseSearchService.receiveLookupKey(number)
            let compactKey = fullKey?.replacingOccurrences(of: "-", with: "")
            let legacyKey = CDLDocumentIdentifierService.legacyFlattenedCaseKey(number)
            var matches: [CDLCaseLog] = []
            var exact: [CDLCaseLog] = []
            var hasCollision = false
            for row in allRows {
                let storedKey = Self.fullKey(row.docCaseId)
                let isExact = fullKey != nil && storedKey == fullKey
                let sameFamily = family != nil && CDLCaseSearchService.receiveLookupKey(row.docCaseId) == family
                let sameFlattened = compactKey != nil && storedKey?.replacingOccurrences(of: "-", with: "") == compactKey
                // Malformed stored CNs have no full key but can still collide under the old importer.
                let sameLegacy = legacyKey != nil && CDLDocumentIdentifierService.legacyFlattenedCaseKey(row.docCaseId) == legacyKey
                guard isExact || sameFamily || sameFlattened || sameLegacy else { continue }
                matches.append(row)
                if isExact {
                    exact.append(row)
                } else if sameFlattened || sameLegacy {
                    hasCollision = true
                }
            }
            let open = matches.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)
            self.rows = matches
            exactRows = exact
            openRows = open
            automatic = !hasCollision && exact.count == 1
                ? ReceiveKnownCaseIndex.automaticMatch(query: caseNumber, openMatches: open, rows: allRows)
                : nil
        }

        private static func fullKey(_ value: String?) -> String? {
            CDLCaseSearchService.receiveCaseNumber(value)
                ?? ReceiveBarcodeNormalizer.strictCaseKey(value)
                ?? CDLCaseSearchService.receiveCaseNumber(CDLDocumentIdentifierService.normalizedCaseNumber(value))
        }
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
        return try persistReturn(
            returned, to: row, receivedAt: receivedAt, note: note, proofImage: proofImage,
            paperwork: paperwork, patientFirstNameHint: patientFirstNameHint, in: context,
            stagePhoto: stagePhoto, save: save
        )
    }

    @discardableResult
    private static func persistReturn(
        _ returned: Return,
        to row: CDLCaseLog,
        receivedAt: Date,
        note: String?,
        proofImage: UIImage? = nil,
        paperwork: PaperworkFields? = nil,
        patientFirstNameHint: String? = nil,
        in context: ModelContext,
        stagePhoto: (UIImage, UUID) -> String? = { ImageStorageService.shared.save(image: $0, for: $1) },
        save: (ModelContext) throws -> Void
    ) throws -> String? {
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
