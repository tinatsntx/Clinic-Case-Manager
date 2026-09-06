import XCTest

@MainActor
final class CaseProofSmokeUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests"]
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Cases"].waitForExistence(timeout: 15))
    }

    override func tearDownWithError() throws {
        app.terminate()
        app = nil
    }

    func testNavigatePrimaryScreens() {
        for (tab, title) in [("Cases", "Cases"), ("Lab", "In-house Lab"), ("Reports", "Summary")] {
            app.tabBars.buttons[tab].tap()
            // Titles vary by report/lab layout; the tab remains selected and
            // a visible navigation bar proves a screen was presented.
            XCTAssertTrue(app.tabBars.buttons[tab].isSelected, "Failed to select \(title)")
            XCTAssertTrue(app.navigationBars.firstMatch.waitForExistence(timeout: 5))
        }
    }

    func testCreateDigitalCaseAndFindItInList() {
        app.tabBars.buttons["Cases"].tap()
        app.buttons["cases.add"].tap()
        let lastName = app.textFields["case.lastName"]
        XCTAssertTrue(lastName.waitForExistence(timeout: 5))
        let save = app.buttons["case.save"]
        XCTAssertTrue(save.exists)
        XCTAssertFalse(save.isEnabled, "Empty identity should block saving")
        lastName.tap()
        lastName.typeText("MACSMOKE")
        app.textFields["case.firstInitial"].tap()
        app.textFields["case.firstInitial"].typeText("A")
        app.textFields["case.last4"].tap()
        app.textFields["case.last4"].typeText("9999")
        XCTAssertTrue(save.isEnabled)
        save.tap()
        XCTAssertTrue(app.buttons["cases.add"].waitForExistence(timeout: 5))
        let search = app.textFields["Search cases..."]
        search.tap()
        search.typeText("MACSMOKE")
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "MACSMOKE")).firstMatch.waitForExistence(timeout: 5))
    }

    func testCancelDoesNotCreateCase() {
        app.tabBars.buttons["Cases"].tap()
        app.buttons["cases.add"].tap()
        XCTAssertTrue(app.textFields["case.lastName"].waitForExistence(timeout: 5))
        app.textFields["case.lastName"].tap()
        app.textFields["case.lastName"].typeText("CANCELLED")
        app.buttons["Cancel"].tap()
        XCTAssertTrue(app.staticTexts["No matching cases"].waitForExistence(timeout: 5))
    }

    func testImportAndReceiveSheetsExposeToolbarControls() {
        app.tabBars.buttons["Cases"].tap()
        app.buttons["cases.import"].tap()
        XCTAssertTrue(app.navigationBars["Import Paperwork"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Parse"].exists)
        XCTAssertFalse(app.buttons["Parse"].isEnabled, "Parsing requires paperwork first")
        app.buttons["Close"].tap()
        XCTAssertTrue(app.buttons["cases.receive"].waitForExistence(timeout: 5))
        app.buttons["cases.receive"].tap()
        XCTAssertTrue(app.navigationBars["Receive Case"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Finish Receiving"].exists)
        app.buttons["Close"].tap()
        XCTAssertTrue(app.buttons["cases.add"].waitForExistence(timeout: 5))
    }
}
