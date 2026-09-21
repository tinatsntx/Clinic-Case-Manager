import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class OcrParserIdentifierTests: XCTestCase {
    func testIdentifierModeKeepsCNWithoutAdmittingOtherShortNoise() {
        XCTAssertTrue(OcrParser.isUsefulOCRLine("CN", preservingShortTokens: ["CN"]))
        XCTAssertTrue(OcrParser.isUsefulOCRLine("cn", preservingShortTokens: ["CN"]))
        XCTAssertTrue(OcrParser.isUsefulOCRLine("DOC", preservingShortTokens: ["CN"]))
        XCTAssertTrue(OcrParser.isUsefulOCRLine("1", preservingShortTokens: ["CN"]))
        XCTAssertFalse(OcrParser.isUsefulOCRLine("CN"))
        for noise in ["", "C", "VA", "RX"] {
            XCTAssertFalse(OcrParser.isUsefulOCRLine(noise, preservingShortTokens: ["CN"]), noise)
        }
    }

    @MainActor
    func testVisionRetainsSeparateCNPrefixAndNumber() async throws {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(size: CGSize(width: 1000, height: 700), format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 1000, height: 700))
            let attributes: [NSAttributedString.Key: Any] = [
                .font: UIFont.monospacedSystemFont(ofSize: 40, weight: .regular),
                .foregroundColor: UIColor.black
            ]
            ("CN" as NSString).draw(at: CGPoint(x: 100, y: 100), withAttributes: attributes)
            ("001234-1" as NSString).draw(at: CGPoint(x: 100, y: 160), withAttributes: attributes)
            ("DOC00987" as NSString).draw(at: CGPoint(x: 100, y: 330), withAttributes: attributes)
        }
        let lines = try await OcrParser.recognizeStructuredText(
            in: image, customWords: ["CN", "DOC"], preservedShortTokens: ["CN"],
            usesLanguageCorrection: false, minimumTextHeight: 0.002
        )
        let text = lines.map(\.text).joined(separator: "\n")
        XCTAssertTrue(lines.contains { $0.text.uppercased() == "CN" }, text)
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: text), "CN001234-1", text)
        XCTAssertEqual(CDLDocumentIdentifierService.doctorNumber(in: text), "DOC00987", text)
    }
}
