import Foundation
import SwiftData
import XCTest
@testable import ClinicCaseManagerAgent

final class WebImportSessionUploadServiceTests: XCTestCase {
    func testRejectsNonHTTPSBackendURL() throws {
        let service = WebImportSessionUploadService()
        let packageURL = try makeMetadataPackage()
        defer { try? FileManager.default.removeItem(at: packageURL) }
        let metadataURL = AppBackupService.metadataURL(in: packageURL)

        XCTAssertThrowsError(
            try service.buildRequest(
                operation: .dryRun,
                apiBaseURL: "http://api.cliniccasemanager.app",
                sessionID: "session-1",
                uploadCode: "code-1",
                metadataURL: metadataURL
            )
        ) { error in
            XCTAssertEqual(error as? WebImportSessionUploadError, .invalidBackendURL)
        }
    }

    func testRejectsUnapprovedBackendHost() throws {
        let service = WebImportSessionUploadService()
        let packageURL = try makeMetadataPackage()
        defer { try? FileManager.default.removeItem(at: packageURL) }
        let metadataURL = AppBackupService.metadataURL(in: packageURL)

        XCTAssertThrowsError(
            try service.buildRequest(
                operation: .dryRun,
                apiBaseURL: "https://sync.example.com",
                sessionID: "session-1",
                uploadCode: "code-1",
                metadataURL: metadataURL
            )
        ) { error in
            XCTAssertEqual(error as? WebImportSessionUploadError, .invalidBackendURL)
        }
    }

    func testURLSessionClientRejectsRedirects() throws {
        let client = URLSessionWebImportSessionHTTPClient()
        let session = URLSession(configuration: .ephemeral)
        let task = session.dataTask(with: URL(string: "https://api.cliniccasemanager.app/upload")!)
        let response = HTTPURLResponse(
            url: URL(string: "https://api.cliniccasemanager.app/upload")!,
            statusCode: 307,
            httpVersion: nil,
            headerFields: ["Location": "https://api.cliniccasemanager.app/next"]
        )!
        let request = URLRequest(url: URL(string: "https://api.cliniccasemanager.app/next")!)
        let expectation = expectation(description: "redirect completion")

        client.urlSession(
            session,
            task: task,
            willPerformHTTPRedirection: response,
            newRequest: request
        ) { redirectedRequest in
            XCTAssertNil(redirectedRequest)
            expectation.fulfill()
        }

        wait(for: [expectation], timeout: 1)
    }

    func testParsesCopiedSessionSetupDetails() throws {
        let setupText = """
        Clinic Case Manager iPhone Upload Session
        Backend API URL: https://api.cliniccasemanager.app/
        Session ID:   00000000-0000-0000-0000-00000000abcd
        One-time upload code:   ABCD-1234
        Expires at: 2026-05-29T13:00:00.000Z
        """

        let details = try XCTUnwrap(WebImportSessionSetupDetails.parse(setupText))

        XCTAssertEqual(details.backendURL, "https://api.cliniccasemanager.app/")
        XCTAssertEqual(details.sessionID, "00000000-0000-0000-0000-00000000abcd")
        XCTAssertEqual(details.uploadCode, "ABCD-1234")
    }

    func testParsesSessionSetupDetailsWithLooseLabels() throws {
        let setupText = """
        Backend URL - https://api.cliniccasemanager.app
        Import Session ID = session-123
        One time upload code - code-456
        """

        let details = try XCTUnwrap(WebImportSessionSetupDetails.parse(setupText))

        XCTAssertEqual(details.backendURL, "https://api.cliniccasemanager.app")
        XCTAssertEqual(details.sessionID, "session-123")
        XCTAssertEqual(details.uploadCode, "code-456")
    }

    func testRejectsInvalidSessionSetupDetails() throws {
        XCTAssertNil(WebImportSessionSetupDetails.parse(""))
        XCTAssertNil(WebImportSessionSetupDetails.parse("Backend API URL: https://api.cliniccasemanager.app"))
        XCTAssertNil(WebImportSessionSetupDetails.parse("""
        Backend API URL: https://api.cliniccasemanager.app
        Session ID: session-123
        """))
    }

