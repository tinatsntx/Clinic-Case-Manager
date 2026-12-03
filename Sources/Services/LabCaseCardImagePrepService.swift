import CoreImage
import CoreImage.CIFilterBuiltins
import UIKit

enum LabCaseCardImagePrepService {
    private static let maxIntermediateWidth: CGFloat = 1600
    private static let maxCellWidth: CGFloat = 980
    private static let maxCellHeight: CGFloat = 760
    private static let leftVisibleRatio: CGFloat = 1.0
    private static let patientHeaderHeightRatio: CGFloat = 0.50
    // Bench photos commonly place the card across the full image width. A
    // large horizontal inset removes the left-aligned surname before either
    // Vision or the AI handwriting assist can read it.
    private static let sceneFocusHorizontalInsetRatio: CGFloat = 0.02
    private static let sceneFocusTopRatio: CGFloat = 0.12
    private static let sceneFocusHeightRatio: CGFloat = 0.64
    private static let labelHeight: CGFloat = 38
    private static let margin: CGFloat = 24
    private static let panelSpacing: CGFloat = 18
    private static let columnSpacing: CGFloat = 18
    private static let columnCount = 2

    static func aiAssistImage(
        from image: UIImage,
        imageIsCardRectified: Bool = false
    ) -> UIImage? {
        let normalized = normalizedImage(image)
        let fullCard = resizedImage(normalized, maxPixelWidth: maxIntermediateWidth) ?? normalized
        let cardFocus = focusedCardCrop(
            from: normalized,
            imageIsCardRectified: imageIsCardRectified
        ).flatMap {
            resizedImage($0, maxPixelWidth: maxIntermediateWidth)
        } ?? fullCard
        let patientHeader = patientHeaderCrop(from: cardFocus).flatMap {
            resizedImage($0, maxPixelWidth: maxIntermediateWidth)
        } ?? fullCard
        let enhancedHeader = enhancedReadableImage(from: patientHeader) ?? patientHeader

        return contactSheet(panels: [
            (label: "FULL PHOTO / CARD", image: fullCard),
            (label: "CARD FOCUS CROP", image: cardFocus),
            (label: "PATIENT + SSN HEADER CROP", image: patientHeader),
            (label: "CONTRAST-ENHANCED HEADER CROP", image: enhancedHeader)
        ])
    }

