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

    func testStoredDoctorNumberCompactsAndEmptiesToNil() {
        XCTAssertEqual(CDLDocumentIdentifierService.storedDoctorNumber("DOC 00987"), "DOC00987")
        XCTAssertEqual(CDLDocumentIdentifierService.storedDoctorNumber("doc00987"), "DOC00987")
        XCTAssertEqual(CDLDocumentIdentifierService.storedDoctorNumber("D"), "D")
        for value in [nil, "", " \r\n\t"] as [String?] {
            XCTAssertNil(CDLDocumentIdentifierService.storedDoctorNumber(value))
        }
    }

    func testExtractRemovesOnlyTheMachineLine() {
        let examples: [(String?, String?, String?)] = [
            ("  Deliver tomorrow. \t\nDoctor number: DOC00987", "  Deliver tomorrow. \t", "DOC00987"),
            ("Doctor number: DOC00987", nil, "DOC00987"),
            ("Doctor number: DOC00987\n\n[Received] ok", "[Received] ok", "DOC00987"),
            ("  first \r\nDoctor number: DOC00987\r\n\t last \r\n", "  first \r\n\t last \r\n", "DOC00987"),
            (nil, nil, nil),
            ("", "", nil)
        ]
        for (input, expectedNotes, expectedNumber) in examples {
            let legacy = CDLDocumentIdentifierService.extractingLegacyDoctorNumber(from: input)
            XCTAssertEqual(legacy.notes.map { Array($0.utf8) }, expectedNotes.map { Array($0.utf8) })
            XCTAssertEqual(legacy.doctorNumber, expectedNumber)
        }
    }

    func testExtractLeavesUserTypedDoctorNumberLines() {
        for note in [
            "Doctor number: awaiting callback", "doctor number: DOC00987",
            "Doctor number: doc00987", "Doctor number: ", " Doctor number: DOC00987",
            "[Received] Doctor number: DOC00987", "Doctor number:DOC00987"
        ] {
            let legacy = CDLDocumentIdentifierService.extractingLegacyDoctorNumber(from: note)
            XCTAssertEqual(legacy.notes.map { Array($0.utf8) }, Array(note.utf8))
            XCTAssertNil(legacy.doctorNumber)
        }
    }

    func testExtractTakesFirstMachineLineAndKeepsLaterOne() {
        let legacy = CDLDocumentIdentifierService.extractingLegacyDoctorNumber(
            from: "Doctor number: DOC1\nx\nDoctor number: DOC2"
        )
        XCTAssertEqual(legacy.notes, "x\nDoctor number: DOC2")
        XCTAssertEqual(legacy.doctorNumber, "DOC1")
    }

    func testLegacyNotesComposeThenExtractRoundTrips() {
        for notes in [
            nil, "Plain note", "  First\r\nSecond  ", "Trailing LF\n",
            "\r\n\nLeading line breaks", "Doctor number: awaiting callback", "Doctor number: DOC777"
        ] as [String?] {
            let combined = CDLDocumentIdentifierService.legacyNotes(notes, doctorNumber: "DOC00987")
            let legacy = CDLDocumentIdentifierService.extractingLegacyDoctorNumber(from: combined)
            XCTAssertEqual(legacy.notes.map { Array($0.utf8) }, notes.map { Array($0.utf8) })
            XCTAssertEqual(legacy.doctorNumber, "DOC00987")
            for number in [nil, " \t"] as [String?] {
                let unchanged = CDLDocumentIdentifierService.legacyNotes(notes, doctorNumber: number)
                XCTAssertEqual(unchanged.map { Array($0.utf8) }, notes.map { Array($0.utf8) })
            }
        }
    }

    func testCaseNumbersListsEveryVisibleCN() {
        XCTAssertEqual(
            CDLDocumentIdentifierService.caseNumbers(in: "CN870254-1   CN870255-2"),
            ["CN870254-1", "CN870255-2"]
        )
        XCTAssertNil(CDLDocumentIdentifierService.caseNumber(in: "CN870254-1   CN870255-2"))
    }
}
