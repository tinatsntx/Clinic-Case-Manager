import Foundation
import ImageIO
import UIKit
import Vision

enum OcrParser {
    private struct RecognizedLine {
        let text: String
        let boundingBox: CGRect
        let passPriority: Int
    }

    static func recognizeText(in image: UIImage) async throws -> String {
        guard let cgImage = image.cgImage else {
            throw NSError(
                domain: "OCR",
                code: -1,
                userInfo: [NSLocalizedDescriptionKey: "Invalid image"]
            )
        }

        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        var lines: [RecognizedLine] = []

        // Run two passes: one language-corrected and one raw for IDs/codes.
        lines += try recognizeLines(
            cgImage: cgImage,
            orientation: orientation,
            usesLanguageCorrection: true,
            minimumTextHeight: 0.02,
            passPriority: 0
        )
        lines += try recognizeLines(
            cgImage: cgImage,
            orientation: orientation,
            usesLanguageCorrection: false,
            minimumTextHeight: 0.008,
            passPriority: 1
        )

        // Normalize into reading order so field-to-value parsing stays aligned.
        lines.sort { lhs, rhs in
            let yDelta = abs(lhs.boundingBox.midY - rhs.boundingBox.midY)
            if yDelta > 0.012 {
                return lhs.boundingBox.midY > rhs.boundingBox.midY
            }
            let xDelta = abs(lhs.boundingBox.minX - rhs.boundingBox.minX)
            if xDelta > 0.006 {
                return lhs.boundingBox.minX < rhs.boundingBox.minX
            }
            return lhs.passPriority < rhs.passPriority
        }

        var seen = Set<String>()
        let deduped: [String] = lines.compactMap { line -> String? in
            let key = line.text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !key.isEmpty else { return nil }
            if seen.contains(key) { return nil }
            seen.insert(key)
            return key
        }

        return deduped.joined(separator: "\n")
    }

    private static func recognizeLines(
        cgImage: CGImage,
        orientation: CGImagePropertyOrientation,
        usesLanguageCorrection: Bool,
        minimumTextHeight: Float,
        passPriority: Int
    ) throws -> [RecognizedLine] {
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
        return observations.compactMap { observation in
            guard let text = observation.topCandidates(1).first?.string else { return nil }
            return RecognizedLine(text: text, boundingBox: observation.boundingBox, passPriority: passPriority)
        }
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
