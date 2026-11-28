import Foundation
import Observation
import SwiftData

enum FirstRunSetupGate {
    static let completionKey = "FirstRunSetupCompleted"
    static let startupMaintenanceKey = "RootViewStartupMaintenanceLastRunAt"

    @MainActor
    static func shouldShow(
        in context: ModelContext,
        hasConnection: Bool,
        defaults: UserDefaults = .standard,
        hasOtherLocalRecords: () throws -> Bool = {
            let directory = URL.documentsDirectory
            return try !CDLCaseAuditService.backupEvents(in: directory).isEmpty ||
                !LabWorkAuditService.backupEvents(in: directory).isEmpty ||
                CDLCaseAuditService.hasQuarantinedHistory(in: directory) ||
                LabWorkAuditService.hasQuarantinedHistory(in: directory)
        }
    ) -> Bool {
        guard !defaults.bool(forKey: completionKey), !hasConnection,
              defaults.object(forKey: startupMaintenanceKey) == nil else { return false }
        // If any read fails, we cannot safely treat the store as empty.
        do {
            return try context.fetchCount(FetchDescriptor<CDLCaseLog>()) == 0 &&
                context.fetchCount(FetchDescriptor<Patient>()) == 0 &&
                context.fetchCount(FetchDescriptor<CaseRecord>()) == 0 &&
                context.fetchCount(FetchDescriptor<TaskItem>()) == 0 &&
                context.fetchCount(FetchDescriptor<CaseNote>()) == 0 &&
                context.fetchCount(FetchDescriptor<Appointment>()) == 0 &&
                context.fetchCount(FetchDescriptor<LabWorkLog>()) == 0 &&
                context.fetchCount(FetchDescriptor<DoctorContact>()) == 0 &&
                context.fetchCount(FetchDescriptor<DoctorDailyReportLog>()) == 0 &&
                context.fetchCount(FetchDescriptor<OperationalAsset>()) == 0 &&
                !hasOtherLocalRecords()
        } catch {
            return false
        }
    }
}

@MainActor
@Observable
final class FirstRunSetup {
    enum Step: Equatable {
        case address, signIn, verify, settings, cases, ready
    }

    struct Actions {
        var validateAddress: @MainActor (String) throws -> String
        var requestCode: @MainActor () async throws -> WebCDLSyncOIDCDeviceCodeChallenge
        var exchangeCode: @MainActor (WebCDLSyncOIDCDeviceCodeChallenge) async throws -> WebCDLSyncOIDCTokenSession
        var verify: @MainActor (WebCDLSyncOIDCTokenSession, String) async throws -> Void
        var pullSettings: @MainActor () async throws -> Void
        var pullCases: @MainActor () async throws -> Void
    }

    var address: String
    private(set) var step = Step.address
    private(set) var failure: String?
    private(set) var isWorking = false
    private(set) var challenge: WebCDLSyncOIDCDeviceCodeChallenge?
    private var normalizedAddress = ""
    private var session: WebCDLSyncOIDCTokenSession?
    private let actions: Actions

    init(address: String, actions: Actions) {
        self.address = address
        self.actions = actions
    }

