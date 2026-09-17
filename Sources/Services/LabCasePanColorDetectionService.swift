import CoreGraphics
import Foundation
import UIKit

struct LabCasePanColorDetectionResult: Equatable {
    let panColorName: String
    let detectedFamilyName: String
    let confidence: Double
}

enum LabCasePanColorDetectionService {
    private enum ColorFamily: String, CaseIterable {
        case metal = "Metal"
        case red = "Red"
        case orange = "Orange"
        case yellow = "Yellow"
        case green = "Green"
        case blue = "Blue"
        case purple = "Purple"
        case pink = "Pink"
        case black = "Black"
        case white = "White"
    }

    private struct Candidate {
        let family: ColorFamily
        let confidence: Double
    }

    private struct PixelMetrics {
        var sampledCount: Int = 0
        var saturatedCount: Int = 0
        var neutralMidCount: Int = 0
        var blackCount: Int = 0
        var whiteCount: Int = 0
        var colorCounts: [ColorFamily: Int] = [:]
    }

    private struct SamplingRegion {
        let xStart: Double
        let xEnd: Double
        let yStart: Double
        let yEnd: Double
    }

    private static let outerPanRegions = [
        SamplingRegion(xStart: 0.03, xEnd: 0.30, yStart: 0.44, yEnd: 0.98),
        SamplingRegion(xStart: 0.70, xEnd: 0.97, yStart: 0.44, yEnd: 0.98),
        SamplingRegion(xStart: 0.03, xEnd: 0.97, yStart: 0.76, yEnd: 0.98)
    ]

    static func detectPanColor(
        in image: UIImage,
        configuredColorNames: [String],
        cardBounds: CGRect? = nil
    ) -> LabCasePanColorDetectionResult? {
        let namesByFamily = configuredColorNamesByFamily(configuredColorNames)
        guard !namesByFamily.isEmpty,
              let candidate = bestCandidate(from: image, cardBounds: cardBounds ?? LabCardImageNormalizer.cardBounds(in: image)),
              candidate.confidence >= 0.58,
              let configuredNames = namesByFamily[candidate.family],
              configuredNames.count == 1,
              let configuredName = configuredNames.first else {
            return nil
        }

        return LabCasePanColorDetectionResult(
            panColorName: configuredName,
            detectedFamilyName: candidate.family.rawValue,
            confidence: candidate.confidence
        )
    }

    private static func bestCandidate(from image: UIImage, cardBounds: CGRect?) -> Candidate? {
        guard let bitmap = bitmapData(from: image) else { return nil }
        // Classify all colors before matching the user's mappings. Otherwise an
        // unconfigured pink tray can turn into a configured red or white doctor.
        if let cardBounds {
            return candidateAroundCard(bitmap: bitmap, cardBounds: cardBounds)
        }
        let outerMetrics = metrics(
            from: bitmap.pixels,
            width: bitmap.width,
            height: bitmap.height,
            regions: outerPanRegions
        )
        if let outerColorCandidate = bestSaturatedColorCandidate(
            outerMetrics,
            minimumCoverage: 0.12,
            minimumPurity: 0.34
        ) {
            return outerColorCandidate
        }
        if let outerNeutralCandidate = bestNeutralCandidate(
            outerMetrics,
            preferredFamilies: [.metal]
        ) {
            return outerNeutralCandidate
        }

        return nil
    }

    private static func candidateAroundCard(
        bitmap: (pixels: [UInt8], width: Int, height: Int),
        cardBounds: CGRect
    ) -> Candidate? {
        let x0 = Double(cardBounds.minX), x1 = Double(cardBounds.maxX)
        let y0 = Double(cardBounds.minY), y1 = Double(cardBounds.maxY)
        // Sample the holder/rim just outside the card. The inside of the card,
        // wax, models and the towel below it cannot vote for the pan color.
        let regions = [
            SamplingRegion(xStart: x0 + 0.02, xEnd: (x0 + x1) / 2, yStart: max(0, y0 - 0.055), yEnd: y0 - 0.008),
            SamplingRegion(xStart: (x0 + x1) / 2, xEnd: x1 - 0.02, yStart: max(0, y0 - 0.055), yEnd: y0 - 0.008),
            SamplingRegion(xStart: max(0, x0 - 0.045), xEnd: x0 - 0.005, yStart: y0, yEnd: y1),
            SamplingRegion(xStart: x1 + 0.005, xEnd: min(1, x1 + 0.045), yStart: y0, yEnd: y1)
        ].filter { $0.xEnd > $0.xStart && $0.yEnd > $0.yStart }
        let allFamilies = Set(ColorFamily.allCases)
        let candidates = regions.compactMap { region -> Candidate? in
            let sample = metrics(from: bitmap.pixels, width: bitmap.width, height: bitmap.height, regions: [region])
            return bestSaturatedColorCandidate(sample, minimumCoverage: 0.22, minimumPurity: 0.60)
                ?? bestNeutralCandidate(sample, preferredFamilies: allFamilies)
        }
        let groups = Dictionary(grouping: candidates, by: \.family)
        let supported = groups.filter { $0.value.count >= 2 }
        guard supported.count == 1, let match = supported.first else { return nil }
        return Candidate(family: match.key, confidence: match.value.map(\.confidence).min() ?? 0)
    }

