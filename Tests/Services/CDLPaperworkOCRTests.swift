import XCTest
import UIKit
@testable import ClinicCaseManagerAgent

final class CDLPaperworkOCRTests: XCTestCase {
    func testDoDWinsOverNameDigitsRegardlessOfFlattenedReadingOrder() {
        let lines = [
            line("Patient", x: 0.12, y: 0.68, width: 0.09),
            line("******2468", x: 0.29, y: 0.68, width: 0.14),
            line("MORGAN, ELLIS 1357", x: 0.29, y: 0.485, width: 0.20),
            line("Patient's Name (Last,", x: 0.12, y: 0.475, width: 0.16),
            line("First)", x: 0.12, y: 0.450, width: 0.05)
        ]
        for ordering in [lines, Array(lines.reversed())] {
            let parsed = CDLFreeTextParser.parse(text: ordering.map(\.text).joined(separator: "\n"), ocrPages: [ordering])
            XCTAssertEqual(parsed.patientLastName, "MORGAN")
            XCTAssertEqual(parsed.patientFirstName, "ELLIS")
            XCTAssertFalse(parsed.patientNameConflict)
            XCTAssertFalse(parsed.patientIdentifierConflict)
            XCTAssertEqual(parsed.patientLast4, "2468")
            XCTAssertEqual(CDLPatientIdentityReviewService.localHint(from: parsed)?.draftFieldValue, "MORGAN, E2468")
        }
    }

    func testNameRowCannotSupplyDigitsWhenValuePrecedesLabel() {
        let lines = [
            line("MORGAN, E 1357", x: 0.29, y: 0.485, width: 0.20),
            line("Patient's Name (Last,", x: 0.12, y: 0.475, width: 0.16),
            line("First)", x: 0.12, y: 0.450, width: 0.05)
        ]
        let parsed = CDLFreeTextParser.parse(text: lines.map(\.text).joined(separator: "\n"), ocrPages: [lines])
        XCTAssertNil(parsed.patientId)
        XCTAssertNil(parsed.patientLast4)
        XCTAssertEqual(parsed.patientLastName, "MORGAN")
        XCTAssertEqual(parsed.patientFirstName, "E")
        XCTAssertFalse(parsed.patientIdentifierConflict)
    }

    func testDifferentDigitsInSameNameRowAreNotIdentifierEvidence() {
        let lines = [
            line("Patient Name:", x: 0.12, y: 0.5, width: 0.15),
            line("MORGAN, ELLIS 1357", x: 0.29, y: 0.5, width: 0.20)
        ]
        let otherPass = lines.map {
            OCRLine(text: $0.text.replacingOccurrences(of: "1357", with: "2468"), normalizedText: $0.normalizedText,
                    boundingBox: $0.boundingBox, confidence: 0.99, pass: .accurateLanguageCorrected, sourceRegion: nil)
        }
        let parsed = CDLFreeTextParser.parse(text: "", ocrPages: [lines + otherPass])
        XCTAssertFalse(parsed.patientNameConflict)
        XCTAssertFalse(parsed.patientIdentifierConflict)
        XCTAssertNil(parsed.patientLast4)
        XCTAssertNil(parsed.patientId)
    }

    func testGeometryPreservesDoDSourceAndRejectsOtherIdentifierRows() {
        for (label, value, expected) in [
            ("DoD ID:", "123 456 2468", "2468"),
            ("EDIPI", "1234562468", "2468"),
            ("Patient", "******2468", "2468"),
            ("SSN", "******2468", nil),
            ("Patient ID", "2468", nil),
            ("Last 4", "2468", nil)
        ] as [(String, String, String?)] {
            let lines = [
                line(label, x: 0.12, y: 0.68, width: 0.09),
                line(value, x: 0.29, y: 0.68, width: 0.16),
                line("Patient Name:", x: 0.12, y: 0.5, width: 0.15),
                line("MORGAN, ELLIS 1357", x: 0.29, y: 0.5, width: 0.20)
            ]
            let parsed = CDLFreeTextParser.parse(text: "", ocrPages: [lines])
            XCTAssertEqual(parsed.patientLast4, expected, label)
            XCTAssertFalse(parsed.patientIdentifierConflict, label)
        }
    }

    func testGeometryRecoversLabeledNameAndIdentifierDespiteInterleavedColumns() {
        let lines = [
            line("Patient", x: 0.12, y: 0.68, width: 0.09),
            line("Enclosures:", x: 0.52, y: 0.69, width: 0.12),
            line("2 Digital STL File, 3 Photos", x: 0.52, y: 0.66, width: 0.30),
            line("****** 2468", x: 0.29, y: 0.675, width: 0.14),
            // Value appears before the label in flattened reading order.
            line("MORGAN,ELLIS", x: 0.29, y: 0.485, width: 0.18),
            line("Patient's Name (Last,", x: 0.12, y: 0.475, width: 0.16),
            line("First)", x: 0.12, y: 0.450, width: 0.05)
        ]
        let parsed = CDLFreeTextParser.parse(text: lines.map(\.text).joined(separator: "\n"), ocrPages: [lines])
        XCTAssertEqual(parsed.patientId, "MORGAN, E2468")
        XCTAssertEqual(CDLPatientIdentityReviewService.localHint(from: parsed)?.draftFieldValue, "MORGAN, E2468")
    }

