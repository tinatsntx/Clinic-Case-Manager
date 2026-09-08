import XCTest
@testable import ClinicCaseManagerAgent

final class CDLCaseReceiveActivityTests: XCTestCase {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!
        return calendar
    }

    private let today = Date(timeIntervalSince1970: 1_775_232_000)

    func testFullReturnTodayUsesFullReturnDate() {
        let row = makeCase()
        row.receivedFromCdlAt = today.addingTimeInterval(3600)
        row.cdlPartialReturnRecords = [storedRecord(at: today.addingTimeInterval(-86400))]

        let activity = CDLCaseComponentService.receiveActivity(for: row, asOf: today, calendar: calendar)
        XCTAssertTrue(activity.isReceivedToday)
        XCTAssertEqual(activity.sortDate, row.receivedFromCdlAt)
    }

    func testPartialReturnTodayRetainsFullReturnSortPrecedence() {
        let row = makeCase()
        row.receivedFromCdlAt = today.addingTimeInterval(-86400)
        row.cdlPartialReturnRecords = [storedRecord(at: today.addingTimeInterval(3600))]

        let activity = CDLCaseComponentService.receiveActivity(for: row, asOf: today, calendar: calendar)
        XCTAssertTrue(activity.isReceivedToday)
        XCTAssertEqual(activity.sortDate, row.receivedFromCdlAt)
    }

    func testPartialReturnsUseLatestValidDateRegardlessOfStorageOrder() {
        let row = makeCase()
        let newest = today.addingTimeInterval(3600)
        row.cdlPartialReturnRecords = [storedRecord(at: newest), "invalid-json", storedRecord(at: today.addingTimeInterval(-86400))]

        let activity = CDLCaseComponentService.receiveActivity(for: row, asOf: today, calendar: calendar)
        XCTAssertTrue(activity.isReceivedToday)
        XCTAssertEqual(activity.sortDate, newest)
    }

    func testMissingOrInvalidReturnsFallBackToUpdatedDateWithoutTodayBadge() {
        let row = makeCase()
        row.updatedAt = today
        row.cdlPartialReturnRecords = ["invalid-json"]

        let activity = CDLCaseComponentService.receiveActivity(for: row, asOf: today, calendar: calendar)
        XCTAssertFalse(activity.isReceivedToday)
        XCTAssertEqual(activity.sortDate, today)
    }

    func testTodayUsesSuppliedCalendarAndFreshModelChanges() {
        let row = makeCase()
        // These are the same UTC day but opposite sides of midnight in Chicago.
        let reference = ISO8601DateFormatter().date(from: "2026-04-03T06:00:00Z")!
        row.receivedFromCdlAt = ISO8601DateFormatter().date(from: "2026-04-03T04:00:00Z")!
        var chicago = calendar
        chicago.timeZone = TimeZone(identifier: "America/Chicago")!
        XCTAssertFalse(CDLCaseComponentService.receiveActivity(for: row, asOf: reference, calendar: chicago).isReceivedToday)
        XCTAssertTrue(CDLCaseComponentService.receiveActivity(for: row, asOf: reference, calendar: calendar).isReceivedToday)

        row.receivedFromCdlAt = reference
        XCTAssertTrue(CDLCaseComponentService.receiveActivity(for: row, asOf: reference, calendar: chicago).isReceivedToday)
    }

    private func storedRecord(at date: Date) -> String {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        let record = CDLPartialReturnRecord(componentKey: "upper-denture", receivedAt: date)
        return String(data: try! encoder.encode(record), encoding: .utf8)!
    }

    private func makeCase() -> CDLCaseLog {
        CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Synthetic Doctor", patientId: "EXAMPLE, A1234", caseType: "Crown")
    }
}
