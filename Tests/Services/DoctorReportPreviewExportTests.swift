import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

/// Builds a synthetic combined morning report with case photos through the
/// real report, planner and PDF code. When `CCM_REPORT_PREVIEW_DIR` is set
/// (the Report Preview workflow sets it), the email HTML and photo PDF are
/// written there so the output can be reviewed without an iPhone.
final class DoctorReportPreviewExportTests: XCTestCase {
    private let timeZone = TimeZone(identifier: "America/Chicago")!

    func testBuildsSyntheticCombinedReportWithCasePhotos() throws {
        let reportDate = makeDate(2026, 9, 30, 8, 0)
        let alpha = DoctorContact(name: "Dr Sample Alpha", emailTo: "alpha@example.com")
        let bravo = DoctorContact(name: "Dr Sample Bravo", emailTo: "bravo@example.com", emailCC: "assistant@example.com")
        let charlie = DoctorContact(name: "Dr Sample Charlie", emailTo: "charlie@example.com")
        let doctors = [alpha, bravo, charlie]
        var storedData: [String: Data] = [:]

        let crown = makeCase(
            provider: alpha.name, caseNumber: "CN-S1001", patient: "SAMPLE, A1001", caseType: "Crown",
            sent: makeDate(2026, 9, 22, 10, 0), received: makeDate(2026, 9, 30, 7, 40)
        )
        let bridge = makeCase(
            provider: alpha.name, caseNumber: "CN-S1002", patient: "SAMPLE, B1002", caseType: "Bridge",
            sent: makeDate(2026, 9, 29, 14, 10), received: nil
        )
        let denture = makeCase(
            provider: alpha.name, caseNumber: "CN-S1003", patient: "SAMPLE, C1003", caseType: "Complete Denture",
            sent: makeDate(2026, 9, 16, 9, 0), received: makeDate(2026, 9, 30, 7, 45)
        )
        let implant = makeCase(
            provider: bravo.name, caseNumber: "CN-S2001", patient: "SAMPLE, D2001", caseType: "Implant Crown",
            sent: makeDate(2026, 9, 21, 11, 0), received: makeDate(2026, 9, 30, 7, 50)
        )
        let lateCase = makeCase(
            provider: bravo.name, caseNumber: "CN-S2002", patient: "SAMPLE, E2002", caseType: "Crown",
            sent: makeDate(2026, 9, 8, 9, 0), received: nil
        )
        let noPhotoCase = makeCase(
            provider: charlie.name, caseNumber: "CN-S3001", patient: "SAMPLE, F3001", caseType: "Night Guard",
            sent: makeDate(2026, 9, 25, 9, 0), received: nil
        )

        addPhoto(to: crown, kind: .received, at: makeDate(2026, 9, 30, 7, 41), tint: .systemTeal, storedData: &storedData)
        addPhoto(to: bridge, kind: .outgoing, at: makeDate(2026, 9, 29, 14, 5), tint: .systemOrange, storedData: &storedData)
        addPhoto(to: denture, kind: .received, at: makeDate(2026, 9, 30, 7, 46), tint: .systemPink, storedData: &storedData)
        addPhoto(to: denture, kind: .received, at: makeDate(2026, 9, 30, 7, 47), tint: .systemPurple, storedData: &storedData)
        addPhoto(to: implant, kind: .received, at: makeDate(2026, 9, 30, 7, 51), tint: .systemGreen, storedData: &storedData)
        let cases = [crown, bridge, denture, implant, lateCase, noPhotoCase]

        let report = try XCTUnwrap(
            DoctorDailyReportService.buildConsolidatedReport(
                doctors: doctors,
                cases: cases,
                logs: [],
                reportDate: reportDate,
                resendOverride: false,
                isInactive: { _ in false },
                isInactiveProvider: { _ in false }
            )
        )
        let plan = CasePhotoReportPlanner.plan(
            cases: cases,
            reportDoctors: report.snapshots.map(\.doctor),
            allDoctors: doctors,
            reportDate: report.reportDate,
            includeReportedOnReportDay: false,
            doctorActivity: .init(entries: [], contacts: []),
            timeZone: timeZone
        )
        XCTAssertEqual(plan.included.map(\.caseNumber), ["CN-S1001", "CN-S1002", "CN-S1003", "CN-S1003", "CN-S2001"])

        let outcome = CasePhotoReportPDFService.build(
            items: plan.included,
            storedData: storedData,
            reportDate: report.reportDate,
            timeZone: timeZone
        )
        guard case let .built(attachment) = outcome else {
            return XCTFail("Expected a built photo PDF, got \(outcome)")
        }
        XCTAssertEqual(attachment.casePages, [crown.id: 1, bridge.id: 1, denture.id: 2, implant.id: 3])

        let html = report.withCasePhotos(attachment).htmlBody
        XCTAssertTrue(html.contains("<strong>Case Photos:</strong> 5 photos in the attached PDF"))
        XCTAssertTrue(html.contains("CN-S1003<br><span class=\"photo-ref\">Photos: PDF p. 2</span>"))
        XCTAssertFalse(html.contains("CN-S3001<br>"))

        if let directory = ProcessInfo.processInfo.environment["CCM_REPORT_PREVIEW_DIR"], !directory.isEmpty {
            let outputURL = URL(fileURLWithPath: directory, isDirectory: true)
            try FileManager.default.createDirectory(at: outputURL, withIntermediateDirectories: true)
            try Data(html.utf8).write(to: outputURL.appendingPathComponent(report.htmlAttachmentFileName))
            try attachment.pdfData.write(to: outputURL.appendingPathComponent(attachment.fileName))
        }
    }

