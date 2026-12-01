import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorDailyReportDispatchIntegrationTests: XCTestCase {

    func testActivityToggleInvalidatesDispatchCacheWithoutUpdatingDoctor() throws {
        let doctor = DoctorContact(name: "Dr Ash Valence", emailTo: "ash@example.test")
        let contacts = [doctor]
        let originalTimestamp = doctor.updatedAt
        let row = CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: doctor.name,
                             patientId: "TEST, F0001", caseType: "Crown")
        let suite = "DoctorDispatchActivityTests-\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = DoctorActivityStore(defaults: defaults)
        let cache = DoctorDailyReportDispatchModelCache<[DoctorDailyReportSnapshot]>()
        let reportDate = Date(timeIntervalSince1970: 1_790_000_000)
        func snapshots() -> [DoctorDailyReportSnapshot] {
            cache.model(for: 1, activityEntries: store.entries) {
                let activity = store.resolver(contacts: contacts)
                return DoctorDailyReportService.buildSendableSnapshots(
                    doctors: contacts, cases: [row], logs: [], reportDate: reportDate, resendOverride: false,
                    isInactive: activity.isInactive,
                    isInactiveProvider: activity.isInactive(providerName:)
                )
            }
        }

        XCTAssertEqual(snapshots().map(\.doctor.id), [doctor.id])
        store.setInactive(true, contact: doctor, contacts: contacts, at: reportDate)
        XCTAssertEqual(doctor.updatedAt, originalTimestamp)
        XCTAssertTrue(snapshots().isEmpty)
        store.setInactive(false, contact: doctor, contacts: contacts)
        XCTAssertEqual(snapshots().map(\.doctor.id), [doctor.id])
    }

    func testBuildSendableSnapshotsReturnsOnlyEligibleDoctorsWithCases() {
        let reportDate = Date(timeIntervalSince1970: 1_771_968_800)

        let drA = DoctorContact(name: "Dr A", emailTo: "a@example.com")
        let drB = DoctorContact(name: "Dr B", emailTo: "b@example.com")
        let drDisabled = DoctorContact(name: "Dr C", emailTo: "c@example.com", sendDailyReport: false)

        let sentLogForA = DoctorDailyReportLog(
            doctorID: drA.id,
            doctorName: drA.name,
            reportDate: reportDate,
            sentTo: drA.emailTo,
            status: "sent"
        )

        let cases = [
            CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr A", patientId: "REDACTED", caseType: "Crown", docCaseId: "CN-A-1"),
            CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: "Dr B", patientId: "REDACTED", caseType: "Bridge", docCaseId: "CN-B-1")
        ]

        let withoutOverride = DoctorDailyReportService.buildSendableSnapshots(
            doctors: [drA, drB, drDisabled],
            cases: cases,
            logs: [sentLogForA],
            reportDate: reportDate,
            resendOverride: false,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(withoutOverride.map { $0.doctor.name }, ["Dr B"])

        let withOverride = DoctorDailyReportService.buildSendableSnapshots(
            doctors: [drA, drB, drDisabled],
            cases: cases,
            logs: [sentLogForA],
            reportDate: reportDate,
            resendOverride: true,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(Set(withOverride.map { $0.doctor.name }), Set(["Dr A", "Dr B"]))
    }
}
