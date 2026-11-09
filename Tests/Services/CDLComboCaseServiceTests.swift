import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

/// Synthetic cases only: patient IDs, providers and case numbers are made up.
final class CDLComboCaseServiceTests: XCTestCase {
    private let shipDay = Date(timeIntervalSince1970: 1_790_000_000)

    // MARK: Suggestions

    func testSuggestsSamePatientSameShipDayOnly() {
        let first = makeCase(number: "SYN-9001-1", patient: "SAMPLE, A0001", shipDate: shipDay)
        let second = makeCase(number: "SYN-9002-1", patient: "sample,  a0001", shipDate: shipDay.addingTimeInterval(3_600))
        let otherPatient = makeCase(number: "SYN-9003-1", patient: "SAMPLE, B0002", shipDate: shipDay)
        let otherDay = makeCase(number: "SYN-9004-1", patient: "SAMPLE, A0001", shipDate: shipDay.addingTimeInterval(3 * 86_400))

        let suggestions = CDLComboCaseService.suggestedGroups(
            in: [first, second, otherPatient, otherDay],
            calendar: chicagoCalendar
        )

        XCTAssertEqual(suggestions.count, 1)
        XCTAssertEqual(Set(suggestions[0].rowIDs), [first.id, second.id])
    }

    func testSuggestionFallsBackToSentDateWhenShipDateMissing() {
        let first = makeCase(number: "SYN-9011-1", patient: "SAMPLE, A0011", shipDate: nil, sentAt: shipDay)
        let second = makeCase(number: "SYN-9012-1", patient: "SAMPLE, A0011", shipDate: shipDay)

        let suggestions = CDLComboCaseService.suggestedGroups(in: [first, second], calendar: chicagoCalendar)

        XCTAssertEqual(suggestions.count, 1)
    }

    func testSuggestionSkipsReceivedLinkedAndDismissedCases() {
        let open = makeCase(number: "SYN-9021-1", patient: "SAMPLE, A0021", shipDate: shipDay)
        let received = makeCase(number: "SYN-9022-1", patient: "SAMPLE, A0021", shipDate: shipDay, receivedAt: shipDay.addingTimeInterval(86_400))
        XCTAssertTrue(CDLComboCaseService.suggestedGroups(in: [open, received], calendar: chicagoCalendar).isEmpty)

        let linkedA = makeCase(number: "SYN-9023-1", patient: "SAMPLE, A0023", shipDate: shipDay)
        let linkedB = makeCase(number: "SYN-9024-1", patient: "SAMPLE, A0023", shipDate: shipDay)
        CDLComboCaseService.link([linkedA, linkedB], allRows: [linkedA, linkedB])
        XCTAssertTrue(CDLComboCaseService.suggestedGroups(in: [linkedA, linkedB], calendar: chicagoCalendar).isEmpty)

        let pairA = makeCase(number: "SYN-9025-1", patient: "SAMPLE, A0025", shipDate: shipDay)
        let pairB = makeCase(number: "SYN-9026-1", patient: "SAMPLE, A0025", shipDate: shipDay)
        let suggestion = try? XCTUnwrap(CDLComboCaseService.suggestedGroups(in: [pairA, pairB], calendar: chicagoCalendar).first)
        let dismissed: Set<String> = suggestion.map { [$0.id] } ?? []
        XCTAssertTrue(
            CDLComboCaseService.suggestedGroups(in: [pairA, pairB], dismissedKeys: dismissed, calendar: chicagoCalendar).isEmpty
        )
    }

    func testDismissedSuggestionIsRememberedInDefaults() throws {
        let suiteName = "CDLComboCaseServiceTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let suggestion = CDLComboSuggestion(rowIDs: [UUID(), UUID()])
        CDLComboCaseService.dismiss(suggestion, defaults: defaults)

        XCTAssertTrue(CDLComboCaseService.dismissedSuggestionKeys(defaults: defaults).contains(suggestion.id))
    }

    // MARK: Linking

