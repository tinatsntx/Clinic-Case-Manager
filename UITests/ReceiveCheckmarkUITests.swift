import XCTest

@MainActor
final class ReceiveCheckmarkUITests: XCTestCase {
    func testDoneOnSelectedRowShowsPhotoRequirement() {
        let app = launchApp(duplicate: false)
        defer { app.terminate() }

        let sheet = openSelectedRow(in: app, showsComboNotice: true)
        XCTAssertTrue(sheet.staticTexts["receive.patient.00000000-0000-0000-0004-000000000252"].isHittable)
        submit(in: sheet, app: app)

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Case found (CN990084-01). Add a receive photo, then mark received."].exists)
    }

    func testDoneOnSelectedUniqueRowReceivesItOnce() {
        let app = launchApp(duplicate: false, withPhoto: true)
        defer { app.terminate() }

        let sheet = openSelectedRow(in: app)
        XCTAssertTrue(sheet.staticTexts["receive.patient.00000000-0000-0000-0004-000000000252"].exists)
        submit(in: sheet, app: app)

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Case received and closed. Continue scanning or tap Finish Receiving."].exists)
        alert.buttons["OK"].tap()
        let count = sheet.staticTexts["Received this session: 1"]
        XCTAssertTrue(count.waitForExistence(timeout: 5))

        submit(in: sheet, app: app)
        XCTAssertTrue(count.exists)
        XCTAssertFalse(alert.exists)
        XCTAssertFalse(sheet.buttons["receive.mark.00000000-0000-0000-0004-000000000252"].exists)
    }

