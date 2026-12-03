import ImageIO
import UIKit

/// Re-encodes stored case photos for the doctor-report PDF.
///
/// Stored files may be PNG or carry an orientation flag, so every photo is
/// decoded, drawn upright and written again as a plain JPEG.
enum CasePhotoReportImageEncoder {
    static let maxPixelDimension: CGFloat = 1600
    private static let pixelDimensionSteps: [CGFloat] = [1600, 1400, 1200, 1000, 800]
    private static let compressionQualities: [CGFloat] = [0.72, 0.6, 0.5, 0.42, 0.34]

    /// Returns JPEG bytes no longer than `maxBytes` when any size step fits,
    /// otherwise the smallest attempt. Returns nil only for unreadable data.
    /// Safe to call off the main thread.
    static func jpegData(fromStored data: Data, maxBytes: Int) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else {
            return fallbackJpegData(fromStored: data, maxBytes: maxBytes)
        }
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let rawWidth = (properties?[kCGImagePropertyPixelWidth] as? CGFloat) ?? 0
        let rawHeight = (properties?[kCGImagePropertyPixelHeight] as? CGFloat) ?? 0
        guard rawWidth > 0, rawHeight > 0 else {
            return fallbackJpegData(fromStored: data, maxBytes: maxBytes)
        }

        let sourceLongestPixels = max(rawWidth, rawHeight)
        let firstDimension = min(sourceLongestPixels, maxPixelDimension)
        let dimensions = [firstDimension] + pixelDimensionSteps.filter { $0 < firstDimension }

        var smallest: Data?
        for dimension in dimensions {
            let encodedResult: (hit: Data?, smallest: Data?) = autoreleasepool {
                guard let upright = downsampledUprightImage(from: source, maxPixelDimension: dimension) else {
                    return (nil, nil)
                }
                var localSmallest: Data?
                // Check highest quality first; if it fits, return immediately.
                if let firstQuality = compressionQualities.first,
                   let firstData = upright.jpegData(compressionQuality: firstQuality) {
                    if firstData.count <= maxBytes {
                        return (firstData, firstData)
                    }
                    localSmallest = firstData
                }
                // If even the lowest quality at this dimension exceeds maxBytes, skip intermediate qualities.
                if let lowestQuality = compressionQualities.last, compressionQualities.count > 1,
                   let lowestData = upright.jpegData(compressionQuality: lowestQuality) {
                    if lowestData.count < (localSmallest?.count ?? Int.max) {
                        localSmallest = lowestData
                    }
                    if lowestData.count > maxBytes {
                        return (nil, localSmallest)
                    }
                    // Otherwise try the middle qualities from high to low.
                    for quality in compressionQualities.dropFirst().dropLast() {
                        guard let candidate = upright.jpegData(compressionQuality: quality) else { continue }
                        if candidate.count <= maxBytes {
                            return (candidate, candidate)
                        }
                        if candidate.count < (localSmallest?.count ?? Int.max) {
                            localSmallest = candidate
                        }
                    }
                    return (lowestData, lowestData)
                }
                return (nil, localSmallest)
            }
            if let hit = encodedResult.hit {
                return hit
            }
            if let candidate = encodedResult.smallest, candidate.count < (smallest?.count ?? Int.max) {
                smallest = candidate
            }
        }
        return smallest
    }

    private static func downsampledUprightImage(from source: CGImageSource, maxPixelDimension: CGFloat) -> UIImage? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: false,
            kCGImageSourceThumbnailMaxPixelSize: Int(ceil(maxPixelDimension))
        ]
        guard let cgImage = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            return nil
        }
        return UIImage(cgImage: cgImage, scale: 1, orientation: .up)
    }

    private static func fallbackJpegData(fromStored data: Data, maxBytes: Int) -> Data? {
        guard let image = UIImage(data: data),
              image.size.width > 0,
              image.size.height > 0 else { return nil }

        let sourceLongestPixels = max(image.size.width, image.size.height) * max(image.scale, 1)
        let firstDimension = min(sourceLongestPixels, maxPixelDimension)
        let dimensions = [firstDimension] + pixelDimensionSteps.filter { $0 < firstDimension }

        var smallest: Data?
        for dimension in dimensions {
            guard let upright = uprightImage(image, maxPixelDimension: dimension) else { return nil }
            for quality in compressionQualities {
                guard let encoded = upright.jpegData(compressionQuality: quality) else { continue }
                if encoded.count <= maxBytes {
                    return encoded
                }
                if encoded.count < (smallest?.count ?? Int.max) {
                    smallest = encoded
                }
            }
        }
        return smallest
    }

    private static func uprightImage(_ image: UIImage, maxPixelDimension: CGFloat) -> UIImage? {
        // `size` already accounts for orientation, and `draw(in:)` applies it,
        // so the rendered pixels are upright and carry no orientation flag.
        let logicalLongestSide = max(image.size.width, image.size.height)
        guard logicalLongestSide > 0 else { return nil }
        let targetLongestSide = min(logicalLongestSide * max(image.scale, 1), maxPixelDimension)
        let resizeScale = targetLongestSide / logicalLongestSide
        let targetSize = CGSize(
            width: max(1, floor(image.size.width * resizeScale)),
            height: max(1, floor(image.size.height * resizeScale))
        )
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        format.preferredRange = .standard
        return UIGraphicsImageRenderer(size: targetSize, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: targetSize))
        }
    }
}

