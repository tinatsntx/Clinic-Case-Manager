import CoreImage
import Foundation
import UIKit
import Vision

struct LabCardNormalizationMetadata: Equatable {
    let rectangleDetected: Bool
    let rectangleConfidence: Float?
    let originalSize: CGSize
    let normalizedSize: CGSize
}

struct LabCardNormalizedImage {
    let cardImage: UIImage
    let enhancedImage: UIImage
    let metadata: LabCardNormalizationMetadata
}

enum LabCardImageNormalizer {
    private static let ciContext = CIContext()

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
                normalizedSize: rectifiedImage.size
            )
        )
    }

    private static func detectedCardRectangle(in cgImage: CGImage) -> VNRectangleObservation? {
        let request = VNDetectRectanglesRequest()
        request.maximumObservations = 1
        request.minimumConfidence = 0.35
        request.minimumAspectRatio = 0.35
        request.maximumAspectRatio = 1.0
        request.quadratureTolerance = 28

        let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up, options: [:])
        try? handler.perform([request])
        return request.results?.first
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
