import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseQCCheckServiceTests: XCTestCase {
    func testRoutineReceiveNotesAndCompletionDoNotInvalidateEvidence() throws {
        let row = makeCase()
        row.qcChecks = try record(row)
        CDLCaseWorkflowService.applyReceive(to: row, disposition: .completed,
                                            receivedAt: Date(timeIntervalSince1970: 1_000), note: "Routine receiving note")
        XCTAssertFalse(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: row.qcChecks, row: row).stale)
        let received = try record(row, phase: .incoming, photos: ["receive.jpg"])
        row.status = "rework"
        row.notes = "A routine status note"
        XCTAssertFalse(assessment(itemKey: "doctor_case_id", phase: .incoming, values: received, row: row).stale)
        row.notes = "Doctor number: DOC-CHANGED"
        XCTAssertTrue(assessment(itemKey: "doctor_case_id", phase: .incoming, values: received, row: row).stale)
    }

    func testUnassessedCannotCreateAnObservation() {
        let row = makeCase()
        XCTAssertNil(CDLCaseQCCheckService.setting(itemKey: "doctor_case_id", phase: .outgoing, state: .unassessed,
                                                  photos: [], note: "", actor: "Tech", values: nil, row: row))
    }

    func testQCSaveThenOrdinaryCaseSaveKeepsChecks() throws {
        let container = try ModelContainer(for: CDLCaseLog.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let context = ModelContext(container)
        let row = makeCase()
        context.insert(row)
        try context.save()
        let values = try record(row, photos: [])
        try CDLCaseQCStore.save(values: values, expected: nil, source: row, container: container)
        // Mirror the detail screen's refresh after the independent context saves.
        row.qcChecks = values
        row.notes = "Normal case edit after QC"
        row.updatedAt = .now
        try context.save()
        let persisted = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(persisted.qcChecks, values)
        XCTAssertEqual(persisted.notes, "Normal case edit after QC")
    }

    private func evidence(_ row: CDLCaseLog) -> [String: String] {
        CDLCaseQCCheckService.photoDigests(for: row.attachments ?? [], readPhoto: { Data($0.utf8) })
    }

    private func assessment(itemKey: String, phase: CDLQCPhase, values: [String]?, row: CDLCaseLog) -> CDLQCAssessment {
        CDLCaseQCCheckService.assessment(itemKey: itemKey, phase: phase, values: values, row: row, evidence: evidence(row))
    }

    func testReassessmentKeepsPriorObservationAndSelectsOnlyCurrentRecord() throws {
        let row = makeCase()
        row.qcChecks = try record(row, state: .fail, note: "Original mismatch")
        row.tooth = "9"
        row.qcChecks = try record(row, note: "Corrected and inspected")
        let records = CDLCaseQCCheckService.records(from: row.qcChecks)
        XCTAssertEqual(records.count, 2)
        XCTAssertEqual(records[0].state, .fail)
        XCTAssertEqual(records[0].note, "Original mismatch")
        XCTAssertNotNil(records[0].supersededAt)
        XCTAssertNil(records[1].supersededAt)
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: row.qcChecks, row: row).state, .pass)
    }

    func testMissingOrReplacedPhotoBytesInvalidatePassAndCannotBeSelectedWhenMissing() throws {
        let row = makeCase()
        let values = try record(row)
        for data in [nil, Data("replaced-photo".utf8)] as [Data?] {
            let changed = CDLCaseQCCheckService.photoDigests(for: ["send.jpg"], readPhoto: { _ in data })
            let result = CDLCaseQCCheckService.assessment(itemKey: "doctor_case_id", phase: .outgoing,
                                                         values: values, row: row, evidence: changed)
            XCTAssertTrue(result.stale)
            XCTAssertEqual(result.state, .unassessed)
            XCTAssertEqual(result.recorded?.state, .pass)
        }
        XCTAssertNil(CDLCaseQCCheckService.setting(itemKey: "doctor_case_id", phase: .outgoing, state: .pass,
                                                  photos: ["send.jpg"], note: "", actor: "Tech", values: nil,
                                                  row: row, readPhoto: { _ in nil }))
    }

    func testQCSaveDoesNotCommitUnsavedCaseFactsOrChangeWorkflowTimestamp() throws {
        let container = try ModelContainer(for: CDLCaseLog.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let context = ModelContext(container)
        context.autosaveEnabled = false
        let row = makeCase()
        context.insert(row)
        try context.save()
        let updatedAt = row.updatedAt
        let values = try record(row, photos: [])
        row.tooth = "9"
        XCTAssertThrowsError(try CDLCaseQCStore.save(values: values, expected: nil, source: row, container: container))
        let persisted = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(persisted.tooth, "8")
        XCTAssertNil(persisted.qcChecks)
        row.tooth = "8"
        try CDLCaseQCStore.save(values: values, expected: nil, source: row, container: container)
        let saved = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<CDLCaseLog>()).first)
        XCTAssertEqual(saved.qcChecks, values)
        XCTAssertEqual(saved.updatedAt, updatedAt)
        XCTAssertEqual(saved.status, "at-CDL")
        XCTAssertFalse(saved.needsReview)
        XCTAssertThrowsError(try CDLCaseQCStore.save(values: nil, expected: nil, source: row, container: container))
    }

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
                                                  values: row.qcChecks, row: row, readPhoto: { Data($0.utf8) }))
    }

    func testNewCaseIsUnassessedAndSettingOnlyReturnsDraft() throws {
        let row = makeCase()
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: nil, row: row).state, .unassessed)
        let values = try record(row)
        XCTAssertNil(row.qcChecks)
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).state, .pass)
        XCTAssertFalse(row.needsReview)
        XCTAssertEqual(row.status, "at-CDL")
        XCTAssertTrue(CDLCaseQCCheckService.summary(phase: .outgoing, values: values, row: row, evidence: evidence(row)).contains("7 unassessed"))
    }

    func testKnownEntryUpdatesWithoutDiscardingUnknownEntriesOrOtherPhase() throws {
        let row = makeCase()
        row.qcChecks = ["future-record"]
        row.qcChecks = try record(row)
        row.qcChecks = try record(row, phase: .incoming, photos: ["receive.jpg"])
        row.qcChecks = try record(row, state: .fail)
        XCTAssertEqual(row.qcChecks?.count, 4)
        XCTAssertEqual(row.qcChecks?.first, "future-record")
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: row.qcChecks, row: row).state, .fail)
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .incoming, values: row.qcChecks, row: row).state, .pass)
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
        var assessment = assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row)
        XCTAssertTrue(assessment.stale)
        XCTAssertEqual(assessment.state, .unassessed)
        XCTAssertEqual(assessment.recorded?.state, .pass)
        row.tooth = "8"
        row.rxInstructionsRaw = "Synthetic changed prescription"
        assessment = assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row)
        XCTAssertTrue(assessment.stale)
    }

    func testAddedOrDeletedRelevantPhotoInvalidatesReview() throws {
        let row = makeCase()
        let values = try record(row)
        row.attachments?.append("detail.jpg")
        XCTAssertTrue(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).stale)
        row.attachments = ["receive.jpg"]
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).state, .unassessed)
    }

    func testReportStampDoesNotInvalidateQCAndKindsDoNotFollowCaseDirection() throws {
        let row = makeCase()
        let values = try record(row)
        row.direction = "Incoming"
        CDLCasePhotoRecordService.stampReported(filenames: ["send.jpg"], at: .now, on: row)
        XCTAssertEqual(CDLCaseQCCheckService.photos(for: .outgoing, row: row), ["send.jpg"])
        XCTAssertFalse(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values, row: row).stale)
    }

    func testPartialReturnChangeInvalidatesIncomingReview() throws {
        let row = makeCase()
        let values = try record(row, phase: .incoming, photos: ["receive.jpg"])
        row.cdlPartialReturnRecords = ["synthetic-changed-return"]
        XCTAssertTrue(assessment(itemKey: "doctor_case_id", phase: .incoming, values: values, row: row).stale)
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
        XCTAssertTrue(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: restored, row: row).stale)
    }

    func testDuplicateOrFutureVersionRecordCannotYieldPass() throws {
        let row = makeCase()
        let values = try record(row)
        XCTAssertEqual(assessment(itemKey: "doctor_case_id", phase: .outgoing, values: values + values, row: row).state, .unassessed)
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
