import Foundation

protocol WebCDLSyncIdentityClienting {
    func me() async throws -> WebCDLSyncAuthenticatedActor
}

extension WebCDLSyncClient: WebCDLSyncIdentityClienting {}

struct WebCDLSyncSyntheticSmokeSummary: Equatable {
    enum Status: String, Equatable {
        case passed
        case failed
    }

    var status: Status
    var pushed: Int
    var pulled: Int
    var archived: Int
    var conflicts: Int
    var rejected: Int
    var tombstoneSeen: Bool
    var cleanupComplete: Bool
    var syntheticStableId: UUID?
    var syntheticPatientIdentifier: String
    var failureStep: String?
    var failureReason: String?
    var recoveryAction: String?
    var completedAt: Date

    var passed: Bool {
        status == .passed
    }

    static func failed(
        step: String,
        reason: String,
        action: String,
        pushed: Int = 0,
        pulled: Int = 0,
        archived: Int = 0,
        conflicts: Int = 0,
        rejected: Int = 0,
        tombstoneSeen: Bool = false,
        cleanupComplete: Bool = false,
        syntheticStableId: UUID? = nil,
        syntheticPatientIdentifier: String = WebCDLCaseSyncEnvelope.syntheticSmokePatientIdentifier,
        completedAt: Date
    ) -> WebCDLSyncSyntheticSmokeSummary {
        WebCDLSyncSyntheticSmokeSummary(
            status: .failed,
            pushed: pushed,
            pulled: pulled,
            archived: archived,
            conflicts: conflicts,
            rejected: rejected,
            tombstoneSeen: tombstoneSeen,
            cleanupComplete: cleanupComplete,
            syntheticStableId: syntheticStableId,
            syntheticPatientIdentifier: syntheticPatientIdentifier,
            failureStep: step,
            failureReason: reason,
            recoveryAction: action,
            completedAt: completedAt
        )
    }
}

@MainActor
struct WebCDLSyncSyntheticSmokeRunner {
    typealias SyntheticPayloadProvider = (
        _ stableId: UUID,
        _ sourceDeviceId: String,
        _ now: Date
    ) -> WebCDLCaseSyncEnvelope

    private struct ValidatedConfig {
        var backendURLString: String
        var accountIdentifier: String
        var token: String
    }

    private struct CleanupResult {
        var archived: Int
        var conflicts: Int
        var rejected: Int
        var tombstoneSeen: Bool
        var cleanupComplete: Bool
        var failureReason: String?
    }

    private let isEnabled: Bool
    private let backendURLString: String
    private let accountIdentifier: String
    private let bearerTokenSnapshot: String
    private let authTokenProvider: () async throws -> String?
    private let sourceDeviceId: String
    private let clientFactory: WebCDLSyncManualClientMaking
    private let stableIdProvider: () -> UUID
    private let syntheticPayloadProvider: SyntheticPayloadProvider
    private let now: () -> Date

    init(
        isEnabled: Bool = WebCDLSyncFeature.isEnabled,
        backendURLString: String,
        accountIdentifier: String,
        bearerToken: String,
        authTokenProvider: (() async throws -> String?)? = nil,
        sourceDeviceId: String = WebCDLSyncDeviceIdentifierStore().loadOrCreate(),
        clientFactory: WebCDLSyncManualClientMaking = WebCDLSyncManualClientFactory(),
        stableIdProvider: @escaping () -> UUID = UUID.init,
        syntheticPayloadProvider: @escaping SyntheticPayloadProvider = { stableId, sourceDeviceId, now in
            WebCDLCaseSyncEnvelope.syntheticSmoke(
                stableId: stableId,
                sourceDeviceId: sourceDeviceId,
                now: now
            )
        },
        now: @escaping () -> Date = Date.init
    ) {
        self.isEnabled = isEnabled
        self.backendURLString = backendURLString
        self.accountIdentifier = accountIdentifier
        self.bearerTokenSnapshot = bearerToken
        self.authTokenProvider = authTokenProvider ?? { bearerToken }
        self.sourceDeviceId = sourceDeviceId
        self.clientFactory = clientFactory
        self.stableIdProvider = stableIdProvider
        self.syntheticPayloadProvider = syntheticPayloadProvider
        self.now = now
    }

