import XCTest
@testable import ClinicCaseManagerAgent

final class CDLParsersTests: XCTestCase {
    func testWrappedPrescriptionNameWinsOverEarlierPatientAndEnclosuresRows() {
        let result = CDLFreeTextParser.parse(text: """
        Dental Laboratory Prescription Form
        CN123456-1
        DOC00123
        Doctor
        Avery Nolan
        Patient
        Enclosures:
        2 Digital STL File, 3 Photos
        ****** 2468
        Ship Date
        2026-09-17
        Patient’s Name (Last,
        First)
        MORGAN,ELLIS
        Dental Eligibility
        Class IV
        """)
        XCTAssertEqual(result.patientLastName, "MORGAN")
        XCTAssertEqual(result.patientFirstName, "ELLIS")
        XCTAssertNil(result.patientId, "An unpaired identifier must not be guessed from flattened text")
        XCTAssertEqual(result.docCaseId, "CN123456-1")
        XCTAssertEqual(result.doctorNumber, "DOC00123")
    }

    func testWrappedLabelAndNameOnSameLine() {
        let result = CDLFreeTextParser.parse(text: "Patient ****** 2468\nPatient’s Name (Last, MORGAN,ELLIS\nFirst)")
        XCTAssertEqual(result.patientId, "MORGAN, E2468")
    }

    func testEnclosuresAndAddressesNeverBecomePatientNames() {
        for candidate in ["2 Digital STL File, 3 Photos", "Digital STL File, Photos", "STL File, Photos", "Dallas, TX"] {
            let result = CDLFreeTextParser.parse(text: "Patient\nEnclosures:\n\(candidate)\nPatient's Name (Last, First)\nProduct: Crown")
            XCTAssertNil(result.patientLastName, candidate)
            XCTAssertNil(CDLPatientIdentityReviewService.localHint(from: result), candidate)
        }
    }

    func testGenericPatientRowCannotSkipAnIdentifierAndUseNearbyCommaText() {
        let result = CDLFreeTextParser.parse(text: "Patient\n******2468\n2 Digital STL File, 3 Photos")
        XCTAssertNil(result.patientLastName)
        XCTAssertNil(result.patientId)
    }

    func testConflictingExplicitPatientNamesRequireReview() {
        let result = CDLFreeTextParser.parse(text: "Patient: ****2468\nPatient Name: MORGAN,ELLIS\nPatient Name: NOLAN,AVERY")
        XCTAssertTrue(result.patientNameConflict)
        XCTAssertNil(result.patientId)
        XCTAssertNil(result.patientLastName)
    }

    func testSpacedPatientMasksAndLabeledIdentifiers() {
        for row in ["Patient ****** 2468", "Patient\n* * * * * * 2468", "Patient: X X X X 2468", "DoD ID: 1234562468", "SSN: 123452468"] {
            let result = CDLFreeTextParser.parse(text: "\(row)\nPatient Name: MORGAN, ELLIS")
            XCTAssertEqual(result.patientId, "MORGAN, E2468", row)
        }
    }

    func testPhoneAndConflictingPatientNumbersDoNotSupplyLastFour() {
        for row in ["Phone: 2145552468", "2145552468", "DOC02468", "Patient ****2468\nPatient ****1357"] {
            let result = CDLFreeTextParser.parse(text: "\(row)\nPatient Name: MORGAN,ELLIS")
            XCTAssertNil(result.patientId, row)
            XCTAssertNil(result.patientLast4, row)
        }
    }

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
