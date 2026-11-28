import XCTest

@MainActor
final class FirstRunSetupUITests: XCTestCase {
    func testStaffCompletesSetupAndSeesPulledCase() {
        let app = launch()
        defer { app.terminate() }

        completeSignIn(in: app)
        XCTAssertTrue(app.staticTexts["firstRun.ready"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.textFields["Backend API URL"].exists)
        app.buttons["Go to Home"].tap()
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 10))

        let doctors = app.descendants(matching: .any)["dashboard.quick.doctors"].firstMatch
        let agent = app.buttons["dashboard.quick.agent"]
        for _ in 0..<6 where !doctors.isHittable { app.swipeUp() }
        XCTAssertTrue(doctors.isHittable)
        XCTAssertFalse(agent.exists)
        XCTAssertFalse(app.buttons["home.initialSyncNeedsAttention"].exists)

        app.tabBars.buttons["Cases"].tap()
        XCTAssertTrue(app.navigationBars["Cases"].waitForExistence(timeout: 10))
        let row = app.descendants(matching: .any)["cases.row.00000000-0000-4000-8000-000000000011"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
    }

    func testStaffCanContinueAfterCasePullFails() {
        let app = launch(additionalArguments: ["--first-run-setup-case-failure"])
        defer { app.terminate() }

        completeSignIn(in: app)
        let retry = app.buttons["Try again"]
        XCTAssertTrue(retry.waitForExistence(timeout: 10))
        retry.tap()
        XCTAssertTrue(app.buttons["Go to Home"].waitForExistence(timeout: 10))
        app.buttons["Go to Home"].tap()

        let attention = app.buttons["home.initialSyncNeedsAttention"]
        XCTAssertTrue(attention.waitForExistence(timeout: 10))
        attention.tap()
        XCTAssertTrue(app.navigationBars["Web Sync"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Automatic sync is on while the app is open."].exists)
        XCTAssertFalse(app.textFields["Backend API URL"].exists)
        XCTAssertFalse(app.switches["Foreground Auto-Sync"].exists)
    }

    func testHomeShowsRecordReviewUntilClinicCopyIsAccepted() {
        let app = launch(additionalArguments: ["--first-run-device-record-review"])
        defer { app.terminate() }

        completeSignIn(in: app)
        XCTAssertTrue(app.buttons["Go to Home"].waitForExistence(timeout: 10))
        app.buttons["Go to Home"].tap()
        let banner = app.buttons["home.deviceRecordReview"]
        XCTAssertTrue(banner.waitForExistence(timeout: 10))
        XCTAssertEqual(banner.label, "1 records need review")
        banner.tap()

        XCTAssertTrue(app.navigationBars["Needs review"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["status"].exists)
        let clinicCopy = app.buttons["deviceRecordReview.taskItem.useClinicCopy"]
        XCTAssertTrue(clinicCopy.exists)
        clinicCopy.tap()
        let confirm = app.buttons.matching(NSPredicate(
            format: "label == %@ AND identifier != %@", "Use clinic copy", "deviceRecordReview.taskItem.useClinicCopy"
        )).firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()

        XCTAssertTrue(app.staticTexts["No records need review."].waitForExistence(timeout: 10))
        app.navigationBars.buttons["Home"].tap()
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 5))
        XCTAssertFalse(banner.exists)
    }

    func testLocalOnlyChoiceOpensHome() {
        let app = launch()
        defer { app.terminate() }
        let localOnly = app.buttons["Use this phone without a clinic connection"]
        XCTAssertTrue(localOnly.waitForExistence(timeout: 10))
        localOnly.tap()
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 10))
    }

    private func launch(additionalArguments: [String] = []) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests", "--first-run-setup-ui-tests"] + additionalArguments
        app.launch()
        return app
    }

    private func completeSignIn(in app: XCUIApplication) {
        let address = app.textFields["firstRun.address"]
        XCTAssertTrue(address.waitForExistence(timeout: 10))
        XCTAssertEqual(address.value as? String, "https://clinic.invalid")
        app.buttons["Get sign-in code"].tap()
        XCTAssertTrue(app.staticTexts["firstRun.code"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.textFields["Session token"].exists)
        app.buttons["Complete sign-in"].tap()
    }
}
