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
        case caseIdentityChanged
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
            case .caseIdentityChanged:
                return "The patient ID or case number changed. Reopen the case before continuing."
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

    struct SavedReturn {
        let row: CDLCaseLog
        let before: CDLCaseSnapshot
        let photo: String?
        let context: ModelContext
    }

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
    }

    enum PaperworkChoice {
        case existing(PaperworkReview.Candidate)
        case createNew
    }

    struct PaperworkReview {
        struct Candidate: Identifiable, Equatable {
            let id: UUID
            let caseNumber: String
            let patientID: String
            let details: String

            init(row: CDLCaseLog) {
                id = row.id
                caseNumber = row.docCaseId ?? ""
                patientID = row.patientId
                let product = row.product?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                let caseType = row.caseType.trimmingCharacters(in: .whitespacesAndNewlines)
                let doctor = row.provider.trimmingCharacters(in: .whitespacesAndNewlines)
                var fields = [product, caseType].filter { !$0.isEmpty }
                if !product.isEmpty, product.caseInsensitiveCompare(caseType) == .orderedSame {
                    fields.removeFirst()
                }
                if let sent = row.sentToCdlAt {
                    fields.append("Sent \(sent.formatted(date: .abbreviated, time: .omitted))")
                }
                if let shipped = row.shipDate {
                    fields.append("Shipped \(shipped.formatted(date: .abbreviated, time: .omitted))")
                }
                if !doctor.isEmpty {
                    fields.append(doctor)
                }
                details = fields.joined(separator: " · ")
            }

            var title: String { "\(caseNumber) · \(patientID)" }
        }

        let candidates: [Candidate]
        let canCreate: Bool
        let hasIndistinguishableCases: Bool
        let matchesChanged: Bool
    }

    enum PaperworkMatch {
        case existing(CDLCaseLog, ModelContext)
        case createNew
        case review(PaperworkReview)
    }

    enum NewIncomingReturn {
        case saved(photo: String?)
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
    ) throws -> SavedReturn {
        guard let row = ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: rows) else {
            throw ReceiveError.caseUnavailable
        }
        return try saveReturn(
            .full(.completed), to: row, receivedAt: .now, note: nil, in: context, requiresComponentChoice: true
        )
    }

    static func canCloseReceivedCase(_ row: CDLCaseLog) -> Bool {
        !CDLCaseWorkflowService.isClosed(row) && row.receivedFromCdlAt != nil
            && row.status.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "rework"
            && row.direction.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "incoming"
    }

    static func receiveFromDetail(
        rowID: UUID,
        displayedPatientID: String,
        displayedCaseNumber: String?,
        disposition: CDLReceiveDisposition,
        receivedAt: Date = .now,
        in context: ModelContext,
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) throws -> SavedReturn {
        // A pull can save through another context while detail shows a registered row.
        let (persisted, persistedContext) = try loadPersistedCase(
            rowID: rowID, displayedPatientID: displayedPatientID, displayedCaseNumber: displayedCaseNumber, in: context
        )
        guard !CDLCaseWorkflowService.isClosed(persisted),
              let current = try fetchCase(rowID, in: context),
              !CDLCaseWorkflowService.isClosed(current) else {
            throw ReceiveError.caseUnavailable
        }
        let awaitingReturn = CDLCaseWorkflowService.isAwaitingCDLReturn(persisted)
            && CDLCaseWorkflowService.isAwaitingCDLReturn(current)
        let closingPriorReturn = disposition == .completed && canCloseReceivedCase(persisted)
            && (canCloseReceivedCase(current) || CDLCaseWorkflowService.isAwaitingCDLReturn(current))
        guard awaitingReturn || closingPriorReturn else {
            throw ReceiveError.caseUnavailable
        }

        _ = try DetailEdits(patientID: persisted.patientId, provider: persisted.provider, caseType: persisted.caseType)
        return try persistReturn(
            .full(disposition), to: persisted, receivedAt: persisted.receivedFromCdlAt ?? receivedAt,
            note: nil, in: persistedContext, save: save
        )
    }

    static func incomingPaperworkMatch(
        caseNumber: String, patientID: String, choice: PaperworkChoice? = nil, in context: ModelContext
    ) throws -> PaperworkMatch {
        let descriptor = FetchDescriptor<CDLCaseLog>()
        let persistedContext = ModelContext(context.container)
        let persistedRows = try persistedContext.fetch(descriptor)
        let persisted = PaperworkMatches(caseNumber: caseNumber, rows: persistedRows)
        let current = PaperworkMatches(caseNumber: caseNumber, rows: try context.fetch(descriptor))

        switch choice {
        case let .some(.existing(candidate)):
            guard let storedRow = persistedRows.first(where: { $0.id == candidate.id }),
                  CDLCaseWorkflowService.isAwaitingCDLReturn(storedRow) else {
                throw ReceiveError.caseUnavailable
            }
            let refreshed = paperworkReview(persisted: persisted, current: current, matchesChanged: true)
            guard refreshed.candidates.contains(candidate) else { return .review(refreshed) }
            guard let draftID = canonicalPatientID(patientID),
                  canonicalPatientID(storedRow.patientId) == draftID else {
                throw ReceiveError.paperworkPatientMismatch
            }
            // A fetch from the importer context can reuse its stale registered model.
            return .existing(storedRow, persistedContext)
        case .some(.createNew):
            let refreshed = paperworkReview(persisted: persisted, current: current, matchesChanged: true)
            guard refreshed.canCreate else { return .review(refreshed) }
            return .createNew
        case nil:
            if persisted.hasUnavailableExactMatch || current.hasUnavailableExactMatch {
                throw ReceiveError.caseUnavailable
            }
            if let storedRow = persisted.automatic, let editingRow = current.automatic, storedRow.id == editingRow.id {
                try validateAutomaticPaperworkMatch(storedRow, editingRow, patientID: patientID)
                return .existing(storedRow, persistedContext)
            }
            if persisted.rows.isEmpty, current.rows.isEmpty {
                return .createNew
            }

            return .review(paperworkReview(persisted: persisted, current: current))
        }
    }

    private static func paperworkReview(
        persisted: PaperworkMatches, current: PaperworkMatches? = nil, matchesChanged: Bool = false
    ) -> PaperworkReview {
        let displayed = persisted.openRows.map(PaperworkReview.Candidate.init(row:))
        let labels = Set(displayed.map { "\($0.title)\n\($0.details)".lowercased() })
        let hasIndistinguishableCases = labels.count != displayed.count
        let candidates = displayed.sorted {
            ($0.title, $0.details, $0.id.uuidString) < ($1.title, $1.details, $1.id.uuidString)
        }
        return PaperworkReview(
            candidates: hasIndistinguishableCases ? [] : candidates,
            canCreate: !hasIndistinguishableCases && !persisted.blocksCreation && current?.blocksCreation != true,
            hasIndistinguishableCases: hasIndistinguishableCases, matchesChanged: matchesChanged
        )
    }

    private static func validateAutomaticPaperworkMatch(
        _ persisted: CDLCaseLog, _ current: CDLCaseLog, patientID: String
    ) throws {
        guard let draftID = canonicalPatientID(patientID),
              canonicalPatientID(persisted.patientId) == draftID,
              canonicalPatientID(current.patientId) == draftID else {
            throw ReceiveError.paperworkPatientMismatch
        }
        guard persisted.docCaseId == current.docCaseId else {
            throw ReceiveError.paperworkMatchChanged
        }
    }

    private static func canonicalPatientID(_ value: String) -> String? {
        PatientIdentityFormatter.canonicalPatientID(from: value)
            ?? PatientIdentityFormatter.canonicalPatientIDFromLabel(value)
    }

    private static func validateIdentity(of row: CDLCaseLog, patientID: String, caseNumber: String?) throws {
        let storedID = canonicalPatientID(row.patientId) ?? row.patientId
        let displayedID = canonicalPatientID(patientID) ?? patientID
        guard storedID == displayedID, row.docCaseId == caseNumber else {
            throw ReceiveError.caseIdentityChanged
        }
    }

    private struct PaperworkMatches {
        let rows: [CDLCaseLog]
        let exactRows: [CDLCaseLog]
        let openRows: [CDLCaseLog]
        let automatic: CDLCaseLog?
        let blocksCreation: Bool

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
            blocksCreation = !exact.isEmpty || hasCollision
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
        requiresComponentChoice: Bool = false,
        stagePhoto: (UIImage, UUID) -> String? = { ImageStorageService.shared.save(image: $0, for: $1) },
        save: (ModelContext) throws -> Void = { try $0.save() }
    ) throws -> SavedReturn {
        let persistedContext = ModelContext(context.container)
        guard CDLCaseWorkflowService.isAwaitingCDLReturn(row),
              let persisted = try fetchCase(row.id, in: persistedContext),
              CDLCaseWorkflowService.isAwaitingCDLReturn(persisted) else {
            throw ReceiveError.caseUnavailable
        }
        try validateIdentity(of: persisted, patientID: row.patientId, caseNumber: row.docCaseId)
        let outstanding = CDLCaseComponentService.outstandingComponents(for: persisted)
        let currentOutstanding = CDLCaseComponentService.outstandingComponents(for: row)
        if requiresComponentChoice, !outstanding.isEmpty || !currentOutstanding.isEmpty {
            throw ReceiveError.componentChoiceRequired
        }
        if case let .component(component) = returned {
            guard outstanding.contains(where: { $0.key == component.key }),
                  currentOutstanding.contains(where: { $0.key == component.key }) else {
                throw ReceiveError.componentUnavailable
            }
        }
        // Require staff to review components again if the available choices changed.
        guard row.cdlPartialReturnRecords == persisted.cdlPartialReturnRecords,
              currentOutstanding == outstanding else {
            throw ReceiveError.caseUnavailable
        }
        return try persistReturn(
            returned, to: persisted, receivedAt: receivedAt, note: note, proofImage: proofImage,
            paperwork: paperwork, patientFirstNameHint: patientFirstNameHint, in: persistedContext,
            stagePhoto: stagePhoto, save: save
        )
    }

    static func loadPersistedCase(
        rowID: UUID, displayedPatientID: String, displayedCaseNumber: String?, in context: ModelContext
    ) throws -> (row: CDLCaseLog, context: ModelContext) {
        let persistedContext = ModelContext(context.container)
        persistedContext.autosaveEnabled = false
        guard let persisted = try fetchCase(rowID, in: persistedContext) else {
            throw ReceiveError.caseUnavailable
        }
        try validateIdentity(of: persisted, patientID: displayedPatientID, caseNumber: displayedCaseNumber)
        return (persisted, persistedContext)
    }

    private static func fetchCase(_ rowID: UUID, in context: ModelContext) throws -> CDLCaseLog? {
        let descriptor = FetchDescriptor<CDLCaseLog>(predicate: #Predicate<CDLCaseLog> { row in
            row.id == rowID
        })
        return try context.fetch(descriptor).first
    }

    static func saveNewIncomingReturn(
        _ disposition: CDLReceiveDisposition,
        to row: CDLCaseLog,
        receivedAt: Date,
        note: String?,
        proofImage: UIImage? = nil,
        patientFirstNameHint: String? = nil,
        in context: ModelContext
    ) throws -> NewIncomingReturn {
        let persistedContext = ModelContext(context.container)
        guard row.modelContext == nil, try fetchCase(row.id, in: persistedContext) == nil,
              CDLCaseWorkflowService.isAwaitingCDLReturn(row), let caseNumber = row.docCaseId else {
            throw ReceiveError.caseUnavailable
        }
        let descriptor = FetchDescriptor<CDLCaseLog>()
        let persisted = PaperworkMatches(caseNumber: caseNumber, rows: try persistedContext.fetch(descriptor))
        // The destination fetch also sees its pending inserts and edits.
        let current = PaperworkMatches(caseNumber: caseNumber, rows: try context.fetch(descriptor))
        if persisted.blocksCreation || current.blocksCreation {
            return .review(paperworkReview(persisted: persisted, current: current, matchesChanged: true))
        }
        context.insert(row)
        do {
            let receipt = try persistReturn(
                .full(disposition), to: row, receivedAt: receivedAt, note: note, proofImage: proofImage,
                patientFirstNameHint: patientFirstNameHint, in: context, save: { try $0.save() }
            )
            return .saved(photo: receipt.photo)
        } catch {
            context.delete(row)
            throw error
        }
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
    ) throws -> SavedReturn {
        let auditBefore = CDLCaseSnapshot(row: row)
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
        return SavedReturn(row: row, before: auditBefore, photo: savedPhoto, context: context)
    }
}
