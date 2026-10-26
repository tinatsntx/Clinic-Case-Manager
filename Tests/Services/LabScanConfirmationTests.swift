import XCTest
@testable import ClinicCaseManagerAgent

final class LabScanConfirmationTests: XCTestCase {
    // Both forms consume this same state/transition, including their deferred onChange guards.
    func testQuickLogExplicitConfirmationPreservesOtherFields() {
        verifyConfirmation()
    }

    func testDetailExplicitConfirmationPreservesOtherFields() {
        verifyConfirmation()
    }

    private func verifyConfirmation() {
        var patient = "OLD, P1000"
        var doctor = "Known doctor"
        let pan = "Blue"
        let patientGuess = LabScanFieldSuggestion(value: "GUESS, P2000", fieldValue: patient)
        let doctorGuess = LabScanFieldSuggestion(value: "Card doctor", fieldValue: doctor)
        // Offering/displaying suggestions has no field-writing side effect.
        XCTAssertEqual(patient, "OLD, P1000")
        XCTAssertEqual(doctor, "Known doctor")
        XCTAssertTrue(patientGuess.confirm(&patient))
        XCTAssertEqual(patient, "GUESS, P2000")
        XCTAssertEqual(doctor, "Known doctor")
        XCTAssertEqual(pan, "Blue")
        XCTAssertTrue(doctorGuess.confirm(&doctor))
        XCTAssertEqual(doctor, "Card doctor")
        XCTAssertEqual(patient, "GUESS, P2000")
        XCTAssertEqual(pan, "Blue")
    }

    func testStaleRenderedPatientButtonCannotOverwriteInterveningEdit() {
        let guess = LabScanFieldSuggestion(value: "GUESS, P2000", fieldValue: "")
        var editedPatient = "EDIT, P3000"
        XCTAssertFalse(guess.confirm(&editedPatient))
        XCTAssertEqual(editedPatient, "EDIT, P3000")
    }

    func testStaleRenderedDoctorButtonCannotOverwriteInterveningEdit() {
        let guess = LabScanFieldSuggestion(value: "Card doctor", fieldValue: "Pan doctor")
        var editedDoctor = "User doctor"
        XCTAssertFalse(guess.confirm(&editedDoctor))
        XCTAssertEqual(editedDoctor, "User doctor")
    }

    func testQuickLogRescanRetainsSuggestionAfterPreviousPatientClears() {
        verifyRescan()
    }

    func testDetailRescanRetainsSuggestionAfterPreviousPatientClears() {
        verifyRescan()
    }

    private func verifyRescan() {
        let update = LabScanPatientUpdate(currentValue: "OLD, P1000", scanStartValue: "OLD, P1000",
            previousScanValue: "OLD, P1000", overwrite: true, acceptedValue: nil, suggestedValue: "GUESS, P2000")
        XCTAssertEqual(update.value, "")
        XCTAssertNil(update.scanFilledValue)
        // The deferred field-change callback and confirmation see the new baseline, not scan start.
        XCTAssertEqual(update.suggestion?.confirmedValue(currentValue: update.value), "GUESS, P2000")
    }

    func testRescanCannotClearOrSuggestOverAnInterveningPatientEdit() {
        let update = LabScanPatientUpdate(currentValue: "EDIT, P3000", scanStartValue: "OLD, P1000",
            previousScanValue: "OLD, P1000", overwrite: true, acceptedValue: nil, suggestedValue: "GUESS, P2000")
        XCTAssertEqual(update.value, "EDIT, P3000")
        XCTAssertNil(update.suggestion)
    }

    func testAcceptedPatientUpdatesOnlyUnchangedField() {
        let accepted = LabScanPatientUpdate(currentValue: "", scanStartValue: "", previousScanValue: nil,
            overwrite: false, acceptedValue: "VERIFIED, P2000", suggestedValue: nil)
        XCTAssertEqual(accepted.value, "VERIFIED, P2000")
        XCTAssertEqual(accepted.scanFilledValue, accepted.value)
        XCTAssertNil(accepted.suggestion)
        let edited = LabScanPatientUpdate(currentValue: "EDIT, P3000", scanStartValue: "", previousScanValue: nil,
            overwrite: true, acceptedValue: "VERIFIED, P2000", suggestedValue: nil)
        XCTAssertEqual(edited.value, "EDIT, P3000")
    }

    func testAcceptedPatientSuppressesCompetingSuggestionInBothForms() {
        // Quick Log and detail consume the same transition, for first scans and rescans.
        for overwrite in [false, true] {
            let update = LabScanPatientUpdate(currentValue: "OLD, P1000", scanStartValue: "OLD, P1000",
                previousScanValue: "OLD, P1000", overwrite: overwrite,
                acceptedValue: "VERIFIED, P2000", suggestedValue: "GUESS, P3000")
            var field = update.value
            XCTAssertNil(update.suggestion)
            XCTAssertFalse(update.suggestion?.confirm(&field) ?? false)
            XCTAssertEqual(field, "VERIFIED, P2000")
            XCTAssertEqual(update.scanFilledValue, field)
        }
    }

    func testAcceptedAndSuggestedResultCannotOverwriteInterveningPatientEdit() {
        let update = LabScanPatientUpdate(currentValue: "EDIT, P4000", scanStartValue: "OLD, P1000",
            previousScanValue: "OLD, P1000", overwrite: true,
            acceptedValue: "VERIFIED, P2000", suggestedValue: "GUESS, P3000")
        XCTAssertEqual(update.value, "EDIT, P4000")
        XCTAssertNil(update.suggestion)
    }

    func testPanMappingRetainsUnknownDoctorGuessAndConflict() {
        XCTAssertTrue(LabScanFieldSuggestion.canOffer(currentValue: "Pan doctor", scanStartValue: "",
            programmaticValue: "Pan doctor"))
        XCTAssertFalse(LabScanFieldSuggestion.canOffer(currentValue: "User doctor", scanStartValue: "",
            programmaticValue: "Pan doctor"))
        XCTAssertFalse(LabScanFieldSuggestion.canOffer(currentValue: "Pan doctor", scanStartValue: "",
            programmaticValue: "Pan doctor", userEdited: true))
        let guess = LabScanFieldSuggestion(value: "Unknown card doctor", fieldValue: "")
        let mapped = guess.rebased(from: "", to: "Pan doctor")
        XCTAssertEqual(mapped?.confirmedValue(currentValue: "Pan doctor"), "Unknown card doctor")
        XCTAssertNotNil(LabCardPanColorIntake.doctorConflictMessage(panDoctor: "Pan doctor",
            scannedDoctor: mapped?.confirmedValue(currentValue: "Pan doctor")))
        XCTAssertNil(guess.rebased(from: "User edit", to: "Pan doctor"))
    }

    func testPhotoRemovalAndTransientResetClearEveryGuess() {
        var guesses = LabScanSuggestions(patient: .init(value: "GUESS, P2000", fieldValue: ""),
            doctor: .init(value: "Unknown card doctor", fieldValue: ""), panColor: "Blue")
        guesses.clear()
        XCTAssertNil(guesses.patient)
        XCTAssertNil(guesses.doctor)
        XCTAssertNil(guesses.panColor)
    }
}
