import Foundation
import LocalAuthentication
import SwiftUI
import XCTest
@testable import ClinicCaseManagerAgent

final class AppLockConfigurationTests: XCTestCase {
    func testFreshInstallRequiresAppLock() throws {
        let suiteName = "AppLockConfigurationTests.\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        AppLockConfiguration.enforceLegacyPreference(in: defaults)

        XCTAssertNil(defaults.object(forKey: "appLockEnabled"))
        XCTAssertTrue(AppLockConfiguration.isRequired)
    }

    func testLegacyOffAndMalformedValuesResolveToOn() throws {
        let suiteName = "AppLockConfigurationTests.\(UUID())"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let oldValues: [Any] = [false, "old-invalid-value", Data([0xff])]

        for value in oldValues {
            defaults.set(value, forKey: "appLockEnabled")
            AppLockConfiguration.enforceLegacyPreference(in: defaults)
            XCTAssertTrue(defaults.bool(forKey: "appLockEnabled"))
            XCTAssertTrue(AppLockConfiguration.isRequired)
        }
    }

    func testInactiveShieldsAnUnlockedSceneUntilItReturnsToActive() {
        var state = AppLockState()
        state.transition(to: .active)
        XCTAssertTrue(state.takeAutomaticAttempt())
        state.completeAuthentication(succeeded: true)

        state.transition(to: .inactive)
        XCTAssertTrue(state.showsPrivacyShield)
        XCTAssertTrue(state.isUnlocked)
        XCTAssertFalse(state.canAuthenticate)

        state.transition(to: .active)
        XCTAssertFalse(state.showsPrivacyShield)
        XCTAssertTrue(state.isUnlocked)
        XCTAssertFalse(state.takeAutomaticAttempt())
    }

    func testFirstBackgroundRelocksAndAllowsOneAttemptOnReturn() {
        var state = AppLockState()
        XCTAssertFalse(state.isUnlocked)
        state.transition(to: .active)
        state.completeAuthentication(succeeded: true)

        state.transition(to: .background)
        state.completeAuthentication(succeeded: true)
        XCTAssertFalse(state.isUnlocked)
        XCTAssertTrue(state.showsPrivacyShield)
        XCTAssertFalse(state.takeAutomaticAttempt())

        state.transition(to: .active)
        XCTAssertTrue(state.canAuthenticate)
        XCTAssertTrue(state.takeAutomaticAttempt())
        XCTAssertFalse(state.takeAutomaticAttempt())
    }

    func testDuplicateActivationKeepsTheSceneLockedUntilAuthenticationCompletes() {
        var state = AppLockState()
        state.transition(to: .active)
        XCTAssertTrue(state.takeAutomaticAttempt())
        state.completeAuthentication(succeeded: true)

        state.transition(to: .inactive)
        state.transition(to: .background)
        state.transition(to: .active)
        XCTAssertTrue(state.takeAutomaticAttempt())

        state.transition(to: .active)
        XCTAssertFalse(state.isUnlocked)
        XCTAssertTrue(state.canAuthenticate)
        XCTAssertFalse(state.takeAutomaticAttempt())
        state.completeAuthentication(succeeded: true)
        XCTAssertTrue(state.isUnlocked)
    }

    func testAuthenticationInterruptionDoesNotScheduleAnotherAttempt() {
        var state = AppLockState()
        state.transition(to: .active)
        XCTAssertTrue(state.takeAutomaticAttempt())

        state.transition(to: .inactive)
        XCTAssertTrue(state.showsPrivacyShield)
        state.transition(to: .active)
        XCTAssertFalse(state.isUnlocked)
        XCTAssertTrue(state.canAuthenticate)
        XCTAssertFalse(state.takeAutomaticAttempt())
    }

    @MainActor
    func testNoDevicePasscodeProvidesSettingsInstructions() {
        let error = NSError(domain: LAError.errorDomain, code: LAError.Code.passcodeNotSet.rawValue)
        XCTAssertEqual(
            AppLockView.authenticationMessage(for: error),
            "Set a passcode in Settings > Face ID & Passcode, then return to Clinic Case Manager."
        )
    }

    @MainActor
    func testSettingsBindingCannotDisableRequiredLock() {
        let binding = AppLockSettingsView.requirementBinding
        XCTAssertTrue(binding.wrappedValue)
        binding.wrappedValue = false
        XCTAssertTrue(binding.wrappedValue)
        XCTAssertTrue(AppLockConfiguration.isRequired)
    }
}
