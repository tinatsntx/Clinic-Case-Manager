import SwiftUI
import LocalAuthentication

struct AppLockView: View {
    @Binding var isUnlocked: Bool
    @State private var errorText: String? = nil

    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "lock.circle.fill").font(.system(size: 64))
            Text("Face ID / Touch ID").font(.headline)
            if let e = errorText {
                Text(e).font(.footnote).foregroundStyle(.red)
            }
            Button("Unlock") { authenticate() }
                .buttonStyle(.borderedProminent)
        }
        .padding()
        .onAppear(perform: authenticate)
    }

    private func authenticate() {
        let context = LAContext()
        var error: NSError?
        if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) {
            let reason = "Unlock Clinic Case Manager"
            context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) { success, authError in
                DispatchQueue.main.async {
                    if success { isUnlocked = true }
                    else { errorText = authError?.localizedDescription ?? "Failed to authenticate." }
                }
            }
        } else {
            errorText = "Biometric authentication not available."
        }
    }
}

struct AppLockSettingsView: View {
    @AppStorage("appLockEnabled") private var appLockEnabled: Bool = false
    var body: some View {
        Form {
            Toggle("Require Face ID / Touch ID", isOn: $appLockEnabled)
                .tint(.blue)
            Text("When enabled, the app locks when you background it and requires biometrics to re-enter.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .navigationTitle("App Lock")
    }
}
