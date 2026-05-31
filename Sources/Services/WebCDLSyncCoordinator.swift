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

    func previewSync(
        localCases: [CDLCaseLog],
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }
        let state = stateStore.load()
        let pullResponse = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
        let applyPlan = WebCDLSyncApplyPlanner().plan(
            pullResponse: pullResponse,
            localCases: localCases,
            state: state
        )
        let localChanges = makePushChanges(
            localCases: localCases,
            state: state,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        )
        let pendingSummary = WebCDLSyncPendingSummary.fromApplyPlan(
            applyPlan,
            hasMore: pullResponse.hasMore
        )
        let pendingItems = applyPlan.pendingItems + (pullResponse.hasMore ? [.additionalPullPage()] : [])
        let pendingPulledChanges = pendingSummary.issueCount
        let summary = WebCDLSyncSummary(
            status: .previewed,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingPulledChanges,
            preparedLocalChanges: localChanges.count,
            accepted: 0,
            conflicts: 0,
            rejected: 0,
            pendingSummary: pendingSummary,
            lastCursor: state.lastPullCursor,
            completedAt: now()
        )
        var nextState = state
        nextState.lastSyncSummary = summary
        nextState.pendingItems = pendingItems
        try stateStore.save(nextState)
        return summary
    }

    func syncNow(
        localCases: [CDLCaseLog],
        localCasesAreCompleteSnapshot: Bool = false
    ) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            return .disabled()
        }
        var state = stateStore.load()
        let pullResponse = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: state.lastPullCursor,
            limit: nil
        ))
        let applyPlan = WebCDLSyncApplyPlanner().plan(
            pullResponse: pullResponse,
            localCases: localCases,
            state: state
        )
        let localChanges = makePushChanges(
            localCases: localCases,
            state: state,
            localCasesAreCompleteSnapshot: localCasesAreCompleteSnapshot
        )
        let pendingSummary = WebCDLSyncPendingSummary.fromApplyPlan(
            applyPlan,
            hasMore: pullResponse.hasMore
        )
        let pendingItems = applyPlan.pendingItems + (pullResponse.hasMore ? [.additionalPullPage()] : [])
        let pendingPulledChanges = pendingSummary.issueCount
        if pendingPulledChanges > 0 {
            let summary = WebCDLSyncSummary(
                status: .synced,
                pulledCases: pullResponse.cases.count,
                pulledTombstones: pullResponse.tombstones.count,
                pulledChangesPendingApply: pendingPulledChanges,
                preparedLocalChanges: localChanges.count,
                accepted: 0,
                conflicts: applyPlan.conflicts.count,
                rejected: 0,
                pendingSummary: pendingSummary,
                lastCursor: state.lastPullCursor,
                completedAt: now()
            )
            state.lastSyncSummary = summary
            state.pendingItems = pendingItems
            try stateStore.save(state)
            return summary
        }
        let localChangeFingerprints = Dictionary(
            uniqueKeysWithValues: localChanges.compactMap { change -> (String, String)? in
                guard let record = change.caseRecord?.record else { return nil }
                return (
                    change.stableId.uuidString.lowercased(),
                    WebCDLSyncProjection.fingerprint(for: record)
                )
            }
        )
        var localCasesByStableId: [String: CDLCaseLog] = [:]
        for row in localCases {
            localCasesByStableId[row.id.uuidString.lowercased()] = row
        }
        let localOnlyFingerprints = Dictionary(
            uniqueKeysWithValues: localChanges.compactMap { change -> (String, String)? in
                let stableId = change.stableId.uuidString.lowercased()
                guard let row = localCasesByStableId[stableId] else { return nil }
                return (
                    stableId,
                    WebCDLSyncLocalOnlyProjection.fingerprint(for: row)
                )
            }
        )
        let pushResponse = try await client.push(WebCDLSyncPushRequest(
            clientId: clientId,
            baseCursor: pullResponse.nextCursor,
            changes: localChanges
        ))
        let postPushPullResponse = try await pullAfterAcceptedPushesIfSafe(
            pullCursor: pullResponse.nextCursor,
            pushResponse: pushResponse,
            pendingPulledChanges: pendingPulledChanges
        )
        let postPushPendingChanges: Int
        let safeCursor: String?
        if let postPushPullResponse {
            postPushPendingChanges = postPushPullResponse.cases.count +
                postPushPullResponse.tombstones.count +
                (postPushPullResponse.hasMore ? 1 : 0)
            safeCursor = postPushPendingChanges == 0
                ? (postPushPullResponse.nextCursor ?? pullResponse.nextCursor ?? state.lastPullCursor)
                : state.lastPullCursor
        } else {
            postPushPendingChanges = 0
            safeCursor = state.lastPullCursor
        }
        let pushPendingSummary = WebCDLSyncPendingSummary(
            pulledChangesNeedingApply: 0,
            conflictingPulledChanges: 0,
            skippedExistingInserts: 0,
            skippedMissingUpdates: 0,
            skippedLocallyChangedUpdates: 0,
            skippedArchives: 0,
            additionalPullPages: 0,
            postPushServerChanges: postPushPendingChanges,
            pushConflicts: pushResponse.conflicts.count,
            pushRejected: pushResponse.rejected.count
        )
        let pushPendingItems = pushResponse.conflicts.map(WebCDLSyncPendingItem.pushConflict) +
            pushResponse.rejected.map(WebCDLSyncPendingItem.rejectedPush) +
            postPushPendingItems(from: postPushPullResponse)
        let summary = WebCDLSyncSummary(
            status: .synced,
            pulledCases: pullResponse.cases.count,
            pulledTombstones: pullResponse.tombstones.count,
            pulledChangesPendingApply: pendingPulledChanges + postPushPendingChanges,
            preparedLocalChanges: localChanges.count,
            accepted: pushResponse.accepted.count,
            conflicts: pushResponse.conflicts.count,
            rejected: pushResponse.rejected.count,
            pendingSummary: pushPendingSummary,
            lastCursor: safeCursor,
            completedAt: now()
        )

        state.lastPullCursor = summary.lastCursor
        state.lastSuccessfulSyncAt = summary.completedAt
        state.lastSyncSummary = summary
        state.pendingItems = pushPendingItems
        for accepted in pushResponse.accepted {
            let stableId = accepted.stableId.uuidString.lowercased()
            if accepted.tombstone != nil, accepted.caseRecord == nil {
                state.perCaseServerSyncVersion.removeValue(forKey: stableId)
                state.perCaseLastSyncedAt.removeValue(forKey: stableId)
                state.perCaseProjectionFingerprint.removeValue(forKey: stableId)
                state.perCaseLocalOnlyFingerprint.removeValue(forKey: stableId)
                continue
            }
            state.perCaseServerSyncVersion[stableId] = accepted.syncVersion
            if let updatedAt = accepted.caseRecord?.sync.updatedAt ?? accepted.tombstone?.updatedAt {
                state.perCaseLastSyncedAt[stableId] = updatedAt
            }
            if let fingerprint = localChangeFingerprints[stableId] {
                state.perCaseProjectionFingerprint[stableId] = fingerprint
            }
            if let fingerprint = localOnlyFingerprints[stableId] {
                state.perCaseLocalOnlyFingerprint[stableId] = fingerprint
            }
        }
        try stateStore.save(state)
        return summary
    }

    private func postPushPendingItems(from response: WebCDLSyncPullResponse?) -> [WebCDLSyncPendingItem] {
        guard let response else { return [] }
        let caseItems = response.cases.map { caseRecord in
            WebCDLSyncPendingItem(
                stableId: caseRecord.sync.stableId,
                operation: .upsert,
                reason: "server_change_after_push",
                serverSyncVersion: caseRecord.sync.syncVersion,
                localBaseSyncVersion: nil
            )
        }
        let tombstoneItems = response.tombstones.map { tombstone in
            WebCDLSyncPendingItem(
                stableId: tombstone.stableId,
                operation: .archive,
                reason: "server_archive_after_push",
                serverSyncVersion: tombstone.syncVersion,
                localBaseSyncVersion: nil
            )
        }
        let pageItems: [WebCDLSyncPendingItem] = response.hasMore ? [.additionalPullPage()] : []
        return caseItems + tombstoneItems + pageItems
    }

    func makePushChanges(
        localCases: [CDLCaseLog],
        state: WebCDLSyncState,
        localCasesAreCompleteSnapshot: Bool = false
    ) -> [WebCDLSyncPushChange] {
        let localStableIds = Set(localCases.map { $0.id.uuidString.lowercased() })
        let upsertChanges: [WebCDLSyncPushChange] = localCases.compactMap { (row: CDLCaseLog) -> WebCDLSyncPushChange? in
            guard isSyncable(row) else { return nil }
            let stableId = row.id.uuidString.lowercased()
            let caseRecord = WebCDLCaseSyncEnvelope(
                row: row,
                sourceDeviceId: sourceDeviceId ?? clientId,
                syncVersion: state.perCaseServerSyncVersion[stableId] ?? 0,
                baseSyncVersion: state.perCaseServerSyncVersion[stableId] ?? 0,
                lastSyncedAt: state.perCaseLastSyncedAt[stableId] ?? state.lastSuccessfulSyncAt
            )
            let fingerprint = WebCDLSyncProjection.fingerprint(for: caseRecord.record)
            if state.perCaseProjectionFingerprint[stableId] == fingerprint {
                return nil
            }
            let baseSyncVersion = state.perCaseServerSyncVersion[stableId] ?? 0
            return WebCDLSyncPushChange(
                stableId: row.id,
                baseSyncVersion: baseSyncVersion,
                clientUpdatedAt: row.updatedAt,
                operation: .upsert,
                caseRecord: caseRecord
            )
        }
        let archiveChanges: [WebCDLSyncPushChange] = localCasesAreCompleteSnapshot ? state.perCaseServerSyncVersion.compactMap { stableId, baseSyncVersion -> WebCDLSyncPushChange? in
            guard !localStableIds.contains(stableId),
                  let uuid = UUID(uuidString: stableId) else {
                return nil
            }
            return WebCDLSyncPushChange(
                stableId: uuid,
                baseSyncVersion: baseSyncVersion,
                clientUpdatedAt: state.perCaseLastSyncedAt[stableId] ?? state.lastSuccessfulSyncAt ?? Date(timeIntervalSince1970: 0),
                operation: .archive,
                caseRecord: nil
            )
        } : []
        return (upsertChanges + archiveChanges).prefix(maxPushChangesPerRequest).map { $0 }
    }

    private func pullAfterAcceptedPushesIfSafe(
        pullCursor: String?,
        pushResponse: WebCDLSyncPushResponse,
        pendingPulledChanges: Int
    ) async throws -> WebCDLSyncPullResponse? {
        guard pendingPulledChanges == 0,
              pushResponse.conflicts.isEmpty else {
            return nil
        }
        guard !pushResponse.accepted.isEmpty else {
            return WebCDLSyncPullResponse(
                serverTime: pushResponse.serverTime,
                nextCursor: pullCursor,
                hasMore: false,
                cases: [],
                tombstones: []
            )
        }
        let acceptedVersions = Dictionary(
            uniqueKeysWithValues: pushResponse.accepted.map { accepted in
                (accepted.stableId, accepted.syncVersion)
            }
        )
        let followUp = try await client.pull(WebCDLSyncPullRequest(
            clientId: clientId,
            sinceCursor: pullCursor,
            limit: nil
        ))
        let serverCases = followUp.cases.filter { acceptedVersions[$0.sync.stableId] != $0.sync.syncVersion }
        let serverTombstones = followUp.tombstones.filter { acceptedVersions[$0.stableId] != $0.syncVersion }
        guard serverCases.isEmpty, serverTombstones.isEmpty else {
            return WebCDLSyncPullResponse(
                serverTime: followUp.serverTime,
                nextCursor: nil,
                hasMore: followUp.hasMore,
                cases: serverCases,
                tombstones: serverTombstones
            )
        }
        return WebCDLSyncPullResponse(
            serverTime: followUp.serverTime,
            nextCursor: followUp.nextCursor ?? pullCursor,
            hasMore: followUp.hasMore,
            cases: [],
            tombstones: []
        )
    }

    private func isSyncable(_ row: CDLCaseLog) -> Bool {
        let patientPattern = #"^[A-Z0-9 .'-]+, [A-Z][0-9]{4}$"#
        return ["Incoming", "Outgoing"].contains(row.direction)
            && ["intake", "at-CDL", "completed", "rework"].contains(row.status)
            && ["routine", "urgent", "rush"].contains(row.priority)
            && row.patientId.range(of: patientPattern, options: .regularExpression) != nil
    }
}
