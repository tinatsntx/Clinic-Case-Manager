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

    func testTerminatedSequentialScansRecognizeDistinctValuesWithoutConcatenating() {
        var engine = ReceiveKeyboardScanCapture()

        let first = engine.handleTextChange(previous: "", current: "DOC00001712\r", now: 600)
        let second = engine.handleTextChange(previous: "", current: "DOC00001713\n", now: 600.2)

        guard case let .recognized(firstValue, firstDiagnostics) = first else {
            XCTFail("Expected first terminated scan to be recognized, got \(first)")
            return
        }
        guard case let .recognized(secondValue, secondDiagnostics) = second else {
            XCTFail("Expected second terminated scan to be recognized, got \(second)")
            return
        }

        XCTAssertEqual(firstValue, "DOC00001712")
        XCTAssertEqual(secondValue, "DOC00001713")
        XCTAssertEqual(firstDiagnostics.reason, "suffix")
        XCTAssertEqual(secondDiagnostics.reason, "suffix")
    }

    func testReceiveScreenStyleClearKeepsConsecutiveScansSeparate() {
        var engine = ReceiveKeyboardScanCapture()
        var fieldText = ""

        fieldText = "DOC00001712\t"
        let first = engine.handleTextChange(previous: "", current: fieldText, now: 700)
        guard case let .recognized(firstValue, _) = first else {
            XCTFail("Expected first receive-screen scan to be recognized, got \(first)")
            return
        }
        fieldText = ""

        fieldText = "DOC00001713\t"
        let second = engine.handleTextChange(previous: "", current: fieldText, now: 700.2)
        guard case let .recognized(secondValue, _) = second else {
            XCTFail("Expected second receive-screen scan to be recognized, got \(second)")
            return
        }

        XCTAssertEqual(firstValue, "DOC00001712")
        XCTAssertEqual(secondValue, "DOC00001713")
    }
}
