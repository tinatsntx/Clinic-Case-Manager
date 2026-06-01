import SwiftUI

struct WebCDLSyncConflictReviewView: View {
    let items: [WebCDLSyncConflictReviewItem]
    let isResolving: Bool
    let resolve: (WebCDLSyncConflictReviewItem, WebCDLSyncConflictResolutionChoice) -> Void

    var body: some View {
        ForEach(items) { item in
            VStack(alignment: .leading, spacing: 8) {
                Text(item.caseDisplayLabel)
                    .font(.headline)

                Text("This case changed on both iPhone and web.")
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

                VStack(alignment: .leading, spacing: 6) {
                    ForEach(item.availableActions, id: \.rawValue) { action in
                        Button(action.actionTitle, role: action == .leaveUnresolved ? .cancel : nil) {
                            resolve(item, action)
                        }
                        .buttonStyle(.bordered)
                        .disabled(isResolving)
                    }
                }
                .font(.caption)
            }
            .padding(.vertical, 6)
        }
    }
}