    func run() async -> WebCDLSyncSyntheticSmokeSummary {
        let completedAt = now()
        let config: ValidatedConfig
        do {
            config = try await validatedConfig()
        } catch {
            return .failed(
                step: "configuration",
                reason: safeReason(for: error),
                action: safeAction(for: error),
                completedAt: completedAt
            )
        }

        let client: WebCDLSyncClienting
        do {
            client = try makeClient(token: config.token)
        } catch {
            return .failed(
                step: "connection setup",
                reason: safeReason(for: error),
                action: safeAction(for: error),
                completedAt: completedAt
            )
        }

        do {
            let actor = try await (client as? WebCDLSyncIdentityClienting)?.me()
            guard actor?.role == "admin" else {
                return .failed(
                    step: "verify admin role",
                    reason: "Synthetic Sync Smoke is admin only.",
                    action: "Sign in as a sync admin to create and archive the synthetic case.",
                    completedAt: now()
                )
            }
        } catch {
            return .failed(
                step: "verify admin role",
                reason: "Synthetic Sync Smoke is admin only. The backend could not verify an admin session.",
                action: safeAction(for: error),
                completedAt: now()
            )
        }

        let stableId = stableIdProvider()
        let caseRecord = syntheticPayloadProvider(stableId, sourceDeviceId, completedAt)
        let syntheticPatientIdentifier = caseRecord.record.patientIdentifier
        let upsertResponse: WebCDLSyncPushResponse
        do {
            upsertResponse = try await client.push(WebCDLSyncPushRequest(
                clientId: config.accountIdentifier,
                baseCursor: nil,
                changes: [
                    WebCDLSyncPushChange(
                        stableId: stableId,
                        baseSyncVersion: 0,
                        clientUpdatedAt: completedAt,
                        operation: .upsert,
                        caseRecord: caseRecord
                    )
                ]
            ))
        } catch {
            return .failed(
                step: "push synthetic case",
                reason: safeReason(for: error),
                action: safeAction(for: error),
                syntheticStableId: stableId,
                syntheticPatientIdentifier: syntheticPatientIdentifier,
                completedAt: now()
            )
        }

        let upsertAccepted = upsertResponse.accepted.first {
            $0.stableId == stableId && $0.operation == .upsert
        }
        let pushed = upsertAccepted == nil ? 0 : 1
        if upsertAccepted == nil || !upsertResponse.conflicts.isEmpty || !upsertResponse.rejected.isEmpty {
            return .failed(
                step: "push synthetic case",
                reason: "The backend did not accept the synthetic case.",
                action: "Verify the account has admin sync role and retry the synthetic smoke.",
                pushed: pushed,
                conflicts: upsertResponse.conflicts.count,
                rejected: upsertResponse.rejected.count,
                syntheticStableId: stableId,
                syntheticPatientIdentifier: syntheticPatientIdentifier,
                completedAt: now()
            )
        }

        let pullResponse: WebCDLSyncPullResponse
        do {
            pullResponse = try await client.pull(WebCDLSyncPullRequest(
                clientId: config.accountIdentifier,
                sinceCursor: nil,
                limit: nil
            ))
        } catch {
            let cleanup = await attemptCleanup(
                client: client,
                clientId: config.accountIdentifier,
                stableId: stableId,
                baseSyncVersion: upsertAccepted?.syncVersion ?? 0,
                baseCursor: upsertResponse.nextCursor
            )
            return .failed(
                step: "pull verification",
                reason: safeReason(for: error),
                action: cleanup.cleanupComplete
                    ? "The synthetic case was cleaned up. Retry when the backend pull endpoint is reachable."
                    : cleanupAction(syntheticPatientIdentifier: syntheticPatientIdentifier),
                pushed: pushed,
                archived: cleanup.archived,
                conflicts: cleanup.conflicts,
                rejected: cleanup.rejected,
                tombstoneSeen: cleanup.tombstoneSeen,
                cleanupComplete: cleanup.cleanupComplete,
                syntheticStableId: stableId,
                syntheticPatientIdentifier: syntheticPatientIdentifier,
                completedAt: now()
            )
        }

        let pulled = pullResponse.cases.contains { $0.sync.stableId == stableId } ? 1 : 0
        if pulled == 0 {
            let cleanup = await attemptCleanup(
                client: client,
                clientId: config.accountIdentifier,
                stableId: stableId,
                baseSyncVersion: upsertAccepted?.syncVersion ?? 0,
                baseCursor: pullResponse.nextCursor ?? upsertResponse.nextCursor
            )
            return .failed(
                step: "pull verification",
                reason: "The backend accepted the synthetic case but it was not visible in pull results.",
                action: cleanup.cleanupComplete
                    ? "The synthetic case was cleaned up. Retry the synthetic smoke."
                    : cleanupAction(syntheticPatientIdentifier: syntheticPatientIdentifier),
                pushed: pushed,
                pulled: 0,
                archived: cleanup.archived,
                conflicts: cleanup.conflicts,
                rejected: cleanup.rejected,
                tombstoneSeen: cleanup.tombstoneSeen,
                cleanupComplete: cleanup.cleanupComplete,
                syntheticStableId: stableId,
                syntheticPatientIdentifier: syntheticPatientIdentifier,
                completedAt: now()
            )
        }

        let cleanup = await attemptCleanup(
            client: client,
            clientId: config.accountIdentifier,
            stableId: stableId,
            baseSyncVersion: upsertAccepted?.syncVersion ?? 0,
            baseCursor: pullResponse.nextCursor ?? upsertResponse.nextCursor
        )
        guard cleanup.cleanupComplete else {
            return .failed(
                step: "archive cleanup",
                reason: cleanup.failureReason ?? "The synthetic case was not fully cleaned up.",
                action: cleanupAction(syntheticPatientIdentifier: syntheticPatientIdentifier),
                pushed: pushed,
                pulled: pulled,
                archived: cleanup.archived,
                conflicts: cleanup.conflicts,
                rejected: cleanup.rejected,
                tombstoneSeen: cleanup.tombstoneSeen,
                cleanupComplete: cleanup.cleanupComplete,
                syntheticStableId: stableId,
                syntheticPatientIdentifier: syntheticPatientIdentifier,
                completedAt: now()
            )
        }

        return WebCDLSyncSyntheticSmokeSummary(
            status: .passed,
            pushed: pushed,
            pulled: pulled,
            archived: cleanup.archived,
            conflicts: upsertResponse.conflicts.count + cleanup.conflicts,
            rejected: upsertResponse.rejected.count + cleanup.rejected,
            tombstoneSeen: cleanup.tombstoneSeen,
            cleanupComplete: cleanup.cleanupComplete,
            syntheticStableId: stableId,
            syntheticPatientIdentifier: syntheticPatientIdentifier,
            failureStep: nil,
            failureReason: nil,
            recoveryAction: nil,
            completedAt: now()
        )
    }

