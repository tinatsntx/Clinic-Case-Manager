import XCTest
@testable import ClinicCaseManagerAgent

final class CDLTurnaroundPolicyServiceTests: XCTestCase {
    func testDefaultRuleIsElevenWorkdaysAndIgnoresRequestedReturnForOverdue() {
        let policy = makePolicy()
        let row = makeCase(
            caseType: "Crown",
            sent: makeDate(2026, 6, 1),
            requestedReturn: makeDate(2026, 6, 3)
        )

        XCTAssertEqual(policy.configuredWorkdays(forCaseType: "Crown"), 11)
        XCTAssertFalse(policy.isOverdueAtCDL(row, asOf: makeDate(2026, 6, 16), calendar: calendar))
        XCTAssertTrue(policy.isOverdueAtCDL(row, asOf: makeDate(2026, 6, 17), calendar: calendar))
    }

    func testCaseTypeOverrideControlsOverdueRule() {
        let policy = makePolicy()
        policy.setCaseTypeOverride(caseType: "Crown", workdays: 3)
        let row = makeCase(caseType: "Crown", sent: makeDate(2026, 6, 1))

        XCTAssertEqual(policy.configuredWorkdays(forCaseType: "Crown"), 3)
        XCTAssertTrue(policy.isOverdueAtCDL(row, asOf: makeDate(2026, 6, 5), calendar: calendar))
    }

    func testCompletedAverageExtendsEffectiveRuleForCaseType() {
        let policy = makePolicy()
        let completed = makeCase(
            caseType: "Crown",
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 23),
            completed: makeDate(2026, 4, 23)
        )
        let open = makeCase(caseType: "Crown", sent: makeDate(2026, 4, 6))

