import SwiftData
import SwiftUI

@MainActor
struct FirstRunSetupView: View {
    @Environment(\.openURL) private var openURL
    @State private var setup: FirstRunSetup
    @State private var signInPageFailed = false
    private let clinicConnectionAvailable: Bool
    private let onFinish: () -> Void

    init(settings: WebCDLSyncConnectionSettings, context: ModelContext, onFinish: @escaping () -> Void) {
        _setup = State(initialValue: FirstRunSetup(settings: settings, in: context))
        clinicConnectionAvailable = settings.syncFeatureEnabled
        self.onFinish = onFinish
    }

    var body: some View {
        @Bindable var setup = self.setup
        NavigationStack {
            Form {
                switch setup.step {
                case .address:
                    Section("Clinic connection") {
                        if clinicConnectionAvailable {
                            TextField("Clinic address", text: $setup.address)
                                .keyboardType(.URL)
                                .textContentType(.URL)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .accessibilityIdentifier("firstRun.address")
                                .disabled(setup.isWorking)

                            if setup.failure == nil {
                                Button("Get sign-in code", action: advance)
                                    .disabled(setup.isWorking)
                            }
                        } else {
                            Text("Clinic sign-in is unavailable in this version of the app.")
                        }

                        Button("Use this phone without a clinic connection", action: onFinish)
                            .disabled(setup.isWorking)
                    }
                case .signIn:
                    Section("Microsoft sign-in") {
                        if let challenge = setup.challenge {
                            Text("Code: \(challenge.userCode)")
                                .font(.headline.monospaced())
                                .accessibilityIdentifier("firstRun.code")
                            Text("Open Microsoft sign-in, enter this code, then come back here.")
                            // Stays available while waiting: opening the page is what ends the wait.
                            Button("Open Microsoft sign-in", action: openSignInPage)
                            if setup.failure == nil {
                                Button("Complete sign-in", action: advance)
                                    .disabled(setup.isWorking)
                            }
                        }
                        Button("Change clinic address") {
                            signInPageFailed = false
                            setup.changeAddress()
                        }
                        .disabled(setup.isWorking)
                    }
                case .verify:
                    Section("Confirming sign-in") {
                        Text("Confirming your account with the clinic.")
                        if setup.failure != nil {
                            Button("Start sign-in again") { setup.changeAddress() }
                        }
                    }
                case .settings:
                    Section("Clinic settings") {
                        Text("Downloading your clinic’s settings and doctor contacts.")
                    }
                case .cases:
                    Section("Clinic cases") {
                        Text("Downloading clinic cases to this phone.")
                    }
                case .ready:
                    Section("This phone is ready") {
                        Text("Clinic settings and cases are up to date. Sync runs automatically while the app is open.")
                            .accessibilityIdentifier("firstRun.ready")
                    }
                }

                if setup.isWorking {
                    Section { ProgressView(progressLabel) }
                }
                if let failure = setup.failure {
                    Section {
                        Text(failure)
                        Button("Try again") {
                            if signInPageFailed {
                                openSignInPage()
                            } else {
                                advance()
                            }
                        }
                    }
                }
                if setup.canFinish {
                    Section { Button("Go to Home", action: onFinish) }
                }
            }
            .navigationTitle("Set up this iPhone")
        }
    }

    private var progressLabel: String {
        switch setup.step {
        case .address: return "Getting a sign-in code"
        case .signIn: return setup.challenge == nil ? "Getting a sign-in code" : "Waiting for Microsoft sign-in"
        case .verify: return "Confirming sign-in"
        case .settings: return "Downloading clinic settings"
        case .cases: return "Downloading cases"
        case .ready: return "Finishing setup"
        }
    }

    private func advance() {
        signInPageFailed = false
        Task { await setup.advance() }
    }

    private func openSignInPage() {
        guard let challenge = setup.challenge else { return }
        openURL(challenge.verificationURL) { accepted in
            Task { @MainActor in
                guard setup.challenge == challenge, !setup.isWorking else { return }
                signInPageFailed = !accepted
                setup.signInPageDidFinishOpening(accepted: accepted)
            }
        }
    }
}