    private static func normalizedImage(_ image: UIImage) -> UIImage {
        guard image.imageOrientation != .up else { return image }
        let renderer = UIGraphicsImageRenderer(size: image.size)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: image.size))
        }
    }

    private static func leftVisibleCrop(from image: UIImage) -> UIImage? {
        guard let cgImage = image.cgImage else { return nil }
        let cropRect = CGRect(
            x: 0,
            y: 0,
            width: CGFloat(cgImage.width) * leftVisibleRatio,
            height: CGFloat(cgImage.height)
        ).integral
        guard let cropped = cgImage.cropping(to: cropRect) else { return nil }
        return UIImage(cgImage: cropped, scale: image.scale, orientation: .up)
    }

    static func focusedCardCrop(
        from image: UIImage,
        imageIsCardRectified: Bool
    ) -> UIImage? {
        if imageIsCardRectified {
            return leftVisibleCrop(from: image)
        }

        guard let cgImage = image.cgImage else { return nil }
        let width = CGFloat(cgImage.width)
        let height = CGFloat(cgImage.height)
        let cropRect = CGRect(
            x: width * sceneFocusHorizontalInsetRatio,
            y: height * sceneFocusTopRatio,
            width: width * (1 - sceneFocusHorizontalInsetRatio * 2),
            height: height * sceneFocusHeightRatio
        ).integral
        guard let cropped = cgImage.cropping(to: cropRect) else { return nil }
        return UIImage(cgImage: cropped, scale: image.scale, orientation: .up)
    }

    private static func patientHeaderCrop(from image: UIImage) -> UIImage? {
        guard let cgImage = image.cgImage else { return nil }
        let cropRect = CGRect(
            x: 0,
            y: 0,
            width: CGFloat(cgImage.width),
            height: max(1, CGFloat(cgImage.height) * patientHeaderHeightRatio)
        ).integral
        guard let cropped = cgImage.cropping(to: cropRect) else { return nil }
        return UIImage(cgImage: cropped, scale: image.scale, orientation: .up)
    }

    private static func resizedImage(_ image: UIImage, maxPixelWidth: CGFloat) -> UIImage? {
        guard image.size.width > 0, image.size.height > 0 else { return nil }
        guard image.size.width > maxPixelWidth else { return image }

        let scale = maxPixelWidth / image.size.width
        let size = CGSize(width: maxPixelWidth, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }

    private static let sharedCIContext = CIContext(options: nil)

    private static func enhancedReadableImage(from image: UIImage) -> UIImage? {
        guard let inputImage = CIImage(image: image) else { return nil }

        let colorControls = CIFilter.colorControls()
        colorControls.inputImage = inputImage
        colorControls.saturation = 0
        colorControls.brightness = 0.04
        colorControls.contrast = 1.45

        let sharpen = CIFilter.sharpenLuminance()
        sharpen.inputImage = colorControls.outputImage
        sharpen.sharpness = 0.55

        guard let outputImage = sharpen.outputImage,
              let cgImage = sharedCIContext.createCGImage(outputImage, from: outputImage.extent) else {
            return nil
        }
        return UIImage(cgImage: cgImage, scale: image.scale, orientation: .up)
    }

    private static func contactSheet(panels: [(label: String, image: UIImage)]) -> UIImage? {
        let sizedPanels = panels.compactMap { panel -> (label: String, image: UIImage, size: CGSize)? in
            let size = fittedSize(for: panel.image.size, maxWidth: maxCellWidth, maxHeight: maxCellHeight)
            guard size.width > 0, size.height > 0 else { return nil }
            return (panel.label, panel.image, size)
        }
        guard !sizedPanels.isEmpty else { return nil }

        let columns = min(columnCount, sizedPanels.count)
        let rows = Int(ceil(Double(sizedPanels.count) / Double(columns)))
        let contentWidth = CGFloat(columns) * maxCellWidth + CGFloat(columns - 1) * columnSpacing
        let contentHeight = CGFloat(rows) * (labelHeight + maxCellHeight) + CGFloat(rows - 1) * panelSpacing

        let canvasSize = CGSize(
            width: contentWidth + margin * 2,
            height: contentHeight + margin * 2
        )
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1

        return UIGraphicsImageRenderer(size: canvasSize, format: format).image { context in
            context.cgContext.setFillColor(UIColor.white.cgColor)
            context.cgContext.fill(CGRect(origin: .zero, size: canvasSize))

            for (index, panel) in sizedPanels.enumerated() {
                let row = index / columns
                let column = index % columns
                let cellX = margin + CGFloat(column) * (maxCellWidth + columnSpacing)
                let cellY = margin + CGFloat(row) * (labelHeight + maxCellHeight + panelSpacing)

                let labelRect = CGRect(x: cellX, y: cellY, width: maxCellWidth, height: labelHeight)
                drawLabel(panel.label, in: labelRect)

                let x = cellX + (maxCellWidth - panel.size.width) / 2
                let y = cellY + labelHeight + (maxCellHeight - panel.size.height) / 2
                let imageRect = CGRect(x: x, y: y, width: panel.size.width, height: panel.size.height)
                panel.image.draw(in: imageRect)
        context.cgContext.setStrokeColor(ClinicVAPrintColor.divider.cgColor)
                context.cgContext.setLineWidth(1)
                context.cgContext.stroke(imageRect)
            }
        }
    }

    private static func fittedSize(for sourceSize: CGSize, maxWidth: CGFloat, maxHeight: CGFloat) -> CGSize {
        guard sourceSize.width > 0, sourceSize.height > 0 else { return .zero }
        let scale = min(1, maxWidth / sourceSize.width, maxHeight / sourceSize.height)
        return CGSize(width: sourceSize.width * scale, height: sourceSize.height * scale)
    }

    private static func drawLabel(_ label: String, in rect: CGRect) {
        let attributes: [NSAttributedString.Key: Any] = [
            .font: UIFont.boldSystemFont(ofSize: 22),
            .foregroundColor: ClinicVAPrintColor.text
        ]
        label.draw(
            in: rect.insetBy(dx: 0, dy: 4),
            withAttributes: attributes
        )
    }
}
