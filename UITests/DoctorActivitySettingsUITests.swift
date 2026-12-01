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
        flip(toggle, in: app)
        confirmInactivation(in: app)

        assertSingleInactiveRow(for: withHistory, in: app)
        reopenDoctorSettings(in: app)
        assertSingleInactiveRow(for: withHistory, in: app)
    }

    func testHistoryDeleteOffersInactivationAndNoHistoryContactStaysGoneAfterReopeningSettings() {
        let app = launch()
        defer { app.terminate() }
        let historyDelete = app.buttons["settings.doctor.delete.\(withHistory)"]
        reveal(historyDelete, in: app)
        historyDelete.tap()
        // A doctor with case history cannot be deleted: the only offered action is Mark Inactive.
        confirmInactivation(in: app, expectingOnlyMarkInactive: true)

        let noHistoryDelete = app.buttons["settings.doctor.delete.\(withoutHistory)"]
        reveal(noHistoryDelete, in: app)
        noHistoryDelete.tap()
        let deleted = app.staticTexts["Doctor contact deleted."]
        reveal(deleted, in: app)
        reopenDoctorSettings(in: app)
        assertSingleInactiveRow(for: withHistory, in: app)
        let search = app.textFields["settings.doctor.search"]
        reveal(search, in: app)
        search.tap()
        search.typeText(withoutHistory)
        XCTAssertTrue(app.staticTexts["No doctor contacts match your search."].waitForExistence(timeout: 5))
        XCTAssertFalse(noHistoryDelete.exists)
        XCTAssertEqual(doctorRows(named: withoutHistory, in: app).count, 0)
    }

    private func confirmInactivation(in app: XCUIApplication, expectingOnlyMarkInactive: Bool = false) {
        // The action can be presented in a sheet, alert, or popover.
        let action = app.buttons.matching(NSPredicate(format: "label == %@", "Mark Inactive")).firstMatch
        XCTAssertTrue(action.waitForExistence(timeout: 5))
        if expectingOnlyMarkInactive {
            XCTAssertEqual(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Mark Inactive")).count, 1)
        }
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

    /// A SwiftUI `Toggle` in a Form row is exposed as a row-wide Switch whose centre is the
    /// "Active" label; tapping it does not flip the value. Tap the nested switch control instead.
    private func flip(_ toggle: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let control = toggle.switches.firstMatch
        XCTAssertTrue(control.exists, "No switch control inside \(toggle)", file: file, line: line)
        reveal(control, in: app, file: file, line: line)
        control.tap()
    }

    /// Locate rows by name to count them across both contact groups.
    private func doctorRows(named name: String, in app: XCUIApplication) -> XCUIElementQuery {
        app.cells.containing(NSPredicate(
            format: "elementType == %d AND label == %@",
            XCUIElement.ElementType.staticText.rawValue,
            name
        ))
    }

    private func inactiveGroupHeader(in app: XCUIApplication) -> XCUIElement {
        let predicate = NSPredicate(
            format: "identifier == %@ AND label BEGINSWITH %@",
            "settings.doctor.inactiveGroup",
            "Inactive doctors"
        )
        let button = app.buttons.matching(predicate).firstMatch
        if button.exists { return button }
        return app.descendants(matching: .any).matching(predicate).firstMatch
    }

    /// Expands the inactive group only if `name`'s row is not already shown. The expansion state
    /// survives leaving and reopening Doctor settings, so a blind tap could collapse it again.
    private func expandInactiveGroup(showing name: String, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let group = inactiveGroupHeader(in: app)
        reveal(group, in: app, file: file, line: line)
        XCTAssertEqual(group.label, "Inactive doctors (1)", file: file, line: line)
        let row = doctorRows(named: name, in: app).firstMatch
        if !row.exists {
            group.tap()
            // If the group was already expanded but its first row was not yet materialized,
            // that tap collapsed it; tap once more to expand it again.
            if !row.waitForExistence(timeout: 3) { group.tap() }
        }
        XCTAssertTrue(row.waitForExistence(timeout: 5), "Inactive doctors group did not show \(name)", file: file, line: line)
    }

    private func assertSingleInactiveRow(for name: String, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        expandInactiveGroup(showing: name, in: app, file: file, line: line)
        let row = doctorRows(named: name, in: app).firstMatch
        let toggle = row.switches["settings.doctor.active.\(name)"]
        reveal(toggle, in: app, file: file, line: line)
        XCTAssertEqual(toggle.label, "Active", file: file, line: line)
        XCTAssertEqual(toggle.value as? String, "0", file: file, line: line)
        XCTAssertTrue(row.staticTexts.matching(NSPredicate(format: "label == %@", "Inactive")).firstMatch.exists, file: file, line: line)
        XCTAssertEqual(doctorRows(named: name, in: app).count, 1, file: file, line: line)
    }

    private func reveal(_ element: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        for _ in 0..<6 where !element.isHittable { app.swipeUp() }
        for _ in 0..<6 where !element.isHittable { app.swipeDown() }
        XCTAssertTrue(element.isHittable, "Could not reach \(element)", file: file, line: line)
    }
}
