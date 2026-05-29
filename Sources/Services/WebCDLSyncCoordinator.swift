import Foundation

protocol WebCDLSyncClienting {
    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse
    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse
}

extension WebCDLSyncClient: WebCDLSyncClienting {}

struct WebCDLSyncCoordinator {
    private let isEnabled: Bool
    private let clientId: String
    private let sourceDeviceId: String?
    private let client: WebCDLSyncClienting
    private let stateStore: WebCDLSyncStateStore
    private let now: () -> Date
    private let maxPushChangesPerRequest: Int

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        clientId: String,
        sourceDeviceId: String? = nil,
        client: WebCDLSyncClienting,
        backendIdentifier: String = WebCDLSyncClient.defaultBackendURLString,
        stateStore: WebCDLSyncStateStore? = nil,
        now: @escaping () -> Date = Date.init,
        maxPushChangesPerRequest: Int = 100
    ) {
        self.isEnabled = isEnabled
        self.clientId = clientId
        self.sourceDeviceId = sourceDeviceId
        self.client = client
        self.stateStore = stateStore ?? WebCDLSyncStateStore(
            backendIdentifier: backendIdentifier,
            accountIdentifier: clientId
        )
        self.now = now
        self.maxPushChangesPerRequest = max(1, maxPushChangesPerRequest)
    }

    func previewSync(localCases: [CDLCaseLog]) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }
        let state = stateStore.load()
        let pullResponse = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
        let localChanges = makePushChanges(localCases: localCases, state: state)
        let pendingPulledChanges = pullResponse.cases.count + pullResponse.tombstones.count
        let summary = WebCDLSyncSummary(
            status: .previewed,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingPulledChanges,
            preparedLocalChanges: localChanges.count,
            accepted: 0,
            conflicts: 0,
            rejected: 0,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        )
        var nextState = state
        nextState.lastSyncSummary = summary
        try stateStore.save(nextState)
        return summary
    }

    func syncNow(localCases: [CDLCaseLog]) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }
        var state = stateStore.load()
        let pullResponse = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
        let localChanges = makePushChanges(localCases: localCases, state: state)
        let pendingPulledChanges = pullResponse.cases.count + pullResponse.tombstones.count
        let pushResponse = try await client.push(WebCDLSyncPushRequest(
            clientId: clientId,
            baseCursor: pullResponse.nextCursor,
            changes: localChanges
        ))
        let safeCursor = pendingPulledChanges == 0 && pushResponse.conflicts.isEmpty
            ? pullResponse.nextCursor
            : state.lastPullCursor
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingPulledChanges,
            preparedLocalChanges: localChanges.count,
            accepted: pushResponse.accepted.count,
            conflicts: pushResponse.conflicts.count,
            rejected: pushResponse.rejected.count,
            lastCursor: safeCursor,
            completedAt: now()
        )

        state.lastPullCursor = summary.lastCursor
        state.lastSuccessfulSyncAt = summary.completedAt
        state.lastSyncSummary = summary
        for accepted in pushResponse.accepted {
            let stableId = accepted.stableId.uuidString.lowercased()
            state.perCaseServerSyncVersion[stableId] = accepted.syncVersion
            if let updatedAt = accepted.caseRecord?.sync.updatedAt ?? accepted.tombstone?.updatedAt {
                state.perCaseLastSyncedAt[stableId] = updatedAt
            }
        }
        try stateStore.save(state)
        return summary
    }

    func makePushChanges(localCases: [CDLCaseLog], state: WebCDLSyncState) -> [WebCDLSyncPushChange] {
        localCases.compactMap { row in
            let stableId = row.id.uuidString.lowercased()
            if let lastSyncedAt = state.perCaseLastSyncedAt[stableId],
               lastSyncedAt >= row.updatedAt {
                return nil
            }
            let baseSyncVersion = state.perCaseServerSyncVersion[stableId] ?? 0
            return WebCDLSyncPushChange(
                stableId: row.id,
                baseSyncVersion: baseSyncVersion,
                clientUpdatedAt: row.updatedAt,
                operation: .upsert,
                caseRecord: WebCDLCaseSyncEnvelope(
                    row: row,
                    sourceDeviceId: sourceDeviceId ?? clientId,
                    syncVersion: baseSyncVersion,
                    baseSyncVersion: baseSyncVersion,
                    lastSyncedAt: state.lastSuccessfulSyncAt
                )
            )
        }.prefix(maxPushChangesPerRequest).map { $0 }
    }
}
