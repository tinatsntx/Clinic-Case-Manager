import XCTest
@testable import ClinicCaseManagerAgent

/// Production counting has to be fair between doctors, so these cover the ways a
/// raw row count overstates work: duplicate entry, remakes entered as new cases,
/// and one patient's treatment split across several rows.
final class DoctorProductionStatsServiceTests: XCTestCase {
    private let timeZone = TimeZone(identifier: "America/Chicago")!

    func testSameCaseNumberEnteredTwiceCountsOnce() {
        let first = makeCase(caseNumber: "CN-1001", patientId: "SYNTHETIC, S0000", day: 3)
        let duplicate = makeCase(caseNumber: "CN-1001", patientId: "SYNTHETIC, S0000", day: 5)

        let deduped = DoctorProductionStatsService.dedupedProductionRows([first, duplicate])

        XCTAssertEqual(deduped.count, 1)
        XCTAssertEqual(deduped.first?.id, first.id, "The earliest entry should be the one that counts")
    }

    func testCaseNumberDedupeIgnoresSpacingAndCase() {
        let first = makeCase(caseNumber: "cn-1001 ", patientId: "SYNTHETIC, S0000", day: 3)
        let duplicate = makeCase(caseNumber: "CN-1001", patientId: "SYNTHETIC, S0000", day: 4)

        XCTAssertEqual(DoctorProductionStatsService.dedupedProductionRows([first, duplicate]).count, 1)
    }

    func testRowsWithoutCaseNumbersStayDistinct() {
        let first = makeCase(caseNumber: nil, patientId: "SYNTHETIC, S0000", day: 3)
        let second = makeCase(caseNumber: nil, patientId: "SYNTHETIC, S0001", day: 4)

        XCTAssertEqual(DoctorProductionStatsService.dedupedProductionRows([first, second]).count, 2)
    }

    func testOnePatientAcrossThreeCasesCountsOnePatientAndTwoRemakes() {
        let original = makeCase(caseNumber: "CN-2001", patientId: "SYNTHETIC, S0000", day: 1)
        let statusTagged = makeCase(caseNumber: "CN-2002", patientId: "SYNTHETIC, S0000", day: 2, status: "rework")
        let keywordTagged = makeCase(
            caseNumber: "CN-2003",
            patientId: "SYNTHETIC, S0000",
            day: 3,
            rxInstructionsRaw: "Please remake, shade did not match"
        )
        let rows = [original, statusTagged, keywordTagged]

        XCTAssertEqual(DoctorProductionStatsService.distinctPatientCount(cdlRows: rows), 1)
        XCTAssertEqual(DoctorProductionStatsService.reworkCount(in: rows), 2)
        XCTAssertEqual(DoctorProductionStatsService.dedupedProductionRows(rows).count, 3)
    }

    // The workflow overwrites the intake "rework" status, so a finished remake
    // has to be recognizable from the text saved on the row.
    func testCompletedRemakeIsStillClassifiedAsRework() {
        let row = makeCase(
            caseNumber: "CN-3001",
            patientId: "SYNTHETIC, S0002",
            day: 2,
            status: "completed",
            chartingNotesRaw: "Re-do of previous crown"
        )

        XCTAssertTrue(DoctorProductionStatsService.isReworkProduction(row))
    }

    func testReworkKeywordVariantsAreRecognized() {
        for phrase in ["redo", "re-do", "redone", "remake", "re make", "rework", "re-work"] {
            let row = makeCase(
                caseNumber: "CN-\(phrase)",
                patientId: "SYNTHETIC, S0003",
                day: 2,
                rxInstructionsRaw: "Patient returned, \(phrase) requested"
            )
            XCTAssertTrue(
                DoctorProductionStatsService.isReworkProduction(row),
                "\(phrase) should classify as rework"
            )
        }
    }

    func testOrdinaryCaseIsNotRework() {
        let row = makeCase(
            caseNumber: "CN-4001",
            patientId: "SYNTHETIC, S0004",
            day: 2,
            rxInstructionsRaw: "Full upper denture, standard delivery"
        )

        XCTAssertFalse(DoctorProductionStatsService.isReworkProduction(row))
    }

    // A single combo case is one case for one patient however many components
    // it carries.
    func testComboCaseCountsAsOneCaseForOnePatient() {
        let row = makeCase(
            caseNumber: "CN-5001",
            patientId: "SYNTHETIC, S0005",
            day: 2,
            caseType: CDLCaseClassificationService.dentureRPDComboCaseType
        )

        XCTAssertEqual(DoctorProductionStatsService.dedupedProductionRows([row]).count, 1)
        XCTAssertEqual(DoctorProductionStatsService.distinctPatientCount(cdlRows: [row]), 1)
    }

