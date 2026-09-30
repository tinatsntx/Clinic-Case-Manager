import CoreImage
import Foundation
import UIKit
import Vision

struct LabCardNormalizationMetadata: Equatable {
    let rectangleDetected: Bool
    let rectangleConfidence: Float?
    let originalSize: CGSize
    let normalizedSize: CGSize
    var cardBounds: CGRect? = nil
}

struct LabCardNormalizedImage {
    let cardImage: UIImage
    let enhancedImage: UIImage
    let metadata: LabCardNormalizationMetadata
}

struct LabCardRectangleSelectionCandidate: Equatable {
    let boundingBox: CGRect
    let confidence: Float
}

struct LabCardTextSelectionEvidence: Equatable {
    let boundingBox: CGRect
    let text: String
}

enum LabCardImageNormalizer {
    private static let ciContext = CIContext()

    /// Top-left image coordinates, used to keep the paper out of pan sampling.
    static func cardBounds(in image: UIImage) -> CGRect? {
        guard let cgImage = image.normalizedUpOrientation().cgImage,
              let rectangle = detectedCardRectangle(in: cgImage) else { return nil }
        let box = rectangle.boundingBox
        return CGRect(x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height)
    }

    static func normalize(_ image: UIImage) async -> LabCardNormalizedImage {
        let orientationFixedImage = image.normalizedUpOrientation()
        let originalSize = image.size

        guard let cgImage = orientationFixedImage.cgImage else {
            return LabCardNormalizedImage(
                cardImage: orientationFixedImage,
                enhancedImage: orientationFixedImage,
                metadata: LabCardNormalizationMetadata(
                    rectangleDetected: false,
                    rectangleConfidence: nil,
                    originalSize: originalSize,
                    normalizedSize: orientationFixedImage.size
                )
            )
        }

        let observation = detectedCardRectangle(in: cgImage)
        let rectifiedImage = observation.flatMap {
            perspectiveCorrectedImage(from: orientationFixedImage, observation: $0)
        } ?? orientationFixedImage
        let enhancedImage = contrastEnhancedImage(from: rectifiedImage) ?? rectifiedImage

        return LabCardNormalizedImage(
            cardImage: rectifiedImage,
            enhancedImage: enhancedImage,
            metadata: LabCardNormalizationMetadata(
                rectangleDetected: observation != nil,
                rectangleConfidence: observation?.confidence,
                originalSize: originalSize,
                normalizedSize: rectifiedImage.size,
                cardBounds: observation.map { CGRect(x: $0.boundingBox.minX, y: 1 - $0.boundingBox.maxY, width: $0.boundingBox.width, height: $0.boundingBox.height) }
            )
        )
    }

    private static func detectedCardRectangle(in cgImage: CGImage) -> VNRectangleObservation? {
        let rectangleRequest = VNDetectRectanglesRequest()
        rectangleRequest.maximumObservations = 8
        rectangleRequest.minimumConfidence = 0.30
        rectangleRequest.minimumAspectRatio = 0.25
        rectangleRequest.maximumAspectRatio = 1.0
        rectangleRequest.quadratureTolerance = 30

        let textRequest = VNRecognizeTextRequest()
        textRequest.recognitionLevel = .accurate
        textRequest.usesLanguageCorrection = false
        textRequest.minimumTextHeight = 0.006
        textRequest.recognitionLanguages = ["en-US"]
        textRequest.customWords = [
            "DENTAL", "LABORATORY", "Patient", "SSN", "Dentist", "Category", "Procedures"
        ]

        let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up, options: [:])
        try? handler.perform([rectangleRequest, textRequest])

        let rectangles = rectangleRequest.results ?? []
        let candidates = rectangles.map {
            LabCardRectangleSelectionCandidate(
                boundingBox: $0.boundingBox,
                confidence: $0.confidence
            )
        }
        let textEvidence = (textRequest.results ?? []).compactMap { observation -> LabCardTextSelectionEvidence? in
            guard let text = observation.topCandidates(1).first?.string else { return nil }
            return LabCardTextSelectionEvidence(
                boundingBox: observation.boundingBox,
                text: text
            )
        }

