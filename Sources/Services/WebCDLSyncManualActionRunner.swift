import Foundation
import SwiftData

enum WebCDLSyncManualActionError: Error, Equatable {
    case disabled
    case paused
    case missingAccountIdentifier
    case missingAuthToken
    case missingCompleteSnapshotApproval
    case requiresManualSyncBaseline

    var userMessage: String {
        switch self {
        case .disabled:
            return "Manual web sync is unavailable by configuration."
        case .paused:
            return "Manual web sync is paused on this iPhone."
        case .missingAccountIdentifier:
            return "Complete Microsoft sign-in or enter a local account label before running manual web sync."
        case .missingAuthToken:
            return "Enter and save a session token before running manual web sync."
        case .missingCompleteSnapshotApproval:
            return "Approve this iPhone and backend target before running Sync Now. First sync can upload unsynced local CDL cases; later sync sends only pending changes."
        case .requiresManualSyncBaseline:
            return "Run one approved manual or foreground sync before retrying pending changes in the background."
        }
    }
}

protocol WebCDLSyncManualClientMaking {
    func makeClient(
        baseURLString: String,
        recordFailure: @escaping (WebCDLSyncSupportReference?) -> Void,
        authTokenProvider: @escaping () async throws -> String?
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting
}

struct WebCDLSyncManualClientFactory: WebCDLSyncManualClientMaking {
    var httpClient: WebCDLSyncHTTPClient = URLSessionWebCDLSyncHTTPClient.shared

    func makeClient(
        baseURLString: String,
        recordFailure: @escaping (WebCDLSyncSupportReference?) -> Void,
        authTokenProvider: @escaping () async throws -> String?
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting {
        try WebCDLSyncClient(
            baseURLString: baseURLString,
            httpClient: httpClient,
            recordFailure: recordFailure,
            authTokenProvider: authTokenProvider
        )
    }
}

struct WebCDLSyncDeviceIdentifierStore {
    static let defaultsKey = "WebCDLSyncDeviceIdentifier"

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    func loadOrCreate() -> String {
        if let existing = defaults.string(forKey: Self.defaultsKey)?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !existing.isEmpty {
            return existing
        }
        let identifier = "iphone-\(UUID().uuidString.lowercased())"
        defaults.set(identifier, forKey: Self.defaultsKey)
        return identifier
    }
}

@MainActor
struct WebCDLSyncManualActionRunner {
    private let isEnabled: Bool
    private let backendURLString: String
    private let accountIdentifier: String
    private let bearerTokenSnapshot: String
    private let authTokenProvider: () async throws -> String?
    private let isPaused: Bool
    private let completeSnapshotSyncApproved: Bool
    private let deviceRecordPushEnabled: @MainActor () -> Bool
    private let sourceDeviceId: String
    private let clientFactory: WebCDLSyncManualClientMaking
    private let stateStoreFactory: (String, String) -> WebCDLSyncStateStore
    private let now: () -> Date
    private let honorRetryBackoff: Bool
    private let canApplyConflictResolution: @MainActor () -> Bool

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        backendURLString: String,
        accountIdentifier: String,
        bearerToken: String,
        authTokenProvider: (() async throws -> String?)? = nil,
        isPaused: Bool,
        completeSnapshotSyncApproved: Bool = false,
        deviceRecordPushEnabled: @escaping @MainActor () -> Bool = { false },
        sourceDeviceId: String = WebCDLSyncDeviceIdentifierStore().loadOrCreate(),
        clientFactory: WebCDLSyncManualClientMaking? = nil,
        stateStoreFactory: @escaping (String, String) -> WebCDLSyncStateStore = { backendIdentifier, accountIdentifier in
            WebCDLSyncStateStore(
                backendIdentifier: backendIdentifier,
                accountIdentifier: accountIdentifier
            )
        },
        now: @escaping () -> Date = Date.init,
        honorRetryBackoff: Bool = false,
        canApplyConflictResolution: @escaping @MainActor () -> Bool = { false }
    ) {
        self.isEnabled = isEnabled
        self.backendURLString = backendURLString
        self.accountIdentifier = accountIdentifier
        self.bearerTokenSnapshot = bearerToken
        self.authTokenProvider = authTokenProvider ?? { bearerToken }
        self.isPaused = isPaused
        self.completeSnapshotSyncApproved = completeSnapshotSyncApproved
        self.deviceRecordPushEnabled = deviceRecordPushEnabled
        self.sourceDeviceId = sourceDeviceId
        self.clientFactory = clientFactory ?? WebCDLSyncManualClientFactory()
        self.stateStoreFactory = stateStoreFactory
        self.now = now
        self.honorRetryBackoff = honorRetryBackoff
        self.canApplyConflictResolution = canApplyConflictResolution
    }

