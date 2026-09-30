import UIKit
import XCTest
@testable import ClinicCaseManagerAgent

final class LabCardFixtureScanTests: XCTestCase {
    private struct Manifest: Decodable {
        enum Status: String, Decodable { case probe, proven }
        let status: Status
        let patientDraft: String
        let lastName: String
        let firstInitial: String
        let last4: String?
        let doctor: String
        let panFamily: LabCasePanColorFamily?
        let notes: String
    }
    private struct Fixture {
        let name: String
        let imageURL: URL
        let manifest: Manifest
    }

    func testFixtureManifestIsConsistent() throws {
        let fixtures = try fixtures()
        for fixture in fixtures {
            let manifest = fixture.manifest
            XCTAssertTrue(manifest.lastName.uppercased().hasPrefix("SYNTHETIC") || manifest.lastName.uppercased().hasPrefix("SAMPLE"), fixture.name)
            XCTAssertTrue(manifest.doctor.uppercased().hasPrefix("SAMPLE") || manifest.doctor.uppercased().hasPrefix("SYNTHETIC"), fixture.name)
            XCTAssertEqual(manifest.firstInitial.count, 1, fixture.name)
            XCTAssertTrue(manifest.firstInitial.allSatisfy(\.isLetter), fixture.name)
            if let last4 = manifest.last4 { XCTAssertTrue(last4.count == 4 && last4.allSatisfy(\.isNumber), fixture.name) }
            XCTAssertEqual(manifest.patientDraft, PatientIdentityHint(lastName: manifest.lastName.uppercased(), firstInitial: manifest.firstInitial.uppercased(), last4: manifest.last4).draftFieldValue, fixture.name)
            let size = try fixture.imageURL.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
            XCTAssertLessThan(size, 4 * 1024 * 1024, fixture.name)
        }
    }

    @MainActor
    func testRealCardFixturesResolvePatientDoctorAndPanFamily() async throws {
        let fixtures = try fixtures()
        let proxy = AIProxyClient.shared
        let previous = (proxy.endpointURL, proxy.fallbackEnabled)
        proxy.endpointURL = ""
        proxy.fallbackEnabled = false
        defer { proxy.endpointURL = previous.0; proxy.fallbackEnabled = previous.1 }
        var index = "# Lab card scan diagnostics\n\nSynthetic photos only; AI disabled.\n\n| Fixture | Result | Patient read | Reasons | Pan |\n| --- | --- | --- | --- | --- |\n"
        defer { try? writeIndex(index) }
        for fixture in fixtures {
            do {
                let original = try XCTUnwrap(UIImage(contentsOfFile: fixture.imageURL.path), fixture.name)
                let managedData = try XCTUnwrap(ImageStorageService.shared.managedJPEGData(for: original), fixture.name)
                let image = try XCTUnwrap(UIImage(data: managedData), fixture.name)
                let result = try await LabCaseCardScanService.scanResult(from: image, patients: [], knownDoctors: [fixture.manifest.doctor])
                let pan = await LabCardPanColorIntake.observe(image: image)
                let draft = result.patientResolution.map { LabCaseCardScanService.preferredPatientFieldValue(from: $0) }
                let family = pan?.isConfident == true ? pan?.family : nil
                XCTAssertEqual(result.diagnostics?.aiAssist, "not configured", fixture.name)
                let checks = {
                    XCTAssertEqual(draft, fixture.manifest.patientDraft, fixture.name)
                    XCTAssertEqual(result.doctorName.map(DoctorDailyReportService.doctorIdentityKey), DoctorDailyReportService.doctorIdentityKey(fixture.manifest.doctor), fixture.name)
                    XCTAssertEqual(family, fixture.manifest.panFamily, fixture.name)
                }
                let passed = draft == fixture.manifest.patientDraft
                    && result.doctorName.map(DoctorDailyReportService.doctorIdentityKey) == DoctorDailyReportService.doctorIdentityKey(fixture.manifest.doctor)
                    && family == fixture.manifest.panFamily
                if fixture.manifest.status == .probe {
                    let options = XCTExpectedFailure.Options()
                    options.isStrict = true
                    XCTExpectFailure("probe \(fixture.name): review crops and promote to proven when correct", options: options, failingBlock: checks)
                } else { checks() }
                let status = fixture.manifest.status == .probe ? (passed ? "probe unexpectedly passed; promote after review" : "probe") : (passed ? "pass" : "fail")
                index += "| \(fixture.name) | \(status) | \(cell(draft ?? "none")) | \(result.diagnostics?.patientReasonCodes.joined(separator: ", ") ?? "") | \(family?.rawValue ?? "none") |\n"
                try await export(fixture: fixture, image: image, result: result, pan: pan)
            } catch {
                index += "| \(fixture.name) | fail | scan error | \(cell(error.localizedDescription)) | none |\n"
                XCTFail("\(fixture.name): \(error.localizedDescription)")
            }
        }
    }

