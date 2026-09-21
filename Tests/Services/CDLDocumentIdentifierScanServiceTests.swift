import CoreImage
import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLDocumentIdentifierScanServiceTests: XCTestCase {
    func testCorrectedCaptionFillsMissingRawNumberAndConflictingFullReadsNeedReview() {
        let fallback = "CN001234-1\nDOC00987"
        let missing = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "Doctor: Avery Nolan", barcodes: [], fallbackOCRText: fallback)
        ])
        XCTAssertEqual(missing.caseNumber, "CN001234-1")
        XCTAssertEqual(missing.doctorNumber, "DOC00987")
        let conflictingFullReads = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "CN005678-2", barcodes: [], fallbackOCRText: fallback)
        ])
        XCTAssertNil(conflictingFullReads.caseNumber)
        XCTAssertEqual(conflictingFullReads.doctorNumber, "DOC00987")
    }

    func testRecoversSameBaseCompleteFallbackAfterGarbledRawSuffix() {
        for raw in ["CN001234 -ŘÍIș", "CN001234 – ŘÍIș"] {
            let result = CDLDocumentIdentifierScanService.resolve([
                CDLDocumentIdentifierEvidence(
                    ocrText: raw + "\nDOC00987",
                    barcodes: [],
                    fallbackOCRText: "CN001234 – 1\nDOC00987"
                )
            ])
            XCTAssertEqual(result.caseNumber, "CN001234-1", raw)
            XCTAssertEqual(result.doctorNumber, "DOC00987", raw)
        }
    }

    func testRecoversCompleteFallbackWhenRawHasOnlyCNLabelOrBase() {
        for raw in ["CN\nDOC00987", "CN001234\nDOC00987"] {
            let result = CDLDocumentIdentifierScanService.resolve([
                CDLDocumentIdentifierEvidence(
                    ocrText: raw,
                    barcodes: [],
                    fallbackOCRText: "CN001234 - 1\nDOC00987"
                )
            ])
            XCTAssertEqual(result.caseNumber, "CN001234-1", raw)
            XCTAssertEqual(result.doctorNumber, "DOC00987", raw)
        }
    }

    func testDoesNotUseFallbackForMalformedNumericSuffixOrDifferentGarbledBase() {
        let malformedNumeric = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(
                ocrText: "CN001234-1O",
                barcodes: [],
                fallbackOCRText: "CN001234-1"
            )
        ])
        XCTAssertNil(malformedNumeric.caseNumber)

        let differentBase = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(
                ocrText: "CN001234-ŘÍIș",
                barcodes: [],
                fallbackOCRText: "CN005678-1"
            )
        ])
        XCTAssertNil(differentBase.caseNumber)

        let conflictingSuffixes = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(
                ocrText: "CN001234",
                barcodes: [],
                fallbackOCRText: "CN001234-1\nCN001234-2"
            )
        ])
        XCTAssertNil(conflictingSuffixes.caseNumber)

        let multipleRawBases = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(
                ocrText: "CN001234-X\nCN005678-Y",
                barcodes: [],
                fallbackOCRText: "CN001234-1"
            )
        ])
        XCTAssertNil(multipleRawBases.caseNumber)

        let mixedRawSuffixes = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(
                ocrText: "CN001234-X\nCN001234-1O",
                barcodes: [],
                fallbackOCRText: "CN001234-1"
            )
        ])
        XCTAssertNil(mixedRawSuffixes.caseNumber)

        let suffixlessFallback = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "CN", barcodes: [], fallbackOCRText: "CN001234")
        ])
        XCTAssertEqual(suffixlessFallback.caseNumber, "CN001234")
    }

    func testEveryRawCandidateMustBeCompatibleBeforeUsingFallback() {
        for raw in [
            "CN001234-X\nCN123",
            "CN001234A-X",
            "CN001234-X\nCN001234-\u{0661}",
            "CN001234-",
            "CN001234-ABCDEFGHI"
        ] {
            let result = CDLDocumentIdentifierScanService.resolve([
                CDLDocumentIdentifierEvidence(ocrText: raw, barcodes: [], fallbackOCRText: "CN001234-1")
            ])
            XCTAssertNil(result.caseNumber, raw)
        }
        let barcode = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "CN001234-X", barcodes: ["CN005678-2"],
                                          fallbackOCRText: "CN001234-1")
        ])
        XCTAssertEqual(barcode.caseNumber, "CN005678-2")
    }

    func testCorrectedCaptionCannotBypassUnreadableOrConflictingRawNumbers() {
        for raw in ["CN001234-1O\nDOC00987A", "CN001234-1\nCN005678-2\nDOC00987\nDOC00123"] {
            let result = CDLDocumentIdentifierScanService.resolve([
                CDLDocumentIdentifierEvidence(ocrText: raw, barcodes: [], fallbackOCRText: "CN001234-1\nDOC00987")
            ])
            XCTAssertNil(result.caseNumber, raw)
            XCTAssertNil(result.doctorNumber, raw)
        }
        let conflictingBarcodes = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "", barcodes: ["CN001234-1", "CN005678-2", "DOC00987", "DOC00123"],
                                          fallbackOCRText: "CN001234-1\nDOC00987")
        ])
        XCTAssertNil(conflictingBarcodes.caseNumber)
        XCTAssertNil(conflictingBarcodes.doctorNumber)
        let conflictingPages = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "CN001234-1\nDOC00987", barcodes: []),
            CDLDocumentIdentifierEvidence(ocrText: "", barcodes: [], fallbackOCRText: "CN005678-2\nDOC00123")
        ])
        XCTAssertNil(conflictingPages.caseNumber)
        XCTAssertNil(conflictingPages.doctorNumber)
    }

    func testCombinesPartialOCRWithCompleteHeaderReadAndKeepsDOCSeparate() {
        let result = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "CN001234\nCN001234 -\n1\nD O C 00987", barcodes: ["DOC00987"])
        ])
        XCTAssertEqual(result.caseNumber, "CN001234-1")
        XCTAssertEqual(result.doctorNumber, "DOC00987")
    }

    func testDifferentCasesAcrossPagesRequireReview() {
        let result = CDLDocumentIdentifierScanService.resolve([
            CDLDocumentIdentifierEvidence(ocrText: "CN001234-1", barcodes: ["DOC00987"]),
            CDLDocumentIdentifierEvidence(ocrText: "CN009876-1", barcodes: ["DOC00987"])
        ])
        XCTAssertNil(result.caseNumber)
        XCTAssertEqual(result.doctorNumber, "DOC00987")
    }

    @MainActor
    func testReadsSmallHeaderCaptionsInFullPagePhotosWithoutBarcodes() async throws {
        for angle in [CGFloat(0), CGFloat(0.018)] {
            let photo = prescriptionPhoto(angle: angle)
            let document = try await OcrParser.recognizeDocument(in: photo)
            let evidence = await CDLDocumentIdentifierScanService.read(in: photo, documentLines: document.lines)
            let result = CDLDocumentIdentifierScanService.resolve([evidence])
            XCTAssertEqual(result.caseNumber, "CN001234-1", evidence.ocrText)
            XCTAssertEqual(result.doctorNumber, "DOC00987", evidence.ocrText)
        }
    }

    @MainActor
    func testReadsBothSmallHeaderBarcodesInFullPagePhoto() async throws {
        func barcode(_ value: String) throws -> UIImage {
            let filter = try XCTUnwrap(CIFilter(name: "CICode128BarcodeGenerator"))
            filter.setValue(Data(value.utf8), forKey: "inputMessage")
            let output = try XCTUnwrap(filter.outputImage).transformed(by: CGAffineTransform(scaleX: 3, y: 3))
            let cg = try XCTUnwrap(CIContext().createCGImage(output, from: output.extent))
            return UIImage(cgImage: cg)
        }
        let photo = prescriptionPhoto(angle: 0.01, caseBarcode: try barcode("CN001234-1"), doctorBarcode: try barcode("DOC00987"))
        let document = try await OcrParser.recognizeDocument(in: photo)
        let evidence = await CDLDocumentIdentifierScanService.read(in: photo, documentLines: document.lines)
        let result = CDLDocumentIdentifierScanService.resolve([evidence])
        XCTAssertTrue(evidence.barcodes.contains("CN001234-1"), "Decoded: \(evidence.barcodes)")
        XCTAssertTrue(evidence.barcodes.contains("DOC00987"), "Decoded: \(evidence.barcodes)")
        XCTAssertEqual(result.caseNumber, "CN001234-1")
        XCTAssertEqual(result.doctorNumber, "DOC00987")
    }

    @MainActor
    private func prescriptionPhoto(angle: CGFloat, caseBarcode: UIImage? = nil, doctorBarcode: UIImage? = nil) -> UIImage {
        let size = CGSize(width: 2400, height: 3200)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            let cg = context.cgContext
            cg.translateBy(x: 1200, y: 1600)
            cg.rotate(by: angle)
            cg.translateBy(x: -1200, y: -1600)
            cg.interpolationQuality = .none
            func text(_ value: String, x: CGFloat, y: CGFloat, fontSize: CGFloat) {
                (value as NSString).draw(at: CGPoint(x: x, y: y), withAttributes: [
                    .font: UIFont(name: "TimesNewRomanPSMT", size: fontSize) ?? UIFont.systemFont(ofSize: fontSize),
                    .foregroundColor: UIColor.black
                ])
            }
            text("SYNTHETIC DENTAL PRESCRIPTION", x: 190, y: 320, fontSize: 44)
            // Smaller than the full-document OCR minimum text height.
            text("CN001234 - 1", x: 1920, y: 380, fontSize: 24)
            text("DOC00987", x: 1920, y: 550, fontSize: 24)
            caseBarcode?.draw(in: CGRect(x: 1720, y: 420, width: 430, height: 60))
            doctorBarcode?.draw(in: CGRect(x: 1720, y: 590, width: 430, height: 60))
            text("Doctor: Avery Nolan", x: 190, y: 950, fontSize: 38)
            text("Patient: ******2468", x: 190, y: 1030, fontSize: 38)
            text("Patient's Name (Last, First)", x: 190, y: 1450, fontSize: 38)
            text("MORGAN, ELLIS", x: 690, y: 1450, fontSize: 38)
            text("Product: Full Zirconia Crown", x: 190, y: 1950, fontSize: 38)
        }
    }
}
