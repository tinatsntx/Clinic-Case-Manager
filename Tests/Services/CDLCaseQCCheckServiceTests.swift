import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseQCCheckServiceTests: XCTestCase {
    private func makeCase() -> CDLCaseLog {
        let row = CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Synthetic Doctor",
                             patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: "SYN-1",
                             product: "Crown", tooth: "8", shade: "A2", attachments: ["send.jpg", "receive.jpg"])
        CDLCasePhotoRecordService.appendRecord(filename: "send.jpg", kind: .outgoing, recordedAt: Date(timeIntervalSince1970: 100), to: row)
        CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: Date(timeIntervalSince1970: 200), to: row)
        return row
    }

    private func record(_ row: CDLCaseLog, phase: CDLQCPhase = .outgoing, state: CDLQCState = .pass,
                        item: String = "doctor_case_id", photos: [String] = ["send.jpg"], note: String = "") throws -> [String] {
        try XCTUnwrap(CDLCaseQCCheckService.setting(itemKey: item, phase: phase, state: state, photos: photos,
                                                  note: note, actor: "Synthetic Tech", at: Date(timeIntervalSince1970: 500),
                                                  values: row.qcChecks, row: row))
    }

    func testNewCaseIsUnassessedAndSettingOnlyReturnsDraft() throws {
        let row = makeCase()
        XCTAssertEqual(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: nil, row: row).state, .unassessed)
        let values = try record(row)
        XCTAssertNil(row.qcChecks)
        XCTAssertEqual(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).state, .pass)
        XCTAssertFalse(row.needsReview)
        XCTAssertEqual(row.status, "at-CDL")
        XCTAssertTrue(CDLCaseQCCheckService.summary(phase: .outgoing, values: values, row: row).contains("7 unassessed"))
    }

    func testKnownEntryUpdatesWithoutDiscardingUnknownEntriesOrOtherPhase() throws {
        let row = makeCase()
        row.qcChecks = ["future-record"]
        row.qcChecks = try record(row)
        row.qcChecks = try record(row, phase: .incoming, photos: ["receive.jpg"])
        row.qcChecks = try record(row, state: .fail)
        XCTAssertEqual(row.qcChecks?.count, 3)
        XCTAssertEqual(row.qcChecks?.first, "future-record")
        XCTAssertEqual(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: row.qcChecks, row: row).state, .fail)
        XCTAssertEqual(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .incoming, values: row.qcChecks, row: row).state, .pass)
    }

    func testInvalidPhotoAndOppositePhasePhotoAreRejected() {
        let row = makeCase()
        for photo in ["missing.jpg", "receive.jpg"] {
            XCTAssertNil(CDLCaseQCCheckService.setting(itemKey: "doctor_case_id", phase: .outgoing, state: .pass,
                                                      photos: [photo], note: "", actor: "Tech", values: nil, row: row))
        }
        XCTAssertNil(CDLCaseQCCheckService.setting(itemKey: "invented", phase: .outgoing, state: .pass,
                                                  photos: [], note: "", actor: "Tech", values: nil, row: row))
    }

    func testHandsOnPassAndNotApplicableRequireReason() throws {
        let row = makeCase()
        for (item, state) in [("impression_quality", CDLQCState.pass), ("bite", .notApplicable)] {
            XCTAssertNil(CDLCaseQCCheckService.setting(itemKey: item, phase: .outgoing, state: state,
                                                      photos: [], note: " \n", actor: "Tech", values: nil, row: row))
            XCTAssertNotNil(try record(row, state: state, item: item, photos: [], note: "Checked directly"))
        }
    }

    func testCaseFactAndRxChangesInvalidateStoredPass() throws {
        let row = makeCase()
        let values = try record(row)
        row.tooth = "9"
        var assessment = CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row)
        XCTAssertTrue(assessment.stale)
        XCTAssertEqual(assessment.state, .unassessed)
        XCTAssertEqual(assessment.recorded?.state, .pass)
        row.tooth = "8"
        row.rxInstructionsRaw = "Synthetic changed prescription"
        assessment = CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row)
        XCTAssertTrue(assessment.stale)
    }

    func testAddedOrDeletedRelevantPhotoInvalidatesReview() throws {
        let row = makeCase()
        let values = try record(row)
        row.attachments?.append("detail.jpg")
        XCTAssertTrue(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).stale)
        row.attachments = ["receive.jpg"]
        XCTAssertEqual(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).state, .unassessed)
    }

    func testReportStampDoesNotInvalidateQCAndKindsDoNotFollowCaseDirection() throws {
        let row = makeCase()
        let values = try record(row)
        row.direction = "Incoming"
        CDLCasePhotoRecordService.stampReported(filenames: ["send.jpg"], at: .now, on: row)
        XCTAssertEqual(CDLCaseQCCheckService.photos(for: .outgoing, row: row), ["send.jpg"])
        XCTAssertFalse(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).stale)
    }

    func testPartialReturnChangeInvalidatesIncomingReview() throws {
        let row = makeCase()
        let values = try record(row, phase: .incoming, photos: ["receive.jpg"])
        row.cdlPartialReturnRecords = ["synthetic-changed-return"]
        XCTAssertTrue(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .incoming, values: values, row: row).stale)
    }

    func testRestoreRemapsReferencesAndRequiresReassessment() throws {
        let row = makeCase()
        let values = ["future-record"] + (try record(row))
        let restored = try XCTUnwrap(CDLCaseQCCheckService.restoredValues(values, mapping: ["send.jpg": "restored.jpg"]))
        XCTAssertEqual(restored.first, "future-record")
        let check = try XCTUnwrap(CDLCaseQCCheckService.records(from: restored).first)
        XCTAssertEqual(check.photoFilenames, ["restored.jpg"])
        XCTAssertEqual(check.state, .pass)
        XCTAssertEqual(check.checkedBy, "Synthetic Tech")
        XCTAssertEqual(check.evidenceFingerprint, "")
        XCTAssertTrue(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: restored, row: row).stale)
    }

    func testDuplicateOrFutureVersionRecordCannotYieldPass() throws {
        let row = makeCase()
        let values = try record(row)
        XCTAssertEqual(CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values + values, row: row).state, .unassessed)
        var future = try XCTUnwrap(CDLCaseQCCheckService.records(from: values).first)
        future.version = 2
        let encoded = String(decoding: try JSONEncoder().encode(future), as: UTF8.self)
        XCTAssertTrue(CDLCaseQCCheckService.records(from: [encoded]).isEmpty)
        XCTAssertEqual(try recordWithUnknown(encoded, row: row).first, encoded)
    }

    private func recordWithUnknown(_ value: String, row: CDLCaseLog) throws -> [String] {
        row.qcChecks = [value]
        return try record(row)
    }
}
