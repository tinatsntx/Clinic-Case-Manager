import SwiftData
import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class CDLWalkoverBatchSaveTests: XCTestCase {
    private let handoffAt = Date(timeIntervalSince1970: 1_800_000_000)

    func testOneCaseReturnsCommittedCountAfterItLeavesSelection() throws {
        try assertSavedCount(1)
    }

    func testMultipleCasesReturnCommittedCountAfterTheyLeaveSelection() throws {
        try assertSavedCount(3)
    }

    func testClearingSelectionDoesNotChangeSavedResultAndCannotSaveAnEmptyBatch() throws {
        let harness = try Harness()
        let rows = try makeRows(2, in: harness.context)
        var selectedIDs = Set(rows.map(\.id))
        let result = try save(selectedRows(rows, ids: selectedIDs), using: harness)

        selectedIDs.removeAll()
        XCTAssertEqual(result.caseCount, 2)
        XCTAssertEqual(result.batchCode, "W-SYNTHETIC-ONE")
        var emptyResult: CDLWalkoverBatchSaveResult?
        XCTAssertThrowsError(emptyResult = try save(selectedRows(rows, ids: selectedIDs), using: harness)) {
            guard case CDLWalkoverBatchError.noCasesSelected = $0 else {
                return XCTFail("Expected an empty-selection error")
            }
        }
        XCTAssertNil(emptyResult)
        XCTAssertEqual(harness.saveAttempts, 1)
        XCTAssertEqual(harness.notifications.count, 2)
    }

    func testNextBatchUsesItsOwnCountAndResolvedCode() throws {
        let harness = try Harness()
        let rows = try makeRows(3, in: harness.context)
        let first = try save([rows[0]], using: harness)
        let remaining = rows.filter(CDLWalkoverBatchService.isEligibleForBatchSelection)
        let second = try save(remaining, batchCode: "  W-SYNTHETIC-TWO  ", using: harness)

        XCTAssertEqual(first.caseCount, 1)
        XCTAssertEqual(first.batchCode, "W-SYNTHETIC-ONE")
        XCTAssertEqual(second.caseCount, 2)
        XCTAssertEqual(second.batchCode, "W-SYNTHETIC-TWO")
        XCTAssertEqual(rows[0].handoffBatchCode, first.batchCode)
        XCTAssertTrue(remaining.allSatisfy { $0.handoffBatchCode == second.batchCode })
        XCTAssertTrue(rows.filter(CDLWalkoverBatchService.isEligibleForBatchSelection).isEmpty)
        XCTAssertEqual(harness.notifications.map(\.1), [1, 2, 2])
    }

    func testPersistenceFailureReturnsNoSuccessRestoresSelectionAndAllowsRetry() throws {
        let harness = try Harness()
        let rows = try makeRows(2, in: harness.context)
        let selectedIDs = Set(rows.map(\.id))
        harness.failSave = true
        var result: CDLWalkoverBatchSaveResult?

        XCTAssertThrowsError(result = try save(selectedRows(rows, ids: selectedIDs), using: harness)) {
            guard case CDLWalkoverBatchError.persistFailed = $0 else {
                return XCTFail("Expected a persistence error")
            }
        }
        XCTAssertNil(result)
        XCTAssertTrue(harness.notifications.isEmpty)
        XCTAssertTrue(harness.files.isEmpty)
        XCTAssertEqual(selectedRows(rows, ids: selectedIDs).count, 2)
        for row in rows {
            XCTAssertEqual(row.status, "intake")
            XCTAssertNil(row.sentToCdlAt)
            XCTAssertEqual(row.nextWalkoverDate, handoffAt)
            XCTAssertNil(row.handoffBatchCode)
            XCTAssertNil(row.handoffDeliveredAt)
            XCTAssertNil(row.handoffDeliveredTo)
            XCTAssertNil(row.handoffProofAttachments)
        }
        let persistedContext = ModelContext(harness.container)
        let persisted = try persistedContext.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertTrue(persisted.allSatisfy { $0.handoffBatchCode == nil })

        harness.failSave = false
        result = try save(selectedRows(rows, ids: selectedIDs), using: harness)
        XCTAssertEqual(result?.caseCount, 2)
        XCTAssertEqual(harness.saveAttempts, 2)
        XCTAssertEqual(harness.files.count, 2)
        XCTAssertEqual(harness.notifications.count, 2)
    }

    func testPartialProofWriteFailureReturnsNoSuccessAndRestoresCases() throws {
        let harness = try Harness()
        let rows = try makeRows(2, in: harness.context)
        harness.failWriteAt = 2
        var result: CDLWalkoverBatchSaveResult?

        XCTAssertThrowsError(result = try save(rows, using: harness)) {
            guard case CDLWalkoverBatchError.proofPhotoSaveFailed = $0 else {
                return XCTFail("Expected a proof storage error")
            }
        }
        XCTAssertNil(result)
        XCTAssertEqual(harness.saveAttempts, 0)
        XCTAssertTrue(harness.notifications.isEmpty)
        XCTAssertTrue(harness.files.isEmpty)
        XCTAssertTrue(rows.allSatisfy(CDLWalkoverBatchService.isEligibleForBatchSelection))
        XCTAssertTrue(rows.allSatisfy { $0.handoffBatchCode == nil && $0.handoffProofAttachments == nil })
    }

    func testMissingRecipientOrPhotoCannotProduceSuccess() throws {
        let harness = try Harness()
        let rows = try makeRows(1, in: harness.context)
        var result: CDLWalkoverBatchSaveResult?

        XCTAssertThrowsError(result = try save(rows, handedTo: "  ", using: harness)) {
            guard case CDLWalkoverBatchError.missingRecipient = $0 else {
                return XCTFail("Expected a recipient validation error")
            }
        }
        XCTAssertNil(result)
        XCTAssertThrowsError(result = try CDLWalkoverBatchService.applyBatch(
            batchCode: "W-SYNTHETIC-ONE", to: rows, handedTo: "Synthetic recipient",
            handoffAt: handoffAt, note: nil, proofImage: nil,
            in: harness.context, operations: harness.operations
        )) {
            guard case CDLWalkoverBatchError.missingProofPhoto = $0 else {
                return XCTFail("Expected a proof validation error")
            }
        }
        XCTAssertNil(result)
        XCTAssertEqual(harness.writeAttempts, 0)
        XCTAssertEqual(harness.saveAttempts, 0)
        XCTAssertTrue(harness.notifications.isEmpty)
        XCTAssertTrue(rows.allSatisfy(CDLWalkoverBatchService.isEligibleForBatchSelection))
    }

    private func assertSavedCount(_ count: Int) throws {
        let harness = try Harness()
        let rows = try makeRows(count, in: harness.context)
        let selectedIDs = Set(rows.map(\.id))
        XCTAssertEqual(selectedRows(rows, ids: selectedIDs).count, count)

        let result = try save(selectedRows(rows, ids: selectedIDs), using: harness)

        // Reproduces the sheet's computed selection after the save mutations.
        // The old callback read this zero instead of the saved batch count.
        XCTAssertTrue(selectedRows(rows, ids: selectedIDs).isEmpty)
        XCTAssertEqual(selectedIDs.count, count, "The filter changes even without clearing IDs")
        XCTAssertEqual(result.caseCount, count)
        XCTAssertEqual(result.batchCode, "W-SYNTHETIC-ONE")
        XCTAssertEqual(harness.saveAttempts, 1)
        XCTAssertEqual(harness.notifications.count, count)
        XCTAssertTrue(harness.notifications.allSatisfy { $0.1 == count })
        XCTAssertEqual(harness.files.count, count)

        // Read via a fresh context; the result alone is not persistence evidence.
        let persistedContext = ModelContext(harness.container)
        let persisted = try persistedContext.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(persisted.count, count)
        for row in persisted {
            XCTAssertEqual(row.handoffBatchCode, result.batchCode)
            XCTAssertEqual(row.status, "at-CDL")
            XCTAssertEqual(row.sentToCdlAt, handoffAt)
            XCTAssertNil(row.nextWalkoverDate)
            XCTAssertEqual(row.handoffDeliveredTo, "Synthetic recipient")
            XCTAssertEqual(row.handoffDeliveredAt, handoffAt)
            XCTAssertEqual(row.handoffProofAttachments?.count, 1)
            XCTAssertTrue(row.hasWalkoverProof)
        }
    }

    private func selectedRows(_ rows: [CDLCaseLog], ids: Set<UUID>) -> [CDLCaseLog] {
        rows.filter(CDLWalkoverBatchService.isEligibleForBatchSelection)
            .filter { ids.contains($0.id) }
    }

    private func makeRows(_ count: Int, in context: ModelContext) throws -> [CDLCaseLog] {
        let rows = (0..<count).map { index in
            CDLCaseLog(
                direction: "Outgoing", status: "intake", provider: "Dr Synthetic",
                patientId: "SYNTHETIC, A900\(index)", caseType: "Crown",
                digitalCase: false, deliveryMode: "walk-over",
                docCaseId: "SYN-WALKOVER-\(index)", nextWalkoverDate: handoffAt
            )
        }
        rows.forEach { context.insert($0) }
        try context.save()
        return rows
    }

    private func save(
        _ rows: [CDLCaseLog], batchCode: String = "W-SYNTHETIC-ONE",
        handedTo: String = "Synthetic recipient", using harness: Harness
    ) throws -> CDLWalkoverBatchSaveResult {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 8, height: 8)).image { renderer in
            UIColor.blue.setFill()
            renderer.fill(CGRect(x: 0, y: 0, width: 8, height: 8))
        }
        return try CDLWalkoverBatchService.applyBatch(
            batchCode: batchCode, to: rows, handedTo: handedTo, handoffAt: handoffAt,
            note: "Synthetic test", proofImage: image,
            in: harness.context, operations: harness.operations
        )
    }

    private final class Harness {
        enum Failure: Error { case save }
        let container: ModelContainer
        let context: ModelContext
        var files: [String: Data] = [:]
        var notifications: [(UUID, Int)] = []
        var writeAttempts = 0
        var saveAttempts = 0
        var failWriteAt: Int?
        var failSave = false
        var didPersist = false

        init() throws {
            container = try ModelContainer(
                for: CDLCaseLog.self,
                configurations: ModelConfiguration(isStoredInMemoryOnly: true)
            )
            context = ModelContext(container)
            context.autosaveEnabled = false
        }

        // Proof bytes stay in memory; audit/network side effects are captured.
        var operations: CDLWalkoverBatchOperations {
            CDLWalkoverBatchOperations(
                writeImage: { data, name in
                    self.writeAttempts += 1
                    if self.writeAttempts == self.failWriteAt { return false }
                    XCTAssertFalse(data.isEmpty)
                    self.files[name] = data
                    return true
                },
                deleteImage: { self.files.removeValue(forKey: $0) },
                save: { context in
                    self.saveAttempts += 1
                    self.didPersist = false
                    if self.failSave { throw Failure.save }
                    try context.save()
                    self.didPersist = true
                },
                didSave: { row, count in
                    XCTAssertTrue(self.didPersist, "Success side effects must follow persistence")
                    self.notifications.append((row.id, count))
                }
            )
        }
    }
}