    func preview(in context: ModelContext) async throws -> WebCDLSyncSummary {
        let config = try await validatedConfig(requiresCompleteSnapshotApproval: false)
        let localCases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let client = try makeClient(token: config.token)
        let coordinator = WebCDLSyncCoordinator(
            isEnabled: true,
            clientId: config.accountIdentifier,
            sourceDeviceId: sourceDeviceId,
            client: client,
            backendIdentifier: config.backendURLString,
            stateStore: stateStoreFactory(config.backendURLString, config.accountIdentifier),
            now: now,
            honorRetryBackoff: honorRetryBackoff
        )
        return try await coordinator.previewSync(
            localCases: localCases,
            localCasesAreCompleteSnapshot: true
        )
    }

    func syncNow(in context: ModelContext) async throws -> WebCDLSyncSummary {
        try await runWithSupportReference { stateStore, recordFailure in
            let clinicGeneration = stateStore.clinicGeneration
            let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
            let client = try makeClient(token: config.token, recordFailure: recordFailure)
            let workflow = WebCDLSyncTwoWayWorkflow(
                isEnabled: true,
                clientId: config.accountIdentifier,
                sourceDeviceId: sourceDeviceId,
                client: client,
                stateStore: stateStore,
                now: now,
                honorRetryBackoff: honorRetryBackoff,
                canApplyConflictResolution: canApplyConflictResolution
            )
            do {
                let summary = try await workflow.sync(
                    in: context,
                    localCasesAreCompleteSnapshot: true
                )
                let supportedTypes = await refreshDeviceAndClinicRecords(
                    client: client, store: stateStore, in: context, generation: clinicGeneration
                )
                if summary.replayedFeed { return summary }
                try await uploadDashboardSnapshotAfterSyncIfSupported(
                    in: context,
                    client: client,
                    deviceId: sourceDeviceId,
                    stateStore: stateStore,
                    clinicGeneration: clinicGeneration,
                    supportedTypes: supportedTypes,
                    capturedAt: now()
                )
                return summary
            } catch {
                recordRetryFailure(error, config: config)
                throw error
            }
        }
    }

