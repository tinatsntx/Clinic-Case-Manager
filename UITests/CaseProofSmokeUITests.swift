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

    func testLabTaskDefaultsApplyTwoArchesToNewWorkload() {
        app.tabBars.buttons["Lab"].tap()
        let defaults = app.buttons["lab.taskDefaults.open"]
        for _ in 0..<8 where !defaults.isHittable { app.swipeUp() }
        XCTAssertTrue(defaults.isHittable)
        defaults.tap()
        let arches = app.buttons["lab.taskDefaults.arch.scanImpressionSendOut"]
        XCTAssertTrue(arches.waitForExistence(timeout: 5))
        arches.tap()
        let quantity = app.steppers["lab.taskDefaults.count.scanImpressionSendOut"]
        quantity.buttons["lab.taskDefaults.count.scanImpressionSendOut-Increment"].tap()
        app.buttons["lab.taskDefaults.save"].tap()
        let task = app.buttons["lab.task.scanImpressionSendOut"]
        scrollLabControlIntoView(task, scrollUp: false)
        task.tap()
        XCTAssertTrue(task.isSelected, "The scan-impression workload must be selected")
        let summary = app.steppers["lab.workload.count"]
        scrollLabControlIntoView(summary.buttons["lab.workload.count-Increment"], scrollUp: true)
        XCTAssertTrue(summary.label.contains("Workload: 2 arches"), summary.label)
    }

    private func scrollLabControlIntoView(_ control: XCUIElement, scrollUp: Bool) {
        for _ in 0..<12 {
            let top = app.navigationBars.firstMatch.frame.maxY + 12
            // Lab reserves 56 points above the tab bar for its bottom inset.
            let bottom = app.tabBars.firstMatch.frame.minY - 56 - 12
            if control.exists && control.isHittable,
               control.frame.minY >= top, control.frame.maxY <= bottom {
                return
            }
            let shouldScrollUp = control.exists ? control.frame.maxY > bottom : scrollUp
            // Short drags keep the target from jumping past the visible form.
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: shouldScrollUp ? 0.7 : 0.35))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: shouldScrollUp ? 0.35 : 0.7))
            start.press(forDuration: 0.05, thenDragTo: end)
        }
        XCTAssertTrue(control.exists && control.isHittable, "Lab control is not reachable: \(control.identifier)\n\(app.debugDescription)")
    }

    func testUnpopulatedLaunchShowsEmptyPatientsAndLabCases() {
        let patients = app.buttons["dashboard.metric.patients"]
        for _ in 0..<10 where !patients.isHittable { app.swipeUp() }
        XCTAssertTrue(patients.waitForExistence(timeout: 5))
        XCTAssertTrue(patients.isHittable)
        patients.tap()
        XCTAssertTrue(app.navigationBars["Patients"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["No patients yet"].waitForExistence(timeout: 5))

        app.tabBars.buttons["Cases"].tap()
        XCTAssertTrue(app.navigationBars["Cases"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["No matching cases"].waitForExistence(timeout: 5))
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

@MainActor
final class CaseProofPopulatedUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["--caseproof-ui-tests", "--caseproof-populated-ui-tests"]
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Home"].waitForExistence(timeout: 20))
        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 10))
    }

    override func tearDownWithError() throws {
        app.terminate()
        app = nil
    }

    func testPopulatedDashboardActionsRouteToCoreScreens() {
        let casesMetric = app.buttons["dashboard.metric.cases"]
        XCTAssertTrue(casesMetric.waitForExistence(timeout: 10))
        XCTAssertTrue(
            String(describing: casesMetric.value).contains("200"),
            "Expected the populated fixture to expose 200 open cases; value was \(String(describing: casesMetric.value))"
        )

        assertDashboardAction("dashboard.metric.cases", opens: "Cases")
        assertDashboardAction("dashboard.metric.reports", opens: "Reports")
        assertDashboardAction("dashboard.metric.tasks", opens: "Tasks")
        assertDashboardAction("dashboard.metric.patients", opens: "Patients")
        assertDashboardAction("dashboard.metric.lab", opens: "In-House Lab")
    }

    func testPopulatedCasesAndReportsExposeExpectedControls() {
        switchTab(named: "Cases", navigationTitle: "Cases")
        XCTAssertTrue(app.buttons["cases.add"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["cases.import"].exists)
        XCTAssertTrue(app.buttons["cases.receive"].exists)

        switchTab(named: "Reports", navigationTitle: "Reports")
        XCTAssertTrue(app.navigationBars["Reports"].exists)

        switchTab(named: "Settings", navigationTitle: "Settings")
        let appLockSettings = app.buttons["settings.appLock"]
        for _ in 0..<6 where !appLockSettings.isHittable { app.swipeUp() }
        XCTAssertTrue(appLockSettings.isHittable)
        appLockSettings.tap()
        let appLock = app.switches["appLock.requireDeviceAuthentication"]
        XCTAssertTrue(appLock.waitForExistence(timeout: 5))
        XCTAssertEqual(appLock.value as? String, "1")
        XCTAssertFalse(appLock.isEnabled)
    }

    func testSwipeDeleteCancelKeepsCase() {
        let row = requestSwipeDelete()
        // On current iPhone simulators the confirmation dialog is presented as a
        // popover with no Cancel button; tapping outside it cancels.
        let cancel = app.buttons["Cancel"]
        if cancel.waitForExistence(timeout: 1) {
            cancel.tap()
        } else {
            let dismissRegion = app.otherElements["PopoverDismissRegion"]
            if dismissRegion.exists && dismissRegion.isHittable {
                dismissRegion.tap()
            } else {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
            }
        }
        let dismissed = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == false"), object: app.buttons["Delete Case"]
        )
        XCTAssertEqual(XCTWaiter.wait(for: [dismissed], timeout: 5), .completed)
        XCTAssertTrue(row.waitForExistence(timeout: 5))
    }

    func testSwipeDeleteConfirmationRemovesOnlyChosenCase() {
        let row = requestSwipeDelete()
        app.buttons["Delete Case"].tap()
        XCTAssertTrue(app.staticTexts["No matching cases"].waitForExistence(timeout: 5))
        XCTAssertFalse(row.exists)

        searchCases(for: "SYN-0005")
        XCTAssertTrue(element("cases.row.00000000-0000-0000-0004-000000000004").firstMatch.waitForExistence(timeout: 5))
    }

    func testDetailOpenAndSavePreserveFormLikeUserNote() throws {
        switchTab(named: "Cases", navigationTitle: "Cases")
        searchCases(for: "SYN-0004")
        let row = element("cases.row.00000000-0000-0000-0004-000000000003").firstMatch
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        let expected = "  I called the dental laboratory.\nShip date: Friday\nEnclosures: upper model\n  "

        for pass in 0..<2 {
            XCTAssertTrue(row.isHittable)
            row.tap()
            let detail = app.navigationBars["SYN-0004"]
            XCTAssertTrue(detail.waitForExistence(timeout: 5))
            let notes = app.textViews["case.detail.notes"]
            for _ in 0..<12 where !notes.isHittable { app.swipeUp() }
            XCTAssertTrue(notes.isHittable)
            let actual = try XCTUnwrap(notes.value as? String)
            XCTAssertEqual(Array(actual.utf8), Array(expected.utf8))
            if pass == 0 {
                detail.buttons["Save"].tap()
                // This tap's own confirmation; UI-test launches keep it visible longer.
                let saved = app.staticTexts["case.detail.saveToast"]
                XCTAssertTrue(saved.waitForExistence(timeout: 5))
                XCTAssertTrue(["Saved", "Saved changes"].contains(saved.label))
                app.navigationBars.buttons["Cases"].tap()
                XCTAssertTrue(row.waitForExistence(timeout: 5))
            }
        }
    }

    func testDetailOpenPreservesStoredReceiptAndCompletionEvidence() {
        app.terminate()
        app.launchArguments.append("--cdl-detail-receipt-ui-tests")
        app.launch()
        switchTab(named: "Cases", navigationTitle: "Cases")

        for (number, rowSuffix, dateID) in [
            ("CN990083-01", "000000000250", "case.detail.receivedDate"),
            ("CN990083-02", "000000000251", "case.detail.completedDate")
        ] {
            searchCases(for: number)
            let row = element("cases.row.00000000-0000-0000-0004-\(rowSuffix)").firstMatch
            for _ in 0..<4 where !row.isHittable { app.swipeUp() }
            XCTAssertTrue(row.isHittable)

            for pass in 0..<2 {
                row.tap()
                XCTAssertTrue(app.navigationBars[number].waitForExistence(timeout: 5))
                let date = element(dateID).firstMatch
                for _ in 0..<8 where !date.isHittable { app.swipeUp() }
                XCTAssertTrue(date.isHittable, "The stored date must remain visible without tapping Save")
                let receive = app.buttons["Mark received + close now"]
                if number == "CN990083-01", pass == 0 {
                    for _ in 0..<4 where !receive.isHittable { app.swipeUp() }
                    XCTAssertTrue(receive.isHittable)
                    receive.tap()
                    let rejection = app.alerts.firstMatch
                    XCTAssertTrue(rejection.waitForExistence(timeout: 5))
                    XCTAssertTrue(rejection.staticTexts["The selected case is no longer open for Receive."].exists)
                    rejection.buttons["OK"].tap()
                } else if number == "CN990083-02" {
                    XCTAssertFalse(receive.exists)
                    XCTAssertFalse(app.buttons["Mark received + keep open"].exists)
                }
                app.navigationBars.buttons["Cases"].tap()
                for _ in 0..<4 where !row.isHittable { app.swipeUp() }
                XCTAssertTrue(row.isHittable)
            }
        }
    }

    func testDetailReceiptButtonsDisableWithStagedEdits() {
        switchTab(named: "Cases", navigationTitle: "Cases")
        searchCases(for: "SYN-0004")
        let row = element("cases.row.00000000-0000-0000-0004-000000000003").firstMatch
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.tap()
        let detail = app.navigationBars["SYN-0004"]
        XCTAssertTrue(detail.waitForExistence(timeout: 5))

        let patientID = app.textFields["Patient ID"]
        XCTAssertTrue(patientID.waitForExistence(timeout: 5))
        XCTAssertEqual(patientID.value as? String, "SYNTHETIC, S0003")

        let hint = app.staticTexts["case.detail.receiptDraftHint"]
        let close = app.buttons["case.detail.receiptClose"]
        let keepOpen = app.buttons["case.detail.receiptKeepOpen"]

        func assertReceiptActionsDisabled() {
            scrollCaseDetail { hint.exists && close.exists && keepOpen.exists }
            XCTAssertTrue(hint.waitForExistence(timeout: 5), app.debugDescription)
            assertReceiptButton(close, isEnabled: false)
            assertReceiptButton(keepOpen, isEnabled: false)
        }

        let status = app.buttons["case.detail.status"]
        for _ in 0..<8 where !status.isHittable { app.swipeUp() }
        XCTAssertTrue(status.isHittable)
        status.tap()
        app.buttons["rework"].tap()
        assertReceiptActionsDisabled()

        for _ in 0..<8 where !status.isHittable { app.swipeDown() }
        XCTAssertTrue(status.isHittable)
        status.tap()
        app.buttons["at Lab"].tap()
        for _ in 0..<8 where !patientID.isHittable { app.swipeDown() }
        XCTAssertTrue(patientID.isHittable)
        patientID.tap()
        patientID.typeText("9")
        XCTAssertNotEqual(patientID.value as? String, "SYNTHETIC, S0003")
        dismissCaseDetailKeyboard()
        assertReceiptActionsDisabled()

        detail.buttons["Save"].tap()
        let failed = app.alerts["Save failed"]
        XCTAssertTrue(failed.waitForExistence(timeout: 5))
        XCTAssertTrue(failed.staticTexts["Patient ID must be in LAST, X1234 format."].exists)
        failed.buttons["OK"].tap()

        app.navigationBars.buttons["Cases"].tap()
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.tap()
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        XCTAssertEqual(patientID.value as? String, "SYNTHETIC, S0003")
        let awaitingReceipt = app.staticTexts["Received from Lab: not received yet"]
        scrollCaseDetail { awaitingReceipt.exists && close.exists && keepOpen.exists }
        XCTAssertTrue(awaitingReceipt.waitForExistence(timeout: 5))
        assertReceiptButton(close, isEnabled: true)
        assertReceiptButton(keepOpen, isEnabled: true)
        XCTAssertFalse(hint.exists)
    }

    func testDetailKeepOpenBlocksCloseUntilEditedNoteIsSaved() {
        switchTab(named: "Cases", navigationTitle: "Cases")
        searchCases(for: "SYN-0004")
        let row = element("cases.row.00000000-0000-0000-0004-000000000003").firstMatch
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.tap()

        let detail = app.navigationBars["SYN-0004"]
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        let keepOpen = app.buttons["case.detail.receiptKeepOpen"]
        scrollCaseDetail { keepOpen.isHittable }
        XCTAssertTrue(keepOpen.isHittable)
        keepOpen.tap()

        let close = app.buttons["case.detail.receiptClose"]
        assertReceiptButton(close, isEnabled: true)
        XCTAssertEqual(close.label, "Close received case")
        let notes = app.textViews["case.detail.notes"]
        for _ in 0..<12 where !notes.isHittable { app.swipeUp() }
        XCTAssertTrue(notes.isHittable)
        let addition = " Fictional follow-up note."
        notes.tap()
        notes.typeText(addition)
        let editedNotes = notes.value as? String
        XCTAssertTrue(editedNotes?.contains(addition) == true)
        dismissCaseDetailKeyboard()

        let hint = app.staticTexts["case.detail.receiptDraftHint"]
        scrollCaseDetail(towardEarlierRows: true) { hint.exists && close.exists }
        XCTAssertTrue(hint.waitForExistence(timeout: 5), app.debugDescription)
        assertReceiptButton(close, isEnabled: false)

        detail.buttons["Save"].tap()
        assertReceiptButton(close, isEnabled: true)
        scrollCaseDetail(towardEarlierRows: true) { close.isHittable }
        XCTAssertTrue(close.isHittable)
        close.tap()

        let toast = app.staticTexts["case.detail.saveToast"]
        let closed = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "label == %@", "Case received and closed."), object: toast
        )
        XCTAssertEqual(XCTWaiter.wait(for: [closed], timeout: 5), .completed)
        for _ in 0..<12 where !notes.isHittable { app.swipeUp() }
        XCTAssertTrue(notes.isHittable)
        XCTAssertEqual(notes.value as? String, editedNotes)
    }

    func testDetailReportsConflictsAfterPhotoSaveAndKeepsOtherEditsOnReload() {
        app.terminate()
        app.launchArguments.append(contentsOf: [
            "--cdl-detail-photo-ui-tests", "--cdl-detail-conflict-ui-tests"
        ])
        app.launch()
        switchTab(named: "Cases", navigationTitle: "Cases")

        let number = "SYN-0004"
        searchCases(for: number)
        let row = element("cases.row.00000000-0000-0000-0004-000000000003").firstMatch
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.tap()
        let detail = app.navigationBars[number]
        XCTAssertTrue(detail.waitForExistence(timeout: 5))

        let provider = app.textFields["Provider"]
        XCTAssertTrue(provider.waitForExistence(timeout: 5))
        provider.tap()
        provider.typeText(" Revised")
        let draftProvider = provider.value as? String
        XCTAssertTrue(draftProvider?.hasSuffix(" Revised") == true)
        dismissCaseDetailKeyboard()
        let direction = app.buttons["case.detail.direction"]
        for _ in 0..<4 where !direction.isHittable { app.swipeUp() }
        XCTAssertTrue(direction.isHittable)
        direction.tap()
        app.buttons["Incoming"].tap()

        let notes = app.textViews["case.detail.notes"]
        for _ in 0..<12 where !notes.isHittable { app.swipeUp() }
        XCTAssertTrue(notes.isHittable)
        notes.tap()
        notes.typeText(" Fictional draft note.")
        let draftNotes = notes.value as? String
        XCTAssertTrue(draftNotes?.contains("Fictional draft note.") == true)
        dismissCaseDetailKeyboard()
        let receive = app.buttons["Simulate a concurrent lab return"]
        for _ in 0..<10 where !receive.isHittable { app.swipeDown() }
        XCTAssertTrue(receive.isHittable)
        receive.tap()
        XCTAssertFalse(app.alerts["Save failed"].exists)

        let addPhoto = app.buttons["Add synthetic case photo"]
        for _ in 0..<4 where !addPhoto.isHittable { app.swipeUp() }
        XCTAssertTrue(addPhoto.isHittable)
        addPhoto.tap()
        XCTAssertTrue(app.buttons["case.detail.photo.0"].waitForExistence(timeout: 5))

        let save = detail.buttons["Save"]
        let alert = app.alerts["Case changed"]
        save.tap()
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        let conflictMessage = alert.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Notes, Status"))
        XCTAssertTrue(conflictMessage.firstMatch.exists)
        alert.buttons["Keep editing"].tap()
        XCTAssertFalse(app.staticTexts["case.detail.saveToast"].exists)
        for _ in 0..<8 where !notes.isHittable { app.swipeUp() }
        XCTAssertTrue(notes.isHittable)
        XCTAssertEqual(notes.value as? String, draftNotes)
        let status = app.buttons["case.detail.status"]
        for _ in 0..<12 where !status.isHittable { app.swipeDown() }
        XCTAssertTrue(status.isHittable)
        assertDetailPickerSelection(status, title: "Status", selection: "rework")

        save.tap()
        XCTAssertTrue(alert.waitForExistence(timeout: 5))
        alert.buttons["Reload latest"].tap()
        assertDetailPickerSelection(status, title: "Status", selection: "completed")
        let completion = element("case.detail.completedDate").firstMatch
        for _ in 0..<8 where !completion.isHittable { app.swipeUp() }
        XCTAssertTrue(completion.isHittable)
        for _ in 0..<12 where !notes.isHittable { app.swipeUp() }
        XCTAssertTrue(notes.isHittable)
        let reloadedNotes = notes.value as? String
        XCTAssertTrue(reloadedNotes?.contains("[Received update] Fictional lab return note.") == true)
        XCTAssertFalse(reloadedNotes?.contains("Fictional draft note.") == true)
        for _ in 0..<12 where !provider.isHittable { app.swipeDown() }
        XCTAssertTrue(provider.isHittable)
        XCTAssertEqual(provider.value as? String, draftProvider)

        save.tap()
        XCTAssertTrue(app.staticTexts["case.detail.saveToast"].waitForExistence(timeout: 5))
        app.navigationBars.buttons["Cases"].tap()
        XCTAssertTrue(app.navigationBars["Cases"].waitForExistence(timeout: 5))
        // The completed case is excluded by the default Open filter.
        let allCases = app.buttons["cases.filter.all"]
        for _ in 0..<4 where !allCases.isHittable { app.swipeDown() }
        XCTAssertTrue(allCases.isHittable, app.debugDescription)
        allCases.tap()
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable, app.debugDescription)
        row.tap()
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        XCTAssertEqual(provider.value as? String, draftProvider)
        for _ in 0..<12 where !notes.isHittable { app.swipeUp() }
        XCTAssertTrue(notes.isHittable)
        XCTAssertEqual(notes.value as? String, reloadedNotes)
    }

    func testDetailPhotoSaveDoesNotCommitFailedToolbarSave() {
        app.terminate()
        app.launchArguments.append(contentsOf: [
            "--cdl-detail-receipt-ui-tests", "--cdl-detail-photo-ui-tests", "--cdl-detail-save-failure-ui-tests"
        ])
        app.launch()
        switchTab(named: "Cases", navigationTitle: "Cases")

        let number = "CN990083-02"
        searchCases(for: number)
        let row = element("cases.row.00000000-0000-0000-0004-000000000251").firstMatch
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.tap()
        let detail = app.navigationBars[number]
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        let provider = app.textFields["Provider"]
        XCTAssertTrue(provider.waitForExistence(timeout: 5))
        let originalProvider = provider.value as? String
        provider.tap()
        provider.typeText(" Revised\n")
        let draftProvider = provider.value as? String
        XCTAssertNotEqual(draftProvider, originalProvider)

        let direction = app.buttons["case.detail.direction"]
        for _ in 0..<4 where !direction.isHittable { app.swipeUp() }
        XCTAssertTrue(direction.isHittable)
        direction.tap()
        app.buttons["Outgoing"].tap()

        let status = app.buttons["case.detail.status"]
        for _ in 0..<8 where !status.isHittable { app.swipeUp() }
        XCTAssertTrue(status.isHittable)
        assertDetailPickerSelection(status, title: "Status", selection: "at Lab")
        detail.buttons["Save"].tap()
        let failed = app.alerts["Save failed"]
        XCTAssertTrue(failed.waitForExistence(timeout: 5))
        XCTAssertTrue(failed.staticTexts.matching(NSPredicate(
            format: "label BEGINSWITH %@", "Failed to save case:"
        )).firstMatch.exists)
        failed.buttons["OK"].tap()
        assertDetailPickerSelection(status, title: "Status", selection: "at Lab")

        let addPhoto = app.buttons["Add synthetic case photo"]
        // Short, slow drags; fast full-screen swipes intermittently overshoot or settle mid-fling.
        scrollCaseDetail(maxDrags: 24) { addPhoto.isHittable }
        XCTAssertTrue(addPhoto.isHittable)
        addPhoto.tap()
        let photo = app.buttons["case.detail.photo.0"]
        for _ in 0..<4 where !photo.isHittable { app.swipeDown() }
        XCTAssertTrue(photo.isHittable)
        XCTAssertFalse(app.alerts["Save failed"].exists)
        XCTAssertFalse(app.alerts["Photo save failed"].exists)
        for _ in 0..<12 where !status.isHittable { app.swipeDown() }
        XCTAssertTrue(status.isHittable)
        assertDetailPickerSelection(status, title: "Status", selection: "at Lab")
        for _ in 0..<8 where !provider.isHittable { app.swipeDown() }
        XCTAssertTrue(provider.isHittable)
        XCTAssertEqual(provider.value as? String, draftProvider)
        app.navigationBars.buttons["Cases"].tap()

        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.isHittable)
        row.tap()
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        XCTAssertEqual(provider.value as? String, originalProvider)
        for _ in 0..<4 where !direction.isHittable { app.swipeUp() }
        XCTAssertTrue(direction.isHittable)
        assertDetailPickerSelection(direction, title: "Direction", selection: "Incoming")
        for _ in 0..<8 where !status.isHittable { app.swipeUp() }
        XCTAssertTrue(status.isHittable)
        assertDetailPickerSelection(status, title: "Status", selection: "rework")

        let completion = element("case.detail.completedDate").firstMatch
        for _ in 0..<8 where !completion.isHittable { app.swipeUp() }
        XCTAssertTrue(completion.isHittable)
        XCTAssertTrue(element("case.detail.receivedDate").firstMatch.exists)
        XCTAssertFalse(app.buttons["Mark received + close now"].exists)
        XCTAssertFalse(app.buttons["Mark received + keep open"].exists)

        // Short, slow drags; fast full-screen swipes intermittently overshoot or settle mid-fling.
        scrollCaseDetail(maxDrags: 24) { addPhoto.isHittable }
        XCTAssertTrue(addPhoto.isHittable)
        XCTAssertTrue(app.buttons["case.detail.photo.0"].exists)
    }

    private func dismissCaseDetailKeyboard() {
        let keyboard = app.keyboards.firstMatch
        guard keyboard.exists else { return }
        let done = app.buttons["case.detail.keyboardDone"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 5), app.debugDescription)
        done.tap()
        let dismissed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: keyboard)
        XCTAssertEqual(XCTWaiter.wait(for: [dismissed], timeout: 5), .completed)
    }

    private func scrollCaseDetail(towardEarlierRows: Bool = false, maxDrags: Int = 12, until targetIsReady: () -> Bool) {
        // Short drags at the leading inset move the Form past embedded editors and pickers.
        let form = app.collectionViews.firstMatch
        let above = form.coordinate(withNormalizedOffset: CGVector(dx: 0.07, dy: 0.32))
        let below = form.coordinate(withNormalizedOffset: CGVector(dx: 0.07, dy: 0.64))
        let start = towardEarlierRows ? above : below
        let end = towardEarlierRows ? below : above
        for _ in 0..<maxDrags {
            if targetIsReady() { return }
            start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0)
        }
    }

    private func assertReceiptButton(_ button: XCUIElement, isEnabled: Bool) {
        let state = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "exists == true AND enabled == %@", NSNumber(value: isEnabled)),
            object: button
        )
        XCTAssertEqual(XCTWaiter.wait(for: [state], timeout: 5), .completed, button.debugDescription)
    }

    private func assertDetailPickerSelection(_ picker: XCUIElement, title: String, selection: String) {
        // SwiftUI can report the selection in either the picker button's label or its value.
        let selected = XCTNSPredicateExpectation(
            predicate: NSPredicate(
                format: "exists == true AND (label == %@ OR value == %@)", "\(title), \(selection)", selection
            ),
            object: picker
        )
        XCTAssertEqual(XCTWaiter.wait(for: [selected], timeout: 5), .completed, picker.debugDescription)
    }

    private func requestSwipeDelete() -> XCUIElement {
        switchTab(named: "Cases", navigationTitle: "Cases")
        searchCases(for: "SYN-0004")
        let row = element("cases.row.00000000-0000-0000-0004-000000000003").firstMatch
        for _ in 0..<4 where !row.isHittable { app.swipeUp() }
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertTrue(row.isHittable)
        row.swipeLeft()
        let swipeDelete = app.buttons["Delete"]
        XCTAssertTrue(swipeDelete.waitForExistence(timeout: 5))
        swipeDelete.tap()
        XCTAssertTrue(app.buttons["Delete Case"].waitForExistence(timeout: 5))
        return row
    }

    private func searchCases(for caseNumber: String) {
        let search = app.textFields["Search cases..."]
        for _ in 0..<4 where !search.isHittable { app.swipeDown() }
        XCTAssertTrue(search.waitForExistence(timeout: 5))
        XCTAssertTrue(search.isHittable)
        let clear = app.buttons["cases.clearSearch"]
        if clear.exists { clear.tap() }
        search.tap()
        search.typeText(caseNumber + "\n")
    }

    func testCancelWalkoverDoesNotConfirmAndReopeningStartsWithFreshSelection() {
        switchTab(named: "Cases", navigationTitle: "Cases")
        for _ in 0..<2 {
            app.buttons["More case actions"].tap()
            app.buttons["Prepare walkover batch"].tap()
            let sheet = app.navigationBars["Walkover Batch"]
            XCTAssertTrue(sheet.waitForExistence(timeout: 5))
            XCTAssertTrue(app.staticTexts["Selected cases: 0"].exists)
            let selectAll = app.buttons["Select all shown"]
            for _ in 0..<5 where !selectAll.isHittable { app.swipeUp() }
            XCTAssertTrue(selectAll.isHittable)
            selectAll.tap()
            XCTAssertTrue(app.buttons["Clear"].isEnabled)
            XCTAssertFalse(sheet.buttons["Save"].isEnabled, "Recipient and proof are still required")
            sheet.buttons["Cancel"].tap()
            XCTAssertTrue(app.navigationBars["Cases"].waitForExistence(timeout: 5))
            XCTAssertFalse(app.alerts["Cases"].exists, "Cancel must not report a saved batch")
        }
    }

    func testReportsSectionPickerPreservesCoreActions() {
        switchTab(named: "Reports", navigationTitle: "Reports")

        let picker = app.segmentedControls["reports.sectionPicker"]
        XCTAssertTrue(picker.waitForExistence(timeout: 10))
        XCTAssertTrue(element("reports.overview").waitForExistence(timeout: 5))

        picker.buttons["Documents"].tap()
        XCTAssertTrue(element("reports.documents").waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["reports.executive.generate"].waitForExistence(timeout: 5))

        picker.buttons["Follow-up"].tap()
        XCTAssertTrue(element("reports.followUp").waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["reports.followUp.generate"].waitForExistence(timeout: 5))
    }

    func testDashboardPrimaryActionsExposeReadableAccessibleControls() {
        let expectations = [
            ("dashboard.openCases", "Open cases"),
            ("dashboard.metric.cases", "Cases open"),
            ("dashboard.metric.review", "Review queue")
        ]

        for (identifier, expectedLabel) in expectations {
            let action = app.buttons[identifier]
            XCTAssertTrue(action.waitForExistence(timeout: 10), "Missing \(identifier)")
            XCTAssertEqual(action.label, expectedLabel)
            XCTAssertGreaterThanOrEqual(action.frame.width, 44)
            XCTAssertGreaterThanOrEqual(action.frame.height, 44)
        }
    }

    func testRepeatedPopulatedTabSwitchingRemainsResponsive() {
        let options = XCTMeasureOptions()
        options.iterationCount = 3

        measure(metrics: [XCTClockMetric()], options: options) {
            for _ in 0..<4 {
                switchTab(named: "Cases", navigationTitle: "Cases")
                switchTab(named: "Reports", navigationTitle: "Reports")
                switchTab(named: "Home", navigationTitle: "Home")
            }
        }
    }

    // Photos default on for users; UI test launches force them off so no
    // synthetic run can attach anything.
    func testDoctorReportCasePhotoToggleIsForcedOffInUITests() {
        executionTimeAllowance = 60
        switchTab(named: "Reports", navigationTitle: "Reports")
        let picker = app.segmentedControls["reports.sectionPicker"]
        XCTAssertTrue(picker.waitForExistence(timeout: 10))
        picker.buttons["Documents"].tap()

        let review = app.buttons["reports.doctors.review"]
        for _ in 0..<10 where !(review.exists && review.isHittable) {
            app.swipeUp()
        }
        XCTAssertTrue(review.isHittable, "Doctor report review button is not reachable")
        review.tap()

        let dispatchScreen = app.navigationBars["Daily Doctor Reports"]
        XCTAssertTrue(dispatchScreen.waitForExistence(timeout: 15))
        let toggle = app.switches["doctorReports.photos.toggle"]
        XCTAssertTrue(toggle.waitForExistence(timeout: 5))
        XCTAssertEqual(toggle.value as? String, "0")
        dispatchScreen.buttons["Close"].tap()
    }

    private func assertDashboardAction(_ identifier: String, opens navigationTitle: String) {
        switchTab(named: "Home", navigationTitle: "Home")
        scrollToDashboardAction(identifier)
        app.buttons[identifier].tap()
        XCTAssertTrue(
            app.navigationBars[navigationTitle].waitForExistence(timeout: 10),
            "Dashboard action \(identifier) did not open \(navigationTitle)"
        )
    }

    private func scrollToDashboardAction(_ identifier: String) {
        for _ in 0..<6 {
            app.swipeDown()
        }

        let action = app.buttons[identifier]
        for _ in 0..<10 where !(action.exists && action.isHittable) {
            app.swipeUp()
        }
        XCTAssertTrue(action.exists, "Missing dashboard action \(identifier)")
        XCTAssertTrue(action.isHittable, "Dashboard action \(identifier) is not hittable")
    }

    private func switchTab(named tabName: String, navigationTitle: String) {
        let tab = app.tabBars.buttons[tabName]
        XCTAssertTrue(tab.waitForExistence(timeout: 5), "Missing \(tabName) tab")
        tab.tap()
        XCTAssertTrue(
            app.navigationBars[navigationTitle].waitForExistence(timeout: 10),
            "\(tabName) did not present \(navigationTitle)"
        )
    }

    private func element(_ identifier: String) -> XCUIElement {
        app.descendants(matching: .any)[identifier]
    }
}


extension CaseProofSmokeUITests {
    func testCompletedLabCaseEmailShowsMailConfigurationAlert() {
        app.terminate()
        app.launchArguments = ["--caseproof-ui-tests", "--caseproof-populated-ui-tests"]
        app.launch()
        XCTAssertTrue(app.tabBars.buttons["Lab"].waitForExistence(timeout: 15))
        app.tabBars.buttons["Lab"].tap()
        app.buttons["Completed"].tap()
        XCTAssertTrue(app.buttons["Completed"].isSelected)
        let completedRow = app.descendants(matching: .any)["lab.completed.row.00000000-0000-0000-0005-000000000000"].firstMatch
        scrollLabControlIntoView(completedRow, scrollUp: true)
        completedRow.tap()
        XCTAssertTrue(app.navigationBars["UITEST0, S0000"].waitForExistence(timeout: 5))
        let email = app.buttons["lab.emailDoctor"]
        scrollLabControlIntoView(email, scrollUp: true)
        email.tap()
        XCTAssertTrue(app.alerts["Email doctor"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.alerts.staticTexts["Mail is not configured on this device."].exists)
        app.alerts.buttons["OK"].tap()
        XCTAssertEqual(email.label, "Email doctor")
    }
}
