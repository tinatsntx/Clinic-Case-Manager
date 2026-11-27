import SwiftData
import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseReceiveServiceTests: XCTestCase {
    private enum Failure: Error { case save }

    private let receivedAt = Date(timeIntervalSince1970: 1_700_000_000)
    private let identityNote = "Patient's Name (Last, FICTIVE, Robin) ID: 9876"

    @MainActor
    func testFullReturnCanRetryAfterSaveFailure() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        let sibling = makeCase(number: "CN900001-02")
        let queuedAt = receivedAt.addingTimeInterval(-60)
        let previousUpdate = row.updatedAt
        row.nextWalkoverDate = queuedAt
        row.attachments = ["existing.jpg"]
        context.insert(row)
        context.insert(sibling)
        try context.save()
        sibling.notes = "Unrelated pending edit"

        let image = UIGraphicsImageRenderer(size: CGSize(width: 20, height: 20)).image { renderer in
            UIColor.blue.setFill()
            renderer.fill(CGRect(x: 0, y: 0, width: 20, height: 20))
        }
        var attemptedPhoto: String?
        var retryPhoto: String?
        defer {
            if let attemptedPhoto {
                ImageStorageService.shared.delete(filename: attemptedPhoto)
            }
            if let retryPhoto {
                ImageStorageService.shared.delete(filename: retryPhoto)
            }
        }
        XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: row, receivedAt: receivedAt, note: identityNote, proofImage: image, in: context
        ) { _ in
            XCTAssertEqual(row.receivedFromCdlAt, self.receivedAt)
            XCTAssertEqual(row.completedAt, self.receivedAt)
            XCTAssertTrue(row.needsReview)
            attemptedPhoto = row.attachments?.dropFirst().first
            XCTAssertNotNil(attemptedPhoto)
            XCTAssertNotNil(row.photoRecords?.first)
            throw Failure.save
        }) { error in
            XCTAssertEqual(error as? Failure, .save)
        }
        XCTAssertEqual(row.direction, "Outgoing")
        XCTAssertEqual(row.status, "at-CDL")
        XCTAssertNil(row.receivedFromCdlAt)
        XCTAssertNil(row.completedAt)
        XCTAssertEqual(row.nextWalkoverDate, queuedAt)
        XCTAssertEqual(row.updatedAt, previousUpdate)
        XCTAssertFalse(row.needsReview)
        XCTAssertEqual(row.notes, "Original note")
        XCTAssertEqual(row.attachments, ["existing.jpg"])
        XCTAssertNil(row.photoRecords)
        XCTAssertNil(ImageStorageService.shared.readData(filename: try XCTUnwrap(attemptedPhoto)))
        XCTAssertEqual(sibling.notes, "Unrelated pending edit")

        try context.save()
        let afterFailureContext = ModelContext(container)
        let afterFailure = try storedCase(row.id, in: afterFailureContext)
        XCTAssertNil(afterFailure.receivedFromCdlAt)
        XCTAssertEqual(afterFailure.notes, "Original note")
        XCTAssertEqual(try storedCase(sibling.id, in: afterFailureContext).notes, "Unrelated pending edit")
        XCTAssertTrue(try afterFailureContext.fetch(FetchDescriptor<Patient>()).isEmpty)
        XCTAssertNotNil(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row]))

        retryPhoto = try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: row, receivedAt: receivedAt, note: identityNote, proofImage: image, in: context
        )
        let afterRetryContext = ModelContext(container)
        let received = try storedCase(row.id, in: afterRetryContext)
        XCTAssertEqual(received.status, "completed")
        XCTAssertEqual(received.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(received.completedAt, receivedAt)
        XCTAssertEqual(received.notes, "Original note\n\n[Received update] \(identityNote)")
        XCTAssertEqual(received.attachments, ["existing.jpg", try XCTUnwrap(retryPhoto)])
        XCTAssertEqual(try afterRetryContext.fetch(FetchDescriptor<Patient>()).map(\.displayLabel), ["FICTIVE R 9876"])
    }

    @MainActor
    func testFailedReceiptDoesNotChangeExistingPatientOnLaterSave() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        let sibling = makeCase(number: "CN900001-02")
        let patient = Patient(firstName: "Quinn", lastName: "Fictive", last4: "98-76", updatedAt: receivedAt)
        context.insert(row)
        context.insert(sibling)
        context.insert(patient)
        try context.save()

        XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: row, receivedAt: receivedAt, note: identityNote, in: context
        ) { _ in
            throw Failure.save
        }) { error in
            XCTAssertEqual(error as? Failure, .save)
        }
        sibling.notes = "Unrelated later edit"
        try context.save()

        let afterFailure = ModelContext(container)
        let patientsAfterFailure = try afterFailure.fetch(FetchDescriptor<Patient>())
        XCTAssertEqual(patientsAfterFailure.map(\.id), [patient.id])
        let storedPatient = try XCTUnwrap(patientsAfterFailure.first)
        XCTAssertEqual(storedPatient.firstName, "Quinn")
        XCTAssertEqual(storedPatient.lastName, "Fictive")
        XCTAssertEqual(storedPatient.last4, "98-76")
        XCTAssertEqual(storedPatient.updatedAt, receivedAt)
        XCTAssertEqual(try storedCase(sibling.id, in: afterFailure).notes, "Unrelated later edit")

        try CDLCaseReceiveService.saveReturn(.full(.completed), to: row, receivedAt: receivedAt, note: identityNote, in: context)
        let afterRetry = ModelContext(container)
        let patientsAfterRetry = try afterRetry.fetch(FetchDescriptor<Patient>())
        XCTAssertEqual(patientsAfterRetry.map(\.id), [patient.id])
        XCTAssertEqual(patientsAfterRetry.first?.firstName, "R")
        XCTAssertEqual(patientsAfterRetry.first?.lastName, "FICTIVE")
        XCTAssertEqual(patientsAfterRetry.first?.last4, "9876")
    }

    @MainActor
    func testFailedLinkSaveKeepsReceiptAndUndoesPatientInsertOrUpdate() throws {
        for existingPatient in [false, true] {
            let container = try makeContainer()
            let context = ModelContext(container)
            let row = makeCase()
            let sibling = makeCase(number: "CN900001-02")
            context.insert(row)
            context.insert(sibling)
            if existingPatient {
                context.insert(Patient(firstName: "Quinn", lastName: "Fictive", last4: "98-76", updatedAt: receivedAt))
            }
            try context.save()

            var saveCount = 0
            try CDLCaseReceiveService.saveReturn(
                .full(.completed), to: row, receivedAt: receivedAt, note: identityNote, in: context
            ) { savingContext in
                saveCount += 1
                if saveCount == 1 {
                    try savingContext.save()
                    return
                }
                let patients = try savingContext.fetch(FetchDescriptor<Patient>())
                XCTAssertEqual(patients.map(\.displayLabel), ["FICTIVE R 9876"])
                sibling.notes = "Pending edit during link save"
                throw Failure.save
            }
            XCTAssertEqual(saveCount, 2)
            XCTAssertEqual(try storedCase(row.id, in: ModelContext(container)).receivedFromCdlAt, receivedAt)
            try context.save()

            let afterLaterSave = ModelContext(container)
            let patients = try afterLaterSave.fetch(FetchDescriptor<Patient>())
            XCTAssertEqual(patients.count, existingPatient ? 1 : 0)
            if existingPatient {
                let patient = try XCTUnwrap(patients.first)
                XCTAssertEqual(patient.firstName, "Quinn")
                XCTAssertEqual(patient.lastName, "Fictive")
                XCTAssertEqual(patient.last4, "98-76")
                XCTAssertEqual(patient.updatedAt, receivedAt)
            }
            XCTAssertEqual(try storedCase(row.id, in: afterLaterSave).status, "completed")
            XCTAssertEqual(try storedCase(sibling.id, in: afterLaterSave).notes, "Pending edit during link save")
        }
    }

    @MainActor
    func testPhotoStagingFailureLeavesFullAndComponentReturnsEligible() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase(caseType: CDLCaseClassificationService.dentureRPDComboCaseType)
        context.insert(row)
        try context.save()
        let updatedAt = row.updatedAt
        let component = try XCTUnwrap(CDLCaseComponentService.outstandingComponents(for: row).first)
        let image = UIImage()
        let returns: [CDLCaseReceiveService.Return] = [.full(.completed), .component(component)]
        var staged = 0
        for returned in returns {
            XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
                returned, to: row, receivedAt: receivedAt, note: identityNote, proofImage: image, in: context,
                stagePhoto: { stagedImage, caseID in
                    staged += 1
                    XCTAssertTrue(stagedImage === image)
                    XCTAssertEqual(caseID, row.id)
                    XCTAssertEqual(row.status, "at-CDL")
                    XCTAssertEqual(row.notes, "Original note")
                    XCTAssertNil(row.cdlPartialReturnRecords)
                    return nil
                }, save: { _ in XCTFail("Photo failure must skip saving") }
            )) { error in
                XCTAssertEqual(error as? CDLCaseReceiveService.ReceiveError, .proofPhotoSaveFailed)
                XCTAssertEqual(error.localizedDescription, "The receive photo could not be saved. Try again.")
            }
            XCTAssertEqual(row.status, "at-CDL")
            XCTAssertEqual(row.updatedAt, updatedAt)
            XCTAssertNil(row.receivedFromCdlAt)
            XCTAssertNil(row.attachments)
            XCTAssertNil(row.photoRecords)
            XCTAssertNotNil(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row]))
            XCTAssertTrue(CDLCaseComponentService.outstandingComponents(for: row).contains(component))
        }
        XCTAssertEqual(staged, returns.count)
    }

    @MainActor
    func testEachComponentCanRetryAfterSaveFailureIncludingFinalComponent() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase(caseType: CDLCaseClassificationService.dentureRPDComboCaseType)
        context.insert(row)
        try context.save()
        let components = CDLCaseComponentService.outstandingComponents(for: row)
        XCTAssertEqual(components.count, 2)

        for (index, component) in components.enumerated() {
            let date = receivedAt.addingTimeInterval(Double(index) * 60)
            let recordsBefore = row.cdlPartialReturnRecords
            let notesBefore = row.notes
            let statusBefore = row.status
            XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
                .component(component), to: row, receivedAt: date, note: "Component return", in: context
            ) { _ in
                XCTAssertEqual(CDLCaseComponentService.partialReturnRecords(for: row).count, index + 1)
                throw Failure.save
            }) { error in
                XCTAssertEqual(error as? Failure, .save)
            }
            XCTAssertEqual(row.status, statusBefore)
            XCTAssertEqual(row.direction, "Outgoing")
            XCTAssertEqual(row.cdlPartialReturnRecords, recordsBefore)
            XCTAssertEqual(row.notes, notesBefore)
            XCTAssertNil(row.completedAt)
            XCTAssertNotNil(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row]))
            XCTAssertTrue(CDLCaseComponentService.outstandingComponents(for: row).contains(component))
            try context.save()
            let afterFailureContext = ModelContext(container)
            let afterFailure = try storedCase(row.id, in: afterFailureContext)
            XCTAssertEqual(afterFailure.cdlPartialReturnRecords, recordsBefore)
            XCTAssertNil(afterFailure.receivedFromCdlAt)

            try CDLCaseReceiveService.saveReturn(
                .component(component), to: row, receivedAt: date, note: "Component return", in: context
            )
            let afterRetryContext = ModelContext(container)
            let received = try storedCase(row.id, in: afterRetryContext)
            XCTAssertEqual(CDLCaseComponentService.partialReturnRecords(for: received).map(\.componentKey),
                           Array(components.prefix(index + 1)).map(\.key))
            XCTAssertEqual(received.notes?.components(separatedBy: "Component return").count, index + 2)
        }
        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.receivedFromCdlAt, receivedAt.addingTimeInterval(60))
        XCTAssertEqual(row.completedAt, row.receivedFromCdlAt)
    }

    @MainActor
    func testQuickReceiveRejectsMissingClosedAndAlreadyReceivedRows() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let selected = makeCase()
        let sibling = makeCase(number: "CN900001-02")
        context.insert(selected)
        context.insert(sibling)
        try context.save()
        let rowID = selected.id
        XCTAssertTrue(CDLCaseWorkflowService.isAwaitingCDLReturn(selected))

        XCTAssertThrowsError(try CDLCaseReceiveService.quickReceive(rowID: rowID, rows: [sibling], in: context)) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
        selected.status = "completed"
        XCTAssertThrowsError(try CDLCaseReceiveService.quickReceive(rowID: rowID, rows: [sibling, selected], in: context)) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
        XCTAssertNil(selected.receivedFromCdlAt)
        selected.status = "rework"
        selected.receivedFromCdlAt = receivedAt
        XCTAssertThrowsError(try CDLCaseReceiveService.quickReceive(rowID: rowID, rows: [sibling, selected], in: context)) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
        XCTAssertEqual(selected.status, "rework")
        XCTAssertEqual(selected.receivedFromCdlAt, receivedAt)
        XCTAssertNil(sibling.receivedFromCdlAt)

        let result = try CDLCaseReceiveService.quickReceive(rowID: sibling.id, rows: [selected, sibling], in: context)
        XCTAssertEqual(result.row.id, sibling.id)
        XCTAssertEqual(result.before.status, "at-CDL")
        let savedContext = ModelContext(container)
        XCTAssertEqual(try storedCase(sibling.id, in: savedContext).status, "completed")
    }

    @MainActor
    func testQuickAndSheetReceiptsRejectCasesReceivedInAnotherContext() throws {
        let container = try makeContainer()
        let displayedContext = ModelContext(container)
        let quick = makeCase(number: "CN900001-01")
        let full = makeCase(number: "CN900001-02")
        let combo = makeCase(number: "CN900001-03", caseType: CDLCaseClassificationService.dentureRPDComboCaseType)
        let rows = [quick, full, combo]
        rows.forEach { displayedContext.insert($0) }
        try displayedContext.save()
        let component = try XCTUnwrap(CDLCaseComponentService.outstandingComponents(for: combo).first)

        let receiveContext = ModelContext(container)
        for row in rows {
            let stored = try storedCase(row.id, in: receiveContext)
            try CDLCaseReceiveService.saveReturn(
                .full(.completed), to: stored, receivedAt: receivedAt, note: "First receipt", in: receiveContext
            )
        }
        XCTAssertTrue(rows.allSatisfy(CDLCaseWorkflowService.isAwaitingCDLReturn))

        XCTAssertThrowsError(try CDLCaseReceiveService.quickReceive(rowID: quick.id, rows: rows, in: displayedContext)) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
        let sheetActions: [(CDLCaseLog, CDLCaseReceiveService.Return)] = [
            (full, .full(.completed)), (combo, .component(component))
        ]
        for (row, action) in sheetActions {
            XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
                action, to: row, receivedAt: receivedAt.addingTimeInterval(60), note: "Second receipt", in: displayedContext,
                save: { _ in XCTFail("A stale receipt must never save") }
            )) {
                XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
            }
        }
        XCTAssertFalse(displayedContext.hasChanges)
        let readback = ModelContext(container)
        for row in rows {
            let stored = try storedCase(row.id, in: readback)
            XCTAssertEqual(stored.status, "completed")
            XCTAssertEqual(stored.receivedFromCdlAt, receivedAt)
            XCTAssertEqual(stored.completedAt, receivedAt)
            XCTAssertEqual(stored.notes, "Original note\n\n[Received update] First receipt")
            XCTAssertNil(stored.cdlPartialReturnRecords)
        }
    }

    @MainActor
    func testStaleComponentSelectionCannotDuplicateOrReplaceAPartialReceipt() throws {
        let container = try makeContainer()
        let displayedContext = ModelContext(container)
        let row = makeCase(caseType: CDLCaseClassificationService.dentureRPDComboCaseType)
        displayedContext.insert(row)
        try displayedContext.save()
        let components = CDLCaseComponentService.outstandingComponents(for: row)
        XCTAssertEqual(components.count, 2)
        let first = try XCTUnwrap(components.first)
        let other = try XCTUnwrap(components.last)

        let receiveContext = ModelContext(container)
        let stored = try storedCase(row.id, in: receiveContext)
        try CDLCaseReceiveService.saveReturn(.component(first), to: stored, receivedAt: receivedAt, note: nil, in: receiveContext)
        XCTAssertNil(row.cdlPartialReturnRecords)

        XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
            .component(first), to: row, receivedAt: receivedAt.addingTimeInterval(60), note: nil, in: displayedContext
        )) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .componentUnavailable)
        }
        XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
            .component(other), to: row, receivedAt: receivedAt.addingTimeInterval(60), note: nil, in: displayedContext
        )) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
        XCTAssertFalse(displayedContext.hasChanges)
        let persisted = try storedCase(row.id, in: ModelContext(container))
        XCTAssertEqual(CDLCaseComponentService.partialReturnRecords(for: persisted).map(\.componentKey), [first.key])
        XCTAssertEqual(CDLCaseComponentService.outstandingComponents(for: persisted), [other])
        XCTAssertNil(persisted.receivedFromCdlAt)
    }

    @MainActor
    func testIncomingPaperworkReceivesExactCaseOnceAndPreservesOriginalDateOnResave() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase(number: "900001-01")
        context.insert(row)
        try context.save()
        try assertCreatesNew("CN900002", in: context)

        guard case let .existing(matched, receiptContext) = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: "CN900001-01", patientID: "EXAMPLE, A1234", in: context
        ) else {
            return XCTFail("Expected an automatic match")
        }
        XCTAssertEqual(matched.id, row.id)
        var paperwork = CDLCaseReceiveService.PaperworkFields(row: matched)
        paperwork.docCaseId = "CN900001-01"
        paperwork.product = "Fictional crown"
        try CDLCaseReceiveService.saveReturn(
            .full(.returned), to: matched, receivedAt: receivedAt, note: "Fictional return",
            paperwork: paperwork, patientFirstNameHint: "Alex", in: receiptContext
        )

        XCTAssertThrowsError(try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: "CN900001-01", patientID: "EXAMPLE, A1234", in: context
        )) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
        let persistedContext = ModelContext(container)
        let persisted = try storedCase(row.id, in: persistedContext)
        XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persisted.status, "rework")
        XCTAssertNil(persisted.completedAt)
        XCTAssertEqual(persisted.notes, "Original note\n\n[Lab return] Fictional return")
        XCTAssertEqual(persisted.product, "Fictional crown")
        XCTAssertEqual(try persistedContext.fetch(FetchDescriptor<Patient>()).first?.firstName, "Alex")
    }

    @MainActor
    func testAutomaticPaperworkReceiptPreservesPhotoSavedInAnotherContext() throws {
        let container = try makeContainer()
        let importerContext = ModelContext(container)
        let importerRow = makeCase()
        importerContext.insert(importerRow)
        try importerContext.save()
        XCTAssertNil(importerRow.attachments)

        let otherContext = ModelContext(container)
        let updated = try storedCase(importerRow.id, in: otherContext)
        let existingPhoto = "synthetic-send.jpg"
        updated.attachments = [existingPhoto]
        XCTAssertTrue(CDLCasePhotoRecordService.appendRecord(
            filename: existingPhoto, kind: .outgoing, recordedAt: receivedAt, to: updated
        ))
        try otherContext.save()

        guard case let .existing(matched, receiptContext) = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: "CN900001-01", patientID: "EXAMPLE, A1234", in: importerContext
        ) else {
            return XCTFail("Expected an automatic match")
        }
        XCTAssertFalse(receiptContext === importerContext)
        XCTAssertTrue(matched.modelContext === receiptContext)
        let incomingPhoto = "synthetic-receipt.jpg"
        let photo = try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: matched, receivedAt: receivedAt, note: nil,
            proofImage: UIImage(), in: receiptContext, stagePhoto: { _, _ in incomingPhoto }
        )
        XCTAssertEqual(photo, incomingPhoto)
        let persistedContext = ModelContext(container)
        let persisted = try storedCase(importerRow.id, in: persistedContext)
        XCTAssertEqual(persisted.attachments, [existingPhoto, incomingPhoto])
        let records = CDLCasePhotoRecordService.records(for: persisted)
        XCTAssertEqual(records.map(\.filename), [existingPhoto, incomingPhoto])
        XCTAssertEqual(records.map(\.kind), [CDLCasePhotoKind.outgoing.rawValue, CDLCasePhotoKind.received.rawValue])
    }

    @MainActor
    func testIncomingPaperworkCanCreateAndReceiveANewCase() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        row.direction = "Incoming"
        row.status = "intake"
        try assertCreatesNew("CN900001-01", in: context)
        let outcome = try CDLCaseReceiveService.saveNewIncomingReturn(
            .completed, to: row, receivedAt: receivedAt, note: nil, in: context
        )
        guard case let .saved(photo) = outcome else {
            return XCTFail("Expected a new receipt")
        }
        XCTAssertNil(photo)

        let persistedContext = ModelContext(container)
        let persisted = try storedCase(row.id, in: persistedContext)
        XCTAssertEqual(persisted.status, "completed")
        XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persisted.completedAt, receivedAt)
    }

    @MainActor
    func testIncomingReturnInsertRechecksExactAndFlattenedNumbers() throws {
        for storedNumber in ["900001-01", "CN900001--01", "CN90000101"] {
            let container = try makeContainer()
            let context = ModelContext(container)
            let draft = makeCase()
            draft.direction = "Incoming"
            draft.status = "intake"
            try assertCreatesNew("CN900001-01", in: context)

            let syncContext = ModelContext(container)
            let existing = makeCase(number: storedNumber)
            XCTAssertNotEqual(existing.id, draft.id)
            syncContext.insert(existing)
            try syncContext.save()

            let outcome = try CDLCaseReceiveService.saveNewIncomingReturn(
                .completed, to: draft, receivedAt: receivedAt, note: nil, in: context
            )
            guard case let .review(review) = outcome else {
                return XCTFail("Expected refreshed choices for \(storedNumber)")
            }
            XCTAssertEqual(review.candidates.map(\.id), [existing.id])
            XCTAssertTrue(review.matchesChanged)
            XCTAssertFalse(review.canCreate)
            XCTAssertNil(draft.modelContext)

            let persistedContext = ModelContext(container)
            let persisted = try persistedContext.fetch(FetchDescriptor<CDLCaseLog>())
            XCTAssertEqual(persisted.map(\.id), [existing.id])
            XCTAssertNil(persisted.first?.receivedFromCdlAt)
        }
    }

    @MainActor
    func testIncomingReturnInsertRejectsPendingExactAndFlattenedNumbers() throws {
        for number in ["900001-01", "CN900001--01", "CN90000101"] {
            let container = try makeContainer()
            let context = ModelContext(container)
            let draft = makeCase()
            draft.direction = "Incoming"
            draft.status = "intake"
            try assertCreatesNew("CN900001-01", in: context)

            let pending = makeCase(number: number)
            context.insert(pending)
            let outcome = try CDLCaseReceiveService.saveNewIncomingReturn(
                .completed, to: draft, receivedAt: receivedAt, note: nil, in: context
            )
            guard case let .review(review) = outcome else {
                return XCTFail("Expected the pending case to block insertion for \(number)")
            }
            XCTAssertTrue(review.matchesChanged)
            XCTAssertFalse(review.canCreate)
            XCTAssertTrue(review.candidates.isEmpty)
            XCTAssertNil(draft.modelContext)
            XCTAssertTrue(pending.modelContext === context)
            XCTAssertNil(pending.receivedFromCdlAt)
            XCTAssertTrue(try ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        }
    }

    @MainActor
    func testIncomingPaperworkOffersFlattenedFamilyAndDuplicateMatchesForReview() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()

        for number in ["CN90000101", "CN900001", "CN900001 - 01"] {
            let review = try reviewChoices(number, in: context)
            XCTAssertEqual(review.candidates.map(\.id), [row.id])
            XCTAssertEqual(review.canCreate, number == "CN900001")
        }

        let duplicate = makeCase(number: "900001-01")
        duplicate.status = "completed"
        context.insert(duplicate)
        try context.save()

        let review = try reviewChoices("CN900001-01", in: context)
        XCTAssertEqual(review.candidates.map(\.id), [row.id])
        XCTAssertEqual(review.candidates.first?.patientID, "EXAMPLE, A1234")
        XCTAssertFalse(review.canCreate)
        let candidate = try XCTUnwrap(review.candidates.first)
        XCTAssertEqual(try matchedCase("CN900001-01", choice: .existing(candidate), in: context).id, row.id)
        XCTAssertThrowsError(try matchedCase(
            "CN900001-01", choice: .existing(.init(row: duplicate)), in: context
        )) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }

        let persistedContext = ModelContext(container)
        XCTAssertNil(try storedCase(row.id, in: persistedContext).receivedFromCdlAt)
        XCTAssertEqual(try storedCase(duplicate.id, in: persistedContext).status, "completed")
    }

    @MainActor
    func testPaperworkChoicesDistinguishDuplicatesAndBlockIdenticalLabels() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let first = makeCase()
        let second = makeCase(caseType: "Bridge")
        first.product = "Fictional ceramic"
        first.sentToCdlAt = receivedAt
        second.product = "Fictional metal"
        second.shipDate = receivedAt
        second.provider = "Second Synthetic Doctor"
        context.insert(first)
        context.insert(second)
        try context.save()
        let number = "CN900001-01"

        let review = try reviewChoices(number, in: context)
        XCTAssertEqual(Set(review.candidates.map(\.id)), Set([first.id, second.id]))
        let firstChoice = try XCTUnwrap(review.candidates.first { $0.id == first.id })
        let secondChoice = try XCTUnwrap(review.candidates.first { $0.id == second.id })
        XCTAssertEqual(firstChoice.title, secondChoice.title)
        for (candidate, fields) in [
            (firstChoice, ["Fictional ceramic", "Crown", "Sent", "Synthetic Doctor"]),
            (secondChoice, ["Fictional metal", "Bridge", "Shipped", "Second Synthetic Doctor"])
        ] {
            for field in fields { XCTAssertTrue(candidate.details.contains(field)) }
            XCTAssertEqual(try matchedCase(number, choice: .existing(candidate), in: context).id, candidate.id)
        }

        second.product = first.product
        second.caseType = first.caseType
        second.provider = first.provider
        second.sentToCdlAt = first.sentToCdlAt
        second.shipDate = first.shipDate
        try context.save()

        for choice in [nil, .existing(firstChoice)] as [CDLCaseReceiveService.PaperworkChoice?] {
            let blocked = try reviewChoices(number, choice: choice, in: context)
            XCTAssertTrue(blocked.hasIndistinguishableCases)
            XCTAssertTrue(blocked.candidates.isEmpty)
            XCTAssertFalse(blocked.canCreate)
        }
        XCTAssertNil(first.receivedFromCdlAt)
        XCTAssertNil(second.receivedFromCdlAt)
    }

    @MainActor
    func testPaperworkChoiceRefreshesWhenStoredCNChangesWithinFamily() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        let draftCN = "CN900001"
        let candidate = try XCTUnwrap(try reviewChoices(draftCN, in: context).candidates.first)

        let syncContext = ModelContext(container)
        let synced = try storedCase(row.id, in: syncContext)
        synced.docCaseId = "CN900001-02"
        try syncContext.save()

        let refreshed = try reviewChoices(draftCN, choice: .existing(candidate), in: context)
        XCTAssertTrue(refreshed.matchesChanged)
        XCTAssertEqual(refreshed.candidates.map(\.caseNumber), ["CN900001-02"])
        XCTAssertEqual(refreshed.candidates.map(\.id), [row.id])
        let currentChoice = try XCTUnwrap(refreshed.candidates.first)
        guard case let .existing(matched, receiptContext) = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: draftCN, patientID: "EXAMPLE, A1234", choice: .existing(currentChoice), in: context
        ) else {
            return XCTFail("The refreshed choice must work in the original importer")
        }
        XCTAssertEqual(matched.id, row.id)
        XCTAssertEqual(matched.docCaseId, "CN900001-02")
        try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: matched, receivedAt: receivedAt, note: nil, in: receiptContext
        )

        let persisted = try storedCase(row.id, in: ModelContext(container))
        XCTAssertEqual(persisted.docCaseId, "CN900001-02")
        XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persisted.completedAt, receivedAt)
    }

    @MainActor
    func testIncomingPaperworkCanChooseNewSuffixUntilExactCaseAppears() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let sibling = makeCase()
        context.insert(sibling)
        try context.save()

        let number = "CN900001-02"
        let review = try reviewChoices(number, in: context)
        XCTAssertEqual(review.candidates.map(\.caseNumber), ["CN900001-01"])
        XCTAssertTrue(review.canCreate)
        try assertCreatesNew(number, choice: .createNew, in: context)
        let candidate = try XCTUnwrap(review.candidates.first)
        XCTAssertEqual(try matchedCase(number, choice: .existing(candidate), in: context).id, sibling.id)

        let syncContext = ModelContext(container)
        syncContext.insert(makeCase(number: number))
        try syncContext.save()
        let refreshed = try reviewChoices(number, choice: .createNew, in: context)
        XCTAssertTrue(refreshed.matchesChanged)
        XCTAssertFalse(refreshed.canCreate)
        XCTAssertTrue(refreshed.candidates.contains { $0.caseNumber == number })
    }

    @MainActor
    func testIncomingPaperworkRechecksPersistedPatientForAutomaticAndExplicitMatches() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        let number = "CN900001-01"
        XCTAssertEqual(try matchedCase(number, in: context).id, row.id)
        let candidate = try XCTUnwrap(try reviewChoices("CN900001", in: context).candidates.first)

        let syncContext = ModelContext(container)
        let synced = try storedCase(row.id, in: syncContext)
        // Same last name and digits, but a different initial.
        synced.patientId = "EXAMPLE, B1234"
        try syncContext.save()

        XCTAssertThrowsError(try matchedCase(number, in: context)) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .paperworkPatientMismatch)
        }
        let refreshed = try reviewChoices("CN900001", choice: .existing(candidate), in: context)
        XCTAssertTrue(refreshed.matchesChanged)
        XCTAssertEqual(refreshed.candidates.first?.patientID, "EXAMPLE, B1234")
        XCTAssertEqual(try storedCase(row.id, in: ModelContext(container)).patientId, "EXAMPLE, B1234")
        XCTAssertNil(try storedCase(row.id, in: ModelContext(container)).receivedFromCdlAt)
    }

    @MainActor
    func testMalformedStoredNumberRequiresExplicitReviewEvenWithAnExactCase() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let malformed = makeCase(number: "CN900001--01")
        context.insert(malformed)
        try context.save()
        let number = "CN900001-01"
        XCTAssertNil(CDLCaseSearchService.receiveCaseNumber(malformed.docCaseId))
        XCTAssertNil(ReceiveBarcodeNormalizer.strictCaseKey(malformed.docCaseId))

        let malformedOnly = try reviewChoices(number, in: context)
        XCTAssertEqual(malformedOnly.candidates.map(\.id), [malformed.id])
        XCTAssertFalse(malformedOnly.canCreate)
        let exact = makeCase()
        context.insert(exact)
        try context.save()

        let review = try reviewChoices(number, in: context)
        XCTAssertEqual(Set(review.candidates.map(\.id)), Set([malformed.id, exact.id]))
        XCTAssertFalse(review.canCreate)
    }

    @MainActor
    func testChosenPaperworkCaseCannotBeReceivedAfterItHasBeenReceivedElsewhere() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        let number = "CN900001-02"
        let candidate = try XCTUnwrap(try reviewChoices(number, in: context).candidates.first)
        XCTAssertEqual(candidate.id, row.id)

        let syncContext = ModelContext(container)
        let synced = try storedCase(row.id, in: syncContext)
        synced.receivedFromCdlAt = receivedAt
        try syncContext.save()

        XCTAssertThrowsError(try matchedCase(number, choice: .existing(candidate), in: context)) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
        }
    }

    @MainActor
    func testFailedIncomingPaperworkSaveRestoresReceiptAndImportedFields() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        let candidate = try XCTUnwrap(try reviewChoices("CN900001", in: context).candidates.first)
        XCTAssertEqual(candidate.id, row.id)
        guard case let .existing(matched, receiptContext) = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: "CN900001", patientID: "EXAMPLE, A1234", choice: .existing(candidate), in: context
        ) else {
            return XCTFail("Expected an existing case match")
        }
        var paperwork = CDLCaseReceiveService.PaperworkFields(row: matched)
        paperwork.provider = "Fictional Updated Doctor"
        paperwork.doctorNumber = "DOC1234"
        paperwork.rxInstructionsRaw = "Fictional updated instructions"
        let updatedAt = matched.updatedAt
        XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: matched, receivedAt: receivedAt, note: "Fictional import",
            paperwork: paperwork, in: receiptContext, save: { _ in
                XCTAssertEqual(matched.receivedFromCdlAt, self.receivedAt)
                XCTAssertEqual(matched.provider, "Fictional Updated Doctor")
                throw Failure.save
            }
        )) {
            XCTAssertEqual($0 as? Failure, .save)
        }

        try receiptContext.save()
        let persistedContext = ModelContext(container)
        let persisted = try storedCase(row.id, in: persistedContext)
        XCTAssertNil(persisted.receivedFromCdlAt)
        XCTAssertNil(persisted.completedAt)
        XCTAssertEqual(persisted.status, "at-CDL")
        XCTAssertEqual(persisted.updatedAt, updatedAt)
        XCTAssertEqual(persisted.provider, "Synthetic Doctor")
        XCTAssertEqual(persisted.notes, "Original note")
        XCTAssertNil(persisted.doctorNumber)
        XCTAssertNil(persisted.rxInstructionsRaw)
        XCTAssertTrue(try persistedContext.fetch(FetchDescriptor<Patient>()).isEmpty)
    }

    @MainActor
    func testDetailReceiptsRejectUnavailableCasesAfterRender() throws {
        let container = try makeContainer()
        let detailContext = ModelContext(container)
        let closed = makeCase()
        let received = makeCase(number: "CN900002")
        let removed = makeCase(number: "CN900003")
        let rowIDs = [closed.id, received.id, removed.id]
        for row in [closed, received, removed] {
            detailContext.insert(row)
            XCTAssertTrue(CDLCaseWorkflowService.isAwaitingCDLReturn(row))
        }
        try detailContext.save()

        let otherContext = ModelContext(container)
        let closing = try storedCase(closed.id, in: otherContext)
        closing.status = "completed"
        closing.completedAt = receivedAt
        let receiving = try storedCase(received.id, in: otherContext)
        receiving.receivedFromCdlAt = receivedAt
        otherContext.delete(try storedCase(removed.id, in: otherContext))
        try otherContext.save()

        let edits = try detailEdits()
        for disposition in CDLReceiveDisposition.allCases {
            for id in rowIDs {
                XCTAssertThrowsError(try CDLCaseReceiveService.receiveFromDetail(
                    rowID: id, disposition: disposition, edits: edits,
                    receivedAt: receivedAt.addingTimeInterval(60), in: detailContext,
                    save: { _ in XCTFail("An unavailable case must never be saved") }
                )) {
                    XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
                }
            }
        }
        let persistedContext = ModelContext(container)
        let persistedClosed = try storedCase(rowIDs[0], in: persistedContext)
        let persistedReceived = try storedCase(rowIDs[1], in: persistedContext)
        XCTAssertEqual(persistedClosed.status, "completed")
        XCTAssertEqual(persistedClosed.completedAt, receivedAt)
        XCTAssertNil(persistedClosed.receivedFromCdlAt)
        XCTAssertEqual(persistedReceived.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persistedReceived.status, "at-CDL")
        XCTAssertEqual(try persistedContext.fetch(FetchDescriptor<CDLCaseLog>()).count, 2)
    }

    @MainActor
    func testDetailCloseUsesReceiptDateSavedAfterTheRowWasDisplayed() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        XCTAssertNil(row.receivedFromCdlAt)

        let syncContext = ModelContext(container)
        let receiving = try storedCase(row.id, in: syncContext)
        CDLCaseWorkflowService.applyReceive(to: receiving, disposition: .returned, receivedAt: receivedAt, note: nil)
        try syncContext.save()

        let (closed, before) = try CDLCaseReceiveService.receiveFromDetail(
            rowID: row.id, disposition: .completed, edits: detailEdits(),
            receivedAt: receivedAt.addingTimeInterval(60), in: context
        )
        XCTAssertEqual(before.status, "rework")
        XCTAssertEqual(closed.id, row.id)
        let persisted = try storedCase(row.id, in: ModelContext(container))
        XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persisted.completedAt, receivedAt)
        XCTAssertEqual(persisted.status, "completed")
    }

    @MainActor
    func testDetailReceiptsRestoreDatesAndIdentityEditsAfterSaveFailureAndCanRetry() throws {
        for disposition in CDLReceiveDisposition.allCases {
            let container = try makeContainer()
            let context = ModelContext(container)
            let row = makeCase()
            context.insert(row)
            try context.save()
            let beforeUpdate = row.updatedAt
            let edits = try CDLCaseReceiveService.DetailEdits(
                patientID: " Fiction, C7890 ", provider: " Fictional changed provider ", caseType: " Bridge "
            )
            XCTAssertThrowsError(try CDLCaseReceiveService.receiveFromDetail(
                rowID: row.id, disposition: disposition, edits: edits, receivedAt: receivedAt, in: context,
                save: { _ in throw Failure.save }
            )) {
                XCTAssertEqual($0 as? Failure, .save)
            }
            XCTAssertNil(row.receivedFromCdlAt)
            XCTAssertNil(row.completedAt)
            XCTAssertEqual(row.status, "at-CDL")
            XCTAssertEqual(row.updatedAt, beforeUpdate)
            XCTAssertEqual(row.patientId, "EXAMPLE, A1234")
            XCTAssertEqual(row.provider, "Synthetic Doctor")
            XCTAssertEqual(row.caseType, "Crown")

            let (received, before) = try CDLCaseReceiveService.receiveFromDetail(
                rowID: row.id, disposition: disposition, edits: edits, receivedAt: receivedAt, in: context
            )
            XCTAssertEqual(received.id, row.id)
            XCTAssertEqual(before.status, "at-CDL")
            let persisted = try storedCase(row.id, in: ModelContext(container))
            XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
            XCTAssertEqual(persisted.status, disposition.caseStatus)
            XCTAssertEqual(persisted.completedAt, disposition == .completed ? receivedAt : nil)
            XCTAssertEqual(persisted.patientId, "FICTION, C7890")
            XCTAssertEqual(persisted.provider, "Fictional changed provider")
            XCTAssertEqual(persisted.caseType, "Bridge")
        }
    }

    func testDetailSaveAndReceiptEditsRequireValidPatientProviderAndCaseType() throws {
        let invalidEdits: [(String, String, String, CDLCaseReceiveService.ReceiveError)] = [
            ("EXAMPLE, A12", "Fictional provider", "Crown", .invalidPatientID),
            ("EXAMPLE, A1234", "   ", "Crown", .missingProvider),
            ("EXAMPLE, A1234", "Fictional provider", "   ", .missingCaseType)
        ]
        for (patientID, provider, caseType, expectedError) in invalidEdits {
            XCTAssertThrowsError(try CDLCaseReceiveService.DetailEdits(
                patientID: patientID, provider: provider, caseType: caseType
            )) {
                XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, expectedError)
            }
        }
    }

    private func detailEdits() throws -> CDLCaseReceiveService.DetailEdits {
        try CDLCaseReceiveService.DetailEdits(patientID: "EXAMPLE, A1234", provider: "Synthetic Doctor", caseType: "Crown")
    }

    private func matchedCase(
        _ number: String, choice: CDLCaseReceiveService.PaperworkChoice? = nil, in context: ModelContext
    ) throws -> CDLCaseLog {
        guard case let .existing(row, _) = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: number, patientID: "EXAMPLE, A1234", choice: choice, in: context
        ) else {
            XCTFail("Expected an existing case match")
            throw Failure.save
        }
        return row
    }

    private func reviewChoices(
        _ number: String, choice: CDLCaseReceiveService.PaperworkChoice? = nil, in context: ModelContext
    ) throws -> CDLCaseReceiveService.PaperworkReview {
        guard case let .review(review) = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: number, patientID: "EXAMPLE, A1234", choice: choice, in: context
        ) else {
            XCTFail("Expected case choices for review")
            throw Failure.save
        }
        return review
    }

    private func assertCreatesNew(
        _ number: String, choice: CDLCaseReceiveService.PaperworkChoice? = nil, in context: ModelContext
    ) throws {
        guard case .createNew = try CDLCaseReceiveService.incomingPaperworkMatch(
            caseNumber: number, patientID: "EXAMPLE, A1234", choice: choice, in: context
        ) else {
            XCTFail("Expected a new case")
            return
        }
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: CDLCaseLog.self, Patient.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }

    private func storedCase(_ id: UUID, in context: ModelContext) throws -> CDLCaseLog {
        try XCTUnwrap(context.fetch(FetchDescriptor<CDLCaseLog>()).first { $0.id == id })
    }

    private func makeCase(number: String = "CN900001-01", caseType: String = "Crown") -> CDLCaseLog {
        CDLCaseLog(
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Doctor",
            patientId: "EXAMPLE, A1234",
            caseType: caseType,
            notes: "Original note",
            docCaseId: number
        )
    }
}
