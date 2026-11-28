import SwiftUI

struct WebCDLSyncConflictReviewView: View {
    let items: [WebCDLSyncConflictReviewItem]
    let canResolve: Bool
    let isResolving: Bool
    let resolvingStableId: UUID?
    let resolvingChoice: WebCDLSyncConflictResolutionChoice?
    let resolve: (WebCDLSyncConflictReviewItem, WebCDLSyncConflictResolutionChoice) -> Void

    var body: some View {
        ForEach(items) { item in
            VStack(alignment: .leading, spacing: 8) {
                Text(item.caseDisplayLabel)
                    .font(.headline)

                Text(summaryText(for: item))
                    .font(.caption)
                    .foregroundStyle(.secondary)

                Text("Reason: \(item.reason).")
                    .font(.caption2)
                    .foregroundStyle(.secondary)

                if !item.fieldNamesChanged.isEmpty {
                    Text("Fields changed: \(item.fieldNamesChanged.prefix(6).joined(separator: ", ")).")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }

                if canResolve {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(item.availableActions, id: \.rawValue) { action in
                            Button(actionTitle(for: action, item: item), role: action == .leaveUnresolved ? .cancel : nil) {
                                resolve(item, action)
                            }
                            .buttonStyle(.bordered)
                            .disabled(isResolving)
                        }
                    }
                    .font(.caption)
                }
            }
            .padding(.vertical, 6)
        }
    }

    private func actionTitle(
        for action: WebCDLSyncConflictResolutionChoice,
        item: WebCDLSyncConflictReviewItem
    ) -> String {
        guard isResolving,
              resolvingStableId == item.stableId,
              resolvingChoice == action
        else {
            return action.actionTitle
        }
        switch action {
        case .useIPhoneVersion:
            return "Using iPhone Version..."
        case .useWebVersion:
            return "Using Web Version..."
        case .leaveUnresolved:
            return "Leaving Unresolved..."
        }
    }

    private func summaryText(for item: WebCDLSyncConflictReviewItem) -> String {
        if item.rawReason.hasPrefix("invalid_case") {
            return canResolve
                ? "The iPhone copy has a validation problem. Fix the case, or use the web version to replace this iPhone's copy."
                : "The iPhone copy has a validation problem."
        }
        if item.rawReason == "server_missing_after_rebaseline" {
            return "The web feed did not return this case during the full refresh."
        }
        return "This case changed on both iPhone and web."
    }
}
