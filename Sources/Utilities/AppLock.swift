import SwiftUI
import LocalAuthentication
import UIKit

private struct AppIsUnlockedKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    var appIsUnlocked: Bool {
        get { self[AppIsUnlockedKey.self] }
        set { self[AppIsUnlockedKey.self] = newValue }
    }
}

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

struct AppLockState {
    enum Phase {
        case active, inactive, background
    }

    private(set) var phase: Phase = .inactive
    private(set) var isUnlocked = false
    private var automaticAttemptPending = true

    var showsPrivacyShield: Bool { phase != .active }
    var canAuthenticate: Bool { phase == .active && !isUnlocked }

    mutating func transition(to phase: Phase) {
        self.phase = phase
        if phase == .background {
            isUnlocked = false
            automaticAttemptPending = true
        }
    }

    mutating func takeAutomaticAttempt() -> Bool {
        guard canAuthenticate, automaticAttemptPending else { return false }
        automaticAttemptPending = false
        return true
    }

    mutating func completeAuthentication(succeeded: Bool) {
        guard succeeded, phase != .background else { return }
        isUnlocked = true
    }
}

struct AppLockView: View {
    let errorText: String?
    let isAuthenticating: Bool
    let authenticate: () -> Void

    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "lock.circle.fill").font(.system(size: 64))
                .foregroundStyle(ClinicVAColor.navy)
            Text("Face ID / Touch ID / Passcode").font(.headline)
            if let errorText {
                Text(errorText).font(.footnote).foregroundStyle(ClinicVAColor.statusLate)
            }
            Button("Unlock", action: authenticate)
                .buttonStyle(.borderedProminent)
                .tint(ClinicVAColor.primaryBlue)
                .disabled(isAuthenticating)
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(ClinicVAColor.background.ignoresSafeArea())
    }

    static func authenticationMessage(for error: NSError?) -> String {
        if error?.domain == LAError.errorDomain, error?.code == LAError.Code.passcodeNotSet.rawValue {
            return "Set a passcode in Settings > Face ID & Passcode, then return to Clinic Case Manager."
        }
        return error?.localizedDescription ?? "Device authentication is unavailable."
    }
}

/// The anchor identifies the content's scene. That scene retains its lock
/// through full-screen presentations and any replacement of the root view.
@MainActor
struct AppLockWindow: UIViewRepresentable {
    @Binding var isUnlocked: Bool

    func makeUIView(context: Context) -> Anchor {
        Anchor(isUnlocked: $isUnlocked)
    }

    func updateUIView(_ uiView: Anchor, context: Context) {
        uiView.isUnlocked = $isUnlocked
    }

    @MainActor
    final class Anchor: UIView {
        var isUnlocked: Binding<Bool>
        private(set) weak var boundScene: UIWindowScene?

        init(isUnlocked: Binding<Bool>) {
            self.isUnlocked = isUnlocked
            super.init(frame: .zero)
            isUserInteractionEnabled = false
        }

