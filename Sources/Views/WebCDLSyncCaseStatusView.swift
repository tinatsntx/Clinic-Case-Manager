import SwiftUI

struct WebCDLSyncCaseStatusView: View {
    let status: WebCDLSyncCaseStatus

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label(status.title, systemImage: iconName)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(tint)
                Spacer()
                if let serverSyncVersion = status.serverSyncVersion {
                    Text("v\(serverSyncVersion)")
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
            }
            Text(status.detail)
                .font(.caption)
                .foregroundStyle(.secondary)
            if let lastSyncedAt = status.lastSyncedAt {
                LabeledContent("Last synced", value: lastSyncedAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption)
            }
            if let pendingOperation = status.pendingOperation {
                LabeledContent("Pending change", value: pendingOperation == .archive ? "Archive" : "Upload")
                    .font(.caption)
            }
            if let lastAttemptedAt = status.lastAttemptedAt {
                LabeledContent("Last attempt", value: lastAttemptedAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption)
            }
            if let nextRetryAfter = status.nextRetryAfter {
                LabeledContent("Next retry", value: nextRetryAfter.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var iconName: String {
        switch status.kind {
        case .synced:
            return "checkmark.icloud"
        case .pendingUpload:
            return "icloud.and.arrow.up"
        case .waitingRetry:
            return "clock.arrow.circlepath"
        case .conflict, .rejected:
            return "exclamationmark.triangle"
        case .webUpdatePending:
            return "icloud.and.arrow.down"
        case .notEligible:
            return "exclamationmark.triangle"
        case .notTracked, .unknown:
            return "questionmark.circle"
        }
    }

    private var tint: Color {
        switch status.kind {
        case .synced:
            return ClinicVAColor.statusCompleted
        case .pendingUpload, .webUpdatePending:
            return ClinicVAColor.primaryBlue
        case .waitingRetry:
            return ClinicVAColor.statusDueSoon
        case .conflict, .rejected:
            return ClinicVAColor.statusLate
        case .notEligible:
            return ClinicVAColor.statusDueSoon
        case .notTracked, .unknown:
            return ClinicVAColor.secondaryText
        }
    }
}
