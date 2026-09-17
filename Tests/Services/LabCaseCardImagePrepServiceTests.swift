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

    func testContactSheetLabelsRemainReadableOnWhitePaperInDarkMode() throws {
        let source = UIGraphicsImageRenderer(size: CGSize(width: 200, height: 120)).image { context in
            UIColor.white.setFill()
            context.cgContext.fill(CGRect(x: 0, y: 0, width: 200, height: 120))
        }
        var darkImage: UIImage?
        var lightImage: UIImage?
        UITraitCollection(userInterfaceStyle: .dark).performAsCurrent {
            darkImage = LabCaseCardImagePrepService.aiAssistImage(from: source)
        }
        UITraitCollection(userInterfaceStyle: .light).performAsCurrent {
            lightImage = LabCaseCardImagePrepService.aiAssistImage(from: source)
        }

        // The top contact-sheet label occupies this white band, above all
        // source images. White text here would produce no dark ink pixels.
        let darkInk = try labelInkPixelCount(in: XCTUnwrap(darkImage))
        let lightInk = try labelInkPixelCount(in: XCTUnwrap(lightImage))
        XCTAssertGreaterThan(darkInk, 100)
        XCTAssertEqual(darkInk, lightInk)
    }

    private func labelInkPixelCount(in image: UIImage) throws -> Int {
        let image = try XCTUnwrap(image.cgImage)
        let label = try XCTUnwrap(image.cropping(to: CGRect(x: 24, y: 24, width: 400, height: 38)))
        var pixels = [UInt8](repeating: 255, count: label.width * label.height)
        try pixels.withUnsafeMutableBytes { bytes in
            let context = try XCTUnwrap(CGContext(
                data: bytes.baseAddress,
                width: label.width,
                height: label.height,
                bitsPerComponent: 8,
                bytesPerRow: label.width,
                space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue
            ))
            context.draw(label, in: CGRect(x: 0, y: 0, width: CGFloat(label.width), height: CGFloat(label.height)))
        }
        return pixels.filter { $0 < 128 }.count
    }

    func testUnrectifiedCardFocusPreservesLeftIdentityEdgeAndTargetsCardBand() {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 1000, height: 1500)).image { _ in }

        let focused = LabCaseCardImagePrepService.focusedCardCrop(
            from: image,
            imageIsCardRectified: false
        )

        XCTAssertEqual(focused?.size.width ?? 0, 960, accuracy: 1)
        XCTAssertEqual(focused?.size.height ?? 0, 960, accuracy: 1)
    }

    func testRectifiedCardFocusKeepsEntireNameIncludingRightHandFirstName() {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 1000, height: 600)).image { _ in }

        let focused = LabCaseCardImagePrepService.focusedCardCrop(
            from: image,
            imageIsCardRectified: true
        )

        XCTAssertEqual(focused?.size.width ?? 0, 1000, accuracy: 1)
        XCTAssertEqual(focused?.size.height ?? 0, 600, accuracy: 1)
    }
}