        XCTAssertEqual(policy.effectiveWorkdays(forCaseType: "Crown", comparisonRows: [completed, open]), 13)
        let summary = policy.policySummaries(from: [completed, open]).first { $0.displayName == "Crown" }
        XCTAssertEqual(summary?.completedSampleCount, 1)
        XCTAssertEqual(summary?.averageCompletedWorkdays, 13)
        XCTAssertEqual(summary?.effectiveWorkdays, 13)
        XCTAssertFalse(policy.isOverdueAtCDL(open, asOf: makeDate(2026, 4, 23), calendar: calendar, comparisonRows: [completed, open]))
        XCTAssertTrue(policy.isOverdueAtCDL(open, asOf: makeDate(2026, 4, 24), calendar: calendar, comparisonRows: [completed, open]))
    }

    func testDenturePartialComboUsesOwnTurnaroundAverage() {
        let policy = makePolicy()
        let comboProduct = "Denture upper and lower partial denture"
        let completedCombo = makeCase(
            caseType: "RPD",
            product: comboProduct,
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 24),
            completed: makeDate(2026, 4, 24)
        )
        let openCombo = makeCase(
            caseType: "RPD",
            product: comboProduct,
            sent: makeDate(2026, 4, 6)
        )

        XCTAssertEqual(
            CDLTurnaroundPolicyService.turnaroundCaseType(for: openCombo),
            CDLCaseClassificationService.dentureRPDComboCaseType
        )
        XCTAssertEqual(policy.effectiveWorkdays(for: openCombo, comparisonRows: [completedCombo, openCombo]), 14)
        XCTAssertFalse(policy.isOverdueAtCDL(openCombo, asOf: makeDate(2026, 4, 24), calendar: calendar, comparisonRows: [completedCombo, openCombo]))
        XCTAssertTrue(policy.isOverdueAtCDL(openCombo, asOf: makeDate(2026, 4, 27), calendar: calendar, comparisonRows: [completedCombo, openCombo]))
    }

    func testPartialComboReturnKeepsCaseOpenUntilFinalComponentReturns() {
        let comboProduct = "Denture upper and lower partial denture"
        let row = makeCase(
            caseType: "RPD",
            product: comboProduct,
            sent: makeDate(2026, 4, 6)
        )
        let components = CDLCaseComponentService.expectedComponents(for: row)
        row.notes = "Original note  "

        XCTAssertEqual(components.map(\.label), ["Upper denture", "Lower partial/RPD"])
        XCTAssertTrue(
            CDLCaseComponentService.recordPartialReturn(
                componentKey: components[0].key,
                on: row,
                receivedAt: makeDate(2026, 4, 16),
                note: "  Upper came back first.\r\n  Inspect the model. \t\r\n"
            )
        )

        XCTAssertEqual(row.status, CDLCaseComponentService.partialReturnStatus)
        XCTAssertEqual(row.direction, "Outgoing")
        XCTAssertNil(row.receivedFromCdlAt)
        XCTAssertNil(row.completedAt)
        XCTAssertEqual(CDLCaseComponentService.outstandingComponents(for: row).map(\.label), ["Lower partial/RPD"])
        let expectedPartialNotes = "Original note  \n\n"
            + "[Component received] Upper denture received; keep case pin open. Waiting on Lower partial/RPD."
            + "   Upper came back first.\r\n  Inspect the model. \t\r\n"
        XCTAssertEqual(row.notes, expectedPartialNotes)

        let remaining = CDLCaseComponentService.outstandingComponents(for: row)[0]
        XCTAssertTrue(
            CDLCaseComponentService.recordPartialReturn(
                componentKey: remaining.key,
                on: row,
                receivedAt: makeDate(2026, 4, 20),
                note: "  Lower came back today.\r\n  Notify the fictional clinic. \t\r\n"
            )
        )

        XCTAssertEqual(row.status, "completed")
        XCTAssertEqual(row.direction, "Incoming")
        XCTAssertNotNil(row.receivedFromCdlAt)
        XCTAssertNotNil(row.completedAt)
        XCTAssertTrue(CDLCaseComponentService.outstandingComponents(for: row).isEmpty)
        XCTAssertEqual(
            row.notes,
            expectedPartialNotes + "\n\n"
                + "[Component received] Lower partial/RPD received. All combo components are now back from CDL."
                + "   Lower came back today.\r\n  Notify the fictional clinic. \t\r\n"
        )
    }

    func testCachedTurnaroundCaseTypeMatchesClassification() {
        let inputs: [(String?, String?)] = [
            (nil, nil), (nil, ""), ("", nil), ("", ""), ("Complete Denture", nil),
            (nil, "rpd"), ("Partial", "Complete Denture"), ("Night guard", "  "), (" ", "Retainer")
        ]
        for (product, caseType) in inputs {
            let expected = CDLCaseClassificationService.reportableCaseMixLabel(product: product, caseType: caseType)
                ?? CDLTurnaroundPolicyService.displayCaseType(caseType)
            for _ in 0..<2 {
                XCTAssertEqual(
                    CDLTurnaroundPolicyService.turnaroundCaseType(product: product, caseType: caseType),
                    expected,
                    "\(String(describing: product)) / \(String(describing: caseType))"
                )
            }
        }
    }

    func testEvaluationContextMatchesPerCallOverduePolicy() {
        let policy = makePolicy()
        let completed = makeCase(
            caseType: "Crown",
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 23),
            completed: makeDate(2026, 4, 23)
        )
        let open = makeCase(caseType: "Crown", sent: makeDate(2026, 4, 6))
        let rows = [completed, open]
        let evaluationContext = policy.evaluationContext(comparisonRows: rows)

        XCTAssertEqual(
            policy.effectiveWorkdays(forCaseType: "Crown", evaluationContext: evaluationContext),
            policy.effectiveWorkdays(forCaseType: "Crown", comparisonRows: rows)
        )
        XCTAssertEqual(
            policy.isOverdueAtCDL(open, asOf: makeDate(2026, 4, 24), calendar: calendar, evaluationContext: evaluationContext),
            policy.isOverdueAtCDL(open, asOf: makeDate(2026, 4, 24), calendar: calendar, comparisonRows: rows)
        )
    }

    func testLateBusinessDaysMatchesEvaluationContextPath() {
        let policy = makePolicy()
        let completed = makeCase(
            caseType: "Crown",
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 23),
            completed: makeDate(2026, 4, 23)
        )
        let open = makeCase(caseType: "Crown", sent: makeDate(2026, 4, 6))
        let rows = [completed, open]
        let evaluationContext = policy.evaluationContext(comparisonRows: rows)

        XCTAssertNil(policy.lateBusinessDays(for: open, asOf: makeDate(2026, 4, 23), calendar: calendar, evaluationContext: evaluationContext))
        XCTAssertEqual(
            policy.lateBusinessDays(for: open, asOf: makeDate(2026, 4, 24), calendar: calendar, evaluationContext: evaluationContext),
            1
        )
        XCTAssertEqual(
            policy.lateBusinessDays(for: open, asOf: makeDate(2026, 4, 24), calendar: calendar, evaluationContext: evaluationContext),
            policy.lateBusinessDays(for: open, asOf: makeDate(2026, 4, 24), calendar: calendar, comparisonRows: rows)
        )
    }

    func testRequestedReturnWarningUsesEffectiveRuleAndAverage() {
        let policy = makePolicy()
        let completed = makeCase(
            caseType: "Crown",
            status: "completed",
            sent: makeDate(2026, 4, 6),
            received: makeDate(2026, 4, 23),
            completed: makeDate(2026, 4, 23)
        )

        let warning = policy.requestedReturnWarning(
            caseType: "Crown",
            sentToCdlAt: makeDate(2026, 4, 6),
            requestedReturnDate: makeDate(2026, 4, 10),
            comparisonRows: [completed],
            calendar: calendar
        )

        XCTAssertNotNil(warning)
        XCTAssertEqual(warning?.requestedWorkdays, 4)
        XCTAssertEqual(warning?.effectiveWorkdays, 13)
        XCTAssertEqual(warning?.averageCompletedWorkdays ?? 0, 13, accuracy: 0.001)
    }

    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = DoctorDailyReportService.defaultTimeZone
        return calendar
    }

    private func makePolicy() -> CDLTurnaroundPolicyService {
        let suiteName = "CDLTurnaroundPolicyServiceTests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defaults.removePersistentDomain(forName: suiteName)
        return CDLTurnaroundPolicyService(defaults: defaults)
    }

    private func makeCase(
        caseType: String,
        product: String? = nil,
        status: String = "at-CDL",
        sent: Date,
        requestedReturn: Date? = nil,
        received: Date? = nil,
        completed: Date? = nil
    ) -> CDLCaseLog {
        CDLCaseLog(
            date: sent,
            direction: "Outgoing",
            status: status,
            provider: "Dr Synthetic",
            patientId: "SYNTHETIC, S0000",
            caseType: caseType,
            sentToCdlAt: sent,
            receivedFromCdlAt: received,
            completedAt: completed,
            labName: CDLCaseLog.defaultLabName,
            product: product,
            requestedReturnDate: requestedReturn
        )
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 9)) ?? Date()
    }
}