    private func makeCase(
        provider: String,
        caseNumber: String,
        patient: String,
        caseType: String,
        sent: Date,
        received: Date?
    ) -> CDLCaseLog {
        CDLCaseLog(
            date: sent,
            direction: received == nil ? "Outgoing" : "Incoming",
            status: received == nil ? "at-CDL" : "completed",
            provider: provider,
            patientId: patient,
            caseType: caseType,
            sentToCdlAt: sent,
            receivedFromCdlAt: received,
            completedAt: received,
            docCaseId: caseNumber
        )
    }

    private func addPhoto(
        to row: CDLCaseLog,
        kind: CDLCasePhotoKind,
        at recordedAt: Date,
        tint: UIColor,
        storedData: inout [String: Data]
    ) {
        let filename = "\(row.id.uuidString)_\(UUID().uuidString).jpg"
        row.attachments = (row.attachments ?? []) + [filename]
        XCTAssertTrue(CDLCasePhotoRecordService.appendRecord(filename: filename, kind: kind, recordedAt: recordedAt, to: row))
        storedData[filename] = samplePhoto(
            caseNumber: DoctorDailyReportService.caseNumber(row),
            label: kind == .received ? "Received" : "Outgoing",
            tint: tint
        )
    }

    /// A stand-in for a case photo: a labeled tray shape, no patient data.
    private func samplePhoto(caseNumber: String, label: String, tint: UIColor) -> Data {
        let size = CGSize(width: 1600, height: 1200)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor(white: 0.93, alpha: 1).setFill()
            context.fill(CGRect(origin: .zero, size: size))
            tint.withAlphaComponent(0.55).setFill()
            UIBezierPath(roundedRect: CGRect(x: 180, y: 220, width: 1240, height: 760), cornerRadius: 120).fill()
            UIColor.white.setFill()
            UIBezierPath(ovalIn: CGRect(x: 520, y: 380, width: 560, height: 440)).fill()
            let title = NSAttributedString(
                string: "SAMPLE PHOTO  \(caseNumber)",
                attributes: [.font: UIFont.boldSystemFont(ofSize: 78), .foregroundColor: UIColor.black]
            )
            title.draw(at: CGPoint(x: 180, y: 60))
            let subtitle = NSAttributedString(
                string: "\(label) - synthetic, no patient data",
                attributes: [.font: UIFont.systemFont(ofSize: 54), .foregroundColor: UIColor.darkGray]
            )
            subtitle.draw(at: CGPoint(x: 180, y: 1040))
        }
        return image.jpegData(compressionQuality: 0.85) ?? Data()
    }

    private func makeDate(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))!
    }
}
