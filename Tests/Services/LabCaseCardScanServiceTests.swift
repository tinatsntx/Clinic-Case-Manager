import XCTest
@testable import ClinicCaseManagerAgent

final class LabCaseCardScanServiceTests: XCTestCase {
    func testAmbiguousPatientPreventsConfirmationButKeepsDoctorSuggestion() {
        for (readings, reasons) in [
            (["SYNTHETIC, S0001", "FICTIONAL, F0002"], []),
            ([], [LabCardPatientReason.storedMatchAmbiguous])
        ] {
            var result = LabCaseCardScanResult(
                patientResolution: nil, doctorName: nil, matchedKnownDoctor: false,
                conflictingPatientReadings: readings, patientReasonCodes: reasons
            )
            result.applySuggestions(doctor: "Dr Synthetic", patient: "SYNTHETIC, S0001")
            XCTAssertNil(result.suggestedPatient)
            XCTAssertEqual(result.suggestedDoctor, "Dr Synthetic")
        }
    }

    func testMergedAcceptedPatientSuppressesAIHintForLocalAndStructuredResults() throws {
        let accepted = try XCTUnwrap(LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: []))
        for structured in [false, true] {
            var result = LabCaseCardScanResult(patientResolution: accepted, doctorName: nil,
                matchedKnownDoctor: false, usedStructuredScan: structured)
            result.suggestedPatient = "STALE, S0001"
            result.applySuggestions(doctor: "Synthetic Doctor", patient: "GUESS, G0002")
            XCTAssertEqual(result.patientResolution, accepted)
            XCTAssertNil(result.suggestedPatient)
            XCTAssertEqual(result.suggestedDoctor, "Synthetic Doctor")
        }
    }

    func testUnresolvedPatientSuggestionLifecycleStillRequiresConfirmation() {
        var result = LabCaseCardScanResult(patientResolution: nil, doctorName: nil, matchedKnownDoctor: false)
        result.applySuggestions(doctor: nil, patient: "GUESS, G0002")
        XCTAssertNil(result.patientResolution)
        let update = LabScanPatientUpdate(currentValue: "", scanStartValue: "", previousScanValue: nil,
            overwrite: false, acceptedValue: nil, suggestedValue: result.suggestedPatient)
        var field = update.value
        XCTAssertEqual(field, "")
        XCTAssertTrue(update.suggestion?.confirm(&field) ?? false)
        XCTAssertEqual(field, "GUESS, G0002")
        result.applySuggestions(doctor: nil, patient: nil)
        XCTAssertNil(result.suggestedPatient)
    }

    func testUnknownDoctorIsSuggestionOnly() {
        let result = LabCaseCardScanResult(patientResolution: nil, doctorName: "Synthetic Doctor", matchedKnownDoctor: false)
        XCTAssertNil(result.doctorName)
        XCTAssertEqual(result.suggestedDoctor, "Synthetic Doctor")
    }

    func testLowConfidencePatientIsSuggestion() {
        XCTAssertEqual(LabCaseCardScanService.aiPatientSuggestion(value: "SYNTHETIC, S0000",
            ocrText: "Patient SYNTHETIC, S0000", patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.6)), "SYNTHETIC, S0000")
    }

    func testVerifiedPatientHasNoSuggestion() {
        XCTAssertNil(LabCaseCardScanService.aiPatientSuggestion(value: "SYNTHETIC, S0000",
            ocrText: "Patient SYNTHETIC, S0000", patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.9)))
    }

    func testPatientWithoutEvidenceIsSuggestionOnly() {
        XCTAssertNotNil(LabCaseCardScanService.aiPatientSuggestion(value: "SYNTHETIC, S0000",
            ocrText: "Blank card", patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.9)))
    }

    func testNoPatientResultHasNoSuggestion() {
        XCTAssertNil(LabCaseCardScanService.aiPatientSuggestion(value: nil, ocrText: "", patients: [], metadata: nil))
    }

    func testDoctorNameCannotSelectSavedPatientOverLabeledPatient() {
        let patient = Patient(firstName: "Ellis", lastName: "Morgan", last4: "2468")
        let result = LabCaseCardScanService.patientResolution(
            from: "Patient Name NOLAN AVERY\nSSN 2468\nDentist Ellis Morgan",
            patients: [patient]
        )
        XCTAssertNil(result?.patientRecordID)
        XCTAssertEqual(result?.canonicalPatientID, "NOLAN, A2468")
    }

    func testSubstringOfVisibleSurnameDoesNotSelectSavedPatient() {
        let patient = Patient(firstName: "Ellis", lastName: "Morgan", last4: "2468")
        let result = LabCaseCardScanService.patientResolution(
            from: "Patient Name DEMORGAN ELLIS\nSSN 2468",
            patients: [patient]
        )
        XCTAssertNil(result?.patientRecordID)
        XCTAssertEqual(result?.canonicalPatientID, "DEMORGAN, E2468")
    }

    func testLabeledPatientOutranksUnrelatedCanonicalLookingFragment() {
        let result = LabCaseCardScanService.patientResolution(
            from: "Patient Name MORGAN ELLIS\nSSN 2468\nChart note: RD I2468",
            patients: []
        )
        XCTAssertEqual(result?.canonicalPatientID, "MORGAN, E2468")
    }

    func testConflictingLabeledNamesNeedConfirmation() {
        let result = LabCaseCardScanService.patientResolution(
            from: "Patient Name MORGAN ELLIS\nPatient Name NOLAN ELLIS\nSSN 2468",
            patients: []
        )
        XCTAssertNil(result)
    }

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

    func testScanResultCombinesCaseCardPatientNameAndSSNFields() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name NORWOOD T
        SSN 8119
        Dentist BV
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "NORWOOD, T8119")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "NORWOOD T 8119")
        XCTAssertEqual(result.doctorName, "Dr Bhavani Venkatachalam")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultPrefersSavedFirstLastPatientNameOverSyntheticIdentifier() {
        let patient = Patient(firstName: "Jordan", lastName: "Vale", last4: "6398")
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name Jordan Vale
        SSN 6398
        Dentist TRAN
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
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

    func testScanResultUsesLastFourFromLongDodNumberOnCaseCard() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name GRAY CHARLES
        Category 5207
        3. Working Casts 134-555-5222
        Dentist BV
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "GRAY, C5222")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "GRAY C 5222")
        XCTAssertEqual(result.doctorName, "Dr Bhavani Venkatachalam")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultDoesNotTreatCaseCardLabelsAsPatient() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name
        SSN
        Dentist BV
        Lab Procedures
        1. Diagnostic casts
        2. Custom trays
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Bhavani Venkatachalam"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "Dr Bhavani Venkatachalam")
    }

    func testValidatedAIPatientRejectsUnsupportedUnknownPatient() {
        let resolution = LabCaseCardScanService.validatedAIPatientResolution(
            from: "FAKENAME, P1234",
            ocrText: """
            DENTAL LABORATORY CARD
            Patient Name
            SSN
            Dentist BV
            """,
            patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.97)
        )

        XCTAssertNil(resolution)
    }

    func testValidatedAIPatientAcceptsVisibleHighConfidenceUnknownPatient() {
        let resolution = LabCaseCardScanService.validatedAIPatientResolution(
            from: "NORWOOD, T8119",
            ocrText: """
            DENTAL LABORATORY CARD
            Patient Name NORWOOD T
            SSN 8119
            """,
            patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.9)
        )

        XCTAssertEqual(resolution?.canonicalPatientID, "NORWOOD, T8119")
        XCTAssertEqual(resolution?.patientDisplayKey, "NORWOOD T 8119")
        XCTAssertEqual(resolution?.matchedExistingPatient, false)
    }

    func testValidatedAIPatientRejectsUnknownPatientWhenInitialIsNotVisible() {
        let resolution = LabCaseCardScanService.validatedAIPatientResolution(
            from: "NORWOOD, I8119",
            ocrText: """
            DENTAL LABORATORY CARD
            Patient Name NORWOOD
            SSN 8119
            """,
            patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.96)
        )

        XCTAssertNil(resolution)
    }

    func testValidatedAIPatientRejectsLowConfidenceExistingMatchWithoutVisibleEvidence() {
        let patient = Patient(firstName: "Pat", lastName: "FakeName", last4: "1234")

        let resolution = LabCaseCardScanService.validatedAIPatientResolution(
            from: "FAKENAME, P1234",
            ocrText: """
            DENTAL LABORATORY CARD
            Patient Name
            SSN
            Dentist BV
            """,
            patients: [patient],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.5)
        )

        XCTAssertNil(resolution)
    }

    func testValidatedAIPatientRejectsHighConfidenceExistingMatchWithoutVisibleEvidence() {
        let patient = Patient(firstName: "Pat", lastName: "FakeName", last4: "1234")

        let resolution = LabCaseCardScanService.validatedAIPatientResolution(
            from: "FAKENAME, P1234",
            ocrText: """
            DENTAL LABORATORY CARD
            Patient Name
            SSN
            Dentist BV
            """,
            patients: [patient],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.98)
        )

        XCTAssertNil(resolution)
    }

    func testValidatedAIPatientAcceptsHighConfidenceExistingMatchWithAIIdentityHint() {
        let patient = Patient(firstName: "Pat", lastName: "FakeName", last4: "1234")
        let hint = PatientIdentityHint(lastName: "FAKENAME", firstInitial: "P", last4: "1234")

        let resolution = LabCaseCardScanService.validatedAIPatientResolution(
            from: "FAKENAME, P1234",
            ocrText: """
            DENTAL LABORATORY CARD
            Patient Name
            SSN
            Dentist BV
            """,
            patients: [patient],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.96),
            patientIdentityHint: hint
        )

        XCTAssertEqual(resolution?.patientRecordID, patient.id)
        XCTAssertEqual(resolution?.canonicalPatientID, "FAKENAME, P1234")
    }

    func testPatientResolutionDoesNotSubstituteStoredLast4WhenVisibleLast4Differs() {
        let patient = Patient(firstName: "J", lastName: "SMITH", last4: "1234")
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name SMITH J
        SSN 9999
        """

        let resolution = LabCaseCardScanService.patientResolution(from: ocrText, patients: [patient])

        XCTAssertEqual(resolution?.canonicalPatientID, "SMITH, J9999")
        XCTAssertEqual(resolution?.matchedExistingPatient, false)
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
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "SMITH J")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertEqual(
            result.patientResolution.map { LabCaseCardScanService.preferredPatientFieldValue(from: $0) },
            "SMITH, J????"
        )
        XCTAssertEqual(result.patientResolution?.matchedExistingPatient, true)
    }

    func testScanResultDoesNotSubstituteStoredLast4FromNameOnlyExistingMatch() {
        let patient = Patient(firstName: "Olivia", lastName: "Chalmers", last4: "0551")
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name CHALMERS O
        Dentist NAIK
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [patient],
            knownDoctors: ["Preeti Naik"]
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "CHALMERS O")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertEqual(
            result.patientResolution.map { LabCaseCardScanService.preferredPatientFieldValue(from: $0) },
            "CHALMERS, O????"
        )
        XCTAssertTrue(result.patientResolution?.matchedExistingPatient == true)
    }

    func testScanResultUsesStoredPatientIdentifierOnlyWhenLast4IsVisible() {
        let patient = Patient(firstName: "John", lastName: "Smith", last4: "1234")
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name SMITH J
        SSN 1234
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [patient],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.patientRecordID, patient.id)
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, patient.displayLabel)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SMITH, J1234")
        XCTAssertTrue(result.patientResolution?.matchedExistingPatient == true)
    }

    func testScanResultPreservesVisibleInitialWhenSavedPatientConflicts() {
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

        XCTAssertNil(result.patientResolution?.patientRecordID)
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SMITH, I1234")
        XCTAssertFalse(result.patientResolution?.matchedExistingPatient == true)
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

    func testScanResultUsesVaPrescriptionPatientNameAndMaskedPatientNumber() {
        let ocrText = """
        CENTRAL DENTAL LABORATORY
        Online - Rx Upload
        Dental Laboratory Prescription Form
        Doctor
        PHU TRAN
        Patient
        ******7952
        Ship Date
        2026-05-01
        Estimated Arrive at VA Central Dental Laboratory
        May 04 2026
        Requested Return
        May 26 2026
        Patient's Name (Last, First)
        KENDALL,BRYAN MANNING
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "KENDALL, B7952")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "KENDALL B 7952")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultDoesNotBuildPatientFromVaPrescriptionDateRows() {
        let ocrText = """
        CENTRAL DENTAL LABORATORY
        Doctor
        PHU TRAN
        Patient
        Ship Date
        2026-05-01
        Estimated Arrive at VA Central Dental Laboratory
        May 04 2026
        Requested Return
        May 26 2026
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultUsesMaskedVaPatientNumberWhenDatesAreNearby() {
        let ocrText = """
        CENTRAL DENTAL LABORATORY
        Doctor
        PHU TRAN
        Patient
        ******0656
        Ship Date
        2026-05-04
        Estimated Arrive at VA Central Dental Laboratory
        May 05 2026
        Requested Return
        May 29 2026
        Patient's Name (Last, First)
        BRYAN,GEORGE THOMAS
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN", "Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "BRYAN, G0656")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "BRYAN G 0656")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultDoesNotAutofillUnmatchedDoctorFragmentWhenDoctorsAreKnown() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name
        Williams, Bobby
        DOD#: 1345775583
        Dentist
        tnl
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN", "Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "WILLIAMS, B5583")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "WILLIAMS B 5583")
        XCTAssertNil(result.doctorName)
        XCTAssertFalse(result.matchedKnownDoctor)
    }

    func testScanResultDoesNotBuildPatientFromNameLabelAndDodDigits() {
        let ocrText = """
        RX Workticket
        Patient's Name (Last, First)
        DoD ID: 1234561980
        Doctor: Dr Tran
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: []
        )

        XCTAssertNil(result.patientResolution)
    }

    func testPaperworkFallbackDoesNotUseInlineNameDigitsAsPatientIdentifier() {
        let ocrText = """
        RX Workticket
        Patient's Name (Last, JOFFRION, JOHN 1980 First)
        Doctor: Dr Synthetic Vale
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: []
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertNil(result.doctorName)
        XCTAssertEqual(result.suggestedDoctor, "Dr Synthetic Vale")
    }

    func testPaperworkFallbackUsesDoDWhenInlineNameDigitsDiffer() {
        let result = LabCaseCardScanService.scanResult(
            from: """
            RX Workticket
            Patient's Name (Last, MORGAN, ELLIS 1357 First)
            DoD ID: 1234562468
            Doctor: Dr Synthetic Vale
            """,
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "MORGAN, E2468")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "MORGAN E 2468")
        XCTAssertNil(result.doctorName)
        XCTAssertEqual(result.suggestedDoctor, "Dr Synthetic Vale")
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

    func testScanResultMapsDoctorSurnameAliasAndKeepsPatientSeparate() {
        let ocrText = """
        DENTAL LABORATORY CARD Fixed Prosthodontics
        Patient Name STROOP DANIEL
        SSN 6340
        Dr Naik
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Preeti Naik"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "STROOP, D6340")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "STROOP D 6340")
        XCTAssertEqual(result.doctorName, "Preeti Naik")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultMapsBareDoctorSurnameAliasWhenUnique() {
        let ocrText = """
        DENTAL LABORATORY CARD Fixed Prosthodontics
        Patient Name STROOP DANIEL
        SSN 6340
        Naik
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Preeti Naik", "Luis R Perez"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "STROOP, D6340")
        XCTAssertEqual(result.doctorName, "Preeti Naik")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultUsesContinuousDodNumberLastFourOnLabCard() {
        let ocrText = """
        DENTAL LABORATORY CARD Partial Dentures
        Patient Name BURKER O
        3. Working Casts 1344003017
        Dr Naik
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Preeti Naik"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "BURKER, O3017")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "BURKER O 3017")
        XCTAssertEqual(result.doctorName, "Preeti Naik")
    }

    func testScanResultDoesNotBuildPatientFromProductHeaderAndContinuousDodDigits() {
        let ocrText = """
        DENTAL LABORATORY CARD Partial Dentures
        3. Working Casts 1344003017
        Dr Naik
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Preeti Naik"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "Preeti Naik")
    }

    func testScanResultUsesLabeledSSNAsPartialPatientHintWhenNameIsUnreadable() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Fixed - Prosthodontics
        Patient Name
        SSN 7481
        Dentist TRAN
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "UNKNOWN, ?7481")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertFalse(result.patientResolution?.matchedExistingPatient ?? true)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultUsesVARxPatientNameAndMaskedIdentifierFromReportedPhoto() {
        let ocrText = """
        U.S. Department of Veterans Affairs
        CENTRAL DENTAL LABORATORY
        Doctor Luis R Perez
        Patient ******3345
        Patient's Name (Last, First) HAMPTON, RAY
        Dental Eligibility IV
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Luis R Perez"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "HAMPTON, R3345")
        XCTAssertEqual(result.doctorName, "Luis R Perez")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultDoesNotTurnKnownDoctorFirstNameIntoPatient() {
        let result = LabCaseCardScanService.scanResult(
            from: "Patient Name LUIS R\nSSN 0973\nDoctor Luis R Perez",
            patients: [],
            knownDoctors: ["Luis R Perez"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "Luis R Perez")
    }

    func testAIAssistAuthenticationWarningPointsToTokenSetting() {
        let warning = LabCaseCardScanService.aiAssistWarning(for: AIProxyClientError.authenticationFailed)

        XCTAssertTrue(warning.localizedCaseInsensitiveContains("bearer token"))
        XCTAssertTrue(warning.contains("Settings > AI OCR Assist"))
    }

    func testAIAssistMissingStoredTokenWarningExplainsUnlockRecovery() {
        let warning = LabCaseCardScanService.aiAssistWarning(for: AIProxyClientError.missingBearerToken)

        XCTAssertTrue(warning.localizedCaseInsensitiveContains("unlock"))
        XCTAssertTrue(warning.contains("Settings > AI OCR Assist"))
    }

    func testAIAssistTimeoutWarningStatesBoundedLimit() {
        let warning = LabCaseCardScanService.aiAssistWarning(for: AIProxyClientError.requestTimedOut)

        XCTAssertTrue(warning.contains("20-second limit"))
    }

    func testAIDraftPatientIDDropsPartialUnknownIdentifier() {
        let partial = LabPatientLinkService.partialIdentifierResolution(last4: "4826")

        XCTAssertNil(LabCaseCardScanService.aiDraftPatientID(from: partial))
    }

    func testHandwritingVerificationIsNotAnchoredOnCanonicalOCRGuess() {
        let resolution = LabPatientResolution(
            patientRecordID: nil,
            patientDisplayKey: "RIVERA A 4826",
            canonicalPatientID: "RIVERA, A4826",
            matchedExistingPatient: false
        )

        XCTAssertNil(LabCaseCardScanService.aiDraftPatientID(from: resolution))
    }

    func testAINameHintMergesWithLabeledLocalLastFour() {
        let hint = LabCaseCardScanService.mergedAIPatientIdentityHint(
            aiHint: PatientIdentityHint(lastName: "RIVERA", firstInitial: "A", last4: nil),
            aiLast4: nil,
            ocrText: "Patient Name\nSSN 4826\nLab Procedures"
        )

        XCTAssertEqual(hint?.lastName, "RIVERA")
        XCTAssertEqual(hint?.firstInitial, "A")
        XCTAssertEqual(hint?.last4, "4826")
    }

    func testAINameHintDoesNotMergeUnlabeledProcedureNumber() {
        let hint = LabCaseCardScanService.mergedAIPatientIdentityHint(
            aiHint: PatientIdentityHint(lastName: "RIVERA", firstInitial: "A", last4: nil),
            aiLast4: nil,
            ocrText: "Patient Name\nLab Procedures\n1344004826"
        )

        XCTAssertEqual(hint?.lastName, "RIVERA")
        XCTAssertEqual(hint?.firstInitial, "A")
        XCTAssertNil(hint?.last4)
    }

    func testScanResultCombinesReadableHandwrittenNameAndLabeledLastFour() {
        let ocrText = """
        DENTAL LABORATORY CARD Fixed Prosthodontics
        Patient Name RIVERA, ANDREW
        SSN 4826
        Appliance Description Implant Denture
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: []
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "RIVERA, A4826")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "RIVERA A 4826")
    }

    func testScanResultUsesApplianceDescriptionSSNAsPartialPatientHintOnly() {
        let ocrText = """
        DENTAL LABORATORY CARD
        Patient Name
        SSN 2294
        Appliance Description U L Implant Denture
        Dentist BV
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Dr Bhavani Venkatachalam"]
        )

        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "UNKNOWN, ?2294")
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertFalse(result.patientResolution?.matchedExistingPatient ?? true)
        XCTAssertEqual(result.doctorName, "Dr Bhavani Venkatachalam")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultCombinesHandwrittenPatientNameAndContinuousDodDigits() {
        let ocrText = """
        DENTAL LABORATORY CARD Complete Dentures
        STONE, DONALD
        1411981431
        Dr Naik
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["Preeti Naik"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "STONE, D1431")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "STONE D 1431")
        XCTAssertEqual(result.doctorName, "Preeti Naik")
    }

    func testScanResultPrefersLabeledSSNOverCategoryNumberAndMergesSplitMcSurname() {
        let ocrText = """
        DENTAL LABORATORY CARD Complete Dentures
        Patient Name MC COMBS RICHARD SSN 5446 Category 131950907 Color Code Mold
        Dentist TRAN
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "MCCOMBS, R5446")
        XCTAssertEqual(result.patientResolution?.patientDisplayKey, "MCCOMBS R 5446")
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }

    func testScanResultRejectsShortFragmentPatientIDFromCardNoise() {
        let ocrText = """
        DENTAL LABORATORY CARD Complete Dentures
        Patient Name PE T
        SSN 4408
        Dentist TRAN
        """

        let result = LabCaseCardScanService.scanResult(
            from: ocrText,
            patients: [],
            knownDoctors: ["PHU TRAN"]
        )

        XCTAssertNil(result.patientResolution)
        XCTAssertEqual(result.doctorName, "PHU TRAN")
        XCTAssertTrue(result.matchedKnownDoctor)
    }
}


extension LabCaseCardScanServiceTests {
    func testPlainTextLabeledNameOnlyFillsDraft() throws {
        let result = try XCTUnwrap(LabCaseCardScanService.patientResolution(from: "Patient Name SYNTHETIC SAM", patients: []))
        XCTAssertEqual(LabCaseCardScanService.preferredPatientFieldValue(from: result), "SYNTHETIC, S????")
        XCTAssertNil(result.patientRecordID)
        XCTAssertNil(result.canonicalPatientID)
    }

    func testPlainTextNameOnlyIgnoresDoctorNameAsSavedPatient() throws {
        let saved = Patient(firstName: "Sample", lastName: "Alpha", last4: "0000")
        let result = try XCTUnwrap(LabCaseCardScanService.patientResolution(from: "Patient Name SYNTHETIC SAM\nDentist ALPHA SAMPLE", patients: [saved]))
        XCTAssertEqual(result.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(result.patientRecordID)
        XCTAssertNil(LabCaseCardScanService.patientResolution(from: "Dentist\nALPHA SAMPLE", patients: [saved]))
    }

    func testTwoWordLabDescriptorLineIsNotANameOnlyPatient() {
        for text in ["UPPER POUR", "LOWER POUR", "CUSTOM TRAY", "WAX RIM"] {
            XCTAssertNil(LabCaseCardScanService.patientResolution(from: text, patients: []), text)
        }
    }

    func testConflictingPipelineReadingsAbstainAndWarn() {
        let labeled = LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: [])!
        let other = LabPatientLinkService.resolve(input: "SAMPLE, S0000", patients: [])!
        XCTAssertNil(LabCaseCardScanService.preferredPatientResolution([labeled, other]))
        XCTAssertEqual(LabCaseCardScanService.patientReadingConflict([labeled, other]), ["SYNTHETIC, S0000", "SAMPLE, S0000"])
        let result = LabCaseCardScanService.scanResult(from: "Patient Name SYNTHETIC SAM\nPatient Name SAMPLE SAM", patients: [], knownDoctors: [])
        XCTAssertTrue(result.warnings.joined().contains("Two different patient readings"))
        XCTAssertNil(result.patientResolution)
    }

    func testAIHintedNameWithoutLast4YieldsUnlinkedDraft() throws {
        let result = try XCTUnwrap(LabCaseCardScanService.aiHintedPatientResolution(from: PatientIdentityHint(lastName: "SYNTHETIC", firstInitial: "S", last4: nil), patients: [Patient(firstName: "Sam", lastName: "Synthetic", last4: "0000")], metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.9)))
        XCTAssertEqual(result.patientDisplayKey, "SYNTHETIC S")
        XCTAssertNil(result.patientRecordID)
        XCTAssertNil(result.canonicalPatientID)
    }

    func testAINameOnlyDoesNotOverrideLocalCanonical() {
        let local = LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: [])!
        let ai = LabPatientLinkService.nameOnlyResolution(lastName: "SYNTHETIC", firstInitial: "S")
        XCTAssertEqual(LabCaseCardScanService.mergedAIPatientResolution(verified: ai, local: local, aiLast4: nil), local)
        XCTAssertTrue(LabCaseCardScanService.patientReadingConflict([local, ai]).isEmpty)
    }

    func testPreferredPatientFieldValueRendersNameOnlyDraft() {
        XCTAssertEqual(LabCaseCardScanService.preferredPatientFieldValue(from: LabPatientLinkService.nameOnlyResolution(lastName: "SYNTHETIC", firstInitial: "S")), "SYNTHETIC, S????")
    }
}


extension LabCaseCardScanServiceTests {
    func testDifferentVisibleLast4ValuesAreReportedAsConflict() {
        let first = LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: [])!
        let second = LabPatientLinkService.resolve(input: "SYNTHETIC, S0001", patients: [])!
        XCTAssertEqual(LabCaseCardScanService.patientReadingConflict([first, second]), ["SYNTHETIC, S0000", "SYNTHETIC, S0001"])
    }

    func testDifferentSavedPatientRecordsStayAmbiguousEvenWithVerifiedAI() {
        let patients = [Patient(firstName: "Sam", lastName: "Synthetic", last4: "0000"), Patient(firstName: "Sam", lastName: "Sample", last4: "0001")]
        let first = LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: patients)!
        let second = LabPatientLinkService.resolve(input: "SAMPLE, S0001", patients: patients)!
        XCTAssertNil(LabCaseCardScanService.preferredPatientResolution([first, second]))
        XCTAssertNil(LabCaseCardScanService.mergedAIPatientResolution(verified: second, local: first, aiLast4: nil))
    }
}

extension LabCaseCardScanServiceTests {
    func testTreatmentSectionCannotSupplyPatientIdentity() {
        let result = LabCaseCardScanService.scanResult(
            from: "Treatment\nSAMPLE, S9876\nPatient Name SYNTHETIC SAM\nSSN 0000\nDentist FICTIONAL PROVIDER",
            patients: [], knownDoctors: ["FICTIONAL PROVIDER"]
        )
        XCTAssertEqual(result.patientResolution?.canonicalPatientID, "SYNTHETIC, S0000")
        XCTAssertEqual(result.doctorName, "FICTIONAL PROVIDER")
        XCTAssertNil(LabCaseCardScanService.patientResolution(from: "Treatment\nSAMPLE, S9876", patients: []))
    }

    func testInlineTreatmentNumberDoesNotCompleteMissingPatientIdentifier() {
        let result = LabCaseCardScanService.scanResult(
            from: "Patient Name SYNTHETIC SAM Treatment SAMPLE S9876\nDentist FICTIONAL PROVIDER",
            patients: [], knownDoctors: ["FICTIONAL PROVIDER"]
        )
        XCTAssertNil(result.patientResolution?.canonicalPatientID)
        XCTAssertEqual(result.patientResolution.map { LabCaseCardScanService.preferredPatientFieldValue(from: $0) }, "SYNTHETIC, S????")
    }

    func testMockedVerifiedAIAbstainsOnDifferentUnknownPatientOrDigits() throws {
        let local = try XCTUnwrap(LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: []))
        for value in ["SAMPLE, S0000", "SYNTHETIC, S0001"] {
            let mockedAI = try XCTUnwrap(LabPatientLinkService.resolve(input: value, patients: []))
            XCTAssertNil(LabCaseCardScanService.mergedAIPatientResolution(verified: mockedAI, local: local, aiLast4: nil))
            XCTAssertFalse(LabCaseCardScanService.patientReadingConflict([mockedAI, local]).isEmpty)
        }
        let partial = LabPatientLinkService.partialIdentifierResolution(last4: "0000")
        XCTAssertEqual(LabCaseCardScanService.mergedAIPatientResolution(verified: nil, local: local, aiLast4: partial), local)
    }

    func testUnavailableAIDiagnosticsUseFixedConfigurationStates() {
        XCTAssertEqual(LabCaseCardScanService.aiAssistAvailabilityStatus(enabled: false, hasEndpoint: false, endpointValid: true), "disabled in Settings")
        XCTAssertEqual(LabCaseCardScanService.aiAssistAvailabilityStatus(enabled: true, hasEndpoint: false, endpointValid: true), "not configured: missing endpoint")
        XCTAssertEqual(LabCaseCardScanService.aiAssistAvailabilityStatus(enabled: true, hasEndpoint: true, endpointValid: false), "not configured: invalid endpoint")
        let marker = "SYNTHETIC_PROVIDER_PRIVATE_MARKER"
        XCTAssertFalse(LabCaseCardScanService.aiAssistWarning(for: AIProxyClientError.badStatusWithMessage(500, marker)).contains(marker))
    }
}

extension LabCaseCardScanServiceTests {
    func testComplementaryNameOnlyAndDigitsOnlyDoNotBecomeConflict() {
        let name = LabPatientLinkService.nameOnlyResolution(lastName: "SYNTHETIC", firstInitial: "S")
        let digits = LabPatientLinkService.partialIdentifierResolution(last4: "0000")
        XCTAssertTrue(LabCaseCardScanService.patientReadingConflict([name, digits]).isEmpty)
        XCTAssertNotNil(LabCaseCardScanService.mergedAIPatientResolution(verified: name, local: nil, aiLast4: digits))
        XCTAssertNil(LabCaseCardScanService.patientResolution(from: "Lab Procedures\nSAMPLE, S9876", patients: []))
    }
}

extension LabCaseCardScanServiceTests {
    func testPartialReadingCannotHideConflictBetweenTwoFullIdentities() throws {
        let first = try XCTUnwrap(LabPatientLinkService.resolve(input: "SYNTHETIC, S0000", patients: []))
        let second = try XCTUnwrap(LabPatientLinkService.resolve(input: "SAMPLE, S0000", patients: []))
        let digits = LabPatientLinkService.partialIdentifierResolution(last4: "0000")
        for readings in [[digits, first, second], [first, digits, second], [second, first, digits]] {
            XCTAssertEqual(Set(LabCaseCardScanService.patientReadingConflict(readings)), Set(["SYNTHETIC, S0000", "SAMPLE, S0000"]))
            XCTAssertNil(LabCaseCardScanService.preferredPatientResolution(readings))
        }
    }
}

extension LabCaseCardScanServiceTests {
    func testMockedAIIdentityCannotUseTreatmentAsLocalCorroboration() {
        XCTAssertNil(LabCaseCardScanService.validatedAIPatientResolution(
            from: "SAMPLE, S9876", ocrText: "Treatment\nSAMPLE, S9876", patients: [],
            metadata: AIExtractionFieldMetadata(source: .ai, confidence: 0.9)
        ))
        let hint = LabCaseCardScanService.mergedAIPatientIdentityHint(
            aiHint: PatientIdentityHint(lastName: "SYNTHETIC", firstInitial: "S", last4: nil),
            aiLast4: nil, ocrText: "Patient Name SYNTHETIC SAM\nTreatment SSN 9876"
        )
        XCTAssertNil(hint?.last4)
        XCTAssertEqual(hint?.lastName, "SYNTHETIC")
    }
}