struct CasePhotoReportPreparedPhoto {
    let item: CasePhotoReportItem
    let jpegData: Data
}

struct CasePhotoReportAttachment {
    let fileName: String
    let pdfData: Data
    /// Photos drawn in the PDF, in page order.
    let items: [CasePhotoReportItem]
    /// Photos that could not be read and were left out at the user's request.
    let leftOut: [CasePhotoReportItem]
    /// First PDF page showing each case's photos, for the email's case rows.
    let casePages: [UUID: Int]
}

extension ConsolidatedDoctorDailyReport {
    /// The report as sent with `attachment`, so the email names the PDF and
    /// points each case row at its photo page.
    func withCasePhotos(_ attachment: CasePhotoReportAttachment?) -> ConsolidatedDoctorDailyReport {
        var report = self
        report.casePhotoCount = attachment?.items.count ?? 0
        report.casePhotoFileName = attachment?.fileName
        report.casePhotoPages = attachment?.casePages ?? [:]
        return report
    }
}

enum CasePhotoReportBuildOutcome {
    case nothingToAttach
    case built(CasePhotoReportAttachment)
    /// Some photos could not be read; nothing was built.
    case unreadable([CasePhotoReportItem])
    /// Too many photos to fit the attachment cap; `fitCount` would fit.
    case overCap(fitCount: Int)
}

/// Builds the "CCM Case Photos" PDF: US Letter, two captioned photos per
/// page, a new page for each doctor. Photos are embedded as the JPEG bytes
/// prepared for them, so the file stays close to the sum of those sizes.
enum CasePhotoReportPDFService {
    static let pageBounds = CGRect(x: 0, y: 0, width: 612, height: 792)
    private static let margin: CGFloat = 36
    private static let headerHeight: CGFloat = 52
    private static let slotGap: CGFloat = 14
    private static let captionHeight: CGFloat = 34

    static func fileName(
        reportDate: Date,
        timeZone: TimeZone = DoctorDailyReportService.defaultTimeZone
    ) -> String {
        "CCM-Case-Photos-\(DoctorDailyReportService.dayLabel(reportDate, timeZone: timeZone)).pdf"
    }

    /// Prepares and renders the PDF. Safe to call off the main thread.
    ///
    /// - Parameters:
    ///   - storedData: Photo file bytes by filename, read beforehand.
    ///   - leaveOutUnreadable: Builds from the readable photos instead of
    ///     stopping when some cannot be read.
    static func build(
        items: [CasePhotoReportItem],
        storedData: [String: Data],
        reportDate: Date,
        timeZone: TimeZone = DoctorDailyReportService.defaultTimeZone,
        leaveOutUnreadable: Bool = false
    ) -> CasePhotoReportBuildOutcome {
        guard !items.isEmpty else { return .nothingToAttach }
        guard let byteBudget = CasePhotoReportPolicy.perPhotoByteBudget(photoCount: items.count) else {
            return .overCap(fitCount: CasePhotoReportPolicy.maxPhotoCount)
        }

        var prepared: [CasePhotoReportPreparedPhoto] = []
        var unreadable: [CasePhotoReportItem] = []
        for item in items {
            guard let stored = storedData[item.filename],
                  let jpegData = CasePhotoReportImageEncoder.jpegData(fromStored: stored, maxBytes: byteBudget) else {
                unreadable.append(item)
                continue
            }
            prepared.append(CasePhotoReportPreparedPhoto(item: item, jpegData: jpegData))
        }

        if !unreadable.isEmpty, !leaveOutUnreadable || prepared.isEmpty {
            return .unreadable(unreadable)
        }

        let pdfData = renderPDF(photos: prepared, reportDate: reportDate, timeZone: timeZone)
        guard pdfData.count <= CasePhotoReportPolicy.maxAttachmentBytes else {
            let fitCount = prepared.count * CasePhotoReportPolicy.maxAttachmentBytes / pdfData.count
            return .overCap(fitCount: max(0, fitCount - 1))
        }
        return .built(
            CasePhotoReportAttachment(
                fileName: fileName(reportDate: reportDate, timeZone: timeZone),
                pdfData: pdfData,
                items: prepared.map(\.item),
                leftOut: unreadable,
                casePages: firstPageByCase(for: prepared)
            )
        )
    }

