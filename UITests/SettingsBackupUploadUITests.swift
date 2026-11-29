import XCTest

@MainActor
final class SettingsBackupUploadUITests: XCTestCase {
    func testLocalOnlyPhoneCanOpenOneTimeBackupUploadFromHome() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests"]
        app.launch()
        defer { app.terminate() }

        let home = app.tabBars.buttons["Home"]
        guard home.waitForExistence(timeout: 20) else {
            XCTFail("Home did not open")
            return
        }
        home.tap()

        let settingsLink = app.buttons["dashboard.metric.equipment"]
        for _ in 0..<4 where !settingsLink.isHittable { app.swipeUp() }
        XCTAssertTrue(settingsLink.isHittable)
        settingsLink.tap()

        let storage = app.descendants(matching: .any)["settings.storageBackup"].firstMatch
        XCTAssertTrue(storage.waitForExistence(timeout: 10))
        for _ in 0..<4 where !storage.isHittable { app.swipeUp() }
        XCTAssertTrue(storage.isHittable)
        storage.tap()

        let create = app.buttons["Create backup and choose destination"]
        for _ in 0..<6 where !create.isHittable { app.swipeUp() }
        XCTAssertTrue(create.isHittable)
        create.tap()
        let passphrase = app.alerts["Encrypt backup"]
        XCTAssertTrue(passphrase.waitForExistence(timeout: 5))
        XCTAssertTrue(passphrase.secureTextFields["Clinic backup passphrase"].exists)
        XCTAssertTrue(passphrase.secureTextFields["Confirm passphrase"].exists)
        passphrase.buttons["Cancel"].tap()
        XCTAssertFalse(passphrase.exists)

        let upload = app.buttons["One-time backup upload (not live sync)"]
        for _ in 0..<6 where !upload.isHittable { app.swipeUp() }
        XCTAssertTrue(upload.isHittable)
        upload.tap()
        XCTAssertTrue(app.navigationBars["One-Time Upload"].waitForExistence(timeout: 5))
    }
}
