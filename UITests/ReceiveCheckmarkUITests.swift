import XCTest

@MainActor
final class ReceiveCheckmarkUITests: XCTestCase {
    func testDoneOnSelectedRowShowsPhotoRequirement() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests", "--caseproof-populated-ui-tests", "--receive-checkmark-ui-tests"]
        app.launch()
        defer { app.terminate() }

        let cases = app.tabBars.buttons["Cases"]
        XCTAssertTrue(cases.waitForExistence(timeout: 15))
        cases.tap()
        let search = app.textFields["Search cases..."]
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        search.typeText("CN990084-01")

        let row = app.descendants(matching: .any)["cases.row.00000000-0000-0000-0004-000000000252"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.swipeRight()
        let receive = app.buttons["Receive + close"]
        XCTAssertTrue(receive.waitForExistence(timeout: 5))
        receive.tap()

        // The combo swipe routes to the explicitly selected row in Receive.
        let comboNotice = app.alerts["Cases"]
        if comboNotice.waitForExistence(timeout: 2) { comboNotice.buttons["OK"].tap() }
        XCTAssertTrue(app.navigationBars["Receive Case"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["SYNTHETIC, R0252"].isHittable)
        let field = app.textFields["receive.caseNumber"]
        XCTAssertTrue(field.isHittable)
        field.tap()
        let done = app.keyboards.buttons["Done"]
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Case found (CN990084-01). Add a receive photo, then mark received."].exists)
    }
}
