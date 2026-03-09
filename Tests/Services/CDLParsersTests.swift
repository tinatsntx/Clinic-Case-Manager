import XCTest
@testable import ClinicCaseManagerAgent

final class CDLParsersTests: XCTestCase {
    func testParseBlocksDraftWorkticket() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        DRAFT
        Patient's Name (Last, First)
        SMITH, JOHN
        Doctor: Dr Smith
        Product: Zirconia Crown
        Requested Return: 03/20/2026
        Case #: CN870254-1
        """)

        XCTAssertEqual(
            result.blockingIssue,
            "RX is marked DRAFT. Do not enter this case until the doctor submits it online."
        )
        XCTAssertEqual(result.needsReview, true)
    }

    func testParseDoesNotBlockSubmittedWorkticketWithoutDraftMarker() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name (Last, First)
        SMITH, JOHN
        Doctor: Dr Smith
        Product: Zirconia Crown
        Requested Return: 03/20/2026
        Case #: CN870254-1
        """)

        XCTAssertNil(result.blockingIssue)
    }
}