    private func attemptCleanup(
        client: WebCDLSyncClienting,
        clientId: String,
        stableId: UUID,
        baseSyncVersion: Int,
        baseCursor: String?
    ) async -> CleanupResult {
        let cleanupTime = now()
        let response: WebCDLSyncPushResponse
        do {
            response = try await client.push(WebCDLSyncPushRequest(
                clientId: clientId,
                baseCursor: baseCursor,
                changes: [
                    WebCDLSyncPushChange(
                        stableId: stableId,
                        baseSyncVersion: baseSyncVersion,
                        clientUpdatedAt: cleanupTime,
                        operation: .archive,
                        caseRecord: nil
                    )
                ]
            ))
        } catch {
            return CleanupResult(
                archived: 0,
                conflicts: 0,
                rejected: 0,
                tombstoneSeen: false,
                cleanupComplete: false,
                failureReason: safeReason(for: error)
            )
        }

        let acceptedArchive = response.accepted.first {
            $0.stableId == stableId && $0.operation == .archive
        }
        let archived = acceptedArchive == nil ? 0 : 1
        var tombstoneSeen = acceptedArchive?.tombstone != nil
        if !tombstoneSeen, acceptedArchive != nil {
            do {
                let followUp = try await client.pull(WebCDLSyncPullRequest(
                    clientId: clientId,
                    sinceCursor: baseCursor,
                    limit: nil
                ))
                tombstoneSeen = followUp.tombstones.contains { $0.stableId == stableId }
            } catch {
                return CleanupResult(
                    archived: archived,
                    conflicts: response.conflicts.count,
                    rejected: response.rejected.count,
                    tombstoneSeen: false,
                    cleanupComplete: false,
                    failureReason: safeReason(for: error)
                )
            }
        }
        let cleanupComplete = archived == 1 &&
            tombstoneSeen &&
            response.conflicts.isEmpty &&
            response.rejected.isEmpty
        return CleanupResult(
            archived: archived,
            conflicts: response.conflicts.count,
            rejected: response.rejected.count,
            tombstoneSeen: tombstoneSeen,
            cleanupComplete: cleanupComplete,
            failureReason: cleanupComplete ? nil : "The backend did not confirm the synthetic archive tombstone."
        )
    }

