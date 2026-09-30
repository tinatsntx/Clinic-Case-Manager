import ImageIO
import UIKit
import UniformTypeIdentifiers
import XCTest
@testable import ClinicCaseManagerAgent

final class CasePhotoReportPDFServiceTests: XCTestCase {
    private let timeZone = TimeZone(identifier: "America/Chicago")!
    private let reportDate = Date(timeIntervalSince1970: 1_790_686_800) // 2026-09-29 08:00 CDT

    func testPDFEmbedsPhotosAsJPEGWithoutReinflatingThem() throws {
        let photos = (0..<4).map { index in
            CasePhotoReportPreparedPhoto(
                item: makeItem(filename: "noise-\(index).jpg", doctor: index < 3 ? "Dr Alpha" : "Dr Bravo"),
                jpegData: noiseJPEG(width: 900, height: 675, seed: UInt64(index + 1))
            )
        }
        let jpegBytes = photos.reduce(0) { $0 + $1.jpegData.count }

        let pdf = CasePhotoReportPDFService.renderPDF(photos: photos, reportDate: reportDate, timeZone: timeZone)

        // Decoded pixels re-compressed without JPEG would be several times larger.
        XCTAssertGreaterThan(jpegBytes, 300_000)
        XCTAssertGreaterThanOrEqual(pdf.count, jpegBytes * 9 / 10)
        XCTAssertLessThanOrEqual(pdf.count, jpegBytes + CasePhotoReportPolicy.documentOverheadBytes)
        let document = try XCTUnwrap(CGPDFDocument(CGDataProvider(data: pdf as CFData)!))
        // Dr Alpha: two pages (2 + 1 photos); Dr Bravo starts a new page.
        XCTAssertEqual(document.numberOfPages, 3)
    }

    func testBuildStraightensAndShrinksPhotosIntoTheBudget() throws {
        let items = [makeItem(filename: "a.jpg", doctor: "Dr Alpha"), makeItem(filename: "b.jpg", doctor: "Dr Alpha")]
        let png = try XCTUnwrap(blockImage(width: 1200, height: 900, seed: 8).pngData())
        let stored = [
            "a.jpg": noiseJPEG(width: 2400, height: 1800, seed: 7),
            "b.jpg": png
        ]

        let outcome = CasePhotoReportPDFService.build(
            items: items,
            storedData: stored,
            reportDate: reportDate,
            timeZone: timeZone
        )

        guard case let .built(attachment) = outcome else {
            return XCTFail("Expected a built attachment, got \(outcome)")
        }
        XCTAssertEqual(attachment.items.map(\.filename), ["a.jpg", "b.jpg"])
        XCTAssertTrue(attachment.leftOut.isEmpty)
        XCTAssertEqual(attachment.fileName, "CCM-Case-Photos-2026-09-29.pdf")
        XCTAssertEqual(Set(attachment.casePages.values), [1])
        XCTAssertLessThanOrEqual(attachment.pdfData.count, CasePhotoReportPolicy.preferredAttachmentBytes)
        XCTAssertEqual(try XCTUnwrap(CGPDFDocument(CGDataProvider(data: attachment.pdfData as CFData)!)).numberOfPages, 1)
    }

    func testCasePagesPointAtEachCaseFirstPhotoPage() {
        let caseA = UUID()
        let caseB = UUID()
        let caseC = UUID()
        let photos = [
            CasePhotoReportPreparedPhoto(item: makeItem(filename: "a1.jpg", doctor: "Dr Alpha", caseID: caseA), jpegData: Data()),
            CasePhotoReportPreparedPhoto(item: makeItem(filename: "a2.jpg", doctor: "Dr Alpha", caseID: caseA), jpegData: Data()),
            CasePhotoReportPreparedPhoto(item: makeItem(filename: "b1.jpg", doctor: "Dr Alpha", caseID: caseB), jpegData: Data()),
            CasePhotoReportPreparedPhoto(item: makeItem(filename: "c1.jpg", doctor: "Dr Bravo", caseID: caseC), jpegData: Data())
        ]

        XCTAssertEqual(CasePhotoReportPDFService.firstPageByCase(for: photos), [caseA: 1, caseB: 2, caseC: 3])
    }

    func testUnreadablePhotoStopsTheBuildUnlessLeftOutOnPurpose() {
        let items = [makeItem(filename: "good.jpg", doctor: "Dr Alpha"), makeItem(filename: "missing.jpg", doctor: "Dr Alpha")]
        let stored = ["good.jpg": noiseJPEG(width: 400, height: 300, seed: 3)]

        let strict = CasePhotoReportPDFService.build(items: items, storedData: stored, reportDate: reportDate, timeZone: timeZone)
        guard case let .unreadable(unreadable) = strict else {
            return XCTFail("Expected unreadable, got \(strict)")
        }
        XCTAssertEqual(unreadable.map(\.filename), ["missing.jpg"])

        let lenient = CasePhotoReportPDFService.build(
            items: items,
            storedData: stored,
            reportDate: reportDate,
            timeZone: timeZone,
            leaveOutUnreadable: true
        )
        guard case let .built(attachment) = lenient else {
            return XCTFail("Expected a built attachment, got \(lenient)")
        }
        XCTAssertEqual(attachment.items.map(\.filename), ["good.jpg"])
        XCTAssertEqual(attachment.leftOut.map(\.filename), ["missing.jpg"])
    }

