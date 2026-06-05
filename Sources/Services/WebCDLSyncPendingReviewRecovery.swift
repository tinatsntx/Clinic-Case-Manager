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
        return await recoverAndResolveIfPossible(
            in: context,
            stateStore: stateStore,
            accountIdentifier: accountIdentifier,
            sourceDeviceId: nil,
            at: date,
            clientProvider: {
                try WebCDLSyncClient(
                    baseURLString: settings.backendURL,
                    authTokenProvider: {
                        try await settings.validAccessTokenForSync()
                    }
                )
            }
        )
    }

    @MainActor
    @discardableResult
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        stateStore: WebCDLSyncStateStore,
        accountIdentifier: String,
        sourceDeviceId: String?,
        at date: Date,
        clientProvider: @escaping () async throws -> WebCDLSyncClienting
    ) async -> WebCDLSyncPendingReviewRecoveryResult {
        let recoveredStableIds = WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntryIds(
            in: context,
            stateStore: stateStore
        )
        guard !stateStore.load().pendingItems.isEmpty else {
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
                now: { date }
            )
            let automaticResolution = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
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
