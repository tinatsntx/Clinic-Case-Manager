import XCTest
@testable import ClinicCaseManagerAgent

final class ReceiveKeyboardScanIntegrationTests: XCTestCase {
    func testCameraManualAndTerminatedHardwareScanResolveTheSameSixDigits() {
        let stored = ["CN001234", "CN001234-02", "001234-9"]
        let rows = stored.map {
            CDLCaseLog(date: .now, direction: "Outgoing", status: "at-CDL", provider: "Synthetic Provider",
                       patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: $0)
        }
        var engine = ReceiveKeyboardScanCapture()
        let event = engine.handleTextChange(previous: "", current: "]C1CN001234-1\r", now: 1)
        guard case let .recognized(value, _) = event else { return XCTFail("Expected a hardware scan") }
        XCTAssertEqual(value, "CN001234-1")
        let open = rows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)
        for query in [value, "001234", "cn 001234 - 3"] {
            XCTAssertEqual(CDLCaseSearchService.receiveLookupMatches(query: query, rows: open).map(\.id), rows.map(\.id))
        }
        let camera = ReceiveCameraScanSelector.rankedKnownCandidates(from: [value], knownCaseNumbers: stored)
        XCTAssertEqual(Set(camera.map(\.value)), Set(stored))
        XCTAssertNil(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: camera))
        XCTAssertTrue(rows.allSatisfy { $0.receivedFromCdlAt == nil })
    }

    func testCameraHardwareAndTypedSubmitKeepSuffixMismatchChoiceOnly() {
        let closed = CDLCaseLog(direction: "Outgoing", status: "Completed", provider: "Synthetic Provider",
                                patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: "CN001234-01")
        let open = CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Synthetic Provider",
                              patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: "001234-02")
        let longer = CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Synthetic Provider",
                                patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: "CN0012341-02")
        let rows = [closed, open, longer]
        let openRows = rows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)
        let index = ReceiveKnownCaseIndex(rows: rows)

        for (number, shouldSelect) in [("001234-01", false), ("001234-09", false), ("001234", false), ("001234-02", true)] {
            var hardware = ReceiveKeyboardScanCapture()
            let scan = hardware.handleTextChange(previous: "", current: "]C1CN\(number)\r", now: 1)
            guard case let .recognized(scanned, _) = scan else { return XCTFail("Expected a hardware scan for \(number)") }
            XCTAssertEqual(scanned, "CN" + number)

            var keyboard = ReceiveKeyboardScanCapture()
            var text = ""
            for (offset, character) in number.enumerated() {
                let previous = text
                text.append(character)
                _ = keyboard.handleTextChange(previous: previous, current: text, now: Double(offset) * 0.2)
            }
            guard case let .typedSubmit(typed) = keyboard.handleSubmit(current: text, now: 5) else {
                return XCTFail("Expected a typed submit for \(number)")
            }
            XCTAssertEqual(typed, number)

            let camera = ReceiveCameraScanSelector.reading(from: [scanned], index: index)
            XCTAssertEqual(camera.candidates.map(\.value), ["001234-02"], number)
            XCTAssertEqual(
                ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: camera.candidates),
                shouldSelect ? open.docCaseId : nil,
                number
            )
            for query in [scanned, typed] {
                let matches = CDLCaseSearchService.receiveLookupMatches(query: query, rows: openRows)
                XCTAssertEqual(matches.map(\.id), [open.id], query)
                XCTAssertEqual(
                    ReceiveKnownCaseIndex.automaticMatch(query: query, openMatches: matches, rows: rows)?.id,
                    shouldSelect ? open.id : nil,
                    query
                )
            }
        }
    }

    func testRapidKeystrokesEndingWithSubmitTriggerSingleReceiveIntent() {
        var engine = ReceiveKeyboardScanCapture()
        var now: TimeInterval = 500
        var previous = ""
        var current = ""

        for character in "CN01712" {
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
        XCTAssertEqual(value, "CN01712")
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

        let first = engine.handleTextChange(previous: "", current: "CN00001712\r", now: 600)
        let second = engine.handleTextChange(previous: "", current: "CN00001713\n", now: 600.2)

        guard case let .recognized(firstValue, firstDiagnostics) = first else {
            XCTFail("Expected first terminated scan to be recognized, got \(first)")
            return
        }
        guard case let .recognized(secondValue, secondDiagnostics) = second else {
            XCTFail("Expected second terminated scan to be recognized, got \(second)")
            return
        }

        XCTAssertEqual(firstValue, "CN00001712")
        XCTAssertEqual(secondValue, "CN00001713")
        XCTAssertEqual(firstDiagnostics.reason, "suffix")
        XCTAssertEqual(secondDiagnostics.reason, "suffix")
    }

    func testReceiveScreenStyleClearKeepsConsecutiveScansSeparate() {
        var engine = ReceiveKeyboardScanCapture()
        var fieldText = ""

        fieldText = "CN00001712\t"
        let first = engine.handleTextChange(previous: "", current: fieldText, now: 700)
        guard case let .recognized(firstValue, _) = first else {
            XCTFail("Expected first receive-screen scan to be recognized, got \(first)")
            return
        }
        fieldText = ""

        fieldText = "CN00001713\t"
        let second = engine.handleTextChange(previous: "", current: fieldText, now: 700.2)
        guard case let .recognized(secondValue, _) = second else {
            XCTFail("Expected second receive-screen scan to be recognized, got \(second)")
            return
        }

        XCTAssertEqual(firstValue, "CN00001712")
        XCTAssertEqual(secondValue, "CN00001713")
    }
}
