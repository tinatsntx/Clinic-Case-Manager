import UIKit

struct CDLDocumentIdentifierEvidence {
    var ocrText: String
    var barcodes: [String]
}

enum CDLDocumentIdentifierScanService {
    struct Identifiers: Equatable {
        var caseNumber: String?
        var doctorNumber: String?
    }

    static func resolve(_ pages: [CDLDocumentIdentifierEvidence]) -> Identifiers {
        let text = pages.map(\.ocrText).joined(separator: "\n")
        let barcodes = pages.flatMap(\.barcodes)
        return Identifiers(
            caseNumber: CDLDocumentIdentifierService.caseNumber(ocrText: text, barcodes: barcodes),
            doctorNumber: CDLDocumentIdentifierService.doctorNumber(ocrText: text, barcodes: barcodes)
        )
    }

    static func read(in image: UIImage, documentLines: [OCRLine]) async -> CDLDocumentIdentifierEvidence {
        // Language correction is useful for prose but can change letters and
        // digits in identifier captions. Keep raw code readings independent.
        let raw = documentLines.filter { $0.pass != .accurateLanguageCorrected }
        var evidence = CDLDocumentIdentifierEvidence(
            ocrText: (raw.isEmpty ? documentLines : raw).map(\.text).joined(separator: "\n"),
            barcodes: (try? OcrParser.recognizeBarcodes(in: image)) ?? []
        )
        let decoded = resolve([CDLDocumentIdentifierEvidence(ocrText: "", barcodes: evidence.barcodes)])
        guard decoded.caseNumber == nil || decoded.doctorNumber == nil,
              let header = headerImage(from: image) else { return evidence }

        // Header captions/barcodes are small in full-page photos. A separate
        // native-resolution crop increases their size relative to the image.
        evidence.barcodes += (try? OcrParser.recognizeBarcodes(in: header)) ?? []
        let headerDecoded = resolve([CDLDocumentIdentifierEvidence(ocrText: "", barcodes: evidence.barcodes)])
        if headerDecoded.caseNumber == nil || headerDecoded.doctorNumber == nil,
           let cgImage = header.cgImage,
           let numberArea = cgImage.cropping(to: CGRect(
               x: CGFloat(cgImage.width) * 0.4, y: 0,
               width: CGFloat(cgImage.width) * 0.6, height: CGFloat(cgImage.height) * 0.7
           ).integral) {
            // Full-page detection can lose one of two short, closely spaced
            // bars. Retry the upper-right number area at a larger relative size.
            evidence.barcodes += (try? OcrParser.recognizeBarcodes(
                in: UIImage(cgImage: numberArea, scale: header.scale, orientation: .up)
            )) ?? []
        }
        let headerLines = (try? await OcrParser.recognizeStructuredText(
            in: header, customWords: ["CN", "DOC"], usesLanguageCorrection: false,
            minimumTextHeight: 0.002, pass: .accurateRaw
        )) ?? []
        evidence.ocrText += "\n" + headerLines.map(\.text).joined(separator: "\n")
        return evidence
    }

    private static func headerImage(from image: UIImage) -> UIImage? {
        let upright: UIImage
        if image.imageOrientation == .up {
            upright = image
        } else {
            let format = UIGraphicsImageRendererFormat()
            format.scale = image.scale
            upright = UIGraphicsImageRenderer(size: image.size, format: format).image { _ in
                image.draw(in: CGRect(origin: .zero, size: image.size))
            }
        }
        guard let cgImage = upright.cgImage,
              let crop = cgImage.cropping(to: CGRect(x: 0, y: 0, width: CGFloat(cgImage.width),
                                                     height: CGFloat(cgImage.height) * 0.55).integral) else { return nil }
        return UIImage(cgImage: crop, scale: upright.scale, orientation: .up)
    }
}
