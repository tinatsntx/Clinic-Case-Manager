import PDFKit
import XCTest
@testable import ClinicCaseManagerAgent

final class InactiveDoctorReportingTests: XCTestCase {
    func testPeriodBoundaryHidesFuzzyRowAndKeepsHistoricalWorkAndClinicCounts() throws {
        let inactive = DoctorContact(name: "Dr Zuri Bramble", emailTo: "")
        let activity = resolver(for: inactive, contacts: [inactive], markedAt: date(month: 10, day: 15))
        let october = ExecutiveReportPeriod.month.interval(anchorDate: date(month: 10, day: 20))
        let november = ExecutiveReportPeriod.month.interval(anchorDate: date(month: 11, day: 20))
        XCTAssertFalse(activity.isHidden(providerName: "Bramble", periodStart: october.start))
        XCTAssertTrue(activity.isHidden(providerName: "Bramble", periodStart: date(month: 10, day: 15)))

        let cdl = [
            completed("Bramble", at: date(month: 10, day: 9), number: "SYN-701"),
            completed("Bramble", at: date(month: 11, day: 9), number: "SYN-702"),
            completed("Dr Cyril Flint", at: date(month: 7, day: 9), number: "SYN-703")
        ]
        let lab = [
            LabWorkLog(receivedAt: date(month: 10, day: 9), doctorName: "Bramble",
                       patientDisplayKey: "FICTIONAL, F7001", taskTypeKeys: [LabWorkTaskType.customTray.rawValue])
        ]
        let earlier = OperationalReportingService.buildProviderRows(cdlRows: cdl, labRows: lab, interval: october) {
            activity.isHidden(providerName: $0, periodStart: october.start)
        }
        XCTAssertEqual(earlier.visible.map(\.doctorName), ["Bramble"])
        XCTAssertEqual(earlier.visible.first?.cdlCreated, 1)
        XCTAssertTrue(earlier.hidden.isEmpty)

        let later = OperationalReportingService.buildProviderRows(cdlRows: cdl, labRows: lab, interval: november) {
            activity.isHidden(providerName: $0, periodStart: november.start)
        }
        XCTAssertTrue(later.visible.isEmpty)
        let hidden = try XCTUnwrap(later.hidden.first)
        XCTAssertEqual(hidden.cdlCreated, 1)
        XCTAssertEqual(hidden.cdlCompleted, 1)
        XCTAssertEqual(hidden.openTotal, 1)
        XCTAssertEqual(hidden.labReceived, 0)

        let activeNeighbor = DoctorContact(name: "Dr Kian Bramble", emailTo: "")
        let ambiguous = resolver(for: inactive, contacts: [inactive, activeNeighbor], markedAt: october.start)
        let visibleAgain = OperationalReportingService.buildProviderRows(cdlRows: cdl, labRows: lab, interval: november) {
            ambiguous.isHidden(providerName: $0, periodStart: november.start)
        }
        XCTAssertEqual(visibleAgain.visible.map(\.doctorName), ["Bramble"])
        XCTAssertTrue(visibleAgain.hidden.isEmpty)
    }

