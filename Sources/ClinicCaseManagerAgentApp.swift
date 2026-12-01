import Observation
import SwiftUI
import SwiftData

@main
@MainActor
struct ClinicCaseManagerAgentApp: App {
    @State private var bootstrap = AppContainerBootstrap()

    var body: some Scene {
        WindowGroup {
            if let container = bootstrap.container {
                RootView(showsFirstRunSetup: bootstrap.showsFirstRunSetup)
                    .modelContainer(container)
                    .environment(\.clinicStoreRecovery, bootstrap.recoveryForSettings)
                    .id(ObjectIdentifier(container))
            } else {
                StoreRecoveryView(bootstrap: bootstrap)
            }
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
        let showsFirstRunSetup: Bool
    }

    private let recovery: StoreRecoveryService
    private var session: Session?
    private(set) var supportCode: String?
    private(set) var canRestore = false
    private(set) var staffQuarantineRefusal: String?
    #if DEBUG && targetEnvironment(simulator)
    private var storeRecoveryUITest: StoreRecoveryUITestFixture?
    #endif

    var recoveryForSettings: StoreRecoveryService? {
        #if DEBUG && targetEnvironment(simulator)
        // Ordinary UI tests run in memory. Only the recovery fixture owns a set-aside directory.
        if AppUITestConfiguration.isEnabled { return storeRecoveryUITest?.recovery }
        #endif
        return recovery
    }

    var container: ModelContainer? { session?.container }
    var showsFirstRunSetup: Bool { session?.showsFirstRunSetup ?? false }

    init() {
        EarlierStoreFinder.sweepTemporaryCopies()
        AppUITestConfiguration.prepare()
        if !AppUITestConfiguration.isEnabled {
            AppLockConfiguration.enforceLegacyPreference()
        }
        #if DEBUG && targetEnvironment(simulator)
        if AppUITestConfiguration.usesStoreRecovery {
            do {
                let fixture = try StoreRecoveryUITestFixture()
                recovery = fixture.recovery
                storeRecoveryUITest = fixture
                openInitialStore()
                return
            } catch {
                preconditionFailure("Could not prepare the store recovery UI test: \(error)")
            }
        }
        #endif
        recovery = StoreRecoveryService()
        if AppUITestConfiguration.isEnabled {
            do {
                session = try Self.openUITestSession()
            } catch {
                preconditionFailure("Could not open the UI test data: \(error)")
            }
        } else {
            openInitialStore()
        }
    }

    private func openInitialStore() {
        defer { updateRecoveryState() }
        if let container = try? recovery.attemptOpen() { publish(container) }
    }

    func retryOpen() throws {
        guard session == nil else { return }
        defer { updateRecoveryState() }
        publish(try recovery.retryOpen())
    }

    func quarantineAndOpenFresh() throws {
        defer { updateRecoveryState() }
        publishIfReopened(try recovery.quarantineAndOpenFresh())
    }

    func quarantineAnywayForSupport(allowUnverifiedExternalPhotoFolder: Bool = false) throws {
        defer { updateRecoveryState() }
        publishIfReopened(try recovery.quarantineAnywayForSupport(
            allowUnverifiedExternalPhotoFolder: allowUnverifiedExternalPhotoFolder
        ))
    }

    func restoreIntoFresh(from url: URL, passphrase: String?) throws {
        let restored: (container: ModelContainer, summary: AppBackupSummary)
        #if DEBUG && targetEnvironment(simulator)
        if storeRecoveryUITest != nil {
            restored = try recovery.restoreIntoFresh(
                from: url, passphrase: passphrase, workFactor: .testing, restoreLabSettings: false
            )
        } else {
            restored = try recovery.restoreIntoFresh(from: url, passphrase: passphrase)
        }
        #else
        restored = try recovery.restoreIntoFresh(from: url, passphrase: passphrase)
        #endif
        session = Session(container: restored.container, showsFirstRunSetup: false)
    }

    func runBackgroundRefresh() async {
        if let container, !AppUITestConfiguration.usesFirstRunSetup {
            await WebCDLSyncBackgroundRefreshScheduler.shared.runRefresh(container: container)
        }
    }

    private func updateRecoveryState() {
        guard session == nil else { return }
        supportCode = recovery.supportCode
        canRestore = recovery.canRestore
        staffQuarantineRefusal = recovery.staffQuarantineRefusal()
    }

    private func publishIfReopened(_ outcome: StoreRecoveryOutcome) {
        if case let .storeOpenedOnRetry(container) = outcome { publish(container) }
    }

    private func publish(_ container: ModelContainer) {
        session = AppUITestConfiguration.isEnabled
            ? Session(container: container, showsFirstRunSetup: false)
            : Self.session(for: container)
    }

    #if DEBUG && targetEnvironment(simulator)
    var syntheticRecoveryBackup: URL? { storeRecoveryUITest?.backup }
    #endif

    private static func session(for container: ModelContainer) -> Session {
        StoreRecoveryService.rebaselineIfCasesMissing(in: container.mainContext)
        CDLPrivacyService.migrateCaseNotesIfNeeded(in: container)
        let showsSetup = FirstRunSetupGate.shouldShow(
            in: container.mainContext,
            hasConnection: WebCDLSyncConnectionSettings.shared.hasConfiguredConnection
        )
        return Session(container: container, showsFirstRunSetup: showsSetup)
    }

    private static func openUITestSession() throws -> Session {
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
        if AppUITestConfiguration.usesDoctorActivityData {
            let date = Date(timeIntervalSince1970: 1_790_000_000)
            for (id, name) in [
                ("00000000-0000-4000-8000-000000000481", "Dr Aster Quill"),
                ("00000000-0000-4000-8000-000000000482", "Dr Soren Flint")
            ] {
                testContainer.mainContext.insert(DoctorContact(
                    id: UUID(uuidString: id)!, name: name, emailTo: "", createdAt: date, updatedAt: date
                ))
            }
            testContainer.mainContext.insert(CDLCaseLog(
                id: UUID(uuidString: "00000000-0000-4000-8000-000000000483")!, date: date,
                direction: "Outgoing", status: "completed", provider: "Dr Aster Quill",
                patientId: "FICTIONAL, F4810", caseType: "Crown", sentToCdlAt: date, completedAt: date,
                docCaseId: "SYN-4810"
            ))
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
        return Session(container: testContainer, showsFirstRunSetup: showsSetup)
    }
}
