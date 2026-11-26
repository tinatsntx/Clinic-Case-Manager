import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCasePanColorDetectionServiceTests: XCTestCase {
    private let plasticPanCard = CGRect(x: 46, y: 146, width: 168, height: 78)
    private let metalPanCard = CGRect(x: 48, y: 123, width: 164, height: 27)
    private let dominantYellowCard = CGRect(x: 20, y: 30, width: 220, height: 210)
    private let redTrayCard = CGRect(x: 48, y: 54, width: 164, height: 90)

    func testCardFillingFrameCannotSupplyPanColor() {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 500)).image { context in
            UIColor.yellow.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 400, height: 500))
        }
        XCTAssertNil(LabCasePanColorDetectionService.observePanColor(in: image,
            cardBounds: CGRect(x: 0, y: 0, width: 1, height: 1)))
    }

    func testWhiteCardDoesNotOverrideMetalHolder() {
        let image = makeCardAndPan(pan: UIColor(white: 0.52, alpha: 1), card: .white)
        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image, configuredColorNames: ["White", "Metal"],
            cardBounds: CGRect(x: 0.16, y: 0.30, width: 0.68, height: 0.55)
        )
        XCTAssertEqual(result?.detectedFamilyName, "Metal")
    }

    func testPinkPanIsNotRedWaxOrWhiteCard() {
        let image = makeCardAndPan(pan: UIColor(red: 0.86, green: 0.65, blue: 0.70, alpha: 1), card: .white, wax: true)
        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image, configuredColorNames: ["White", "Pink", "Red", "Metal"],
            cardBounds: CGRect(x: 0.16, y: 0.30, width: 0.68, height: 0.55)
        )
        XCTAssertEqual(result?.detectedFamilyName, "Pink")
    }

    func testYellowOuterPerimeterWinsWhenDetectedRectangleIsInsidePaper() {
        let image = makeCardAndPan(pan: .yellow, card: .white)
        let observation = LabCasePanColorDetectionService.observePanColor(
            in: image,
            cardBounds: CGRect(x: 0.24, y: 0.38, width: 0.52, height: 0.30)
        )

        XCTAssertEqual(observation?.family, .yellow)
        XCTAssertTrue(observation?.isConfident == true)
        XCTAssertEqual(LabCasePanColorDetectionService.detectPanColor(
            in: image, configuredColorNames: ["White", "Yellow"],
            cardBounds: CGRect(x: 0.24, y: 0.38, width: 0.52, height: 0.30)
        )?.panColorName, "Yellow")
    }

    func testConflictingPerimeterColorsStayUnconfirmedWhenRectangleIsInsidePaper() throws {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 500)).image { context in
            UIColor.darkGray.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 400, height: 500))
            UIColor.yellow.setFill()
            context.fill(CGRect(x: 32, y: 80, width: 168, height: 400))
            UIColor.blue.setFill()
            context.fill(CGRect(x: 200, y: 80, width: 168, height: 400))
            UIColor.white.setFill()
            context.fill(CGRect(x: 64, y: 150, width: 272, height: 275))
        }
        let cardBounds = CGRect(x: 0.24, y: 0.38, width: 0.52, height: 0.30)
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: cardBounds))

        XCTAssertFalse(observation.isConfident)
        XCTAssertNil(LabCasePanColorDetectionService.detectPanColor(
            in: image, configuredColorNames: ["White", "Yellow", "Blue"], cardBounds: cardBounds
        ))
    }

    func testUnconfiguredPanColorDoesNotBecomeADifferentConfiguredColor() {
        let image = makeCardAndPan(pan: .green, card: .white)
        XCTAssertNil(LabCasePanColorDetectionService.detectPanColor(
            in: image, configuredColorNames: ["White", "Metal"],
            cardBounds: CGRect(x: 0.16, y: 0.30, width: 0.68, height: 0.55)
        ))
    }

    func testWhitePaperAloneIsNotEnoughToIdentifyAWhitePan() {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 260, height: 340)).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 260, height: 340))
        }
        XCTAssertNil(LabCasePanColorDetectionService.detectPanColor(in: image, configuredColorNames: ["White"]))
    }

    func testColoredCardFillingLowerFrameDoesNotVoteAsPan() throws {
        // Synthetic: red pan, yellow case card covering most of the lower frame.
        // The fixed outer strips used to land on the card and vote Yellow.
        let image = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 500)).image { context in
            UIColor(red: 0.88, green: 0.08, blue: 0.07, alpha: 1).setFill()
            context.fill(CGRect(x: 0, y: 0, width: 400, height: 500))
            UIColor(red: 0.96, green: 0.82, blue: 0.18, alpha: 1).setFill()
            context.fill(CGRect(x: 20, y: 150, width: 360, height: 310))
        }
        let cardBounds = CGRect(x: 0.05, y: 0.30, width: 0.90, height: 0.62)
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: cardBounds))

        XCTAssertEqual(observation.family, .red)
        XCTAssertTrue(observation.isConfident)
        XCTAssertEqual(LabCasePanColorDetectionService.detectPanColor(
            in: image, configuredColorNames: ["Yellow", "Red"], cardBounds: cardBounds
        )?.panColorName, "Red")
    }

    func testPinkCardOnBluePanReportsBluePan() throws {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 500)).image { context in
            UIColor(red: 0.02, green: 0.40, blue: 0.85, alpha: 1).setFill()
            context.fill(CGRect(x: 0, y: 0, width: 400, height: 500))
            UIColor(red: 0.96, green: 0.70, blue: 0.80, alpha: 1).setFill()
            context.fill(CGRect(x: 24, y: 120, width: 352, height: 350))
        }
        let cardBounds = CGRect(x: 0.06, y: 0.24, width: 0.88, height: 0.70)
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: cardBounds))

        XCTAssertEqual(observation.family, .blue)
        XCTAssertNotEqual(observation.family, .pink)
    }

    private func makeCardAndPan(pan: UIColor, card: UIColor, wax: Bool = false) -> UIImage {
        let size = CGSize(width: 400, height: 500)
        return UIGraphicsImageRenderer(size: size).image { context in
            UIColor.darkGray.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            pan.setFill()
            context.fill(CGRect(x: 32, y: 80, width: 336, height: 400))
            card.setFill()
            context.fill(CGRect(x: 64, y: 150, width: 272, height: 275))
            if wax {
                UIColor(red: 0.70, green: 0.15, blue: 0.12, alpha: 1).setFill()
                context.fill(CGRect(x: 64, y: 440, width: 272, height: 30))
            }
        }
    }

    func testDetectsConfiguredRedPlasticPan() {
        let image = makePanImage(panColor: UIColor(red: 0.90, green: 0.05, blue: 0.04, alpha: 1))

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Metal", "Red"],
            cardBounds: cardBounds(plasticPanCard, in: image)
        )

        XCTAssertEqual(result?.panColorName, "Red")
        XCTAssertEqual(result?.detectedFamilyName, "Red")
    }

    func testDetectsConfiguredMetalPan() {
        let image = makeMetalPanImage()

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Metal", "Red"],
            cardBounds: cardBounds(metalPanCard, in: image)
        )

        XCTAssertEqual(result?.panColorName, "Metal")
        XCTAssertEqual(result?.detectedFamilyName, "Metal")
    }

    func testDoesNotGuessWhenConfiguredNamesShareDetectedFamily() {
        let image = makeMetalPanImage()
        let bounds = cardBounds(metalPanCard, in: image)
        let observation = LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: bounds)
        XCTAssertEqual(observation?.family, .metal)
        XCTAssertTrue(observation?.isConfident == true)
        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Metal", "Silver"],
            cardBounds: bounds
        )

        XCTAssertNil(result)
    }

    func testDetectsConfiguredBluePlasticPanAlias() {
        let image = makePanImage(panColor: UIColor(red: 0.02, green: 0.58, blue: 0.92, alpha: 1))

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Aqua blue"],
            cardBounds: cardBounds(plasticPanCard, in: image)
        )

        XCTAssertEqual(result?.panColorName, "Aqua blue")
        XCTAssertEqual(result?.detectedFamilyName, "Blue")
    }

    func testDetectsRedTrayWhenYellowCardOccupiesUpperFrame() {
        let image = makeRedTrayWithDominantYellowCardImage()

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Yellow", "Red"],
            cardBounds: cardBounds(dominantYellowCard, in: image)
        )

        XCTAssertEqual(result?.panColorName, "Red")
        XCTAssertEqual(result?.detectedFamilyName, "Red")
    }

    func testDetectsRedTrayAroundLargeBlueBowl() {
        let image = makeRedTrayWithBlueBowlImage()

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Blue", "Red"],
            cardBounds: cardBounds(redTrayCard, in: image)
        )

        XCTAssertEqual(result?.panColorName, "Red")
        XCTAssertEqual(result?.detectedFamilyName, "Red")
    }

    func testDoesNotTreatIsolatedBlueBowlAsPan() {
        let size = CGSize(width: 260, height: 340)
        let image = UIGraphicsImageRenderer(size: size).image { context in
            context.cgContext.setFillColor(UIColor(white: 0.92, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: size))
            context.cgContext.setFillColor(UIColor(red: 0.05, green: 0.50, blue: 0.92, alpha: 1).cgColor)
            context.cgContext.fillEllipse(in: CGRect(x: 82, y: 164, width: 96, height: 92))
        }

        XCTAssertEqual(LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: nil)?.family, .white)
        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Blue"]
        )

        XCTAssertNil(result)
    }

    func testDetectsMetalPanAroundBlueBowl() {
        let image = makeMetalPanImage(blueBowl: true)

        let result = LabCasePanColorDetectionService.detectPanColor(
            in: image,
            configuredColorNames: ["Blue", "Metal"],
            cardBounds: cardBounds(metalPanCard, in: image)
        )

        XCTAssertEqual(result?.panColorName, "Metal")
        XCTAssertEqual(result?.detectedFamilyName, "Metal")
    }

    func testNoCardBoundsCapsColoredAndNeutralConfidenceBelowSelection() throws {
        let size = CGSize(width: 260, height: 340)
        let renderer = UIGraphicsImageRenderer(size: size)
        let flatBackground = renderer.image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
        let neutral = renderer.image { context in
            UIColor(white: 0.52, alpha: 1).setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
        let fixtures: [(UIImage, LabCasePanColorFamily)] = [
            (makeCardAndPan(pan: .green, card: .white), .green),
            (flatBackground, .white),
            (neutral, .metal)
        ]

        for (image, family) in fixtures {
            let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: image, cardBounds: nil))
            XCTAssertEqual(observation.family, family)
            XCTAssertLessThanOrEqual(observation.confidence, 0.57)
            XCTAssertFalse(observation.isConfident)
        }
    }

    private func cardBounds(_ card: CGRect, in image: UIImage) -> CGRect {
        card.applying(CGAffineTransform(scaleX: 1 / image.size.width, y: 1 / image.size.height))
    }

    private func makePanImage(panColor: UIColor) -> UIImage {
        let size = CGSize(width: 260, height: 340)
        return UIGraphicsImageRenderer(size: size).image { context in
            context.cgContext.setFillColor(UIColor(white: 0.92, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: size))

            context.cgContext.setFillColor(panColor.cgColor)
            context.cgContext.fill(CGRect(x: 26, y: 104, width: 208, height: 206))

            context.cgContext.setFillColor(UIColor.white.cgColor)
            context.cgContext.fill(self.plasticPanCard)

            context.cgContext.setStrokeColor(UIColor(white: 0.15, alpha: 1).cgColor)
            context.cgContext.setLineWidth(2)
            context.cgContext.stroke(self.plasticPanCard)
        }
    }

    private func makeMetalPanImage(blueBowl: Bool = false) -> UIImage {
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

            context.cgContext.setFillColor(UIColor.white.cgColor)
            context.cgContext.fill(self.metalPanCard)

            if blueBowl {
                context.cgContext.setFillColor(UIColor(red: 0.05, green: 0.50, blue: 0.92, alpha: 1).cgColor)
                context.cgContext.fillEllipse(in: CGRect(x: 72, y: 154, width: 116, height: 112))
            }
        }
    }

    private func makeRedTrayWithDominantYellowCardImage() -> UIImage {
        let size = CGSize(width: 260, height: 340)
        return UIGraphicsImageRenderer(size: size).image { context in
            context.cgContext.setFillColor(UIColor(white: 0.92, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: size))

            context.cgContext.setFillColor(UIColor(red: 0.88, green: 0.08, blue: 0.07, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(x: 20, y: 80, width: 220, height: 250))

            context.cgContext.setFillColor(UIColor(red: 0.96, green: 0.82, blue: 0.18, alpha: 1).cgColor)
            context.cgContext.fill(self.dominantYellowCard)

            context.cgContext.setFillColor(UIColor(red: 0.94, green: 0.12, blue: 0.68, alpha: 1).cgColor)
            context.cgContext.fillEllipse(in: CGRect(x: 84, y: 220, width: 92, height: 54))
        }
    }

    private func makeRedTrayWithBlueBowlImage() -> UIImage {
        let size = CGSize(width: 260, height: 340)
        return UIGraphicsImageRenderer(size: size).image { context in
            context.cgContext.setFillColor(UIColor(white: 0.92, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: size))

            context.cgContext.setFillColor(UIColor(red: 0.88, green: 0.07, blue: 0.06, alpha: 1).cgColor)
            context.cgContext.fill(CGRect(x: 16, y: 112, width: 228, height: 218))

            context.cgContext.setFillColor(UIColor(red: 0.04, green: 0.52, blue: 0.94, alpha: 1).cgColor)
            context.cgContext.fillEllipse(in: CGRect(x: 52, y: 148, width: 156, height: 132))

            context.cgContext.setFillColor(UIColor.white.cgColor)
            context.cgContext.fill(self.redTrayCard)
        }
    }
}


