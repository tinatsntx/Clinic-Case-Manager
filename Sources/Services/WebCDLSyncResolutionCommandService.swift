import Foundation
import SwiftData

struct WebCDLSyncResolutionCommandSummary: Equatable {
    var applied: Int
    var skipped: Int
    var stale: Int
}

@MainActor
struct WebCDLSyncResolutionCommandService {
    private let clientId: String
    private let sourceDeviceId: String?
    private let resolutionClient: WebCDLResolutionCommandClienting
    private let conflictResolutionService: WebCDLSyncConflictResolutionService
    private let stateStore: WebCDLSyncStateStore
    private let canApplyConflictResolution: @MainActor () -> Bool

    init(
        clientId: String,
        sourceDeviceId: String? = nil,
        resolutionClient: WebCDLResolutionCommandClienting,
        conflictResolutionClient: WebCDLSyncClienting,
        stateStore: WebCDLSyncStateStore,
        now: @escaping () -> Date = Date.init,
        canApplyConflictResolution: @escaping @MainActor () -> Bool = { false }
    ) {
        self.clientId = clientId
        self.sourceDeviceId = sourceDeviceId
        self.resolutionClient = resolutionClient
        self.conflictResolutionService = WebCDLSyncConflictResolutionService(
            clientId: clientId,
            sourceDeviceId: sourceDeviceId,
            client: conflictResolutionClient,
            stateStore: stateStore,
            now: now,
            canApplyConflictResolution: canApplyConflictResolution
        )
        self.stateStore = stateStore
        self.canApplyConflictResolution = canApplyConflictResolution
    }

    func applyResolutionCommands(in context: ModelContext) async throws -> WebCDLSyncResolutionCommandSummary {
        guard canApplyConflictResolution() else {
            return WebCDLSyncResolutionCommandSummary(applied: 0, skipped: 0, stale: 0)
        }
        let fetchResponse = try await resolutionClient.fetchPendingReviewResolutionRequests()
        let commands = fetchResponse.requests
        guard !commands.isEmpty else {
            return WebCDLSyncResolutionCommandSummary(applied: 0, skipped: 0, stale: 0)
        }

        let state = stateStore.load()
        let pendingByKey: [String: WebCDLSyncPendingItem] = Dictionary(
            state.pendingItems.compactMap { item -> (String, WebCDLSyncPendingItem)? in
                guard let stableId = item.stableId else { return nil }
                return (stableId.uuidString.lowercased(), item)
            },
            uniquingKeysWith: { _, latest in latest }
        )

        var applied = 0
        var skipped = 0
        var stale = 0
        var processedStableIds: [String] = []

        for command in commands {
            let normalizedKey = command.stableId.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            processedStableIds.append(normalizedKey)

            guard pendingByKey[normalizedKey] != nil else {
                stale += 1
                continue
            }

            guard let stableUUID = UUID(uuidString: normalizedKey) else {
                skipped += 1
                continue
            }

            let choiceString = command.choice.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let choice: WebCDLSyncConflictResolutionChoice
            switch choiceString {
            case "use-iphone", "use_iphone":
                choice = .useIPhoneVersion
            case "use-web", "use_web":
                choice = .useWebVersion
            case "leave-unresolved", "leave_unresolved":
                skipped += 1
                continue
            default:
                skipped += 1
                continue
            }

            let current = stateStore.load()
            if current.rebaselinePending && !current.rebaselineReviewStableIds.contains(stableUUID) {
                // The normal pull workflow owns replay. Retry this command after it catches up.
                processedStableIds.removeLast()
                continue
            }
            let result = try await conflictResolutionService.resolve(choice, stableId: stableUUID, in: context)
            if result.replayedFeed {
                if stateStore.load().pendingItems.contains(where: { $0.stableId == stableUUID }) {
                    processedStableIds.removeLast()
                } else {
                    applied += 1
                }
                break
            }
            switch result.outcome {
            case .resolvedUsingIPhone, .resolvedUsingWeb:
                applied += 1
            default:
                skipped += 1
            }
        }

        if canApplyConflictResolution(), !processedStableIds.isEmpty {
            try await resolutionClient.acknowledgePendingReviewResolutionRequests(stableIds: processedStableIds)
        }

        return WebCDLSyncResolutionCommandSummary(applied: applied, skipped: skipped, stale: stale)
    }
}
