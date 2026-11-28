import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class WebCDLSyncBidirectionalSmokeHarnessTests: XCTestCase {
    func testAutomatedBidirectionalSmokePushesPullsAppliesAndArchivesSyntheticCase() async throws {
        let container = try makeSmokeContainer()
        let context = ModelContext(container)
        let localRow = makeSmokeCase(id: 8001, status: "intake")
        context.insert(localRow)
        try context.save()

        let client = ContractSmokeWebCDLSyncClient()
        let store = makeSmokeStateStore()
        let workflow = makeSmokeWorkflow(client: client, store: store)

        let pushSummary = try await workflow.sync(in: context)

        let key = stableKey(localRow.id)
        XCTAssertEqual(pushSummary.accepted, 1)
        XCTAssertEqual(pushSummary.preparedLocalChanges, 1)
        XCTAssertEqual(store.load().perCaseServerSyncVersion[key], 1)
        XCTAssertEqual(
            WebCDLSyncStatusService.status(for: localRow, state: store.load()).kind,
            .synced
        )
        XCTAssertEqual(client.activityDescriptions, [
            "iphone_sync_push source=iphone operation=upsert fields=case"
        ])

        try client.applyWebUpdate(stableId: localRow.id, changedFields: ["status"]) { record in
            record.status = "at-CDL"
        }
        let webUpdateSummary = try await workflow.sync(in: context)

        let updatedRows = try context.fetch(FetchDescriptor<CDLCaseLog>())
        XCTAssertEqual(webUpdateSummary.pulledCases, 1)
        XCTAssertEqual(webUpdateSummary.accepted, 1)
        XCTAssertEqual(updatedRows.count, 1)
        XCTAssertEqual(updatedRows.first?.status, "at-CDL")
        XCTAssertEqual(store.load().perCaseServerSyncVersion[key], 2)
        XCTAssertEqual(
            WebCDLSyncStatusService.status(for: updatedRows[0], state: store.load()).kind,
            .synced
        )

        try client.archiveFromWeb(stableId: localRow.id)
        let archiveSummary = try await workflow.sync(in: context)

        XCTAssertEqual(archiveSummary.pulledTombstones, 1)
        XCTAssertEqual(archiveSummary.accepted, 1)
        XCTAssertTrue(try context.fetch(FetchDescriptor<CDLCaseLog>()).isEmpty)
        XCTAssertNil(store.load().perCaseServerSyncVersion[key])
        XCTAssertNil(store.load().perCaseProjectionFingerprint[key])
        XCTAssertEqual(client.pushRequests.count, 3)
        XCTAssertEqual(client.pushRequests.map(\.changes.count), [1, 0, 0])
        XCTAssertEqual(client.pullRequests.map(\.sinceCursor), [nil, "0", "0", "1", "2", "2", "3"])
        XCTAssertEqual(client.activityDescriptions, [
            "iphone_sync_push source=iphone operation=upsert fields=case",
            "web_sync_update source=web operation=upsert fields=status",
            "web_sync_archive source=web operation=archive fields=tombstone"
        ])
        XCTAssertFalse(client.activityDescriptions.joined(separator: "\n").contains(localRow.patientId))
        XCTAssertFalse(client.activityDescriptions.joined(separator: "\n").contains("doctorCaseId"))
    }

    func testAutomatedBidirectionalSmokeRecordsConflictWhenWebAndIPhoneChangeSameCase() async throws {
        let container = try makeSmokeContainer()
        let context = ModelContext(container)
        let localRow = makeSmokeCase(id: 8002, status: "intake")
        context.insert(localRow)
        try context.save()

        let client = ContractSmokeWebCDLSyncClient()
        let store = makeSmokeStateStore()
        let workflow = makeSmokeWorkflow(client: client, store: store)
        _ = try await workflow.sync(in: context)
        let pushCountAfterBaseline = client.pushRequests.count

        localRow.status = "rework"
        // Equal timestamps are intentionally ambiguous and must remain pending
        // for manual conflict review instead of being auto-resolved.
        localRow.updatedAt = makeSmokeDate(2)
        try context.save()
        try client.applyWebUpdate(stableId: localRow.id, changedFields: ["status"]) { record in
            record.status = "completed"
            record.completedAt = makeSmokeDate(40)
        }

        let conflictSummary = try await workflow.sync(in: context)

        let state = store.load()
        let pendingItem = try XCTUnwrap(state.pendingItems.first)
        XCTAssertEqual(conflictSummary.pulledCases, 1)
        XCTAssertEqual(conflictSummary.pulledChangesPendingApply, 1)
        XCTAssertEqual(conflictSummary.conflicts, 1)
        XCTAssertEqual(conflictSummary.pendingSummary.conflictingPulledChanges, 1)
        XCTAssertEqual(conflictSummary.lastCursor, "1")
        XCTAssertEqual(client.pushRequests.count, pushCountAfterBaseline)
        XCTAssertEqual(localRow.status, "rework")
        XCTAssertEqual(pendingItem.stableId, localRow.id)
        XCTAssertEqual(pendingItem.operation, .upsert)
        XCTAssertEqual(pendingItem.reason, "local_changes_pending")
        XCTAssertEqual(pendingItem.serverSyncVersion, 2)
        XCTAssertTrue(pendingItem.fieldNamesChanged.contains("status"))
        XCTAssertEqual(WebCDLSyncStatusService.status(for: localRow, state: state).kind, .conflict)
        XCTAssertEqual(client.activityDescriptions, [
            "iphone_sync_push source=iphone operation=upsert fields=case",
            "web_sync_update source=web operation=upsert fields=status"
        ])
        XCTAssertFalse(client.activityDescriptions.joined(separator: "\n").contains(localRow.patientId))
    }

    private func makeSmokeWorkflow(
        client: WebCDLSyncClienting,
        store: WebCDLSyncStateStore
    ) -> WebCDLSyncTwoWayWorkflow {
        WebCDLSyncTwoWayWorkflow(
            isEnabled: true,
            clientId: "non-phi-contract-smoke-client",
            sourceDeviceId: "iphone-contract-smoke-device",
            client: client,
            stateStore: store,
            now: { makeSmokeDate(100) },
            canApplyConflictResolution: { true }
        )
    }
}

