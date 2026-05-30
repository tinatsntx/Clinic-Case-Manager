import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLSyncStateStoreTests: XCTestCase {
    func testSaveLoadAndClearState() throws {
        let suiteName = "WebCDLSyncStateStoreTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer {
            defaults.removePersistentDomain(forName: suiteName)
        }
        let store = WebCDLSyncStateStore(defaults: defaults, key: "state")
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: 1,
            pulledTombstones: 2,
            pulledChangesPendingApply: 3,
            preparedLocalChanges: 4,
            accepted: 5,
            conflicts: 6,
            rejected: 7,
            lastCursor: "cursor-2",
            completedAt: Date(timeIntervalSince1970: 1_780_000_000)
        )
        let state = WebCDLSyncState(
            lastPullCursor: "cursor-1",
            lastSuccessfulSyncAt: Date(timeIntervalSince1970: 1_780_000_001),
            lastSyncSummary: summary,
            perCaseServerSyncVersion: ["00000000-0000-0000-0000-000000000001": 3],
            perCaseLastSyncedAt: ["00000000-0000-0000-0000-000000000001": Date(timeIntervalSince1970: 1_780_000_002)],
            perCaseProjectionFingerprint: ["00000000-0000-0000-0000-000000000001": "synthetic-fingerprint"],
            perCaseLocalOnlyFingerprint: ["00000000-0000-0000-0000-000000000001": "local-only-fingerprint"]
        )

        try store.save(state)

        XCTAssertEqual(store.load(), state)
        store.clear()
        XCTAssertEqual(store.load(), .empty)
    }

    func testStorageKeyIsScopedByBackendAndAccount() {
        let first = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "admin-role-user"
        )
        let second = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "viewer-role-user"
        )
        let third = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api-alt.cliniccasemanager.app",
            accountIdentifier: "admin-role-user"
        )
        let fourth = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "auth0|abc"
        )
        let fifth = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "auth0-abc"
        )
        let sixth = WebCDLSyncStateStore.storageKey(
            backendIdentifier: "https://api.cliniccasemanager.app",
            accountIdentifier: "Admin-Role-User"
        )

        XCTAssertNotEqual(first, second)
        XCTAssertNotEqual(first, third)
        XCTAssertNotEqual(fourth, fifth)
        XCTAssertNotEqual(first, sixth)
        XCTAssertTrue(first.hasPrefix("WebCDLSyncState.v1."))
        XCTAssertFalse(first.contains("https://"))
        XCTAssertFalse(first.contains("api.cliniccasemanager.app"))
        XCTAssertFalse(first.contains("admin-role-user"))
    }
}