    /// Runs `build` on a background queue so reading, resizing, and drawing
    /// never block the busy button's first paint.
    static func buildInBackground(
        items: [CasePhotoReportItem],
        storedData: [String: Data]? = nil,
        reportDate: Date,
        leaveOutUnreadable: Bool
    ) async -> CasePhotoReportBuildOutcome {
        await withCheckedContinuation { (continuation: CheckedContinuation<CasePhotoReportBuildOutcome, Never>) in
            DispatchQueue.global(qos: .userInitiated).async {
                let resolvedData: [String: Data]
                if let storedData {
                    resolvedData = storedData
                } else {
                    var loaded: [String: Data] = [:]
                    loaded.reserveCapacity(items.count)
                    for item in items {
                        if let bytes = ImageStorageService.shared.readData(filename: item.filename) {
                            loaded[item.filename] = bytes
                        }
                    }
                    resolvedData = loaded
                }
                continuation.resume(
                    returning: CasePhotoReportPDFService.build(
                        items: items,
                        storedData: resolvedData,
                        reportDate: reportDate,
                        leaveOutUnreadable: leaveOutUnreadable
                    )
                )
            }
        }
    }

    static func renderPDF(
        photos: [CasePhotoReportPreparedPhoto],
        reportDate: Date,
        timeZone: TimeZone = DoctorDailyReportService.defaultTimeZone
    ) -> Data {
        let dateLabel = DoctorDailyReportService.dayLabel(reportDate, timeZone: timeZone)
        let recordedFormatter = DateFormatter()
        recordedFormatter.locale = Locale(identifier: "en_US_POSIX")
        recordedFormatter.timeZone = timeZone
        recordedFormatter.dateFormat = "yyyy-MM-dd h:mm a z"

        let format = UIGraphicsPDFRendererFormat()
        // Document properties stay generic; captions carry the patient details.
        format.documentInfo = [
            kCGPDFContextTitle as String: "CCM Case Photos \(dateLabel)",
            kCGPDFContextCreator as String: "Clinic Case Manager"
        ]
        let renderer = UIGraphicsPDFRenderer(bounds: pageBounds, format: format)
        let pages = layoutPages(for: photos)

        return renderer.pdfData { context in
            for (pageIndex, page) in pages.enumerated() {
                context.beginPage()
                drawHeader(
                    title: "CCM Case Photos - \(dateLabel)",
                    doctorName: page.isContinuation ? "\(page.doctorName) (continued)" : page.doctorName,
                    pageLabel: "Page \(pageIndex + 1) of \(pages.count)"
                )
                for (slot, photo) in page.photos.enumerated() {
                    drawPhoto(photo, in: slotRect(slot), recordedFormatter: recordedFormatter)
                }
            }
        }
    }

    /// Page numbers match `renderPDF`, which draws the same layout.
    static func firstPageByCase(for photos: [CasePhotoReportPreparedPhoto]) -> [UUID: Int] {
        var pages: [UUID: Int] = [:]
        for (pageIndex, page) in layoutPages(for: photos).enumerated() {
            for photo in page.photos where pages[photo.item.caseID] == nil {
                pages[photo.item.caseID] = pageIndex + 1
            }
        }
        return pages
    }

    private struct Page {
        let doctorName: String
        let photos: [CasePhotoReportPreparedPhoto]
        let isContinuation: Bool
    }

