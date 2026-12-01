import XCTest
@testable import ClinicCaseManagerAgent

final class CasePhotoReportPlannerTests: XCTestCase {
    private let timeZone = TimeZone(identifier: "America/Chicago")!
    private lazy var reportDate: Date = makeDate(2026, 9, 29, 8, 0)

    private let alpha = DoctorContact(name: "Dr Alpha", emailTo: "alpha@example.com")
    private let bravo = DoctorContact(name: "Dr Bravo", emailTo: "bravo@example.com")
    private let charlie = DoctorContact(name: "Dr Charlie", emailTo: "")
    private let delta = DoctorContact(name: "Dr Delta", emailTo: "delta@example.com", sendDailyReport: false)


    func testInactiveDoctorPhotosWaitEvenWithStaleReportSectionAndStayUnmarked() {
        let doctor = DoctorContact(name: "Dr Lumen Fable", emailTo: "lumen@example.test", sendDailyReport: false)
        let row = makeCase(provider: doctor.name, caseNumber: "SYN-500")
        addPhoto("synthetic.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: row)
        let entry = InactiveDoctorEntry(contactID: doctor.id, identityKey: "LUMEN FABLE",
                                        displayName: doctor.name, markedInactiveAt: .distantPast)
        let plan = CasePhotoReportPlanner.plan(
            cases: [row], reportDoctors: [doctor], allDoctors: [doctor], reportDate: reportDate,
            includeReportedOnReportDay: false, doctorActivity: .init(entries: [entry], contacts: [doctor]),
            timeZone: timeZone
        )
        XCTAssertTrue(plan.included.isEmpty)
        XCTAssertEqual(plan.waiting.map(\.reason), [.doctorInactive(doctorName: doctor.name)])
        XCTAssertNil(CDLCasePhotoRecordService.record(forFilename: "synthetic.jpg", on: row)?.reportedAt)
    }

    func testIncludesUnsentPhotosForDoctorsInThisSend() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN100", patient: "SYNTHETIC, A0001")
        addPhoto("alpha-receive.jpg", .received, at: makeDate(2026, 9, 28, 15, 30), to: row)

        let plan = makePlan(cases: [row])

        XCTAssertEqual(plan.included.count, 1)
        let item = plan.included[0]
        XCTAssertEqual(item.caseID, row.id)
        XCTAssertEqual(item.filename, "alpha-receive.jpg")
        XCTAssertEqual(item.kind, .received)
        XCTAssertEqual(item.doctorName, "Dr Alpha")
        XCTAssertEqual(item.caseNumber, "CN100")
        XCTAssertEqual(item.patientInfo, "SYNTHETIC, A0001")
        XCTAssertTrue(plan.waiting.isEmpty)
        XCTAssertEqual(plan.expiredCount, 0)
    }

    func testSkipsReportedSkippedUnrecordedRemovedAndDetailPhotos() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN101")
        addPhoto("reported.jpg", .received, at: makeDate(2026, 9, 27, 9, 0), to: row)
        addPhoto("skipped.jpg", .outgoing, at: makeDate(2026, 9, 27, 9, 5), to: row)
        addPhoto("removed.jpg", .received, at: makeDate(2026, 9, 27, 9, 10), to: row)
        CDLCasePhotoRecordService.stampReported(filenames: ["reported.jpg"], at: makeDate(2026, 9, 28, 7, 0), on: row)
        CDLCasePhotoRecordService.stampSkipped(filenames: ["skipped.jpg"], at: makeDate(2026, 9, 28, 7, 0), on: row)
        addPhoto("detail.jpg", .detail, at: makeDate(2026, 9, 27, 9, 15), to: row)
        // A legacy detail photo has no record. A removed file keeps a stale record.
        row.attachments = ["reported.jpg", "skipped.jpg", "ad-hoc.jpg", "detail.jpg"]

        let plan = makePlan(cases: [row])

