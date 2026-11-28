import Foundation
import SwiftData

struct WebCDLSyncPendingReviewRecoveryResult: Equatable {
    var recoveredLegacyValidationStableIds: [UUID] = []
    var automaticResolution: WebCDLSyncAutomaticConflictResolutionResult?

    var recoveredLegacyValidationStableIdKeys: Set<String> {
        Set(recoveredLegacyValidationStableIds.map { $0.uuidString.lowercased() })
    }
}

enum WebCDLSyncPendingReviewRecovery {
    @MainActor
    @discardableResult
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        at date: Date
    ) async -> WebCDLSyncPendingReviewRecoveryResult {
        let accountIdentifier = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accountIdentifier.isEmpty else { return WebCDLSyncPendingReviewRecoveryResult() }

        return await recoverAndResolveIfPossible(
            in: context,
            settings: settings,
            stateStore: WebCDLSyncStateStore(
                backendIdentifier: settings.backendURL,
                accountIdentifier: accountIdentifier
            ),
            accountIdentifier: accountIdentifier,
            at: date
        )
    }

    @MainActor
    @discardableResult
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        stateStore: WebCDLSyncStateStore,
        at date: Date
    ) async -> WebCDLSyncPendingReviewRecoveryResult {
        let accountIdentifier = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accountIdentifier.isEmpty else { return WebCDLSyncPendingReviewRecoveryResult() }

        return await recoverAndResolveIfPossible(
            in: context,
            settings: settings,
            stateStore: stateStore,
            accountIdentifier: accountIdentifier,
            at: date
        )
    }

    @MainActor
    @discardableResult
    private static func recoverAndResolveIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        stateStore: WebCDLSyncStateStore,
        accountIdentifier: String,
        at date: Date
    ) async -> WebCDLSyncPendingReviewRecoveryResult {
        let canApplyConflictResolution = settings.conflictResolutionAuthorization()
        let backendURL = settings.backendURL
        do {
            return try await WebCDLSyncRunGate.shared.run {
                await recoverAndResolveIfPossible(
                    in: context,
                    stateStore: stateStore,
                    accountIdentifier: accountIdentifier,
                    sourceDeviceId: nil,
                    at: date,
                    canApplyConflictResolution: canApplyConflictResolution,
                    clientProvider: {
                        try WebCDLSyncClient(
                            baseURLString: backendURL,
                            httpClient: settings.syncHTTPClient,
                            authTokenProvider: {
                                let token = try await settings.validAccessTokenForSync()
                                guard await canApplyConflictResolution() else {
                                    throw WebCDLSyncConflictAuthorizationError()
                                }
                                return token
                            }
                        )
                    }
                )
            }
        } catch {
            return WebCDLSyncPendingReviewRecoveryResult()
        }
    }

    @MainActor
    @discardableResult
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        stateStore: WebCDLSyncStateStore,
        accountIdentifier: String,
        sourceDeviceId: String?,
        at date: Date,
        canApplyConflictResolution: @escaping @MainActor () -> Bool,
        clientProvider: @escaping () async throws -> WebCDLSyncClienting
    ) async -> WebCDLSyncPendingReviewRecoveryResult {
        guard !stateStore.load().rebaselinePending else {
            return WebCDLSyncPendingReviewRecoveryResult()
        }
        let recoveredStableIds = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntryIds(
            in: context,
            stateStore: stateStore
        )
        guard canApplyConflictResolution(), !stateStore.load().pendingItems.isEmpty else {
            return WebCDLSyncPendingReviewRecoveryResult(
                recoveredLegacyValidationStableIds: recoveredStableIds,
                automaticResolution: nil
            )
        }

        do {
            let client = try await clientProvider()
            let resolver = WebCDLSyncConflictResolutionService(
                clientId: accountIdentifier,
                sourceDeviceId: sourceDeviceId,
                client: client,
                stateStore: stateStore,
                now: { date },
                canApplyConflictResolution: canApplyConflictResolution
            )
            let automaticResolution: WebCDLSyncAutomaticConflictResolutionResult
            do {
                automaticResolution = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
            } catch {
                guard canApplyConflictResolution() else { throw error }
                _ = try await WebCDLSyncPullApplyWorkflow(
                    clientId: accountIdentifier, client: client, stateStore: stateStore, now: { date }
                ).recover(from: error, in: context)
                return WebCDLSyncPendingReviewRecoveryResult()
            }
            return WebCDLSyncPendingReviewRecoveryResult(
                recoveredLegacyValidationStableIds: recoveredStableIds,
                automaticResolution: automaticResolution
            )
        } catch {
            return WebCDLSyncPendingReviewRecoveryResult(
                recoveredLegacyValidationStableIds: recoveredStableIds,
                automaticResolution: nil
            )
        }
    }
}
