import CoreGraphics
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCardSemanticResolverTests: XCTestCase {
    func testMccCombsCardKeepsCategoryAndDentistOutOfPatientIdentity() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "MC COMBS RICHARD LYNN"),
                evidence(.patientIdentifier, "5446"),
                evidence(.category, "131950907"),
                evidence(.dentist, "TRAN")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "MCCOMBS, R5446")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "MCCOMBS R 5446")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
        XCTAssertNotEqual(result.patientResolution?.patientDisplayKey, "TRAN")
        XCTAssertNotEqual(result.patientResolution?.canonicalPatientID, "MCCOMBS, R0907")
    }

    func testStoneCardUsesLongPatientIdentifierSuffixAndNaikDentistAlias() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "STONE DONALD"),
                evidence(.patientIdentifier, "1411981431"),
                evidence(.dentist, "NAIK")
            ],
            patients: [],
            knownDoctors: ["Preeti Naik"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "STONE, D1431")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "STONE D 1431")
        XCTAssertEqual(result.doctorName, "Preeti Naik")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testDentistAloneDoesNotCreatePatient() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [evidence(.dentist, "TRAN")],
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testCategoryOnlyLongNumberDoesNotCreatePatientIdentifier() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [evidence(.category, "131950907")],
            patients: [],
            knownDoctors: []
        )

        XCTAssertNil(result.patientResolution)
    }

    func testShortFragmentPatientNameFailsClosedWithoutStoredMatch() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "PE T"),
                evidence(.patientIdentifier, "4408"),
                evidence(.dentist, "TRAN")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
    }

    func testExistingPatientMatchUsesStoredInitialWhenOcrInitialIsMisread() {
        let patient = Patient(firstName: "Riley", lastName: "Smith", last4: "1234")
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "SMITH I"),
                evidence(.patientIdentifier, "1234")
            ],
            patients: [patient],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SMITH, R1234")
        XCTAssertTrue(result.patientResolution?.matchedExistingPatient == true)
    }

    func testVisibleLast4ConflictDoesNotSubstituteStoredPatientIdentifier() {
        let patient = Patient(firstName: "Riley", lastName: "Stone", last4: "9999")
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "STONE RILEY"),
                evidence(.patientIdentifier, "1431")
            ],
            patients: [patient],
            knownDoctors: []
        )

        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "STONE, R1431")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "STONE R 1431")
        XCTAssertEqual(result.patientResolution?.matchedExistingPatient, false)
    }

    func testAmbiguousDoctorSurnameDoesNotAutofillDoctor() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [evidence(.dentist, "TRAN")],
            patients: [],
            knownDoctors: ["PHU TRAN", "Kim Tran"]
        )

        XCTAssertNil(result.doctorName)
        XCTAssertFalse(result.matchedKnownDoctor)
        XCTAssertTrue(result.warnings.contains { $0.contains("matches more than one saved doctor") })
    }

    private func evidence(
        _ field: LabCardField,
        _ rawText: String,
        confidence: Float = 0.94
    ) -> LabCardFieldEvidence {
        let line = OCRLine(
            text: rawText,
            normalizedText: rawText,
            boundingBox: .zero,
            confidence: confidence,
            pass: .accurateRaw,
            sourceRegion: field
        )
        return LabCardFieldEvidence(
            field: field,
            rawText: rawText,
            lines: [line],
            confidence: confidence
        )
    }
}
