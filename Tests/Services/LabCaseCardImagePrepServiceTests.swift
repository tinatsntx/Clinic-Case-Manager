import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCaseCardImagePrepServiceTests: XCTestCase {
    func testAIAssistImageKeepsCompositeInsideManagedImageLimit() {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 4032, height: 3024)).image { context in
            let cardRect = CGRect(x: 300, y: 260, width: 2700, height: 1900)
            context.cgContext.setFillColor(UIColor.yellow.cgColor)
            context.cgContext.fill(cardRect)
            context.cgContext.setStrokeColor(UIColor.black.cgColor)
            context.cgContext.setLineWidth(8)
            context.cgContext.stroke(cardRect)
            "Patient Name NORWOOD T\nSSN 8119\nDentist BV".draw(
                at: CGPoint(x: 420, y: 420),
                withAttributes: [
                    .font: UIFont.boldSystemFont(ofSize: 96),
                    .foregroundColor: UIColor.black
                ]
            )
        }

        let assistImage = LabCaseCardImagePrepService.aiAssistImage(from: image)

        XCTAssertNotNil(assistImage)
        XCTAssertLessThanOrEqual(max(assistImage?.size.width ?? 0, assistImage?.size.height ?? 0), 2200)
        XCTAssertGreaterThanOrEqual(assistImage?.size.width ?? 0, 1900)
    }
}
