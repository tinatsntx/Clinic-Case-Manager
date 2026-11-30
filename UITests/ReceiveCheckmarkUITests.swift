import XCTest

@MainActor
final class ReceiveCheckmarkUITests: XCTestCase {
    func testDoneOnSelectedRowShowsPhotoRequirement() {
        let app = launchApp(duplicate: false)
        defer { app.terminate() }

        let sheet = openReceiveSheet(in: app)
        XCTAssertTrue(sheet.staticTexts["receive.patient.00000000-0000-0000-0004-000000000252"].isHittable)
        submit(in: sheet, app: app)

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Case found (CN990084-01). Add a receive photo, then mark received."].exists)
    }

    func testDoneOnDuplicateShowsBothPatientChoicesUnderLookup() {
        let app = launchApp(duplicate: true)
        defer { app.terminate() }

        let sheet = openReceiveSheet(in: app)
        submit(in: sheet, app: app)

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Multiple open cases share CN990084-01. Tap Receive + close on the correct patient below."].exists)
        alert.buttons["OK"].tap()
        for (suffix, patient) in [("252", "SYNTHETIC, R0252"), ("253", "SYNTHETIC, R0253")] {
            let id = "00000000-0000-0000-0004-000000000" + suffix
            let patientLabel = sheet.staticTexts["receive.patient." + id]
            XCTAssertTrue(patientLabel.isHittable)
            XCTAssertEqual(patientLabel.label, patient)
            let mark = sheet.buttons["receive.mark." + id]
            XCTAssertTrue(mark.exists)
            XCTAssertFalse(mark.isEnabled, "A row-specific Receive still requires a photo")
        }
    }

    private func launchApp(duplicate: Bool) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests", "--caseproof-populated-ui-tests", "--receive-checkmark-ui-tests"]
        if duplicate { app.launchArguments.append("--receive-checkmark-duplicate-ui-tests") }
        app.launch()
        return app
    }

    private func openReceiveSheet(in app: XCUIApplication) -> XCUIElement {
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
        let sheet = app.descendants(matching: .any).matching(identifier: "receive.sheet")
            .containing(.textField, identifier: "receive.caseNumber").firstMatch
        XCTAssertTrue(sheet.waitForExistence(timeout: 5))
        return sheet
    }

    private func submit(in sheet: XCUIElement, app: XCUIApplication) {
        let field = sheet.textFields["receive.caseNumber"]
        XCTAssertTrue(field.isHittable)
        field.tap()
        let done = app.keyboards.buttons["Done"]
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()
    }
}
