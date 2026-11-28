import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class ClinicSettingsSyncServiceTests: XCTestCase {
    private let alpha = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!
    private let beta = UUID(uuidString: "00000000-0000-4000-8000-000000000002")!
    private let gamma = UUID(uuidString: "00000000-0000-4000-8000-000000000003")!
    private let time = "2026-01-01T00:00:00Z"

    func testSettingsApplyAndNetworkFailureThen404RestoresLocalRules() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let rules = CDLTurnaroundPolicyService(defaults: fixture.defaults, clinicSettings: clinic)
        rules.globalOverdueWorkdays = 19
        rules.setCaseTypeOverride(caseType: "Night Guard", workdays: 32)
        rules.saveSettings()

        let settings = """
        {"sections":[
          {"section":"turnaround_rules","value":{"defaultWorkdays":999,"caseTypeOverrides":{"night guard":71,"sp cial":72,"unspecified":73}}},
          {"section":"labs","value":["cdl","Synthetic Lab"]},
          {"section":"pan_colors","value":{"\(alpha.uuidString.lowercased())":"Metal Pearl"}}
        ]}
        """
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, settings), (404, "{}"), (404, "{}"), (404, "{}")
        ])
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "other"), 90)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "NightGuard"), 71)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Spécial"), 72)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "!!!"), 73)
        rules.setCaseTypeOverride(caseType: "Night Guard", workdays: 1)
        rules.clearCaseTypeOverride(caseType: "Night Guard")
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Night Guard"), 71)
        XCTAssertEqual(clinic.state.settings?.offeredLabs, ["CDL", "Synthetic Lab"])
        let contact = DoctorContact(id: alpha, name: "Renamed Alpha", emailTo: "")
        XCTAssertEqual(LabSettingsService.shared.panColor(for: contact, clinic: clinic), "Metal Pearl")

        http.transportError = URLError(.notConnectedToInternet)
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Night Guard"), 71)
        http.transportError = nil
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertNil(clinic.state.settings)
        XCTAssertNil(clinic.state.contacts)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "other"), 19)
        XCTAssertEqual(rules.configuredWorkdays(forCaseType: "Night Guard"), 32)
        XCTAssertEqual(http.requests.map { $0.url?.path }, [
            "/v1/settings/clinic", "/v1/doctor-contacts",
            "/v1/settings/clinic", "/v1/doctor-contacts",
            "/v1/settings/clinic", "/v1/doctor-contacts"
        ])
        XCTAssertTrue(http.requests.allSatisfy {
            $0.httpMethod == "GET" && $0.value(forHTTPHeaderField: "Authorization") == "Bearer synthetic-token"
        })
    }

    func testPanColorsKeepDistinctContactIDsAndServerRemovalClearsLinkedFallback() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let clinic = ClinicSettingsCache(currentStore: { fixture.store })
        let first = DoctorContact(id: alpha, name: "Synthetic Same Name", emailTo: "")
        first.clinicAuthorityScope = clinic.scope
        first.linkedLocalPanColor = "Red"
        let second = DoctorContact(id: beta, name: "Synthetic Same Name", emailTo: "")
        second.clinicAuthorityScope = clinic.scope
        let lab = LabSettingsService.shared
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (200, settingsJSON(colors: "{}")), (404, "{}"),
            (200, settingsJSON(colors: #"{"\#(alpha.uuidString)":"Blue Pearl","\#(beta.uuidString)":"Green Pearl"}"#)), (404, "{}"),
            (200, settingsJSON(colors: #"{"\#(beta.uuidString)":"Green Pearl"}"#)), (404, "{}")
        ])
        await fixture.refresh(http)
        clinic.reload()
        XCTAssertEqual(lab.panColor(for: first, clinic: clinic), "Red")

        await fixture.refresh(http)
        clinic.reload()
        let mappings = lab.effectivePanColors(for: [first, second], clinic: clinic)
        XCTAssertEqual(Set(LabSettingsService.panColorOptions(from: mappings)).intersection(["Blue Pearl", "Green Pearl"]), ["Blue Pearl", "Green Pearl"])

        await fixture.refresh(http)
        clinic.reload()
        XCTAssertNil(lab.panColor(for: first, clinic: clinic))
        XCTAssertEqual(lab.panColor(for: second, clinic: clinic), "Green Pearl")
    }

    func testClinicOnlyRefreshRespectsCadence() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let http = FakeWebCDLSyncHTTPClient(responses: [(404, "{}"), (404, "{}"), (404, "{}"), (404, "{}")])
        var date = Date(timeIntervalSince1970: 100)
        let runner = WebCDLSyncManualActionRunner(
            isEnabled: true,
            backendURLString: WebCDLSyncClient.defaultBackendURLString,
            accountIdentifier: "synthetic-account",
            bearerToken: "synthetic-token",
            isPaused: false,
            completeSnapshotSyncApproved: true,
            sourceDeviceId: "iphone-synthetic",
            clientFactory: WebCDLSyncManualClientFactory(httpClient: http),
            stateStoreFactory: { _, _ in fixture.store },
            now: { date }
        )
        await runner.refreshClinicSettingsIfDue(in: fixture.context, interval: 60)
        date = date.addingTimeInterval(59)
        await runner.refreshClinicSettingsIfDue(in: fixture.context, interval: 60)
        XCTAssertEqual(http.requests.count, 2)
        date = date.addingTimeInterval(1)
        await runner.refreshClinicSettingsIfDue(in: fixture.context, interval: 60)
        XCTAssertEqual(http.requests.map { $0.url?.path }, [
            "/v1/settings/clinic", "/v1/doctor-contacts",
            "/v1/settings/clinic", "/v1/doctor-contacts"
        ])
    }

    func testSnapshotPagesAndSuccessiveDeltasConverge() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a1 = item(alpha, name: "Synthetic Alpha", version: 1)
        let a2 = item(alpha, name: "Synthetic Alpha Updated", version: 2)
        let b1 = item(beta, name: "Synthetic Beta", version: 1)
        let b3 = item(beta, name: "Synthetic Beta Restored", version: 3)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("s-page", items: [a1], hasMore: true), page("snapshot", items: [b1]),
            page("d-page", items: [a2], hasMore: true), page("delta-1", tombstones: [tombstone(beta, 2)]),
            (404, "{}"), page("delta-2", items: [b3], tombstones: [tombstone(alpha, 3)])
        ])
        await fixture.refresh(http)
        let contactsAfterFirstDelta = try fixture.contacts()
        XCTAssertEqual(contactsAfterFirstDelta.map(\.name), ["Synthetic Alpha Updated"])
        XCTAssertEqual(contactsAfterFirstDelta.first?.practice, "Synthetic Practice")
        XCTAssertEqual(contactsAfterFirstDelta.first?.emailCC, "one@example.test,two@example.test")
        XCTAssertEqual(contactsAfterFirstDelta.first?.sendDailyReport, true)
        XCTAssertEqual(contactsAfterFirstDelta.first?.preferredTimezone, "America/Chicago")
        XCTAssertEqual(fixture.store.loadClinicState().contacts?.checkpoint, "delta-1")

        await fixture.refresh(http)
        XCTAssertEqual(try fixture.contacts().map(\.name), ["Synthetic Beta Restored"])
        XCTAssertEqual(fixture.store.loadClinicState().contacts?.checkpoint, "delta-2")
        XCTAssertEqual(queries(http), [nil, "cursor=s-page", "since=snapshot", "cursor=d-page", "since=delta-1"])
    }

    func testCursorResetRestartsSnapshotSupportsLowerVersionsAndHoldsEditedContacts() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let a3 = item(alpha, name: "Synthetic Alpha", version: 3)
        let b3 = item(beta, name: "Synthetic Beta", version: 3)
        let g3 = item(gamma, name: "Synthetic Gamma", version: 3)
        let a1 = item(alpha, name: "Synthetic Alpha Restored", version: 1)
        let c1 = item(gamma, name: "Synthetic Gamma Restored", version: 1)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("initial", items: [a3, b3, g3]), page("old"),
            (404, "{}"), page("stale-page", hasMore: true), (410, #"{"error":"cursor_reset"}"#),
            page("restored", items: [a1, c1]), page("new")
        ])
        await fixture.refresh(http)
        for doctor in try fixture.contacts() where doctor.id != alpha {
            doctor.emailTo = "local-edits@example.test"
        }
        try fixture.context.save()

        await fixture.refresh(http)
        let contacts = try fixture.contacts()
        XCTAssertEqual(contacts.first { $0.id == alpha }?.name, "Synthetic Alpha Restored")
        XCTAssertEqual(contacts.first { $0.id == alpha }?.clinicAuthorityVersion, 1)
        XCTAssertEqual(contacts.first { $0.id == beta }?.emailTo, "local-edits@example.test")
        XCTAssertEqual(contacts.first { $0.id == beta }?.clinicReviewReason, "Clinic contact removed. Local changes need review")
        XCTAssertEqual(contacts.first { $0.id == gamma }?.emailTo, "local-edits@example.test")
        XCTAssertEqual(contacts.first { $0.id == gamma }?.clinicReviewReason, "Local changes need review")
        XCTAssertEqual(fixture.store.loadClinicState().contacts?.checkpoint, "new")
        XCTAssertEqual(queries(http), [nil, "since=initial", "since=old", "cursor=stale-page", nil, "since=restored"])
    }

    func testPhoneOnlyLinksUniqueNamesAndPreservesReportHistory() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let unique = DoctorContact(name: "Synthetic-Alpha", emailTo: "local@example.test")
        let localOnly = DoctorContact(name: "Synthetic Local", emailTo: "")
        let ambiguous = DoctorContact(name: "Synthetic Beta", emailTo: "")
        let fallback = DoctorContact(name: "李", emailTo: "")
        for doctor in [unique, localOnly, ambiguous, fallback] { fixture.context.insert(doctor) }
        let log = DoctorDailyReportLog(
            doctorID: unique.id, doctorName: unique.name, reportDate: Date(), sentTo: "local@example.test", status: "sent"
        )
        fixture.context.insert(log)
        let otherBeta = UUID(uuidString: "00000000-0000-4000-8000-000000000004")!
        let rows = [
            item(alpha, name: "Synthetic Alpha", version: 1), item(beta, name: "Synthetic Beta", version: 1),
            item(gamma, name: "王", version: 1), item(otherBeta, name: "Synthetic-Beta", version: 1)
        ]
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: rows), page("history", items: rows), page("delta")
        ])
        let uniqueID = unique.id
        await fixture.refresh(http)
        let contacts = try fixture.contacts()
        XCTAssertFalse(contacts.contains { $0.id == uniqueID })
        XCTAssertEqual(log.doctorID, alpha)
        XCTAssertEqual(contacts.first { $0.id == alpha }?.emailTo, "local@example.test")
        XCTAssertNotNil(contacts.first { $0.id == alpha }?.clinicReviewReason)
        XCTAssertEqual(contacts.first { $0.id == ambiguous.id }?.clinicReviewReason, "Possible clinic contact match needs review")
        XCTAssertEqual(contacts.first { $0.id == fallback.id }?.clinicReviewReason, "Possible clinic contact match needs review")
        XCTAssertNil(contacts.first { $0.id == localOnly.id }?.clinicReviewReason)
        XCTAssertTrue(contacts.contains { $0.id == localOnly.id })
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot"])
    }

    func testUpgradedPhoneReadsHistoryOnceBeforeLinking() async throws {
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let legacy = DoctorContact(id: beta, name: "Synthetic Alpha", emailTo: "old@example.test")
        fixture.context.insert(legacy)
        let server = item(alpha, name: "Synthetic Alpha", version: 1)
        let http = FakeWebCDLSyncHTTPClient(responses: [
            (404, "{}"), page("snapshot", items: [server]),
            page("history", items: [server], tombstones: [tombstone(beta, 2), tombstone(gamma, 2)]),
            page("delta"), (404, "{}"), page("next")
        ])
        await fixture.refresh(http)
        await fixture.refresh(http)
        XCTAssertEqual(legacy.clinicAuthorityScope, fixture.store.clinicScope)
        XCTAssertEqual(legacy.clinicReviewReason, "Clinic contact removed. Local changes need review")
        XCTAssertEqual(legacy.emailTo, "old@example.test")
        XCTAssertEqual(try fixture.contacts().count, 2)
        XCTAssertEqual(queries(http), [nil, "since=0", "since=snapshot", "since=delta"])
    }

    func testLegacyDecodeAndScopedSettingsPersistence() throws {
        let legacy = try JSONDecoder().decode(ClinicSyncState.self, from: Data("{}".utf8))
        XCTAssertNil(legacy.settings)
        XCTAssertNil(legacy.contacts)
        let olderCaseState = try WebCDLSyncCoding.makeDecoder().decode(
            WebCDLSyncState.self, from: Data(#"{"lastPullCursor":"legacy"}"#.utf8)
        )
        XCTAssertEqual(olderCaseState.lastPullCursor, "legacy")
        let fixture = try Fixture()
        defer { fixture.cleanup() }
        let values = ClinicSettingsValues(turnaround: .init(defaultWorkdays: 11, caseTypeOverrides: [:]), labs: [], panColors: [alpha: "Metal Pearl"])
        try fixture.store.updateClinicState { $0.settings = values }
        let restored = ClinicSettingsCache(currentStore: { fixture.store })
        XCTAssertEqual(restored.state.settings, values)
        XCTAssertEqual(restored.state.settings?.offeredLabs, ["CDL"])
    }

    private func settingsJSON(colors: String) -> String {
        """
        {"sections":[{"section":"turnaround_rules","value":{"defaultWorkdays":11,"caseTypeOverrides":{}}},{"section":"labs","value":[]},{"section":"pan_colors","value":\(colors)}]}
        """
    }

    private func page(
        _ cursor: String, items: [String] = [], tombstones: [String] = [], hasMore: Bool = false
    ) -> (Int, String) {
        (200, """
        {"doctorContacts":[\(items.joined(separator: ","))],"tombstones":[\(tombstones.joined(separator: ","))],"hasMore":\(hasMore),"nextCursor":"\(cursor)"}
        """)
    }

    private func item(_ id: UUID, name: String, version: Int) -> String {
        """
        {"id":"\(id.uuidString)","name":"\(name)","practice":"Synthetic Practice","emailCc":["one@example.test","two@example.test"],"preferredTimezone":"America/Chicago","syncVersion":\(version),"createdAt":"\(time)","updatedAt":"\(time)"}
        """
    }

    private func tombstone(_ id: UUID, _ version: Int) -> String {
        """
        {"stableId":"\(id.uuidString)","syncVersion":\(version),"deletedAt":"\(time)"}
        """
    }

    private func queries(_ http: FakeWebCDLSyncHTTPClient) -> [String?] {
        http.requests.filter { $0.url?.path == "/v1/doctor-contacts" }.map { $0.url?.query }
    }

    @MainActor
    private struct Fixture {
        let suite = "ClinicSettingsSyncServiceTests-\(UUID())"
        let defaults: UserDefaults
        let container: ModelContainer
        let context: ModelContext
        let store: WebCDLSyncStateStore

        init() throws {
            defaults = UserDefaults(suiteName: suite)!
            container = try ModelContainer(
                for: DoctorContact.self, DoctorDailyReportLog.self,
                configurations: ModelConfiguration(isStoredInMemoryOnly: true)
            )
            context = container.mainContext
            store = WebCDLSyncStateStore(defaults: defaults, key: "synthetic-clinic")
        }

        func cleanup() {
            defaults.removePersistentDomain(forName: suite)
        }

        func contacts() throws -> [DoctorContact] {
            try context.fetch(FetchDescriptor<DoctorContact>())
        }

        func refresh(_ http: FakeWebCDLSyncHTTPClient) async {
            let client = try! WebCDLSyncClient(httpClient: http, authTokenProvider: { "synthetic-token" })
            await ClinicSettingsSyncService.refresh(client: client, store: store, in: context, at: Date())
        }
    }
}
