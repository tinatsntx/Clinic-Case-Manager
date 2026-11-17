import XCTest
import SwiftData
@testable import ClinicCaseManagerAgent

final class LabQuickLogDoctorFieldTests: XCTestCase {
    private let doctorA = "Dr Synthetic Alpha"
    private let doctorB = "Dr Synthetic Beta"

    @MainActor
    func testBlackPanOverrideSurvivesLateResultsAndPersistenceWithoutChangingMappings() throws {
        let settings = LabSettingsService.shared
        let previousMappings = settings.doctorPanColorMappings
        let persistedSettings = UserDefaults.standard.data(forKey: "LabDoctorPanColorMappings")
        defer { settings.doctorPanColorMappings = previousMappings }
        let mappings = [
            LabDoctorPanColorMapping(doctorName: doctorA, panColorName: "Black"),
            LabDoctorPanColorMapping(doctorName: doctorB, panColorName: "Pink")
        ]
        settings.doctorPanColorMappings = mappings
        let observation = LabCasePanColorObservation(family: .black, confidence: 0.9, stripVotes: [])
        let outcome = LabCardPanColorIntake.outcome(observation: observation, mappings: settings.doctorPanColorMappings)
        XCTAssertEqual(outcome.mappedDoctor, doctorA)
        XCTAssertEqual(outcome.selectedPanColorName, "Black")

        var field = LabQuickLogDoctorField()
        field.setProgrammatic(try XCTUnwrap(outcome.mappedDoctor), source: .panColor)
        let scanStart = field.value
        field.choose(doctorB)
        // Both a late detector and a late accepted scan must respect the choice.
        field.setProgrammatic(doctorA, source: .panColor)
        field.setProgrammatic(doctorA, source: .scan)
        XCTAssertEqual(field.value, doctorB)
        XCTAssertFalse(field.canOfferScanSuggestion(scanStartValue: scanStart))
        // A new rescan started after the explicit choice also cannot re-offer A.
        XCTAssertFalse(field.canOfferScanSuggestion(scanStartValue: doctorB))

        let container = try ModelContainer(for: LabWorkLog.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let row = LabWorkLog(doctorName: field.value, patientDisplayKey: "SYNTHETIC, S0001",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue], panColorName: outcome.selectedPanColorName)
        container.mainContext.insert(row)
        try container.mainContext.save()
        let saved = try XCTUnwrap(ModelContext(container).fetch(FetchDescriptor<LabWorkLog>()).first)
        XCTAssertEqual(saved.doctorName, doctorB)
        XCTAssertEqual(saved.panColorName, "Black")
        XCTAssertEqual(settings.doctorPanColorMappings, mappings)
        XCTAssertEqual(UserDefaults.standard.data(forKey: "LabDoctorPanColorMappings"), persistedSettings)
        XCTAssertEqual(settings.doctorName(forPanColorName: "Black"), doctorA)
        XCTAssertEqual(settings.doctorName(forPanColorName: "Pink"), doctorB)
    }

    func testSelectingDisplayedNameCancelsExistingAndLateGuesses() {
        var field = LabQuickLogDoctorField()
        field.setProgrammatic(doctorB, source: .panColor)
        let stale = LabScanFieldSuggestion(value: doctorA, fieldValue: doctorB)
        field.suggestion = stale
        field.choose(doctorB)
        XCTAssertNil(field.suggestion)
        XCTAssertFalse(field.canOfferScanSuggestion(scanStartValue: doctorB))
        field.confirm(stale)
        XCTAssertEqual(field.value, doctorB)
        // Baseline Quick Log used only value equality here and re-offered A.
        XCTAssertTrue(LabScanFieldSuggestion.canOffer(currentValue: doctorB,
            scanStartValue: doctorB, programmaticValue: nil))
    }

    func testTypingBackToProgrammaticValueStillCountsAsAnExplicitEdit() {
        var field = LabQuickLogDoctorField()
        field.setProgrammatic(doctorA, source: .panColor)
        field.edit(doctorB)
        field.edit(doctorA)
        field.setProgrammatic(doctorB, source: .panColor)
        XCTAssertEqual(field.value, doctorA)
        XCTAssertEqual(field.source, .user)
        XCTAssertFalse(field.canOfferScanSuggestion(scanStartValue: doctorA))
    }

    func testUntouchedFormKeepsAutomaticPanAndScanSuggestionsUntilConfirmed() {
        var field = LabQuickLogDoctorField()
        XCTAssertTrue(field.canOfferScanSuggestion(scanStartValue: ""))
        field.suggestion = LabScanFieldSuggestion(value: doctorB, fieldValue: "")
        field.setProgrammatic(doctorA, source: .panColor)
        XCTAssertEqual(field.value, doctorA)
        XCTAssertTrue(field.canOfferScanSuggestion(scanStartValue: ""))
        let rebased = field.suggestion!
        XCTAssertEqual(rebased.fieldValue, doctorA)
        field.confirm(rebased)
        XCTAssertEqual(field.value, doctorB)
        XCTAssertEqual(field.source, .user)
        XCTAssertNil(field.suggestion)
    }

    func testSavedChoiceIsKeptButNextCaseCanSuggestItsNormalDoctor() {
        var field = LabQuickLogDoctorField()
        field.choose(doctorB)
        field.reset(keeping: doctorB)
        XCTAssertEqual(field.value, doctorB)
        XCTAssertEqual(field.source, .empty)
        field.setProgrammatic(doctorA, source: .panColor)
        XCTAssertEqual(field.value, doctorA)
        XCTAssertTrue(field.canOfferScanSuggestion(scanStartValue: doctorB))
    }

    func testClearingManualFieldAllowsSuggestionsAgain() {
        var field = LabQuickLogDoctorField()
        field.choose(doctorB)
        field.edit("  ")
        field.setProgrammatic(doctorA, source: .panColor)
        XCTAssertEqual(field.value, doctorA)
        XCTAssertEqual(field.source, .panColor)
    }
}
