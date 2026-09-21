import UIKit

struct CDLDocumentIdentifierEvidence {
    var ocrText: String
    var barcodes: [String]
    var fallbackOCRText: String = ""
}

enum CDLDocumentIdentifierScanService {
    struct Identifiers: Equatable {
        var caseNumber: String?
        var doctorNumber: String?
    }

    static func resolve(_ pages: [CDLDocumentIdentifierEvidence]) -> Identifiers {
        let barcodes = pages.flatMap(\.barcodes)
        // A corrected header read may provide a complete numeric suffix when
        // raw OCR saw only the same base or a nonnumeric glyph smear. It never
        // repairs a suffix: the complete numeric value must be independently
        // visible in the fallback read. Competing complete readings require
        // review; decoded barcode precedence is enforced by the shared service.
        let caseText = pages.map { Self.caseText(for: $0) }.joined(separator: "\n")
        let doctorText = pages.map { page in
            page.ocrText.range(of: #"(?i)\bD[ \t]*[O0][ \t]*C(?=$|[\s0-9])"#, options: .regularExpression) == nil
                ? page.ocrText + "\n" + page.fallbackOCRText : page.ocrText
        }.joined(separator: "\n")
        return Identifiers(
            caseNumber: CDLDocumentIdentifierService.caseNumber(ocrText: caseText, barcodes: barcodes),
            doctorNumber: CDLDocumentIdentifierService.doctorNumber(ocrText: doctorText, barcodes: barcodes)
        )
    }

    static func read(in image: UIImage, documentLines: [OCRLine]) async -> CDLDocumentIdentifierEvidence {
        // Language correction is useful for prose but can change letters and
        // digits in identifier captions. Keep raw code readings independent.
        let raw = documentLines.filter { $0.pass != .accurateLanguageCorrected }
        var evidence = CDLDocumentIdentifierEvidence(
            ocrText: raw.map(\.text).joined(separator: "\n"),
            barcodes: (try? OcrParser.recognizeBarcodes(in: image)) ?? [],
            fallbackOCRText: documentLines.filter { $0.pass == .accurateLanguageCorrected }.map(\.text).joined(separator: "\n")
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
            let numberAreaLines = (try? await OcrParser.recognizeStructuredText(
                in: UIImage(cgImage: numberArea, scale: header.scale, orientation: .up),
                customWords: ["CN", "DOC"], preservedShortTokens: ["CN"],
                usesLanguageCorrection: false, minimumTextHeight: 0.002, pass: .accurateRaw
            )) ?? []
            evidence.ocrText += "\n" + numberAreaLines.map(\.text).joined(separator: "\n")
        }
        let headerLines = (try? await OcrParser.recognizeStructuredText(
            in: header, customWords: ["CN", "DOC"], preservedShortTokens: ["CN"], usesLanguageCorrection: false,
            minimumTextHeight: 0.002, pass: .accurateRaw
        )) ?? []
        evidence.ocrText += "\n" + headerLines.map(\.text).joined(separator: "\n")
        return evidence
    }

    private static func caseText(for page: CDLDocumentIdentifierEvidence) -> String {
        let raw = page.ocrText
        let fallback = page.fallbackOCRText
        guard !fallback.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return raw }

        let rawNumber = CDLDocumentIdentifierService.caseNumber(in: raw)
        let fallbackNumbers = completeNumericCaseNumbers(in: fallback)
        if let rawNumber, rawNumber.contains("-") {
            // Raw and corrected complete values must agree. Keep both when
            // they differ so the shared parser fails closed; barcode conflicts
            // remain absolute in CDLDocumentIdentifierService.
            return fallbackNumbers.isEmpty || fallbackNumbers == Set([rawNumber])
                ? raw : raw + "\n" + fallback
        }
        let rawBases = caseBases(in: raw)
        if rawBases.isEmpty {
            // A bare CN label (or no raw number at all) should not suppress a
            // complete corrected header read. A short/partial numeric value is
            // still considered unreadable and remains blocked below.
            return hasCasePrefixWithDigit(in: raw) ? raw : raw + "\n" + fallback
        }
        if fallbackNumbers.count > 1 {
            return raw + "\n" + fallback
        }

        // Recover a raw base or suffix smear only from exactly one complete
        // numeric fallback CN. Every raw occurrence must describe that same
        // base and may contain only a bounded, entirely nonnumeric suffix.
        guard fallbackNumbers.count == 1,
              let fallbackNumber = fallbackNumbers.first,
              rawCaseEvidenceIsCompatible(with: caseBase(of: fallbackNumber), in: raw) else {
            return raw
        }
        return raw + "\n" + fallback
    }

    private static func completeNumericCaseNumbers(in text: String) -> Set<String> {
        let pattern = #"(?i)\b(C[ \t]*N\s*[0-9]{4,}\s*-\s*[0-9]{1,8})(?![A-Z0-9]|[ \t]*-|\s*-\s*(?:[0-9]|[A-Z0-9]{1,3}(?![A-Z0-9])))\b"#
        return identifierMatches(in: text, pattern: pattern)
    }

    private static func caseBases(in text: String) -> Set<String> {
        let pattern = #"(?i)\b(C[ \t]*N\s*[0-9]{4,})\b"#
        return identifierMatches(in: text, pattern: pattern)
    }

    private static func rawCaseEvidenceIsCompatible(with base: String, in text: String) -> Bool {
        let normalized = normalizedDashes(text)
        let pattern = #"(?i)\b(C[ \t]*N\s*[0-9]+)([^\s-]*)(?:\s*-\s*(\S*))?"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return false }
        let source = normalized as NSString
        let matches = regex.matches(in: normalized, range: NSRange(location: 0, length: source.length))
        guard !matches.isEmpty else { return false }
        return matches.allSatisfy { match in
            guard compactIdentifier(source.substring(with: match.range(at: 1))) == base else { return false }
            guard match.range(at: 2).length == 0 else { return false }
            guard match.range(at: 3).location != NSNotFound else { return true }
            let suffix = source.substring(with: match.range(at: 3))
            return !suffix.isEmpty
                && suffix.count <= 8
                && !suffix.contains(where: \.isNumber)
        }
    }

    private static func hasCasePrefixWithDigit(in text: String) -> Bool {
        normalizedDashes(text).range(of: #"(?i)\bC[ \t]*N\s*[0-9]"#, options: .regularExpression) != nil
    }

    private static func identifierMatches(in text: String, pattern: String) -> Set<String> {
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return [] }
        let normalized = normalizedDashes(text)
        let source = normalized as NSString
        return Set(regex.matches(in: normalized, range: NSRange(location: 0, length: source.length)).map {
            compactIdentifier(source.substring(with: $0.range(at: 1)))
        })
    }

    private static func caseBase(of number: String) -> String {
        String(number.split(separator: "-", maxSplits: 1).first ?? "")
    }

    private static func compactIdentifier(_ value: String) -> String {
        normalizedDashes(value)
            .uppercased()
            .replacingOccurrences(of: #"\s+"#, with: "", options: .regularExpression)
    }

    private static func normalizedDashes(_ value: String) -> String {
        value.replacingOccurrences(of: #"[‐‑‒–—−]"#, with: "-", options: .regularExpression)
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
