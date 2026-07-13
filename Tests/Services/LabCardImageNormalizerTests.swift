import CoreGraphics
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCardImageNormalizerTests: XCTestCase {
    func testPrefersTextDenseCardRectangleOverContainingPan() {
        let rectangles = [
            LabCardRectangleSelectionCandidate(
                boundingBox: CGRect(x: 0.04, y: 0.05, width: 0.92, height: 0.82),
                confidence: 0.98
            ),
            LabCardRectangleSelectionCandidate(
                boundingBox: CGRect(x: 0.23, y: 0.39, width: 0.54, height: 0.37),
                confidence: 0.78
            )
        ]
        let text = [
            LabCardTextSelectionEvidence(
                boundingBox: CGRect(x: 0.28, y: 0.69, width: 0.40, height: 0.035),
                text: "DENTAL LABORATORY CARD"
            ),
            LabCardTextSelectionEvidence(
                boundingBox: CGRect(x: 0.28, y: 0.62, width: 0.34, height: 0.035),
                text: "Patient Name Ward, Charles"
            ),
            LabCardTextSelectionEvidence(
                boundingBox: CGRect(x: 0.28, y: 0.55, width: 0.18, height: 0.035),
                text: "SSN 0464"
            ),
            LabCardTextSelectionEvidence(
                boundingBox: CGRect(x: 0.28, y: 0.44, width: 0.24, height: 0.035),
                text: "Lab Procedures"
            )
        ]

        let selected = LabCardImageNormalizer.bestCardRectangleIndex(
            rectangles: rectangles,
            textEvidence: text
        )

        XCTAssertEqual(selected, 1)
    }

    func testRejectsLargePanAroundOneTinyTextLine() {
        let selected = LabCardImageNormalizer.bestCardRectangleIndex(
            rectangles: [
                LabCardRectangleSelectionCandidate(
                    boundingBox: CGRect(x: 0.04, y: 0.05, width: 0.92, height: 0.82),
                    confidence: 0.98
                )
            ],
            textEvidence: [
                LabCardTextSelectionEvidence(
                    boundingBox: CGRect(x: 0.34, y: 0.69, width: 0.28, height: 0.02),
                    text: "DENTAL LABORATORY CARD"
                )
            ]
        )

        XCTAssertNil(selected)
    }

    func testAcceptsSingleAnchorLineWhenItFillsCardCandidate() {
        let selected = LabCardImageNormalizer.bestCardRectangleIndex(
            rectangles: [
                LabCardRectangleSelectionCandidate(
                    boundingBox: CGRect(x: 0.20, y: 0.42, width: 0.60, height: 0.32),
                    confidence: 0.72
                )
            ],
            textEvidence: [
                LabCardTextSelectionEvidence(
                    boundingBox: CGRect(x: 0.28, y: 0.68, width: 0.42, height: 0.035),
                    text: "DENTAL LABORATORY CARD"
                )
            ]
        )

        XCTAssertEqual(selected, 0)
    }
}
