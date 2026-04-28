import XCTest
@testable import ClinicCaseManagerAgent

final class PatientIdentityEvidenceServiceTests: XCTestCase {
    func testAcceptsCanonicalPatientIDWhenNameInitialAndLast4AreVisible() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name SMITH JOHN
        SSN 1234
        """

        XCTAssertEqual(
            PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                from: "SMITH, J1234",
                evidenceText: ocrText
            ),
            "SMITH, J1234"
        )
    }

    func testRejectsPatientIDWhenLast4IsNotVisibleInEvidence() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name SMITH JOHN
        SSN 1234
        """

        XCTAssertNil(
            PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                from: "SMITH, J9999",
                evidenceText: ocrText
            )
        )
    }

    func testAcceptsCompactVisiblePatientID() {
        XCTAssertEqual(
            PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                from: "SMITH, J1234",
                evidenceText: "Patient: SMITH J1234"
            ),
            "SMITH, J1234"
        )
    }

    func testRejectsPlaceholderPatientID() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name SMITH JOHN
        SSN 1234
        """

        XCTAssertNil(
            PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                from: "SMITH, J????",
                evidenceText: ocrText
            )
        )
    }

    func testRecoversMaskedInitialOnlyWhenEvidenceSupportsTheCanonicalID() {
        let fallback = PatientIdentityHint(lastName: "SMITH", firstInitial: "J", last4: nil)
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name SMITH JOHN
        Last 4 1234
        """

        XCTAssertEqual(
            PatientIdentityEvidenceService.evidenceBackedCanonicalPatientID(
                from: "SMITH, ?1234",
                evidenceText: ocrText,
                fallback: fallback
            ),
            "SMITH, J1234"
        )
    }
}