    func testBuildRejectsMorePhotosThanFitAndEmptyLists() {
        let items = (0...CasePhotoReportPolicy.maxPhotoCount).map { makeItem(filename: "p\($0).jpg", doctor: "Dr Alpha") }

        guard case let .overCap(fitCount) = CasePhotoReportPDFService.build(
            items: items,
            storedData: [:],
            reportDate: reportDate,
            timeZone: timeZone
        ) else {
            return XCTFail("Expected overCap")
        }
        XCTAssertEqual(fitCount, CasePhotoReportPolicy.maxPhotoCount)

        guard case .nothingToAttach = CasePhotoReportPDFService.build(
            items: [],
            storedData: [:],
            reportDate: reportDate,
            timeZone: timeZone
        ) else {
            return XCTFail("Expected nothingToAttach")
        }
    }

    func testEncoderStraightensRotatedPhotos() throws {
        // Pixels stored 400x200 with EXIF orientation 6 display as 200x400.
        let rotated = try rotatedJPEG(width: 400, height: 200)
        XCTAssertEqual(UIImage(data: rotated)?.imageOrientation, .right)

        let encoded = try XCTUnwrap(CasePhotoReportImageEncoder.jpegData(fromStored: rotated, maxBytes: 200_000))

        let source = try XCTUnwrap(CGImageSourceCreateWithData(encoded as CFData, nil))
        let properties = try XCTUnwrap(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any])
        XCTAssertEqual(properties[kCGImagePropertyPixelWidth as String] as? Int, 200)
        XCTAssertEqual(properties[kCGImagePropertyPixelHeight as String] as? Int, 400)
        XCTAssertEqual((properties[kCGImagePropertyOrientation as String] as? Int) ?? 1, 1)
    }

    func testEncoderCapsPixelsAndBytes() throws {
        let encoded = try XCTUnwrap(
            CasePhotoReportImageEncoder.jpegData(fromStored: noiseJPEG(width: 2400, height: 1600, seed: 11), maxBytes: 300_000)
        )

        XCTAssertLessThanOrEqual(encoded.count, 300_000)
        let image = try XCTUnwrap(UIImage(data: encoded))
        XCTAssertLessThanOrEqual(max(image.size.width, image.size.height) * image.scale, CasePhotoReportImageEncoder.maxPixelDimension)
    }

    func testEncoderConvertsPNGAndRejectsGarbage() throws {
        let png = try XCTUnwrap(blockImage(width: 300, height: 200, seed: 5).pngData())

        let encoded = try XCTUnwrap(CasePhotoReportImageEncoder.jpegData(fromStored: png, maxBytes: 200_000))

        XCTAssertEqual(Array(encoded.prefix(2)), [0xFF, 0xD8])
        XCTAssertNil(CasePhotoReportImageEncoder.jpegData(fromStored: Data("not an image".utf8), maxBytes: 200_000))
    }

    private func makeItem(filename: String, doctor: String, caseID: UUID = UUID()) -> CasePhotoReportItem {
        CasePhotoReportItem(
            caseID: caseID,
            filename: filename,
            kind: .received,
            recordedAt: reportDate.addingTimeInterval(-3_600),
            doctorName: doctor,
            caseNumber: "CN-\(filename)",
            patientInfo: "SYNTHETIC, S0000"
        )
    }

    /// Per-pixel noise, which JPEG cannot shrink much and Flate cannot either.
    private func noiseJPEG(width: Int, height: Int, seed: UInt64) -> Data {
        var generator = SeededGenerator(seed: seed)
        var pixels = Data(count: width * height * 4)
        pixels.withUnsafeMutableBytes { buffer in
            let words = buffer.bindMemory(to: UInt64.self)
            for index in words.indices {
                words[index] = generator.next()
            }
        }
        let cgImage = CGImage(
            width: width,
            height: height,
            bitsPerComponent: 8,
            bitsPerPixel: 32,
            bytesPerRow: width * 4,
            space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue),
            provider: CGDataProvider(data: pixels as CFData)!,
            decode: nil,
            shouldInterpolate: false,
            intent: .defaultIntent
        )!
        return UIImage(cgImage: cgImage).jpegData(compressionQuality: 0.8)!
    }

    private func blockImage(width: Int, height: Int, seed: UInt64) -> UIImage {
        var generator = SeededGenerator(seed: seed)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format).image { context in
            for x in stride(from: 0, to: width, by: 20) {
                for y in stride(from: 0, to: height, by: 20) {
                    UIColor(
                        red: CGFloat.random(in: 0...1, using: &generator),
                        green: CGFloat.random(in: 0...1, using: &generator),
                        blue: CGFloat.random(in: 0...1, using: &generator),
                        alpha: 1
                    ).setFill()
                    context.fill(CGRect(x: x, y: y, width: 20, height: 20))
                }
            }
        }
    }

    private func rotatedJPEG(width: Int, height: Int) throws -> Data {
        let cgImage = try XCTUnwrap(blockImage(width: width, height: height, seed: 9).cgImage)
        let data = NSMutableData()
        let destination = try XCTUnwrap(
            CGImageDestinationCreateWithData(data as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil)
        )
        CGImageDestinationAddImage(destination, cgImage, [kCGImagePropertyOrientation: 6] as CFDictionary)
        XCTAssertTrue(CGImageDestinationFinalize(destination))
        return data as Data
    }
}

/// Deterministic generator so image sizes do not vary between runs.
private struct SeededGenerator: RandomNumberGenerator {
    private var state: UInt64

    init(seed: UInt64) {
        state = seed
    }

    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var value = state
        value = (value ^ (value >> 30)) &* 0xBF58_476D_1CE4_E5B9
        value = (value ^ (value >> 27)) &* 0x94D0_49BB_1331_11EB
        return value ^ (value >> 31)
    }
}
