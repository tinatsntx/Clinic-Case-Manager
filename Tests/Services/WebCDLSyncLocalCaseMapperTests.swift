import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncLocalCaseMapperTests: XCTestCase {
    func testMakeLocalCaseMapsContractFieldsAndLeavesExcludedFieldsEmpty() throws {
        let change = makePulledCaseChange(
            id: 1,
            status: "completed",
            patientId: "SYNTHETIC, S0001",
            syncVersion: 3
        )

        let row = try WebCDLSyncLocalCaseMapper.makeLocalCase(from: change)

        XCTAssertEqual(row.id, change.stableId)
        XCTAssertEqual(row.date, makeLocalCaseMapperDate(1))
        XCTAssertEqual(row.direction, "Outgoing")
        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.provider, "Synthetic Provider")
        XCTAssertEqual(row.patientId, "SYNTHETIC, S0001")
        XCTAssertEqual(row.caseType, "Crown")
        XCTAssertEqual(row.priority, "routine")
        XCTAssertEqual(row.sentToCdlAt, makeLocalCaseMapperDate(2))
        XCTAssertNil(row.receivedFromCdlAt)
        XCTAssertEqual(row.completedAt, makeLocalCaseMapperDate(5))
        XCTAssertEqual(row.resolvedLabName, "CDL")
        XCTAssertEqual(row.docCaseId, "SYN-1")
        XCTAssertEqual(row.digitalCase, false)
        XCTAssertEqual(row.deliveryMode, "digital")
        XCTAssertEqual(row.product, "Crown")
        XCTAssertEqual(row.tooth, "8")
        XCTAssertEqual(row.shade, "A2")
        XCTAssertEqual(row.shipDate, makeLocalCaseMapperDate(7))
        XCTAssertEqual(row.estimatedArrivalAtCdl, makeLocalCaseMapperDate(8))
        XCTAssertEqual(row.requestedReturnDate, makeLocalCaseMapperDate(6))
        XCTAssertEqual(row.nextWalkoverDate, makeLocalCaseMapperDate(9))
        XCTAssertFalse(row.needsReview)
        XCTAssertEqual(row.createdAt, makeLocalCaseMapperDate(3))
        XCTAssertEqual(row.updatedAt, makeLocalCaseMapperDate(4))
        XCTAssertEqual(row.caseKey, "1970-01-01 | synthetic, s0001 | synthetic provider | crown")
        XCTAssertNil(row.notes)
        XCTAssertNil(row.attachments)
        XCTAssertNil(row.rxInstructionsRaw)
        XCTAssertNil(row.chartingNotesRaw)
        XCTAssertNil(row.handoffNote)
        XCTAssertNil(row.handoffProofAttachments)
        XCTAssertNil(row.photoRecords)
        XCTAssertNil(row.qcChecks)
    }

    func testApplyUpdatesContractFieldsAndPreservesLocalOnlyFields() throws {
        let original = CDLCaseLog(
            id: UUID(uuidString: "00000000-0000-0000-0000-000000000002")!,
            date: makeLocalCaseMapperDate(10),
            direction: "Incoming",
            status: "intake",
            provider: "Old Provider",
            patientId: "SYNTHETIC, S0002",
            caseType: "Old Type",
            priority: "urgent",
            notes: "Do not erase local notes.",
            label: "Local Label",
            digitalCase: true,
            deliveryMode: "walk-over",
            labName: "Old Lab",
            docCaseId: "OLD-2",
            product: "Old Product",
            tooth: "9",
            shade: "B1",
            rxInstructionsRaw: "Do not erase raw OCR.",
            chartingNotesRaw: "Do not erase charting.",
            attachments: ["local-photo.jpg"],
            handoffBatchCode: "BATCH-1",
            handoffDeliveredAt: makeLocalCaseMapperDate(20),
            handoffDeliveredTo: "Local courier",
            handoffBoxCount: 2,
            handoffNote: "Do not erase handoff note.",
            handoffProofAttachments: ["handoff.jpg"],
            photoRecords: ["synthetic-photo-record"],
            qcChecks: ["synthetic-local-qc"],
            createdAt: makeLocalCaseMapperDate(10),
            updatedAt: makeLocalCaseMapperDate(11)
        )
        let change = makePulledCaseChange(
            id: 2,
            status: "at-CDL",
            patientId: "SYNTHETIC, S0002",
            syncVersion: 5
        )

        try WebCDLSyncLocalCaseMapper.apply(change, to: original)

        XCTAssertEqual(original.id, change.stableId)
        XCTAssertEqual(original.date, makeLocalCaseMapperDate(1))
        XCTAssertEqual(original.direction, "Outgoing")
        XCTAssertEqual(original.status, "at-CDL")
        XCTAssertEqual(original.provider, "Synthetic Provider")
        XCTAssertEqual(original.patientId, "SYNTHETIC, S0002")
        XCTAssertEqual(original.caseType, "Crown")
        XCTAssertEqual(original.priority, "routine")
        XCTAssertEqual(original.sentToCdlAt, makeLocalCaseMapperDate(2))
        XCTAssertNil(original.receivedFromCdlAt)
        XCTAssertNil(original.completedAt)
        XCTAssertEqual(original.resolvedLabName, "CDL")
        XCTAssertEqual(original.docCaseId, "SYN-2")
        XCTAssertEqual(original.digitalCase, false)
        XCTAssertEqual(original.deliveryMode, "digital")
        XCTAssertEqual(original.product, "Crown")
        XCTAssertEqual(original.tooth, "8")
        XCTAssertEqual(original.shade, "A2")
        XCTAssertEqual(original.shipDate, makeLocalCaseMapperDate(7))
        XCTAssertEqual(original.estimatedArrivalAtCdl, makeLocalCaseMapperDate(8))
        XCTAssertEqual(original.requestedReturnDate, makeLocalCaseMapperDate(6))
        XCTAssertEqual(original.nextWalkoverDate, makeLocalCaseMapperDate(9))
        XCTAssertEqual(original.createdAt, makeLocalCaseMapperDate(3))
        XCTAssertEqual(original.updatedAt, makeLocalCaseMapperDate(4))
        XCTAssertEqual(original.caseKey, "1970-01-01 | synthetic, s0002 | synthetic provider | crown")
        XCTAssertEqual(original.notes, "Do not erase local notes.")
        XCTAssertEqual(original.label, "Local Label")
        XCTAssertEqual(original.rxInstructionsRaw, "Do not erase raw OCR.")
        XCTAssertEqual(original.chartingNotesRaw, "Do not erase charting.")
        XCTAssertEqual(original.attachments, ["local-photo.jpg"])
        XCTAssertEqual(original.handoffBatchCode, "BATCH-1")
        XCTAssertEqual(original.handoffDeliveredAt, makeLocalCaseMapperDate(20))
        XCTAssertEqual(original.handoffDeliveredTo, "Local courier")
        XCTAssertEqual(original.handoffBoxCount, 2)
        XCTAssertEqual(original.handoffNote, "Do not erase handoff note.")
        XCTAssertEqual(original.handoffProofAttachments, ["handoff.jpg"])
        XCTAssertEqual(original.photoRecords, ["synthetic-photo-record"])
        XCTAssertEqual(original.qcChecks, ["synthetic-local-qc"])
    }

    func testApplyRejectsStableIdMismatch() {
        let original = CDLCaseLog(
            id: UUID(uuidString: "00000000-0000-0000-0000-000000000099")!,
            date: makeLocalCaseMapperDate(10),
            direction: "Incoming",
            status: "intake",
            provider: "Old Provider",
            patientId: "SYNTHETIC, S0099",
            caseType: "Old Type"
        )
        let change = makePulledCaseChange(
            id: 2,
            status: "at-CDL",
            patientId: "SYNTHETIC, S0002",
            syncVersion: 5
        )

        XCTAssertThrowsError(try WebCDLSyncLocalCaseMapper.apply(change, to: original)) { error in
            XCTAssertEqual(error as? WebCDLSyncLocalCaseMapperError, .stableIdMismatch)
        }
        XCTAssertEqual(original.id.uuidString.lowercased(), "00000000-0000-0000-0000-000000000099")
        XCTAssertEqual(original.status, "intake")
    }

    func testMakeLocalCaseRejectsInconsistentStableIds() {
        var change = makePulledCaseChange(
            id: 2,
            status: "at-CDL",
            patientId: "SYNTHETIC, S0002",
            syncVersion: 5
        )
        change.stableId = UUID(uuidString: "00000000-0000-0000-0000-000000000099")!

        XCTAssertThrowsError(try WebCDLSyncLocalCaseMapper.makeLocalCase(from: change)) { error in
            XCTAssertEqual(error as? WebCDLSyncLocalCaseMapperError, .stableIdMismatch)
        }
    }
}

