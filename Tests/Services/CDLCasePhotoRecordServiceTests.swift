import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCasePhotoRecordServiceTests: XCTestCase {
    // Records store ISO 8601 dates without fractional seconds.
    private let recordedAt = Date(timeIntervalSince1970: 1_790_000_000)

    func testAppendRecordRoundTripsKindAndDate() {
        let row = makeCase(attachments: ["receive.jpg"])

        XCTAssertTrue(
            CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: recordedAt, to: row)
        )

        let records = CDLCasePhotoRecordService.records(for: row)
        XCTAssertEqual(records.count, 1)
        XCTAssertEqual(records.first?.filename, "receive.jpg")
        XCTAssertEqual(records.first?.photoKind, .received)
        XCTAssertEqual(records.first?.recordedAt, recordedAt)
        XCTAssertNil(records.first?.reportedAt)
        XCTAssertNil(records.first?.skippedAt)
    }

    func testAppendRecordRejectsFilenameNotInAttachments() {
        let row = makeCase(attachments: ["receive.jpg"])

        XCTAssertFalse(
            CDLCasePhotoRecordService.appendRecord(filename: "other.jpg", kind: .outgoing, recordedAt: recordedAt, to: row)
        )
        XCTAssertNil(row.photoRecords)
    }

    func testAppendRecordIsIdempotentPerFilename() {
        let row = makeCase(attachments: ["send.jpg"])

        XCTAssertTrue(
            CDLCasePhotoRecordService.appendRecord(filename: "send.jpg", kind: .outgoing, recordedAt: recordedAt, to: row)
        )
        XCTAssertFalse(
            CDLCasePhotoRecordService.appendRecord(filename: "send.jpg", kind: .received, recordedAt: recordedAt, to: row)
        )

        XCTAssertEqual(row.photoRecords?.count, 1)
        XCTAssertEqual(CDLCasePhotoRecordService.records(for: row).first?.photoKind, .outgoing)
    }

    func testPruneRemovesOnlyMatchingRecordAndClearsEmptyList() {
        let row = makeCase(attachments: ["send.jpg", "receive.jpg"])
        CDLCasePhotoRecordService.appendRecord(filename: "send.jpg", kind: .outgoing, recordedAt: recordedAt, to: row)
        CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: recordedAt, to: row)

        XCTAssertTrue(CDLCasePhotoRecordService.pruneRecord(filename: "send.jpg", from: row))
        XCTAssertEqual(CDLCasePhotoRecordService.records(for: row).map(\.filename), ["receive.jpg"])
        XCTAssertFalse(CDLCasePhotoRecordService.pruneRecord(filename: "send.jpg", from: row))

        XCTAssertTrue(CDLCasePhotoRecordService.pruneRecord(filename: "receive.jpg", from: row))
        XCTAssertNil(row.photoRecords)
    }

    func testUnreadableEntriesSurviveAppendPruneAndStamp() {
        let row = makeCase(attachments: ["receive.jpg"])
        row.photoRecords = ["not-a-record"]

        CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: recordedAt, to: row)
        XCTAssertEqual(row.photoRecords?.first, "not-a-record")
        XCTAssertEqual(CDLCasePhotoRecordService.records(for: row).map(\.filename), ["receive.jpg"])

        CDLCasePhotoRecordService.stampReported(filenames: ["receive.jpg"], at: recordedAt, on: row)
        XCTAssertEqual(row.photoRecords?.first, "not-a-record")

        CDLCasePhotoRecordService.pruneRecord(filename: "receive.jpg", from: row)
        XCTAssertEqual(row.photoRecords, ["not-a-record"])
    }

    func testStampReportedKeepsFirstReportedDate() {
        let row = makeCase(attachments: ["receive.jpg"])
        CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: recordedAt, to: row)
        let firstReport = recordedAt.addingTimeInterval(3_600)
        let secondReport = recordedAt.addingTimeInterval(90_000)

        XCTAssertEqual(CDLCasePhotoRecordService.stampReported(filenames: ["receive.jpg"], at: firstReport, on: row), 1)
        XCTAssertEqual(CDLCasePhotoRecordService.stampReported(filenames: ["receive.jpg"], at: secondReport, on: row), 0)

        XCTAssertEqual(CDLCasePhotoRecordService.records(for: row).first?.reportedAt, firstReport)
    }

    func testStampSkippedOnlyMarksNamedPhotos() {
        let row = makeCase(attachments: ["send.jpg", "receive.jpg"])
        CDLCasePhotoRecordService.appendRecord(filename: "send.jpg", kind: .outgoing, recordedAt: recordedAt, to: row)
        CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: recordedAt, to: row)
        let skippedAt = recordedAt.addingTimeInterval(600)

        XCTAssertEqual(CDLCasePhotoRecordService.stampSkipped(filenames: ["send.jpg"], at: skippedAt, on: row), 1)

        XCTAssertEqual(CDLCasePhotoRecordService.record(forFilename: "send.jpg", on: row)?.skippedAt, skippedAt)
        XCTAssertNil(CDLCasePhotoRecordService.record(forFilename: "receive.jpg", on: row)?.skippedAt)
    }

    func testStampLeavesUpdatedAtAndAttachmentsUntouched() {
        let updatedAt = Date(timeIntervalSince1970: 1_789_000_000)
        let row = makeCase(attachments: ["receive.jpg"], updatedAt: updatedAt)
        CDLCasePhotoRecordService.appendRecord(filename: "receive.jpg", kind: .received, recordedAt: recordedAt, to: row)

        CDLCasePhotoRecordService.stampReported(filenames: ["receive.jpg"], at: recordedAt, on: row)
        CDLCasePhotoRecordService.stampSkipped(filenames: ["receive.jpg"], at: recordedAt, on: row)

        XCTAssertEqual(row.updatedAt, updatedAt)
        XCTAssertEqual(row.attachments, ["receive.jpg"])
    }

    func testRemapRewritesMappedFilenamesAndDropsUnmapped() {
        let row = makeCase(attachments: ["kept.jpg", "gone.jpg"])
        CDLCasePhotoRecordService.appendRecord(filename: "kept.jpg", kind: .received, recordedAt: recordedAt, to: row)
        CDLCasePhotoRecordService.appendRecord(filename: "gone.jpg", kind: .outgoing, recordedAt: recordedAt, to: row)
        CDLCasePhotoRecordService.stampReported(filenames: ["kept.jpg"], at: recordedAt, on: row)
        let values = (row.photoRecords ?? []) + ["not-a-record"]

        let remapped = CDLCasePhotoRecordService.remappedStoredValues(values, mapping: ["kept.jpg": "restore-1.jpg"])

        let restored = makeCase(attachments: ["restore-1.jpg"])
        restored.photoRecords = remapped
        let records = CDLCasePhotoRecordService.records(for: restored)
        XCTAssertEqual(records.map(\.filename), ["restore-1.jpg"])
        XCTAssertEqual(records.first?.photoKind, .received)
        XCTAssertEqual(records.first?.reportedAt, recordedAt)
        XCTAssertEqual(remapped?.last, "not-a-record")
        XCTAssertEqual(remapped?.count, 2)
    }

    func testRemapReturnsNilWhenNothingRemains() {
        let row = makeCase(attachments: ["gone.jpg"])
        CDLCasePhotoRecordService.appendRecord(filename: "gone.jpg", kind: .outgoing, recordedAt: recordedAt, to: row)

        XCTAssertNil(CDLCasePhotoRecordService.remappedStoredValues(row.photoRecords, mapping: [:]))
        XCTAssertNil(CDLCasePhotoRecordService.remappedStoredValues(nil, mapping: ["gone.jpg": "restore-2.jpg"]))
    }

    private func makeCase(attachments: [String], updatedAt: Date = Date(timeIntervalSince1970: 1_789_000_000)) -> CDLCaseLog {
        CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0001",
            caseType: "Crown",
            attachments: attachments,
            updatedAt: updatedAt
        )
    }
}