        XCTAssertTrue(plan.included.isEmpty)
        XCTAssertTrue(plan.waiting.isEmpty)
        XCTAssertEqual(plan.expiredCount, 0)
    }

    func testPhotosOutsideThisSendWaitWithReason() {
        let forBravo = makeCase(provider: "Dr Bravo", caseNumber: "CN200")
        let forCharlie = makeCase(provider: "Dr Charlie", caseNumber: "CN300")
        let forDelta = makeCase(provider: "Dr Delta", caseNumber: "CN400")
        let forNobody = makeCase(provider: "Dr Zulu", caseNumber: "CN500")
        addPhoto("bravo.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: forBravo)
        addPhoto("charlie.jpg", .received, at: makeDate(2026, 9, 28, 9, 1), to: forCharlie)
        addPhoto("delta.jpg", .outgoing, at: makeDate(2026, 9, 28, 9, 2), to: forDelta)
        addPhoto("nobody.jpg", .received, at: makeDate(2026, 9, 28, 9, 3), to: forNobody)

        let plan = makePlan(cases: [forBravo, forCharlie, forDelta, forNobody])

        XCTAssertTrue(plan.included.isEmpty)
        XCTAssertEqual(plan.waiting.map(\.filename), ["bravo.jpg", "charlie.jpg", "delta.jpg", "nobody.jpg"])
        XCTAssertEqual(plan.waiting.map(\.reason), [
            .doctorNotInReport(doctorName: "Dr Bravo"),
            .doctorHasNoEmail(doctorName: "Dr Charlie"),
            .doctorReportsOff(doctorName: "Dr Delta"),
            .noMatchingDoctor(providerName: "Dr Zulu")
        ])
        XCTAssertEqual(plan.waiting.first?.caseNumber, "CN200")
    }

    func testResendReoffersOnlyPhotosReportedOnTheReportDay() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN102")
        addPhoto("today.jpg", .received, at: makeDate(2026, 9, 28, 16, 0), to: row)
        addPhoto("yesterday.jpg", .received, at: makeDate(2026, 9, 27, 16, 0), to: row)
        CDLCasePhotoRecordService.stampReported(filenames: ["today.jpg"], at: makeDate(2026, 9, 29, 7, 30), on: row)
        CDLCasePhotoRecordService.stampReported(filenames: ["yesterday.jpg"], at: makeDate(2026, 9, 28, 7, 30), on: row)

        XCTAssertTrue(makePlan(cases: [row]).included.isEmpty)
        XCTAssertEqual(makePlan(cases: [row], resend: true).included.map(\.filename), ["today.jpg"])
    }

    func testStopsMentioningPhotosThatExpiredLongAgo() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN103")
        addPhoto("recently-expired.jpg", .received, at: makeDate(2026, 9, 1, 16, 0), to: row)
        addPhoto("long-expired.jpg", .received, at: makeDate(2026, 8, 31, 23, 0), to: row)

        let plan = makePlan(cases: [row])

        XCTAssertTrue(plan.included.isEmpty)
        XCTAssertEqual(plan.expiredCount, 1)
    }

    func testCountsUnsentPhotosOlderThanTheWindowAsExpired() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN104")
        addPhoto("expired.jpg", .received, at: makeDate(2026, 9, 14, 23, 0), to: row)
        addPhoto("in-window.jpg", .received, at: makeDate(2026, 9, 15, 0, 30), to: row)
        addPhoto("old-but-sent.jpg", .received, at: makeDate(2026, 9, 10, 9, 0), to: row)
        CDLCasePhotoRecordService.stampReported(filenames: ["old-but-sent.jpg"], at: makeDate(2026, 9, 11, 7, 0), on: row)

        let plan = makePlan(cases: [row])

        XCTAssertEqual(plan.included.map(\.filename), ["in-window.jpg"])
        XCTAssertEqual(plan.expiredCount, 1)
    }

    func testWindowCountsCalendarDaysAcrossDaylightSavingChange() {
        // US daylight saving time ends on 2026-11-01, so 14 calendar days
        // before 2026-11-10 is 25 hours longer than 14 * 24 hours.
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN105")
        addPhoto("first-hour.jpg", .received, at: makeDate(2026, 10, 27, 0, 30), to: row)

        let plan = makePlan(
            cases: [row],
            reportDate: makeDate(2026, 11, 10, 8, 0)
        )

        XCTAssertEqual(plan.included.map(\.filename), ["first-hour.jpg"])
        XCTAssertEqual(plan.expiredCount, 0)
    }

    func testPastReportDateExcludesLaterPhotos() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN106")
        addPhoto("earlier.jpg", .received, at: makeDate(2026, 9, 27, 12, 0), to: row)
        addPhoto("later.jpg", .received, at: makeDate(2026, 9, 29, 7, 0), to: row)

        let plan = makePlan(cases: [row], reportDate: makeDate(2026, 9, 28, 8, 0))

        XCTAssertEqual(plan.included.map(\.filename), ["earlier.jpg"])
        XCTAssertTrue(plan.waiting.isEmpty)
        XCTAssertEqual(plan.expiredCount, 0)
    }

    func testPhotosFollowTheCaseCurrentDoctor() {
        let row = makeCase(provider: "Dr Bravo", caseNumber: "CN107")
        addPhoto("moved.jpg", .outgoing, at: makeDate(2026, 9, 28, 10, 0), to: row)
        row.provider = "Dr Alpha"

        XCTAssertEqual(makePlan(cases: [row]).included.map(\.doctorName), ["Dr Alpha"])
    }

    func testAmbiguousProviderWaitsAsUnmatched() {
        let jane = DoctorContact(name: "Dr Jane Smith", emailTo: "jane@example.com")
        let john = DoctorContact(name: "Dr John Smith", emailTo: "john@example.com")
        let row = makeCase(provider: "Smith", caseNumber: "CN108")
        addPhoto("smith.jpg", .received, at: makeDate(2026, 9, 28, 10, 0), to: row)

        let plan = CasePhotoReportPlanner.plan(
            cases: [row],
            reportDoctors: [jane, john],
            allDoctors: [jane, john],
            reportDate: reportDate,
            includeReportedOnReportDay: false,
            doctorActivity: .init(entries: [], contacts: []),
            timeZone: timeZone
        )

        XCTAssertTrue(plan.included.isEmpty)
        XCTAssertEqual(plan.waiting.map(\.reason), [.noMatchingDoctor(providerName: "Smith")])
    }

    func testDuplicateDoctorContactsUseTheReportSection() {
        let duplicateWithoutEmail = DoctorContact(name: "Alpha", emailTo: "")
        let row = makeCase(provider: "Alpha", caseNumber: "CN109")
        addPhoto("duplicate.jpg", .received, at: makeDate(2026, 9, 28, 10, 0), to: row)

        let plan = CasePhotoReportPlanner.plan(
            cases: [row],
            reportDoctors: [alpha],
            allDoctors: [duplicateWithoutEmail, alpha],
            reportDate: reportDate,
            includeReportedOnReportDay: false,
            doctorActivity: .init(entries: [], contacts: []),
            timeZone: timeZone
        )

        XCTAssertEqual(plan.included.map(\.doctorName), ["Dr Alpha"])
    }

    func testEachPartialReturnPhotoIsReportedOnce() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN110")
        addPhoto("upper.jpg", .received, at: makeDate(2026, 9, 25, 9, 0), to: row)
        addPhoto("lower.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: row)

        let first = makePlan(cases: [row])
        XCTAssertEqual(first.included.map(\.filename), ["upper.jpg", "lower.jpg"])

        CDLCasePhotoRecordService.stampReported(
            filenames: Set(first.included.map(\.filename)),
            at: makeDate(2026, 9, 29, 7, 45),
            on: row
        )
        XCTAssertTrue(makePlan(cases: [row], reportDate: makeDate(2026, 9, 30, 8, 0)).included.isEmpty)
    }

    func testOrdersByReportDoctorThenCaseNumberThenTime() {
        let bravoCase = makeCase(provider: "Dr Bravo", caseNumber: "CN2")
        let alphaLater = makeCase(provider: "Dr Alpha", caseNumber: "CN10")
        let alphaEarlier = makeCase(provider: "Dr Alpha", caseNumber: "CN9")
        addPhoto("bravo.jpg", .received, at: makeDate(2026, 9, 28, 8, 0), to: bravoCase)
        addPhoto("alpha-10.jpg", .received, at: makeDate(2026, 9, 28, 7, 0), to: alphaLater)
        addPhoto("alpha-9-late.jpg", .outgoing, at: makeDate(2026, 9, 28, 14, 0), to: alphaEarlier)
        addPhoto("alpha-9-early.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: alphaEarlier)

        let plan = makePlan(cases: [bravoCase, alphaLater, alphaEarlier], reportDoctors: [alpha, bravo])

        XCTAssertEqual(
            plan.included.map(\.filename),
            ["alpha-9-early.jpg", "alpha-9-late.jpg", "alpha-10.jpg", "bravo.jpg"]
        )
    }

    func testOldestItemsKeepsDisplayOrder() {
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN111")
        let bravoRow = makeCase(provider: "Dr Bravo", caseNumber: "CN112")
        addPhoto("newest.jpg", .received, at: makeDate(2026, 9, 28, 12, 0), to: row)
        addPhoto("oldest.jpg", .received, at: makeDate(2026, 9, 26, 12, 0), to: bravoRow)
        addPhoto("middle.jpg", .received, at: makeDate(2026, 9, 27, 12, 0), to: row)
        let items = makePlan(cases: [row, bravoRow], reportDoctors: [alpha, bravo]).included

        XCTAssertEqual(items.map(\.filename), ["middle.jpg", "newest.jpg", "oldest.jpg"])
        XCTAssertEqual(CasePhotoReportPlanner.oldestItems(items, limit: 2).map(\.filename), ["middle.jpg", "oldest.jpg"])
        XCTAssertEqual(CasePhotoReportPlanner.oldestItems(items, limit: 5).count, 3)
    }

    func testStatusTextNamesWaitingReasonsAndExpiredPhotos() {
        let ready = makeCase(provider: "Dr Alpha", caseNumber: "CN115")
        let bravoOne = makeCase(provider: "Dr Bravo", caseNumber: "CN116")
        let bravoTwo = makeCase(provider: "Dr Bravo", caseNumber: "CN117")
        let charlieCase = makeCase(provider: "Dr Charlie", caseNumber: "CN118")
        addPhoto("ready.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: ready)
        addPhoto("expired.jpg", .received, at: makeDate(2026, 9, 2, 9, 0), to: ready)
        addPhoto("bravo-1.jpg", .received, at: makeDate(2026, 9, 28, 9, 1), to: bravoOne)
        addPhoto("bravo-2.jpg", .outgoing, at: makeDate(2026, 9, 28, 9, 2), to: bravoTwo)
        addPhoto("charlie.jpg", .received, at: makeDate(2026, 9, 28, 9, 3), to: charlieCase)

        let plan = makePlan(cases: [ready, bravoOne, bravoTwo, charlieCase])

        XCTAssertEqual(
            plan.statusText,
            "Case photos: 1 photo ready for this combined report. 3 waiting: 2 doctor not in this report, 1 doctor has no report email. 1 unsent photo passed the 14-day limit and will not be sent."
        )
        XCTAssertEqual(
            CasePhotoReportPlan(included: [], waiting: [], expiredCount: 0).statusText,
            "Case photos: 0 photos ready for this combined report."
        )
    }

    func testStampReportedMarksOnlyPlannedPhotosAndLeavesCaseTimestamps() {
        let updatedAt = makeDate(2026, 9, 28, 17, 0)
        let row = makeCase(provider: "Dr Alpha", caseNumber: "CN113")
        row.updatedAt = updatedAt
        addPhoto("sent.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: row)
        let items = makePlan(cases: [row]).included
        addPhoto("added-after-preparing.jpg", .received, at: makeDate(2026, 9, 29, 7, 50), to: row)
        let deletedCase = makeCase(provider: "Dr Alpha", caseNumber: "CN114")
        addPhoto("deleted.jpg", .received, at: makeDate(2026, 9, 28, 9, 0), to: deletedCase)
        let plannedWithDeleted = items + makePlan(cases: [deletedCase]).included
        let sentAt = makeDate(2026, 9, 29, 8, 5)

        let stamped = CasePhotoReportPlanner.stampReported(plannedWithDeleted, in: [row], at: sentAt)

        XCTAssertEqual(stamped, [row.id])
        XCTAssertTrue(CasePhotoReportPlanner.stampReported(plannedWithDeleted, in: [row], at: sentAt).isEmpty)
        XCTAssertEqual(CDLCasePhotoRecordService.record(forFilename: "sent.jpg", on: row)?.reportedAt, sentAt)
        XCTAssertNil(CDLCasePhotoRecordService.record(forFilename: "added-after-preparing.jpg", on: row)?.reportedAt)
        XCTAssertNil(CDLCasePhotoRecordService.record(forFilename: "deleted.jpg", on: deletedCase)?.reportedAt)
        XCTAssertEqual(row.updatedAt, updatedAt)
    }

    func testByteBudgetPrefersSmallFilesAndRejectsTooManyPhotos() {
        XCTAssertEqual(CasePhotoReportPolicy.perPhotoByteBudget(photoCount: 1), CasePhotoReportPolicy.maxPhotoBytes)
        XCTAssertEqual(CasePhotoReportPolicy.perPhotoByteBudget(photoCount: 20), (4_800_000 - 250_000) / 20)
        XCTAssertEqual(CasePhotoReportPolicy.perPhotoByteBudget(photoCount: 60), CasePhotoReportPolicy.minPhotoBytes)
        XCTAssertNil(CasePhotoReportPolicy.perPhotoByteBudget(photoCount: 0))
        XCTAssertNil(CasePhotoReportPolicy.perPhotoByteBudget(photoCount: CasePhotoReportPolicy.maxPhotoCount + 1))
        XCTAssertLessThanOrEqual(
            CasePhotoReportPolicy.maxPhotoCount * CasePhotoReportPolicy.minPhotoBytes + CasePhotoReportPolicy.documentOverheadBytes,
            CasePhotoReportPolicy.maxAttachmentBytes
        )
    }

    private func makePlan(
        cases: [CDLCaseLog],
        reportDoctors: [DoctorContact]? = nil,
        reportDate: Date? = nil,
        resend: Bool = false
    ) -> CasePhotoReportPlan {
        CasePhotoReportPlanner.plan(
            cases: cases,
            reportDoctors: reportDoctors ?? [alpha],
            allDoctors: [alpha, bravo, charlie, delta],
            reportDate: reportDate ?? self.reportDate,
            includeReportedOnReportDay: resend,
            doctorActivity: .init(entries: [], contacts: []),
            timeZone: timeZone
        )
    }

    private func makeCase(provider: String, caseNumber: String, patient: String = "SYNTHETIC, S0000") -> CDLCaseLog {
        CDLCaseLog(
            direction: "Incoming",
            status: "completed",
            provider: provider,
            patientId: patient,
            caseType: "Crown",
            docCaseId: caseNumber
        )
    }

    private func addPhoto(_ filename: String, _ kind: CDLCasePhotoKind, at recordedAt: Date, to row: CDLCaseLog) {
        row.attachments = (row.attachments ?? []) + [filename]
        XCTAssertTrue(CDLCasePhotoRecordService.appendRecord(filename: filename, kind: kind, recordedAt: recordedAt, to: row))
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))!
    }
}