    func testBuildsDryRunRequestWithTrimmedSessionAndCode() throws {
        let service = WebImportSessionUploadService()
        let packageURL = try makeMetadataPackage()
        defer { try? FileManager.default.removeItem(at: packageURL) }
        let metadataURL = AppBackupService.metadataURL(in: packageURL)

        let request = try service.buildRequest(
            operation: .dryRun,
            apiBaseURL: "https://api.cliniccasemanager.app/",
            sessionID: "  session-123  ",
            uploadCode: "  upload-code  ",
            metadataURL: metadataURL
        )

        XCTAssertEqual(
            request.url?.absoluteString,
            "https://api.cliniccasemanager.app/v1/imports/iphone-backup/sessions/session-123/dry-run-upload"
        )
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-Import-Session-Code"), "upload-code")
        XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
        XCTAssertTrue(request.value(forHTTPHeaderField: "Content-Type")?.hasPrefix("multipart/form-data; boundary=") == true)
        let body = String(data: request.httpBody ?? Data(), encoding: .utf8) ?? ""
        XCTAssertTrue(body.contains("name=\"file\"; filename=\"metadata.json\""))
        XCTAssertTrue(body.contains("Content-Type: application/json"))
        XCTAssertTrue(body.contains(#""schemaVersion":5"#))
    }

    func testBuildsCommitRequestURL() throws {
        let service = WebImportSessionUploadService()
        let packageURL = try makeMetadataPackage()
        defer { try? FileManager.default.removeItem(at: packageURL) }

        let request = try service.buildRequest(
            operation: .commit,
            apiBaseURL: "https://api.cliniccasemanager.app/base",
            sessionID: "session-123",
            uploadCode: "upload-code",
            metadataURL: AppBackupService.metadataURL(in: packageURL)
        )

        XCTAssertEqual(
            request.url?.absoluteString,
            "https://api.cliniccasemanager.app/base/v1/imports/iphone-backup/sessions/session-123/commit-upload"
        )
    }

    func testPreviewUploadParsesSummaryAndCleansUpTemporaryBackup() async throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let packageURL = try makeMetadataPackage()
        let client = FakeWebImportSessionHTTPClient(statusCode: 200, body: summaryJSON(committed: false))
        var cleanedURL: URL?
        let service = WebImportSessionUploadService(
            httpClient: client,
            backupExporter: { _ in packageURL },
            backupCleaner: { url in
                cleanedURL = url
                try? FileManager.default.removeItem(at: url)
            }
        )

        let summary = try await service.previewUpload(
            apiBaseURL: "https://api.cliniccasemanager.app",
            sessionID: "session-123",
            uploadCode: "upload-code",
            context: context
        )

        XCTAssertEqual(summary.recordsFound, 2)
        XCTAssertEqual(summary.newCases, 2)
        XCTAssertFalse(summary.committed)
        XCTAssertEqual(client.requests.first?.url?.path, "/v1/imports/iphone-backup/sessions/session-123/dry-run-upload")
        XCTAssertEqual(cleanedURL, packageURL)
        XCTAssertFalse(FileManager.default.fileExists(atPath: packageURL.path))
    }

    func testCommitUploadParsesSummary() async throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let packageURL = try makeMetadataPackage()
        defer { try? FileManager.default.removeItem(at: packageURL) }
        let client = FakeWebImportSessionHTTPClient(statusCode: 200, body: summaryJSON(committed: true))
        let service = WebImportSessionUploadService(
            httpClient: client,
            backupExporter: { _ in packageURL },
            backupCleaner: { _ in }
        )

        let summary = try await service.commitUpload(
            apiBaseURL: "https://api.cliniccasemanager.app",
            sessionID: "session-123",
            uploadCode: "upload-code",
            context: context
        )

        XCTAssertTrue(summary.committed)
        XCTAssertEqual(summary.imported, 2)
        XCTAssertEqual(client.requests.first?.url?.path, "/v1/imports/iphone-backup/sessions/session-123/commit-upload")
    }

    func testMissingMetadataIsRejectedAndCleanedUp() async throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let packageURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("MissingMetadata-\(UUID().uuidString).ccmbackup", isDirectory: true)
        try FileManager.default.createDirectory(at: packageURL, withIntermediateDirectories: true)
        let client = FakeWebImportSessionHTTPClient(statusCode: 200, body: summaryJSON(committed: false))
        var cleaned = false
        let service = WebImportSessionUploadService(
            httpClient: client,
            backupExporter: { _ in packageURL },
            backupCleaner: { url in
                cleaned = true
                try? FileManager.default.removeItem(at: url)
            }
        )