extension LabCasePanColorDetectionServiceTests {
    func testObservationReportsFamilyWithoutConfiguredNames() throws {
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: makeCardAndPan(pan: .green, card: .white), cardBounds: CGRect(x: 0.16, y: 0.30, width: 0.68, height: 0.55)))
        XCTAssertEqual(observation.family, .green)
        XCTAssertTrue(observation.isConfident)
    }

    func testObservationBelowThresholdIsNotConfident() throws {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 260, height: 340)).image { context in
            UIColor.white.setFill(); context.fill(CGRect(x: 0, y: 0, width: 260, height: 340))
        }
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: image))
        XCTAssertEqual(observation.family, .white)
        XCTAssertFalse(observation.isConfident)
        XCTAssertNil(LabCasePanColorDetectionService.detectPanColor(in: image, configuredColorNames: ["White"]))
    }

    func testObservationExposesCardEdgeAndOuterPerimeterVotes() throws {
        let observation = try XCTUnwrap(LabCasePanColorDetectionService.observePanColor(in: makeCardAndPan(pan: .blue, card: .white), cardBounds: CGRect(x: 0.16, y: 0.30, width: 0.68, height: 0.55)))
        XCTAssertEqual(observation.stripVotes.count, 7)
        XCTAssertTrue(observation.stripVotes.allSatisfy { $0.family == .blue && $0.averageRGB.blue > $0.averageRGB.red })
        XCTAssertTrue(observation.stripVotes.allSatisfy { !$0.region.isEmpty })
    }

    func testConfiguredNameForFamilyRequiresUniqueAlias() {
        XCTAssertEqual(LabCasePanColorDetectionService.configuredName(forFamily: .blue, configuredColorNames: ["Aqua", "Red"]), "Aqua")
        XCTAssertNil(LabCasePanColorDetectionService.configuredName(forFamily: .blue, configuredColorNames: ["Aqua", "Blue"]))
        XCTAssertNil(LabCasePanColorDetectionService.configuredName(forFamily: .green, configuredColorNames: []))
    }
}
