import XCTest
@testable import ClinicCaseManagerAgent

final class LabCaseCardScanServiceTests: XCTestCase {
    func testPatientResolutionMatchesExistingPatientFromCaseCardOCR() {
        let patient = Patient(firstName: "J", lastName: "SMITH", last4: "1234")
        let ocrText = """
        CASE CARD
        PATIENT: SMITH, J1234
        """

        let resolution = LabCaseCardScanService.patientResolution(from: ocrText, patients: [patient])

        XCTAssertEqual(resolution?.patientRecordID, patient.id)
        XCTAssertEqual(resolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(resolution?.matchedExistingPatient, true)
    }

    func testPatientResolutionFallsBackToDisplayKeyWhenPatientIsUnknown() {
        let ocrText = """
        UPPER POUR UP
        JONES B 5678
        """

        let resolution = LabCaseCardScanService.patientResolution(from: ocrText, patients: [])

        XCTAssertEqual(resolution?.patientRecordID, nil)
        XCTAssertEqual(resolution?.patientDisplayKey, "JONES B 5678")
        XCTAssertEqual(resolution?.canonicalPatientID, "JONES, B5678")
        XCTAssertEqual(resolution?.matchedExistingPatient, false)
    }

    func testPatientResolutionHandlesCompactCDLStylePatientID() {
        let patient = Patient(firstName: "J", lastName: "SMITH", last4: "1234")

        let resolution = LabCaseCardScanService.patientResolution(from: "SMITH J1234", patients: [patient])

        XCTAssertNotNil(resolution)
        XCTAssertEqual(resolution?.patientRecordID, patient.id)
        XCTAssertEqual(resolution.map { LabCaseCardScanService.preferredPatientFieldValue(from: $0) }, "SMITH, J1234")
    }

    func testScanResultMatchesExistingPatientFromFullNameFallback() {
        let patient = Patient(firstName: "John", lastName: "Smith", last4: "1234")
        let ocrText = """
        CASE CARD
        Patient: John Smith
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [patient],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(result.patientResolution?.matchedExistingPatient, true)
    }

    func testScanResultMatchesExistingPatientWhenFirstInitialIsMisreadButLast4IsCorrect() {
        let patient = Patient(firstName: "Riley", lastName: "Smith", last4: "1234")
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient: SMITH, I1234
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [patient],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SMITH, R1234")
        XCTAssertTrue(result.patientResolution?.matchedExistingPatient == true)
    }

    func testScanResultSelectsKnownDoctorWhenDoctorIsRecognized() {
        let ocrText = """
        CASE CARD
        Doctor: Dr Smith
        Patient: SMITH, J1234
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Alice Smith", "Dr Bob Jones"]
        )

        XCTAssertEqual(result.doctorName, "Dr Alice Smith")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultUsesPaperworkParserFallbackForSeparatedDodDigits() {
        let ocrText = """
        RX Workticket
        Patient's Name (Last, First)
        JOFFRION, JOHN
        DoD ID: 1234561980
        Doctor: Dr Tran
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Van Tran"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "JOFFRION, J1980")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "JOFFRION J 1980")
        XCTAssertEqual(result.doctorName, "Dr Van Tran")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultUsesPaperworkParserFallbackForInlinePatientNameDigits() {
        let ocrText = """
        RX Workticket
        Patient's Name (Last, JOFFRION, JOHN 1980 First)
        Doctor: Dr Tran
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "JOFFRION, J1980")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "JOFFRION J 1980")
        XCTAssertEqual(result.doctorName, "Dr Tran")
    }

    func testScanResultMatchesKnownDoctorFromDentistInitialsInEmbeddedField() {
        let ocrText = """
        DENTAL LABORATORY CARD Patient Name SSN Dentist BV
        Patient: SMITH, J1234
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Bhavani Venkatachalam", "Dr Bob Jones"]
        )

        XCTAssertEqual(result.doctorName, "Dr Bhavani Venkatachalam")
        XCTAssertTrue(result.matchedKnownDoctor)
    }
}
