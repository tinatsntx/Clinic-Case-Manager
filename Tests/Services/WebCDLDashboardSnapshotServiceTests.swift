import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLDashboardSnapshotServiceTests: XCTestCase {
    func testSnapshotUsesCapturedAtAndPublishesCanonicalOverdueStableIdsWithoutPHI() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let firstOverdueId = stableId(1)
        let secondOverdueId = stableId(2)
        let boundaryId = stableId(3)

        context.insert(makeCase(id: secondOverdueId, sent: makeDate(2026, 5, 20)))
        context.insert(makeCase(id: firstOverdueId, sent: makeDate(2026, 5, 19)))
        context.insert(makeCase(id: boundaryId, sent: makeDate(2026, 6, 1)))
        context.insert(makeCase(
            id: stableId(4),
            status: "completed",
            sent: makeDate(2026, 5, 19),
            received: makeDate(2026, 6, 10),
            completed: makeDate(2026, 6, 10)
        ))
        try context.save()

        let capturedAt = makeDate(2026, 6, 16)
        let snapshot = try WebCDLDashboardSnapshotService.makeSnapshot(
            in: context,
            deviceId: "iphone-synthetic-device",
            capturedAt: capturedAt,
            calendar: calendar,
            turnaroundPolicy: makePolicy()
        )
        let overdue = try XCTUnwrap(snapshot.overdue)

        XCTAssertEqual(snapshot.schemaVersion, 2)
        XCTAssertEqual(snapshot.capturedAt, capturedAt)
        XCTAssertEqual(overdue.policyVersion, WebCDLDashboardSnapshotOverdue.currentPolicyVersion)
        XCTAssertEqual(overdue.timeZone, "America/Chicago")
        XCTAssertEqual(overdue.caseStableIds, [
            firstOverdueId.uuidString.lowercased(),
            secondOverdueId.uuidString.lowercased()
        ])
        XCTAssertFalse(overdue.caseStableIds.contains(boundaryId.uuidString.lowercased()))
        XCTAssertEqual(snapshot.counts.overdueCases, overdue.caseStableIds.count)
        XCTAssertEqual(snapshot.counts.reports, overdue.caseStableIds.count)

        let data = try WebCDLSyncCoding.makeEncoder().encode(snapshot)
        let body = try XCTUnwrap(String(data: data, encoding: .utf8))
        XCTAssertFalse(body.contains("PRIVATE, P0001"))
        XCTAssertFalse(body.contains("Sensitive Dentist"))
        XCTAssertFalse(body.contains("Sensitive Crown Product"))
        XCTAssertFalse(body.contains("Sensitive clinical note"))

        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(Set(object.keys), Set([
            "capturedAt", "counts", "deviceId", "overdue", "schemaVersion", "source"
        ]))
        let overdueObject = try XCTUnwrap(object["overdue"] as? [String: Any])
        XCTAssertEqual(Set(overdueObject.keys), Set(["caseStableIds", "policyVersion", "timeZone"]))

        let legacyData = try WebCDLSyncCoding.makeEncoder().encode(snapshot.legacyCountOnlyFallback())
        let legacyObject = try XCTUnwrap(JSONSerialization.jsonObject(with: legacyData) as? [String: Any])
        XCTAssertEqual(legacyObject["schemaVersion"] as? Int, 1)
        XCTAssertNil(legacyObject["overdue"])
    }

    func testSnapshotUsesAdaptiveProductAwareTurnaroundPolicy() throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let comboProduct = "Denture upper and lower partial denture"
        let openComboId = stableId(10)

        context.insert(makeCase(
            id: stableId(11),
            caseType: "RPD",
            product: comboProduct,
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 24),
            completed: makeDate(2026, 4, 24)
        ))
        context.insert(makeCase(
            id: stableId(12),
            caseType: "RPD",
            product: "Partial denture",
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 8),
            completed: makeDate(2026, 4, 8)
        ))
        context.insert(makeCase(
            id: openComboId,
            caseType: "RPD",
            product: comboProduct,
            sent: makeDate(2026, 4, 6)
        ))
        try context.save()
        let policy = makePolicy()

        let beforeThreshold = try WebCDLDashboardSnapshotService.makeSnapshot(
            in: context,
            deviceId: nil,
            capturedAt: makeDate(2026, 4, 22),
            calendar: calendar,
            turnaroundPolicy: policy
        )
        let afterThreshold = try WebCDLDashboardSnapshotService.makeSnapshot(
            in: context,
            deviceId: nil,
            capturedAt: makeDate(2026, 4, 27),
            calendar: calendar,
            turnaroundPolicy: policy
        )
        let beforeOverdue = try XCTUnwrap(beforeThreshold.overdue)
        let afterOverdue = try XCTUnwrap(afterThreshold.overdue)

        XCTAssertEqual(
            policy.effectiveWorkdays(
                forCaseType: CDLCaseClassificationService.dentureRPDComboCaseType,
                comparisonRows: try context.fetch(FetchDescriptor<CDLCaseLog>())
            ),
            14
        )
        XCTAssertTrue(beforeOverdue.caseStableIds.isEmpty)
        XCTAssertEqual(afterOverdue.caseStableIds, [openComboId.uuidString.lowercased()])
    }

    func testStoredSchemaVersionOneSnapshotDecodesWithoutOverdueDetails() throws {
        let json = """
        {
          "snapshot": {
            "source": "iphone_dashboard",
            "schemaVersion": 1,
            "capturedAt": "2026-06-16T14:00:00.000Z",
            "deviceId": "iphone-legacy-device",
            "counts": {
              "patients": 1,
              "openTasks": 2,
              "dueTodayTasks": 3,
              "casesOpen": 4,
              "overdueCases": 5,
              "reviewQueue": 6,
              "inHouseLab": 7,
              "overdueLab": 8,
              "reports": 9,
              "equipmentDue": 10,
              "equipmentDueSoon": 11,
              "assetDataMissing": 12
            },
            "updatedAt": "2026-06-16T14:01:00.000Z",
            "updatedByActorId": "synthetic-operator"
          }
        }
        """

        let response = try WebCDLSyncCoding.makeDecoder().decode(
            WebCDLDashboardSnapshotResponse.self,
            from: Data(json.utf8)
        )

        XCTAssertEqual(response.snapshot?.schemaVersion, 1)
        XCTAssertEqual(response.snapshot?.counts.overdueCases, 5)
        XCTAssertNil(response.snapshot?.overdue)
    }

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago")!
        return calendar
    }

    private func makePolicy() -> CDLTurnaroundPolicyService {
        let suiteName = "WebCDLDashboardSnapshotServiceTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        return CDLTurnaroundPolicyService(defaults: defaults)
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self,
            CaseRecord.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            LabWorkLog.self,
            DoctorContact.self,
            DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }

    private func makeCase(
        id: UUID,
        caseType: String = "Crown",
        product: String = "Sensitive Crown Product",
        status: String = "at-CDL",
        sent: Date,
        received: Date? = nil,
        completed: Date? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            id: id,
            date: sent,
            direction: "Outgoing",
            status: status,
            provider: "Sensitive Dentist",
            patientId: "PRIVATE, P0001",
            caseType: caseType,
            priority: "routine",
            sentToCdlAt: sent,
            receivedFromCdlAt: received,
            completedAt: completed,
            notes: "Sensitive clinical note",
            labName: CDLCaseLog.defaultLabName,
            docCaseId: "PRIVATE-CASE-ID",
            product: product,
            requestedReturnDate: makeDate(2026, 7, 1),
            needsReview: false,
            createdAt: sent,
            updatedAt: sent
        )
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 9))!
    }

    private func stableId(_ value: Int) -> UUID {
        UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", value))")!
    }
}