    private static func layoutPages(for photos: [CasePhotoReportPreparedPhoto]) -> [Page] {
        var pages: [Page] = []
        var index = 0
        while index < photos.count {
            let doctorName = photos[index].item.doctorName
            var group: [CasePhotoReportPreparedPhoto] = []
            while index < photos.count, photos[index].item.doctorName == doctorName {
                group.append(photos[index])
                index += 1
            }
            var start = 0
            while start < group.count {
                let end = min(start + 2, group.count)
                pages.append(Page(doctorName: doctorName, photos: Array(group[start..<end]), isContinuation: start > 0))
                start = end
            }
        }
        return pages
    }

    private static func slotRect(_ slot: Int) -> CGRect {
        let top = margin + headerHeight
        let available = pageBounds.height - top - margin
        let slotHeight = (available - slotGap) / 2
        return CGRect(
            x: margin,
            y: top + CGFloat(slot) * (slotHeight + slotGap),
            width: pageBounds.width - margin * 2,
            height: slotHeight
        )
    }

    private static func drawHeader(title: String, doctorName: String, pageLabel: String) {
        let width = pageBounds.width - margin * 2
        drawText(
            title,
            in: CGRect(x: margin, y: margin, width: width * 0.7, height: 16),
            font: .systemFont(ofSize: 11, weight: .semibold),
            color: .darkGray
        )
        drawText(
            pageLabel,
            in: CGRect(x: margin + width * 0.7, y: margin, width: width * 0.3, height: 16),
            font: .systemFont(ofSize: 10),
            color: .darkGray,
            alignment: .right
        )
        drawText(
            doctorName,
            in: CGRect(x: margin, y: margin + 18, width: width, height: 24),
            font: .boldSystemFont(ofSize: 17),
            color: .black
        )
    }

    private static func drawPhoto(
        _ photo: CasePhotoReportPreparedPhoto,
        in slot: CGRect,
        recordedFormatter: DateFormatter
    ) {
        let item = photo.item
        let kindLabel = item.kind == .received ? "Received" : "Outgoing"
        drawText(
            "\(item.patientInfo)  |  Case # \(item.caseNumber)",
            in: CGRect(x: slot.minX, y: slot.minY, width: slot.width, height: 16),
            font: .boldSystemFont(ofSize: 11),
            color: .black
        )
        drawText(
            "\(kindLabel) photo  |  recorded \(recordedFormatter.string(from: item.recordedAt))",
            in: CGRect(x: slot.minX, y: slot.minY + 16, width: slot.width, height: 14),
            font: .systemFont(ofSize: 10),
            color: .darkGray
        )

        let imageArea = CGRect(
            x: slot.minX,
            y: slot.minY + captionHeight,
            width: slot.width,
            height: slot.height - captionHeight
        )
        // A JPEG data provider lets Core Graphics embed the bytes as-is
        // instead of re-encoding decoded pixels.
        guard let provider = CGDataProvider(data: photo.jpegData as CFData),
              let cgImage = CGImage(
                jpegDataProviderSource: provider,
                decode: nil,
                shouldInterpolate: true,
                intent: .defaultIntent
              ) else { return }
        let fitted = aspectFitRect(
            for: CGSize(width: cgImage.width, height: cgImage.height),
            in: imageArea
        )
        UIImage(cgImage: cgImage, scale: 1, orientation: .up).draw(in: fitted)
    }

    private static func aspectFitRect(for size: CGSize, in area: CGRect) -> CGRect {
        guard size.width > 0, size.height > 0 else { return area }
        let scale = min(area.width / size.width, area.height / size.height)
        let fitted = CGSize(width: size.width * scale, height: size.height * scale)
        return CGRect(
            x: area.midX - fitted.width / 2,
            y: area.minY,
            width: fitted.width,
            height: fitted.height
        )
    }

    private static func drawText(
        _ text: String,
        in rect: CGRect,
        font: UIFont,
        color: UIColor,
        alignment: NSTextAlignment = .left
    ) {
        let paragraph = NSMutableParagraphStyle()
        paragraph.lineBreakMode = .byTruncatingTail
        paragraph.alignment = alignment
        (text as NSString).draw(
            in: rect,
            withAttributes: [
                .font: font,
                .foregroundColor: color,
                .paragraphStyle: paragraph
            ]
        )
    }
}