        do {
            _ = try await service.previewUpload(
                apiBaseURL: "https://api.cliniccasemanager.app",
                sessionID: "session-123",
                uploadCode: "upload-code",
                context: context
            )
            XCTFail("Expected missing metadata to throw")
        } catch {
            XCTAssertEqual(error as? WebImportSessionUploadError, .missingMetadataFile)
        }
        XCTAssertTrue(cleaned)
        XCTAssertTrue(client.requests.isEmpty)
    }

    func testMapsHTTPStatusToFriendlyErrors() async throws {
        let container = try makeContainer()
        let context = ModelContext(container)
        let cases: [(Int, String)] = [
            (401, "one-time upload code"),
            (403, "one-time upload code"),
            (404, "not found"),
            (409, "cannot be used again"),
            (413, "too large"),
            (500, "temporarily unavailable")
        ]

        for (statusCode, expectedText) in cases {
            let packageURL = try makeMetadataPackage()
            let service = WebImportSessionUploadService(
                httpClient: FakeWebImportSessionHTTPClient(statusCode: statusCode, body: #"{"error":"server_detail"}"#),
                backupExporter: { _ in packageURL },
                backupCleaner: { url in try? FileManager.default.removeItem(at: url) }
            )

            do {
                _ = try await service.previewUpload(
                    apiBaseURL: "https://api.cliniccasemanager.app",
                    sessionID: "session-123",
                    uploadCode: "upload-code",
                    context: context
                )
                XCTFail("Expected HTTP \(statusCode) to throw")
            } catch let error as WebImportSessionUploadError {
                XCTAssertTrue(
                    error.userMessage.localizedCaseInsensitiveContains(expectedText),
                    "Expected \(error.userMessage) to include \(expectedText)"
                )
            }
        }
    }

    func testTrimsAndValidatesRequiredFields() throws {
        let service = WebImportSessionUploadService()
        let packageURL = try makeMetadataPackage()
        defer { try? FileManager.default.removeItem(at: packageURL) }
        let metadataURL = AppBackupService.metadataURL(in: packageURL)

        XCTAssertThrowsError(try service.buildRequest(
            operation: .dryRun,
            apiBaseURL: "https://api.cliniccasemanager.app",
            sessionID: " ",
            uploadCode: "code",
            metadataURL: metadataURL
        )) { error in
            XCTAssertEqual(error as? WebImportSessionUploadError, .missingSessionID)
        }

        XCTAssertThrowsError(try service.buildRequest(
            operation: .dryRun,
            apiBaseURL: "https://api.cliniccasemanager.app",
            sessionID: "session",
            uploadCode: " ",
            metadataURL: metadataURL
        )) { error in
            XCTAssertEqual(error as? WebImportSessionUploadError, .missingUploadCode)
        }
    }

    private func makeMetadataPackage(metadata: String = #"{"schemaVersion":5,"cdlCases":[]}"#) throws -> URL {
        let packageURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("WebImportSession-\(UUID().uuidString).ccmbackup", isDirectory: true)
        try FileManager.default.createDirectory(at: packageURL, withIntermediateDirectories: true)
        try Data(metadata.utf8).write(to: AppBackupService.metadataURL(in: packageURL), options: .atomic)
        return packageURL
    }

    private func summaryJSON(committed: Bool) -> String {
        """
        {
          "source": "iphone_backup",
          "sourceType": "metadata_json",
          "schemaVersion": 5,
          "recordsFound": 2,
          "newCases": 2,
          "updates": 0,
          "unchanged": 0,
          "conflicts": 0,
          "skipped": 0,
          "committed": \(committed ? "true" : "false"),
          "warnings": []
        }
        """
    }

    private func makeContainer() throws -> ModelContainer {
        try ModelContainer(
            for: Patient.self,
            CaseRecord.self,
            TaskItem.self,
            CaseNote.self,
            Appointment.self,
            CDLCaseLog.self,
            LabWorkLog.self,
            DoctorContact.self,
            DoctorDailyReportLog.self,
            OperationalAsset.self,
            configurations: ModelConfiguration(isStoredInMemoryOnly: true)
        )
    }
}

private final class FakeWebImportSessionHTTPClient: WebImportSessionHTTPClient {
    private(set) var requests: [URLRequest] = []
    private let statusCode: Int
    private let body: String

    init(statusCode: Int, body: String) {
        self.statusCode = statusCode
        self.body = body
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        requests.append(request)
        let response = HTTPURLResponse(
            url: request.url ?? URL(string: "https://api.cliniccasemanager.app")!,
            statusCode: statusCode,
            httpVersion: nil,
            headerFields: nil
        )!
        return (Data(body.utf8), response)
    }
}