    func retryTrackedPendingChangesOnly(in context: ModelContext) async throws -> WebCDLSyncSummary {
        guard isEnabled else {
            throw WebCDLSyncManualActionError.disabled
        }
        guard !isPaused else {
            throw WebCDLSyncManualActionError.paused
        }
        guard completeSnapshotSyncApproved else {
            throw WebCDLSyncManualActionError.missingCompleteSnapshotApproval
        }
        let localConfig = try validatedLocalStateConfig()
        let stateStore = stateStoreFactory(localConfig.backendURLString, localConfig.accountIdentifier)
        if stateStore.load().rebaselinePending {
            return try await runWithSupportReference { stateStore, recordFailure in
                let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
                return try await WebCDLSyncPullApplyWorkflow(
                    clientId: config.accountIdentifier,
                    client: makeClient(token: config.token, recordFailure: recordFailure),
                    stateStore: stateStore,
                    now: now
                ).applyPulledChanges(in: context)
            }
        }
        let currentDate = now()
        let recovery = await WebCDLSyncPendingReviewRecovery.recoverAndResolveIfPossible(
            in: context,
            stateStore: stateStore,
            accountIdentifier: localConfig.accountIdentifier,
            sourceDeviceId: sourceDeviceId,
            at: currentDate,
            canApplyConflictResolution: canApplyConflictResolution
        ) {
            let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
            return try makeClient(token: config.token)
        }
        let state = stateStore.load()
        let retrySnapshot = WebCDLSyncRetryQueue.snapshot(state: state, now: currentDate)
        let recoveredUpsertIds = recovery.recoveredLegacyValidationStableIds
        let recoveredUpsertIdKeys = recovery.recoveredLegacyValidationStableIdKeys
        guard (retrySnapshot.retriablePending == 0 && recoveredUpsertIds.isEmpty) || state.lastSuccessfulSyncAt != nil else {
            throw WebCDLSyncManualActionError.requiresManualSyncBaseline
        }
        if !state.pendingItems.isEmpty && recoveredUpsertIds.isEmpty {
            let summary = WebCDLSyncSummary(
                status: .synced,
                pulledCases: 0,
                pulledTombstones: 0,
                pulledChangesPendingApply: state.pendingItems.count,
                preparedLocalChanges: 0,
                accepted: 0,
                conflicts: 0,
                rejected: 0,
                pendingSummary: WebCDLSyncPendingSummary(
                    pulledChangesNeedingApply: state.pendingItems.count,
                    conflictingPulledChanges: 0,
                    skippedExistingInserts: 0,
                    skippedMissingUpdates: 0,
                    skippedLocallyChangedUpdates: 0,
                    skippedArchives: 0,
                    additionalPullPages: 0,
                    postPushServerChanges: 0,
                    pushConflicts: 0,
                    pushRejected: 0
                ),
                lastCursor: state.lastPullCursor,
                completedAt: currentDate
            ).withRetrySnapshot(retrySnapshot)
            var nextState = state
            nextState.lastSyncSummary = summary
            try stateStore.save(nextState)
            return summary
        }
        guard retrySnapshot.dueNow > 0 || !recoveredUpsertIds.isEmpty else {
            let summary = WebCDLSyncSummary(
                status: .synced,
                pulledCases: 0,
                pulledTombstones: 0,
                pulledChangesPendingApply: 0,
                preparedLocalChanges: 0,
                accepted: 0,
                conflicts: 0,
                rejected: 0,
                lastCursor: state.lastPullCursor,
                completedAt: currentDate
            ).withRetrySnapshot(retrySnapshot)
            var nextState = state
            nextState.lastSyncSummary = summary
            try stateStore.save(nextState)
            return summary
        }
        let retryUpsertIds = Array(Set(
            WebCDLSyncChangeLedger.pendingRetryUpsertStableIds(
                state: state,
                now: currentDate
            ) + recoveredUpsertIds
        )).sorted { $0.uuidString < $1.uuidString }
        let localCasesByStableId = try fetchLocalCasesByStableId(
            retryUpsertIds,
            in: context
        )
        return try await runWithSupportReference { stateStore, recordFailure in
            let clinicGeneration = stateStore.clinicGeneration
            let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
            let client = try makeClient(token: config.token, recordFailure: recordFailure)
            let coordinator = WebCDLSyncCoordinator(
                isEnabled: true,
                clientId: config.accountIdentifier,
                sourceDeviceId: sourceDeviceId,
                client: client,
                backendIdentifier: config.backendURLString,
                stateStore: stateStore,
                now: now,
                honorRetryBackoff: true
            )
            let summary: WebCDLSyncSummary
            do {
                summary = try await coordinator.syncTrackedPendingChanges(
                    localCasesByStableId: localCasesByStableId,
                    additionalDueUpsertStableIds: recoveredUpsertIdKeys,
                    preservingPendingItems: state.pendingItems
                )
                try await WebCDLSyncConflictResolutionService(
                    clientId: config.accountIdentifier,
                    client: client,
                    stateStore: stateStore,
                    now: now
                ).restoreDeniedArchives(in: context)
            } catch {
                do {
                    return try await WebCDLSyncPullApplyWorkflow(
                        clientId: config.accountIdentifier, client: client, stateStore: stateStore, now: now
                    ).recover(from: error, in: context)
                } catch {
                    recordRetryFailure(error, config: config)
                    throw error
                }
            }
            do {
                var supportedTypes: Set<WebCDLDeviceRecordType> = []
                if deviceRecordPushEnabled(), let pullClient = client as? WebCDLDeviceRecordPullClienting {
                    supportedTypes = await WebCDLDeviceRecordPullService.refresh(
                        client: pullClient, store: stateStore, in: context, generation: clinicGeneration
                    )
                }
                try await uploadDashboardSnapshotAfterSyncIfSupported(
                    in: context,
                    client: client,
                    deviceId: sourceDeviceId,
                    stateStore: stateStore,
                    clinicGeneration: clinicGeneration,
                    supportedTypes: supportedTypes,
                    capturedAt: now()
                )
                return summary
            } catch {
                recordRetryFailure(error, config: config)
                throw error
            }
        }
    }

