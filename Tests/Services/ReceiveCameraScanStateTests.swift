import XCTest
@testable import ClinicCaseManagerAgent

final class ReceiveCameraScanStateTests: XCTestCase {
    private let first = "CN001234-1"
    private let second = "CN009876-1"

    private func snapshot(_ raw: [String]) -> ReceiveCameraScanSnapshot {
        ReceiveCameraCaseIndex(knownCaseNumbers: [first, second]).snapshot(rawValues: raw)
    }

    func testStationaryRecognitionSettlesWithoutThreeDelegateCallbacks() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first]), now: 10)
        XCTAssertNil(state.selectIfStable(now: 10.34))
        XCTAssertEqual(state.selectIfStable(now: 10.36), first)
        XCTAssertNil(state.selectIfStable(now: 20))
    }

    func testGeometryCallbackBurstCannotSelectBeforeDwell() {
        var state = ReceiveCameraScanState()
        for tick in 0..<20 {
            state.observe(snapshot([first]), now: 10 + Double(tick) / 100)
        }
        XCTAssertNil(state.selectIfStable(now: 10.2))
        XCTAssertEqual(state.selectIfStable(now: 10.36), first)
    }

    func testCorrectedReadingRestartsDwell() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first]), now: 10)
        state.observe(snapshot([second]), now: 10.3)
        XCTAssertNil(state.selectIfStable(now: 10.4))
        XCTAssertEqual(state.selectIfStable(now: 10.66), second)
    }

    func testLostOrAmbiguousRecognitionCancelsPendingSelection() {
        for interruption in [[], [first, second], ["CN001235-1"], ["DOC001234"]] {
            var state = ReceiveCameraScanState()
            state.observe(snapshot([first]), now: 10)
            state.observe(snapshot(interruption), now: 10.3)
            XCTAssertNil(state.selectIfStable(now: 20))
            state.observe(snapshot([first]), now: 21)
            XCTAssertNil(state.selectIfStable(now: 21.2))
            XCTAssertEqual(state.selectIfStable(now: 21.36), first)
        }
    }

    func testCloseInvalidatesTimerAndLateCallbacksAndReopenStartsFresh() {
        var oldSession = ReceiveCameraScanState()
        oldSession.observe(snapshot([first]), now: 10)
        oldSession.invalidate()
        oldSession.resume()
        XCTAssertFalse(oldSession.isActive)
        oldSession.observe(snapshot([second]), now: 11)
        XCTAssertNil(oldSession.selectIfStable(now: 12))
        XCTAssertNil(oldSession.select(first))
        XCTAssertTrue(oldSession.snapshot.candidates.isEmpty)

        var reopened = ReceiveCameraScanState()
        reopened.observe(snapshot([first]), now: 12)
        XCTAssertNil(reopened.selectIfStable(now: 12.1))
        XCTAssertEqual(reopened.selectIfStable(now: 12.36), first)
    }

    func testCancelledInteractiveDismissalResumesWithFreshRecognitionAndDwell() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first]), now: 10)
        let revision = state.revision
        state.suspend()
        XCTAssertNil(state.select(first))
        XCTAssertNil(state.selectIfStable(now: 20))
        state.resume()
        XCTAssertTrue(state.isActive)
        XCTAssertNil(state.select(first))
        state.observe(snapshot([first]), now: 21)
        XCTAssertNil(state.select(first, revision: revision))
        XCTAssertNil(state.selectIfStable(now: 21.2))
        XCTAssertEqual(state.selectIfStable(now: 21.36), first)
    }

    func testQueuedManualChoiceCannotCrossRegionOrCandidateInvalidation() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first]), now: 10)
        let revision = state.revision
        state.observe(.init(), now: 10.1)
        state.observe(snapshot([first]), now: 10.2)
        XCTAssertNil(state.select(first, revision: revision))
        XCTAssertEqual(state.select(first, revision: state.revision), first)
    }

    func testTapWinsOnceAndCannotSelectUnknownOrRemovedCandidate() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first, second]), now: 10)
        XCTAssertNil(state.select("CN999999-1"))
        XCTAssertEqual(state.select(second), second)
        XCTAssertNil(state.select(first))
        XCTAssertNil(state.selectIfStable(now: 11))

        var removed = ReceiveCameraScanState()
        removed.observe(snapshot([first]), now: 10)
        removed.observe(snapshot([]), now: 10.1)
        XCTAssertNil(removed.select(first))
    }

    func testSequentialSessionsDoNotReusePendingOrReceivedCase() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first]), now: 10)
        XCTAssertEqual(state.selectIfStable(now: 10.36), first)
        state.invalidate()
        state = ReceiveCameraScanState()
        let updatedIndex = ReceiveCameraCaseIndex(knownCaseNumbers: [second])
        state.observe(updatedIndex.snapshot(rawValues: [first]), now: 11)
        XCTAssertNil(state.selectIfStable(now: 12))
        state.observe(updatedIndex.snapshot(rawValues: [second]), now: 13)
        XCTAssertEqual(state.selectIfStable(now: 13.36), second)
    }

    func testKnownIndexChangesInvalidateAnOtherwiseStableCandidate() {
        var state = ReceiveCameraScanState()
        state.observe(snapshot([first]), now: 10)
        state.observe(ReceiveCameraCaseIndex(knownCaseNumbers: [second]).snapshot(rawValues: [first]), now: 10.2)
        XCTAssertNil(state.selectIfStable(now: 11))
    }

    func testFormattingPriorityNeverBreaksTieBetweenTwoCases() {
        let result = ReceiveCameraCaseIndex(knownCaseNumbers: [first, "CN009876"])
            .snapshot(rawValues: [first, "CN009876"])
        XCTAssertEqual(result.candidates.count, 2)
        XCTAssertNil(result.autoCandidate)
        XCTAssertNil(ReceiveCameraScanSelector.preferredAutoCandidate(from: result.candidates))
    }

    func testUnknownCaseBesideKnownCaseBlocksAutomaticSelection() {
        let result = snapshot([first, "CN999999-1"])
        XCTAssertEqual(result.candidates.map(\.value), [first])
        XCTAssertNil(result.autoCandidate)
    }

    func testMultipleCasesInsideOneOCRItemStayAmbiguous() {
        let result = snapshot([first + "\n" + second])
        XCTAssertEqual(Set(result.candidates.map(\.value)), Set([first, second]))
        XCTAssertNil(result.autoCandidate)
        XCTAssertNil(snapshot([first + "\nCN999999-1"]).autoCandidate)
    }

    func testBarcodeAndCaptionAgreementDeduplicatesIncludingAIMPrefix() {
        let result = snapshot(["]C1" + first, "Case #: CN 001234 - 1", "CN001234", "DOC00987"])
        XCTAssertEqual(result.candidates.map(\.value), [first])
        XCTAssertEqual(result.autoCandidate, first)
    }

    func testCNOnlyAndNoDigitRepairOrMalformedSuffixFallback() {
        for raw in ["001234", "DH001234-1", "DC001234-1", "DOC001234", "CN001235-1", "CN00123", "CN00I234-1", "CN001234-I", "CN001234-", "CN001234-12O"] {
            XCTAssertTrue(snapshot([raw]).candidates.isEmpty, raw)
            XCTAssertNil(snapshot([raw]).autoCandidate, raw)
        }
    }

    func testMissingSuffixResolvesOnlyUniqueOpenFamily() {
        XCTAssertEqual(snapshot(["CN001234"]).autoCandidate, first)
        let index = ReceiveCameraCaseIndex(knownCaseNumbers: [first, "CN001234-2", second])
        XCTAssertTrue(index.snapshot(rawValues: ["CN001234"]).candidates.isEmpty)
        XCTAssertNil(index.snapshot(rawValues: ["CN001234", second]).autoCandidate)
        XCTAssertEqual(index.snapshot(rawValues: ["CN001234-2"]).autoCandidate, "CN001234-2")
    }

    func testGuideRegionFitsPortraitLandscapeAndSmallBounds() {
        for size in [CGSize(width: 390, height: 700), CGSize(width: 700, height: 300), CGSize(width: 320, height: 200)] {
            let bounds = CGRect(origin: .zero, size: size)
            let region = ReceiveCameraScanRegion.rect(in: bounds)
            XCTAssertTrue(bounds.contains(region))
            XCTAssertEqual(region.midX, bounds.midX)
            XCTAssertEqual(region.midY, bounds.midY)
            XCTAssertGreaterThanOrEqual(region.height, 120)
            XCTAssertEqual(region.width, bounds.width - 44)
        }
        XCTAssertEqual(ReceiveCameraScanRegion.rect(in: .zero), .zero)
    }

    func testOffGuideAndPartlyClippedLabelsAreNotAdmitted() {
        let region = CGRect(x: 20, y: 100, width: 350, height: 180)
        let inside = [CGPoint(x: 30, y: 110), CGPoint(x: 200, y: 110), CGPoint(x: 30, y: 160), CGPoint(x: 200, y: 160)]
        XCTAssertTrue(ReceiveCameraScanRegion.contains(corners: inside, in: region))
        XCTAssertFalse(ReceiveCameraScanRegion.contains(corners: inside, in: .zero))
        XCTAssertFalse(ReceiveCameraScanRegion.contains(corners: [], in: region))
        var clipped = inside
        clipped[1].x = 375
        XCTAssertFalse(ReceiveCameraScanRegion.contains(corners: clipped, in: region))
        let outside = inside.map { CGPoint(x: $0.x, y: $0.y + 300) }
        XCTAssertFalse(ReceiveCameraScanRegion.contains(corners: outside, in: region))
    }
}
