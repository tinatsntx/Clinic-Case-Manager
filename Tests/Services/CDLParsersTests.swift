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

    func testParseExtractsPatientIdFromInlinePatientNameDigits() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name (Last, JOFFRION, JOHN 1980 First)
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertEqual(result.patientId, "JOFFRION, J1980")
        XCTAssertEqual(result.patientFirstName, "JOHN")
        XCTAssertEqual(result.label, "JOFFRION J 1980")
    }

    func testParseExtractsPatientIdFromNextLinePatientNameDigits() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name (Last, First)
        JOFFRION, JOHN 1980
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertEqual(result.patientId, "JOFFRION, J1980")
        XCTAssertEqual(result.patientFirstName, "JOHN")
        XCTAssertEqual(result.label, "JOFFRION J 1980")
    }

    func testParseExtractsPatientIdFromDodLabelFallback() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name (Last, First)
        JOFFRION, JOHN
        DoD ID: 1234561980
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertEqual(result.patientId, "JOFFRION, J1980")
        XCTAssertEqual(result.label, "JOFFRION J 1980")
    }

    func testParseDoesNotCreatePlaceholderPatientIdWhenLast4IsMissing() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name (Last, First)
        JOFFRION, JOHN
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertNil(result.patientId)
        XCTAssertEqual(result.patientLastName, "JOFFRION")
        XCTAssertEqual(result.patientFirstName, "JOHN")
        XCTAssertNil(result.label)
        XCTAssertEqual(result.needsReview, true)
    }

    func testParseExtractsInlinePatientNameWithMiddleNameWithoutLast4() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name (Last, KENDALL, BRYAN MANNING First)
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertNil(result.patientId)
        XCTAssertEqual(result.patientLastName, "KENDALL")
        XCTAssertEqual(result.patientFirstName, "BRYAN MANNING")
        XCTAssertNil(result.label)
    }

    func testParseDoesNotTreatPatientNameLabelAsPatientName() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        Patient's Name Last, K????
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertNil(result.patientId)
        XCTAssertNil(result.patientLastName)
        XCTAssertNil(result.patientFirstName)
        XCTAssertNil(result.label)
    }

    func testParseDoesNotCreateUnknownPatientIdFromUnpairedLast4() {
        let result = CDLFreeTextParser.parse(text: """
        RX Workticket
        DoD ID: 1234561980
        Doctor: Dr Tran
        Product: Zirconia Crown
        Requested Return: 04/10/2026
        Case #: CN889906-1
        """)

        XCTAssertNil(result.patientId)
        XCTAssertNil(result.label)
        XCTAssertEqual(result.needsReview, true)
    }
}
