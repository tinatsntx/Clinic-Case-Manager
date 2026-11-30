import XCTest

@MainActor
final class StoreRecoveryUITests: XCTestCase {
    func testLaunchShowsRecoveryAndCopyableSupportCode() {
        let app = launch()
        defer { app.terminate() }

        let code = app.staticTexts["storeRecovery.supportCode"]
        XCTAssertTrue(code.waitForExistence(timeout: 10))
        XCTAssertTrue(code.label.hasPrefix("STORE-"))
        XCTAssertTrue(app.staticTexts[
            "Clinic Case Manager could not open the records on this phone. Nothing has been deleted."
        ].exists)
        XCTAssertFalse(app.buttons["Restore from backup"].exists)
        XCTAssertFalse(app.tabBars.buttons["Home"].exists)

        app.buttons["Copy support code"].tap()
        XCTAssertTrue(app.buttons["Support code copied"].exists)
    }

    func testTryAgainOpensHomeAfterFailureClears() {
        let app = launch()
        defer { app.terminate() }

        let retry = app.buttons["Try again"]
        XCTAssertTrue(retry.waitForExistence(timeout: 10))
        retry.tap()
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["storeRecovery.supportCode"].exists)
    }

    func testUnavailableFilesFolderShowsStaffRefusalWithoutOfferingStaffMove() {
        let app = launch(additionalArguments: ["--store-recovery-ui-test-unavailable-files"])
        defer { app.terminate() }

        let refusal = app.staticTexts["The photo folder in Files is not available. Ask an admin to continue recovery."]
        XCTAssertTrue(refusal.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Set aside and start fresh"].exists)
        XCTAssertTrue(app.buttons["Try again"].exists)
    }

    func testRestoreAuthenticatesEncryptedBackupBeforeOpeningApp() {
        let app = launch(additionalArguments: ["--store-recovery-ui-test-backup"])
        defer { app.terminate() }

        let move = app.buttons["Set aside and start fresh"]
        XCTAssertTrue(move.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Restore from backup"].exists)
        move.tap()

        let restoreBackup = app.buttons["Restore from backup"]
        XCTAssertTrue(restoreBackup.waitForExistence(timeout: 10))
        // Files is bypassed. The app still decrypts and restores the encrypted fixture.
        restoreBackup.tap()
        let passphrase = app.secureTextFields["Backup passphrase"]
        XCTAssertTrue(passphrase.waitForExistence(timeout: 10))
        passphrase.tap()
        passphrase.typeText("Fictional wrong phrase")
        app.buttons["Restore"].tap()

        let error = app.staticTexts["storeRecovery.backupError"]
        XCTAssertTrue(error.waitForExistence(timeout: 10))
        XCTAssertTrue(error.label.contains("incorrect or the backup is damaged"))
        XCTAssertFalse(app.tabBars.buttons["Home"].exists)

        passphrase.tap()
        passphrase.typeText("Fictional recovery phrase")
        app.buttons["Restore"].tap()
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 10))
        let patients = app.buttons["dashboard.metric.patients"]
        for _ in 0..<10 where !patients.isHittable { app.swipeUp() }
        XCTAssertTrue(patients.waitForExistence(timeout: 5))
        XCTAssertTrue(patients.isHittable)
        patients.tap()

        XCTAssertTrue(app.navigationBars["Patients"].waitForExistence(timeout: 10))
        let patient = app.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@", "RECOVERY F 0001")
        ).firstMatch
        for _ in 0..<3 where !patient.exists { app.swipeUp() }
        XCTAssertTrue(patient.waitForExistence(timeout: 5))

        app.tabBars.buttons["Home"].tap()
        openStorageSettings(in: app)
        let cleanup = app.buttons["Delete completed sets"]
        for _ in 0..<10 where !cleanup.isHittable { app.swipeUp() }
        XCTAssertTrue(cleanup.isHittable)
        cleanup.tap()
        let confirm = app.alerts["Delete completed sets?"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        // XCUITest rejects string identifiers longer than 128 characters; match the label instead.
        let message = "Permanently delete 1 restored and 0 abandoned sets? 0 sets will be kept. Sets that protect photos or have an unverified photo folder are kept."
        XCTAssertTrue(confirm.staticTexts.matching(NSPredicate(format: "label == %@", message)).firstMatch.exists)
        confirm.buttons["Cancel"].tap()
        XCTAssertTrue(cleanup.isHittable)
        cleanup.tap()
        confirm.buttons["Delete sets"].tap()
        let closed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: confirm)
        XCTAssertEqual(XCTWaiter.wait(for: [closed], timeout: 5), .completed)
        let count = app.descendants(matching: .any)["settings.retainedStoreCount"].firstMatch
        let empty = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND value BEGINSWITH %@", "0 · "), object: count)
        XCTAssertEqual(XCTWaiter.wait(for: [empty], timeout: 5), .completed)
        XCTAssertFalse(cleanup.exists)
    }

    func testUnreadableInventoryShowsUnavailableSavedSetCount() {
        let app = launch(additionalArguments: ["--store-recovery-ui-test-unreadable-inventory"])
        defer { app.terminate() }
        let retry = app.buttons["Try again"]
        XCTAssertTrue(retry.waitForExistence(timeout: 10))
        retry.tap()
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 10))
        openStorageSettings(in: app)
        let count = app.descendants(matching: .any)["settings.retainedStoreCount"].firstMatch
        for _ in 0..<10 where !count.isHittable { app.swipeUp() }
        XCTAssertTrue(count.waitForExistence(timeout: 5))
        XCTAssertEqual(count.value as? String, "Unavailable")
        XCTAssertTrue(app.staticTexts["The set-aside stores could not be checked."].exists)
        XCTAssertFalse(app.buttons["Delete completed sets"].exists)
    }

    private func openStorageSettings(in app: XCUIApplication) {
        let settings = app.buttons["dashboard.metric.equipment"]
        for _ in 0..<8 where !settings.isHittable { app.swipeUp() }
        XCTAssertTrue(settings.isHittable)
        settings.tap()
        let storage = app.descendants(matching: .any)["settings.storageBackup"].firstMatch
        for _ in 0..<6 where !storage.isHittable { app.swipeUp() }
        XCTAssertTrue(storage.isHittable)
        storage.tap()
    }

    private func launch(additionalArguments: [String] = []) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--store-recovery-ui-tests"] + additionalArguments
        app.launch()
        return app
    }
}
