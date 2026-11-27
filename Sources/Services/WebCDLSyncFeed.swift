import Foundation

enum WebCDLSyncFeedChange: Error {
    case rebaselineRequired
}

struct WebCDLSyncFeed {
    let client: WebCDLSyncClienting
    let stateStore: WebCDLSyncStateStore

    /// A pull used to plan a push or resolve a selected case cannot confirm a baseline.
    func pullForReview(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        guard !stateStore.load().rebaselinePending else {
            throw WebCDLSyncFeedChange.rebaselineRequired
        }
        let response = try await client.pull(request)
        guard !stateStore.load().rebaselinePending else {
            throw WebCDLSyncFeedChange.rebaselineRequired
        }
        try checkEpoch(response.feedEpoch)
        return response
    }

    func checkEpoch(_ epoch: String?) throws {
        var state = stateStore.load()
        let expectedEpoch = state.rebaselinePending ? state.rebaselineEpoch : state.feedEpoch
        guard let epoch, epoch != expectedEpoch else { return }
        state.beginRebaseline(epoch: epoch)
        try stateStore.save(state)
        throw WebCDLSyncFeedChange.rebaselineRequired
    }

    func recordCursorReset() throws -> Bool {
        var state = stateStore.load()
        let canReplay = !state.cursorResetAttempted
        if canReplay || state.rebaselineCursor != nil {
            state.beginRebaseline(epoch: nil)
            state.cursorResetAttempted = true
            try stateStore.save(state)
        }
        return canReplay
    }
}

extension WebCDLSyncState {
    mutating func beginRebaseline(epoch: String?) {
        lastPullCursor = nil
        rebaselinePending = true
        rebaselineEpoch = epoch
        rebaselineCursor = nil
        rebaselineUnseenStableIds = Set(perCaseServerSyncVersion.keys)
    }

    func retainingRebaselineReview(_ incoming: [WebCDLSyncPendingItem]) -> [WebCDLSyncPendingItem] {
        let held = pendingItems.filter { item in
            item.stableId.map(rebaselineReviewStableIds.contains) ?? false
        }
        let heldIds = Set(held.compactMap(\.stableId))
        return held + incoming.filter { item in
            item.stableId.map { !heldIds.contains($0) } ?? true
        }
    }
}
