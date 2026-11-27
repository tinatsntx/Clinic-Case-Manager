import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCardPanColorIntakeTests: XCTestCase {
    private var observation: LabCasePanColorObservation { LabCasePanColorObservation(family: .green, confidence: 0.72, stripVotes: []) }

    func testConfidentUniqueMappingProvidesDoctor() {
        let result = LabCardPanColorIntake.outcome(observation: observation, mappings: [LabDoctorPanColorMapping(doctorName: "Sample Alpha", panColorName: "Green")])
        XCTAssertEqual(result.selectedPanColorName, "Green")
        XCTAssertEqual(result.mappedDoctor, "Sample Alpha")
        XCTAssertFalse(result.isWarning)
    }

    func testConfidentUnmappedFamilyStaysVisible() {
        let result = LabCardPanColorIntake.outcome(observation: observation, mappings: [])
        XCTAssertEqual(result.selectedPanColorName, "Green")
        XCTAssertNil(result.mappedDoctor)
        XCTAssertEqual(result.message, "Detected Green pan (72%); no doctor is assigned to Green yet. Add it under Settings > Doctor contacts.")
        XCTAssertTrue(result.isWarning)
    }

    func testConfidentSeveralDoctorsRequiresManualChoice() {
        let result = LabCardPanColorIntake.outcome(observation: observation, mappings: [LabDoctorPanColorMapping(doctorName: "Sample Alpha", panColorName: "Green"), LabDoctorPanColorMapping(doctorName: "Sample Beta", panColorName: "Green")])
        XCTAssertEqual(result.selectedPanColorName, "Green")
        XCTAssertNil(result.mappedDoctor)
        XCTAssertTrue(result.message.contains("more than one doctor"))
    }

    func testLowConfidenceDoesNotSelectColorOrDoctor() {
        let result = LabCardPanColorIntake.outcome(observation: LabCasePanColorObservation(family: .green, confidence: 0.4, stripVotes: []), mappings: [])
        XCTAssertNil(result.selectedPanColorName)
        XCTAssertNil(result.mappedDoctor)
        XCTAssertTrue(result.isWarning)
        XCTAssertEqual(result.suggestedPanColorName, "Green")
        XCTAssertTrue(result.message.contains("Confirm the best guess"))
    }

    func testNoBoundsObservationCannotSelectColorOrMappedDoctor() throws {
        let size = CGSize(width: 260, height: 340)
        let image = UIGraphicsImageRenderer(size: size).image { context in
            UIColor.green.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: nil))
        let result = LabCardPanColorIntake.outcome(
            observation: observation,
            mappings: [LabDoctorPanColorMapping(doctorName: "Sample Alpha", panColorName: "Green")]
        )

        XCTAssertNil(result.selectedPanColorName)
        XCTAssertNil(result.mappedDoctor)
        XCTAssertEqual(result.suggestedPanColorName, "Green")
        XCTAssertTrue(result.isWarning)
    }

    func testLowConfidenceSuggestionUsesConfiguredColorName() {
        let result = LabCardPanColorIntake.outcome(
            observation: LabCasePanColorObservation(family: .green, confidence: 0.45, stripVotes: []),
            mappings: [LabDoctorPanColorMapping(doctorName: "Sample Alpha", panColorName: "Lime green")]
        )
        XCTAssertNil(result.selectedPanColorName)
        XCTAssertNil(result.mappedDoctor)
        XCTAssertEqual(result.suggestedPanColorName, "Lime green")
    }

    func testConfidentOutcomeHasNoSuggestionToConfirm() {
        let result = LabCardPanColorIntake.outcome(observation: observation, mappings: [])
        XCTAssertNil(result.suggestedPanColorName)
    }

    func testMissingObservationRequiresManualChoice() {
        let result = LabCardPanColorIntake.outcome(observation: nil, mappings: [])
        XCTAssertNil(result.selectedPanColorName)
        XCTAssertNil(result.suggestedPanColorName)
        XCTAssertTrue(result.isWarning)
    }

    func testDoctorConflictMessageUsesIdentityKey() {
        XCTAssertNil(LabCardPanColorIntake.doctorConflictMessage(panDoctor: "Dr Sample Alpha", scannedDoctor: "Sample Alpha DDS"))
        XCTAssertNil(LabCardPanColorIntake.doctorConflictMessage(panDoctor: "Dr Phu Tran", scannedDoctor: "Tran"))
        XCTAssertNotNil(LabCardPanColorIntake.doctorConflictMessage(panDoctor: "Sample Alpha", scannedDoctor: "Sample Beta"))
        XCTAssertNotNil(LabCardPanColorIntake.doctorConflictMessage(panDoctor: "Sample Alpha", scannedDoctor: "Synthetic Alpha"))
    }
}

extension LabCardPanColorIntakeTests {
    func testLatePanScanPreservesManualChoiceManualClearAndSavedColor() {
        for protectedColor in ["Blue", "", "Green"] {
            var color = protectedColor
            if LabCardPanColorIntake.shouldApplyObservation(preservingChoice: true) { color = "Red" }
            XCTAssertEqual(color, protectedColor)
        }
    }

    func testAutomaticPanSelectionCanRefreshAfterPhotoReplacement() {
        var color = "Red"
        if LabCardPanColorIntake.shouldApplyObservation(preservingChoice: false) { color = "Blue" }
        XCTAssertEqual(color, "Blue")
    }
}