private func makePulledCaseChange(
    id: Int,
    status: String,
    patientId: String,
    syncVersion: Int
) -> WebCDLSyncPulledCaseChange {
    let row = CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeLocalCaseMapperDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: patientId,
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeLocalCaseMapperDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makeLocalCaseMapperDate(5) : nil,
        digitalCase: false,
        deliveryMode: "digital",
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        shipDate: makeLocalCaseMapperDate(7),
        estimatedArrivalAtCdl: makeLocalCaseMapperDate(8),
        requestedReturnDate: makeLocalCaseMapperDate(6),
        nextWalkoverDate: makeLocalCaseMapperDate(9),
        needsReview: false,
        createdAt: makeLocalCaseMapperDate(3),
        updatedAt: makeLocalCaseMapperDate(4)
    )
    let envelope = WebCDLCaseSyncEnvelope(
        row: row,
        sourceDeviceId: "web",
        syncVersion: syncVersion,
        baseSyncVersion: syncVersion - 1,
        lastSyncedAt: makeLocalCaseMapperDate(4)
    )
    return WebCDLSyncPulledCaseChange(
        stableId: envelope.sync.stableId,
        serverSyncVersion: syncVersion,
        caseRecord: envelope
    )
}

private func makeLocalCaseMapperDate(_ offset: TimeInterval) -> Date {
    // Case keys use the local calendar day. Epoch seconds can fall on December
    // 31 west of UTC, so anchor this fixture to the asserted January 1 locally.
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    let localDay = calendar.date(from: DateComponents(year: 1970, month: 1, day: 1, hour: 12))!
    return localDay.addingTimeInterval(offset)
}
