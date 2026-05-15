import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class OperationalAssetReminderTests: XCTestCase {
    func testReminderStatesSeparateDueNowAndDueSoon() throws {
        let referenceDate = makeDate(year: 2026, month: 5, day: 15)
        let asset = OperationalAsset(
            name: "Scanner",
            category: .scanner,
            calibrationDueAt: makeDate(year: 2026, month: 5, day: 15),
            preventiveMaintenanceDueAt: makeDate(year: 2026, month: 6, day: 1)
        )

        let reminders = asset.dueReminders(referenceDate: referenceDate, dueSoonDays: 45)

        XCTAssertEqual(reminders.count, 2)
        XCTAssertTrue(reminders.contains { $0.kind == .calibration && $0.state == .dueNow })
        XCTAssertTrue(reminders.contains { $0.kind == .preventiveMaintenance && $0.state == .dueSoon })
        XCTAssertEqual(asset.attentionState(referenceDate: referenceDate), .dueNow)
    }

    func testMissingMetadataIncludesEquipmentAndLicenseFields() throws {
        let scanner = OperationalAsset(name: "Keyboard scanner", category: .scanner)
        XCTAssertTrue(scanner.missingMetadataFields.contains("serial or asset tag"))
        XCTAssertTrue(scanner.missingMetadataFields.contains("calibration or PM due date"))

        let license = OperationalAsset(name: "AI proxy", category: .softwareLicense)
        XCTAssertTrue(license.missingMetadataFields.contains("license renewal date"))
        XCTAssertTrue(license.missingMetadataFields.contains("billing owner"))
    }

    func testStarterRecordsCoverRecommendedOperationalCategories() throws {
        let container = try ModelContainer(
            for: OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = ModelContext(container)

        let inserted = OperationalAssetBootstrapService.installMissingStarterRecords(in: context)
        let records = try context.fetch(FetchDescriptor<OperationalAsset>())
        let categories = Set(records.map(\.category))

        XCTAssertEqual(inserted, 7)
        XCTAssertTrue(categories.contains(.scanner))
        XCTAssertTrue(categories.contains(.labEquipment))
        XCTAssertTrue(categories.contains(.millingPrinting))
        XCTAssertTrue(categories.contains(.softwareLicense))
        XCTAssertTrue(categories.contains(.operationalSystem))
    }

    private func makeDate(year: Int, month: Int, day: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago") ?? .current
        return calendar.date(from: DateComponents(year: year, month: month, day: day)) ?? Date()
    }
}
