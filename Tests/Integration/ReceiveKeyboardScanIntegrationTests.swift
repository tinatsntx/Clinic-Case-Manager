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

            guard case let .typedSubmit(typed) = typedReturn(number) else {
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

    func testAllReceiveInputsAgreeOnAmbiguousAndCleanReadings() {
        let openZero = receiveRow("CN001234-0")
        let closedTwo = receiveRow("CN001234-02", status: "Completed")
        let otherBase = receiveRow("CN123456")
        let shortBase = receiveRow("CN0012")
        let openTwo = receiveRow("CN001234-02")
        let closedVariant = [openZero, closedTwo, otherBase, shortBase]
        let openVariant = [openTwo, otherBase, shortBase]

        assertReceivePaths("CN001234-0 2", rows: closedVariant, keys: ["001234-0"], choices: [openZero])
        assertReceivePaths("CN001234-0 20251126", rows: closedVariant, keys: ["001234-0"], choices: [openZero])
        assertReceivePaths("CN001234-0 11/26/2025", rows: closedVariant, keys: ["001234-0"], choices: [openZero])
        assertReceivePaths("CN001234-0 123456", rows: closedVariant, keys: ["001234-0"], choices: [openZero])
        assertReceivePaths("CN0012 34-02", rows: openVariant, keys: ["0012"], choices: [shortBase])
        assertReceivePaths("CN-001234-02", rows: openVariant, keys: ["001234-02"], choices: [openTwo], automatic: openTwo)
        assertReceivePaths("CN001234-0", rows: closedVariant, keys: ["001234-0"], choices: [openZero], automatic: openZero)
        assertReceivePaths("CN001234-02", rows: closedVariant, keys: ["001234-02"], choices: [openZero])
        assertReceivePaths("CN001234-02", rows: openVariant, keys: ["001234-02"], choices: [openTwo], automatic: openTwo)
    }

    func testOtherTextKeepsItsBoundariesAcrossReceivePaths() {
        let open = receiveRow("CN001234-0")
        let second = receiveRow("CN123456")
        let rows = [open, second]
        assertReceivePaths("123456 CN001234-0", rows: rows, keys: ["001234-0"], choices: [open])
        assertReceivePaths("CN001234-0_2", rows: rows, keys: ["001234-0"], choices: [open])
        assertReceivePaths("CN001234-0#2", rows: rows, keys: ["001234-0"], choices: [open])
        assertReceivePaths("CN001234-0 １２３４５６", rows: rows, keys: ["001234-0"], choices: [open])
        assertReceivePaths("CN001234-0 CN123456", rows: rows, keys: ["001234-0", "123456"], choices: rows)
        assertReceivePaths("CN001234-0 CN987654", rows: rows, keys: ["001234-0", "987654"], choices: [open])
        assertReceivePaths("CASE: CN001234-0 DATE: 20251126", rows: rows, keys: ["001234-0"], choices: [open], automatic: open)

        var hardware = ReceiveKeyboardScanCapture()
        let event = hardware.handleTextChange(previous: "", current: "CN001234-0\t2\r", now: 1)
        guard case let .recognized(scanned, _) = event else { return XCTFail("Expected hardware scan with internal tab") }
        XCTAssertEqual(scanned, "CN001234-0\t2")
        XCTAssertNil(ReceiveKnownCaseIndex.automaticMatch(query: scanned, openMatches: [open], rows: rows))
    }

    func testBareTypedFragmentsKeepTheirBoundaries() {
        let literal = receiveRow("CN0012")
        let joined = receiveRow("CN001234")
        let rows = [literal, joined]
        for raw in ["0012 34", "0012_34", "0012#34"] {
            guard case let .typedSubmit(typed) = typedReturn(raw) else {
                return XCTFail("Expected typed Return for \(raw)")
            }
            let matches = CDLCaseSearchService.receiveLookupMatches(query: typed, rows: rows)
            XCTAssertEqual(matches.map(\.id), [literal.id], raw)
            XCTAssertNil(ReceiveKnownCaseIndex.automaticMatch(query: typed, openMatches: matches, rows: rows), raw)
        }
    }

    private func assertReceivePaths(
        _ raw: String,
        rows: [CDLCaseLog],
        keys: Set<String>,
        choices: [CDLCaseLog],
        automatic: CDLCaseLog? = nil
    ) {
        let camera = ReceiveCameraScanSelector.reading(from: [raw], index: ReceiveKnownCaseIndex(rows: rows))
        XCTAssertEqual(Set(ReceiveBarcodeNormalizer.observedCaseKeys(in: raw).map(\.key)), keys, raw)
        XCTAssertEqual(Set(camera.candidates.map(\.value)), Set(choices.compactMap(\.docCaseId)), raw)
        XCTAssertEqual(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: camera.candidates), automatic?.docCaseId, raw)

        var hardware = ReceiveKeyboardScanCapture()
        let event = hardware.handleTextChange(previous: "", current: "]C1\(raw)\r", now: 1)
        guard case let .recognized(scanned, _) = event else { return XCTFail("Expected hardware scan for \(raw)") }
        guard case let .typedSubmit(typed) = typedReturn(raw) else { return XCTFail("Expected typed Return for \(raw)") }
        let openRows = rows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)
        for query in [scanned, typed] {
            let matches = CDLCaseSearchService.receiveLookupMatches(query: query, rows: openRows)
            XCTAssertEqual(Set(matches.map(\.id)), Set(choices.map(\.id)), query)
            XCTAssertEqual(
                ReceiveKnownCaseIndex.automaticMatch(query: query, openMatches: matches, rows: rows)?.id,
                automatic?.id,
                query
            )
        }
    }

    func testAllReceiveInputsFindOpenSiblingsByCompleteBase() {
        for base in ["12345", "012345", "1234567"] {
            let closed = receiveRow("CN\(base)-01", status: "Completed")
            let open = receiveRow("CN\(base)-02")
            let otherRows = [receiveRow("CN\(base)6-02"), receiveRow("CN0\(base)-02")]
            let openRows = [open] + otherRows
            let rows = [closed] + openRows
            let raw = "CN\(base)-01"

            let camera = ReceiveCameraScanSelector.reading(from: [raw], index: ReceiveKnownCaseIndex(rows: rows))
            XCTAssertEqual(camera.candidates.map(\.value), ["CN\(base)-02"], raw)
            XCTAssertTrue(camera.unmatchedCaseNumbers.isEmpty, raw)
            XCTAssertNil(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: camera.candidates), raw)

            var hardware = ReceiveKeyboardScanCapture()
            let event = hardware.handleTextChange(previous: "", current: "\(raw)\r", now: 1)
            guard case let .recognized(scanned, _) = event else { return XCTFail("Expected hardware scan for \(raw)") }
            guard case let .typedSubmit(typed) = typedReturn("\(base)-01") else {
                return XCTFail("Expected typed Return for \(base)-01")
            }
            for query in [scanned, typed] {
                let matches = CDLCaseSearchService.receiveLookupMatches(query: query, rows: openRows)
                XCTAssertEqual(matches.map(\.id), [open.id], query)
                XCTAssertNil(ReceiveKnownCaseIndex.automaticMatch(query: query, openMatches: matches, rows: rows), query)
                XCTAssertTrue(CDLCaseSearchService.receiveLookupMatches(query: query, rows: otherRows).isEmpty, query)
            }
        }
    }

    private func typedReturn(_ number: String) -> ReceiveScanCaptureEvent {
        var keyboard = ReceiveKeyboardScanCapture()
        var text = ""
        for (offset, character) in number.enumerated() {
            let previous = text
            text.append(character)
            _ = keyboard.handleTextChange(previous: previous, current: text, now: Double(offset) * 0.2)
        }
        return keyboard.handleSubmit(current: text, now: Double(number.count) * 0.2)
    }

    private func receiveRow(_ number: String, status: String = "at-CDL") -> CDLCaseLog {
        CDLCaseLog(direction: "Outgoing", status: status, provider: "Synthetic Provider",
                   patientId: "SYNTHETIC, S0001", caseType: "Crown", docCaseId: number)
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
