import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseSearchServiceTests: XCTestCase {
    private func receiveRow(_ number: String, received: Bool = false) -> CDLCaseLog {
        let row = CDLCaseLog(
            date: .now, direction: "Outgoing", status: received ? "completed" : "at-CDL",
            provider: "Synthetic Provider", patientId: "SYNTHETIC, S0001",
            caseType: "Crown", docCaseId: number
        )
        if received { row.receivedFromCdlAt = .now }
        return row
    }

    func testTypedBareNumberFindsAlreadyReceivedSuffixedCaseAcrossRepeatedReturns() {
        let received = receiveRow("CN870254-1", received: true)
        let rows = [received, receiveRow("CN8702549-1", received: true)]
        var capture = ReceiveKeyboardScanCapture()
        _ = capture.handleTextChange(previous: "", current: "870254", now: 0, typedLookupSelection: true)
        for time in [1.0, 2.0, 4.0] {
            XCTAssertEqual(capture.handleSubmit(current: "870254", now: time), .typedSubmit(value: "870254"))
            let found = CDLCaseSearchService.receiveLookupMatches(
                query: "870254", rows: rows.filter { $0.receivedFromCdlAt != nil }
            )
            XCTAssertEqual(found.map(\.id), [received.id])
        }
    }

    func testReceiveLookupPreservesAmbiguousSuffixesAndExactSelection() {
        let first = receiveRow("CN870254-1")
        let second = receiveRow("CN870254-2")
        let longer = receiveRow("CN8702541-1")
        let rows = [first, second, longer]
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "870254", rows: rows).map(\.id), [first.id, second.id])
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "870254-1", rows: rows).map(\.id), [first.id])
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "870254-3", rows: rows).isEmpty)
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "S0001", rows: rows).isEmpty)
        let exact = receiveRow("CN870254")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "CN 870254", rows: rows + [exact]).map(\.id), [exact.id])
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "CN-870254", rows: rows).map(\.id), [first.id, second.id])
    }

    func testExplicitSuffixNeverFallsBackToALongerFamilyOrBareNumber() {
        let unrelated = [receiveRow("CN8702541-2"), receiveRow("CN8702541")]
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "870254-1", rows: unrelated).isEmpty)
        let intended = receiveRow("CN870254-1")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(
            query: "870254-1", rows: unrelated + [intended]
        ).map(\.id), [intended.id])
        let longerFamily = receiveRow("CN8702541-2")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(
            query: "8702541", rows: [intended, longerFamily]
        ).map(\.id), [longerFamily.id])
    }

    func testOpenSiblingRemainsSelectableWhenAnotherSuffixWasReceived() {
        let received = receiveRow("CN870254-1", received: true)
        let open = receiveRow("CN870254-2")
        let rows = [received, open]
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(
            query: "870254", rows: rows.filter { $0.receivedFromCdlAt == nil }
        ).map(\.id), [open.id])
    }

    func testLabeledSuffixAndCameraStoredPayloadFindSameSoleBase() {
        let base = receiveRow("123456")
        let longer = receiveRow("CN1234567-1")
        let rows = [base, longer]
        let reading = ReceiveCameraScanSelector.reading(
            from: ["CN123456-1"],
            index: ReceiveKnownCaseIndex(knownCaseNumbers: rows.compactMap(\.docCaseId))
        )
        XCTAssertEqual(reading.candidates.map(\.value), ["123456"])
        for query in ["CN123456-1", "123456"] + reading.candidates.map(\.value) {
            let found = CDLCaseSearchService.receiveLookupMatches(query: query, rows: rows, familyContext: rows)
            XCTAssertEqual(found.map(\.id), [base.id])
        }
        // Looking up the case only selects it; existing receive gates own mutation.
        XCTAssertNil(base.receivedFromCdlAt)
        XCTAssertEqual(base.status, "at-CDL")
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "123456-1", rows: rows).isEmpty)
    }

    func testReverseReceiveLookupPreservesExactPrecedenceAndAmbiguity() {
        let base = receiveRow("CN123456")
        let exact = receiveRow("CN123456-1")
        let sibling = receiveRow("CN123456-2")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(
            query: "CN123456-1", rows: [base, exact, sibling]
        ).map(\.id), [exact.id])
        for rows in [[base, sibling], [base, receiveRow("123456")], [base, receiveRow("CN123_456")], [sibling]] {
            XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "CN123456-1", rows: rows).isEmpty)
        }
        let duplicateExact = receiveRow("123456-1")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(
            query: "CN123456-1", rows: [base, exact, duplicateExact]
        ).map(\.id), [exact.id, duplicateExact.id])
    }

    func testNonOpenExactOrFamilyMemberBlocksReverseReceiveFallback() {
        let base = receiveRow("123456")
        let exactReceived = receiveRow("CN123456-1", received: true)
        let exactClosed = receiveRow("CN123456-1")
        exactClosed.status = "completed"
        for blocker in [
            exactReceived, exactClosed, receiveRow("CN123456-2", received: true),
            receiveRow("CN123456", received: true), receiveRow("CN123_456", received: true),
            receiveRow("CN_123456", received: true), receiveRow("CN123_456-1", received: true)
        ] {
            XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(
                query: "CN123456-1", rows: [base], familyContext: [base, blocker]
            ).isEmpty)
        }
        let openSuffix = receiveRow("CN123456-2")
        let receivedBase = receiveRow("CN123456", received: true)
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(
            query: "CN123456", rows: [openSuffix], familyContext: [receivedBase, openSuffix]
        ).isEmpty)
    }

    func testReverseReceiveLookupDoesNotBroadenGeneralSearchOrMalformedInput() {
        let base = receiveRow("CN123456")
        XCTAssertFalse(CDLCaseSearchService.caseNumberMatches(query: "CN123456-1", docCaseId: base.docCaseId))
        for raw in ["CN1234567-1", "CN123456-1.2", "CN123456-1O", "CN123456-1-2", "DH123456-1"] {
            XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: raw, rows: [base]).isEmpty, raw)
        }
    }

    func testSearchHaystackIncludesRawCaseTextForPatientLookup() {
        let row = CDLCaseLog(
            date: .now,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Phu Tran",
            patientId: "",
            caseType: "Crown",
            docCaseId: "CN889906-1",
            rxInstructionsRaw: "Patient's Name (Last, JOFFRION, John)\nID **1980"
        )

        let haystack = CDLCaseSearchService.searchHaystack(for: row, patientSearchText: "")

        XCTAssertTrue(haystack.contains("joffrion"))
        XCTAssertTrue(haystack.contains("cn889906 1"))
    }

    func testNormalizedSearchTextIgnoresPunctuationAndCase() {
        XCTAssertEqual(
            CDLCaseSearchService.normalizedSearchText("CN889906-1 / JOFFRION"),
            "cn889906 1 joffrion"
        )
    }

    func testCaseNumberSearchKeyMakesCNPrefixOptional() {
        XCTAssertEqual(CDLCaseSearchService.caseNumberSearchKey("12345"), "CN12345")
        XCTAssertEqual(CDLCaseSearchService.caseNumberSearchKey("CN12345"), "CN12345")
        XCTAssertEqual(CDLCaseSearchService.caseNumberSearchKey("cn 12345"), "CN12345")
        XCTAssertEqual(CDLCaseSearchService.caseNumberSearchKey("CN-12345"), "CN12345")
        XCTAssertEqual(CDLCaseSearchService.caseNumberSearchKey(" #12345 "), "CN12345")
        XCTAssertEqual(CDLCaseSearchService.caseNumberSearchKey("870254-1"), "CN8702541")
    }

    func testCaseNumberSearchKeyRejectsNonCaseQueries() {
        XCTAssertNil(CDLCaseSearchService.caseNumberSearchKey(""))
        XCTAssertNil(CDLCaseSearchService.caseNumberSearchKey("12"))
        XCTAssertNil(CDLCaseSearchService.caseNumberSearchKey("CN"))
        XCTAssertNil(CDLCaseSearchService.caseNumberSearchKey("JOFFRION"))
        XCTAssertNil(CDLCaseSearchService.caseNumberSearchKey("DOC12345"))
        XCTAssertNil(CDLCaseSearchService.caseNumberSearchKey("12345 crown"))
    }

    func testAllCaseNumberSpellingsMatchTheSameCase() {
        let docCaseId = "CN12345-1"
        for query in ["12345", "CN12345", "cn 12345", "CN-12345", "cn12345-1", "12345 1"] {
            XCTAssertTrue(
                CDLCaseSearchService.caseNumberMatches(query: query, docCaseId: docCaseId),
                "expected \(query) to match \(docCaseId)"
            )
        }
    }

    func testCaseNumberMatchDoesNotCrossCases() {
        XCTAssertFalse(CDLCaseSearchService.caseNumberMatches(query: "12345", docCaseId: "CN54321-1"))
        XCTAssertFalse(CDLCaseSearchService.caseNumberMatches(query: "CN12345-2", docCaseId: "CN12345-1"))
        XCTAssertFalse(CDLCaseSearchService.caseNumberMatches(query: "12345", docCaseId: nil))
        XCTAssertFalse(CDLCaseSearchService.caseNumberMatches(query: "12345", docCaseId: "SYN-12345"))
    }

    func testSpacedCNQueryDidNotMatchHaystackBeforeNormalization() {
        // Documents the original gap: "cn 12345" is not a substring of "cn12345 1".
        let row = CDLCaseLog(
            date: .now,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0001",
            caseType: "Crown",
            docCaseId: "CN12345-1"
        )
        let haystack = CDLCaseSearchService.searchHaystack(for: row, patientSearchText: "")
        XCTAssertFalse(haystack.contains(CDLCaseSearchService.normalizedSearchText("cn 12345")))
        XCTAssertTrue(CDLCaseSearchService.caseNumberMatches(query: "cn 12345", docCaseId: row.docCaseId))
    }

    func testReceiveCaseNumberBodyMatchesTheOldPattern() {
        let pattern = #"^[0-9]{3,}(?:-[0-9]+)?$"#
        let samples = [
            "123", "12", "870254", "870254-1", "870254-12", "870254-", "-1", "870254--1",
            "870254-1-2", "87A254", "870254-1A", "", "١٢٣٤", "870254-١", "0000", "000-0"
        ]
        for sample in samples {
            XCTAssertEqual(
                CDLCaseSearchService.isReceiveCaseNumberBody(sample),
                sample.range(of: pattern, options: .regularExpression) != nil,
                sample
            )
        }
    }
}
