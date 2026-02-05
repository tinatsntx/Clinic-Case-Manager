import Foundation
import ImageIO
import UIKit
import Vision

enum OcrParser {
    static func recognizeText(in image: UIImage) async throws -> String {
        guard let cgImage = image.cgImage else {
            throw NSError(
                domain: "OCR",
                code: -1,
                userInfo: [NSLocalizedDescriptionKey: "Invalid image"]
            )
        }

        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        var lines: [String] = []

        // Run two passes: one language-corrected and one raw for IDs/codes.
        lines += try recognizeLines(
            cgImage: cgImage,
            orientation: orientation,
            usesLanguageCorrection: true,
            minimumTextHeight: 0.02
        )
        lines += try recognizeLines(
            cgImage: cgImage,
            orientation: orientation,
            usesLanguageCorrection: false,
            minimumTextHeight: 0.008
        )

        var seen = Set<String>()
        let deduped = lines.filter { line in
            let key = line.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !key.isEmpty else { return false }
            if seen.contains(key) { return false }
            seen.insert(key)
            return true
        }

        return deduped.joined(separator: "\n")
    }

    private static func recognizeLines(
        cgImage: CGImage,
        orientation: CGImagePropertyOrientation,
        usesLanguageCorrection: Bool,
        minimumTextHeight: Float
    ) throws -> [String] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = usesLanguageCorrection
        request.minimumTextHeight = minimumTextHeight
        request.recognitionLanguages = ["en-US"]
        request.customWords = [
            "CDL", "DOC", "RPD", "vacuformed", "retainer", "shade",
            "mandibular", "maxillary", "implant", "occlusal"
        ]

        let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
        try handler.perform([request])
        let observations = request.results ?? []
        return observations.compactMap { $0.topCandidates(1).first?.string }
    }
}

private extension CGImagePropertyOrientation {
    init(_ orientation: UIImage.Orientation) {
        switch orientation {
        case .up: self = .up
        case .down: self = .down
        case .left: self = .left
        case .right: self = .right
        case .upMirrored: self = .upMirrored
        case .downMirrored: self = .downMirrored
        case .leftMirrored: self = .leftMirrored
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}