private final class ContractSmokeWebCDLSyncClient: WebCDLSyncClienting {
    private struct Event {
        var sequence: Int
        var caseRecord: WebCDLCaseSyncEnvelope?
        var tombstone: WebCDLSyncTombstone?
    }

    private(set) var pullRequests: [WebCDLSyncPullRequest] = []
    private(set) var pushRequests: [WebCDLSyncPushRequest] = []
    private(set) var activityDescriptions: [String] = []
    private var recordsByStableId: [UUID: WebCDLCaseSyncEnvelope] = [:]
    private var tombstonesByStableId: [UUID: WebCDLSyncTombstone] = [:]
    private var events: [Event] = []
    private var sequence = 0

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        pullRequests.append(request)
        let since = cursorValue(request.sinceCursor)
        let matchingEvents = events.filter { $0.sequence > since }
        return WebCDLSyncPullResponse(
            serverTime: makeSmokeDate(TimeInterval(sequence)),
            nextCursor: "\(sequence)",
            hasMore: false,
            cases: matchingEvents.compactMap(\.caseRecord),
            tombstones: matchingEvents.compactMap(\.tombstone)
        )
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        pushRequests.append(request)
        var accepted: [WebCDLSyncAcceptedChange] = []
        var conflicts: [WebCDLSyncConflict] = []
        var rejected: [WebCDLSyncRejectedChange] = []

        for change in request.changes {
            let currentVersion = recordsByStableId[change.stableId]?.sync.syncVersion ??
                tombstonesByStableId[change.stableId]?.syncVersion ?? 0
            guard change.baseSyncVersion == currentVersion else {
                if let serverRecord = recordsByStableId[change.stableId] {
                    conflicts.append(WebCDLSyncConflict(
                        stableId: change.stableId,
                        operation: change.operation,
                        reason: "sync_conflict",
                        serverSyncVersion: serverRecord.sync.syncVersion,
                        clientBaseSyncVersion: change.baseSyncVersion,
                        conflictingFields: ["status"],
                        serverRecord: serverRecord,
                        attemptedRecord: change.caseRecord
                    ))
                } else {
                    rejected.append(WebCDLSyncRejectedChange(
                        stableId: change.stableId,
                        operation: change.operation.rawValue,
                        error: "missing_server_record"
                    ))
                }
                continue
            }

            switch change.operation {
            case .upsert:
                guard let caseRecord = change.caseRecord else {
                    rejected.append(WebCDLSyncRejectedChange(
                        stableId: change.stableId,
                        operation: change.operation.rawValue,
                        error: "missing_case_record"
                    ))
                    continue
                }
                let normalized = advance(
                    caseRecord,
                    baseSyncVersion: currentVersion,
                    updateSource: "iphone",
                    sourceDeviceId: caseRecord.sync.sourceDeviceId
                )
                recordsByStableId[change.stableId] = normalized
                tombstonesByStableId.removeValue(forKey: change.stableId)
                events.append(Event(sequence: sequence, caseRecord: normalized, tombstone: nil))
                activityDescriptions.append("iphone_sync_push source=iphone operation=upsert fields=case")
                accepted.append(WebCDLSyncAcceptedChange(
                    stableId: change.stableId,
                    operation: .upsert,
                    status: currentVersion == 0 ? "created" : "updated",
                    syncVersion: normalized.sync.syncVersion,
                    caseRecord: normalized,
                    tombstone: nil
                ))
            case .archive:
                let tombstone = makeTombstone(stableId: change.stableId)
                recordsByStableId.removeValue(forKey: change.stableId)
                tombstonesByStableId[change.stableId] = tombstone
                events.append(Event(sequence: sequence, caseRecord: nil, tombstone: tombstone))
                activityDescriptions.append("iphone_sync_push source=iphone operation=archive fields=tombstone")
                accepted.append(WebCDLSyncAcceptedChange(
                    stableId: change.stableId,
                    operation: .archive,
                    status: "archived",
                    syncVersion: tombstone.syncVersion,
                    caseRecord: nil,
                    tombstone: tombstone
                ))
            }
        }

