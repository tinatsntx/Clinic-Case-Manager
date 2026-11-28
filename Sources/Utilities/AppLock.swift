import SwiftUI
import LocalAuthentication

enum AppLockConfiguration {
    static let isRequired = true
    private static let legacyEnabledKey = "appLockEnabled"

    static func enforceLegacyPreference(in defaults: UserDefaults = .standard) {
        // Older versions stored a Boolean. Normalize any saved value while the
        // current lock policy remains independent of preferences.
        guard let savedValue = defaults.object(forKey: legacyEnabledKey),
              (savedValue as? Bool) != isRequired else { return }
        defaults.set(isRequired, forKey: legacyEnabledKey)
    }
}

struct AppLockView: View {
    @Environment(\.scenePhase) private var scenePhase
    @Binding var isUnlocked: Bool
    @State private var errorText: String? = nil
    @State private var authenticationContext: LAContext? = nil
    @State private var shouldAuthenticateOnActivation = true

    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "lock.circle.fill").font(.system(size: 64))
                .foregroundStyle(ClinicVAColor.navy)
            Text("Face ID / Touch ID / Passcode").font(.headline)
            if let errorText {
                Text(errorText).font(.footnote).foregroundStyle(ClinicVAColor.statusLate)
            }
            Button("Unlock") { authenticate() }
                .buttonStyle(.borderedProminent)
                .tint(ClinicVAColor.primaryBlue)
                .disabled(authenticationContext != nil)
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(ClinicVAColor.background.ignoresSafeArea())
        .onChange(of: scenePhase, initial: true) { _, phase in
            if phase == .background {
                cancelAuthentication()
                shouldAuthenticateOnActivation = true
            } else if phase == .active && shouldAuthenticateOnActivation {
                shouldAuthenticateOnActivation = false
                authenticate()
            }
        }
        .onDisappear(perform: cancelAuthentication)
    }

    static func authenticationMessage(for error: NSError?) -> String {
        if error?.domain == LAError.errorDomain, error?.code == LAError.Code.passcodeNotSet.rawValue {
            return "Set a passcode in Settings > Face ID & Passcode, then return to Clinic Case Manager."
        }
        return error?.localizedDescription ?? "Device authentication is unavailable."
    }

    private func authenticate() {
        guard scenePhase == .active, authenticationContext == nil else { return }

        let context = LAContext()
        var error: NSError?
        let policy: LAPolicy = .deviceOwnerAuthentication

        guard context.canEvaluatePolicy(policy, error: &error) else {
            errorText = Self.authenticationMessage(for: error)
            return
        }

        authenticationContext = context
        errorText = nil
        context.evaluatePolicy(policy, localizedReason: "Unlock Clinic Case Manager") { success, authError in
            DispatchQueue.main.async {
                // Ignore a reply from an attempt invalidated when the app went to the background.
                guard authenticationContext === context else { return }
                authenticationContext = nil
                if success {
                    isUnlocked = true
                    return
                }

                if let laError = authError as? LAError,
                   laError.code == .userCancel || laError.code == .systemCancel {
                    return
                }

                errorText = Self.authenticationMessage(for: authError.map { $0 as NSError })
            }
        }
    }

    private func cancelAuthentication() {
        authenticationContext?.invalidate()
        authenticationContext = nil
    }
}

struct AppLockSettingsView: View {
    static var requirementBinding: Binding<Bool> { .constant(AppLockConfiguration.isRequired) }

    var body: some View {
        Form {
            Toggle("Require device authentication", isOn: Self.requirementBinding)
                .tint(ClinicVAColor.primaryBlue)
                .disabled(true)
                .accessibilityIdentifier("appLock.requireDeviceAuthentication")
            Text("The clinic requires App Lock. Unlock with Face ID, Touch ID, or your device passcode.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .clinicScreenSurface()
        .navigationTitle("App Lock")
    }
}
