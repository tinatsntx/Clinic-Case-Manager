import Foundation
import XCTest
@testable import ClinicCaseManagerAgent

final class WebCDLDeviceRecordSyncStateStoreTests: XCTestCase {
    func testUnreadableSidecarLoadsAsEmptySoNothingIsPushed() throws {
        let suite = "WebCDLDeviceRecordSyncStateStoreTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let backend = "https://clinic.example.test"
        let account = "synthetic-operator"
        let key = WebCDLSyncStateStore.storageKey(backendIdentifier: backend, accountIdentifier: account)
            + ".deviceRecords.v1"
        defaults.set(Data("not a sidecar".utf8), forKey: key)

        let loaded = try WebCDLSyncStateStore(
            defaults: defaults, backendIdentifier: backend, accountIdentifier: account
        ).deviceRecordStore.load()
        XCTAssertEqual(loaded, WebCDLDeviceRecordSyncState())
    }

    func testReloadScopesByBackendAccountTypeAndStableID() throws {
        let suite = "WebCDLDeviceRecordSyncStateStoreTests-\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let backend = "https://clinic.example.test"
        let account = "synthetic-operator"
        let id = "00000000-0000-0000-0000-0000000000ab"
        let store = WebCDLSyncStateStore(
            defaults: defaults, backendIdentifier: backend, accountIdentifier: account
        ).deviceRecordStore
        var state = WebCDLDeviceRecordSyncState()
        state[.taskItem, id] = .init(
            serverSyncVersion: 7,
            acceptedBaseline: .init(syncVersion: 5, fingerprint: "synthetic-hash"),
            needsReview: .init(code: .syncConflict, clientBaseSyncVersion: 5, conflictingFields: ["status"])
        )
        state[.patient, id] = .init(needsFullPull: .unknownBaseVersion)
        try store.save(state)

        let reloaded = try WebCDLDeviceRecordSyncStateStore(
            defaults: defaults, backendIdentifier: backend, accountIdentifier: account
        ).load()
        XCTAssertEqual(reloaded, state)
        XCTAssertEqual(reloaded.entries(for: .taskItem)[id], reloaded[.taskItem, id.uppercased()])
        XCTAssertNil(reloaded[.doctorContact, id])

        let otherAccount = WebCDLDeviceRecordSyncStateStore(
            defaults: defaults, backendIdentifier: backend, accountIdentifier: "other-operator"
        )
        let otherBackend = WebCDLDeviceRecordSyncStateStore(
            defaults: defaults, backendIdentifier: "https://other.example.test", accountIdentifier: account
        )
        XCTAssertEqual(try otherAccount.load(), WebCDLDeviceRecordSyncState())
        XCTAssertEqual(try otherBackend.load(), WebCDLDeviceRecordSyncState())
    }

    func testSidecarWrittenBeforeSubmissionTrackingDecodes() throws {
        let old = Data("""
        {"records":{"taskItem":{"synthetic-id":{"serverSyncVersion":1,
        "acceptedBaseline":{"syncVersion":1,"fingerprint":"synthetic"},"needsFullPull":"unconfirmedBatch"}}}}
        """.utf8)
        let state = try JSONDecoder().decode(WebCDLDeviceRecordSyncState.self, from: old)
        let entry = try XCTUnwrap(state[.taskItem, "synthetic-id"])
        XCTAssertEqual(entry.needsFullPull, .unconfirmedBatch)
        XCTAssertEqual(entry.acceptedBaseline?.syncVersion, 1)
        XCTAssertNil(entry.submission)
        XCTAssertNil(entry.preserveLocalEdit)
        XCTAssertNil(entry.reviewedLocalUpdatedAt)
        XCTAssertNil(entry.editorConflictFields)
        XCTAssertNil(entry.legacyContactOmittedFields)
    }

    func testPostSubmissionEditsUseTimeAndBothFingerprints() {
        let submittedAt = Date(timeIntervalSince1970: 1)
        let entry = WebCDLDeviceRecordSyncState.Entry(
            acceptedBaseline: .init(syncVersion: 1, fingerprint: "baseline"),
            submission: .init(fingerprint: "submitted", updatedAt: submittedAt)
        )
        XCTAssertFalse(entry.editedAfterSubmission(fingerprint: "baseline", updatedAt: submittedAt))
        XCTAssertFalse(entry.editedAfterSubmission(fingerprint: "submitted", updatedAt: submittedAt))
        XCTAssertTrue(entry.editedAfterSubmission(fingerprint: "third", updatedAt: submittedAt))
        XCTAssertTrue(entry.editedAfterSubmission(fingerprint: "baseline", updatedAt: submittedAt.addingTimeInterval(1)))
        XCTAssertTrue(entry.editedAfterSubmission(fingerprint: "baseline", updatedAt: submittedAt.addingTimeInterval(-1)))
    }

    func testSuppressionRequiresMatchingFingerprintAtTheSameBase() {
        let id = "00000000-0000-0000-0000-0000000000ab"
        var state = WebCDLDeviceRecordSyncState()
        XCTAssertNil(state.pushBase(for: .taskItem, stableId: id, fingerprint: "a"))

        state[.taskItem, id] = .init(serverSyncVersion: 0)
        XCTAssertEqual(state.pushBase(for: .taskItem, stableId: id, fingerprint: "a"), 0)

        state[.taskItem, id] = .init(
            serverSyncVersion: 3, acceptedBaseline: .init(syncVersion: 3, fingerprint: "a")
        )
        XCTAssertNil(state.pushBase(for: .taskItem, stableId: id, fingerprint: "a"))
        XCTAssertEqual(state.pushBase(for: .taskItem, stableId: id, fingerprint: "b"), 3)

        state[.taskItem, id]?.serverSyncVersion = 4
        XCTAssertEqual(state.pushBase(for: .taskItem, stableId: id, fingerprint: "a"), 4)
    }
}
