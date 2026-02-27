import XCTest
@testable import ClinicCaseManagerAgent

final class ReceiveKeyboardScanIntegrationTests: XCTestCase {
    func testRapidKeystrokesEndingWithSubmitTriggerSingleReceiveIntent() {
        var engine = ReceiveKeyboardScanCapture()
        var now: TimeInterval = 500
        var previous = ""
        var current = ""

        for character in "DOC01712" {
            current.append(character)
            _ = engine.handleTextChange(previous: previous, current: current, now: now)
            previous = current
            now += 0.01
        }

        let recognized = engine.handleSubmit(current: current, now: now)
        guard case let .recognized(value, diagnostics) = recognized else {
            XCTFail("Expected recognized scan event, got \(recognized)")
            return
        }
        XCTAssertEqual(value, "DOC01712")
        XCTAssertEqual(diagnostics.reason, "submit")

        let duplicateFromSecondSuffix = engine.handleSubmit(current: current, now: now + 0.2)
        guard case .duplicate = duplicateFromSecondSuffix else {
            XCTFail("Expected duplicate suppression on immediate repeated submit")
            return
        }

        let noExtraFinalize = engine.finalizeAfterIdle(current: current, now: now + 0.6)
        XCTAssertEqual(noExtraFinalize, .none)
    }
}
