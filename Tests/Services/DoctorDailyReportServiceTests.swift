import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class DoctorDailyReportServiceTests: XCTestCase {

    func testInactiveIdentityGroupGetsNoSnapshotAndCasesDoNotRouteToActiveNeighbor() throws {
        let inactive = DoctorContact(name: "Dr Zuri Bramble", emailTo: "inactive@example.test")
        let duplicate = DoctorContact(name: "ZURI BRAMBLE DDS", emailTo: "duplicate@example.test")
        let active = DoctorContact(name: "Dr Kian Bramble", emailTo: "active@example.test")
        let doctors = [inactive, duplicate, active]
        let entry = InactiveDoctorEntry(contactID: inactive.id, identityKey: "ZURI BRAMBLE",
                                        displayName: inactive.name, markedInactiveAt: .distantPast)
        let activity = DoctorActivityResolver(entries: [entry], contacts: doctors)
        let cases = [
            CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: duplicate.name,
                       patientId: "TEST, F0001", caseType: "Crown", docCaseId: "SYN-201"),
            CDLCaseLog(direction: "Outgoing", status: "at-CDL", provider: active.name,
                       patientId: "TEST, F0002", caseType: "Crown", docCaseId: "SYN-202")
        ]
        let snapshots = DoctorDailyReportService.buildSendableSnapshots(
            doctors: doctors, cases: cases, logs: [], reportDate: .now, resendOverride: true,
            isInactive: activity.isInactive,
            isInactiveProvider: activity.isInactive(providerName:)
        )
        XCTAssertEqual(snapshots.map(\.doctor.id), [active.id])
        XCTAssertEqual(try XCTUnwrap(snapshots.first).atCDL.map(\.caseNumber), ["SYN-202"])
        let report = DoctorDailyReportService.buildConsolidatedReport(snapshots: snapshots, reportDate: .now)
        XCTAssertEqual(report?.bccRecipients, ["active@example.test"])
    }

    func testBuildSnapshotClassifiesReceivedAtCDLAndLateWithoutDuplicates() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 2, day: 27, hour: 10, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr BV", emailTo: "bv@example.com", preferredTimezone: "America/Chicago")

        let duplicateID = UUID()
        let received = CDLCaseLog(
            id: duplicateID,
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr BV",
            patientId: "REDACTED",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 25, hour: 9, minute: 0, timeZone: timeZone),
            receivedFromCdlAt: makeDate(year: 2026, month: 2, day: 27, hour: 8, minute: 0, timeZone: timeZone),
            docCaseId: "CN100001-1",
            requestedReturnDate: makeDate(year: 2026, month: 2, day: 28, hour: 0, minute: 0, timeZone: timeZone)
        )
        // Same UUID to validate dedupe logic.
        let receivedDuplicate = CDLCaseLog(
            id: duplicateID,
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr BV",
            patientId: "REDACTED",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 25, hour: 9, minute: 0, timeZone: timeZone),
            receivedFromCdlAt: makeDate(year: 2026, month: 2, day: 27, hour: 8, minute: 0, timeZone: timeZone),
            docCaseId: "CN100001-1",
            requestedReturnDate: makeDate(year: 2026, month: 2, day: 28, hour: 0, minute: 0, timeZone: timeZone)
        )
        let atCDL = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr BV",
            patientId: "REDACTED",
            caseType: "Bridge",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 26, hour: 12, minute: 0, timeZone: timeZone),
            docCaseId: "CN200002-1",
            requestedReturnDate: makeDate(year: 2026, month: 3, day: 2, hour: 0, minute: 0, timeZone: timeZone)
        )
        let late = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr BV",
            patientId: "REDACTED",
            caseType: "Denture",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 10, hour: 12, minute: 0, timeZone: timeZone),
            docCaseId: "CN300003-1",
            requestedReturnDate: makeDate(year: 2026, month: 2, day: 20, hour: 0, minute: 0, timeZone: timeZone)
        )
        let otherDoctor = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Other",
            patientId: "REDACTED",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 26, hour: 12, minute: 0, timeZone: timeZone),
            docCaseId: "CN900009-1",
            requestedReturnDate: makeDate(year: 2026, month: 3, day: 1, hour: 0, minute: 0, timeZone: timeZone)
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [received, receivedDuplicate, atCDL, late, otherDoctor],
            reportDate: reportDate,
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.receivedToday.count, 1)
        XCTAssertEqual(snapshot.atCDL.count, 2)
        XCTAssertEqual(snapshot.lateCases.count, 1)
        XCTAssertEqual(Set(snapshot.atCDL.map(\.caseNumber)).count, snapshot.atCDL.count)
        XCTAssertTrue(snapshot.textBody.contains("Over CDL Standard"))
        XCTAssertNotNil(snapshot.textBody.range(of: #"workdays? over standard"#, options: .regularExpression))
        XCTAssertFalse(snapshot.textBody.contains("workdays late"))
    }

    func testBuildSnapshotUsesComboCaseMixForTurnaroundStandard() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 4, day: 24, hour: 10, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr Combo", emailTo: "combo@example.com", preferredTimezone: "America/Chicago")
        let comboProduct = "Denture upper and lower partial denture"
        let completedCombo = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 24, hour: 9, minute: 0, timeZone: timeZone),
            direction: "Incoming",
            status: "completed",
            provider: "Dr Combo",
            patientId: "REDACTED",
            caseType: "RPD",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 6, hour: 9, minute: 0, timeZone: timeZone),
            receivedFromCdlAt: makeDate(year: 2026, month: 4, day: 24, hour: 9, minute: 0, timeZone: timeZone),
            completedAt: makeDate(year: 2026, month: 4, day: 24, hour: 9, minute: 0, timeZone: timeZone),
            docCaseId: "CN400004-1",
            product: comboProduct,
            requestedReturnDate: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0, timeZone: timeZone)
        )
        let openCombo = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 6, hour: 9, minute: 0, timeZone: timeZone),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Combo",
            patientId: "REDACTED",
            caseType: "RPD",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 6, hour: 9, minute: 0, timeZone: timeZone),
            docCaseId: "CN500005-1",
            product: comboProduct,
            requestedReturnDate: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0, timeZone: timeZone)
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [completedCombo, openCombo],
            reportDate: reportDate,
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.atCDL.first?.workSummary, CDLCaseClassificationService.dentureRPDComboCaseType)
        XCTAssertEqual(snapshot.lateCases.count, 0)
        XCTAssertTrue(snapshot.textBody.contains(CDLCaseClassificationService.dentureRPDComboCaseType))
        XCTAssertTrue(snapshot.htmlBody.contains(CDLCaseClassificationService.dentureRPDComboCaseType))
    }

    func testPartialComboReturnShowsReceivedComponentAndOutstandingComponent() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 4, day: 24, hour: 10, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr Combo", emailTo: "combo@example.com", preferredTimezone: "America/Chicago")
        let combo = CDLCaseLog(
            date: makeDate(year: 2026, month: 4, day: 6, hour: 9, minute: 0, timeZone: timeZone),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Combo",
            patientId: "REDACTED",
            caseType: "RPD",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 6, hour: 9, minute: 0, timeZone: timeZone),
            docCaseId: "CN600006-1",
            product: "Denture upper and lower partial denture",
            requestedReturnDate: makeDate(year: 2026, month: 5, day: 1, hour: 0, minute: 0, timeZone: timeZone)
        )
        let upperDenture = CDLCaseComponentService.expectedComponents(for: combo)[0]
        XCTAssertTrue(
            CDLCaseComponentService.recordPartialReturn(
                componentKey: upperDenture.key,
                on: combo,
                receivedAt: makeDate(year: 2026, month: 4, day: 24, hour: 8, minute: 30, timeZone: timeZone),
                note: "Only the upper denture came back."
            )
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [combo],
            reportDate: reportDate,
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.receivedToday.count, 1)
        XCTAssertEqual(snapshot.receivedToday.first?.status, "PARTIAL RETURN")
        XCTAssertTrue(snapshot.receivedToday.first?.workSummary.contains("Upper denture received") ?? false)
        XCTAssertTrue(snapshot.receivedToday.first?.workSummary.contains("Lower partial/RPD outstanding") ?? false)
        XCTAssertEqual(snapshot.atCDL.count, 1)
        XCTAssertEqual(snapshot.atCDL.first?.status, "PARTIAL-RETURN")
        XCTAssertTrue(snapshot.atCDL.first?.workSummary.contains(CDLCaseClassificationService.dentureRPDComboCaseType) ?? false)
        XCTAssertTrue(snapshot.atCDL.first?.workSummary.contains("Lower partial/RPD outstanding") ?? false)
        XCTAssertNil(combo.receivedFromCdlAt)
        XCTAssertTrue(snapshot.textBody.contains("Partial return"))
        XCTAssertTrue(snapshot.textBody.contains("Lower partial/RPD outstanding"))
        XCTAssertTrue(snapshot.htmlBody.contains("Upper denture received"))
        XCTAssertTrue(snapshot.htmlBody.contains("Lower partial/RPD outstanding"))
    }

    func testBuildSnapshotUsesChicagoDayBoundaries() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 2, day: 27, hour: 12, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr TZ", emailTo: "tz@example.com", preferredTimezone: "America/Chicago")

        let justBeforeDay = CDLCaseLog(
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr TZ",
            patientId: "REDACTED",
            caseType: "Crown",
            receivedFromCdlAt: makeDate(year: 2026, month: 2, day: 26, hour: 23, minute: 59, timeZone: timeZone),
            docCaseId: "CN111111-1"
        )
        let inDay = CDLCaseLog(
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr TZ",
            patientId: "REDACTED",
            caseType: "Crown",
            receivedFromCdlAt: makeDate(year: 2026, month: 2, day: 27, hour: 0, minute: 1, timeZone: timeZone),
            docCaseId: "CN222222-1"
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [justBeforeDay, inDay],
            reportDate: reportDate,
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.receivedToday.map(\.caseNumber), ["CN222222-1"])
    }

    func testReportIncludesPatientInfoInEmailBody() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 2, day: 27, hour: 12, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr Patient", emailTo: "patient@example.com", preferredTimezone: "America/Chicago")

        let row = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Patient",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 25, hour: 9, minute: 0, timeZone: timeZone),
            docCaseId: "CN555000-1",
            requestedReturnDate: makeDate(year: 2026, month: 2, day: 26, hour: 0, minute: 0, timeZone: timeZone)
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [row],
            reportDate: reportDate,
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.atCDL.first?.patientInfo, "SMITH, J1234")
        XCTAssertTrue(snapshot.htmlBody.contains("SMITH, J1234"))
        XCTAssertTrue(snapshot.htmlBody.contains(DoctorDailyReportService.reportTitle))
        XCTAssertTrue(snapshot.htmlBody.contains("data-label=\"Patient\""))
        XCTAssertTrue(snapshot.htmlBody.contains("@media (max-width: 720px)"))
        XCTAssertTrue(snapshot.textBody.contains("SMITH, J1234"))
        XCTAssertTrue(snapshot.textBody.contains("Case # | Patient | Status"))
        XCTAssertTrue(snapshot.textBody.contains("Turnaround Status"))
        XCTAssertTrue(snapshot.htmlBody.contains("Turnaround Status"))
    }

    func testBuildSnapshotMatchesSurnameOnlyProviderToFullDoctorName() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 4, day: 9, hour: 8, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com", preferredTimezone: "America/Chicago")
        let caseForTran = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Tran",
            patientId: "JOFFRION, J1980",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 8, hour: 10, minute: 0, timeZone: timeZone),
            docCaseId: "CN889906-1",
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 15, hour: 0, minute: 0, timeZone: timeZone)
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [caseForTran],
            reportDate: reportDate,
            allDoctors: [doctor],
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.atCDL.map(\.caseNumber), ["CN889906-1"])
    }

    func testBuildSnapshotMatchesProviderWithMiddleInitialVariant() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 4, day: 9, hour: 8, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Phu Tran", emailTo: "tran@example.com", preferredTimezone: "America/Chicago")
        let caseForTran = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Phu T Tran",
            patientId: "JOFFRION, J1980",
            caseType: "Bridge",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 8, hour: 10, minute: 0, timeZone: timeZone),
            docCaseId: "CN889906-1",
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 15, hour: 0, minute: 0, timeZone: timeZone)
        )

        let snapshot = DoctorDailyReportService.buildSnapshot(
            doctor: doctor,
            cases: [caseForTran],
            reportDate: reportDate,
            allDoctors: [doctor],
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshot.atCDL.map(\.caseNumber), ["CN889906-1"])
    }

    // Contact backfill runs each time the doctor report screen opens. Reports route
    // a case to the single best fuzzy-matching doctor, so an email-less contact
    // minted for a provider spelling like "Tran" would score an exact match, pull
    // the case away from the emailed doctor, and drop it from the combined report.
    func testBackfillKeepsProviderVariantsInExistingDoctorsCombinedReport() throws {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 9, day: 29, hour: 8, minute: 0, timeZone: timeZone)
        let container = try makeInMemoryContainer()
        let context = ModelContext(container)

        context.insert(DoctorContact(name: "Dr Phu Tran", emailTo: "tran@example.com", preferredTimezone: "America/Chicago"))
        context.insert(
            CDLCaseLog(
                date: reportDate,
                direction: "Outgoing",
                status: "at-CDL",
                provider: "Tran",
                patientId: "SYNTHETIC, S0001",
                caseType: "Crown",
                sentToCdlAt: makeDate(year: 2026, month: 9, day: 28, hour: 10, minute: 0, timeZone: timeZone),
                docCaseId: "CN-SYN-1",
                requestedReturnDate: makeDate(year: 2026, month: 10, day: 6, hour: 0, minute: 0, timeZone: timeZone)
            )
        )
        context.insert(
            CDLCaseLog(
                date: reportDate,
                direction: "Outgoing",
                status: "at-CDL",
                provider: "Phu T Tran",
                patientId: "SYNTHETIC, S0002",
                caseType: "Bridge",
                sentToCdlAt: makeDate(year: 2026, month: 9, day: 28, hour: 11, minute: 0, timeZone: timeZone),
                docCaseId: "CN-SYN-2",
                requestedReturnDate: makeDate(year: 2026, month: 10, day: 6, hour: 0, minute: 0, timeZone: timeZone)
            )
        )
        try context.save()

        let created = DoctorContactSyncService.backfillFromCases(in: context)
        let doctors = try context.fetch(FetchDescriptor<DoctorContact>())
        let cases = try context.fetch(FetchDescriptor<CDLCaseLog>())
        let report = DoctorDailyReportService.buildConsolidatedReport(
            doctors: doctors,
            cases: cases,
            logs: [],
            reportDate: reportDate,
            resendOverride: false,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(created, 0)
        XCTAssertEqual(doctors.map(\.name), ["Dr Phu Tran"])
        XCTAssertEqual(report?.snapshots.map(\.doctor.name), ["Dr Phu Tran"])
        XCTAssertEqual(Set(report?.snapshots.first?.atCDL.map(\.caseNumber) ?? []), ["CN-SYN-1", "CN-SYN-2"])
        XCTAssertEqual(report?.bccRecipients, ["tran@example.com"])
    }

    func testGatingSkipsAlreadySentUnlessOverride() {
        let reportDate = Date(timeIntervalSince1970: 1_771_968_800) // 2026-02-27
        let doctor = DoctorContact(name: "Dr Gate", emailTo: "gate@example.com")
        let sentLog = DoctorDailyReportLog(
            doctorID: doctor.id,
            doctorName: doctor.name,
            reportDate: reportDate,
            sentTo: doctor.emailTo,
            status: "sent"
        )

        XCTAssertFalse(
            DoctorDailyReportService.shouldSend(
                doctor: doctor,
                reportDate: reportDate,
                logs: [sentLog],
                resendOverride: false,
                isInactive: { _ in false }
            )
        )
        XCTAssertTrue(
            DoctorDailyReportService.shouldSend(
                doctor: doctor,
                reportDate: reportDate,
                logs: [sentLog],
                resendOverride: true,
                isInactive: { _ in false }
            )
        )
    }

    func testGatingSkipsCanonicalDuplicateDoctorAfterSentLog() {
        let reportDate = Date(timeIntervalSince1970: 1_771_968_800)
        let sentDoctor = DoctorContact(name: "Dr. BV, DDS", emailTo: "bv@example.com")
        let duplicateDoctor = DoctorContact(name: "BV", emailTo: "bv@example.com")
        let sentLog = DoctorDailyReportLog(
            doctorID: sentDoctor.id,
            doctorName: sentDoctor.name,
            reportDate: reportDate,
            sentTo: sentDoctor.emailTo,
            status: "sent"
        )

        XCTAssertFalse(
            DoctorDailyReportService.shouldSend(
                doctor: duplicateDoctor,
                reportDate: reportDate,
                logs: [sentLog],
                resendOverride: false,
                isInactive: { _ in false }
            )
        )
    }

    func testGatingRespectsDoctorToggle() {
        let reportDate = Date(timeIntervalSince1970: 1_771_968_800)
        let doctor = DoctorContact(name: "Dr Off", emailTo: "off@example.com", sendDailyReport: false)
        XCTAssertFalse(
            DoctorDailyReportService.shouldSend(
                doctor: doctor,
                reportDate: reportDate,
                logs: [],
                resendOverride: true,
                isInactive: { _ in false }
            )
        )
    }

    func testSendableSnapshotsDedupesDuplicateDoctorContactsByName() {
        let reportDate = Date(timeIntervalSince1970: 1_771_968_800)
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let drA = DoctorContact(name: "Dr. BV, DDS", emailTo: "a@example.com", preferredTimezone: "America/Chicago")
        let drADuplicate = DoctorContact(name: "BV", emailTo: "a@example.com", preferredTimezone: "America/Chicago")
        let caseForA = CDLCaseLog(
            date: makeDate(year: 2026, month: 2, day: 27, hour: 9, minute: 0, timeZone: timeZone),
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Doctor BV",
            patientId: "REDACTED",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 2, day: 25, hour: 10, minute: 0, timeZone: timeZone),
            docCaseId: "CN900001-1",
            requestedReturnDate: makeDate(year: 2026, month: 3, day: 1, hour: 0, minute: 0, timeZone: timeZone)
        )

        let snapshots = DoctorDailyReportService.buildSendableSnapshots(
            doctors: [drA, drADuplicate],
            cases: [caseForA],
            logs: [],
            reportDate: reportDate,
            resendOverride: false,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(snapshots.count, 1)
        XCTAssertEqual(DoctorDailyReportService.doctorIdentityKey(snapshots[0].doctor.name), "BV")
    }

    func testConsolidatedReportBuildsDoctorIndexAndIncludesDoctorCcRecipients() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 5, day: 4, hour: 8, minute: 0, timeZone: timeZone)
        let drA = DoctorContact(
            name: "Dr Alpha",
            emailTo: "alpha@example.com, shared@example.com",
            emailCC: "assistant@example.com, shared@example.com",
            preferredTimezone: "America/Chicago"
        )
        let drB = DoctorContact(
            name: "Dr Beta",
            emailTo: "beta@example.com, SHARED@example.com",
            emailCC: "assistant@example.com, beta-assistant@example.com",
            preferredTimezone: "America/Chicago"
        )

        let alphaCase = CDLCaseLog(
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr Alpha",
            patientId: "SMITH, J1234",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 5, day: 1, hour: 9, minute: 0, timeZone: timeZone),
            receivedFromCdlAt: makeDate(year: 2026, month: 5, day: 4, hour: 7, minute: 30, timeZone: timeZone),
            docCaseId: "CN-A-1"
        )
        let betaCase = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Beta",
            patientId: "JONES, K5678",
            caseType: "Bridge",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 24, hour: 10, minute: 0, timeZone: timeZone),
            docCaseId: "CN-B-1",
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 28, hour: 0, minute: 0, timeZone: timeZone)
        )

        let report = DoctorDailyReportService.buildConsolidatedReport(
            doctors: [drA, drB],
            cases: [alphaCase, betaCase],
            logs: [],
            reportDate: reportDate,
            resendOverride: false,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )

        XCTAssertEqual(report?.bccRecipients, ["alpha@example.com", "shared@example.com", "beta@example.com"])
        XCTAssertFalse(report?.bccRecipients.contains("assistant@example.com") ?? true)
        XCTAssertEqual(report?.ccRecipients, ["assistant@example.com", "beta-assistant@example.com"])
        XCTAssertEqual(report?.snapshots.map(\.doctor.name), ["Dr Alpha", "Dr Beta"])
        XCTAssertEqual(report?.htmlAttachmentFileName, "CCM-Morning-Doctor-Report-2026-05-04.html")

        let html = report?.htmlBody ?? ""
        XCTAssertTrue(html.contains(DoctorDailyReportService.consolidatedReportTitle))
        XCTAssertTrue(html.contains("Doctor Index"))
        XCTAssertTrue(html.contains("Over Standard"))
        XCTAssertTrue(html.contains("not the requested Due date"))
        XCTAssertTrue(html.contains("Turnaround Status"))
        XCTAssertTrue(html.contains("data-label=\"Doctor\""))
        XCTAssertTrue(html.contains("href=\"#doctor-alpha\""))
        XCTAssertTrue(html.contains("name=\"doctor-alpha\""))
        XCTAssertTrue(html.contains("class=\"doctor-target\""))
        XCTAssertTrue(html.contains("Dr Alpha"))
        XCTAssertTrue(html.contains("Dr Beta"))
        XCTAssertTrue(html.contains("SMITH, J1234"))
        XCTAssertTrue(html.contains("JONES, K5678"))
    }

    func testConsolidatedHTMLMentionsCasePhotosOnlyWhenAttached() throws {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 9, day: 29, hour: 8, minute: 0, timeZone: timeZone)
        let doctor = DoctorContact(name: "Dr Photo", emailTo: "photo@example.com", preferredTimezone: "America/Chicago")
        let row = CDLCaseLog(
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr Photo",
            patientId: "SYNTHETIC, P0001",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 9, day: 22, hour: 9, minute: 0, timeZone: timeZone),
            receivedFromCdlAt: makeDate(year: 2026, month: 9, day: 29, hour: 7, minute: 30, timeZone: timeZone),
            docCaseId: "CN700"
        )
        var report = try XCTUnwrap(
            DoctorDailyReportService.buildConsolidatedReport(
                doctors: [doctor],
                cases: [row],
                logs: [],
                reportDate: reportDate,
                resendOverride: false,
                isInactive: { _ in false },
                isInactiveProvider: { _ in false }
            )
        )

        XCTAssertFalse(report.htmlBody.contains("Case Photos:"))
        XCTAssertFalse(report.htmlBody.contains("class=\"photo-ref\""))

        report.casePhotoCount = 3
        report.casePhotoFileName = "CCM-Case-Photos-2026-09-29.pdf"
        report.casePhotoPages = [row.id: 2]
        let html = report.htmlBody
        XCTAssertTrue(
            html.contains("<strong>Case Photos:</strong> 3 photos in the attached PDF (CCM-Case-Photos-2026-09-29.pdf).")
        )
        XCTAssertTrue(html.contains("CN700<br><span class=\"photo-ref\">Photos: PDF p. 2</span>"))
        XCTAssertTrue(html.contains("show where each case's photos start"))
    }

    // The dispatch screen builds sendable snapshots once and feeds them to the
    // snapshots overload instead of rebuilding them per render, so the two paths
    // have to stay interchangeable.
    func testConsolidatedReportFromPrebuiltSnapshotsMatchesOneShotBuild() {
        let timeZone = TimeZone(identifier: "America/Chicago")!
        let reportDate = makeDate(year: 2026, month: 5, day: 4, hour: 8, minute: 0, timeZone: timeZone)
        let drA = DoctorContact(
            name: "Dr Alpha",
            emailTo: "alpha@example.com",
            emailCC: "assistant@example.com",
            preferredTimezone: "America/Chicago"
        )
        let drADuplicate = DoctorContact(
            name: "Dr. Alpha, DDS",
            emailTo: "",
            preferredTimezone: "America/Chicago"
        )
        let drB = DoctorContact(
            name: "Dr Beta",
            emailTo: "beta@example.com",
            preferredTimezone: "America/Chicago"
        )
        let doctors = [drA, drADuplicate, drB]

        let alphaCase = CDLCaseLog(
            date: reportDate,
            direction: "Incoming",
            status: "completed",
            provider: "Dr Alpha",
            patientId: "SYNTHETIC, S0000",
            caseType: "Crown",
            sentToCdlAt: makeDate(year: 2026, month: 5, day: 1, hour: 9, minute: 0, timeZone: timeZone),
            receivedFromCdlAt: makeDate(year: 2026, month: 5, day: 4, hour: 7, minute: 30, timeZone: timeZone),
            docCaseId: "CN-A-1"
        )
        let betaCase = CDLCaseLog(
            date: reportDate,
            direction: "Outgoing",
            status: "at-CDL",
            provider: "Dr Beta",
            patientId: "SYNTHETIC, S0001",
            caseType: "Bridge",
            sentToCdlAt: makeDate(year: 2026, month: 4, day: 24, hour: 10, minute: 0, timeZone: timeZone),
            docCaseId: "CN-B-1",
            requestedReturnDate: makeDate(year: 2026, month: 4, day: 28, hour: 0, minute: 0, timeZone: timeZone)
        )
        let cases = [alphaCase, betaCase]

        let oneShot = DoctorDailyReportService.buildConsolidatedReport(
            doctors: doctors,
            cases: cases,
            logs: [],
            reportDate: reportDate,
            resendOverride: false,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )

        let sendableSnapshots = DoctorDailyReportService.buildSendableSnapshots(
            doctors: doctors,
            cases: cases,
            logs: [],
            reportDate: reportDate,
            resendOverride: false,
            isInactive: { _ in false },
            isInactiveProvider: { _ in false }
        )
        let twoStep = DoctorDailyReportService.buildConsolidatedReport(
            snapshots: sendableSnapshots,
            reportDate: reportDate
        )

        XCTAssertNotNil(twoStep)
        XCTAssertEqual(twoStep?.snapshots.map(\.doctor.name), oneShot?.snapshots.map(\.doctor.name))
        XCTAssertEqual(twoStep?.snapshots.map(\.doctor.name), ["Dr Alpha", "Dr Beta"])
        XCTAssertEqual(twoStep?.bccRecipients, oneShot?.bccRecipients)
        XCTAssertEqual(twoStep?.ccRecipients, oneShot?.ccRecipients)
        XCTAssertEqual(twoStep?.subject, oneShot?.subject)
        XCTAssertEqual(twoStep?.htmlAttachmentFileName, oneShot?.htmlAttachmentFileName)
        XCTAssertEqual(twoStep?.receivedTodayCount, oneShot?.receivedTodayCount)
        XCTAssertEqual(twoStep?.atCDLCount, oneShot?.atCDLCount)
        XCTAssertEqual(twoStep?.lateCaseCount, oneShot?.lateCaseCount)
    }

    // Identity parsing is memoized because it runs once per doctor/case pair while
    // reports build; repeat and interleaved lookups must keep returning the value
    // a fresh computation would.
    func testDoctorIdentityParsingIsStableAcrossRepeatedCalls() {
        let names = ["Dr. B. Vaughn", "Dr Alpha", "ALPHA", "Dr. Alpha, DDS", "Beta", "Dr Alphonse"]
        let expectedKeys = ["B VAUGHN", "ALPHA", "ALPHA", "ALPHA", "BETA", "ALPHONSE"]

        for (name, expected) in zip(names, expectedKeys) {
            XCTAssertEqual(DoctorDailyReportService.doctorIdentityKey(name), expected)
        }

        for _ in 0 ..< 3 {
            for (name, expected) in zip(names, expectedKeys).reversed() {
                XCTAssertEqual(DoctorDailyReportService.doctorIdentityKey(name), expected)
            }
        }

        for _ in 0 ..< 3 {
            XCTAssertEqual(DoctorDailyReportService.doctorMatchScore("Dr Alpha", "ALPHA"), 100)
            XCTAssertEqual(DoctorDailyReportService.doctorMatchScore("Dr Alpha", "Dr. Alpha, DDS"), 100)
            XCTAssertEqual(DoctorDailyReportService.doctorMatchScore("Dr Alpha", "Dr Alphonse"), 0)
            XCTAssertEqual(DoctorDailyReportService.doctorMatchScore("Dr Alpha", "Dr Beta"), 0)
            XCTAssertEqual(DoctorDailyReportService.doctorMatchScore("Dr B Vaughn", "Vaughn"), 70)
        }
    }

    func testParseEmailList() {
        // Nil and empty cases
        XCTAssertEqual(DoctorDailyReportService.parseEmailList(nil), [])
        XCTAssertEqual(DoctorDailyReportService.parseEmailList(""), [])
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("   "), [])

        // Single valid email
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("test@example.com"), ["test@example.com"])
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("  test@example.com  "), ["test@example.com"])

        // Multiple valid emails
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("a@b.com,b@c.com"), ["a@b.com", "b@c.com"])
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("a@b.com , b@c.com "), ["a@b.com", "b@c.com"])
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("a@b.com\n, b@c.com\r\n, c@d.com"), ["a@b.com", "b@c.com", "c@d.com"])

        // Mixed valid and invalid
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("a@b.com, NOT-AN-EMAIL, c@d.com"), ["a@b.com", "c@d.com"])
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("invalid, , also.invalid@"), [])

        // Case insensitivity
        XCTAssertEqual(DoctorDailyReportService.parseEmailList("USER@DOMAIN.COM, lower@example.org"), ["USER@DOMAIN.COM", "lower@example.org"])
    }

    private func makeInMemoryContainer() throws -> ModelContainer {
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

    private func makeDate(
        year: Int,
        month: Int,
        day: Int,
        hour: Int,
        minute: Int,
        timeZone: TimeZone
    ) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let components = DateComponents(
            timeZone: timeZone,
            year: year,
            month: month,
            day: day,
            hour: hour,
            minute: minute
        )
        return calendar.date(from: components)!
    }
}
