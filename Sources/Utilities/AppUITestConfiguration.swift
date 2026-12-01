import Foundation

enum AppUITestConfiguration {
    static var isEnabled: Bool {
        #if DEBUG && targetEnvironment(simulator)
        return ProcessInfo.processInfo.arguments.contains("--caseproof-ui-tests") || usesStoreRecovery
        #else
        return false
        #endif
    }

    #if DEBUG && targetEnvironment(simulator)
    static var usesStoreRecovery: Bool {
        ProcessInfo.processInfo.arguments.contains("--store-recovery-ui-tests")
    }

    static var usesSyntheticReceivePhoto: Bool {
        usesPopulatedSyntheticData && ProcessInfo.processInfo.arguments.contains("--receive-checkmark-ui-tests") &&
            ProcessInfo.processInfo.arguments.contains("--receive-photo-ui-tests")
    }

    static var usesStoreRecoveryBackup: Bool {
        usesStoreRecovery && ProcessInfo.processInfo.arguments.contains("--store-recovery-ui-test-backup")
    }
    #endif

    // This suite is only accessed by the opt-in, in-memory setup UI-test launch.
    static let firstRunDefaults: UserDefaults = {
        let suite = "ClinicCaseManager.FirstRunSetupUITests"
        guard let defaults = UserDefaults(suiteName: suite) else {
            preconditionFailure("Could not create isolated first-run UI-test settings.")
        }
        defaults.removePersistentDomain(forName: suite)
        return defaults
    }()

    static var usesFirstRunSetup: Bool {
        isEnabled && ProcessInfo.processInfo.arguments.contains("--first-run-setup-ui-tests")
    }

    static var usesPopulatedSyntheticData: Bool {
        #if DEBUG && targetEnvironment(simulator)
        return isEnabled && ProcessInfo.processInfo.arguments.contains("--caseproof-populated-ui-tests")
        #else
        return false
        #endif
    }

    static func prepare() {
        guard isEnabled else { return }
        // Process-only overrides: never overwrite a user's saved settings.
        // Combined with the in-memory model container, UI tests use synthetic
        // data and cannot send it to configured integrations.
        var overrides: [String: Any] = [
            "SheetsAutoPost": false,
            "SheetsEndpointURL": "",
            "AIImportProxyEndpointURL": "",
            "WebCDLSyncBackendURL": "",
            "WebCDLSyncAccountIdentifier": "",
            "WebCDLSyncPaused": true,
            "WebCDLSyncForegroundAutoSyncEnabled": false,
            "WebCDLSyncBackgroundPullRefreshEnabled": false,
            "WebCDLSyncBackgroundUploadRetryEnabled": false,
            WebCDLSyncConnectionSettings.deviceRecordPushPreferenceDefaultsKey: false,
            "DoctorDailyReportIncludeCasePhotos": false,
            "CasePhotoStorageLocation": "caches",
            "CDLTurnaroundGlobalOverdueWorkdays": 11,
            "CDLTurnaroundCaseTypeOverrides": Data(),
            "Seed.bannerDismissed.v1": true,
            "LabTaskCatalog": Data(),
            "LabDoctorPresets": usesLabDoctorPickerData ? "Dr Synthetic Preset" : "",
            "LabDoctorPanColorMappings": usesLabDoctorPanData ? (try? JSONEncoder().encode([
                LabDoctorPanColorMapping(doctorName: "Dr Synthetic Alpha", panColorName: "Black"),
                LabDoctorPanColorMapping(doctorName: "Dr Synthetic Beta", panColorName: "Pink")
            ])) ?? Data() : Data(),
            "LabQueueAgingReminderEnabled": false
        ]
        if usesFirstRunSetup {
            // The argument domain is searched before every suite, so these
            // values would hide what setup saves in `firstRunDefaults`. That
            // launch is already isolated by its cleared suite, in-memory
            // credentials and stub HTTP client.
            for key in firstRunConnectionKeys {
                overrides.removeValue(forKey: key)
            }
        }
        UserDefaults.standard.setVolatileDomain(overrides, forName: UserDefaults.argumentDomain)
    }

    static let firstRunConnectionKeys: [String] = [
        "WebCDLSyncBackendURL",
        "WebCDLSyncAccountIdentifier",
        "WebCDLSyncPaused",
        "WebCDLSyncForegroundAutoSyncEnabled",
        "WebCDLSyncBackgroundPullRefreshEnabled",
        "WebCDLSyncBackgroundUploadRetryEnabled"
    ]

    static var usesDoctorActivityData: Bool {
        isEnabled && ProcessInfo.processInfo.arguments.contains("--doctor-activity-ui-tests")
    }

    static let doctorActivityDefaults: UserDefaults = {
        let suite = "ClinicCaseManager.DoctorActivityUITests"
        guard let defaults = UserDefaults(suiteName: suite) else {
            preconditionFailure("Could not create isolated doctor activity UI-test settings.")
        }
        defaults.removePersistentDomain(forName: suite)
        return defaults
    }()

    static var usesLabDoctorPickerData: Bool {
        isEnabled && ProcessInfo.processInfo.arguments.contains("--lab-doctor-picker-ui-tests")
    }

    static var usesLabDoctorPanData: Bool {
        usesLabDoctorPickerData && ProcessInfo.processInfo.arguments.contains("--lab-doctor-pan-ui-tests")
    }
}
