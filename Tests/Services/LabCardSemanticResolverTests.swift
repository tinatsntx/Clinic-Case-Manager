import CoreGraphics
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCardSemanticResolverTests: XCTestCase {
    func testConflictingNameReadingsDoNotPickFirstPlausiblePatient() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [evidence(.patientName, "MORGAN, ELLIS\nNOLAN, ELLIS"), evidence(.patientIdentifier, "SSN 2468")],
            patients: [], knownDoctors: []
        )
        XCTAssertNil(result.patientResolution)
        XCTAssertTrue(result.warnings.contains("Patient needs confirmation."))
    }

    func testSavedPatientWithDifferentInitialDoesNotReplaceVisibleName() {
        let patient = Patient(firstName: "Alice", lastName: "Morgan", last4: "2468")
        let result = LabCardSemanticResolver.resolve(
            evidence: [evidence(.patientName, "MORGAN, ELLIS"), evidence(.patientIdentifier, "SSN 2468")],
            patients: [patient], knownDoctors: []
        )
        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "MORGAN, E2468")
    }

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

    func testNaturalOrderPatientNameMatchesSavedPatientWithoutVisibleIdentifier() {
        let patient = Patient(firstName: "Jordan", lastName: "Vale", last4: "6398")
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Jordan Vale"),
                evidence(.dentist, "TRAN")
            ],
            patients: [patient],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "VALE J")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testNaturalOrderPatientNameWithVisibleIdentifierUsesSavedPatientLastName() {
        let patient = Patient(firstName: "Jordan", lastName: "Vale", last4: "6398")
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Jordan Vale"),
                evidence(.patientIdentifier, "6398"),
                evidence(.dentist, "TRAN")
            ],
            patients: [patient],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "VALE, J6398")
        XCTAssertNotEqual(result.patientResolution?.canonicalPatientID, "JORDAN, V6398")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testReversibleTwoWordPatientNameNeedsConfirmationWhenBothOrdersMatchSavedPatients() {
        let lastFirstPatient = Patient(firstName: "Vale", lastName: "Jordan", last4: "6398")
        let firstLastPatient = Patient(firstName: "Jordan", lastName: "Vale", last4: "6398")
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Jordan Vale"),
                evidence(.patientIdentifier, "6398")
            ],
            patients: [lastFirstPatient, firstLastPatient],
            knownDoctors: []
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertTrue(result.warnings.contains("Patient needs confirmation."))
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

    func testFixedProsthodonticsHeaderWithLabeledIdentifierDoesNotCreatePatientIdentity() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Fixed Prosthodontics"),
                evidence(.patientIdentifier, "7481"),
                evidence(.dentist, "TRAN")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testApplianceDescriptionWithLabeledIdentifierDoesNotCreatePatientIdentity() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Appliance Description U L Implant Denture"),
                evidence(.patientIdentifier, "2294"),
                evidence(.dentist, "BV")
            ],
            patients: [],
            knownDoctors: ["Dr Bhavani Venkatachalam"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "Dr Bhavani Venkatachalam")
        XCTAssertTrue(result.matchedKnownDoctor)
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

    func testVisibleInitialDoesNotGetReplacedByStoredInitial() {
        let patient = Patient(firstName: "Riley", lastName: "Smith", last4: "1234")
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "SMITH I"),
                evidence(.patientIdentifier, "1234")
            ],
            patients: [patient],
            knownDoctors: []
        )

        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SMITH, I1234")
        XCTAssertFalse(result.patientResolution?.matchedExistingPatient == true)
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

    func testVaPrescriptionLayoutResolvesPatientNameAndMaskedPatientLast4() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.dentist, "Doctor Bhavani Venkatachalam"),
                evidence(.patientIdentifier, "Patient ******4912"),
                evidence(.patientName, "Patient's Name (Last, First)\nJONES,LARRY")
            ],
            patients: [],
            knownDoctors: ["Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "JONES, L4912")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "JONES L 4912")
        XCTAssertEqual(result.doctorName, "Bhavani Venkatachalam")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testVaPrescriptionLayoutPrefersMaskedPatientNumberOverDateRows() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.dentist, "Doctor PHU TRAN"),
                evidence(.patientIdentifier, "Patient ******7952 Ship Date 2026-05-01"),
                evidence(.patientName, "Patient's Name (Last, First)\nKENDALL,BRYAN MANNING"),
                evidence(.category, "2026-05-01 May 04 2026")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "KENDALL, B7952")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "KENDALL B 7952")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testVaPrescriptionDateRowsDoNotSynthesizePatientIdentity() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Doctor Patient Ship Date Estimated Arrive at VA Central Dental Laboratory Requested Return"),
                evidence(.patientIdentifier, "2026-05-01 May 04 2026"),
                evidence(.dentist, "Doctor PHU TRAN")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testVaPrescriptionKeepsMaskedPatientNumberWhenDatesAreNearby() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.dentist, "Doctor PHU TRAN"),
                evidence(.patientIdentifier, "0656\n2026-05-04\nMay 05 2026"),
                evidence(.patientName, "Patient's Name (Last, First)\nBRYAN,GEORGE THOMAS"),
                evidence(.category, "20 rrive at Irive at")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN", "Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "BRYAN, G0656")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "BRYAN G 0656")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testDentalLaboratoryCardIgnoresBlankDentistField() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "Patient Name\nWilliams, Bobby"),
                evidence(.patientIdentifier, "DOD#: 1345775583"),
                evidence(.dentist, "Dentist")
            ],
            patients: [],
            knownDoctors: ["PHU TRAN", "Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "WILLIAMS, B5583")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "WILLIAMS B 5583")
        XCTAssertNil(result.doctorName)
        XCTAssertFalse(result.matchedKnownDoctor)
    }

    func testExtractorRecognizesVaPrescriptionPatientAnchors() {
        let evidence = LabCardFieldExtractor.extractEvidence(from: [
            line("Doctor", x: 0.08, y: 0.76),
            line("Bhavani Venkatachalam", x: 0.48, y: 0.76),
            line("Patient", x: 0.08, y: 0.72),
            line("******4912", x: 0.48, y: 0.72),
            line("Patient's Name (Last, First)", x: 0.08, y: 0.48),
            line("JONES,LARRY", x: 0.48, y: 0.48)
        ])

        XCTAssertEqual(evidence.first(where: { $0.field == .dentist })?.rawText, "BHAVANI VENKATACHALAM")
        XCTAssertEqual(evidence.first(where: { $0.field == .patientIdentifier })?.rawText, "4912")
        XCTAssertEqual(evidence.first(where: { $0.field == .patientName })?.rawText, "JONES LARRY")
    }

    // A card carrying both numbers should key off the DoD, per clinic practice.
    func testPrefersDoDOverSsnWhenBothAreVisible() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "BURNS, RICHARD"),
                evidence(.patientIdentifier, "SSN 123 45 3480 DOD 109238471562")
            ],
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "BURNS, R1562")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "BURNS R 1562")
    }

    func testPrefersLongerUnlabeledDoDRunOverUnlabeledSsnRun() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "BURNS, RICHARD"),
                evidence(.patientIdentifier, "123453480 109238471562")
            ],
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "BURNS, R1562")
    }

    func testFallsBackToSsnLast4WhenNoDoDIsPresent() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "BURNS, RICHARD"),
                evidence(.patientIdentifier, "SSN 123 45 3480")
            ],
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "BURNS, R3480")
    }

    // The printed card header must never become the patient, including when OCR
    // misreads a character of it.
    func testRejectsMisreadCardHeaderAsPatientLastName() {
        for header in ["DENTAL", "DENTAI", "OENTAL", "LABORATORV"] {
            let result = LabCardSemanticResolver.resolve(
                evidence: [
                    evidence(.patientName, "\(header), RICHARD"),
                    evidence(.patientIdentifier, "109238471562")
                ],
                patients: [],
                knownDoctors: []
            )

            XCTAssertNil(
                result.patientResolution?.canonicalPatientID,
                "\(header) should not be accepted as a patient last name"
            )
        }
    }

    func testKeepsRealSurnameThatResemblesAShortFormWord() {
        let result = LabCardSemanticResolver.resolve(
            evidence: [
                evidence(.patientName, "CROWNE, RICHARD"),
                evidence(.patientIdentifier, "109238471562")
            ],
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "CROWNE, R1562")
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

    private func line(_ text: String, x: CGFloat, y: CGFloat) -> OCRLine {
        OCRLine(
            text: text,
            normalizedText: text,
            boundingBox: CGRect(x: x, y: y, width: 0.16, height: 0.02),
            confidence: 0.94,
            pass: .accurateLanguageCorrected,
            sourceRegion: nil
        )
    }
}


