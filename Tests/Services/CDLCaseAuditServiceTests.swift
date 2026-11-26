import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseAuditServiceTests: XCTestCase {

    private func createBaseLog() -> CDLCaseLog {
        return CDLCaseLog(
            direction: "outbound",
            status: "draft",
            provider: "Dr. Smith",
            patientId: "12345",
            caseType: "crown",
            needsReview: false
        )
    }

    func testChangeSummary_noChanges() {
        let log = createBaseLog()
        let snapshot = CDLCaseSnapshot(row: log)

        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)
        XCTAssertEqual(summary, "", "Summary should be empty when there are no changes")
    }

    func testChangeSummary_stringFieldChange() {
        let log = createBaseLog()
        let snapshot = CDLCaseSnapshot(row: log)

        log.status = "sent"
        log.provider = "Dr. Jones"

        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)
        XCTAssertTrue(summary.contains("status: 'draft' -> 'sent'"))
        XCTAssertTrue(summary.contains("provider: 'Dr. Smith' -> 'Dr. Jones'"))
    }

    func testChangeSummary_optionalStringFieldChange() {
        let log = createBaseLog()
        log.label = nil
        log.docCaseId = "DOC-1"
        let snapshot = CDLCaseSnapshot(row: log)

        log.label = "Urgent"
        log.docCaseId = nil

        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)
        XCTAssertTrue(summary.contains("label: '-' -> 'Urgent'"))
        XCTAssertTrue(summary.contains("docCaseId: 'DOC-1' -> '-'"))
    }

    func testChangeSummary_doctorNumberChange() {
        let row = createBaseLog()
        row.notes = "Doctor number: awaiting callback"
        row.doctorNumber = "DOC00123"
        let snapshot = CDLCaseSnapshot(row: row)
        row.doctorNumber = "DOC00987"
        XCTAssertEqual(
            CDLCaseAuditService.changeSummary(from: snapshot, to: row),
            "doctorNumber: 'DOC00123' -> 'DOC00987'"
        )
        XCTAssertEqual(row.notes, "Doctor number: awaiting callback")
    }

    func testChangeSummary_dateFieldChange() {
        let log = createBaseLog()
        log.requestedReturnDate = nil
        let snapshot = CDLCaseSnapshot(row: log)

        let newDate = Date(timeIntervalSince1970: 1700000000) // Fixed point in time
        log.requestedReturnDate = newDate
        let dateStr = CDLCaseLog.isoDayFormatter.string(from: newDate)

        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)
        XCTAssertTrue(summary.contains("requestedReturn: - -> \(dateStr)"))
    }

    func testChangeSummary_summarizedField_shortText() {
        let log = createBaseLog()
        log.notes = "Old note"
        let snapshot = CDLCaseSnapshot(row: log)

        log.notes = "New note"
        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)

        XCTAssertTrue(summary.contains("notes: 'Old note' -> 'New note'"))
    }

    func testChangeSummary_summarizedField_longText() {
        let log = createBaseLog()
        log.notes = "This is a very long note that exceeds thirty characters in length."
        let snapshot = CDLCaseSnapshot(row: log)

        log.notes = "This is another very long note that also exceeds thirty characters."
        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)

        XCTAssertTrue(summary.contains("notes: 'This is a very long note that ...' -> 'This is another very long note...'"))
    }

    func testChangeSummary_booleanChange() {
        let log = createBaseLog()
        log.needsReview = false
        let snapshot = CDLCaseSnapshot(row: log)

        log.needsReview = true
        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)

        XCTAssertTrue(summary.contains("needsReview: 'false' -> 'true'"))
    }

    func testChangeSummary_collectionCountChange() {
        let log = createBaseLog()
        log.cdlPartialReturnRecords = nil
        log.handoffProofAttachments = ["img1.jpg"]
        let snapshot = CDLCaseSnapshot(row: log)

        log.cdlPartialReturnRecords = ["record1", "record2"]
        log.handoffProofAttachments = ["img1.jpg", "img2.jpg"]

        let summary = CDLCaseAuditService.changeSummary(from: snapshot, to: log)
        XCTAssertTrue(summary.contains("cdlPartialReturns: '0' -> '2'"))
        XCTAssertTrue(summary.contains("handoffProofPhotos: '1' -> '2'"))
    }
}
