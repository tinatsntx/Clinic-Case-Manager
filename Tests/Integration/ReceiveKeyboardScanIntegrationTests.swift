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
        XCTAssertEqual(value, "]C1CN001234-1")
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
            XCTAssertEqual(scanned, "]C1CN" + number)

            guard case let .typedSubmit(typed) = typedReturn(number) else {
                return XCTFail("Expected a typed submit for \(number)")
            }
            XCTAssertEqual(typed, number)

            let camera = ReceiveCameraScanSelector.reading(from: [scanned], index: index)
            XCTAssertEqual(camera.candidates.map(\.value), ["001234-02"], number)
            XCTAssertEqual(
                ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: camera.candidates),
                shouldSelect ? scanned : nil,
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

    func testAllReceivePathsRequireAWholeStrictToken() {
        let zero = receiveRow("CN001234-0")
        let closedTwo = receiveRow("CN001234-02", status: "Completed")
        let two = receiveRow("CN001234-02")
        let bare = receiveRow("123456")
        let short = receiveRow("CN0012")
        let long = receiveRow("CN00123456")
        let closedVariant = [zero, closedTwo, bare, short, long]
        let openVariant = [two, bare, short]

        for raw in [
            "CN001234-0|123456", "CN001234-0+123456", "CN001234-0/123456", "123456/CN001234-0",
            "CN001234-0 2", "CN001234-0\t2", "CN001234-0 20251126", "CN001234-0 11/26/2025",
            "CN001234-0_2", "CN001234-0#2", "CN001234-0 １２３４５６", "CN001234-0 CN987654",
            "CASE: CN001234-0 DATE: 20251126"
        ] {
            assertReceivePaths(raw, rows: closedVariant, choices: [zero])
        }
        for raw in ["CN001234 - 02", "C N001234-02", "CN001234-\n02", "CN001234–02", "CN001234—02"] {
            assertReceivePaths(raw, rows: openVariant, choices: [two])
        }
        assertReceivePaths("CN0012 34-02", rows: openVariant, choices: [short])
        assertReceivePaths("CN001234-0 CN123456", rows: closedVariant, choices: [zero, bare])
        assertReceivePaths("]00123456", rows: closedVariant, choices: [long])

        for raw in ["CN001234-02", "CN-001234-02", "cn001234-02", "]C1CN001234-02", "CN001234-02\r\n"] {
            assertReceivePaths(raw, rows: openVariant, choices: [two], automatic: two)
        }
        assertReceivePaths("CN001234-0", rows: closedVariant, choices: [zero], automatic: zero)
        assertReceivePaths("CN001234-02", rows: closedVariant, choices: [zero])
        assertReceivePaths("123456", rows: closedVariant, choices: [bare], automatic: bare)
        let aimStored = receiveRow("]Q3CN001234-02")
        assertReceivePaths("CN001234-02", rows: [aimStored], choices: [aimStored], automatic: aimStored)
    }

    func testAutomaticBaseLengthsMatchTheLegacyDocumentParser() {
        for number in ["CN0123", "CN12345", "CN00001712", "CN000001712", "CN123456789012-123"] {
            XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: number), number)
            let row = receiveRow(number)
            assertReceivePaths(number, rows: [row], choices: [row], automatic: row)
        }

        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: "CN123"))
        for number in ["CN123", "CN001234-1234", "CN001234-12345678"] {
            let row = receiveRow(number)
            assertReceivePaths(number, rows: [row], choices: [row])
        }
    }

    func testSplitStoredIDIsOnlyReachableThroughAnExplicitChoice() throws {
        let split = receiveRow("CN0012_34-02")
        let short = receiveRow("CN0012")
        let rows = [split, short]
        assertReceivePaths("CN001234-02", rows: rows, choices: [split])
        assertReceivePaths("CN0012_34-02", rows: rows, choices: [short])

        let reading = ReceiveCameraScanSelector.reading(from: ["CN001234-02"], index: ReceiveKnownCaseIndex(rows: rows))
        let choice = try XCTUnwrap(reading.candidates.first?.choice)
        XCTAssertEqual(choice.value, split.docCaseId)
        XCTAssertEqual(ReceiveKnownCaseIndex.explicitMatch(rowID: choice.id, rows: rows)?.id, split.id)
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: choice.id, rows: [short]))
    }

    @MainActor
    func testDuplicateCaseNumberDiagnosticsAndCameraConfirmationUseFullNumber() {
        let selected = receiveRow("CN001234-02")
        let duplicate = receiveRow("001234–02")
        let otherSuffix = receiveRow("CN001234-03")
        let closed = receiveRow("cn001234-03", status: "Completed")
        let unnumbered = receiveRow(" ")
        let rows = [selected, duplicate, otherSuffix, closed, unnumbered]
        let open = rows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)

        XCTAssertEqual(EarlierStoreFinder.duplicateCounts(in: rows), .init(open: 1, all: 2))
        XCTAssertTrue(ReceiveKnownCaseIndex.needsExplicitConfirmation(for: selected, among: open))
        XCTAssertFalse(ReceiveKnownCaseIndex.needsExplicitConfirmation(for: otherSuffix, among: open))
        XCTAssertNil(ReceiveKnownCaseIndex.automaticMatch(query: "CN001234-02", openMatches: [selected], rows: rows))
        XCTAssertNil(ReceiveKnownCaseIndex.automaticMatch(query: "CN001234-03", openMatches: [otherSuffix], rows: rows))
        XCTAssertEqual(ReceiveKnownCaseIndex.explicitMatch(rowID: selected.id, rows: rows)?.id, selected.id)
    }

    func testComboEntryKeepsEnDashRowIdentityAndDoesNotRetarget() {
        let selected = receiveRow("CN001234–02")
        selected.caseType = CDLCaseClassificationService.dentureRPDComboCaseType
        XCTAssertFalse(CDLCaseComponentService.outstandingComponents(for: selected).isEmpty)
        let sameFamily = receiveRow("CN001234-02")
        let formerlyCompacted = receiveRow("CN00123402")
        let rows = [sameFamily, formerlyCompacted, selected]
        assertReceivePaths("CN001234–02", rows: rows, choices: [sameFamily, selected])
        XCTAssertEqual(ReceiveKnownCaseIndex.explicitMatch(rowID: selected.id, rows: rows)?.id, selected.id)
        selected.status = "Completed"
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: selected.id, rows: rows))
    }

    func testFullReturnConfirmationRejectsAClosedOrAlreadyReceivedSelection() {
        let selected = receiveRow("CN001234-01")
        let sibling = receiveRow("CN001234-02")
        let rowID = selected.id
        let rows = [sibling, selected]
        XCTAssertEqual(ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: rows)?.id, rowID)
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: [sibling]))

        selected.status = "Completed"
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: rows))

        selected.status = "rework"
        let existingReceipt = Date(timeIntervalSince1970: 1_700_000_000)
        selected.receivedFromCdlAt = existingReceipt
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: rowID, rows: rows))
        XCTAssertEqual(selected.receivedFromCdlAt, existingReceipt)
        XCTAssertNil(sibling.receivedFromCdlAt)
    }

    func testComponentConfirmationRejectsAStaleChoiceAndPreservesReceiptDates() throws {
        let row = receiveRow("CN001234-01")
        row.caseType = CDLCaseClassificationService.dentureRPDComboCaseType
        let components = CDLCaseComponentService.outstandingComponents(for: row)
        let first = try XCTUnwrap(components.first)
        let remaining = try XCTUnwrap(components.dropFirst().first)
        let firstDate = Date(timeIntervalSince1970: 1_700_000_000)
        let laterDate = firstDate.addingTimeInterval(60)
        XCTAssertTrue(CDLCaseComponentService.recordPartialReturn(
            componentKey: first.key, on: row, receivedAt: firstDate, note: nil
        ))
        let records = CDLCaseComponentService.partialReturnRecords(for: row)
        XCTAssertEqual(records.map(\.receivedAt), [firstDate])
        let notes = row.notes

        XCTAssertEqual(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row])?.id, row.id)
        XCTAssertFalse(CDLCaseComponentService.recordPartialReturn(
            componentKey: first.key, on: row, receivedAt: laterDate, note: "Duplicate"
        ))
        XCTAssertEqual(CDLCaseComponentService.partialReturnRecords(for: row), records)
        XCTAssertEqual(row.notes, notes)
        XCTAssertEqual(CDLCaseComponentService.outstandingComponents(for: row), [remaining])

        row.status = "Completed"
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row]))
        XCTAssertFalse(CDLCaseComponentService.recordPartialReturn(
            componentKey: remaining.key, on: row, receivedAt: laterDate, note: "Closed case"
        ))
        XCTAssertNil(row.receivedFromCdlAt)

        row.status = "rework"
        row.receivedFromCdlAt = firstDate
        XCTAssertNil(ReceiveKnownCaseIndex.explicitMatch(rowID: row.id, rows: [row]))
        XCTAssertFalse(CDLCaseComponentService.recordPartialReturn(
            componentKey: remaining.key, on: row, receivedAt: laterDate, note: "Previously received"
        ))
        XCTAssertEqual(row.receivedFromCdlAt, firstDate)
        XCTAssertEqual(CDLCaseComponentService.partialReturnRecords(for: row), records)
        XCTAssertEqual(row.notes, notes)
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
        choices: [CDLCaseLog],
        automatic: CDLCaseLog? = nil
    ) {
        let camera = ReceiveCameraScanSelector.reading(from: [raw], index: ReceiveKnownCaseIndex(rows: rows))
        XCTAssertEqual(Set(camera.candidates.map(\.choice.id)), Set(choices.map(\.id)), raw)
        XCTAssertEqual(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: camera.candidates), automatic.map { _ in raw }, raw)

        var hardware = ReceiveKeyboardScanCapture()
        let event = hardware.handleTextChange(previous: "", current: raw + "\r", now: 1)
        guard case let .recognized(scanned, _) = event else { return XCTFail("Expected hardware scan for \(raw)") }
        // Simulate a manual field submission independently of the wedge's
        // terminator callback, including whitespace pasted into the input.
        var keyboard = ReceiveKeyboardScanCapture()
        _ = keyboard.handleSubmit(current: "", now: 0)
        guard case let .typedSubmit(typed) = keyboard.handleSubmit(current: raw, now: 1) else {
            return XCTFail("Expected typed Return for \(raw)")
        }
        XCTAssertEqual(scanned, raw.trimmingCharacters(in: .whitespacesAndNewlines))
        XCTAssertEqual(scanned, typed)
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
        for base in ["0123", "12345", "012345", "1234567", "00001712", "000001712"] {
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

        let rows = [receiveRow("CN00001712"), receiveRow("CN00001713")]
        for (value, expected) in zip([firstValue, secondValue], rows) {
            let matches = CDLCaseSearchService.receiveLookupMatches(query: value, rows: rows)
            XCTAssertEqual(ReceiveKnownCaseIndex.automaticMatch(query: value, openMatches: matches, rows: rows)?.id, expected.id)
        }
    }

    func testSelectedSubmitChecksAvailabilityPhotoComponentAndReturnedNote() {
        let row = receiveRow("CN990084-01")
        let selection = ReceiveSubmitDecision.Selection(rowID: row.id, source: .explicitRow)
        func action(
            rows: [CDLCaseLog] = [], hasPhoto: Bool = true, photoRequired: Bool = true,
            comboOutstanding: Bool = false, disposition: CDLReceiveDisposition = .completed, note: String = ""
        ) -> ReceiveSubmitDecision.Action {
            ReceiveSubmitDecision.action(
                selection: selection, lookupInput: "", openRows: rows,
                hasPhoto: hasPhoto, photoRequired: photoRequired, hasOutstandingComponents: comboOutstanding,
                disposition: disposition, note: note
            )
        }

        XCTAssertEqual(action(), .unavailable)
        XCTAssertEqual(action(rows: [row], hasPhoto: false, comboOutstanding: true), .addPhoto)
        XCTAssertEqual(action(rows: [row], comboOutstanding: true, disposition: .returned), .chooseComponent)
        XCTAssertEqual(action(rows: [row], disposition: .returned, note: "  "), .addNote)
        XCTAssertEqual(action(rows: [row], disposition: .returned, note: "Synthetic fit issue"), .receive(row.id))
        XCTAssertEqual(action(rows: [row], hasPhoto: false, photoRequired: false), .receive(row.id))
    }

    func testSubmitRequiresExplicitChoiceForSharedNumbers() {
        let row = receiveRow("CN990084-01")
        let sibling = receiveRow("cn990084-01")
        let differentSuffix = receiveRow("CN990084-02")
        let shared = ReceiveSubmitDecision.Selection(rowID: row.id, source: .sharedNumberLookup)
        let chip = ReceiveSubmitDecision.Selection(rowID: row.id, source: .cameraChip)
        let explicit = ReceiveSubmitDecision.Selection(rowID: row.id, source: .explicitRow)
        func action(_ selection: ReceiveSubmitDecision.Selection, rows: [CDLCaseLog]) -> ReceiveSubmitDecision.Action {
            ReceiveSubmitDecision.action(
                selection: selection, lookupInput: "", openRows: rows,
                hasPhoto: true, photoRequired: true, hasOutstandingComponents: false,
                disposition: .completed, note: ""
            )
        }

        XCTAssertEqual(action(chip, rows: [row, sibling, differentSuffix]), .chooseRow)
        XCTAssertEqual(action(explicit, rows: [row, sibling]), .chooseRow)
        XCTAssertEqual(action(chip, rows: [row, differentSuffix]), .receive(row.id))
        XCTAssertEqual(action(shared, rows: [row, sibling, differentSuffix]), .chooseRow)
        XCTAssertEqual(action(shared, rows: [row, differentSuffix]), .chooseRow)
        XCTAssertEqual(action(shared, rows: [sibling, differentSuffix]), .unavailable)
        XCTAssertEqual(
            ReceiveKnownCaseIndex.openRowsSharingNumber(with: row, among: [row, sibling, differentSuffix]).map(\.id),
            [row.id, sibling.id]
        )
    }

    func testSubmitKeepsSingleOpenMatchWithReceivedDuplicateAtRowChoice() {
        let number = "CN990084-01"
        let open = receiveRow(number)
        let received = receiveRow(number, status: "Completed")
        received.receivedFromCdlAt = .now
        let rows = [open, received]
        let openMatches = CDLCaseSearchService.receiveLookupMatches(
            query: number, rows: rows.filter(CDLCaseWorkflowService.isAwaitingCDLReturn)
        )
        XCTAssertEqual(openMatches.map(\.id), [open.id])
        XCTAssertNil(ReceiveKnownCaseIndex.automaticMatch(query: number, openMatches: openMatches, rows: rows))

        let selection = ReceiveSubmitDecision.Selection(rowID: open.id, source: .confirmLookup)
        XCTAssertEqual(
            ReceiveSubmitDecision.action(
                selection: selection, lookupInput: number, openRows: openMatches,
                hasPhoto: true, photoRequired: true, hasOutstandingComponents: false,
                disposition: .completed, note: ""
            ),
            .chooseRow
        )
    }

    func testSharedNumberRowsUseLookupSuffixInsteadOfAnotherDuplicateInFamily() {
        let first = receiveRow("CN990084-01")
        let duplicate = receiveRow("CN990084-01")
        let differentSuffix = receiveRow("CN990084-02")
        let query = "CN990084-02"
        let matches = CDLCaseSearchService.receiveLookupMatches(query: query, rows: [first, duplicate, differentSuffix])
        XCTAssertEqual(matches.map(\.id), [first.id, duplicate.id, differentSuffix.id])
        XCTAssertEqual(
            ReceiveKnownCaseIndex.openRowsSharingNumber(matching: query, among: matches).map(\.id),
            [differentSuffix.id]
        )
        XCTAssertEqual(
            ReceiveKnownCaseIndex.openRowsSharingNumber(matching: "990084-01", among: matches).map(\.id),
            [first.id, duplicate.id]
        )
    }

    func testClearedSelectionSubmitsNewLookupAndRepeatedSubmitDoesNotReceiveAgain() {
        let row = receiveRow("CN990084-01")
        let chip = ReceiveSubmitDecision.Selection(rowID: row.id, source: .cameraChip)
        func action(
            _ selection: ReceiveSubmitDecision.Selection?, input: String = ""
        ) -> ReceiveSubmitDecision.Action {
            ReceiveSubmitDecision.action(
                selection: selection, lookupInput: input, openRows: [row],
                hasPhoto: true, photoRequired: true, hasOutstandingComponents: false,
                disposition: .completed, note: ""
            )
        }

        XCTAssertEqual(action(chip), .receive(row.id))
        XCTAssertEqual(action(nil, input: "CN990085-01"), .submitLookup)
        row.status = "Completed"
        row.receivedFromCdlAt = .now
        XCTAssertEqual(action(nil), .idle)
        XCTAssertEqual(action(chip), .unavailable)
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