extension LabCardSemanticResolverTests {
    func testNameOnlyLabeledPatientFillsUnlinkedNameAndAsksForLast4() {
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientName, "SYNTHETIC, SAM")], patients: [], knownDoctors: [])
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertTrue(result.warnings.contains("Patient name filled; confirm the last 4 digits."))
        XCTAssertTrue(result.patientReasonCodes.contains(LabCardPatientReason.last4Missing))
    }

    func testNameOnlyInferredLastFirstFillsLikeLast4Path() {
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientName, "SYNTHETIC SAM")], patients: [], knownDoctors: [])
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
    }

    func testNameOnlyWithTwoStoredMatchesStaysUnlinked() {
        let patients = [Patient(firstName: "Sam", lastName: "Synthetic", last4: "0000"), Patient(firstName: "Sam", lastName: "Synthetic", last4: "0001")]
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientName, "SYNTHETIC, SAM")], patients: patients, knownDoctors: [])
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertTrue(result.patientReasonCodes.contains(LabCardPatientReason.storedMatchAmbiguous))
    }

    func testNameOnlyFormWordsAreNotAPatient() {
        for text in ["UPPER POUR", "DENTAL LABORATORY", "CUSTOM TRAY", "PATIENT NAME LAST FIRST MIDDLE"] {
            let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientName, text)], patients: [], knownDoctors: [])
            XCTAssertNil(result.patientResolution, text)
        }
    }

    func testDentistFieldNeverBecomesPatient() {
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.dentist, "SAMPLE ALPHA")], patients: [], knownDoctors: ["Sample Alpha"])
        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "Sample Alpha")
    }

    func testLabeledIdentifierWithoutNameYieldsUnknownPartial() {
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientIdentifier, "SSN ****0000")], patients: [], knownDoctors: [])
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "UNKNOWN, ?0000")
        XCTAssertTrue(result.patientReasonCodes.contains(LabCardPatientReason.nameMissing))
    }

    func testUnlabeledFourDigitsWithoutNameYieldNothing() {
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientIdentifier, "0000")], patients: [], knownDoctors: [])
        XCTAssertNil(result.patientResolution)
    }

    func testTwoLabeledNamesReportConflictNamingBoth() {
        let result = LabCardSemanticResolver.resolve(evidence: [evidence(.patientName, "SYNTHETIC, SAM\nSAMPLE, SAM")], patients: [], knownDoctors: [])
        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.conflictingPatientReadings, ["SAMPLE, S????", "SYNTHETIC, S????"])
        XCTAssertTrue(result.warnings.joined().contains("SYNTHETIC"))
        XCTAssertTrue(result.warnings.joined().contains("SAMPLE"))
    }

    func testUnlabeledNameInNameRegionIsUsedOnlyAsDraft() throws {
        let item = try XCTUnwrap(LabCardFieldExtractor.unlabeledPatientNameEvidence(from: [line("SYNTHETIC SAM", x: 0.1, y: 0.7)]))
        XCTAssertEqual(item.source, .unlabeledRegion)
        let patient = Patient(firstName: "Sam", lastName: "Synthetic", last4: "0000")
        let result = LabCardSemanticResolver.resolve(evidence: [item, evidence(.patientIdentifier, "0000")], patients: [patient], knownDoctors: [])
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertTrue(result.warnings.contains("Patient name read without its label; check it."))
        XCTAssertNil(LabCardFieldExtractor.unlabeledPatientNameEvidence(from: [line("UPPER POUR", x: 0.1, y: 0.7)]))
    }
}