    func testConflictingOCRPassesAndPagesNeverPickFirstPatientName() {
        let first = [line("Patient Name:", x: 0.1, y: 0.5, width: 0.16), line("MORGAN,ELLIS", x: 0.29, y: 0.5, width: 0.18)]
        let second = [line("Patient Name:", x: 0.1, y: 0.5, width: 0.16), line("NOLAN,AVERY", x: 0.29, y: 0.5, width: 0.18)]
        let parsed = CDLFreeTextParser.parse(text: "Patient ****2468", ocrPages: [first, second])
        XCTAssertNil(parsed.patientId)
        XCTAssertTrue(parsed.patientNameConflict)
        let corrected = second.map {
            OCRLine(text: $0.text, normalizedText: $0.normalizedText, boundingBox: $0.boundingBox,
                    confidence: 0.99, pass: .accurateLanguageCorrected, sourceRegion: nil)
        }
        XCTAssertTrue(CDLFreeTextParser.parse(text: "Patient ****2468", ocrPages: [first + corrected]).patientNameConflict)
    }

    @MainActor
    func testVisionReadsSyntheticTwoColumnPrintedPrescription() async throws {
        for angle in [CGFloat(0), CGFloat(0.015)] {
            let document = try await OcrParser.recognizeDocument(in: prescriptionImage(angle: angle))
            let parsed = CDLFreeTextParser.parse(text: document.text, ocrPages: [document.lines])
            XCTAssertEqual(parsed.patientLastName, "MORGAN", document.text)
            XCTAssertEqual(parsed.patientFirstName, "ELLIS", document.text)
            XCTAssertEqual(parsed.patientId, "MORGAN, E2468", document.text)
            XCTAssertEqual(CDLPatientIdentityReviewService.localHint(from: parsed)?.draftFieldValue, "MORGAN, E2468")
            XCTAssertEqual(parsed.docCaseId, "CN123456-1", document.text)
            XCTAssertEqual(parsed.doctorNumber, "DOC00123", document.text)
        }
    }

    @MainActor
    func testVisionUsesDoDWhenPrintedNameDigitsDiffer() async throws {
        let document = try await OcrParser.recognizeDocument(
            in: prescriptionImage(angle: 0.015, nameValue: "MORGAN,E 1357")
        )
        let parsed = CDLFreeTextParser.parse(text: document.text, ocrPages: [document.lines])
        XCTAssertEqual(parsed.patientLastName, "MORGAN", document.text)
        XCTAssertFalse(parsed.patientNameConflict, document.text)
        XCTAssertFalse(parsed.patientIdentifierConflict, document.text)
        XCTAssertEqual(parsed.patientId, "MORGAN, E2468", document.text)
    }

    private func line(_ text: String, x: CGFloat, y: CGFloat, width: CGFloat) -> OCRLine {
        OCRLine(text: text, normalizedText: text, boundingBox: CGRect(x: x, y: y, width: width, height: 0.018),
                confidence: 0.99, pass: .accurateRaw, sourceRegion: nil)
    }

    @MainActor
    private func prescriptionImage(angle: CGFloat, nameValue: String = "MORGAN,ELLIS") -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: 1400, height: 1900), format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 1400, height: 1900))
            let cg = context.cgContext
            cg.translateBy(x: 700, y: 950)
            cg.rotate(by: angle)
            cg.translateBy(x: -700, y: -950)
            let font = UIFont(name: "TimesNewRomanPSMT", size: 30) ?? UIFont.systemFont(ofSize: 30)
            func text(_ value: String, _ x: CGFloat, _ y: CGFloat) {
                (value as NSString).draw(at: CGPoint(x: x, y: y), withAttributes: [.font: font, .foregroundColor: UIColor.black])
            }
            UIColor.black.setStroke()
            cg.setLineWidth(2)
            cg.stroke(CGRect(x: 120, y: 180, width: 1160, height: 1550))
            cg.move(to: CGPoint(x: 690, y: 420))
            cg.addLine(to: CGPoint(x: 690, y: 1020))
            cg.strokePath()
            text("SYNTHETIC TEST PRESCRIPTION", 150, 210)
            text("Dental Laboratory Prescription Form", 150, 265)
            text("CN123456-1", 1020, 320)
            text("DOC00123", 1030, 370)
            text("Doctor", 150, 500)
            text("Avery Nolan", 395, 500)
            text("Patient", 150, 550)
            text("******2468", 395, 550)
            text("Enclosures:", 720, 515)
            text("2 Digital STL File, 3 Photos", 720, 565)
            text("Ship Date", 150, 615)
            text("2026-09-17", 395, 615)
            text("Requested Return", 150, 730)
            text("October 07 2026", 395, 730)
            text("Patient's Name (Last,", 150, 810)
            text("First)", 150, 846)
            text(nameValue, 450, 813)
            text("Dental Eligibility", 150, 910)
            text("IV", 395, 910)
            text("Class", 150, 946)
            text("Product", 150, 1100)
            text("Crown - Full Contour Zirconia Rx", 150, 1145)
            text("Tooth #", 790, 1100)
            text("04 05", 790, 1145)
            text("Tooth Shade: A1", 150, 1190)
        }
    }
}