    func testPDFAndBriefExcludeInactiveProviderButKeepGroupedAddendumAndClinicTotals() throws {
        let inactive = DoctorContact(name: "Dr Ember", emailTo: "")
        let active = DoctorContact(name: "Dr Flint", emailTo: "")
        let contacts = [active, inactive]
        let marked = date(month: 10, day: 15)
        let anchor = date(month: 11, day: 20)
        let activity = resolver(for: inactive, contacts: contacts, markedAt: marked)
        let allActive = DoctorActivityResolver(entries: [], contacts: contacts)
        let cdl = [
            completed(inactive.name, at: date(month: 11, day: 9), number: "SYN-711"),
            completed(inactive.name, at: date(month: 11, day: 10), number: "SYN-712"),
            completed(active.name, at: date(month: 11, day: 11), number: "SYN-713")
        ]
        let brief = ExecutiveReportPDFService.executiveBrief(rows: cdl, period: .month, anchorDate: anchor, doctorActivity: activity)
        let fullBrief = ExecutiveReportPDFService.executiveBrief(rows: cdl, period: .month, anchorDate: anchor, doctorActivity: allActive)
        XCTAssertFalse(brief.contains(inactive.name))
        XCTAssertTrue(brief.contains("Top CDL volume provider: \(active.name)"))
        XCTAssertTrue(fullBrief.contains("Top CDL volume provider: \(inactive.name)"))
        XCTAssertEqual(aggregateLines(brief), aggregateLines(fullBrief))
        XCTAssertTrue(brief.contains("Created 3 cases and completed 3"))

        let labSettings = LabSettingsService.shared
        let combinedSections = labSettings.combinedSectionsEnabled
        defer { labSettings.combinedSectionsEnabled = combinedSections }
        labSettings.combinedSectionsEnabled = true
        let hiddenText = try exportedText(cdl, anchor: anchor, activity: activity)
        let visibleText = try exportedText(cdl, anchor: anchor, activity: allActive)
        XCTAssertTrue(hiddenText.contains("Inactive doctors not listed: 2 CDL In, 2 CDL Done (included in clinic totals)"))
        let addendum = try XCTUnwrap(hiddenText.range(of: "CDL In Addendum"))
        XCTAssertFalse(hiddenText[..<addendum.lowerBound].contains(inactive.name))
        let addendumText = hiddenText[addendum.upperBound...]
        let group = try XCTUnwrap(addendumText.range(of: "Inactive doctors", options: .backwards))
        XCTAssertTrue(addendumText[..<group.lowerBound].contains(active.name))
        XCTAssertFalse(addendumText[..<group.lowerBound].contains(inactive.name))
        XCTAssertEqual(String(addendumText[group.upperBound...]).components(separatedBy: inactive.name).count - 1, 2)

        let metricTitle = "Provider Request Volume"
        let metricEnd = "All doctors, including inactive"
        for text in [hiddenText, visibleText] {
            let title = try XCTUnwrap(text.range(of: metricTitle))
            let fromTitle = text[title.upperBound...]
            let subtitle = try XCTUnwrap(fromTitle.range(of: metricEnd))
            XCTAssertTrue(fromTitle[..<subtitle.lowerBound].split(separator: " ").contains("2"))
        }
    }

    func testRiskRegisterGroupsInactiveOpenCasesAtEnd() throws {
        let inactive = DoctorContact(name: "Dr Tern", emailTo: "")
        let active = DoctorContact(name: "Dr Vale", emailTo: "")
        let anchor = date(month: 11, day: 20)
        let rows = [inactive, active].map { doctor in
            CDLCaseLog(date: date(month: 11, day: 9), direction: "Outgoing", status: "at-CDL",
                       provider: doctor.name, patientId: "FICTIONAL, F8001", caseType: "Crown", needsReview: true)
        }
        let text = try exportedText(rows, anchor: anchor, activity: resolver(
            for: inactive, contacts: [inactive, active], markedAt: date(month: 10, day: 15)
        ))
        let risk = try XCTUnwrap(text.range(of: "Operational Risk Register"))
        let risks = text[risk.upperBound...]
        let group = try XCTUnwrap(risks.range(of: "Inactive doctors"))
        XCTAssertTrue(risks[..<group.lowerBound].contains(active.name))
        XCTAssertFalse(risks[..<group.lowerBound].contains(inactive.name))
        XCTAssertTrue(risks[group.upperBound...].contains(inactive.name))
    }

    private func resolver(for contact: DoctorContact, contacts: [DoctorContact], markedAt: Date) -> DoctorActivityResolver {
        let entry = InactiveDoctorEntry(contactID: contact.id, identityKey: DoctorActivityResolver.identityKey(contact.name),
                                        displayName: contact.name, markedInactiveAt: markedAt)
        return DoctorActivityResolver(entries: [entry], contacts: contacts)
    }

    private func date(month: Int, day: Int) -> Date {
        Calendar.current.date(from: DateComponents(year: 2026, month: month, day: day, hour: 12))!
    }

    private func completed(_ provider: String, at date: Date, number: String) -> CDLCaseLog {
        CDLCaseLog(date: date, direction: "Outgoing", status: "completed", provider: provider,
                   patientId: "FICTIONAL, F7001", caseType: "Crown", sentToCdlAt: date,
                   completedAt: date, docCaseId: number)
    }

    private func aggregateLines(_ brief: String) -> [Substring] {
        brief.split(separator: "\n").filter { !$0.hasPrefix("- Top CDL volume provider") }
    }

    private func exportedText(_ cases: [CDLCaseLog], anchor: Date, activity: DoctorActivityResolver) throws -> String {
        let url = try ExecutiveReportPDFService.export(rows: cases, period: .month, anchorDate: anchor, doctorActivity: activity)
        defer { try? FileManager.default.removeItem(at: url) }
        let pdf = try XCTUnwrap(PDFDocument(url: url))
        let text = try XCTUnwrap(pdf.string)
        return text.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }
}