extension LabCardSemanticResolverTests {
    func testTreatmentBoundaryLeavesLabeledIdentityEvidenceSeparate() {
        let lines = ["Patient Name SYNTHETIC SAM Treatment SAMPLE S9876", "SSN 0000", "Dentist FICTIONAL PROVIDER"].enumerated().map { index, text in
            OCRLine(text: text, normalizedText: text, boundingBox: CGRect(x: 0, y: 0.8 - Double(index) * 0.1, width: 1, height: 0.05), confidence: 1, pass: .accurateRaw, sourceRegion: nil)
        }
        let evidence = LabCardFieldExtractor.extractEvidence(from: lines)
        XCTAssertEqual(evidence.first { $0.field == .patientName }?.rawText, "SYNTHETIC SAM")
        XCTAssertEqual(evidence.first { $0.field == .patientIdentifier }?.rawText, "0000")
        XCTAssertFalse(evidence.contains { $0.rawText.contains("9876") })
    }
}

extension LabCardSemanticResolverTests {
    func testEmbeddedNewlinePreservesFieldSourceObservationAndFinalField() throws {
        let nameAndID = OCRLine(text: "Patient Name SYNTHETIC SAM\nSSN 0000", normalizedText: "Patient Name SYNTHETIC SAM\nSSN 0000", boundingBox: CGRect(x: 0.1, y: 0.7, width: 0.7, height: 0.12), confidence: 0.93, pass: .accurateRaw, sourceRegion: nil)
        let doctor = OCRLine(text: "Dentist FICTIONAL CLINICIAN", normalizedText: "Dentist FICTIONAL CLINICIAN", boundingBox: CGRect(x: 0.1, y: 0.4, width: 0.7, height: 0.08), confidence: 0.84, pass: .enhancedRaw, sourceRegion: nil)
        let category = OCRLine(text: "Category 1234", normalizedText: "Category 1234", boundingBox: CGRect(x: 0.1, y: 0.2, width: 0.7, height: 0.08), confidence: 0.75, pass: .accurateRaw, sourceRegion: nil)
        let items = LabCardFieldExtractor.extractEvidence(from: [category, nameAndID, doctor])
        let expected: [(LabCardField, String, OCRLine)] = [
            (.patientName, "SYNTHETIC SAM", nameAndID), (.patientIdentifier, "0000", nameAndID),
            (.dentist, "FICTIONAL CLINICIAN", doctor), (.category, "1234", category)
        ]
        for (field, text, original) in expected {
            let item = try XCTUnwrap(items.first { $0.field == field })
            XCTAssertEqual(item.rawText, text)
            XCTAssertEqual(item.lines.first?.boundingBox, original.boundingBox)
            XCTAssertEqual(item.lines.first?.confidence, original.confidence)
            XCTAssertEqual(item.lines.first?.pass, original.pass)
            XCTAssertEqual(item.lines.first?.sourceRegion, field)
        }
        let result = LabCardSemanticResolver.resolve(evidence: items, patients: [], knownDoctors: ["FICTIONAL CLINICIAN"])
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SYNTHETIC, S0000")
        XCTAssertEqual(result.doctorName, "FICTIONAL CLINICIAN")
    }

