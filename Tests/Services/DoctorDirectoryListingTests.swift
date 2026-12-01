import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorDirectoryListingTests: XCTestCase {
    func testShowInactiveRestoresContactAndHistoryRowsWithoutChangingActiveCount() {
        let inactive = DoctorContact(name: "Dr Aster Quill", emailTo: "")
        let paused = DoctorContact(name: "Dr Soren Flint", emailTo: "", sendDailyReport: false)
        let names = [inactive.name, "Quill", paused.name, "Dr Mira Bloom"]
        let items = names.map {
            DoctorDirectoryItem(normalizedName: DoctorActivityResolver.identityKey($0), displayName: $0)
        }
        let activity = DoctorActivityResolver(entries: [
            InactiveDoctorEntry(
                contactID: inactive.id, identityKey: items[0].normalizedName,
                displayName: inactive.name, markedInactiveAt: Date(timeIntervalSince1970: 1_000)
            )
        ], contacts: [inactive, paused])

        let defaultList = DoctorDirectoryListing(doctors: items, activity: activity, showInactive: false)
        XCTAssertEqual(defaultList.visibleDoctors.map(\.displayName), ["Dr Soren Flint", "Dr Mira Bloom"])
        XCTAssertEqual(defaultList.activeCount, 2)

        let expandedList = DoctorDirectoryListing(doctors: items, activity: activity, showInactive: true)
        XCTAssertEqual(expandedList.visibleDoctors.map(\.displayName), names)
        XCTAssertEqual(expandedList.inactiveKeys, Set(items.prefix(2).map(\.normalizedName)))
        XCTAssertEqual(expandedList.activeCount, 2)

        let allActive = DoctorDirectoryListing(
            doctors: items,
            activity: DoctorActivityResolver(entries: [], contacts: [inactive, paused]),
            showInactive: false
        )
        XCTAssertEqual(allActive.visibleDoctors.map(\.displayName), names)
        XCTAssertEqual(allActive.activeCount, names.count)
    }
}
