import XCTest

@MainActor
final class LabDoctorPickerUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
    }

    override func tearDownWithError() throws {
        app.terminate()
        app = nil
    }

    private func launch(populated: Bool, panMappings: Bool = false) {
        app.launchArguments = ["--caseproof-ui-tests"]
        if populated { app.launchArguments.append("--lab-doctor-picker-ui-tests") }
        if panMappings { app.launchArguments.append("--lab-doctor-pan-ui-tests") }
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Lab"].waitForExistence(timeout: 15))
        app.tabBars.buttons["Lab"].tap()
    }

    func testRosterSearchChangeSelectionCancelAndReopen() {
        launch(populated: true)
        openPicker()
        XCTAssertTrue(app.buttons["Dr Synthetic Alpha"].exists)
        XCTAssertTrue(app.buttons["Dr Synthetic Beta"].exists, "Contacts without daily reports remain selectable")
        XCTAssertTrue(app.buttons["Dr Synthetic Preset"].exists)
        let search = app.searchFields.firstMatch
        search.tap()
        search.typeText("alpha")
        XCTAssertTrue(app.buttons["Dr Synthetic Alpha"].exists)
        XCTAssertFalse(app.buttons["Dr Synthetic Beta"].exists)
        app.buttons["Dr Synthetic Alpha"].tap()
        assertDoctor("Dr Synthetic Alpha")

        openPicker()
        XCTAssertEqual(app.searchFields.firstMatch.value as? String, "Search doctors")
        XCTAssertTrue(app.buttons["Dr Synthetic Alpha"].isSelected)
        app.searchFields.firstMatch.tap()
        app.searchFields.firstMatch.typeText("NoSuchSyntheticDoctor")
        XCTAssertTrue(app.staticTexts["No matching doctors"].waitForExistence(timeout: 5))
        let cancel = app.buttons["lab.doctor.cancel"]
        // iOS 26 replaces navigation-bar actions with a Close button during search.
        if !cancel.exists { app.buttons["Close"].tap() }
        XCTAssertTrue(cancel.waitForExistence(timeout: 5))
        cancel.tap()
        assertDoctor("Dr Synthetic Alpha")

        for _ in 0..<2 {
            openPicker()
            app.buttons["Dr Synthetic Beta"].tap()
            assertDoctor("Dr Synthetic Beta")
        }
    }

    func testPickerHidesDoctorMarkedInactiveInSettings() {
        app.launchArguments = ["--caseproof-ui-tests", "--lab-doctor-picker-ui-tests", "--doctor-activity-ui-tests"]
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Home"].waitForExistence(timeout: 20))

        let doctor = "Dr Aster Quill"
        let equipment = app.buttons["dashboard.metric.equipment"]
        revealSettingsControl(equipment)
        equipment.tap()
        let doctorSettings = app.descendants(matching: .any)["settings.doctors"].firstMatch
        revealSettingsControl(doctorSettings)
        doctorSettings.tap()
        XCTAssertTrue(app.navigationBars["Doctors"].waitForExistence(timeout: 5))
        let toggle = app.switches["settings.doctor.active.\(doctor)"]
        revealSettingsControl(toggle)
        XCTAssertEqual(toggle.value as? String, "1")
        let switchControl = toggle.switches.firstMatch
        revealSettingsControl(switchControl)
        switchControl.tap()

        let confirm = app.buttons.matching(NSPredicate(format: "label == %@", "Mark Inactive")).firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        let moved = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: toggle)
        XCTAssertEqual(XCTWaiter.wait(for: [moved], timeout: 5), .completed)

        app.navigationBars["Doctors"].buttons.firstMatch.tap()
        app.tabBars.buttons["Lab"].tap()
        openPicker()
        XCTAssertTrue(app.buttons["Dr Synthetic Alpha"].exists)
        XCTAssertFalse(app.buttons[doctor].exists)
        let search = app.searchFields.firstMatch
        search.tap()
        search.typeText("Aster Quill")
        XCTAssertTrue(app.staticTexts["No matching doctors"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons[doctor].exists)
    }

    func testEmptyRosterPreservesManualEntryOnCancel() {
        launch(populated: false)
        let doctor = app.textFields["lab.doctor.name"]
        reveal(doctor)
        doctor.tap()
        doctor.typeText("Dr Synthetic Manual")
        for _ in 0..<2 {
            openPicker()
            XCTAssertTrue(app.staticTexts["No saved doctors"].waitForExistence(timeout: 5))
            app.buttons["lab.doctor.cancel"].tap()
            assertDoctor("Dr Synthetic Manual")
        }
    }

    func testRepeatedSavesStoreSelectedAndManualDoctors() {
        launch(populated: true)
        openPicker()
        app.buttons["Dr Synthetic Alpha"].tap()
        saveQuickLog(patient: "SYNTHETIC, A0001")
        assertDoctor("Dr Synthetic Alpha")
        // The existing flow keeps the doctor after saving. Change it for the next case.
        openPicker()
        app.buttons["Dr Synthetic Beta"].tap()
        saveQuickLog(patient: "SYNTHETIC, B0002")
        assertDoctor("Dr Synthetic Beta")
        let doctor = app.textFields["lab.doctor.name"]
        doctor.tap()
        doctor.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "Dr Synthetic Beta".count))
        doctor.typeText("Dr Synthetic Manual")
        saveQuickLog(patient: "SYNTHETIC, C0003")

        let queue = app.segmentedControls.buttons["Queue"]
        reveal(queue, scrollDown: false)
        queue.tap()
        for (patient, expectedDoctor) in [
            ("SYNTHETIC A 0001", "Dr Synthetic Alpha"),
            ("SYNTHETIC B 0002", "Dr Synthetic Beta"),
            ("SYNTHETIC C 0003", "Dr Synthetic Manual")
        ] {
            let row = app.buttons.matching(NSPredicate(
                format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "lab.queue.row.", patient
            )).firstMatch
            reveal(row)
            row.tap()
            let savedDoctor = app.textFields["Doctor"]
            reveal(savedDoctor)
            XCTAssertEqual(savedDoctor.value as? String, expectedDoctor)
            app.navigationBars.buttons.element(boundBy: 0).tap()
        }
    }

    func testBlackPanAllowsMappedOnlyDoctorOverrideWithoutRelearning() {
        launch(populated: true, panMappings: true)
        selectPan("Black")
        assertDoctor("Dr Synthetic Alpha")
        openPicker()
        app.searchFields.firstMatch.tap()
        app.searchFields.firstMatch.typeText("beta")
        // Beta has only a Pink mapping, with no contact, preset or previous case.
        XCTAssertTrue(app.buttons["Dr Synthetic Beta"].waitForExistence(timeout: 5))
        app.buttons["Dr Synthetic Beta"].tap()
        assertDoctor("Dr Synthetic Beta")
        assertPan("Black")
        openPicker()
        app.buttons["lab.doctor.cancel"].tap()
        assertDoctor("Dr Synthetic Beta")
        assertPan("Black")
        saveQuickLog(patient: "SYNTHETIC, D0004")
        assertDoctor("Dr Synthetic Beta")
        // Saving an exception must leave Black's normal suggestion intact.
        selectPan("Black")
        assertDoctor("Dr Synthetic Alpha")
        selectPan("Pink")
        assertDoctor("Dr Synthetic Beta")

        let queue = app.segmentedControls.buttons["Queue"]
        reveal(queue, scrollDown: false)
        queue.tap()
        let row = app.buttons.matching(NSPredicate(
            format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "lab.queue.row.", "SYNTHETIC D 0004"
        )).firstMatch
        reveal(row)
        row.tap()
        let savedDoctor = app.textFields["Doctor"]
        reveal(savedDoctor)
        XCTAssertEqual(savedDoctor.value as? String, "Dr Synthetic Beta")
        assertPan("Black")
        // Existing-case Details already supports independent manual correction.
        savedDoctor.tap()
        savedDoctor.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: "Dr Synthetic Beta".count))
        savedDoctor.typeText("Dr Synthetic Manual")
        dismissKeyboardIfPresent()
        let save = app.buttons["Save Changes"]
        reveal(save)
        save.tap()
        let labAlert = app.alerts["In-House Lab"]
        // The Lab screen owns the alert, which can also appear over Details.
        let showsAlertInDetails = labAlert.waitForExistence(timeout: 2)
        if !showsAlertInDetails {
            app.navigationBars.buttons.element(boundBy: 0).tap()
        }
        XCTAssertTrue(labAlert.staticTexts["Lab work updated."].waitForExistence(timeout: 5))
        labAlert.buttons["OK"].tap()
        if showsAlertInDetails {
            app.navigationBars.buttons.element(boundBy: 0).tap()
        }
        reveal(row)
        row.tap()
        reveal(savedDoctor)
        XCTAssertEqual(savedDoctor.value as? String, "Dr Synthetic Manual")
        assertPan("Black")
    }

    private func selectPan(_ color: String) {
        let picker = app.buttons["lab.panColor"]
        reveal(picker)
        picker.tap()
        app.buttons[color].tap()
    }

    private func assertPan(_ expected: String) {
        let picker = app.buttons["lab.panColor"]
        reveal(picker, scrollDown: false)
        XCTAssertEqual(picker.value as? String, expected)
    }

    private func openPicker() {
        let choose = app.buttons["lab.doctor.choose"]
        reveal(choose)
        choose.tap()
        XCTAssertTrue(app.navigationBars["Choose doctor"].waitForExistence(timeout: 5), app.debugDescription)
    }

    private func assertDoctor(_ expected: String) {
        let doctor = app.textFields["lab.doctor.name"]
        reveal(doctor, scrollDown: false)
        XCTAssertEqual(doctor.value as? String, expected)
    }

    private func saveQuickLog(patient: String) {
        dismissKeyboardIfPresent()
        let patientField = app.textFields["lab.patient"]
        reveal(patientField)
        patientField.tap()
        patientField.typeText(patient)
        let patientEntered = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "value == %@", patient), object: patientField
        )
        XCTAssertEqual(XCTWaiter.wait(for: [patientEntered], timeout: 5), .completed)
        // The patient field keeps the keyboard up, which can hide Save below it.
        dismissKeyboardIfPresent()
        let task = app.buttons["lab.task.customTray"]
        reveal(task)
        task.tap()
        let save = app.buttons["lab.quickLog.save"]
        reveal(save)
        save.tap()
        XCTAssertTrue(app.staticTexts["Lab quick log saved."].waitForExistence(timeout: 5))
        app.alerts["In-House Lab"].buttons["OK"].tap()
    }

    private func dismissKeyboardIfPresent() {
        let keyboard = app.keyboards.firstMatch
        guard keyboard.waitForExistence(timeout: 1) else { return }

        let done = app.toolbars.buttons["Done"].firstMatch
        if done.waitForExistence(timeout: 2) {
            done.tap()
        } else {
            // Both Lab forms dismiss the keyboard on scroll. Start above it.
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.45))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.27))
            start.press(forDuration: 0.05, thenDragTo: end)
        }
        let keyboardDismissed = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == false"), object: keyboard
        )
        XCTAssertEqual(XCTWaiter.wait(for: [keyboardDismissed], timeout: 5), .completed, app.debugDescription)
    }

    private func reveal(_ control: XCUIElement, scrollDown: Bool = true) {
        for _ in 0..<18 {
            let top = app.navigationBars.firstMatch.frame.maxY + 12
            let bottom = app.tabBars.firstMatch.frame.minY - 70
            if control.exists && control.isHittable,
               control.frame.minY >= top, control.frame.maxY <= bottom { return }
            let moveUp = control.exists ? control.frame.maxY > bottom : scrollDown
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: moveUp ? 0.7 : 0.35))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: moveUp ? 0.35 : 0.7))
            start.press(forDuration: 0.05, thenDragTo: end)
        }
        XCTAssertTrue(control.exists && control.isHittable, app.debugDescription)
    }

    private func revealSettingsControl(_ control: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        for _ in 0..<6 where !control.isHittable { app.swipeUp() }
        for _ in 0..<6 where !control.isHittable { app.swipeDown() }
        XCTAssertTrue(control.isHittable, "Could not reach \(control)", file: file, line: line)
    }
}