    convenience init(settings: WebCDLSyncConnectionSettings, in context: ModelContext) {
        let address = AppUITestConfiguration.usesFirstRunSetup ? "https://clinic.invalid" : settings.backendURL
        self.init(address: address, actions: Actions(
            validateAddress: { try settings.validatedFirstRunAddress($0) },
            requestCode: { try await settings.requestOIDCDeviceCode() },
            exchangeCode: { try await settings.exchangeOIDCDeviceCode($0) },
            verify: { session, address in
                try await settings.verifyFirstRunOIDCSession(session, backendURL: address)
                let startedAt = Date(timeIntervalSince1970: floor(Date().timeIntervalSince1970))
                try? settings.firstRunStateStore().updateClinicState {
                    $0.initialSettingsPending = true
                    $0.initialCasePullStartedAt = startedAt
                }
            },
            pullSettings: {
                let refreshed = await ClinicSettingsSyncService.refresh(
                    client: try settings.firstRunSyncClient(),
                    store: settings.firstRunStateStore(),
                    in: context,
                    at: Date()
                )
                guard refreshed else { throw WebCDLSyncError.invalidResponse }
            },
            pullCases: {
                let workflow = WebCDLSyncPullApplyWorkflow(
                    isEnabled: settings.syncFeatureEnabled,
                    clientId: settings.accountIdentifier,
                    client: try settings.firstRunSyncClient(),
                    stateStore: settings.firstRunStateStore()
                )
                // Keep each run bounded while allowing a large first download to span several runs.
                for _ in 0..<10 {
                    let summary = try await workflow.applyPulledChanges(in: context)
                    guard summary.status == .synced else { throw WebCDLSyncError.invalidResponse }
                    if !summary.pendingSummary.hasIssues {
                        #if DEBUG && targetEnvironment(simulator)
                        if AppUITestConfiguration.usesFirstRunSetup {
                            try await FirstRunSetupUITestBackend.seedReviewIfRequested(settings: settings, in: context)
                        }
                        #endif
                        return
                    }
                    guard summary.pendingSummary.issueCount == summary.pendingSummary.additionalPullPages,
                          summary.pendingSummary.additionalPullPages > 0 else { break }
                }
                throw WebCDLSyncError.invalidResponse
            }
        ))
    }

    var canFinish: Bool {
        !isWorking && (step == .ready ||
            (failure != nil && (step == .settings || step == .cases)))
    }

    func changeAddress() {
        guard (step == .signIn || step == .verify), !isWorking else { return }
        session = nil
        challenge = nil
        failure = nil
        step = .address
    }

    func advance() async {
        guard !isWorking else { return }
        isWorking = true
        failure = nil
        defer { isWorking = false }

        do {
            switch step {
            case .address:
                normalizedAddress = try actions.validateAddress(address)
                // Keep the address screen available if requesting a code fails.
                challenge = try await actions.requestCode()
                step = .signIn
                return
            case .signIn:
                guard let challenge else {
                    self.challenge = try await actions.requestCode()
                    return
                }
                session = try await actions.exchangeCode(challenge)
                self.challenge = nil
                step = .verify
            case .verify, .settings, .cases:
                break
            case .ready:
                return
            }

            if step == .verify, let session {
                try await actions.verify(session, normalizedAddress)
                self.session = nil
                step = .settings
            }
            if step == .settings {
                try await actions.pullSettings()
                step = .cases
            }
            if step == .cases {
                try await actions.pullCases()
                step = .ready
            }
        } catch WebCDLSyncOIDCDeviceCodeAuthError.authorizationExpired {
            resetSignIn(message: "That sign-in expired. Try again to get a new code.")
        } catch WebCDLSyncOIDCDeviceCodeAuthError.authorizationDeclined {
            resetSignIn(message: "Sign-in was canceled. Try again to get a new code.")
        } catch WebCDLSyncOIDCDeviceCodeAuthError.sessionExpiredRequiresSignIn where step == .verify {
            resetSignIn(message: "That sign-in expired. Try again to get a new code.")
        } catch {
            failure = failureMessage(for: error)
        }
    }

    func signInPageDidFinishOpening(accepted: Bool) {
        guard step == .signIn, !isWorking else { return }
        failure = accepted ? nil : "The sign-in page couldn’t open. Try again."
    }

    private func resetSignIn(message: String) {
        session = nil
        challenge = nil
        step = .signIn
        failure = message
    }

    private func failureMessage(for error: Error) -> String {
        switch step {
        case .address:
            if (error as? WebCDLSyncConnectionError) == .invalidBackendURL {
                return "Enter the approved clinic address, starting with https://."
            }
            return "Microsoft sign-in couldn’t start. Check your connection and try again."
        case .signIn:
            return "Microsoft sign-in couldn’t finish. Complete sign-in in your browser and try again."
        case .verify:
            return "The clinic couldn’t confirm your sign-in. Check your connection and try again."
        case .settings:
            return "Clinic settings couldn’t download. You can try again or go to Home."
        case .cases:
            return "Clinic cases couldn’t finish downloading. You can try again or go to Home."
        case .ready:
            return "Setup couldn’t finish. Try again."
        }
    }
}