    private func makeClient(token: String) throws -> WebCDLSyncClienting {
        try clientFactory.makeClient(baseURLString: backendURLString, recordFailure: { _ in }) {
            token
        }
    }

    private func validatedConfig() async throws -> ValidatedConfig {
        guard isEnabled else {
            throw WebCDLSyncManualActionError.disabled
        }
        let account = accountIdentifier.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !account.isEmpty else {
            throw WebCDLSyncManualActionError.missingAccountIdentifier
        }
        _ = try WebCDLSyncClient.validatedBaseURL(backendURLString)
        let rawToken = try await authTokenProvider()
        let token = rawToken?.trimmingCharacters(in: .whitespacesAndNewlines)
            ?? bearerTokenSnapshot.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty else {
            throw WebCDLSyncManualActionError.missingAuthToken
        }
        return ValidatedConfig(
            backendURLString: backendURLString,
            accountIdentifier: account,
            token: token
        )
    }

    private func safeReason(for error: Error) -> String {
        if let error = error as? WebCDLSyncManualActionError {
            return error.userMessage
        }
        if let error = error as? WebCDLSyncError {
            return error.userMessage
        }
        if let error = error as? WebCDLSyncOIDCDeviceCodeAuthError {
            return error.userMessage
        }
        return "The synthetic smoke request could not be completed."
    }

    private func safeAction(for error: Error) -> String {
        if let error = error as? WebCDLSyncManualActionError {
            switch error {
            case .disabled:
                return "Use a build where Web Sync is available."
            case .paused:
                return "Resume sync on this iPhone before running the synthetic smoke."
            case .missingAccountIdentifier:
                return "Complete Microsoft sign-in or save the backend account scope."
            case .missingAuthToken:
                return "Sign in with Microsoft Entra or save a valid session token."
            case .missingCompleteSnapshotApproval:
                return "Approve this iPhone/backend target before running the synthetic smoke."
            case .requiresManualSyncBaseline:
                return "Run one approved manual or foreground sync before retrying background pending changes."
            }
        }
        if let error = error as? WebCDLSyncError {
            switch error {
            case .insufficientRole:
                return "Verify the account has admin sync role and cleanup the synthetic case in the web app if needed."
            case .syncDisabled:
                return "Enable the backend iPhone sync API only for the approved synthetic smoke window."
            case .invalidBackendURL:
                return "Use the approved custom API origin."
            case .missingAuthToken, .unauthorized:
                return "Sign in again before retrying the synthetic smoke."
            default:
                return "Retry after the backend and network are healthy."
            }
        }
        return "Retry the synthetic smoke. If cleanup failed, cleanup the synthetic case from the web app."
    }

    private func cleanupAction(syntheticPatientIdentifier: String) -> String {
        "Verify the account has admin sync role and cleanup \(syntheticPatientIdentifier) in the web app."
    }
}
