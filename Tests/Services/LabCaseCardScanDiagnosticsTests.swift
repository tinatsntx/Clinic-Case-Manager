import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCaseCardScanDiagnosticsTests: XCTestCase {
    func testDiagnosticsCodableRoundTripIncludesReasonsOCRAndPanVotes() throws {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 1200, height: 900)).image { context in
            UIColor.white.setFill(); context.fill(CGRect(x: 0, y: 0, width: 1200, height: 900))
        }
        let line = OCRLine(text: "SYNTHETIC SAM", normalizedText: "SYNTHETIC SAM", boundingBox: CGRect(x: 0.1, y: 0.7, width: 0.5, height: 0.1), confidence: 0.93, pass: .enhancedRaw, sourceRegion: .patientName)
        let evidence = LabCardFieldEvidence(field: .patientName, rawText: line.text, lines: [line], confidence: 0.93, source: .unlabeledRegion)
        let result = LabCaseCardScanResult(patientResolution: LabPatientLinkService.nameOnlyResolution(lastName: "SYNTHETIC", firstInitial: "S"), doctorName: nil, matchedKnownDoctor: false, debugEvidence: [evidence], patientReasonCodes: [LabCardPatientReason.last4Missing])
        let vote = LabCasePanColorStripVote(region: CGRect(x: 0, y: 0, width: 0.1, height: 1), family: .green, confidence: 0.72, averageRGB: LabCasePanColorRGB(red: 0.1, green: 0.8, blue: 0.1))
        let normalized = LabCardNormalizedImage(cardImage: image, enhancedImage: image, metadata: LabCardNormalizationMetadata(rectangleDetected: false, rectangleConfidence: nil, originalSize: image.size, normalizedSize: image.size))
        let diagnostics = LabCaseCardScanDiagnostics.make(normalized: normalized, result: result, panColor: LabCasePanColorObservation(family: .green, confidence: 0.72, stripVotes: [vote]), aiAssist: "not configured")
        XCTAssertEqual(try JSONDecoder().decode(LabCaseCardScanDiagnostics.self, from: JSONEncoder().encode(diagnostics)), diagnostics)
        XCTAssertTrue(diagnostics.patientReasonCodes.contains(LabCardPatientReason.last4Missing))
        XCTAssertTrue(diagnostics.patientReasonCodes.contains(LabCardPatientReason.rectangleNotDetected))
        XCTAssertEqual(diagnostics.fieldLines.first?.pass, "enhancedRaw")
        XCTAssertEqual(diagnostics.fieldLines.first?.source, .unlabeledRegion)
        let thumbnail = try XCTUnwrap(diagnostics.cardThumbnailPNG.flatMap(UIImage.init(data:)))
        XCTAssertLessThanOrEqual(max(thumbnail.size.width, thumbnail.size.height), 600)
    }
}
