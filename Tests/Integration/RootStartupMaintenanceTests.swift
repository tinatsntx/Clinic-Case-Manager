import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class RootStartupMaintenanceTests: XCTestCase {
    private let suiteName = "RootStartupMaintenanceTests.\(UUID().uuidString)"

    override func tearDown() {
        UserDefaults(suiteName: suiteName)?.removePersistentDomain(forName: suiteName)
        super.tearDown()
    }

    @MainActor
    func testStartupMaintenanceDoesNotPopulateClinicalSampleRows() throws {
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        let container = try ModelContainer(
            for: Patient.self, CaseRecord.self, TaskItem.self,
            CaseNote.self, Appointment.self, CDLCaseLog.self,
            LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
        let context = container.mainContext

        RootView.runStartupMaintenanceIfDue(in: context, defaults: defaults)

        XCTAssertEqual(try context.fetch(FetchDescriptor<Patient>()).count, 0)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CaseRecord>()).count, 0)
        XCTAssertEqual(try context.fetch(FetchDescriptor<TaskItem>()).count, 0)
        XCTAssertEqual(try context.fetch(FetchDescriptor<CaseNote>()).count, 0)
        XCTAssertEqual(try context.fetch(FetchDescriptor<Appointment>()).count, 0)
        XCTAssertFalse(
            try context.fetch(FetchDescriptor<OperationalAsset>()).isEmpty,
            "Startup maintenance should still install operational assets."
        )
    }
}