        return WebCDLSyncPushResponse(
            serverTime: makeSmokeDate(TimeInterval(sequence)),
            accepted: accepted,
            conflicts: conflicts,
            rejected: rejected,
            nextCursor: "\(sequence)"
        )
    }

    func applyWebUpdate(
        stableId: UUID,
        changedFields: [String],
        mutate: (inout WebCDLCaseSyncEnvelope.Record) -> Void
    ) throws {
        let current = try XCTUnwrap(recordsByStableId[stableId])
        var record = current.record
        mutate(&record)
        let updated = advance(
            WebCDLCaseSyncEnvelope(record: record, sync: current.sync),
            baseSyncVersion: current.sync.syncVersion,
            updateSource: "web",
            sourceDeviceId: "web"
        )
        recordsByStableId[stableId] = updated
        events.append(Event(sequence: sequence, caseRecord: updated, tombstone: nil))
        activityDescriptions.append(
            "web_sync_update source=web operation=upsert fields=\(changedFields.sorted().joined(separator: ","))"
        )
    }

    func archiveFromWeb(stableId: UUID) throws {
        _ = try XCTUnwrap(recordsByStableId[stableId])
        let tombstone = makeTombstone(stableId: stableId)
        recordsByStableId.removeValue(forKey: stableId)
        tombstonesByStableId[stableId] = tombstone
        events.append(Event(sequence: sequence, caseRecord: nil, tombstone: tombstone))
        activityDescriptions.append("web_sync_archive source=web operation=archive fields=tombstone")
    }

    private func advance(
        _ caseRecord: WebCDLCaseSyncEnvelope,
        baseSyncVersion: Int,
        updateSource: String,
        sourceDeviceId: String?
    ) -> WebCDLCaseSyncEnvelope {
        sequence += 1
        var updated = caseRecord
        updated.sync = WebCDLCaseSyncEnvelope.SyncMetadata(
            stableId: caseRecord.sync.stableId,
            syncVersion: sequence,
            createdAt: caseRecord.sync.createdAt,
            updatedAt: makeSmokeDate(TimeInterval(sequence)),
            deletedAt: nil,
            lastSyncedAt: makeSmokeDate(TimeInterval(sequence)),
            baseSyncVersion: baseSyncVersion,
            updateSource: updateSource,
            sourceDeviceId: sourceDeviceId,
            updatedByUserId: updateSource == "web" ? "web-operator" : nil,
            conflict: nil
        )
        return updated
    }

    private func makeTombstone(stableId: UUID) -> WebCDLSyncTombstone {
        sequence += 1
        return WebCDLSyncTombstone(
            stableId: stableId,
            syncVersion: sequence,
            updatedAt: makeSmokeDate(TimeInterval(sequence)),
            deletedAt: makeSmokeDate(TimeInterval(sequence))
        )
    }

    private func cursorValue(_ cursor: String?) -> Int {
        guard let cursor else { return 0 }
        return Int(cursor) ?? 0
    }
}

private func makeSmokeContainer() throws -> ModelContainer {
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

private func makeSmokeStateStore() -> WebCDLSyncStateStore {
    let suiteName = "WebCDLSyncBidirectionalSmokeHarnessTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suiteName) ?? .standard
    defaults.removePersistentDomain(forName: suiteName)
    return WebCDLSyncStateStore(defaults: defaults, key: "state")
}

private func makeSmokeCase(
    id: Int,
    status: String
) -> CDLCaseLog {
    CDLCaseLog(
        id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", id))")!,
        date: makeSmokeDate(1),
        direction: "Outgoing",
        status: status,
        provider: "Synthetic Provider",
        patientId: "SYNTHETIC, S\(String(format: "%04d", id))",
        caseType: "Crown",
        priority: "routine",
        sentToCdlAt: makeSmokeDate(2),
        receivedFromCdlAt: nil,
        completedAt: status == "completed" ? makeSmokeDate(5) : nil,
        labName: "CDL",
        docCaseId: "SYN-\(id)",
        product: "Crown",
        tooth: "8",
        shade: "A2",
        requestedReturnDate: makeSmokeDate(6),
        needsReview: false,
        createdAt: makeSmokeDate(3),
        updatedAt: makeSmokeDate(4)
    )
}

private func makeSmokeDate(_ offset: TimeInterval) -> Date {
    Date(timeIntervalSince1970: offset)
}

private func stableKey(_ stableId: UUID) -> String {
    stableId.uuidString.lowercased()
}
