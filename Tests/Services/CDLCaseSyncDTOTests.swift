import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseSyncDTOTests: XCTestCase {
    func testMapsCoreCDLCaseFieldsForReadOnlySyncProjection() throws {
        let row = makeCompleteSyntheticCase()

        let dto = CDLCaseSyncDTO(row: row)

        XCTAssertEqual(dto.contractVersion, 1)
        XCTAssertEqual(dto.recordType, "cdlCaseLog")
        XCTAssertEqual(dto.sync.stableId, row.id)
        XCTAssertEqual(dto.sync.createdAt, row.createdAt)
        XCTAssertEqual(dto.sync.updatedAt, row.updatedAt)
        XCTAssertEqual(dto.sync.updateSource, "iphone")
        XCTAssertEqual(dto.sync.sourceDeviceId, "synthetic-device-id")
        XCTAssertEqual(dto.sync.syncVersion, 1)
        XCTAssertEqual(dto.sync.baseSyncVersion, 0)

        XCTAssertEqual(dto.record.id, row.id)
        XCTAssertEqual(dto.record.caseDate, row.date)
        XCTAssertEqual(dto.record.direction, "Outgoing")
        XCTAssertEqual(dto.record.status, "at-CDL")
        XCTAssertEqual(dto.record.providerName, "Synthetic Provider")
        XCTAssertEqual(dto.record.patientIdentifier, "SYNTHETIC, S0000")
        XCTAssertEqual(dto.record.caseType, "Crown")
        XCTAssertEqual(dto.record.priority, "routine")
        XCTAssertEqual(dto.record.labName, "Synthetic Lab")
        XCTAssertEqual(dto.record.doctorCaseId, "SYN-CASE-001")
        XCTAssertEqual(dto.record.digitalCase, false)
        XCTAssertEqual(dto.record.deliveryMode, "walk-over")
        XCTAssertEqual(dto.record.product, "Synthetic Product")
        XCTAssertEqual(dto.record.tooth, "12")
        XCTAssertEqual(dto.record.shade, "A1")
        XCTAssertEqual(dto.record.shipDate, makeDate(2026, 5, 26, 12, 0))
        XCTAssertEqual(dto.record.estimatedArrivalAtCdl, makeDate(2026, 5, 27, 9, 0))
        XCTAssertEqual(dto.record.requestedReturnDate, makeDate(2026, 5, 30, 14, 0))
        XCTAssertEqual(dto.record.nextWalkoverDate, makeDate(2026, 5, 29, 13, 0))
        XCTAssertEqual(dto.record.sentToCdlAt, makeDate(2026, 5, 26, 9, 30))
        XCTAssertEqual(dto.record.receivedFromCdlAt, makeDate(2026, 5, 28, 10, 15))
        XCTAssertEqual(dto.record.completedAt, makeDate(2026, 5, 28, 11, 45))
        XCTAssertNil(dto.record.cdlPartialReturnRecords)
        XCTAssertFalse(dto.record.needsReview)
    }

    func testHandlesOptionalNilFieldsAndDefaultsLabNameSafely() throws {
        let row = CDLCaseLog(
            id: UUID(uuidString: "00000000-0000-0000-0000-000000000123")!,
            date: makeDate(2026, 5, 26, 8, 0),
            direction: "Incoming",
            status: "rework",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Bridge",
            priority: "routine",
            sentToCdlAt: nil,
            receivedFromCdlAt: nil,
            completedAt: nil,
            notes: nil,
            label: nil,
            labName: nil,
            docCaseId: nil,
            product: nil,
            tooth: nil,
            shade: nil,
            requestedReturnDate: nil,
            rxInstructionsRaw: nil,
            chartingNotesRaw: nil,
            attachments: nil,
            createdAt: makeDate(2026, 5, 26, 8, 1),
            updatedAt: makeDate(2026, 5, 26, 8, 2)
        )

        let dto = CDLCaseSyncDTO(row: row)
        let json = try encodedJSONString(dto)

        XCTAssertEqual(dto.record.labName, "CDL")
        XCTAssertNil(dto.record.doctorCaseId)
        XCTAssertNil(dto.record.digitalCase)
        XCTAssertNil(dto.record.deliveryMode)
        XCTAssertNil(dto.record.product)
        XCTAssertNil(dto.record.tooth)
        XCTAssertNil(dto.record.shade)
        XCTAssertNil(dto.record.shipDate)
        XCTAssertNil(dto.record.estimatedArrivalAtCdl)
        XCTAssertNil(dto.record.requestedReturnDate)
        XCTAssertNil(dto.record.nextWalkoverDate)
        XCTAssertNil(dto.record.sentToCdlAt)
        XCTAssertNil(dto.record.receivedFromCdlAt)
        XCTAssertNil(dto.record.completedAt)
        XCTAssertNil(dto.record.cdlLastStatusRequestSentAt)
        XCTAssertNil(dto.record.cdlFollowUpResponseSummary)
        XCTAssertNil(dto.record.cdlPromisedReturnDate)
        XCTAssertNil(dto.record.cdlFollowUpAfterDate)
        XCTAssertNil(dto.record.cdlFollowUpRecordedAt)
        XCTAssertNil(dto.record.cdlPartialReturnRecords)
        XCTAssertTrue(json.contains("\"doctorCaseId\":null"))
        XCTAssertTrue(json.contains("\"digitalCase\":null"))
        XCTAssertTrue(json.contains("\"deliveryMode\":null"))
        XCTAssertTrue(json.contains("\"shipDate\":null"))
        XCTAssertTrue(json.contains("\"estimatedArrivalAtCdl\":null"))
        XCTAssertTrue(json.contains("\"requestedReturnDate\":null"))
        XCTAssertTrue(json.contains("\"nextWalkoverDate\":null"))
        XCTAssertTrue(json.contains("\"cdlLastStatusRequestSentAt\":null"))
        XCTAssertTrue(json.contains("\"cdlFollowUpResponseSummary\":null"))
        XCTAssertTrue(json.contains("\"cdlPromisedReturnDate\":null"))
        XCTAssertTrue(json.contains("\"cdlFollowUpAfterDate\":null"))
        XCTAssertTrue(json.contains("\"cdlFollowUpRecordedAt\":null"))
        XCTAssertTrue(json.contains("\"cdlPartialReturnRecords\":null"))
        XCTAssertTrue(json.contains("\"deletedAt\":null"))
        XCTAssertTrue(json.contains("\"conflict\":null"))
    }

    func testReadOnlyProjectionExcludesAttachmentsNotesAndRawOCRFields() throws {
        let row = makeCompleteSyntheticCase(
            notes: "Synthetic note that stays out of read-only sync DTO.",
            rxInstructionsRaw: "Synthetic OCR text that stays local.",
            chartingNotesRaw: "Synthetic charting text that stays local.",
            attachments: ["synthetic-case-photo.jpg"],
            handoffNote: "Synthetic handoff note that stays local.",
            handoffProofAttachments: ["synthetic-proof-photo.jpg"],
            cdlFollowUpResponseSummary: "Synthetic CDL response that syncs safely.",
            cdlPromisedReturnDate: makeDate(2026, 6, 2, 9, 0),
            cdlFollowUpAfterDate: makeDate(2026, 6, 3, 9, 0),
            cdlFollowUpRecordedAt: makeDate(2026, 6, 1, 15, 0),
            cdlLastStatusRequestSentAt: makeDate(2026, 6, 1, 10, 0)
        )

        let dto = CDLCaseSyncDTO(row: row)
        let json = try encodedJSONString(dto)

        XCTAssertFalse(json.contains("attachments"))
        XCTAssertFalse(json.contains("handoffProofAttachments"))
        XCTAssertFalse(json.contains("synthetic-case-photo.jpg"))
        XCTAssertFalse(json.contains("synthetic-proof-photo.jpg"))
        XCTAssertFalse(json.contains("notes"))
        XCTAssertFalse(json.contains("rxInstructionsRaw"))
        XCTAssertFalse(json.contains("chartingNotesRaw"))
        XCTAssertFalse(json.contains("handoffNote"))
        XCTAssertTrue(json.contains("cdlFollowUpResponseSummary"))
        XCTAssertTrue(json.contains("Synthetic CDL response that syncs safely."))
        XCTAssertTrue(json.contains("cdlPromisedReturnDate"))
        XCTAssertTrue(json.contains("cdlFollowUpAfterDate"))
        XCTAssertTrue(json.contains("cdlFollowUpRecordedAt"))
        XCTAssertTrue(json.contains("cdlLastStatusRequestSentAt"))
        XCTAssertFalse(json.contains("U3ludGhldGlj"))
    }

    func testFixtureUsesSyntheticIdentifierAndContainsNoEndpointOrCredential() throws {
        let dto = CDLCaseSyncDTO(row: makeCompleteSyntheticCase())
        let json = try encodedJSONString(dto)
        let disallowedFragments = [
            "http" + "://",
            "OPENAI" + "_API_KEY",
            "AI_PROXY" + "_BEARER_TOKEN",
            "Bearer" + " ",
            "sk" + "-",
            "postgres" + "://"
        ]

        XCTAssertEqual(dto.record.patientIdentifier, "SYNTHETIC, S0000")
        for fragment in disallowedFragments {
            XCTAssertFalse(json.contains(fragment))
        }
    }

    func testStableJSONEncodingRoundTripsForFutureBackendTests() throws {
        let dto = CDLCaseSyncDTO(
            row: makeCompleteSyntheticCase(),
            lastSyncedAt: makeDate(2026, 5, 28, 12, 0)
        )

        let first = try CDLCaseSyncDTO.stableJSONData(for: dto)
        let second = try CDLCaseSyncDTO.stableJSONData(for: dto)
        let decoded = try JSONDecoder.iso8601Sync.decode(CDLCaseSyncDTO.self, from: first)
        let json = String(data: first, encoding: .utf8) ?? ""

        XCTAssertEqual(first, second)
        XCTAssertEqual(decoded, dto)
        XCTAssertTrue(json.contains("\"contractVersion\":1"))
        XCTAssertTrue(json.contains("\"recordType\":\"cdlCaseLog\""))
        XCTAssertTrue(json.contains("\"stableId\":\"00000000-0000-0000-0000-000000000001\""))
        XCTAssertTrue(json.contains("\"patientIdentifier\":\"SYNTHETIC, S0000\""))
    }

    private func makeCompleteSyntheticCase(
        notes: String? = nil,
        rxInstructionsRaw: String? = nil,
        chartingNotesRaw: String? = nil,
        attachments: [String]? = nil,
        handoffNote: String? = nil,
        handoffProofAttachments: [String]? = nil,
        cdlFollowUpResponseSummary: String? = nil,
        cdlPromisedReturnDate: Date? = nil,
        cdlFollowUpAfterDate: Date? = nil,
        cdlFollowUpRecordedAt: Date? = nil,
        cdlLastStatusRequestSentAt: Date? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            id: UUID(uuidString: "00000000-0000-0000-0000-000000000001")!,
            date: makeDate(2026, 5, 26, 8, 0),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            priority: "routine",
            sentToCdlAt: makeDate(2026, 5, 26, 9, 30),
            receivedFromCdlAt: makeDate(2026, 5, 28, 10, 15),
            completedAt: makeDate(2026, 5, 28, 11, 45),
            notes: notes,
            label: "SYNTHETIC S 0000",
            digitalCase: false,
            deliveryMode: "walk-over",
            labName: "Synthetic Lab",
            docCaseId: "SYN-CASE-001",
            product: "Synthetic Product",
            tooth: "12",
            shade: "A1",
            shipDate: makeDate(2026, 5, 26, 12, 0),
            estimatedArrivalAtCdl: makeDate(2026, 5, 27, 9, 0),
            requestedReturnDate: makeDate(2026, 5, 30, 14, 0),
            nextWalkoverDate: makeDate(2026, 5, 29, 13, 0),
            cdlLastStatusRequestSentAt: cdlLastStatusRequestSentAt,
            cdlFollowUpResponseSummary: cdlFollowUpResponseSummary,
            cdlPromisedReturnDate: cdlPromisedReturnDate,
            cdlFollowUpAfterDate: cdlFollowUpAfterDate,
            cdlFollowUpRecordedAt: cdlFollowUpRecordedAt,
            rxInstructionsRaw: rxInstructionsRaw,
            chartingNotesRaw: chartingNotesRaw,
            needsReview: false,
            attachments: attachments,
            handoffBatchCode: "SYN-BATCH-001",
            handoffDeliveredAt: makeDate(2026, 5, 26, 13, 0),
            handoffDeliveredTo: "Synthetic Recipient",
            handoffBoxCount: 1,
            handoffNote: handoffNote,
            handoffProofAttachments: handoffProofAttachments,
            createdAt: makeDate(2026, 5, 26, 8, 1),
            updatedAt: makeDate(2026, 5, 28, 11, 50)
        )
    }

    private func encodedJSONString(_ dto: CDLCaseSyncDTO) throws -> String {
        let data = try CDLCaseSyncDTO.stableJSONData(for: dto)
        return String(data: data, encoding: .utf8) ?? ""
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute)) ?? Date()
    }
}

private extension JSONDecoder {
    static var iso8601Sync: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }
}
