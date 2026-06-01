import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncChangeTrackerTests: XCTestCase {
    func testRecordUpsertMarksCaseDirtyWithoutPersistingPayloadValues() throws {
        let defaults = makeChangeTrackerDefaults()
        let settings = makeChangeTrackerSettings(defaults: defaults)
        let store = makeChangeTrackerStateStore(defaults: defaults)
        let row = makeChangeTrackerRow(
            patientId: "SYNTHETIC, S1001",
            updatedAt: Date(timeIntervalSince1970: 100)
        )

        let result = WebCDLSyncChangeTracker.recordUpsert(
            row: row,
            settings: settings,
            notificationCenter: NotificationCenter(),
            stateStoreFactory: { _, _ in store }
        )

        XCTAssertEqual(result, .recorded(.upsert))
        let key = row.id.uuidString.lowercased()
        let entry = store.load().changeLedger[key]
        XCTAssertEqual(entry?.pendingOperation, .upsert)
        XCTAssertEqual(entry?.dirtySince, row.updatedAt)
        XCTAssertEqual(entry?.lastKnownLocalUpdatedAt, row.updatedAt)
        XCTAssertNil(entry?.lastKnownServerSyncVersion)
        XCTAssertEqual(entry?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)

        let persistedState = try XCTUnwrap(defaults.data(
            forKey: WebCDLSyncStateStore.storageKey(
                backendIdentifier: settings.backendURL,
                accountIdentifier: settings.accountIdentifier
            )
        ))
        let persistedText = String(decoding: persistedState, as: UTF8.self)
        XCTAssertFalse(persistedText.contains("SYNTHETIC"))
        XCTAssertFalse(persistedText.contains("Ada Lovelace"))
    }

    func testRecordUpsertDoesNotClearPendingConflict() throws {
        let defaults = makeChangeTrackerDefaults()
        let settings = makeChangeTrackerSettings(defaults: defaults)
        let store = makeChangeTrackerStateStore(defaults: defaults)
        let row = makeChangeTrackerRow(updatedAt: Date(timeIntervalSince1970: 200))
        let key = row.id.uuidString.lowercased()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 4],
            changeLedger: [
                key: WebCDLSyncChangeLedgerEntry(
                    stableId: row.id,
                    dirtySince: Date(timeIntervalSince1970: 150),
                    lastKnownServerSyncVersion: 4,
                    pendingOperation: .upsert,
                    lastErrorReason: "backend_newer",
                    conflictState: .conflicted
                )
            ]
        ))

        let result = WebCDLSyncChangeTracker.recordUpsert(
            row: row,
            settings: settings,
            notificationCenter: NotificationCenter(),
            stateStoreFactory: { _, _ in store }
        )

        XCTAssertEqual(result, .skippedPendingReview)
        let entry = store.load().changeLedger[key]
        XCTAssertEqual(entry?.pendingOperation, .upsert)
        XCTAssertEqual(entry?.lastErrorReason, "backend_newer")
        XCTAssertEqual(entry?.conflictState, .conflicted)
        XCTAssertEqual(entry?.lastKnownLocalUpdatedAt, row.updatedAt)
        XCTAssertEqual(entry?.lastKnownServerSyncVersion, 4)
    }

    func testRecordArchiveMarksTrackedCaseDirty() throws {
        let defaults = makeChangeTrackerDefaults()
        let settings = makeChangeTrackerSettings(defaults: defaults)
        let store = makeChangeTrackerStateStore(defaults: defaults)
        let stableId = UUID(uuidString: "00000000-0000-0000-0000-000000000101")!
        let key = stableId.uuidString.lowercased()
        try store.save(WebCDLSyncState(
            lastPullCursor: nil,
            lastSuccessfulSyncAt: nil,
            lastSyncSummary: nil,
            perCaseServerSyncVersion: [key: 7]
        ))

        let result = WebCDLSyncChangeTracker.recordArchive(
            stableId: stableId,
            settings: settings,
            notificationCenter: NotificationCenter(),
            stateStoreFactory: { _, _ in store },
            now: { Date(timeIntervalSince1970: 300) }
        )

        XCTAssertEqual(result, .recorded(.archive))
        let entry = store.load().changeLedger[key]
        XCTAssertEqual(entry?.pendingOperation, .archive)
        XCTAssertEqual(entry?.dirtySince, Date(timeIntervalSince1970: 300))
        XCTAssertNil(entry?.lastKnownLocalUpdatedAt)
        XCTAssertEqual(entry?.lastKnownServerSyncVersion, 7)
        XCTAssertEqual(entry?.conflictState, WebCDLSyncChangeLedgerEntry.ConflictState.none)
    }

    func testRecordArchiveSkipsUntrackedCase() {
        let defaults = makeChangeTrackerDefaults()
        let settings = makeChangeTrackerSettings(defaults: defaults)
        let store = makeChangeTrackerStateStore(defaults: defaults)

        let result = WebCDLSyncChangeTracker.recordArchive(
            stableId: UUID(uuidString: "00000000-0000-0000-0000-000000000102")!,
            settings: settings,
            notificationCenter: NotificationCenter(),
            stateStoreFactory: { _, _ in store }
        )

        XCTAssertEqual(result, .skippedUntrackedArchive)
        XCTAssertTrue(store.load().changeLedger.isEmpty)
    }

    func testRecordChangePostsOperationOnlyNotification() throws {
        let defaults = makeChangeTrackerDefaults()
        let settings = makeChangeTrackerSettings(defaults: defaults)
        let store = makeChangeTrackerStateStore(defaults: defaults)
        let notificationCenter = NotificationCenter()
        var userInfo: [AnyHashable: Any]?
        let observer = notificationCenter.addObserver(
            forName: .webCDLSyncLocalChangeRecorded,
            object: nil,
            queue: nil
        ) { notification in
            userInfo = notification.userInfo
        }
        defer {
            notificationCenter.removeObserver(observer)
        }

        WebCDLSyncChangeTracker.recordUpsert(
            row: makeChangeTrackerRow(patientId: "SYNTHETIC, S1002"),
            settings: settings,
            notificationCenter: notificationCenter,
            stateStoreFactory: { _, _ in store }
        )

        let info = try XCTUnwrap(userInfo)
        XCTAssertEqual(info[WebCDLSyncChangeTracker.notificationOperationKey] as? String, "upsert")
        XCTAssertEqual(info.count, 1)
        XCTAssertFalse(String(describing: info).contains("SYNTHETIC"))
    }

    func testRecordUpsertSkipsWithoutAccountScope() {
        let defaults = makeChangeTrackerDefaults()
        let settings = makeChangeTrackerSettings(defaults: defaults, account: " ")

        let result = WebCDLSyncChangeTracker.recordUpsert(
            row: makeChangeTrackerRow(),
            settings: settings,
            notificationCenter: NotificationCenter(),
            stateStoreFactory: { _, _ in
                XCTFail("State store should not be opened without a sync scope")
                return WebCDLSyncStateStore(defaults: defaults, key: "unused")
            }
        )

        XCTAssertEqual(result, .skippedMissingScope)
    }
}

