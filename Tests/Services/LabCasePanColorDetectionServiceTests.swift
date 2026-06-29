import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCasePanColorDetectionServiceTests: XCTestCase {
    func testDetectsConfiguredRedPlasticPan() {
        let image = makePanImage(panColor: UIColor(red: 0.90, green: 0.05, blue: 0.04, alpha: 1))

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Metal", "Red"]
        )

        XCTAssertEqual(result?.panColorName, "Red")
        XCTAssertEqual(result?.detectedFamilyName, "Red")
    }

    func testDetectsConfiguredMetalPan() {
        let image = makeMetalPanImage()

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Metal", "Red"]
        )

        XCTAssertEqual(result?.panColorName, "Metal")
        XCTAssertEqual(result?.detectedFamilyName, "Metal")
    }

    func testDoesNotGuessWhenConfiguredNamesShareDetectedFamily() {
        let image = makeMetalPanImage()

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Metal", "Silver"]
        )

        XCTAssertNil(result)
    }

    func testDetectsConfiguredBluePlasticPanAlias() {
        let image = makePanImage(panColor: UIColor(red: 0.02, green: 0.58, blue: 0.92, alpha: 1))

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Aqua blue"]
        )

        XCTAssertEqual(result?.panColorName, "Aqua blue")
        XCTAssertEqual(result?.detectedFamilyName, "Blue")
    }

    private func makePanImage(panColor: UIColor) -> UIImage {
        let size = CGSize(width: 260, height: 340)
        return UIGraphicsImageRenderer(size: size).image { context in
            context.cgContext.setFillColor(UIColor(white: 0.92, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: size))

            context.cgContext.setFillColor(panColor.cgColor)
            context.cgContext.fill(CGRect(x: 26, y: 104, width: 208, height: 206))

            context.cgContext.setFillColor(UIColor.white.cgColor)
            context.cgContext.fill(CGRect(x: 46, y: 146, width: 168, height: 78))

            context.cgContext.setStrokeColor(UIColor(white: 0.15, alpha: 1).cgColor)
            context.cgContext.setLineWidth(2)
            context.cgContext.stroke(CGRect(x: 46, y: 146, width: 168, height: 78))
        }
    }

    private func makeMetalPanImage() -> UIImage {
        let size = CGSize(width: 260, height: 340)
        return UIGraphicsImageRenderer(size: size).image { context in
            context.cgContext.setFillColor(UIColor(white: 0.88, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: size))

            let panRect = CGRect(x: 24, y: 96, width: 212, height: 214)
            context.cgContext.setFillColor(UIColor(white: 0.52, alpha: 1).cgColor)
            context.cgContext.fill(panRect)

            context.cgContext.setFillColor(UIColor(white: 0.73, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(x: 24, y: 96, width: 212, height: 24))
            context.cgContext.fill(CGRect(x: 24, y: 286, width: 212, height: 24))
            context.cgContext.fill(CGRect(x: 24, y: 96, width: 24, height: 214))
            context.cgContext.fill(CGRect(x: 212, y: 96, width: 24, height: 214))

            context.cgContext.setStrokeColor(UIColor(white: 0.35, alpha: 1).cgColor)
            context.cgContext.setLineWidth(4)
            context.cgContext.stroke(panRect)
        }
    }
}
