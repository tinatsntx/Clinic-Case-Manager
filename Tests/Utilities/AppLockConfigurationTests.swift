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
