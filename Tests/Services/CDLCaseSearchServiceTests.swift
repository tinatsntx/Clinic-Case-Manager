import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseSearchServiceTests: XCTestCase {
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
}
