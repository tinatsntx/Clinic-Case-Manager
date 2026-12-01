import XCTest

@MainActor
final class DoctorActivitySettingsUITests: XCTestCase {
    private let withHistory = "Dr Aster Quill"
    private let withoutHistory = "Dr Soren Flint"

    func testMarkInactiveMovesContactAndKeepsOneRowAfterReopeningSettings() {
        let app = launch()
        defer { app.terminate() }
        let toggle = app.switches["settings.doctor.active.\(withHistory)"]
        reveal(toggle, in: app)
        XCTAssertEqual(toggle.value as? String, "1")
        toggle.tap()
        confirmInactivation(in: app)

        expandInactiveGroup(in: app)
        reveal(toggle, in: app)
        XCTAssertEqual(toggle.value as? String, "0")
        reopenDoctorSettings(in: app)
        if !toggle.exists { expandInactiveGroup(in: app) }
        reveal(toggle, in: app)
        XCTAssertEqual(toggle.value as? String, "0")
        XCTAssertEqual(app.switches.matching(identifier: "settings.doctor.active.\(withHistory)").count, 1)
    }

    func testHistoryDeleteOffersInactivationAndNoHistoryContactStaysGoneAfterReopeningSettings() {
        let app = launch()
        defer { app.terminate() }
        let historyDelete = app.buttons["settings.doctor.delete.\(withHistory)"]
        reveal(historyDelete, in: app)
        historyDelete.tap()
        confirmInactivation(in: app)

        let noHistoryDelete = app.buttons["settings.doctor.delete.\(withoutHistory)"]
        reveal(noHistoryDelete, in: app)
        noHistoryDelete.tap()
        let deleted = app.staticTexts["Doctor contact deleted."]
        reveal(deleted, in: app)
        reopenDoctorSettings(in: app)
        let retainedToggle = app.switches["settings.doctor.active.\(withHistory)"]
        if !retainedToggle.exists { expandInactiveGroup(in: app) }
        reveal(retainedToggle, in: app)
        XCTAssertEqual(retainedToggle.value as? String, "0")
        let search = app.textFields["settings.doctor.search"]
        reveal(search, in: app)
        search.tap()
        search.typeText(withoutHistory)
        XCTAssertTrue(app.staticTexts["No doctor contacts match your search."].waitForExistence(timeout: 5))
        XCTAssertFalse(noHistoryDelete.exists)
    }

    private func confirmInactivation(in app: XCUIApplication) {
        // The action can be presented in a sheet, alert, or popover.
        let action = app.buttons.matching(NSPredicate(format: "label == %@", "Mark Inactive")).firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 5))
        action.tap()
    }

    private func launch() -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests", "--doctor-activity-ui-tests"]
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Home"].waitForExistence(timeout: 20))
        reveal(app.buttons["dashboard.metric.equipment"], in: app)
        app.buttons["dashboard.metric.equipment"].tap()
        openDoctorSettings(in: app)
        return app
    }

    private func reopenDoctorSettings(in app: XCUIApplication) {
        app.navigationBars["Doctors"].buttons.firstMatch.tap()
        openDoctorSettings(in: app)
    }

    private func openDoctorSettings(in app: XCUIApplication) {
        let link = app.descendants(matching: .any)["settings.doctors"].firstMatch
        reveal(link, in: app)
        link.tap()
        XCTAssertTrue(app.navigationBars["Doctors"].waitForExistence(timeout: 5))
    }

    private func expandInactiveGroup(in app: XCUIApplication) {
        let group = app.descendants(matching: .any)["settings.doctor.inactiveGroup"].firstMatch
        reveal(group, in: app)
        XCTAssertTrue(group.label.contains("Inactive doctors (1)") || app.staticTexts["Inactive doctors (1)"].exists)
        group.tap()
    }

    private func reveal(_ element: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        for _ in 0..<6 where !element.isHittable { app.swipeUp() }
        for _ in 0..<6 where !element.isHittable { app.swipeDown() }
        XCTAssertTrue(element.isHittable, "Could not reach \(element)", file: file, line: line)
    }
}
