import SwiftUI

/// Configuration section of the Improvement settings screen: real configuration, parser, model
/// and rollback state, plus on-device check / rollback / reset controls.
struct ImprovementConfigurationSection: View {
    let outboxStatus: ImprovementOutboxStatus

    @ObservedObject private var model = ImprovementConfigurationModel.shared
    @State private var confirmingRollback = false
    @State private var confirmingReset = false

    var body: some View {
        Section("Configuration") {
            LabeledContent("Configuration", value: model.labels.configuration)
            LabeledContent("App version", value: outboxStatus.appVersion)
            LabeledContent("Build", value: outboxStatus.buildVersion)
            LabeledContent("Parser", value: model.labels.parser)
            LabeledContent("Model", value: model.labels.model)
            LabeledContent("Rollback", value: model.labels.rollback)
            LabeledContent("Last check", value: model.labels.lastCheck)
            LabeledContent("Dropped after bounds", value: "\(outboxStatus.droppedEventCount)")
            LabeledContent("Recovered local files", value: "\(outboxStatus.recoveredCorruptionCount)")

            Button {
                Task { await model.check() }
            } label: {
                Label(model.isChecking ? "Checking" : "Check for configuration", systemImage: "arrow.down.circle")
            }
            .disabled(model.isChecking)

            Button {
                confirmingRollback = true
            } label: {
                Label("Roll back", systemImage: "arrow.uturn.backward.circle")
            }
            .disabled(model.isChecking || !model.canRollBack)
            .confirmationDialog(
                "Roll back configuration?",
                isPresented: $confirmingRollback,
                titleVisibility: .visible
            ) {
                Button("Roll back to \(model.previous?.configVersion.rawValue ?? "previous")", role: .destructive) {
                    model.rollback()
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Switches from \(model.stored.configVersion.rawValue) to \(model.previous?.configVersion.rawValue ?? "the previous configuration") on this device. Queued improvement events are not affected.")
            }

            Button {
                confirmingReset = true
            } label: {
                Label("Use bundled default", systemImage: "shippingbox")
            }
            .disabled(model.isChecking || model.isBundledDefaultActive)
            .confirmationDialog(
                "Use bundled default?",
                isPresented: $confirmingReset,
                titleVisibility: .visible
            ) {
                Button("Use \(ImprovementConfigurationSnapshot.bundledVersion)", role: .destructive) {
                    model.useBundledDefault()
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Switches from \(model.stored.configVersion.rawValue) to the bundled default on this device. You can roll back afterwards. Queued improvement events are not affected.")
            }

            Text("Configuration changes take effect the next time the app launches.")
                .font(.footnote)
                .foregroundStyle(.secondary)

            if let message = model.message {
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(model.messageIsFailure ? ClinicVAColor.statusLate : .secondary)
            }
        }
        .onAppear { model.reload() }
    }
}