    func testMultilineLabelsAndTreatmentKeepPositiveFieldsAndIgnoreTreatmentIdentity() {
        let text = "Patient Name\nSYNTHETIC SAM\nSSN\n0000\nTreatment\nSAMPLE S9876\nDentist\nFICTIONAL CLINICIAN\nCategory 1234"
        let observation = OCRLine(text: text, normalizedText: text, boundingBox: CGRect(x: 0.1, y: 0.1, width: 0.8, height: 0.8), confidence: 1, pass: .accurateRaw, sourceRegion: nil)
        let items = LabCardFieldExtractor.extractEvidence(from: [observation])
        XCTAssertEqual(items.first { $0.field == .patientName }?.rawText, "SYNTHETIC SAM")
        XCTAssertEqual(items.first { $0.field == .patientIdentifier }?.rawText, "0000")
        XCTAssertEqual(items.first { $0.field == .dentist }?.rawText, "FICTIONAL CLINICIAN")
        XCTAssertEqual(items.first { $0.field == .category }?.rawText, "1234")
        XCTAssertFalse(items.contains { $0.rawText.contains("9876") })
        XCTAssertTrue(items.allSatisfy { $0.lines.first?.boundingBox == observation.boundingBox })
        XCTAssertTrue(LabCardFieldExtractor.extractEvidence(from: []).isEmpty)
        XCTAssertTrue(LabCardFieldExtractor.extractEvidence(from: [OCRLine(text: "\n\r\n", normalizedText: "\n\r\n", boundingBox: .zero, confidence: 1, pass: .accurateRaw, sourceRegion: nil)]).isEmpty)
    }
}
