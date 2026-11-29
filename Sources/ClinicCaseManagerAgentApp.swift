import Observation
import SwiftUI
import SwiftData

@main
@MainActor
struct ClinicCaseManagerAgentApp: App {
    @State private var bootstrap = AppContainerBootstrap()

    var body: some Scene {
        WindowGroup {
            RootView(launchWarning: bootstrap.warning, showsFirstRunSetup: bootstrap.showsFirstRunSetup)
                .modelContainer(bootstrap.container)
                .id(ObjectIdentifier(bootstrap.container))
                .environment(bootstrap)
        }
        .backgroundTask(.appRefresh(WebCDLSyncBackgroundRefreshScheduler.taskIdentifier)) {
            await bootstrap.runBackgroundRefresh()
        }
    }
}

@MainActor
@Observable
final class AppContainerBootstrap {
    private struct Session {
        let container: ModelContainer
        let warning: String?
        let showsFirstRunSetup: Bool
    }

    private let recovery: StoreRecoveryService
    private var session: Session
    private(set) var supportCode: String?

    var container: ModelContainer { session.container }
    var warning: String? { session.warning }
    var showsFirstRunSetup: Bool { session.showsFirstRunSetup }

    init() {
        AppUITestConfiguration.prepare()
        if !AppUITestConfiguration.isEnabled {
            AppLockConfiguration.enforceLegacyPreference()
        }
        let recovery = StoreRecoveryService()
        self.recovery = recovery
        session = Self.openInitialSession(using: recovery)
        supportCode = recovery.supportCode
    }

    func attemptOpen() throws {
        guard warning != nil else { return }
        defer { supportCode = recovery.supportCode }
        session = Self.session(for: try recovery.attemptOpen())
    }

    @discardableResult
    func quarantineAndOpenFresh() throws -> StoreRecoveryOutcome {
        defer { supportCode = recovery.supportCode }
        let outcome = try recovery.quarantineAndOpenFresh()
        if case let .storeOpenedOnRetry(container) = outcome {
            session = Self.session(for: container)
        }
        return outcome
    }

    @discardableResult
    func restoreIntoFresh(from url: URL, passphrase: String? = nil) throws -> AppBackupSummary {
        let restored = try recovery.restoreIntoFresh(from: url, passphrase: passphrase)
        session = Session(container: restored.container, warning: nil, showsFirstRunSetup: false)
        return restored.summary
    }

    func runBackgroundRefresh() async {
        if warning == nil, !AppUITestConfiguration.usesFirstRunSetup {
            await WebCDLSyncBackgroundRefreshScheduler.shared.runRefresh(container: container)
        }
    }

    private static func session(for container: ModelContainer) -> Session {
        CDLPrivacyService.migrateCaseNotesIfNeeded(in: container)
        let showsSetup = FirstRunSetupGate.shouldShow(
            in: container.mainContext,
            hasConnection: WebCDLSyncConnectionSettings.shared.hasConfiguredConnection
        )
        return Session(container: container, warning: nil, showsFirstRunSetup: showsSetup)
    }

    private static func openInitialSession(using recovery: StoreRecoveryService) -> Session {
        do {
            if AppUITestConfiguration.isEnabled {
                let testContainer = try StoreRecoveryService.makeMemoryContainer()
                #if DEBUG && targetEnvironment(simulator)
                if AppUITestConfiguration.usesLabDoctorPickerData {
                    testContainer.mainContext.insert(DoctorContact(name: "Dr Synthetic Alpha", emailTo: ""))
                    // Exercise a restored mapping whose doctor has no contact or case yet.
                    if !AppUITestConfiguration.usesLabDoctorPanData {
                        testContainer.mainContext.insert(DoctorContact(name: "Dr Synthetic Beta", emailTo: "", sendDailyReport: false))
                    }
                    try testContainer.mainContext.save()
                }
                if AppUITestConfiguration.usesPopulatedSyntheticData {
                    try AppUITestSyntheticFixtures.populate(in: testContainer.mainContext)
                }
                #endif
                let showsSetup = AppUITestConfiguration.usesFirstRunSetup && FirstRunSetupGate.shouldShow(
                    in: testContainer.mainContext,
                    hasConnection: WebCDLSyncConnectionSettings.shared.hasConfiguredConnection,
                    defaults: AppUITestConfiguration.firstRunDefaults,
                    hasOtherLocalRecords: { false }
                )
                return Session(container: testContainer, warning: nil, showsFirstRunSetup: showsSetup)
            }
            return session(for: try recovery.attemptOpen())
        } catch {
            do {
                let fallback = try StoreRecoveryService.makeMemoryContainer()
                let warning = "The saved data store could not be opened. This launch is in temporary memory mode only."
                return Session(container: fallback, warning: warning, showsFirstRunSetup: false)
            } catch {
                fatalError("Failed to create ModelContainer. Persistent + fallback init both failed: \(error)")
            }
        }
    }
}