private final class ChangeTrackerTokenStore: WebCDLSyncSecureTokenStoring {
    var token = "synthetic-token"

    func loadToken() throws -> String {
        token
    }

    func saveToken(_ token: String) throws {
        self.token = token
    }

    func deleteToken() throws {
        token = ""
    }
}

private func makeChangeTrackerDefaults() -> UserDefaults {
    let suiteName = "WebCDLSyncChangeTrackerTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName)!
    defaults.removePersistentDomain(forName: suiteName)
    return defaults
}

@MainActor
private func makeChangeTrackerSettings(
    defaults: UserDefaults,
    account: String = "synthetic-admin"
) -> WebCDLSyncConnectionSettings {
    let settings = WebCDLSyncConnectionSettings(
        defaults: defaults,
        tokenStore: ChangeTrackerTokenStore()
    )
    settings.backendURL = "https://api.cliniccasemanager.app"
    settings.accountIdentifier = account
    settings.bearerToken = "synthetic-token"
    return settings
}

private func makeChangeTrackerStateStore(defaults: UserDefaults) -> WebCDLSyncStateStore {
    WebCDLSyncStateStore(
        defaults: defaults,
        backendIdentifier: "https://api.cliniccasemanager.app",
        accountIdentifier: "synthetic-admin"
    )
}

private func makeChangeTrackerRow(
    patientId: String = "SYNTHETIC, S1000",
    updatedAt: Date = Date(timeIntervalSince1970: 42)
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-000000000100")!,
        date: Date(timeIntervalSince1970: 1),
        direction: "Outgoing",
        status: "sent",
        provider: "Dr Synthetic",
        patientId: patientId,
        caseType: "Crown",
        notes: "Ada Lovelace synthetic note",
        createdAt: Date(timeIntervalSince1970: 1),
        updatedAt: updatedAt
    )
}
