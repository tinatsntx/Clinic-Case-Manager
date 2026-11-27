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
        var attemptedContext: ModelContext?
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
        ) { savingContext in
            XCTAssertFalse(savingContext === context)
            attemptedContext = savingContext
            let stagedRow = try storedCase(row.id, in: savingContext)
            XCTAssertEqual(stagedRow.receivedFromCdlAt, self.receivedAt)
            XCTAssertEqual(stagedRow.completedAt, self.receivedAt)
            XCTAssertTrue(stagedRow.needsReview)
            attemptedPhoto = stagedRow.attachments?.dropFirst().first
            XCTAssertNotNil(attemptedPhoto)
            XCTAssertNotNil(stagedRow.photoRecords?.first)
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

        try XCTUnwrap(attemptedContext).save()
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
        ).photo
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
            var attemptedContext: ModelContext?
            try CDLCaseReceiveService.saveReturn(
                .full(.completed), to: row, receivedAt: receivedAt, note: identityNote, in: context
            ) { savingContext in
                attemptedContext = savingContext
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
            try XCTUnwrap(attemptedContext).save()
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
        var row = makeCase(caseType: CDLCaseClassificationService.dentureRPDComboCaseType)
        context.insert(row)
        try context.save()
        let components = CDLCaseComponentService.outstandingComponents(for: row)
        XCTAssertEqual(components.count, 2)

        var receiptContext = context
        for (index, component) in components.enumerated() {
            let date = receivedAt.addingTimeInterval(Double(index) * 60)
            let recordsBefore = row.cdlPartialReturnRecords
            let notesBefore = row.notes
            let statusBefore = row.status
            var attemptedContext: ModelContext?
            XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
                .component(component), to: row, receivedAt: date, note: "Component return", in: receiptContext
            ) { savingContext in
                attemptedContext = savingContext
                let stagedRow = try storedCase(row.id, in: savingContext)
                XCTAssertEqual(CDLCaseComponentService.partialReturnRecords(for: stagedRow).count, index + 1)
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
            try XCTUnwrap(attemptedContext).save()
            let afterFailureContext = ModelContext(container)
            let afterFailure = try storedCase(row.id, in: afterFailureContext)
            XCTAssertEqual(afterFailure.cdlPartialReturnRecords, recordsBefore)
            XCTAssertNil(afterFailure.receivedFromCdlAt)

            let receipt = try CDLCaseReceiveService.saveReturn(
                .component(component), to: row, receivedAt: date, note: "Component return", in: receiptContext
            )
            row = receipt.row
            receiptContext = receipt.context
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
    func testSheetAndQuickReceiptsPreserveEvidenceSavedAfterDisplay() throws {
        let container = try makeContainer()
        let displayContext = ModelContext(container)
        let full = makeCase()
        let combo = makeCase(number: "CN900001-02", caseType: CDLCaseClassificationService.dentureRPDComboCaseType)
        let quick = makeCase(number: "CN900001-03")
        let rows = [full, combo, quick]
        rows.forEach { displayContext.insert($0) }
        try displayContext.save()
        let component = try XCTUnwrap(CDLCaseComponentService.outstandingComponents(for: combo).first)
        for row in rows {
            XCTAssertNil(row.attachments)
            XCTAssertNil(row.photoRecords)
        }

        let otherContext = ModelContext(container)
        let existingPhoto = "synthetic-send.jpg"
        let incomingPhoto = "synthetic-receipt.jpg"
        for row in rows {
            let updated = try storedCase(row.id, in: otherContext)
            updated.attachments = [existingPhoto]
            XCTAssertTrue(CDLCasePhotoRecordService.appendRecord(
                filename: existingPhoto, kind: .outgoing, recordedAt: receivedAt, to: updated
            ))
        }
        try otherContext.save()
        XCTAssertTrue(rows.allSatisfy { $0.attachments == nil && $0.photoRecords == nil })

        let actions: [(CDLCaseLog, CDLCaseReceiveService.Return)] = [(full, .full(.completed)), (combo, .component(component))]
        for (row, action) in actions {
            let receipt = try CDLCaseReceiveService.saveReturn(
                action, to: row, receivedAt: receivedAt, note: nil, proofImage: UIImage(), in: displayContext,
                stagePhoto: { _, _ in incomingPhoto }
            )
            XCTAssertTrue(receipt.row.modelContext === receipt.context)
            XCTAssertFalse(receipt.context === displayContext)
            XCTAssertEqual(receipt.photo, incomingPhoto)
            XCTAssertEqual(receipt.row.attachments, [existingPhoto, incomingPhoto])
        }
        let quickReceipt = try CDLCaseReceiveService.quickReceive(rowID: quick.id, rows: rows, in: displayContext)
        XCTAssertTrue(quickReceipt.row.modelContext === quickReceipt.context)
        XCTAssertFalse(quickReceipt.context === displayContext)
        XCTAssertEqual(quickReceipt.row.attachments, [existingPhoto])

        let readbackContext = ModelContext(container)
        for row in [full, combo] {
            let persisted = try storedCase(row.id, in: readbackContext)
            XCTAssertEqual(persisted.attachments, [existingPhoto, incomingPhoto])
            let records = CDLCasePhotoRecordService.records(for: persisted)
            XCTAssertEqual(records.map(\.filename), [existingPhoto, incomingPhoto])
            XCTAssertEqual(records.map(\.kind), [CDLCasePhotoKind.outgoing.rawValue, CDLCasePhotoKind.received.rawValue])
        }
        let receivedQuick = try storedCase(quick.id, in: readbackContext)
        XCTAssertEqual(receivedQuick.status, "completed")
        XCTAssertEqual(receivedQuick.attachments, [existingPhoto])
        let quickRecords = CDLCasePhotoRecordService.records(for: receivedQuick)
        XCTAssertEqual(quickRecords.map(\.filename), [existingPhoto])
        XCTAssertEqual(quickRecords.map(\.kind), [CDLCasePhotoKind.outgoing.rawValue])
        XCTAssertEqual(try storedCase(full.id, in: readbackContext).receivedFromCdlAt, receivedAt)
        XCTAssertEqual(
            CDLCaseComponentService.partialReturnRecords(for: try storedCase(combo.id, in: readbackContext)).map(\.componentKey),
            [component.key]
        )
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
        XCTAssertEqual(photo.photo, incomingPhoto)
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
        var attemptedContext: ModelContext?
        XCTAssertThrowsError(try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: matched, receivedAt: receivedAt, note: "Fictional import",
            paperwork: paperwork, in: receiptContext, save: { savingContext in
                attemptedContext = savingContext
                let stagedRow = try self.storedCase(matched.id, in: savingContext)
                XCTAssertEqual(stagedRow.receivedFromCdlAt, self.receivedAt)
                XCTAssertEqual(stagedRow.provider, "Fictional Updated Doctor")
                throw Failure.save
            }
        )) {
            XCTAssertEqual($0 as? Failure, .save)
        }

        try XCTUnwrap(attemptedContext).save()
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
        for row in [closed, received, removed] {
            detailContext.insert(row)
            XCTAssertTrue(CDLCaseWorkflowService.isAwaitingCDLReturn(row))
        }
        try detailContext.save()
        let displayedCases = [closed, received, removed].map { ($0.id, $0.patientId, $0.docCaseId) }

        let otherContext = ModelContext(container)
        let closing = try storedCase(closed.id, in: otherContext)
        closing.status = "completed"
        closing.completedAt = receivedAt
        let receiving = try storedCase(received.id, in: otherContext)
        receiving.receivedFromCdlAt = receivedAt
        otherContext.delete(try storedCase(removed.id, in: otherContext))
        try otherContext.save()

        for disposition in CDLReceiveDisposition.allCases {
            for (id, patientID, caseNumber) in displayedCases {
                XCTAssertThrowsError(try CDLCaseReceiveService.receiveFromDetail(
                    rowID: id, displayedPatientID: patientID, displayedCaseNumber: caseNumber,
                    disposition: disposition,
                    receivedAt: receivedAt.addingTimeInterval(60), in: detailContext,
                    save: { _ in XCTFail("An unavailable case must never be saved") }
                )) {
                    XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseUnavailable)
                }
            }
        }
        let persistedContext = ModelContext(container)
        let persistedClosed = try storedCase(displayedCases[0].0, in: persistedContext)
        let persistedReceived = try storedCase(displayedCases[1].0, in: persistedContext)
        XCTAssertEqual(persistedClosed.status, "completed")
        XCTAssertEqual(persistedClosed.completedAt, receivedAt)
        XCTAssertNil(persistedClosed.receivedFromCdlAt)
        XCTAssertEqual(persistedReceived.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persistedReceived.status, "at-CDL")
        XCTAssertEqual(try persistedContext.fetch(FetchDescriptor<CDLCaseLog>()).count, 2)
    }

    @MainActor
    func testDetailRejectsChangedPatientAndCaseNumberBeforeAnySave() throws {
        let container = try makeContainer()
        let detailContext = ModelContext(container)
        let patientChanged = makeCase()
        let numberChanged = makeCase(number: "CN900001-02")
        for row in [patientChanged, numberChanged] { detailContext.insert(row) }
        try detailContext.save()
        let displayedCases = [patientChanged, numberChanged].map { ($0.id, $0.patientId, $0.docCaseId) }

        let otherContext = ModelContext(container)
        let reassigned = try storedCase(patientChanged.id, in: otherContext)
        reassigned.patientId = "EXAMPLE, B1234"
        let renumbered = try storedCase(numberChanged.id, in: otherContext)
        renumbered.docCaseId = "CN900001-03"
        try otherContext.save()

        for disposition in CDLReceiveDisposition.allCases {
            for (id, patientID, caseNumber) in displayedCases {
                XCTAssertThrowsError(try CDLCaseReceiveService.receiveFromDetail(
                    rowID: id, displayedPatientID: patientID, displayedCaseNumber: caseNumber,
                    disposition: disposition, receivedAt: receivedAt, in: detailContext,
                    save: { _ in XCTFail("A changed identity must never be saved") }
                )) {
                    XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .caseIdentityChanged)
                    XCTAssertTrue($0.localizedDescription.contains("Reopen the case"))
                }
            }
        }

        let readbackContext = ModelContext(container)
        let persistedPatientChange = try storedCase(patientChanged.id, in: readbackContext)
        let persistedNumberChange = try storedCase(numberChanged.id, in: readbackContext)
        XCTAssertEqual(persistedPatientChange.patientId, "EXAMPLE, B1234")
        XCTAssertEqual(persistedNumberChange.docCaseId, "CN900001-03")
        for row in [persistedPatientChange, persistedNumberChange] {
            XCTAssertEqual(row.status, "at-CDL")
            XCTAssertNil(row.receivedFromCdlAt)
            XCTAssertNil(row.completedAt)
        }
        XCTAssertTrue(try readbackContext.fetch(FetchDescriptor<Patient>()).isEmpty)
    }

    @MainActor
    func testDetailCloseUsesReceiptDateSavedAfterTheRowWasDisplayed() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        XCTAssertNil(row.receivedFromCdlAt)
        let displayed = CDLCaseSnapshot(row: row)

        let syncContext = ModelContext(container)
        let receiving = try storedCase(row.id, in: syncContext)
        receiving.patientId = " example, a1234 "
        CDLCaseWorkflowService.applyReceive(to: receiving, disposition: .returned, receivedAt: receivedAt, note: identityNote)
        try syncContext.save()

        let receipt = try CDLCaseReceiveService.receiveFromDetail(
            rowID: row.id, displayedPatientID: displayed.patientId, displayedCaseNumber: displayed.docCaseId,
            disposition: .completed,
            receivedAt: receivedAt.addingTimeInterval(60), in: context
        )
        XCTAssertEqual(receipt.before.status, "rework")
        XCTAssertEqual(receipt.row.id, row.id)
        XCTAssertTrue(receipt.row.modelContext === receipt.context)
        XCTAssertFalse(receipt.context === context)
        let readbackContext = ModelContext(container)
        let persisted = try storedCase(row.id, in: readbackContext)
        XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(persisted.completedAt, receivedAt)
        XCTAssertEqual(persisted.status, "completed")
        XCTAssertEqual(try readbackContext.fetch(FetchDescriptor<Patient>()).map(\.displayLabel), ["FICTIVE R 9876"])
    }

    @MainActor
    func testDetailReceiptsRestoreDatesAfterSaveFailureAndCanRetry() throws {
        for disposition in CDLReceiveDisposition.allCases {
            let container = try makeContainer()
            let context = ModelContext(container)
            let row = makeCase()
            context.insert(row)
            try context.save()
            let beforeUpdate = row.updatedAt
            var attemptedContext: ModelContext?
            XCTAssertThrowsError(try CDLCaseReceiveService.receiveFromDetail(
                rowID: row.id, displayedPatientID: row.patientId, displayedCaseNumber: row.docCaseId,
                disposition: disposition, receivedAt: receivedAt, in: context,
                save: { savingContext in
                    attemptedContext = savingContext
                    throw Failure.save
                }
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
            try XCTUnwrap(attemptedContext).save()

            let receipt = try CDLCaseReceiveService.receiveFromDetail(
                rowID: row.id, displayedPatientID: row.patientId, displayedCaseNumber: row.docCaseId,
                disposition: disposition, receivedAt: receivedAt, in: context
            )
            XCTAssertEqual(receipt.row.id, row.id)
            XCTAssertEqual(receipt.before.status, "at-CDL")
            let persisted = try storedCase(row.id, in: ModelContext(container))
            XCTAssertEqual(persisted.receivedFromCdlAt, receivedAt)
            XCTAssertEqual(persisted.status, disposition.caseStatus)
            XCTAssertEqual(persisted.completedAt, disposition == .completed ? receivedAt : nil)
            XCTAssertEqual(persisted.patientId, "EXAMPLE, A1234")
            XCTAssertEqual(persisted.provider, "Synthetic Doctor")
            XCTAssertEqual(persisted.caseType, "Crown")
        }
    }

    @MainActor
    func testDetailReceiptUsesCorrectedPersistedFieldsAndSnapshotsThemForSheets() throws {
        let container = try makeContainer()
        let detailContext = ModelContext(container)
        let displayed = makeCase()
        detailContext.insert(displayed)
        try detailContext.save()

        let otherContext = ModelContext(container)
        let corrected = try storedCase(displayed.id, in: otherContext)
        corrected.provider = "   "
        corrected.caseType = "Bridge"
        try otherContext.save()

        func receive() throws -> CDLCaseReceiveService.SavedReturn {
            try CDLCaseReceiveService.receiveFromDetail(
                rowID: displayed.id, displayedPatientID: displayed.patientId, displayedCaseNumber: displayed.docCaseId,
                disposition: .returned, receivedAt: receivedAt, in: detailContext
            )
        }

        XCTAssertThrowsError(try receive()) {
            XCTAssertEqual($0 as? CDLCaseReceiveService.ReceiveError, .missingProvider)
        }
        let rejectedContext = ModelContext(container)
        XCTAssertNil(try storedCase(displayed.id, in: rejectedContext).receivedFromCdlAt)

        corrected.provider = "Fictional Corrected Doctor"
        try otherContext.save()
        let receipt = try receive()
        let payload = try SheetsService.cdlPayload(row: receipt.row)
        let readbackContext = ModelContext(container)
        let persisted = try storedCase(displayed.id, in: readbackContext)
        XCTAssertEqual(persisted.provider, "Fictional Corrected Doctor")
        XCTAssertEqual(persisted.caseType, "Bridge")

        receipt.row.provider = "Fictional Later Doctor"
        receipt.row.caseType = "Denture"
        let fields = try XCTUnwrap(JSONSerialization.jsonObject(with: payload) as? [String: Any])
        XCTAssertEqual(fields["doctor"] as? String, "Fictional Corrected Doctor")
        XCTAssertEqual(fields["case_type"] as? String, "Bridge")
    }

    @MainActor
    func testDetailPhotoAddAndRemovePreserveEvidenceSavedInOtherContextsAfterReceipt() throws {
        let container = try makeContainer()
        let detailContext = ModelContext(container)
        let displayed = makeCase()
        detailContext.insert(displayed)
        try detailContext.save()
        let receipt = try CDLCaseReceiveService.receiveFromDetail(
            rowID: displayed.id, displayedPatientID: displayed.patientId, displayedCaseNumber: displayed.docCaseId,
            disposition: .returned, receivedAt: receivedAt, in: detailContext
        )
        let photoB = "synthetic-b.jpg"
        let photoC = "synthetic-c.jpg"
        let photoD = "synthetic-d.jpg"
        let otherContext = ModelContext(container)
        let otherRow = try storedCase(displayed.id, in: otherContext)
        otherRow.attachments = [photoB]
        CDLCasePhotoRecordService.appendRecord(filename: photoB, kind: .received, recordedAt: receivedAt, to: otherRow)
        try otherContext.save()
        let recordB = try XCTUnwrap(CDLCasePhotoRecordService.record(forFilename: photoB, on: otherRow))

        let added = try CDLCaseDetailPhotoService.save(
            .add(photoC), rowID: displayed.id, displayedPatientID: displayed.patientId,
            displayedCaseNumber: displayed.docCaseId, in: receipt.context
        )
        let afterAddContext = ModelContext(container)
        let afterAdd = try storedCase(displayed.id, in: afterAddContext)
        XCTAssertEqual(afterAdd.attachments, [photoB, photoC])
        XCTAssertEqual(CDLCasePhotoRecordService.record(forFilename: photoB, on: afterAdd), recordB)
        XCTAssertEqual(CDLCasePhotoRecordService.record(forFilename: photoC, on: afterAdd)?.photoKind, .detail)

        afterAdd.attachments = [photoB, photoC, photoD]
        CDLCasePhotoRecordService.appendRecord(filename: photoD, kind: .outgoing, recordedAt: receivedAt, to: afterAdd)
        try afterAddContext.save()
        _ = try CDLCaseDetailPhotoService.save(
            .remove(photoC), rowID: displayed.id, displayedPatientID: displayed.patientId,
            displayedCaseNumber: displayed.docCaseId, in: added.context
        )
        let afterDeleteContext = ModelContext(container)
        let afterDelete = try storedCase(displayed.id, in: afterDeleteContext)
        XCTAssertEqual(afterDelete.attachments, [photoB, photoD])
        XCTAssertEqual(CDLCasePhotoRecordService.records(for: afterDelete).map(\.filename), [photoB, photoD])
        XCTAssertEqual(CDLCasePhotoRecordService.record(forFilename: photoB, on: afterDelete), recordB)
        XCTAssertEqual(afterDelete.notes, "Original note")
    }

    @MainActor
    func testDetailMergeFindsReturnNoteConflict() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        let base = CDLCaseDetailFields(row: row)
        var draft = base
        draft.notes = "Fictional draft note"
        draft.provider = "Fictional revised provider"

        let returned = try CDLCaseReceiveService.saveReturn(
            .full(.returned), to: row, receivedAt: receivedAt,
            note: "Fictional lab return note", in: context
        )
        let stored = CDLCaseDetailFields(row: returned.row)
        let merge = stored.merging(draft: draft, since: base)

        XCTAssertEqual(merge.conflicts, ["Notes"])
        // These are the form values offered by Reload latest.
        XCTAssertEqual(merge.fields.notes, "Original note\n\n[Lab return] Fictional lab return note")
        XCTAssertEqual(merge.fields.provider, draft.provider)
        XCTAssertEqual(merge.fields.workflow, stored.workflow)
        XCTAssertEqual(draft.notes, "Fictional draft note")
        XCTAssertEqual(returned.row.notes, merge.fields.notes)
        XCTAssertEqual(returned.row.provider, base.provider)
    }

    @MainActor
    func testDetailMergeFindsStatusConflictAfterSyncPull() throws {
        let row = makeCase()
        let base = CDLCaseDetailFields(row: row)
        var draft = base
        draft.workflow.status = "rework"

        let remote = makeCase()
        remote.id = row.id
        remote.direction = "Incoming"
        remote.status = "completed"
        remote.receivedFromCdlAt = receivedAt
        remote.completedAt = receivedAt
        let envelope = WebCDLCaseSyncEnvelope(
            row: remote, sourceDeviceId: "synthetic-web", syncVersion: 2,
            baseSyncVersion: 1, lastSyncedAt: receivedAt
        )
        let change = WebCDLSyncPulledCaseChange(
            stableId: row.id, serverSyncVersion: 2, caseRecord: envelope
        )
        try WebCDLSyncLocalCaseMapper.apply(change, to: row)
        let stored = CDLCaseDetailFields(row: row)
        let merge = stored.merging(draft: draft, since: base)

        XCTAssertEqual(merge.conflicts, ["Status"])
        XCTAssertEqual(merge.fields.workflow, stored.workflow)
        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.direction, "Incoming")
        XCTAssertEqual(row.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(row.completedAt, receivedAt)
        XCTAssertEqual(draft.workflow.status, "rework")

        var receiptOnly = base
        receiptOnly.workflow.receivedFromCdlAt = receivedAt
        XCTAssertEqual(receiptOnly.merging(draft: draft, since: base).conflicts, ["Status"])
    }

    @MainActor
    func testDetailMergeCombinesDisjointEditsAndAcceptsIdenticalEdits() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let row = makeCase()
        row.shade = "A2"
        context.insert(row)
        try context.save()
        let base = CDLCaseDetailFields(row: row)
        var draft = base
        draft.notes = "Fictional draft note"
        draft.priority = "rush"

        let otherContext = ModelContext(container)
        let otherRow = try storedCase(row.id, in: otherContext)
        otherRow.shade = "B1"
        otherRow.priority = "rush"
        try otherContext.save()

        let latest = try CDLCaseReceiveService.loadPersistedCase(
            rowID: row.id, displayedPatientID: base.patientId, displayedCaseNumber: base.docCaseId, in: context
        )
        let merge = CDLCaseDetailFields(row: latest.row).merging(draft: draft, since: base)

        XCTAssertTrue(merge.conflicts.isEmpty)
        merge.fields.apply(to: latest.row)
        try latest.context.save()
        let persisted = try storedCase(row.id, in: ModelContext(container))
        XCTAssertEqual(persisted.shade, "B1")
        XCTAssertEqual(persisted.notes, "Fictional draft note")
        XCTAssertEqual(persisted.priority, "rush")
    }

    func testDetailSaveEditsRequireValidPatientProviderAndCaseType() throws {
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
