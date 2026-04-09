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
}
