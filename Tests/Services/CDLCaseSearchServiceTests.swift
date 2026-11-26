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

    func testSearchFindsCaseByDoctorNumber() {
        let row = receiveRow("CN870254-1")
        row.doctorNumber = "DOC00987"
        let haystack = CDLCaseSearchService.searchHaystack(for: row, patientSearchText: "")
        XCTAssertTrue(haystack.contains(CDLCaseSearchService.normalizedSearchText("doc00987")))
        XCTAssertNil(row.notes)
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "DOC00987", rows: [row]).isEmpty)
    }

    func testTypedBareNumberFindsAlreadyReceivedSuffixedCaseAcrossRepeatedReturns() {
        let received = receiveRow("CN870254-1", received: true)
        let rows = [received, receiveRow("CN8702549-1", received: true)]
        var capture = ReceiveKeyboardScanCapture()
        var text = ""
        for (offset, character) in "870254".enumerated() {
            let previous = text
            text.append(character)
            _ = capture.handleTextChange(previous: previous, current: text, now: Double(offset) * 0.35)
        }
        for time in [2.0, 3.0, 4.0] {
            XCTAssertEqual(capture.handleSubmit(current: text, now: time), .typedSubmit(value: text))
            let found = CDLCaseSearchService.receiveLookupMatches(
                query: text, rows: rows.filter { $0.receivedFromCdlAt != nil }
            )
            XCTAssertEqual(found.map(\.id), [received.id])
        }
    }

    func testReceiveLookupKeepsAllSixDigitMatchesEvenWhenSuffixIsExact() {
        let first = receiveRow("CN870254-1")
        let second = receiveRow("CN870254-2")
        let longer = receiveRow("CN8702541-1")
        let rows = [first, second, longer]
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "870254", rows: rows).map(\.id), [first.id, second.id])
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "870254-1", rows: rows).map(\.id), [first.id, second.id])
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "870254-3", rows: rows).map(\.id), [first.id, second.id])
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "S0001", rows: rows).isEmpty)
        let exact = receiveRow("CN870254")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "CN 870254", rows: rows + [exact]).map(\.id), [first.id, second.id, exact.id])
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "CN-870254", rows: rows).map(\.id), [first.id, second.id])
    }

    func testSixDigitLookupDoesNotTruncateLongerNumbers() {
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

    func testReceiveSixDigitSuffixAndPrefixMatrixPreservesStoredNumbers() {
        let storedValues = ["870254", "CN870254", "CN870254-1", "870254-02", "CN 870254 – 3"]
        for stored in storedValues {
            let row = receiveRow(stored)
            for query in ["870254", "CN870254-1", "870254-9", "cn 870254 - 02", "#870254", "CN-870254"] {
                XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: query, rows: [row]).map(\.id), [row.id], "\(query) -> \(stored)")
                XCTAssertEqual(row.docCaseId, stored)
            }
        }
    }

    func testReceiveLookupPreservesLeadingZerosAndRejectsMalformedOrOtherIdentifiers() {
        let zero = receiveRow("CN001234-01")
        let wrong = receiveRow("CN123400-1")
        for query in ["001234", "CN001234-9", "001234–2"] {
            XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: query, rows: [wrong, zero]).map(\.id), [zero.id])
        }
        for query in ["1234", "0001234", "0012341", "CN001234.1", "001234-", "001234--1", "001234-1A", "DOC001234", "DH001234", "１２３４５６", ""] {
            XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: query, rows: [zero]).isEmpty, query)
        }
        XCTAssertNil(CDLCaseSearchService.receiveLookupKey(nil))
        XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: "001234", rows: [receiveRow("CN0012341-1"), receiveRow("DOC001234")]).isEmpty)
    }

    func testReceiveLookupNoticeDistinguishesReceivedClosedUnknownAndOpenSibling() {
        let received = receiveRow("CN870254", received: true)
        let closed = receiveRow("CN870255-2")
        closed.status = "completed"
        let open = receiveRow("CN870254-2")
        let rows = [received, closed]
        XCTAssertEqual(CDLCaseSearchService.receiveLookupNotice(query: "CN870254-1", rows: rows), "CN870254-1 was already received.")
        XCTAssertEqual(CDLCaseSearchService.receiveLookupNotice(query: "870255-1", rows: rows), "870255-1 is already closed.")
        XCTAssertTrue(CDLCaseSearchService.receiveLookupNotice(query: "870256-1", rows: rows).contains("isn't in your case list"))
        XCTAssertTrue(CDLCaseSearchService.receiveLookupNotice(query: "870254-1", rows: rows + [open]).contains("An open case matches"))
        XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: "870254-1", rows: (rows + [open]).filter(CDLCaseWorkflowService.isAwaitingCDLReturn)).map(\.id), [open.id])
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
