import Foundation
import SwiftData

enum WebCDLSyncPendingReviewRecovery {
    @MainActor
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        at date: Date
    ) async {
        let accountIdentifier = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accountIdentifier.isEmpty else { return }

        await recoverAndResolveIfPossible(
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
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        stateStore: WebCDLSyncStateStore,
        at date: Date
    ) async {
        let accountIdentifier = settings.accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !accountIdentifier.isEmpty else { return }

        await recoverAndResolveIfPossible(
            in: context,
            settings: settings,
            stateStore: stateStore,
            accountIdentifier: accountIdentifier,
            at: date
        )
    }

    @MainActor
    private static func recoverAndResolveIfPossible(
        in context: ModelContext,
        settings: WebCDLSyncConnectionSettings,
        stateStore: WebCDLSyncStateStore,
        accountIdentifier: String,
        at date: Date
    ) async {
        await recoverAndResolveIfPossible(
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
    static func recoverAndResolveIfPossible(
        in context: ModelContext,
        stateStore: WebCDLSyncStateStore,
        accountIdentifier: String,
        sourceDeviceId: String?,
        at date: Date,
        clientProvider: @escaping () async throws -> WebCDLSyncClienting
    ) async {
        WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            in: context,
            stateStore: stateStore
        )
        guard !stateStore.load().pendingItems.isEmpty else { return }

        do {
            let client = try await clientProvider()
            let resolver = WebCDLSyncConflictResolutionService(
                clientId: accountIdentifier,
                sourceDeviceId: sourceDeviceId,
                client: client,
                stateStore: stateStore,
                now: { date }
            )
            _ = try await resolver.resolveAutomaticallyByLatestUpdate(in: context)
        } catch {
            return
        }
    }
}