    private static func bestNeutralCandidate(
        _ metrics: PixelMetrics,
        preferredFamilies: Set<ColorFamily>
    ) -> Candidate? {
        guard metrics.sampledCount > 0 else { return nil }
        let total = Double(metrics.sampledCount)
        let saturatedFraction = Double(metrics.saturatedCount) / total
        let blackFraction = Double(metrics.blackCount) / total
        let whiteFraction = Double(metrics.whiteCount) / total
        let neutralMidFraction = Double(metrics.neutralMidCount) / total

        if preferredFamilies.contains(.black),
           blackFraction >= 0.18,
           blackFraction > whiteFraction * 1.8 {
            return Candidate(family: .black, confidence: min(0.92, 0.45 + blackFraction * 1.5))
        }

        if preferredFamilies.contains(.white),
           whiteFraction >= 0.38,
           saturatedFraction < 0.10 {
            return Candidate(family: .white, confidence: min(0.86, 0.35 + whiteFraction))
        }

        if preferredFamilies.contains(.metal),
           neutralMidFraction >= 0.24,
           saturatedFraction < 0.14 {
            return Candidate(family: .metal, confidence: min(0.88, 0.42 + neutralMidFraction * 1.35))
        }

        return nil
    }

    private static func bestSaturatedColorCandidate(
        _ metrics: PixelMetrics,
        minimumCoverage: Double = 0.035,
        minimumPurity: Double = 0.36
    ) -> Candidate? {
        guard metrics.saturatedCount > 0 else {
            return nil
        }
        let eligibleCounts = metrics.colorCounts
        guard !eligibleCounts.isEmpty,
              let top = eligibleCounts.max(by: { $0.value < $1.value }) else {
            return nil
        }

        let total = Double(metrics.sampledCount)
        let saturatedTotal = Double(eligibleCounts.values.reduce(0, +))
        let coverage = Double(top.value) / total
        let purity = Double(top.value) / saturatedTotal
        guard coverage >= minimumCoverage, purity >= minimumPurity else { return nil }

        let secondCount = eligibleCounts
            .filter { $0.key != top.key }
            .map(\.value)
            .max() ?? 0
        let margin = Double(top.value - secondCount) / saturatedTotal
        guard margin >= 0.10 || coverage >= 0.09 else { return nil }

        let confidence = min(0.96, 0.36 + purity * 0.34 + min(coverage * 2.2, 0.22) + max(margin, 0) * 0.18)
        return Candidate(family: top.key, confidence: confidence)
    }

    private static func metrics(
        from pixels: [UInt8],
        width: Int,
        height: Int,
        regions: [SamplingRegion]
    ) -> PixelMetrics {
        var metrics = PixelMetrics()
        guard !regions.isEmpty else { return metrics }
        let step = max(1, min(width, height) / 120)

        var y = 0
        while y < height {
            var x = 0
            while x < width {
                let normalizedX = Double(x) / Double(width)
                let normalizedY = Double(y) / Double(height)
                guard regions.contains(where: {
                    normalizedX >= $0.xStart && normalizedX < $0.xEnd
                        && normalizedY >= $0.yStart && normalizedY < $0.yEnd
                }) else {
                    x += step
                    continue
                }

                let offset = ((y * width) + x) * 4
                guard offset + 3 < pixels.count else {
                    x += step
                    continue
                }
                let alpha = pixels[offset + 3]
                guard alpha > 10 else {
                    x += step
                    continue
                }

                let red = Double(pixels[offset]) / 255.0
                let green = Double(pixels[offset + 1]) / 255.0
                let blue = Double(pixels[offset + 2]) / 255.0
                let hsv = hsvComponents(red: red, green: green, blue: blue)
                metrics.sampledCount += 1

                if hsv.value < 0.16 {
                    metrics.blackCount += 1
                } else if hsv.hue >= 330, hsv.saturation >= 0.15,
                          hsv.saturation < 0.52, hsv.value > 0.58 {
                    // Pale pink plastic is less saturated than the red wax it
                    // carries. Count it before the neutral/gray thresholds.
                    metrics.saturatedCount += 1
                    metrics.colorCounts[.pink, default: 0] += 1
                } else if hsv.saturation < 0.17, hsv.value > 0.80 {
                    metrics.whiteCount += 1
                } else if hsv.saturation < 0.22, hsv.value >= 0.18, hsv.value <= 0.82 {
                    metrics.neutralMidCount += 1
                } else if hsv.saturation >= 0.28, hsv.value >= 0.18 {
                    metrics.saturatedCount += 1
                    let family = saturatedFamily(forHue: hsv.hue, saturation: hsv.saturation, value: hsv.value)
                    metrics.colorCounts[family, default: 0] += 1
                }

                x += step
            }
            y += step
        }

        return metrics
    }