    func refreshFromServerOnly(in context: ModelContext) async throws -> WebCDLSyncSummary {
        try await runWithSupportReference { stateStore, recordFailure in
            let clinicGeneration = stateStore.clinicGeneration
            let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
            let client = try makeClient(token: config.token, recordFailure: recordFailure)
            let workflow = WebCDLSyncPullApplyWorkflow(
                isEnabled: true,
                clientId: config.accountIdentifier,
                client: client,
                backendIdentifier: config.backendURLString,
                stateStore: stateStore,
                now: now
            )
            let summary = try await workflow.applyPulledChanges(in: context)
            let supportedTypes = await refreshDeviceAndClinicRecords(
                client: client, store: stateStore, in: context, generation: clinicGeneration
            )
            if summary.replayedFeed { return summary }
            try await uploadDashboardSnapshotAfterSyncIfSupported(
                in: context,
                client: client,
                deviceId: sourceDeviceId,
                stateStore: stateStore,
                clinicGeneration: clinicGeneration,
                supportedTypes: supportedTypes,
                capturedAt: now()
            )
            return summary
        }
    }

    private func refreshDeviceAndClinicRecords(
        client: WebCDLSyncClienting,
        store: WebCDLSyncStateStore,
        in context: ModelContext,
        generation: String?
    ) async -> Set<WebCDLDeviceRecordType> {
        if store.clinicGeneration == generation, let clinicClient = client as? WebCDLSyncClient {
            await ClinicSettingsSyncService.refresh(client: clinicClient, store: store, in: context, at: now())
        }
        guard let pullClient = client as? WebCDLDeviceRecordPullClienting else { return [] }
        return await WebCDLDeviceRecordPullService.refresh(
            client: pullClient, store: store, in: context, generation: generation
        )
    }

    func refreshClinicSettingsIfDue(in context: ModelContext, interval: TimeInterval) async {
        guard let local = try? validatedLocalStateConfig() else { return }
        let store = stateStoreFactory(local.backendURLString, local.accountIdentifier)
        let date = now()
        let generation = store.clinicGeneration
        guard store.isCurrentClinicScope,
              store.loadClinicState().lastAttemptAt.map({ date.timeIntervalSince($0) >= interval }) ?? true,
              let config = try? await validatedConfig(requiresCompleteSnapshotApproval: true),
              store.clinicGeneration == generation,
              let client = (try? makeClient(token: config.token)) as? WebCDLSyncClient else { return }
        await ClinicSettingsSyncService.refresh(client: client, store: store, in: context, at: date)
    }

    func uploadDashboardSnapshot(in context: ModelContext) async throws {
        let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
        let client = try makeClient(token: config.token)
        try await WebCDLDashboardSnapshotService.uploadSnapshotIfSupported(
            in: context,
            client: client,
            deviceId: sourceDeviceId,
            capturedAt: now()
        )
    }

