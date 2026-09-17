import XCTest
@testable import ClinicCaseManagerAgent

final class PatientIdentityEvidenceServiceTests: XCTestCase {
    func testSurnameFragmentInsideProcedureIsNotPatientEvidence() {
        XCTAssertFalse(PatientIdentityEvidenceService.hasVisibleEvidence(
            for: "RD, I2468", in: "Nightguard Instructions\nPatient 2468", requireInitialEvidence: false
        ))
        XCTAssertFalse(PatientIdentityEvidenceService.hasVisibleEvidence(
            for: "TEN, N2468", in: "Patient Name TENNYSON N\nSSN 2468", requireInitialEvidence: false
        ))
    }

    func testAcceptsAIConfirmedIdentityWhenNameAndLastFourAgree() {
        let hint = PatientIdentityHint(lastName: "HAMPTON", firstInitial: "R", last4: "3345")
        let metadata = AIExtractionFieldMetadata(source: .ai, confidence: 0.94)

        XCTAssertEqual(
            PatientIdentityEvidenceService.aiConfirmedCanonicalPatientID(
                from: "HAMPTON, R3345",
                patientIdentityHint: hint,
                metadata: metadata,
                minimumConfidence: 0.90
            ),
            "HAMPTON, R3345"
        )
    }

    func testRejectsAIIdentityWhenHintDisagreesOrConfidenceIsLow() {
        let mismatchedHint = PatientIdentityHint(lastName: "HAMPTON", firstInitial: "L", last4: "3345")

        XCTAssertNil(
            PatientIdentityEvidenceService.aiConfirmedCanonicalPatientID(
                from: "HAMPTON, R3345",
                patientIdentityHint: mismatchedHint,
                metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.99)
            )
        )
        XCTAssertNil(
            PatientIdentityEvidenceService.aiConfirmedCanonicalPatientID(
                from: "HAMPTON, R3345",
                patientIdentityHint: PatientIdentityHint(lastName: "HAMPTON", firstInitial: "R", last4: "3345"),
                metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.89),
                minimumConfidence: 0.90
            )
        )
    }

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