    func testLinkMergesExistingComboAndUnlinkEndsTwoCaseCombo() {
        let first = makeCase(number: "SYN-9031-1", patient: "SAMPLE, A0031", shipDate: shipDay)
        let second = makeCase(number: "SYN-9032-1", patient: "SAMPLE, A0031", shipDate: shipDay)
        let third = makeCase(number: "SYN-9033-1", patient: "SAMPLE, A0031", shipDate: shipDay)
        let all = [first, second, third]

        XCTAssertEqual(CDLComboCaseService.link([first, second], allRows: all).count, 2)
        let group = first.comboGroupId
        XCTAssertNotNil(group)
        XCTAssertEqual(second.comboGroupId, group)

        CDLComboCaseService.link([third, second], allRows: all)
        XCTAssertEqual(third.comboGroupId, group)
        XCTAssertEqual(CDLComboIndex(rows: all).members(of: first).count, 3)

        CDLComboCaseService.unlink(third, allRows: all)
        XCTAssertNil(third.comboGroupId)
        XCTAssertEqual(first.comboGroupId, group)

        let changed = CDLComboCaseService.unlink(first, allRows: all)
        XCTAssertEqual(Set(changed.map(\.id)), [first.id, second.id])
        XCTAssertNil(first.comboGroupId)
        XCTAssertNil(second.comboGroupId, "A combo left with one case stops being a combo")
    }

    func testLinkNeedsTwoCases() {
        let only = makeCase(number: "SYN-9041-1", patient: "SAMPLE, A0041", shipDate: shipDay)
        XCTAssertTrue(CDLComboCaseService.link([only, only], allRows: [only]).isEmpty)
        XCTAssertNil(only.comboGroupId)
    }

    // MARK: Hold and release

    func testTwoPartComboHoldsFirstPartThenReleasesBoth() {
        let first = makeCase(number: "SYN-9051-1", patient: "SAMPLE, A0051", shipDate: shipDay)
        let second = makeCase(number: "SYN-9052-1", patient: "SAMPLE, A0051", shipDate: shipDay)
        let all = [first, second]
        CDLComboCaseService.link(all, allRows: all)

        XCTAssertEqual(CDLComboCaseService.holdState(for: first, in: all), .awaitingPart(back: 0, total: 2))

        receive(first, at: shipDay.addingTimeInterval(10 * 86_400))
        XCTAssertEqual(CDLComboCaseService.holdState(for: first, in: all), .inCabinet(back: 1, total: 2))
        XCTAssertEqual(CDLComboCaseService.holdState(for: second, in: all), .awaitingPart(back: 1, total: 2))
        let firstGuidance = CDLComboCaseService.receiveGuidance(for: first, in: all) ?? ""
        XCTAssertTrue(firstGuidance.contains("part 1 of 2"))
        XCTAssertTrue(firstGuidance.contains("cabinet"))
        XCTAssertTrue(firstGuidance.contains("SYN-9052-1"))

        receive(second, at: shipDay.addingTimeInterval(12 * 86_400))
        XCTAssertEqual(CDLComboCaseService.holdState(for: first, in: all), .readyForBench(total: 2))
        XCTAssertEqual(CDLComboCaseService.holdState(for: second, in: all), .readyForBench(total: 2))
        XCTAssertTrue(CDLComboCaseService.receiveGuidance(for: second, in: all)?.contains("bench") ?? false)
    }

    func testThreePartComboCountsEachPart() {
        let parts = (1...3).map { makeCase(number: "SYN-906\($0)-1", patient: "SAMPLE, A0060", shipDate: shipDay) }
        CDLComboCaseService.link(parts, allRows: parts)

        receive(parts[0], at: shipDay.addingTimeInterval(86_400))
        receive(parts[1], at: shipDay.addingTimeInterval(2 * 86_400))

        XCTAssertEqual(CDLComboCaseService.holdState(for: parts[1], in: parts), .inCabinet(back: 2, total: 3))
        XCTAssertEqual(CDLComboCaseService.holdState(for: parts[2], in: parts), .awaitingPart(back: 2, total: 3))
        let states = CDLComboCaseService.holdStates(in: parts)
        XCTAssertEqual(states.values.filter(\.isInCabinet).count, 2)
    }