    private func uploadDashboardSnapshotAfterSyncIfSupported(
        in context: ModelContext,
        client: WebCDLSyncClienting,
        deviceId: String?,
        stateStore: WebCDLSyncStateStore,
        clinicGeneration: String?,
        supportedTypes: Set<WebCDLDeviceRecordType>,
        capturedAt: Date
    ) async throws {
        try await WebCDLDashboardSnapshotService.uploadSnapshotIfSupported(
            in: context,
            client: client,
            deviceId: deviceId,
            capturedAt: capturedAt
        )
        guard deviceRecordPushEnabled(), let deviceId = deviceId else { return }
        if !supportedTypes.isEmpty, let pushClient = client as? WebCDLDeviceRecordPushClienting {
            try await WebCDLDeviceRecordPushService.push(
                in: context,
                client: pushClient,
                store: stateStore.deviceRecordStore,
                sourceDeviceId: deviceId,
                supportedTypes: supportedTypes,
                canContinue: {
                    !Task.isCancelled && deviceRecordPushEnabled() &&
                        stateStore.isCurrentClinicScope && stateStore.clinicGeneration == clinicGeneration
                }
            )
        }
        guard !Task.isCancelled, stateStore.isCurrentClinicScope, stateStore.clinicGeneration == clinicGeneration,
              let commandClient = client as? WebCDLResolutionCommandClienting else { return }
        let commandService = WebCDLSyncResolutionCommandService(
            clientId: accountIdentifier,
            sourceDeviceId: deviceId,
            resolutionClient: commandClient,
            conflictResolutionClient: client,
            stateStore: stateStore,
            now: now,
            canApplyConflictResolution: canApplyConflictResolution
        )
        _ = try? await commandService.applyResolutionCommands(in: context)
    }

    func resolveConflict(
        _ choice: WebCDLSyncConflictResolutionChoice,
        stableId: UUID,
        in context: ModelContext,
        confirmedMissingCaseArchive: Bool = false
    ) async throws -> WebCDLSyncConflictResolutionResult {
        if choice == .leaveUnresolved {
            let config = try validatedLocalStateConfig()
            let service = WebCDLSyncConflictResolutionService(
                clientId: config.accountIdentifier,
                sourceDeviceId: sourceDeviceId,
                client: WebCDLSyncNoopConflictResolutionClient(),
                stateStore: stateStoreFactory(config.backendURLString, config.accountIdentifier),
                now: now
            )
            return try await service.resolve(choice, stableId: stableId, in: context)
        }

        guard canApplyConflictResolution() else { throw WebCDLSyncConflictAuthorizationError() }
        let config = try await validatedConfig(requiresCompleteSnapshotApproval: true)
        let client = try makeClient(token: config.token)
        let service = WebCDLSyncConflictResolutionService(
            clientId: config.accountIdentifier,
            sourceDeviceId: sourceDeviceId,
            client: client,
            stateStore: stateStoreFactory(config.backendURLString, config.accountIdentifier),
            now: now,
            canApplyConflictResolution: canApplyConflictResolution
        )
        return try await service.resolve(
            choice, stableId: stableId, in: context, confirmedMissingCaseArchive: confirmedMissingCaseArchive
        )
    }

    private func runWithSupportReference(
        _ run: (WebCDLSyncStateStore, @escaping (WebCDLSyncSupportReference?) -> Void) async throws -> WebCDLSyncSummary
    ) async throws -> WebCDLSyncSummary {
        let account = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        let stateStore = stateStoreFactory(backendURLString, account)
        var reference: WebCDLSyncSupportReference?
        do {
            let summary = try await run(stateStore, { reference = $0 })
            stateStore.recordSupportReference(nil)
            return summary
        } catch {
            let syncError = error as? WebCDLSyncError
            let hasTrackedFailure = syncError != nil && syncError != .cursorReset
            stateStore.recordSupportReference(hasTrackedFailure ? reference : nil)
            throw error
        }
    }

    private func makeClient(
        token: String,
        recordFailure: @escaping (WebCDLSyncSupportReference?) -> Void = { _ in }
    ) throws -> WebCDLSyncClienting & WebCDLSyncDashboardSnapshotClienting {
        try clientFactory.makeClient(baseURLString: backendURLString, recordFailure: recordFailure) {
            token
        }
    }