    private static func saturatedFamily(forHue hue: Double, saturation: Double, value: Double) -> ColorFamily {
        if hue < 18 || hue >= 345 {
            if value > 0.58, saturation < 0.52 {
                return .pink
            }
            return .red
        }
        if hue < 45 { return .orange }
        if hue < 75 { return .yellow }
        if hue < 165 { return .green }
        if hue < 245 { return .blue }
        if hue < 300 { return .purple }
        if hue < 345 { return .pink }
        return .red
    }

    private static func configuredColorNamesByFamily(_ colorNames: [String]) -> [ColorFamily: [String]] {
        var namesByFamily: [ColorFamily: [String]] = [:]
        var seenKeysByFamily: [ColorFamily: Set<String>] = [:]

        for colorName in colorNames {
            guard let family = configuredFamily(for: colorName) else { continue }
            let trimmed = LabDoctorPanColorMapping.trimmedDisplayValue(colorName)
            let key = LabDoctorPanColorMapping.panColorKey(trimmed)
            guard !trimmed.isEmpty,
                  seenKeysByFamily[family, default: []].insert(key).inserted else {
                continue
            }
            namesByFamily[family, default: []].append(trimmed)
        }

        return namesByFamily
    }

    private static func configuredFamily(for colorName: String) -> ColorFamily? {
        let key = LabDoctorPanColorMapping.panColorKey(colorName)
        guard !key.isEmpty else { return nil }

        if containsAny(key, ["metal", "silver", "stainless", "steel", "aluminum", "aluminium", "grey", "gray"]) {
            return .metal
        }
        if key.contains("black") { return .black }
        if key.contains("white") { return .white }
        if key.contains("pink") { return .pink }
        if containsAny(key, ["purple", "lavender", "violet"]) { return .purple }
        if containsAny(key, ["blue", "cyan", "aqua", "turquoise", "teal"]) { return .blue }
        if key.contains("green") { return .green }
        if key.contains("yellow") { return .yellow }
        if key.contains("orange") { return .orange }
        if key.contains("red") { return .red }
        return nil
    }

    private static func containsAny(_ value: String, _ needles: [String]) -> Bool {
        needles.contains { value.contains($0) }
    }

    private static func hsvComponents(red: Double, green: Double, blue: Double) -> (hue: Double, saturation: Double, value: Double) {
        let maximum = max(red, green, blue)
        let minimum = min(red, green, blue)
        let delta = maximum - minimum

        let hue: Double
        if delta == 0 {
            hue = 0
        } else if maximum == red {
            hue = 60 * ((green - blue) / delta).truncatingRemainder(dividingBy: 6)
        } else if maximum == green {
            hue = 60 * (((blue - red) / delta) + 2)
        } else {
            hue = 60 * (((red - green) / delta) + 4)
        }

        let normalizedHue = hue < 0 ? hue + 360 : hue
        let saturation = maximum == 0 ? 0 : delta / maximum
        return (normalizedHue, saturation, maximum)
    }

    private static func bitmapData(from image: UIImage, maxDimension: Int = 260) -> (pixels: [UInt8], width: Int, height: Int)? {
        let normalized = normalizedUpImage(image)
        guard let cgImage = normalized.cgImage else { return nil }

        let sourceWidth = cgImage.width
        let sourceHeight = cgImage.height
        guard sourceWidth > 0, sourceHeight > 0 else { return nil }

        let scale = min(1.0, Double(maxDimension) / Double(max(sourceWidth, sourceHeight)))
        let width = max(1, Int(Double(sourceWidth) * scale))
        let height = max(1, Int(Double(sourceHeight) * scale))
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        let bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue

        let didDraw = pixels.withUnsafeMutableBytes { buffer in
            guard let baseAddress = buffer.baseAddress,
                  let context = CGContext(
                    data: baseAddress,
                    width: width,
                    height: height,
                    bitsPerComponent: 8,
                    bytesPerRow: width * 4,
                    space: colorSpace,
                    bitmapInfo: bitmapInfo
                  ) else {
                return false
            }

            context.interpolationQuality = .medium
            context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }

        return didDraw ? (pixels, width, height) : nil
    }

    private static func normalizedUpImage(_ image: UIImage) -> UIImage {
        guard image.imageOrientation != .up else { return image }
        let renderer = UIGraphicsImageRenderer(size: image.size)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: image.size))
        }
    }
}
