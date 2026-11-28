import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

@MainActor
final class FirstRunSetupTests: XCTestCase {
    func testFreshStoreShowsSetupUnlessCompletedOrConnected() throws {
        let store = try makeContainer()
        let suite = "FirstRunSetupTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        func shouldShow(hasConnection: Bool = false) -> Bool {
            FirstRunSetupGate.shouldShow(
                in: store.mainContext,
                hasConnection: hasConnection,
                defaults: defaults,
                hasOtherLocalRecords: { false }
            )
        }

        XCTAssertTrue(shouldShow())
        XCTAssertFalse(shouldShow(hasConnection: true))
        defaults.set(true, forKey: FirstRunSetupGate.completionKey)
        XCTAssertFalse(shouldShow())
        defaults.removeObject(forKey: FirstRunSetupGate.completionKey)
        defaults.set(Date(), forKey: FirstRunSetupGate.startupMaintenanceKey)
        XCTAssertFalse(shouldShow(), "A previously used empty store lands on Home.")
    }

    func testExistingCaseOrOtherRecordPreventsSetup() throws {
        let suite = "FirstRunSetupTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        let caseStore = try makeContainer()
        caseStore.mainContext.insert(CDLCaseLog(
            direction: "Outgoing", status: "intake", provider: "Synthetic Provider",
            patientId: "SYNTHETIC, S0001", caseType: "Crown"
        ))
        try caseStore.mainContext.save()
        XCTAssertFalse(FirstRunSetupGate.shouldShow(
            in: caseStore.mainContext, hasConnection: false, defaults: defaults, hasOtherLocalRecords: { false }
        ))

        let contactStore = try makeContainer()
        contactStore.mainContext.insert(DoctorContact(name: "Dr Synthetic", emailTo: ""))
        try contactStore.mainContext.save()
        XCTAssertFalse(FirstRunSetupGate.shouldShow(
            in: contactStore.mainContext, hasConnection: false, defaults: defaults, hasOtherLocalRecords: { false }
        ))
    }

    func testUncertainStoreDoesNotShowSetup() throws {
        let store = try makeContainer()
        let suite = "FirstRunSetupTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        XCTAssertFalse(FirstRunSetupGate.shouldShow(
            in: store.mainContext, hasConnection: false, defaults: defaults,
            hasOtherLocalRecords: { throw URLError(.cannotOpenFile) }
        ))
    }

    func testSuccessfulStepOrder() async {
        let fake = SetupFake()
        let setup = fake.makeSetup()
        await setup.advance()
        XCTAssertEqual(setup.step, .signIn)
        XCTAssertEqual(setup.challenge?.userCode, "TEST-CODE")
        XCTAssertFalse(setup.canFinish)

        await setup.advance()
        XCTAssertEqual(fake.calls, ["address", "code", "exchange", "verify", "settings", "cases"])
        XCTAssertEqual(setup.step, .ready)
        XCTAssertTrue(setup.canFinish)
        XCTAssertNil(setup.failure)
    }

    func testAddressAndCodeFailuresKeepInputAndAllowRetry() async {
        let fake = SetupFake()
        let setup = fake.makeSetup()
        fake.addressRejected = true
        await setup.advance()
        XCTAssertEqual(setup.step, .address)
        XCTAssertEqual(setup.address, "https://clinic.invalid")
        XCTAssertNotNil(setup.failure)
        XCTAssertEqual(fake.calls, ["address"])

        fake.addressRejected = false
        fake.codeUnavailable = true
        await setup.advance()
        XCTAssertEqual(setup.step, .address)
        XCTAssertNotNil(setup.failure)

        fake.codeUnavailable = false
        await setup.advance()
        XCTAssertEqual(setup.step, .signIn)
        XCTAssertNil(setup.failure)
    }

    func testExpiredChallengeCanBeReplaced() async {
        let fake = SetupFake()
        let setup = fake.makeSetup()
        await setup.advance()
        fake.codeExpired = true
        await setup.advance()
        XCTAssertEqual(setup.step, .signIn)
        XCTAssertNil(setup.challenge)
        XCTAssertNotNil(setup.failure)
        XCTAssertFalse(setup.canFinish)

        fake.codeExpired = false
        await setup.advance()
        XCTAssertEqual(setup.challenge?.userCode, "TEST-CODE")
        XCTAssertEqual(setup.address, "https://clinic.invalid")
        await setup.advance()
        XCTAssertEqual(setup.step, .ready)
    }

    func testRetriesResumeAtFailedStepWithoutRepeatingSignIn() async {
        let fake = SetupFake()
        fake.verificationUnavailable = true
        let setup = fake.makeSetup()
        await setup.advance()
        await setup.advance()
        XCTAssertEqual(setup.step, .verify)
        XCTAssertNotNil(setup.failure)
        XCTAssertFalse(setup.canFinish)

        fake.verificationUnavailable = false
        fake.settingsUnavailable = true
        await setup.advance()
        XCTAssertEqual(setup.step, .settings)
        XCTAssertNotNil(setup.failure)
        XCTAssertTrue(setup.canFinish)

        fake.settingsUnavailable = false
        fake.casesUnavailable = true
        await setup.advance()
        XCTAssertEqual(setup.step, .cases)
        XCTAssertNotNil(setup.failure)
        XCTAssertTrue(setup.canFinish)

        fake.casesUnavailable = false
        await setup.advance()
        XCTAssertEqual(setup.step, .ready)
        XCTAssertTrue(setup.canFinish)
        XCTAssertEqual(fake.calls, [
            "address", "code", "exchange", "verify", "verify", "settings", "settings", "cases", "cases"
        ])
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self, CaseRecord.self, TaskItem.self, CaseNote.self, Appointment.self,
            CDLCaseLog.self, LabWorkLog.self, DoctorContact.self, DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }

    @MainActor
    private final class SetupFake {
        var calls: [String] = []
        var addressRejected = false
        var codeUnavailable = false
        var codeExpired = false
        var verificationUnavailable = false
        var settingsUnavailable = false
        var casesUnavailable = false

        func makeSetup() -> FirstRunSetup {
            FirstRunSetup(address: "https://clinic.invalid", actions: .init(
                validateAddress: { address in
                    self.calls.append("address")
                    if self.addressRejected { throw WebCDLSyncConnectionError.invalidBackendURL }
                    return address
                },
                requestCode: {
                    self.calls.append("code")
                    if self.codeUnavailable { throw URLError(.notConnectedToInternet) }
                    let url = try XCTUnwrap(URL(string: "https://signin.invalid"))
                    return .init(
                        userCode: "TEST-CODE", deviceCode: "synthetic-device-code", verificationURL: url,
                        expiresAt: Date().addingTimeInterval(60), interval: 1, message: nil
                    )
                },
                exchangeCode: { challenge in
                    self.calls.append("exchange")
                    XCTAssertEqual(challenge.userCode, "TEST-CODE")
                    if self.codeExpired { throw WebCDLSyncOIDCDeviceCodeAuthError.authorizationExpired }
                    return .init(
                        accessToken: "synthetic-access", refreshToken: nil,
                        expiresAt: Date().addingTimeInterval(3600), tokenType: "Bearer", scope: nil
                    )
                },
                verify: { session, address in
                    self.calls.append("verify")
                    XCTAssertEqual(session.accessToken, "synthetic-access")
                    XCTAssertEqual(address, "https://clinic.invalid")
                    if self.verificationUnavailable { throw URLError(.notConnectedToInternet) }
                },
                pullSettings: {
                    self.calls.append("settings")
                    if self.settingsUnavailable { throw URLError(.notConnectedToInternet) }
                },
                pullCases: {
                    self.calls.append("cases")
                    if self.casesUnavailable { throw URLError(.notConnectedToInternet) }
                }
            ))
        }
    }
}
