import XCTest
import SwiftData
@testable import ClinicCaseManagerAgent

final class LabDoctorRankingServiceTests: XCTestCase {
    func testQuickLogChoicesExcludeInactiveDoctorAndAliasWhileFullRosterStillMatchesScans() {
        let inactive = DoctorContact(name: "Dr Aster Quill", emailTo: "")
        let paused = DoctorContact(name: "Dr Soren Flint", emailTo: "", sendDailyReport: false)
        let contacts = [inactive, paused]
        let openWork = LabWorkLog(
            doctorName: "Quill", patientDisplayKey: "FICTIONAL, F1234",
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )
        let knownDoctors = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: contacts, labRows: [openWork], cdlRows: [], presets: ["Dr Mira Bloom"]
        )
        let activity = DoctorActivityResolver(entries: [
            InactiveDoctorEntry(
                contactID: inactive.id, identityKey: DoctorActivityResolver.identityKey(inactive.name),
                displayName: inactive.name, markedInactiveAt: Date(timeIntervalSince1970: 1_000)
            )
        ], contacts: contacts)

        XCTAssertEqual(
            LabDoctorRankingService.quickLogPickerChoices(in: knownDoctors, activity: activity),
            [paused.name, "Dr Mira Bloom"]
        )
        XCTAssertTrue(knownDoctors.contains(openWork.doctorName), "Open work's spelling remains in the filter roster")
        XCTAssertTrue(knownDoctors.contains(inactive.name))
        let scan = LabCaseCardScanService.scanResult(
            from: "CASE CARD\nDoctor: Aster Quill\nPatient: FICTIONAL, F1234",
            patients: [], knownDoctors: knownDoctors
        )
        XCTAssertTrue(scan.matchedKnownDoctor)
        XCTAssertEqual(scan.doctorName, inactive.name)
    }

    func testMappingOnlyDoctorsRemainSelectableWithoutChangingContactNamesOrOrder() {
        let mappings = [
            LabDoctorPanColorMapping(doctorName: "Synthetic Alpha", panColorName: "Black"),
            LabDoctorPanColorMapping(doctorName: "Dr Synthetic Beta", panColorName: "Pink"),
            LabDoctorPanColorMapping(doctorName: "Dr Synthetic Invalid", panColorName: " ")
        ]
        let ranked = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: [DoctorContact(name: "Dr Synthetic Alpha", emailTo: "")],
            labRows: [], cdlRows: [], presets: ["Dr Synthetic Preset"], panColorMappings: mappings
        )
        XCTAssertEqual(ranked, ["Dr Synthetic Alpha", "Dr Synthetic Preset", "Dr Synthetic Beta"])
        let previousRoster = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: [DoctorContact(name: "Dr Synthetic Alpha", emailTo: "")],
            labRows: [], cdlRows: [], presets: ["Dr Synthetic Preset"]
        )
        XCTAssertFalse(previousRoster.contains("Dr Synthetic Beta"), "The previous caller omitted mapped-only doctors")
        XCTAssertEqual(LabDoctorRankingService.matchingDoctorNames(in: ranked, searchText: "beta"), ["Dr Synthetic Beta"])
        XCTAssertEqual(mappings[1].panColorName, "Pink")
    }

    func testSearchPreservesRankingAndCanonicalNameWithCaseDiacriticsAndWhitespace() {
        let names = ["Dr Synthetic Béta", "Dr Synthetic Alpha", "Dr Other Alpha"]
        XCTAssertEqual(LabDoctorRankingService.matchingDoctorNames(in: names, searchText: " \n "), names)
        XCTAssertEqual(LabDoctorRankingService.matchingDoctorNames(in: names, searchText: "BETA synthetic"), [names[0]])
        XCTAssertEqual(LabDoctorRankingService.matchingDoctorNames(in: names, searchText: "alpha"), Array(names.suffix(2)))
        XCTAssertEqual(LabDoctorRankingService.matchingDoctorNames(in: names, searchText: "missing"), [])
        XCTAssertEqual(LabDoctorRankingService.matchingDoctorNames(in: [], searchText: ""), [])
    }

    func testRosterIncludesContactsWithoutEmailOrDailyReportsAndDeduplicatesPresets() {
        let ranked = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: [DoctorContact(name: "Dr Synthetic Alpha", emailTo: "", sendDailyReport: false)],
            labRows: [], cdlRows: [], presets: ["Synthetic Alpha", "  ", "Dr Synthetic Preset"]
        )
        XCTAssertEqual(ranked, ["Dr Synthetic Alpha", "Dr Synthetic Preset"])
    }

    @MainActor
    func testRosterReloadsFromSuppliedStoreWithoutRetainingAnotherStoresDoctors() throws {
        let first = try ModelContainer(for: DoctorContact.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let second = try ModelContainer(for: DoctorContact.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let firstDoctor = DoctorContact(name: "Dr Synthetic Clinic A", emailTo: "")
        first.mainContext.insert(firstDoctor)
        second.mainContext.insert(DoctorContact(name: "Dr Synthetic Clinic B", emailTo: ""))
        try first.mainContext.save()
        try second.mainContext.save()

        func roster(_ container: ModelContainer) throws -> [String] {
            LabDoctorRankingService.rankedDoctorNames(
                doctorContacts: try container.mainContext.fetch(FetchDescriptor<DoctorContact>()),
                labRows: [], cdlRows: [], presets: []
            )
        }
        XCTAssertEqual(try roster(first), ["Dr Synthetic Clinic A"])
        XCTAssertEqual(try roster(second), ["Dr Synthetic Clinic B"])
        firstDoctor.name = "Dr Synthetic Renamed"
        try first.mainContext.save()
        XCTAssertEqual(try roster(first), ["Dr Synthetic Renamed"])
        first.mainContext.delete(firstDoctor)
        try first.mainContext.save()
        XCTAssertEqual(try roster(first), [])
        XCTAssertEqual(try roster(second), ["Dr Synthetic Clinic B"])
    }

    func testRankedDoctorNamesPrioritizesDoctorsWithMostCombinedCases() {
        let doctorContacts = [
            DoctorContact(name: "Dr Alice Smith", emailTo: ""),
            DoctorContact(name: "Dr Bob Jones", emailTo: "")
        ]
        let labRows = [
            LabWorkLog(doctorName: "Dr Alice Smith", patientDisplayKey: "SMITH, J1234", taskTypeKeys: [LabWorkTaskType.customTray.rawValue]),
            LabWorkLog(doctorName: "Dr Alice Smith", patientDisplayKey: "BROWN, J4321", taskTypeKeys: [LabWorkTaskType.customTray.rawValue]),
            LabWorkLog(doctorName: "Dr Bob Jones", patientDisplayKey: "JONES, B5678", taskTypeKeys: [LabWorkTaskType.basePlate.rawValue])
        ]
        let cdlRows = [
            CDLCaseLog(date: .now, direction: "Outgoing", status: "open", provider: "Dr Alice Smith", patientId: "SMITH, J1234", caseType: "Crown"),
            CDLCaseLog(date: .now, direction: "Outgoing", status: "open", provider: "Dr Bob Jones", patientId: "JONES, B5678", caseType: "Bridge"),
            CDLCaseLog(date: .now, direction: "Outgoing", status: "open", provider: "Dr Alice Smith", patientId: "BROWN, J4321", caseType: "Repair")
        ]

        let ranked = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: doctorContacts,
            labRows: labRows,
            cdlRows: cdlRows,
            presets: ["Dr Charlie Adams"]
        )

        XCTAssertEqual(Array(ranked.prefix(3)), ["Dr Alice Smith", "Dr Bob Jones", "Dr Charlie Adams"])
    }

    func testRankedDoctorNamesPrefersConfiguredContactDisplayName() {
        let ranked = LabDoctorRankingService.rankedDoctorNames(
            doctorContacts: [DoctorContact(name: "Dr Alice Smith", emailTo: "alice@example.com")],
            labRows: [LabWorkLog(doctorName: "Alice Smith", patientDisplayKey: "SMITH, J1234", taskTypeKeys: [LabWorkTaskType.customTray.rawValue])],
            cdlRows: [],
            presets: []
        )

        XCTAssertEqual(ranked.first, "Dr Alice Smith")
    }
}