    private func fixtures() throws -> [Fixture] {
        guard let root = Bundle(for: Self.self).url(forResource: "Fixtures", withExtension: nil) else {
            XCTFail("Tests/Fixtures resource folder is missing from the test bundle.")
            return []
        }
        let directory = root.appendingPathComponent("LabCards")
        let files = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil).sorted { $0.lastPathComponent < $1.lastPathComponent }
        let photos = files.filter { ["jpg", "jpeg"].contains($0.pathExtension.lowercased()) }
        let sidecars = files.filter { $0.pathExtension.lowercased() == "json" }
        XCTAssertEqual(Set(photos.map { $0.deletingPathExtension().lastPathComponent }), Set(sidecars.map { $0.deletingPathExtension().lastPathComponent }), "Each JPEG and manifest must have a matching partner")
        guard !photos.isEmpty else {
            try writeIndex("# Lab card scan diagnostics\n\nSkipped: no synthetic real-card JPEG fixtures have been supplied. See Tests/Fixtures/LabCards/README.md. Photo accuracy is unproven.\n")
            throw XCTSkip("No synthetic real-card JPEG fixtures supplied yet.")
        }
        return try photos.map { url in
            XCTAssertTrue(url.lastPathComponent.range(of: #"^card-[0-9]{2}-[a-z0-9-]+\.(jpg|jpeg)$"#, options: .regularExpression) != nil)
            let manifest = try JSONDecoder().decode(Manifest.self, from: Data(contentsOf: url.deletingPathExtension().appendingPathExtension("json")))
            return Fixture(name: url.deletingPathExtension().lastPathComponent, imageURL: url, manifest: manifest)
        }
    }

    private var outputDirectory: URL? {
        guard let path = ProcessInfo.processInfo.environment["CCM_SCAN_DIAGNOSTICS_DIR"], !path.isEmpty else { return nil }
        return URL(fileURLWithPath: path, isDirectory: true)
    }

    private func writeIndex(_ index: String) throws {
        guard let directory = outputDirectory else { return }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try index.write(to: directory.appendingPathComponent("index.md"), atomically: true, encoding: .utf8)
    }

    private func cell(_ value: String) -> String { value.replacingOccurrences(of: "|", with: "/").replacingOccurrences(of: "\n", with: " ") }

    private func export(fixture: Fixture, image: UIImage, result: LabCaseCardScanResult, pan: LabCasePanColorObservation?) async throws {
        guard let root = outputDirectory else { return }
        let directory = root.appendingPathComponent(fixture.name, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let normalized = await LabCardImageNormalizer.normalize(image)
        try normalized.cardImage.pngData()?.write(to: directory.appendingPathComponent("card.png"))
        try normalized.enhancedImage.pngData()?.write(to: directory.appendingPathComponent("enhanced.png"))
        for field in [LabCardField.patientName, .patientIdentifier, .dentist, .category] {
            let roi = LabCardFieldExtractor.ocrConfig(for: field, patients: [], knownDoctors: [fixture.manifest.doctor]).region
            let topLeft = CGRect(x: roi.minX, y: 1 - roi.maxY, width: roi.width, height: roi.height)
            try crop(normalized.cardImage, region: topLeft)?.pngData()?.write(to: directory.appendingPathComponent("\(field.rawValue).png"))
        }
        let strips = pan?.stripVotes ?? []
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: 600, height: 140 * max(1, strips.count)))
        let montage = renderer.image { context in
            UIColor.white.setFill(); context.fill(CGRect(x: 0, y: 0, width: 600, height: 140 * max(1, strips.count)))
            for (index, vote) in strips.enumerated() {
                let y = CGFloat(index * 140)
                crop(image, region: vote.region)?.draw(in: CGRect(x: 0, y: y, width: 260, height: 125))
                let label = "Strip \(index + 1): \(vote.family?.rawValue ?? "unclear") \(Int(vote.confidence * 100))%"
                (label as NSString).draw(at: CGPoint(x: 275, y: y + 20), withAttributes: [.font: UIFont.systemFont(ofSize: 17), .foregroundColor: UIColor.black])
            }
        }
        try montage.pngData()?.write(to: directory.appendingPathComponent("pan-strips.png"))
        let text = result.diagnostics?.fieldLines.map { "\($0.field.rawValue) [\($0.pass), \($0.confidence)]: \($0.text)" }.joined(separator: "\n") ?? "No OCR evidence"
        try text.write(to: directory.appendingPathComponent("ocr.txt"), atomically: true, encoding: .utf8)
        if let diagnostics = result.diagnostics {
            let encoder = JSONEncoder(); encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
            try encoder.encode(diagnostics).write(to: directory.appendingPathComponent("diagnostics.json"))
        }
    }

    private func crop(_ image: UIImage, region: CGRect) -> UIImage? {
        guard let cgImage = image.cgImage else { return nil }
        let rect = CGRect(x: region.minX * CGFloat(cgImage.width), y: region.minY * CGFloat(cgImage.height), width: region.width * CGFloat(cgImage.width), height: region.height * CGFloat(cgImage.height)).intersection(CGRect(x: 0, y: 0, width: cgImage.width, height: cgImage.height))
        return cgImage.cropping(to: rect).map { UIImage(cgImage: $0) }
    }
}
