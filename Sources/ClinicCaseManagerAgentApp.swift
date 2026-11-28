import SwiftUI
import SwiftData

@main
struct ClinicCaseManagerAgentApp: App {
    private let bootstrap = AppContainerBootstrap.make()
    private let backgroundRefreshScheduler = WebCDLSyncBackgroundRefreshScheduler.shared

    var body: some Scene {
        WindowGroup {
            RootView(launchWarning: bootstrap.warning, showsFirstRunSetup: bootstrap.showsFirstRunSetup)
                .modelContainer(bootstrap.container)
        }
        .backgroundTask(.appRefresh(WebCDLSyncBackgroundRefreshScheduler.taskIdentifier)) {
            if bootstrap.warning == nil, !AppUITestConfiguration.usesFirstRunSetup {
                await backgroundRefreshScheduler.runRefresh(container: bootstrap.container)
            }
        }
    }
}

private enum AppContainerBootstrap {
    @MainActor
    static func make() -> (container: ModelContainer, warning: String?, showsFirstRunSetup: Bool) {
        AppUITestConfiguration.prepare()
        if !AppUITestConfiguration.isEnabled {
            AppLockConfiguration.enforceLegacyPreference()
        }
        do {
            if AppUITestConfiguration.isEnabled {
                let testContainer = try ModelContainer(
                    for: Patient.self, CaseRecord.self, TaskItem.self,
                    CaseNote.self, Appointment.self, CDLCaseLog.self,
                    LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
                    OperationalAsset.self, DeviceRecordLocalDeletion.self,
                    configurations: ModelConfiguration(isStoredInMemoryOnly: true)
                )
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
                return (testContainer, nil, showsSetup)
            }
            let container = try ModelContainer(
                for: Patient.self,
                CaseRecord.self,
                TaskItem.self,
                CaseNote.self,
                Appointment.self,
                CDLCaseLog.self,
                LabWorkLog.self,
                DoctorContact.self,
                DoctorDailyReportLog.self,
                OperationalAsset.self,
                DeviceRecordLocalDeletion.self
            )
            CDLPrivacyService.migrateCaseNotesIfNeeded(in: container)
            let showsSetup = FirstRunSetupGate.shouldShow(
                in: container.mainContext,
                hasConnection: WebCDLSyncConnectionSettings.shared.hasConfiguredConnection
            )
            return (container, nil, showsSetup)
        } catch {
            // Keep the app launchable even if the on-disk store is temporarily unreadable.
            do {
                let fallback = try ModelContainer(
                    for: Patient.self,
                    CaseRecord.self,
                    TaskItem.self,
                    CaseNote.self,
                    Appointment.self,
                    CDLCaseLog.self,
                    LabWorkLog.self,
                    DoctorContact.self,
                    DoctorDailyReportLog.self,
                    OperationalAsset.self, DeviceRecordLocalDeletion.self,
                    configurations: ModelConfiguration(isStoredInMemoryOnly: true)
                )
                let warning = "The saved data store could not be opened. This launch is in temporary memory mode only."
                return (fallback, warning, false)
            } catch {
                fatalError("Failed to create ModelContainer. Persistent + fallback init both failed: \(error)")
            }
        }
    }
}
