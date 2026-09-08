import XCTest
@testable import ClinicCaseManagerAgent

/// Synthetic aggregation benchmark for the repeated service calls formerly
/// made by Reports. This measures CPU work, not tab animation/frame latency.
final class ReportsCalculationPerformanceTests: XCTestCase {
    func testSharedReportCalculationsPreserveResultsAndMeasureCost() {
        let day = Date(timeIntervalSince1970: 1_775_232_000)
        let cdlRows = (0..<300).map { index in
            CDLCaseLog(
                direction: "Outgoing",
                status: index.isMultiple(of: 3) ? "completed" : "at-CDL",
                provider: "Synthetic Doctor \(index % 12)",
                patientId: "EXAMPLE, A\(String(format: "%04d", index))",
                caseType: "Crown",
                sentToCdlAt: day.addingTimeInterval(-20 * 86400),
                receivedFromCdlAt: index.isMultiple(of: 3) ? day : nil,
                completedAt: index.isMultiple(of: 3) ? day : nil,
                docCaseId: "SYNTHETIC-\(index)",
                requestedReturnDate: day.addingTimeInterval(-86400)
            )
        }
        let labRows = (0..<120).map { index in
            LabWorkLog(
                receivedAt: day.addingTimeInterval(-7200),
                startedAt: day.addingTimeInterval(-3600),
                completedAt: day,
                doctorName: "Synthetic Doctor \(index % 12)",
                patientDisplayKey: "EXAMPLE, A\(String(format: "%04d", index))",
                taskTypeKeys: [LabWorkTaskType.customTray.rawValue],
                workUnitCount: 1 + index % 3,
                statusKey: LabWorkStatus.completed.rawValue
            )
        }
        func snapshot() -> OperationalDailySnapshot {
            OperationalReportingService.buildDailySnapshot(day: day, cdlRows: cdlRows, labRows: labRows)
        }
        func timing() -> LabTimingAnalytics {
            OperationalReportingService.buildLabTimingAnalytics(labRows: labRows)
        }
        // Eight reads of each aggregation reproduce the former populated
        // Reports sections. The new sections reuse one result per aggregation.
        func displayedValues(
            snapshot: () -> OperationalDailySnapshot,
            timing: () -> LabTimingAnalytics
        ) -> [Double] {
            [
                Double(snapshot().totalOpenWork), Double(snapshot().totalCompletedToday),
                Double(snapshot().cdlOpen), Double(snapshot().labOpen),
                Double(snapshot().dueToday), Double(snapshot().overdue),
                snapshot().doctorRows.isEmpty ? 0 : 1, Double(snapshot().doctorRows.count),
                Double(timing().trackedCases), Double(timing().trackedCases),
                Double(timing().untrackedCompletedCases), Double(timing().totalWorkUnits),
                timing().averageMinutesPerCase ?? 0, timing().averageMinutesPerUnit ?? 0,
                Double(timing().taskRows.count), Double(timing().untrackedCompletedCases)
            ]
        }
        func repeated() -> [Double] {
            displayedValues(snapshot: snapshot, timing: timing)
        }
        func shared() -> [Double] {
            let currentSnapshot = snapshot()
            let currentTiming = timing()
            return displayedValues(snapshot: { currentSnapshot }, timing: { currentTiming })
        }
        let expected = repeated()
        XCTAssertEqual(shared(), expected)
        XCTAssertEqual(expected[0], 200)
        XCTAssertEqual(expected[8], 120)

        var repeatedMilliseconds: [Double] = []
        var sharedMilliseconds: [Double] = []
        func sample(_ work: () -> [Double], into samples: inout [Double]) {
            let start = Date.timeIntervalSinceReferenceDate
            let result = work()
            samples.append((Date.timeIntervalSinceReferenceDate - start) * 1000)
            XCTAssertEqual(result, expected)
        }
        // Alternate order to reduce warm-up/order bias. Timing is reported,
        // never asserted, so loaded CI hosts do not cause flaky failures.
        for index in 0..<4 {
            if index.isMultiple(of: 2) {
                sample(repeated, into: &repeatedMilliseconds)
                sample(shared, into: &sharedMilliseconds)
            } else {
                sample(shared, into: &sharedMilliseconds)
                sample(repeated, into: &repeatedMilliseconds)
            }
        }
        let before = repeatedMilliseconds.sorted()[2]
        let after = sharedMilliseconds.sorted()[2]
        print(String(format: "REPORTS_AGGREGATION_BENCHMARK syntheticCDL=300 syntheticLab=120 repeated_ms=%.2f shared_ms=%.2f speedup=%.2fx", before, after, before / max(after, 0.001)))

        // Reuse is scoped to a render: later model changes must be reflected by
        // the next service evaluation, without persistent snapshot caching.
        cdlRows[1].status = "completed"
        XCTAssertEqual(snapshot().totalOpenWork, 199)
    }
}