    func testPartSentBackForRemakePutsOtherPartsBackInCabinet() {
        let first = makeCase(number: "SYN-9071-1", patient: "SAMPLE, A0071", shipDate: shipDay)
        let second = makeCase(number: "SYN-9072-1", patient: "SAMPLE, A0071", shipDate: shipDay)
        let all = [first, second]
        CDLComboCaseService.link(all, allRows: all)
        receive(first, at: shipDay.addingTimeInterval(86_400))
        receive(second, at: shipDay.addingTimeInterval(2 * 86_400))
        XCTAssertEqual(CDLComboCaseService.holdState(for: first, in: all), .readyForBench(total: 2))

        // Sending a part back to the lab clears its receive date.
        second.status = "at-CDL"
        second.receivedFromCdlAt = nil
        second.completedAt = nil

        XCTAssertEqual(CDLComboCaseService.holdState(for: first, in: all), .inCabinet(back: 1, total: 2))
    }

    func testDeletedPartnerEndsTheCombo() {
        let first = makeCase(number: "SYN-9081-1", patient: "SAMPLE, A0081", shipDate: shipDay)
        let second = makeCase(number: "SYN-9082-1", patient: "SAMPLE, A0081", shipDate: shipDay)
        CDLComboCaseService.link([first, second], allRows: [first, second])
        receive(first, at: shipDay.addingTimeInterval(86_400))

        // The partner no longer exists in the store.
        XCTAssertNil(CDLComboCaseService.holdState(for: first, in: [first]))
        XCTAssertNil(CDLComboCaseService.receiveGuidance(for: first, in: [first]))
    }

    func testUnlinkedCaseHasNoHoldState() {
        let single = makeCase(number: "SYN-9091-1", patient: "SAMPLE, A0091", shipDate: shipDay)
        receive(single, at: shipDay.addingTimeInterval(86_400))
        XCTAssertNil(CDLComboCaseService.holdState(for: single, in: [single]))
        XCTAssertTrue(CDLComboCaseService.holdStates(in: [single]).isEmpty)
    }

    func testManualLinkCandidatesAreSamePatientAndRecent() {
        let reference = shipDay.addingTimeInterval(20 * 86_400)
        let row = makeCase(number: "SYN-9101-1", patient: "SAMPLE, A0101", shipDate: shipDay)
        let openSibling = makeCase(number: "SYN-9102-1", patient: "SAMPLE, A0101", shipDate: shipDay.addingTimeInterval(5 * 86_400))
        let recentReceived = makeCase(number: "SYN-9103-1", patient: "SAMPLE, A0101", shipDate: shipDay, receivedAt: reference.addingTimeInterval(-2 * 86_400))
        let oldReceived = makeCase(number: "SYN-9104-1", patient: "SAMPLE, A0101", shipDate: shipDay, receivedAt: reference.addingTimeInterval(-60 * 86_400))
        let otherPatient = makeCase(number: "SYN-9105-1", patient: "SAMPLE, B0105", shipDate: shipDay)

        let candidates = CDLComboCaseService.manualLinkCandidates(
            for: row,
            in: [row, openSibling, recentReceived, oldReceived, otherPatient],
            referenceDate: reference
        )

        XCTAssertEqual(candidates.map(\.id), [openSibling.id, recentReceived.id])
    }

    // MARK: Doctor notice

    func testDoctorNoticeSaysPartOneOfTwoThenComboCompleteNextDay() {
        let doctor = DoctorContact(name: "Dr Sample Gamma", emailTo: "gamma@example.com", preferredTimezone: "America/Chicago")
        let sent = chicagoDate(day: 2, hour: 9)
        let first = makeCase(number: "SYN-9201-1", patient: "SAMPLE, A0201", shipDate: sent)
        let second = makeCase(number: "SYN-9202-1", patient: "SAMPLE, A0201", shipDate: sent)
        let all = [first, second]
        CDLComboCaseService.link(all, allRows: all)

        // Day one: the first part comes back.
        receive(first, at: chicagoDate(day: 16, hour: 10))
        let dayOne = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: all,
            reportDate: chicagoDate(day: 16, hour: 17)
        )
        let receivedLine = dayOne.receivedToday.first { $0.caseNumber == "SYN-9201-1" }
        XCTAssertEqual(receivedLine?.status, "PART 1 OF 2 RECEIVED")
        XCTAssertTrue(receivedLine?.workSummary.contains("waiting on the second part") ?? false)
        XCTAssertTrue(receivedLine?.workSummary.contains("SYN-9202-1") ?? false)
        let atLabLine = dayOne.atCDL.first { $0.caseNumber == "SYN-9202-1" }
        XCTAssertTrue(atLabLine?.workSummary.contains("1 of 2 parts back, waiting on this part") ?? false)
        XCTAssertTrue(dayOne.textBody.contains("PART 1 OF 2 RECEIVED"))
        XCTAssertTrue(dayOne.htmlBody.contains("waiting on the second part"))

