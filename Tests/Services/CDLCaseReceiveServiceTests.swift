import SwiftData
import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseReceiveServiceTests: XCTestCase {
    private enum Failure: Error { case save }

    private let receivedAt = Date(timeIntervalSince1970: 1_700_000_000)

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
            .full(.completed), to: row, receivedAt: receivedAt, note: "Full return", proofImage: image, in: context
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
        XCTAssertNotNil(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row]))

        retryPhoto = try CDLCaseReceiveService.saveReturn(
            .full(.completed), to: row, receivedAt: receivedAt, note: "Full return", proofImage: image, in: context
        )
        let afterRetryContext = ModelContext(container)
        let received = try storedCase(row.id, in: afterRetryContext)
        XCTAssertEqual(received.status, "completed")
        XCTAssertEqual(received.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(received.completedAt, receivedAt)
        XCTAssertEqual(received.notes, "Original note\n\n[Received update] Full return")
        XCTAssertEqual(received.attachments, ["existing.jpg", try XCTUnwrap(retryPhoto)])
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