        guard let selectedIndex = bestCardRectangleIndex(
            rectangles: candidates,
            textEvidence: textEvidence
        ) else {
            return nil
        }
        return rectangles[selectedIndex]
    }

    static func bestCardRectangleIndex(
        rectangles: [LabCardRectangleSelectionCandidate],
        textEvidence: [LabCardTextSelectionEvidence]
    ) -> Int? {
        let ranked = rectangles.indices.compactMap { index -> (index: Int, score: Double, area: CGFloat)? in
            let rectangle = rectangles[index]
            let rectangleArea = area(of: rectangle.boundingBox)
            guard rectangleArea >= 0.02 else { return nil }

            let containedText = textEvidence.compactMap { evidence -> (evidence: LabCardTextSelectionEvidence, overlapArea: CGFloat)? in
                let textArea = area(of: evidence.boundingBox)
                guard textArea > 0 else { return nil }
                let overlapArea = area(of: rectangle.boundingBox.intersection(evidence.boundingBox))
                guard overlapArea / textArea >= 0.55 else { return nil }
                return (evidence, overlapArea)
            }
            guard !containedText.isEmpty else { return nil }

            let anchorHits = containedText.filter { isLabCardAnchor($0.evidence.text) }.count
            guard anchorHits > 0 || containedText.count >= 3 else { return nil }

            let textBounds = containedText
                .dropFirst()
                .reduce(containedText[0].evidence.boundingBox) { partial, item in
                    partial.union(item.evidence.boundingBox)
                }
            let textSpanRatio = area(of: textBounds) / rectangleArea
            guard textSpanRatio >= 0.018 else { return nil }

            let glyphCoverage = containedText.map { $0.overlapArea }.reduce(0, +) / rectangleArea
            let score = Double(anchorHits) * 120
                + Double(min(containedText.count, 24)) * 8
                + Double(min(textSpanRatio, 1)) * 140
                + Double(min(glyphCoverage, 0.25)) * 500
                + Double(rectangle.confidence) * 10
                - Double(rectangleArea) * 4
            return (index, score, rectangleArea)
        }

        return ranked.max { lhs, rhs in
            if abs(lhs.score - rhs.score) > 0.001 {
                return lhs.score < rhs.score
            }
            return lhs.area > rhs.area
        }?.index
    }

    private static func isLabCardAnchor(_ value: String) -> Bool {
        let normalized = value
            .uppercased()
            .replacingOccurrences(of: #"[^A-Z0-9\s]"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return [
            "DENTAL LABORATORY",
            "PATIENT NAME",
            "PATIENT S NAME",
            "LAB PROCEDURES",
            "SSN",
            "DENTIST",
            "CATEGORY"
        ].contains { normalized.contains($0) }
    }

    private static func area(of rect: CGRect) -> CGFloat {
        guard !rect.isNull, !rect.isInfinite else { return 0 }
        return max(0, rect.width) * max(0, rect.height)
    }

    private static func perspectiveCorrectedImage(
        from image: UIImage,
        observation: VNRectangleObservation
    ) -> UIImage? {
        guard let cgImage = image.cgImage else { return nil }
        let input = CIImage(cgImage: cgImage)
        let extent = input.extent
        let filter = CIFilter(name: "CIPerspectiveCorrection")
        filter?.setValue(input, forKey: kCIInputImageKey)
        filter?.setValue(CIVector(cgPoint: ciPoint(observation.topLeft, in: extent)), forKey: "inputTopLeft")
        filter?.setValue(CIVector(cgPoint: ciPoint(observation.topRight, in: extent)), forKey: "inputTopRight")
        filter?.setValue(CIVector(cgPoint: ciPoint(observation.bottomLeft, in: extent)), forKey: "inputBottomLeft")
        filter?.setValue(CIVector(cgPoint: ciPoint(observation.bottomRight, in: extent)), forKey: "inputBottomRight")

        guard let output = filter?.outputImage,
              let outputCGImage = ciContext.createCGImage(output, from: output.extent) else {
            return nil
        }
        return UIImage(cgImage: outputCGImage, scale: image.scale, orientation: .up)
    }

    private static func contrastEnhancedImage(from image: UIImage) -> UIImage? {
        guard let cgImage = image.cgImage else { return nil }
        let input = CIImage(cgImage: cgImage)

        let colorControls = CIFilter(name: "CIColorControls")
        colorControls?.setValue(input, forKey: kCIInputImageKey)
        colorControls?.setValue(1.3, forKey: kCIInputContrastKey)
        colorControls?.setValue(0.0, forKey: kCIInputSaturationKey)
        colorControls?.setValue(0.02, forKey: kCIInputBrightnessKey)

        let sharpen = CIFilter(name: "CISharpenLuminance")
        sharpen?.setValue(colorControls?.outputImage ?? input, forKey: kCIInputImageKey)
        sharpen?.setValue(0.35, forKey: "inputSharpness")

        guard let output = sharpen?.outputImage,
              let outputCGImage = ciContext.createCGImage(output, from: output.extent) else {
            return nil
        }
        return UIImage(cgImage: outputCGImage, scale: image.scale, orientation: .up)
    }

    private static func ciPoint(_ point: CGPoint, in extent: CGRect) -> CGPoint {
        CGPoint(
            x: extent.minX + point.x * extent.width,
            y: extent.minY + point.y * extent.height
        )
    }
}

private extension UIImage {
    func normalizedUpOrientation() -> UIImage {
        guard imageOrientation != .up else { return self }
        let renderer = UIGraphicsImageRenderer(size: size)
        return renderer.image { _ in
            draw(in: CGRect(origin: .zero, size: size))
        }
    }
}
