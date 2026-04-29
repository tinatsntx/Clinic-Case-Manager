import SwiftUI
import LocalAuthentication

enum AppLockConfiguration {
    static let enabledDefaultsKey = "appLockEnabled"
}

struct AppLockView: View {
    @Binding var isUnlocked: Bool
    @State private var errorText: String? = nil
    @State private var isAuthenticating: Bool = false

    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "lock.circle.fill").font(.system(size: 64))
                .foregroundStyle(ClinicVAColor.navy)
            Text("Face ID / Touch ID / Passcode").font(.headline)
            if let e = errorText {
                Text(e).font(.footnote).foregroundStyle(ClinicVAColor.statusLate)
            }
            Button("Unlock") { authenticate() }
                .buttonStyle(.borderedProminent)
                .tint(ClinicVAColor.primaryBlue)
                .disabled(isAuthenticating)
        }
        .padding()
        .background(ClinicVAColor.background)
        .onAppear(perform: authenticate)
    }

    private func authenticate() {
        guard !isAuthenticating else { return }

        let context = LAContext()
        var error: NSError?
        let policy: LAPolicy = .deviceOwnerAuthentication

        guard context.canEvaluatePolicy(policy, error: &error) else {
            errorText = error?.localizedDescription ?? "Device authentication is unavailable."
            return
        }

        isAuthenticating = true
        errorText = nil
        let reason = "Unlock Clinic Case Manager"
        context.evaluatePolicy(policy, localizedReason: reason) { success, authError in
            DispatchQueue.main.async {
                isAuthenticating = false
                if success {
                    isUnlocked = true
                    return
                }

                if let laError = authError as? LAError,
                   laError.code == .userCancel || laError.code == .systemCancel {
                    return
                }

                errorText = authError?.localizedDescription ?? "Failed to authenticate."
            }
        }
    }
}

struct AppLockSettingsView: View {
    @AppStorage(AppLockConfiguration.enabledDefaultsKey) private var appLockEnabled: Bool = false
    var body: some View {
        Form {
            Toggle("Require Face ID / Touch ID", isOn: $appLockEnabled)
                .tint(ClinicVAColor.primaryBlue)
            Text("When enabled, the app locks in background and requires device authentication to re-enter.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .clinicScreenSurface()
        .navigationTitle("App Lock")
    }
}
