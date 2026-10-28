import CoreImage
import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class CDLDocumentIdentifierServiceTests: XCTestCase {
    func testFullCNReadIsNotDiscardedBecauseAnotherPassMissedSuffix() {
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: "CN001234\nCN001234 - 1"), "CN001234-1")
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: "CN001234 - 1\nCN001234"), "CN001234-1")
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: "CN001234-1\nCN001234-2"))
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: "CN001234-1\nCN009876"))
    }

    func testReadsSplitPrefixesWrappedSuffixesAndPrintedDashVariants() {
        for caption in ["C N 001234 - 1", "CN\n001234 - 1", "CN001234\n- 1", "CN001234 -\n1", "CN001234−1", "CN001234‑1"] {
            XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: caption), "CN001234-1", caption)
        }
        for caption in ["D O C 00987", "DOC\n00987", "D0C00987"] {
            XCTAssertEqual(CDLDocumentIdentifierService.doctorNumber(in: caption), "DOC00987", caption)
            XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: caption), caption)
        }
    }

    func testDoesNotGuessLettersInIdentifierDigitsOrSuffixes() {
        for caption in ["CN001234-l", "CN001234-I", "CN00I234-1", "CN001234-HO"] {
            XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: caption), caption)
        }
        for caption in ["DOC00I87", "DOC00987A", "Documents Attached"] {
            XCTAssertNil(CDLDocumentIdentifierService.doctorNumber(in: caption), caption)
        }
    }

    func testDoctorBarcodeOverridesCaptionWithoutEnteringCaseField() {
        XCTAssertEqual(CDLDocumentIdentifierService.doctorNumber(ocrText: "DOC00123", barcodes: ["CN001234-1", "DOC00987"]), "DOC00987")
        XCTAssertNil(CDLDocumentIdentifierService.doctorNumber(ocrText: "DOC00123", barcodes: ["DOC00123", "DOC00987"]))
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(ocrText: "", barcodes: ["DOC00987"]))
    }

    func testReadsSeparateCNAndDOCBarcodesFromOneSyntheticPhoto() throws {
        func barcode(_ value: String) throws -> UIImage {
            let filter = try XCTUnwrap(CIFilter(name: "CICode128BarcodeGenerator"))
            filter.setValue(Data(value.utf8), forKey: "inputMessage")
            let output = try XCTUnwrap(filter.outputImage)
            let scaled = output.transformed(by: CGAffineTransform(scaleX: 3, y: 3))
            let cgImage = try XCTUnwrap(CIContext().createCGImage(scaled, from: scaled.extent))
            return UIImage(cgImage: cgImage)
        }
        let cn = try barcode("CN001234-1")
        let doc = try barcode("DOC00987")
        let photo = UIGraphicsImageRenderer(size: CGSize(width: 700, height: 320)).image { context in
            context.cgContext.interpolationQuality = .none
            UIColor.white.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 700, height: 320))
            cn.draw(in: CGRect(x: 50, y: 30, width: 600, height: 100))
            doc.draw(in: CGRect(x: 50, y: 180, width: 600, height: 100))
        }
        let attachment = XCTAttachment(image: photo)
        attachment.lifetime = .keepAlways
        add(attachment)
        let barcodes = try OcrParser.recognizeBarcodes(in: photo)
        XCTAssertTrue(barcodes.contains("CN001234-1"), "Decoded: \(barcodes)")
        XCTAssertTrue(barcodes.contains("DOC00987"), "Decoded: \(barcodes)")
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(ocrText: "CN001234-HO", barcodes: barcodes), "CN001234-1")
    }

    func testDoctorNumberSurvivesPrivacyCleanup() {
        let notes = CDLDocumentIdentifierService.notes(String(repeating: "x", count: 600), settingDoctorNumber: "DOC00987")
        let row = CDLCaseLog(direction: "Outgoing", status: "intake", provider: "Synthetic Doctor", patientId: "SAMPLE, A2468", caseType: "Crown", notes: notes)
        XCTAssertTrue(CDLPrivacyService.sanitizeCaseStorage(row))
        XCTAssertEqual(row.notes, "Doctor number: DOC00987")
    }

    func testKeepsCaseAndDoctorBarcodesSeparate() {
        let parsed = CDLFreeTextParser.parse(text: "CN 001234 - 1\nDOC00987\nDocuments Attached:")
        XCTAssertEqual(parsed.docCaseId, "CN001234-1")
        XCTAssertEqual(parsed.doctorNumber, "DOC00987")
    }

    func testNeverUsesDoctorNumberOrDocumentsHeadingAsCaseNumber() {
        for text in ["DOC00987", "Documents Attached:", "Doctor 00987", "DOC/CN ID: DOC00987"] {
            XCTAssertNil(CDLFreeTextParser.parse(text: text).docCaseId, text)
        }
        XCTAssertNil(CDLDocumentIdentifierService.doctorNumber(in: "Documents Attached"))
    }

    func testPreservesOnlyVisibleNumericSuffixAndLeadingZeroes() {
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: "CN001234 - 02"), "CN001234-02")
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: "CN001234"), "CN001234")
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(in: "CN001234\n- HOME"), "CN001234")
        for text in [
            "CN001234-HO", "CN001234-1O", "CN001234-", "CN001234-123456789",
            "CN001234\n- I", "CN001234\n- HO", "CN001234\n- 1O", "CN001234\n- 123456789"
        ] {
            XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: text), text)
        }
    }

    func testConflictingNumbersNeedReview() {
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: "CN001234-1\nCN009876-1"))
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(ocrText: "CN001234-1", barcodes: ["CN001234-1", "CN009876-1"]))
    }

    func testDecodedCaseBarcodeOverridesNoisyCaptionButDoctorBarcodeDoesNot() {
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(ocrText: "CN001234-HO\nDOC00987", barcodes: ["DOC00987", "CN001234-1"]), "CN001234-1")
        XCTAssertEqual(CDLDocumentIdentifierService.caseNumber(ocrText: "CN001234-2", barcodes: ["DOC00987"]), "CN001234-2")
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(ocrText: "Documents Attached", barcodes: ["DOC00987"]))
    }

    func testDoctorNumberIsAnEditableSeparateNoteAndDoesNotReplaceOtherNotes() {
        let original = "Handle carefully."
        let saved = CDLDocumentIdentifierService.notes(original, settingDoctorNumber: "DOC 00987")
        XCTAssertEqual(saved, "Handle carefully.\nDoctor number: DOC00987")
        let edited = CDLDocumentIdentifierService.notes(saved, settingDoctorNumber: "DOC00123")
        XCTAssertEqual(CDLDocumentIdentifierService.savedDoctorNumber(in: edited), "DOC00123")
        XCTAssertEqual(CDLDocumentIdentifierService.notes(edited, settingDoctorNumber: ""), original)
        let typing = CDLDocumentIdentifierService.notes(original, settingDoctorNumber: "D")
        XCTAssertEqual(CDLDocumentIdentifierService.savedDoctorNumber(in: typing), "D")
    }

    func testCaseNumbersListsEveryVisibleCN() {
        XCTAssertEqual(
            CDLDocumentIdentifierService.caseNumbers(in: "CN870254-1   CN870255-2"),
            ["CN870254-1", "CN870255-2"]
        )
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: "CN870254-1   CN870255-2"))
    }
}