    private func validatedConfig(requiresCompleteSnapshotApproval: Bool) async throws -> ValidatedConfig {
        guard isEnabled else {
            throw WebCDLSyncManualActionError.disabled
        }
        guard !isPaused else {
            throw WebCDLSyncManualActionError.paused
        }
        let account = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else {
            throw WebCDLSyncManualActionError.missingAccountIdentifier
        }
        if requiresCompleteSnapshotApproval && !completeSnapshotSyncApproved {
            throw WebCDLSyncManualActionError.missingCompleteSnapshotApproval
        }
        let rawToken = try await authTokenProvider()
        let token = rawToken?.trimmingCharacters(in: .whitespacesAndNewlines)
            ?? bearerTokenSnapshot.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty else {
            throw WebCDLSyncManualActionError.missingAuthToken
        }
        _ = try WebCDLSyncClient.validatedBaseURL(backendURLString)
        return ValidatedConfig(
            backendURLString: backendURLString,
            accountIdentifier: account,
            token: token
        )
    }

    private func validatedLocalStateConfig() throws -> ValidatedLocalStateConfig {
        guard isEnabled else {
            throw WebCDLSyncManualActionError.disabled
        }
        let account = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else {
            throw WebCDLSyncManualActionError.missingAccountIdentifier
        }
        _ = try WebCDLSyncClient.validatedBaseURL(backendURLString)
        return ValidatedLocalStateConfig(
            backendURLString: backendURLString,
            accountIdentifier: account
        )
    }

    private func recordRetryFailure(_ error: Error, config: ValidatedConfig) {
        let policy = WebCDLSyncRetryPolicy.default
        let category = policy.category(for: error)
        let store = stateStoreFactory(config.backendURLString, config.accountIdentifier)
        var state = store.load()
        // A replay failure must leave queued work eligible for reconciliation.
        guard !state.rebaselinePending else { return }
        let failureDate = now()
        let markedCount = WebCDLSyncChangeLedger.markFailureForPendingChanges(
            in: &state,
            category: category,
            reason: policy.safeReason(for: error),
            policy: policy,
            at: failureDate
        )
        guard markedCount > 0 else { return }
        if let summary = state.lastSyncSummary {
            state.lastSyncSummary = summary.withRetrySnapshot(
                WebCDLSyncRetryQueue.snapshot(state: state, now: failureDate)
            )
        }
        try? store.save(state)
    }

    private func fetchLocalCasesByStableId(
        _ stableIds: [UUID],
        in context: ModelContext
    ) throws -> [String: CDLCaseLog] {
        guard !stableIds.isEmpty else { return [:] }
        if stableIds.count == 1, let stableId = stableIds.first {
            var descriptor = FetchDescriptor<CDLCaseLog>(
                predicate: #Predicate<CDLCaseLog> { row in
                    row.id == stableId
                }
            )
            descriptor.fetchLimit = 1
            if let row = try context.fetch(descriptor).first {
                return [stableId.uuidString.lowercased(): row]
            }
            return [:]
        }
        let targetIDs = Set(stableIds)
        var rows: [String: CDLCaseLog] = [:]
        rows.reserveCapacity(targetIDs.count)
        for row in try context.fetch(FetchDescriptor<CDLCaseLog>()) where targetIDs.contains(row.id) {
            rows[row.id.uuidString.lowercased()] = row
            if rows.count == targetIDs.count {
                break
            }
        }
        return rows
    }
}

private struct ValidatedConfig {
    var backendURLString: String
    var accountIdentifier: String
    var token: String
}

private struct ValidatedLocalStateConfig {
    var backendURLString: String
    var accountIdentifier: String
}

private struct WebCDLSyncNoopConflictResolutionClient: WebCDLSyncClienting {
    func pull(_: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        throw WebCDLSyncError.invalidResponse
    }

    func push(_: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        throw WebCDLSyncError.invalidResponse
    }
}