        // Day two: the second part comes back and releases the combo.
        receive(second, at: chicagoDate(day: 17, hour: 10))
        let dayTwo = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: all,
            reportDate: chicagoDate(day: 17, hour: 17)
        )
        XCTAssertEqual(dayTwo.receivedToday.count, 1)
        XCTAssertEqual(dayTwo.receivedToday.first?.caseNumber, "SYN-9202-1")
        XCTAssertEqual(dayTwo.receivedToday.first?.status, "COMBO COMPLETE")
        XCTAssertTrue(dayTwo.receivedToday.first?.workSummary.contains("ready for the bench") ?? false)
        XCTAssertTrue(dayTwo.textBody.contains("COMBO COMPLETE"))

        // Re-running day one's notice after day two still reports day one's state.
        let dayOneAgain = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: all,
            reportDate: chicagoDate(day: 16, hour: 17)
        )
        XCTAssertEqual(dayOneAgain.receivedToday.first?.status, "PART 1 OF 2 RECEIVED")
    }

    func testDoctorNoticeLeavesUnlinkedCasesAlone() {
        let doctor = DoctorContact(name: "Dr Sample Gamma", emailTo: "gamma@example.com", preferredTimezone: "America/Chicago")
        let single = makeCase(number: "SYN-9211-1", patient: "SAMPLE, A0211", shipDate: chicagoDate(day: 2, hour: 9))
        receive(single, at: chicagoDate(day: 16, hour: 10))

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [single],
            reportDate: chicagoDate(day: 16, hour: 17)
        )

        XCTAssertEqual(snapshot.receivedToday.first?.status, "COMPLETED")
        XCTAssertFalse(snapshot.receivedToday.first?.workSummary.contains("Combo") ?? true)
    }

    // MARK: Backup

    func testBackupRoundTripsComboLink() throws {
        let source = ModelContext(try makeContainer())
        let row = makeCase(number: "SYN-9301-1", patient: "SYNTHETIC, S9301", shipDate: shipDay)
        row.comboGroupId = "synthetic-combo-group"
        source.insert(row)
        try source.save()

        let backupURL = try AppBackupService.exportBackup(in: source)
        defer { AppBackupService.cleanupPreparedBackup(at: backupURL) }

        let restore = ModelContext(try makeContainer())
        _ = try AppBackupService.restoreBackup(from: backupURL, in: restore, restoreLabSettings: false)
        let restored = try XCTUnwrap(restore.fetch(FetchDescriptor<CDLCaseLog>()).first)

        XCTAssertEqual(restored.comboGroupId, "synthetic-combo-group")
    }

    // MARK: Helpers

    private func chicagoDate(day: Int, hour: Int) -> Date {
        chicagoCalendar.date(from: DateComponents(year: 2026, month: 11, day: day, hour: hour))!
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self,
            CaseRecord.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            LabWorkLog.self,
            DoctorContact.self,
            DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }

    private var chicagoCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Chicago")!
        return calendar
    }

    private func makeCase(
        number: String,
        patient: String,
        shipDate: Date?,
        sentAt: Date? = nil,
        receivedAt: Date? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            date: shipDate ?? sentAt ?? shipDay,
            direction: receivedAt == nil ? "Outgoing" : "Incoming",
            status: receivedAt == nil ? "at-CDL" : "completed",
            provider: "Dr Sample Gamma",
            patientId: patient,
            caseType: "Denture",
            sentToCdlAt: sentAt ?? shipDate,
            receivedFromCdlAt: receivedAt,
            completedAt: receivedAt,
            docCaseId: number,
            shipDate: shipDate
        )
    }

    private func receive(_ row: CDLCaseLog, at date: Date) {
        CDLCaseWorkflowService.applyReceive(to: row, disposition: .completed, receivedAt: date, note: nil)
    }
}
