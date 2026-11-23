import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseWorkflowServiceTests: XCTestCase {
    func testAwaitingCDLReturnRequiresMissingReceivedDate() {
        let awaiting = makeCase(status: "at-CDL", receivedFromCdlAt: nil)
        XCTAssertTrue(CDLCaseWorkflowService.isAwaitingCDLReturn(awaiting))

        let returned = makeCase(status: "rework", receivedFromCdlAt: Date())
        XCTAssertFalse(CDLCaseWorkflowService.isAwaitingCDLReturn(returned))
    }

    func testApplyReceiveCompletedClosesCaseAndAddsReceiveNote() {
        let receivedAt = Date(timeIntervalSince1970: 1_700_000_000)
        let row = makeCase(status: "at-CDL", receivedFromCdlAt: nil, notes: nil)

        CDLCaseWorkflowService.applyReceive(
            to: row,
            disposition: .completed,
            receivedAt: receivedAt,
            note: "Delivered to doctor."
        )

        XCTAssertEqual(row.direction, "Incoming")
        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.receivedFromCdlAt, receivedAt)
        XCTAssertEqual(row.completedAt, receivedAt)
        XCTAssertEqual(row.notes, "[Received update] Delivered to doctor.")
    }

    func testApplyReceiveReturnedKeepsCaseOpenAndAppendsLabReturnNote() {
        let receivedAt = Date(timeIntervalSince1970: 1_700_000_100)
        let row = makeCase(status: "at-CDL", receivedFromCdlAt: nil, notes: "Original note")

        CDLCaseWorkflowService.applyReceive(
            to: row,
            disposition: .returned,
            receivedAt: receivedAt,
            note: "Need lower model before processing."
        )

        XCTAssertEqual(row.direction, "Incoming")
        XCTAssertEqual(row.status, "rework")
        XCTAssertEqual(row.receivedFromCdlAt, receivedAt)
        XCTAssertNil(row.completedAt)
        XCTAssertEqual(
            row.notes,
            "Original note\n\n[Lab return] Need lower model before processing."
        )
    }

    func testSuggestedStatusAfterDirectionChangeUsesReworkForIncomingCases() {
        XCTAssertEqual(
            CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                currentStatus: "at-CDL",
                newDirection: "Incoming"
            ),
            "rework"
        )
        XCTAssertEqual(
            CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                currentStatus: "rework",
                newDirection: "Outgoing"
            ),
            "at-CDL"
        )
        XCTAssertNil(
            CDLCaseWorkflowService.suggestedStatusAfterDirectionChange(
                currentStatus: "intake",
                newDirection: "Incoming"
            )
        )
    }

    func testNotePreviewTruncatesLongNotes() {
        let row = makeCase(
            status: "rework",
            receivedFromCdlAt: Date(),
            notes: String(repeating: "a", count: 120)
        )

        let preview = CDLCaseWorkflowService.notePreview(for: row, limit: 20)

        XCTAssertEqual(preview, String(repeating: "a", count: 20) + "...")
    }

    func testNormalizeOperationalStateClearsStaleWalkoverQueueAndPromotesStatus() {
        let sentAt = Date(timeIntervalSince1970: 1_700_000_000)
        let queuedAt = Date(timeIntervalSince1970: 1_699_900_000)
        let row = CDLCaseLog(
            direction: "Outgoing",
            status: "intake",
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: sentAt,
            receivedFromCdlAt: nil,
            completedAt: nil,
            notes: nil,
            label: "SMITH J 1234",
            digitalCase: false,
            deliveryMode: "walk-over",
            docCaseId: "CN870254-1",
            product: "Zirconia Crown",
            requestedReturnDate: Date(timeIntervalSince1970: 1_700_100_000),
            nextWalkoverDate: queuedAt
        )

        let changed = CDLCaseWorkflowService.normalizeOperationalState(on: row)

        XCTAssertTrue(changed)
        XCTAssertEqual(row.status, "at-CDL")
        XCTAssertNil(row.nextWalkoverDate)
        XCTAssertFalse(row.isQueuedForWalkover)
    }

    func testPersistedStatusInstrumentationSkipsNoOpAndRecordsReworkWithoutIdentifiers() {
        let recorder = CapturingImprovementEventRecorder()

        CDLCaseWorkflowService.recordPersistedStatusChange(
            from: "at-CDL",
            to: " AT-CDL ",
            recorder: recorder
        )
        XCTAssertTrue(recorder.events.isEmpty)

        CDLCaseWorkflowService.recordPersistedStatusChange(
            from: "at-CDL",
            to: "rework",
            recorder: recorder
        )

        XCTAssertEqual(recorder.events.map(\.eventType), [.caseStatusChanged, .caseReworkRecorded])
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)).count, 1)
        XCTAssertTrue(recorder.events.allSatisfy { $0.fieldKey == nil && $0.count == nil })
    }

    func testReceiveAsReworkDuringImportSharesImportRunId() throws {
        // Mirrors CDLCasesView's receive-existing-case path: import run open, status change
        // recorded with the import's run id, then the import completes. Synthetic only.
        let recorder = CapturingImprovementEventRecorder()
        let importRun = ImprovementInstrumentationService.makeWorkflowRunTracker(
            workflow: .caseImport,
            recorder: recorder
        )
        let runId = importRun.startIfNeeded()

        CDLCaseWorkflowService.recordPersistedStatusChange(
            from: "at-CDL",
            to: "rework",
            workflowRunId: try XCTUnwrap(importRun.activeRunId),
            recorder: recorder
        )
        XCTAssertTrue(importRun.complete(outcome: .success, stage: .humanCheck))

        XCTAssertEqual(
            recorder.events.map(\.eventType),
            [.workflowStarted, .caseStatusChanged, .caseReworkRecorded, .workflowCompleted]
        )
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)), [runId])

        // Standalone status changes keep their own fresh run id by default.
        CDLCaseWorkflowService.recordPersistedStatusChange(from: "at-CDL", to: "rework", recorder: recorder)
        XCTAssertNotEqual(recorder.events.last?.workflowRunId, runId)
    }

    private func makeCase(
        status: String,
        receivedFromCdlAt: Date?,
        notes: String? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            direction: "Outgoing",
            status: status,
            provider: "Dr Smith",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: Date(timeIntervalSince1970: 1_699_900_000),
            receivedFromCdlAt: receivedFromCdlAt,
            completedAt: nil,
            notes: notes,
            label: "SMITH J 1234",
            docCaseId: "CN870254-1",
            product: "Zirconia Crown",
            requestedReturnDate: Date(timeIntervalSince1970: 1_700_100_000)
        )
    }
}