        required init?(coder: NSCoder) { return nil }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard let window, let scene = window.windowScene else { return }
            boundScene = scene
            SceneLock.attach(to: scene, contentWindow: window, anchor: self)
        }
    }

    @MainActor
    private final class SceneLock: NSObject {
        private static var locks: [ObjectIdentifier: SceneLock] = [:]

        static func attach(to scene: UIWindowScene, contentWindow: UIWindow, anchor: Anchor) {
            let key = ObjectIdentifier(scene)
            let lock: SceneLock
            if let existing = locks[key] {
                lock = existing
            } else {
                lock = SceneLock(scene: scene)
                locks[key] = lock
            }
            lock.contentWindow = contentWindow
            lock.anchor = anchor
            lock.updateOverlay()
            // The bridge may be attaching during a SwiftUI update.
            DispatchQueue.main.async { [weak lock, weak anchor] in
                guard let lock, let anchor, lock.anchor === anchor else { return }
                lock.publishUnlockState()
            }
        }

        private var state = AppLockState()
        private let overlay: UIWindow
        private weak var contentWindow: UIWindow?
        private weak var anchor: Anchor?
        private weak var previousKeyWindow: UIWindow?
        private var authenticationContext: LAContext?
        private var errorText: String?

        private init(scene: UIWindowScene) {
            overlay = UIWindow(windowScene: scene)
            super.init()
            overlay.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.alert.rawValue + 1)
            overlay.backgroundColor = .black
            updateLockView()

            let center = NotificationCenter.default
            center.addObserver(self, selector: #selector(sceneDeactivated(_:)), name: UIScene.willDeactivateNotification, object: scene)
            center.addObserver(self, selector: #selector(sceneBackgrounded(_:)), name: UIScene.didEnterBackgroundNotification, object: scene)
            center.addObserver(self, selector: #selector(sceneActivated(_:)), name: UIScene.didActivateNotification, object: scene)
            center.addObserver(self, selector: #selector(sceneDisconnected(_:)), name: UIScene.didDisconnectNotification, object: scene)

            switch scene.activationState {
            case .foregroundActive: sceneActivated(nil)
            case .background: sceneBackgrounded(nil)
            default: sceneDeactivated(nil)
            }
        }

        @objc private func sceneDisconnected(_ notification: Notification) {
            guard let scene = notification.object as? UIWindowScene else { return }
            NotificationCenter.default.removeObserver(self)
            cancelAuthentication()
            hideOverlay()
            anchor = nil
            overlay.windowScene = nil
            Self.locks.removeValue(forKey: ObjectIdentifier(scene))
        }

        @objc private func sceneDeactivated(_ notification: Notification?) {
            state.transition(to: .inactive)
            updateOverlay()
        }

        @objc private func sceneBackgrounded(_ notification: Notification?) {
            state.transition(to: .background)
            cancelAuthentication()
            publishUnlockState()
            updateOverlay()
        }

        @objc private func sceneActivated(_ notification: Notification?) {
            state.transition(to: .active)
            updateOverlay()
            // Let the scene and the hosting controller become visible first.
            DispatchQueue.main.async { [weak self] in
                guard let self, self.overlay.windowScene != nil, self.state.takeAutomaticAttempt() else { return }
                self.authenticate()
            }
        }

        private func publishUnlockState() {
            guard let anchor, let scene = overlay.windowScene, anchor.boundScene === scene else { return }
            anchor.isUnlocked.wrappedValue = state.isUnlocked
        }

        private func updateOverlay() {
            if state.showsPrivacyShield {
                overlay.rootViewController?.view.isHidden = true
                overlay.isHidden = false
            } else if state.isUnlocked {
                hideOverlay()
            } else {
                overlay.rootViewController?.view.isHidden = false
                if !overlay.isKeyWindow {
                    previousKeyWindow = overlay.windowScene?.windows.first(where: \.isKeyWindow) ?? contentWindow
                    overlay.makeKeyAndVisible()
                }
            }
        }

        private func hideOverlay() {
            let wasKey = overlay.isKeyWindow
            overlay.isHidden = true
            if wasKey {
                (previousKeyWindow ?? contentWindow)?.makeKey()
            }
            previousKeyWindow = nil
        }

        private func updateLockView() {
            let content = AppLockView(errorText: errorText, isAuthenticating: authenticationContext != nil) { [weak self] in
                self?.authenticate()
            }
            if let host = overlay.rootViewController as? UIHostingController<AppLockView> {
                host.rootView = content
            } else {
                let host = UIHostingController(rootView: content)
                host.view.accessibilityViewIsModal = true
                overlay.rootViewController = host
            }
        }

        private func authenticate() {
            guard state.canAuthenticate, authenticationContext == nil else { return }

            let context = LAContext()
            let policy: LAPolicy = .deviceOwnerAuthentication
            var error: NSError?
            guard context.canEvaluatePolicy(policy, error: &error) else {
                errorText = AppLockView.authenticationMessage(for: error)
                updateLockView()
                return
            }

            authenticationContext = context
            errorText = nil
            updateLockView()
            context.evaluatePolicy(policy, localizedReason: "Unlock Clinic Case Manager") { [weak self] success, authError in
                DispatchQueue.main.async {
                    guard let self, self.authenticationContext === context else { return }
                    self.authenticationContext = nil
                    self.state.completeAuthentication(succeeded: success)
                    if success {
                        self.publishUnlockState()
                        self.updateOverlay()
                    } else if let laError = authError as? LAError,
                              laError.code == .userCancel || laError.code == .systemCancel {
                        // A cancellation leaves the manual Unlock button available.
                    } else {
                        self.errorText = AppLockView.authenticationMessage(for: authError.map { $0 as NSError })
                    }
                    self.updateLockView()
                }
            }
        }

        private func cancelAuthentication() {
            authenticationContext?.invalidate()
            authenticationContext = nil
            errorText = nil
            updateLockView()
        }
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
