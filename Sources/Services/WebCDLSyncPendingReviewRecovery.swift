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
        WebCDLSyncChangeLedger.recoverLegacyValidationRejectedEntries(
            in: context,
            stateStore: stateStore
        )
        guard !stateStore.load().pendingItems.isEmpty else { return }

        do {
            let client = try WebCDLSyncClient(
                baseURLString: settings.backendURL,
                authTokenProvider: {
                    try await settings.validAccessTokenForSync()
                }
            )
            let resolver = WebCDLSyncConflictResolutionService(
                clientId: accountIdentifier,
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
