import XCTest
@testable import ClinicCaseManagerAgent

final class ReceiveBarcodeScanServiceTests: XCTestCase {
    func testReceiveRejectsGuessedLetterSuffixAndDoctorNumber() {
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("CN001234-HO"), "")
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("CN001234-1O"), "")
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("DOC00987"), "")
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("CN001234-1"), "CN001234-1")
    }

    func testDefaultCaptureThresholdsMatchHardwareScannerBehavior() {
        let config = ReceiveScanCaptureConfig()

        XCTAssertEqual(config.rapidInterKeyThreshold, 0.05, accuracy: 0.001)
        XCTAssertEqual(config.idleFinalizeThreshold, 0.09, accuracy: 0.001)
        XCTAssertEqual(config.duplicateWindow, 0.75, accuracy: 0.001)
    }

    func testSlowTypedReturnKeepsBareNumberForLookup() {
        var engine = ReceiveKeyboardScanCapture()
        var text = ""
        for (index, character) in "870254".enumerated() {
            let old = text
            text.append(character)
            _ = engine.handleTextChange(previous: old, current: text, now: Double(index) * 0.35)
        }
        XCTAssertEqual(engine.finalizeAfterIdle(current: text, now: 2.8), .none)
        XCTAssertEqual(engine.handleSubmit(current: text, now: 3), .typedSubmit(value: text))
    }

    func testRepeatedTypedReturnNeverEmitsScannerEvent() {
        var engine = ReceiveKeyboardScanCapture()
        var value = ""
        for (index, character) in "CN870254-1".enumerated() {
            let previous = value
            value.append(character)
            _ = engine.handleTextChange(previous: previous, current: value, now: Double(index) * 0.35)
        }
        _ = engine.finalizeAfterIdle(current: value, now: 5)
        // Only recognized/duplicate/unknownBarcode events enter scan logging or
        // receiving in the sheet. Repeated Returns must stay in typed lookup.
        for time in [6.0, 6.1, 8.0] {
            XCTAssertEqual(engine.handleSubmit(current: value, now: time), .typedSubmit(value: value))
        }
        _ = engine.handleTextChange(previous: value, current: "", now: 9)
        _ = engine.handleTextChange(previous: "", current: "CN870255-1", now: 10)
        guard case .recognized = engine.handleSubmit(current: "CN870255-1", now: 10.01) else {
            return XCTFail("A fresh real scanner burst must still be recognized")
        }
    }

    func testTypedLookupCanonicalizationCannotBecomeScannerBurst() {
        var engine = ReceiveKeyboardScanCapture()
        XCTAssertEqual(engine.handleSubmit(current: "870254", now: 1), .typedSubmit(value: "870254"))
        XCTAssertEqual(engine.handleTextChange(previous: "870254", current: "CN870254-1", now: 1.01, typedLookupSelection: true), .none)
        XCTAssertEqual(engine.finalizeAfterIdle(current: "CN870254-1", now: 2), .none)
        XCTAssertEqual(engine.handleSubmit(current: "CN870254-1", now: 3), .typedSubmit(value: "CN870254-1"))
    }

    func testFastBareNumberBurstStillFailsCNValidation() {
        var engine = ReceiveKeyboardScanCapture()
        _ = engine.handleTextChange(previous: "", current: "870254", now: 1)
        guard case .unknownBarcode = engine.handleSubmit(current: "870254", now: 1.01) else {
            return XCTFail("Numeric scanner bursts must remain CN-only")
        }
    }

    func testFastCNSubmitStillRecognizesScan() {
        var engine = ReceiveKeyboardScanCapture()
        _ = engine.handleTextChange(previous: "", current: "CN870254-1", now: 1)
        guard case .recognized = engine.handleSubmit(current: "CN870254-1", now: 1.01) else {
            return XCTFail("CN scanner submit must remain recognized")
        }
    }

    func testNormalizerCompactsCaseCode() {
        let normalized = ReceiveBarcodeNormalizer.normalizedScannedInput(" cn 870254 - 1 ")
        XCTAssertEqual(normalized, "CN870254-1")
    }

    func testNormalizerExtractsCNCaseNumberFromLabeledText() {
        XCTAssertEqual(
            ReceiveBarcodeNormalizer.normalizedScannedInput("Case #: CN870254-1"),
            "CN870254-1"
        )
        XCTAssertEqual(
            ReceiveBarcodeNormalizer.normalizedScannedInput("CN 870254 - 1"),
            "CN870254-1"
        )
    }

    func testNormalizerPreservesLeadingZeroes() {
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput(" cn 001234 - 01 "), "CN001234-01")
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("000123456"), "")
    }

    func testNormalizerStripsAIMPrefixAndControlCharacters() {
        let normalized = ReceiveBarcodeNormalizer.normalizedScannedInput("]C1CN870254-1\r\n")
        XCTAssertEqual(normalized, "CN870254-1")
    }

    func testNormalizerRequiresCNPrefix() {
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("8702541", allowNumericFallback: true), "")
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("DOC870254-1"), "")
        XCTAssertEqual(ReceiveBarcodeNormalizer.normalizedScannedInput("C895897-1"), "")
    }

    func testTimingHeuristicRecognizesRapidBurst() {
        var engine = ReceiveKeyboardScanCapture()
        var now: TimeInterval = 10
        var previous = ""
        var current = ""

        for character in "CN870254-1" {
            current.append(character)
            let event = engine.handleTextChange(previous: previous, current: current, now: now)
            XCTAssertEqual(event, .pending)
            previous = current
            now += 0.012
        }

        let final = engine.finalizeAfterIdle(current: current, now: now + 0.25)
        guard case let .recognized(value, diagnostics) = final else {
            XCTFail("Expected scan recognition, got \(final)")
            return
        }
        XCTAssertEqual(value, "CN870254-1")
        XCTAssertEqual(diagnostics.reason, "timing")
    }

    func testTimingHeuristicDoesNotTreatManualTypingAsScan() {
        var engine = ReceiveKeyboardScanCapture()
        var now: TimeInterval = 100
        var previous = ""
        var current = ""

        for character in "CN870254-1" {
            current.append(character)
            _ = engine.handleTextChange(previous: previous, current: current, now: now)
            previous = current
            now += 0.35
        }

        let final = engine.finalizeAfterIdle(current: current, now: now + 0.4)
        XCTAssertEqual(final, .none)
    }

    func testDuplicateSuppressionIgnoresImmediateRepeat() {
        var engine = ReceiveKeyboardScanCapture()
        let first = engine.handleSubmit(current: "CN870254-1", now: 200)
        let duplicate = engine.handleSubmit(current: "CN870254-1", now: 200.4)

        guard case .recognized = first else {
            XCTFail("First scan should be recognized")
            return
        }
        guard case .duplicate = duplicate else {
            XCTFail("Second scan should be suppressed as duplicate")
            return
        }
    }

    func testDuplicateSuppressionAllowsRepeatAfterWindow() {
        var engine = ReceiveKeyboardScanCapture()
        let first = engine.handleSubmit(current: "CN870254-1", now: 200)
        let duplicate = engine.handleSubmit(current: "CN870254-1", now: 200.4)
        let repeatAfterWindow = engine.handleSubmit(current: "CN870254-1", now: 200.8)

        guard case .recognized = first else {
            XCTFail("First scan should be recognized")
            return
        }
        guard case .duplicate = duplicate else {
            XCTFail("Second scan should be suppressed as duplicate")
            return
        }
        guard case .recognized = repeatAfterWindow else {
            XCTFail("Repeat after duplicate window should be recognized")
            return
        }
    }

    func testTerminatorSuffixRecognizesAndStripsScan() {
        var engine = ReceiveKeyboardScanCapture()
        let event = engine.handleTextChange(previous: "", current: "CN001234-01\t", now: 300)

        guard case let .recognized(value, diagnostics) = event else {
            XCTFail("Expected scan recognition from tab suffix, got \(event)")
            return
        }
        XCTAssertEqual(value, "CN001234-01")
        XCTAssertEqual(diagnostics.reason, "suffix")
    }

    func testCameraSelectorIgnoresNumericFallbackValues() {
        let ranked = ReceiveCameraScanSelector.rankedCandidates(from: ["1234567890", "CN870254-1"])
        XCTAssertEqual(ranked.map(\.value), ["CN870254-1"])
    }

    func testCameraSelectorPrefersVisibleCNTextOverNumericBarcodePayload() {
        let ranked = ReceiveCameraScanSelector.rankedCandidates(from: ["1234567890", "Case #: CN870254-1"])

        XCTAssertEqual(ranked.map(\.value), ["CN870254-1"])
        XCTAssertEqual(ReceiveCameraScanSelector.preferredAutoCandidate(from: ranked), "CN870254-1")
    }

    func testCameraSelectorIgnoresSingleNumericCandidate() {
        let ranked = ReceiveCameraScanSelector.rankedCandidates(from: ["1234567890"])
        XCTAssertTrue(ranked.isEmpty)
        XCTAssertNil(ReceiveCameraScanSelector.preferredAutoCandidate(from: ranked))
    }

    func testCameraSelectorAutoSelectsWhenSingleCandidate() {
        let ranked = ReceiveCameraScanSelector.rankedCandidates(from: ["CN870254-1"])
        XCTAssertEqual(ReceiveCameraScanSelector.preferredAutoCandidate(from: ranked), "CN870254-1")
    }

    func testCameraSelectorDoesNotAutoSelectAmbiguousTopCandidates() {
        let ranked = ReceiveCameraScanSelector.rankedCandidates(from: ["CN870254-1", "CN870255-1"])
        XCTAssertNil(ReceiveCameraScanSelector.preferredAutoCandidate(from: ranked))
    }

    func testCameraSelectorAutoSelectsWhenTopCandidateClearlyHigherPriority() {
        let ranked = ReceiveCameraScanSelector.rankedCandidates(from: ["CN870254-1", "AB123456"])
        XCTAssertEqual(ranked.map(\.value), ["CN870254-1"])
        XCTAssertEqual(ReceiveCameraScanSelector.preferredAutoCandidate(from: ranked), "CN870254-1")
    }

    func testCameraSelectorReturnsOnlyKnownOpenCNCase() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["DH935702-1", "DC935702-1", "CN935702-1", "CN111111-1"],
            knownCaseNumbers: ["CN935702-1", "CN222222-1"]
        )

        XCTAssertEqual(ranked.map(\.value), ["CN935702-1"])
    }

    func testCameraSelectorResolvesMissingSuffixOnlyWhenKnownFamilyIsUnique() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN935702"],
            knownCaseNumbers: ["CN935702-1", "CN222222-1"]
        )

        XCTAssertEqual(ranked.map(\.value), ["CN935702-1"])
    }

    func testCameraSelectorRejectsAmbiguousMissingSuffix() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN935702"],
            knownCaseNumbers: ["CN935702-1", "CN935702-2"]
        )

        XCTAssertTrue(ranked.isEmpty)
    }

    func testCameraSelectorDoesNotRepairMissingOrWrongDigits() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["CN93570", "CN935703-1"],
                knownCaseNumbers: ["CN935702-1"]
            ).isEmpty
        )
    }

    func testCameraSelectorMatchesBareDigitsOnlyForKnownOpenCase() {
        XCTAssertEqual(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["Case #: 870254-1"],
                knownCaseNumbers: ["CN870254-1", "CN222222-1"]
            ).map(\.value),
            ["CN870254-1"]
        )
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["555123", "870254-2", "8702541"],
                knownCaseNumbers: ["CN870254-1"]
            ).isEmpty
        )
    }

    func testCameraSelectorFindsOpenCaseStoredWithoutCNPrefix() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN870254-1"],
            knownCaseNumbers: ["870254-1"]
        )
        XCTAssertEqual(ranked.map(\.value), ["870254-1"])
        XCTAssertEqual(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: ranked), "870254-1")
    }

    func testCameraSelectorSeesBothCasesInOneTextBlockWithoutAutoSelecting() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN870254-1   CN870255-1"],
            knownCaseNumbers: ["CN870254-1", "CN870255-1"]
        )
        XCTAssertEqual(Set(ranked.map(\.value)), ["CN870254-1", "CN870255-1"])
        XCTAssertNil(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: ranked))
    }

    func testCameraSelectorRanksLabeledCNFirstButLeavesTwoOpenCasesToChips() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN870254-1", "870255-1"],
            knownCaseNumbers: ["CN870254-1", "CN870255-1"]
        )
        XCTAssertEqual(ranked.first?.value, "CN870254-1")
        XCTAssertNil(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: ranked))
    }

    func testCameraSelectorNeverAutoSelectsBetweenTwoLabeledOpenCases() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN870254-1", "CN870255"],
            knownCaseNumbers: ["CN870254-1", "CN870255"]
        )
        XCTAssertEqual(ranked.count, 2)
        XCTAssertNil(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: ranked))
    }

    func testCameraSelectorKeepsSuffixWrappedOntoNextLine() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["CN 935702\n-2"],
                // The wrapped -2 must not truncate to the exact base or
                // substitute -1. A sole base is now an intentional fallback.
                knownCaseNumbers: ["CN935702", "CN935702-1"]
            ).isEmpty
        )
        XCTAssertEqual(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["Case 935702\n-2"],
                knownCaseNumbers: ["CN935702", "CN935702-2"]
            ).map(\.value),
            ["CN935702-2"]
        )
    }

    func testCameraSelectorDoesNotFoldMisreadPunctuationIntoAnotherCase() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["CN870254.1"],
                knownCaseNumbers: ["CN8702541"]
            ).isEmpty
        )
        XCTAssertEqual(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["8702"],
                knownCaseNumbers: ["CN8702"]
            ).map(\.value),
            ["CN8702"]
        )
    }

    func testCameraSelectorDoesNotReadMisreadSuffixAsUnsuffixedCase() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["870254.1", "CN870254.1", "CN 870254 / 1"],
                knownCaseNumbers: ["CN870254"]
            ).isEmpty
        )
    }

    func testCameraSelectorIgnoresDigitsContinuingAnotherNumber() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["CN870254 / 935702", "870254 - 935702"],
                knownCaseNumbers: ["CN935702"]
            ).isEmpty
        )
    }

    func testCameraSelectorIgnoresSpacedDoctorLabels() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["D O C 935702", "D H 935702-1", "D O C:       935702"],
                knownCaseNumbers: ["CN935702", "CN935702-1"]
            ).isEmpty
        )
    }

    func testCameraSelectorIgnoresDigitsAttachedToOtherPrefixes() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["DH935702-1", "DOC935702", "AB935702-1"],
                knownCaseNumbers: ["CN935702-1"]
            ).isEmpty
        )
    }

    func testCameraSelectorIgnoresBareDigitsAfterOtherIdentifierLabels() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["DOC: 935702", "ZIP 935702-1", "Phone 935702-1", "DOB 935702-1"],
                knownCaseNumbers: ["CN935702-1"]
            ).isEmpty
        )
    }

    func testCameraSelectorBareDigitsDoNotCompleteMissingSuffix() {
        XCTAssertTrue(
            ReceiveCameraScanSelector.rankedKnownCandidates(
                from: ["935702"],
                knownCaseNumbers: ["CN935702-1"]
            ).isEmpty
        )
    }

    func testCameraSelectorKeepsMixedStoredFormatsAmbiguous() {
        let ranked = ReceiveCameraScanSelector.rankedKnownCandidates(
            from: ["CN870254-1   CN870255-1"],
            knownCaseNumbers: ["870254-1", "CN870255-1"]
        )
        XCTAssertEqual(Set(ranked.map(\.value)), ["870254-1", "CN870255-1"])
        XCTAssertNil(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: ranked))
    }

    func testLabeledSuffixFindsSoleStoredBaseWithOrWithoutCN() {
        for stored in ["123456", "CN123456", "cn 123456", "CN123_456"] {
            for raw in ["Case #: CN 123456 - 1", "CN123456\n-1"] {
                let result = reading([raw], open: [stored])
                XCTAssertEqual(result.candidates.map(\.value), [stored])
                XCTAssertTrue(result.unmatchedCaseNumbers.isEmpty)
                XCTAssertEqual(ReceiveCameraScanSelector.preferredKnownAutoCandidate(from: result.candidates), stored)
                if let candidate = result.candidates.first {
                    XCTAssertFalse(ReceiveCameraScanSelector.isExactLabeledMatch(candidate))
                }
            }
        }
    }

    func testExactLabeledSuffixWinsOverStoredBaseAndOtherSuffix() {
        let result = reading(["CN123456-1"], open: ["123456", "CN123456-1", "CN123456-2"])
        XCTAssertEqual(result.candidates.map(\.value), ["CN123456-1"])
        XCTAssertTrue(ReceiveCameraScanSelector.isExactLabeledMatch(result.candidates[0]))
        XCTAssertEqual(reading(["CN123456"], open: ["123456", "CN123456-1"]).candidates.map(\.value), ["123456"])
    }

    func testReverseFallbackRejectsCompetingSuffixAndDuplicateRows() {
        for numbers in [
            ["123456", "CN123456-2"],
            ["123456", "CN123456"],
            ["123456", "CN123_456"],
            ["123456", "CN_123456"],
            ["123456", "123456"],
            ["CN123456-1", "123456-1"]
        ] {
            let result = reading(["CN123456-1"], open: numbers)
            XCTAssertTrue(result.candidates.isEmpty, "Must require manual choice: \(numbers)")
            XCTAssertEqual(result.unmatchedCaseNumbers, ["CN123456-1"])
        }
        // Duplicate rows cannot collapse into a unique original-direction family.
        XCTAssertTrue(reading(["CN123456"], open: ["123456-1", "CN123456-1"]).candidates.isEmpty)
    }

    func testAllCaseContextBlocksFallbackPastExactOrCompetingNonOpenRows() {
        for all in [
            ["123456", "CN123456-1"], // exact received/closed case
            ["123456", "CN123_456-1"], // canonical exact with saved formatting
            ["123456", "CN123456-2"], // another family member, even if closed
            ["123456", "CN123456"], // duplicate base across statuses
            ["123456", "CN123_456"],
            ["123456", "CN_123456"]
        ] {
            let index = ReceiveKnownCaseIndex(knownCaseNumbers: ["123456"], allCaseNumbers: all)
            let result = ReceiveCameraScanSelector.reading(from: ["CN123456-1"], index: index)
            XCTAssertTrue(result.candidates.isEmpty)
            XCTAssertEqual(result.unmatchedCaseNumbers, ["CN123456-1"])
        }
        let originalDirection = ReceiveKnownCaseIndex(
            knownCaseNumbers: ["CN123456-1"], allCaseNumbers: ["CN123456", "CN123456-1"]
        )
        XCTAssertTrue(ReceiveCameraScanSelector.reading(from: ["CN123456"], index: originalDirection).candidates.isEmpty)
    }

    func testReverseFallbackNeverSubstitutesDifferentSuffixOrLongerNumber() {
        for stored in ["CN123456-2", "1234567", "CN1234567-1", "CN123457"] {
            XCTAssertTrue(reading(["CN123456-1"], open: [stored]).candidates.isEmpty)
        }
        XCTAssertEqual(
            reading(["CN123456-1"], open: ["123456", "CN1234567-1"]).candidates.map(\.value),
            ["123456"]
        )
    }

    func testReverseFallbackRequiresCompleteLabeledCN() {
        for raw in [
            "123456-1", "DOC123456-1", "DH123456-1", "DC123456-1",
            "CN123456-1O", "CN123456-HO", "CN123456.1", "CN123456-1.2",
            "CN 123456 – 1 / 2", "CN123456-1-2", "CN1234567-1",
            "CN123456_1", "CN123456-1_2"
        ] {
            XCTAssertTrue(reading([raw], open: ["123456"]).candidates.isEmpty, raw)
        }
    }

    private func reading(_ raw: [String], open: [String]) -> ReceiveCameraScanReading {
        ReceiveCameraScanSelector.reading(from: raw, index: ReceiveKnownCaseIndex(knownCaseNumbers: open))
    }

    func testCameraReadingReportsLabeledCaseThatIsNotOpen() {
        let result = reading(["CN555666"], open: ["CN100200"])
        XCTAssertTrue(result.candidates.isEmpty)
        XCTAssertEqual(result.unmatchedCaseNumbers, ["CN555666"])
        XCTAssertEqual(reading(["CN 555666 - 2"], open: []).unmatchedCaseNumbers, ["CN555666-2"])
    }

    func testCameraReadingStaysQuietWhileAnOpenCaseIsInView() {
        let result = reading(["CN100200", "CN555666"], open: ["CN100200"])
        XCTAssertEqual(result.candidates.map(\.value), ["CN100200"])
        XCTAssertTrue(result.unmatchedCaseNumbers.isEmpty)
    }

    func testCameraReadingDoesNotReportBareDigitsOrMisreadSuffixes() {
        XCTAssertTrue(reading(["555666"], open: ["CN100200"]).unmatchedCaseNumbers.isEmpty)
        XCTAssertTrue(reading(["CN555666.1"], open: ["CN100200"]).unmatchedCaseNumbers.isEmpty)
        XCTAssertTrue(reading(["DOC 555666"], open: ["CN100200"]).unmatchedCaseNumbers.isEmpty)
    }

    func testCameraReadingTreatsOpenSuffixFamilyAsKnown() {
        let single = reading(["CN100200"], open: ["CN100200-1"])
        XCTAssertEqual(single.candidates.map(\.value), ["CN100200-1"])
        XCTAssertTrue(single.unmatchedCaseNumbers.isEmpty)

        // Two open suffixes are a choice to make, not a missing case.
        let ambiguous = reading(["CN100200"], open: ["CN100200-1", "CN100200-2"])
        XCTAssertTrue(ambiguous.candidates.isEmpty)
        XCTAssertTrue(ambiguous.unmatchedCaseNumbers.isEmpty)
    }

    func testOnlyExactLabeledMatchesUseTheFastSelect() {
        let labeled = reading(["CN100200"], open: ["CN100200"]).candidates
        XCTAssertEqual(labeled.count, 1)
        XCTAssertTrue(ReceiveCameraScanSelector.isExactLabeledMatch(labeled[0]))

        let bare = reading(["100200"], open: ["CN100200"]).candidates
        XCTAssertEqual(bare.count, 1)
        XCTAssertFalse(ReceiveCameraScanSelector.isExactLabeledMatch(bare[0]))

        let family = reading(["CN100200"], open: ["CN100200-1"]).candidates
        XCTAssertEqual(family.count, 1)
        XCTAssertFalse(ReceiveCameraScanSelector.isExactLabeledMatch(family[0]))
    }
}