    // Unreadable identifiers must remain visible as data gaps without being
    // invented as separate people in an executive patient count.
    func testUnreadablePatientIdentifiersAreExcludedAndReportedAsGaps() {
        let first = makeCase(caseNumber: "CN-6001", patientId: "UNKNOWN", day: 2)
        let second = makeCase(caseNumber: "CN-6002", patientId: "UNKNOWN", day: 3)
        let empty = makeCase(caseNumber: "CN-6003", patientId: "", day: 4)

        let rows = [first, second, empty]
        XCTAssertEqual(DoctorProductionStatsService.distinctPatientCount(cdlRows: rows), 0)
        XCTAssertEqual(DoctorProductionStatsService.unresolvedPatientCaseCount(in: rows), 3)
    }

    func testPatientKeyMatchesAcrossStoredIdentifierShapes() {
        XCTAssertEqual(
            DoctorProductionStatsService.normalizedPatientKey("SYNTHETIC, S0000"),
            DoctorProductionStatsService.normalizedPatientKey("SYNTHETIC S 0000")
        )
        XCTAssertEqual(DoctorProductionStatsService.normalizedPatientKey("SYNTHETIC, S0000"), "SYNTHETIC|0000")
        XCTAssertNil(DoctorProductionStatsService.normalizedPatientKey("SYNTHETIC"))
        XCTAssertNil(DoctorProductionStatsService.normalizedPatientKey("UNKNOWN"))
    }

    func testSamePatientInCDLAndLabCountsOnce() {
        let cdlRow = makeCase(caseNumber: "CN-7001", patientId: "SYNTHETIC, S0006", day: 2)
        let labRow = LabWorkLog(
            receivedAt: makeDate(day: 2),
            doctorName: "Dr Alpha",
            patientDisplayKey: "SYNTHETIC S 0006",
            taskTypeKeys: [LabWorkTaskType.dentureRepair.rawValue]
        )

        XCTAssertEqual(
            DoctorProductionStatsService.distinctPatientCount(cdlRows: [cdlRow], labRows: [labRow]),
            1
        )
    }

    func testLabRowsWithUnreadableDisplayKeyUsePatientRecordIDForDedupe() {
        let patientRecordID = UUID()
        let first = LabWorkLog(
            receivedAt: makeDate(day: 2),
            doctorName: "Dr Alpha",
            patientDisplayKey: "SYNTHETIC",
            patientRecordID: patientRecordID,
            taskTypeKeys: [LabWorkTaskType.dentureRepair.rawValue]
        )
        let second = LabWorkLog(
            receivedAt: makeDate(day: 3),
            doctorName: "Dr Alpha",
            patientDisplayKey: "SYNTHETIC",
            patientRecordID: patientRecordID,
            taskTypeKeys: [LabWorkTaskType.customTray.rawValue]
        )

        XCTAssertEqual(
            DoctorProductionStatsService.patientProductionKey(forLab: first),
            DoctorProductionStatsService.patientProductionKey(forLab: second)
        )
        XCTAssertEqual(DoctorProductionStatsService.distinctPatientCount(cdlRows: [], labRows: [first, second]), 1)
    }

    // Bench repairs are legitimate first-time lab production and are already
    // reported separately as repair volume.
    func testLabRepairWorkIsNotCountedAsRework() {
        let labRow = LabWorkLog(
            receivedAt: makeDate(day: 2),
            doctorName: "Dr Alpha",
            patientDisplayKey: "SYNTHETIC S 0007",
            taskTypeKeys: [LabWorkTaskType.dentureRepair.rawValue]
        )

        XCTAssertFalse(labRow.asReportWorkItem(now: makeDate(day: 3)).isRework)
    }

    private func makeCase(
        caseNumber: String?,
        patientId: String,
        day: Int,
        status: String = "at-CDL",
        caseType: String = "Crown",
        rxInstructionsRaw: String? = nil,
        chartingNotesRaw: String? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            date: makeDate(day: day),
            direction: "Outgoing",
            status: status,
            provider: "Dr Alpha",
            patientId: patientId,
            caseType: caseType,
            sentToCdlAt: makeDate(day: day),
            docCaseId: caseNumber,
            rxInstructionsRaw: rxInstructionsRaw,
            chartingNotesRaw: chartingNotesRaw
        )
    }

    private func makeDate(day: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar.date(
            from: DateComponents(timeZone: timeZone, year: 2026, month: 6, day: day, hour: 9, minute: 0)
        )!
    }
}