    func testTypingDifferentNumberClearsSelectedRowBeforeDone() async {
        let app = launchApp(duplicate: false, withPhoto: true)
        defer { app.terminate() }

        let sheet = openSelectedRow(in: app)
        let selectedPatient = sheet.staticTexts["receive.patient.00000000-0000-0000-0004-000000000252"]
        XCTAssertTrue(selectedPatient.exists)
        let field = sheet.textFields["receive.caseNumber"]
        field.tap()
        await typeCaseNumber("CN999998-01", in: field)
        submit(in: sheet, app: app)

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["CN999998-01 isn't in your case list. Scan again or type the full case number."].exists)
        alert.buttons["OK"].tap()
        XCTAssertFalse(sheet.staticTexts["Received this session: 1"].exists)
        XCTAssertFalse(selectedPatient.exists)
    }

    func testDoneOnDuplicateShowsHittableSiblingActionsUnderLookup() {
        let app = launchApp(duplicate: true, withPhoto: true)
        defer { app.terminate() }

        let sheet = openSelectedRow(in: app)
        submit(in: sheet, app: app)
        assertSharedNumberChoices(in: sheet, app: app)
    }

    func testLookupForSharedNumberKeepsSiblingActionsOnSecondDone() async {
        let app = launchApp(duplicate: true, withPhoto: true)
        defer { app.terminate() }

        openCases(in: app)
        app.buttons["cases.receive"].tap()
        let sheet = receiveSheet(in: app)
        let field = sheet.textFields["receive.caseNumber"]
        field.tap()
        await typeCaseNumber("CN990084-01", in: field)

        submit(in: sheet, app: app)
        assertSharedNumberChoices(in: sheet, app: app)
        submit(in: sheet, app: app)
        assertSharedNumberChoices(in: sheet, app: app)
    }

    func testLookupWithReceivedDuplicateRequiresInlineOpenPatientChoice() async {
        let app = launchApp(duplicate: false, withPhoto: true, receivedDuplicate: true)
        defer { app.terminate() }

        openCases(in: app)
        app.buttons["cases.receive"].tap()
        let sheet = receiveSheet(in: app)
        let field = sheet.textFields["receive.caseNumber"]
        field.tap()
        await typeCaseNumber("CN990084-01", in: field)

        let alert = app.alerts["Receive update"]
        let notice = sheet.staticTexts["receive.chooseRow"]
        let patient = sheet.staticTexts["receive.patient.00000000-0000-0000-0004-000000000252"]
        let mark = sheet.buttons["receive.mark.00000000-0000-0000-0004-000000000252"]
        for _ in 0..<2 {
            submit(in: sheet, app: app)
            XCTAssertTrue(notice.waitForExistence(timeout: 5))
            XCTAssertEqual(notice.label, "Confirm the open case for CN990084-01. Tap Receive + close on the matching patient.")
            let dismissed = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "exists == false"), object: app.keyboards.firstMatch
            )
            XCTAssertEqual(XCTWaiter.wait(for: [dismissed], timeout: 5), .completed)
            XCTAssertEqual(patient.label, "SYNTHETIC, R0252")
            XCTAssertTrue(patient.isHittable)
            XCTAssertTrue(mark.isHittable)
            XCTAssertFalse(alert.exists)
            XCTAssertFalse(sheet.buttons["receive.mark.00000000-0000-0000-0004-000000000255"].exists)
            XCTAssertFalse(sheet.staticTexts["Received this session: 1"].exists)
        }

        mark.tap()
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Case received and closed. Continue scanning or tap Finish Receiving."].exists)
        alert.buttons["OK"].tap()
        XCTAssertTrue(sheet.staticTexts["Received this session: 1"].waitForExistence(timeout: 5))
    }

    func testLookupForDifferentSuffixShowsGenericMultipleMatchNotice() async {
        let app = launchApp(duplicate: true, withPhoto: true)
        defer { app.terminate() }

        openCases(in: app)
        app.buttons["cases.receive"].tap()
        let sheet = receiveSheet(in: app)
        let field = sheet.textFields["receive.caseNumber"]
        field.tap()
        await typeCaseNumber("CN990084-02", in: field)
        submit(in: sheet, app: app)

        let alert = app.alerts["Receive update"]
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        XCTAssertTrue(alert.staticTexts["Multiple open cases matched CN990084-02. Select a row below."].exists)
        XCTAssertFalse(sheet.staticTexts["receive.chooseRow"].exists)
    }

    private func assertSharedNumberChoices(in sheet: XCUIElement, app: XCUIApplication) {
        let notice = sheet.staticTexts["receive.chooseRow"]
        XCTAssertTrue(notice.waitForExistence(timeout: 5))
        XCTAssertEqual(notice.label, "2 open cases share CN990084-01. Tap Receive + close on the correct patient.")
        XCTAssertFalse(app.alerts["Receive update"].exists)
        XCTAssertFalse(sheet.buttons["receive.mark.00000000-0000-0000-0004-000000000254"].exists)
        for (suffix, patient) in [("252", "SYNTHETIC, R0252"), ("253", "SYNTHETIC, R0253")] {
            let id = "00000000-0000-0000-0004-000000000" + suffix
            XCTAssertEqual(sheet.staticTexts["receive.patient." + id].label, patient)
            let mark = sheet.buttons["receive.mark." + id]
            let hittable = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hittable == true"), object: mark)
            XCTAssertEqual(XCTWaiter.wait(for: [hittable], timeout: 5), .completed)
            XCTAssertTrue(mark.isHittable)
            XCTAssertTrue(mark.isEnabled)
        }
    }

    private func launchApp(duplicate: Bool, withPhoto: Bool = false, receivedDuplicate: Bool = false) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests", "--caseproof-populated-ui-tests", "--receive-checkmark-ui-tests"]
        if duplicate { app.launchArguments.append("--receive-checkmark-duplicate-ui-tests") }
        if receivedDuplicate { app.launchArguments.append("--receive-checkmark-received-ui-tests") }
        if withPhoto { app.launchArguments.append("--receive-photo-ui-tests") }
        app.launch()
        return app
    }

    private func openCases(in app: XCUIApplication) {
        let cases = app.tabBars.buttons["Cases"]
        XCTAssertTrue(cases.waitForExistence(timeout: 15))
        cases.tap()
    }

    private func openSelectedRow(in app: XCUIApplication, showsComboNotice: Bool = false) -> XCUIElement {
        openCases(in: app)
        let search = app.textFields["Search cases..."]
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        search.tap()
        // Return dismisses the keyboard, which otherwise covers the row.
        search.typeText("CN990084-01\n")

        let row = app.descendants(matching: .any)["cases.row.00000000-0000-0000-0004-000000000252"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.swipeRight()
        let receive = app.buttons["Receive + close"]
        XCTAssertTrue(receive.waitForExistence(timeout: 5))
        receive.tap()

        if showsComboNotice {
            let alert = app.alerts["Cases"]
            if alert.waitForExistence(timeout: 2) { alert.buttons["OK"].tap() }
        }
        return receiveSheet(in: app)
    }

    private func receiveSheet(in app: XCUIApplication) -> XCUIElement {
        let sheet = app.descendants(matching: .any).matching(identifier: "receive.sheet")
            .containing(.textField, identifier: "receive.caseNumber").firstMatch
        XCTAssertTrue(sheet.waitForExistence(timeout: 5))
        return sheet
    }

    private func typeCaseNumber(_ number: String, in field: XCUIElement) async {
        // Slow input enough to exercise typed lookup through the scan burst detector.
        for character in number {
            field.typeText(String(character))
            try? await Task.sleep(for: .milliseconds(60))
        }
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
