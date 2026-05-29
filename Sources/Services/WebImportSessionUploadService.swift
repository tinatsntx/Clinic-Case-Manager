import Foundation
import SwiftData

struct WebImportSessionUploadSummary: Decodable, Equatable {
    let source: String
    let sourceType: String
    let schemaVersion: Int
    let recordsFound: Int
    let newCases: Int
    let updates: Int
    let unchanged: Int
    let conflicts: Int
    let skipped: Int
    let committed: Bool
    let warnings: [String]

    var imported: Int { newCases }
    var updated: Int { updates }

    init(
        source: String = "iphone_backup",
        sourceType: String = "metadata_json",
        schemaVersion: Int = 0,
        recordsFound: Int = 0,
        newCases: Int = 0,
        updates: Int = 0,
        unchanged: Int = 0,
        conflicts: Int = 0,
        skipped: Int = 0,
        committed: Bool = false,
        warnings: [String] = []
    ) {
        self.source = source
        self.sourceType = sourceType
        self.schemaVersion = schemaVersion
        self.recordsFound = recordsFound
        self.newCases = newCases
        self.updates = updates
        self.unchanged = unchanged
        self.conflicts = conflicts
        self.skipped = skipped
        self.committed = committed
        self.warnings = warnings
    }

    private enum CodingKeys: String, CodingKey {
        case source
        case sourceType
        case schemaVersion
        case recordsFound
        case newCases
        case updates
        case unchanged
        case conflicts
        case skipped
        case committed
        case warnings
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        source = try container.decodeIfPresent(String.self, forKey: .source) ?? "iphone_backup"
        sourceType = try container.decodeIfPresent(String.self, forKey: .sourceType) ?? "metadata_json"
        schemaVersion = try container.decodeIfPresent(Int.self, forKey: .schemaVersion) ?? 0
        recordsFound = try container.decodeIfPresent(Int.self, forKey: .recordsFound) ?? 0
        newCases = try container.decodeIfPresent(Int.self, forKey: .newCases) ?? 0
        updates = try container.decodeIfPresent(Int.self, forKey: .updates) ?? 0
        unchanged = try container.decodeIfPresent(Int.self, forKey: .unchanged) ?? 0
        conflicts = try container.decodeIfPresent(Int.self, forKey: .conflicts) ?? 0
        skipped = try container.decodeIfPresent(Int.self, forKey: .skipped) ?? 0
        committed = try container.decodeIfPresent(Bool.self, forKey: .committed) ?? false
        warnings = try container.decodeIfPresent([String].self, forKey: .warnings) ?? []
    }
}

struct WebImportSessionSetupDetails: Equatable {
    let backendURL: String
    let sessionID: String
    let uploadCode: String

    static func parse(_ rawText: String) -> WebImportSessionSetupDetails? {
        let lines = rawText
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        guard let backendURL = value(
            in: lines,
            labels: ["Backend API URL", "Backend URL", "API URL"]
        ),
        let sessionID = value(
            in: lines,
            labels: ["Session ID", "Import Session ID"]
        ),
        let uploadCode = value(
            in: lines,
            labels: ["One-time upload code", "One time upload code", "Upload code", "One-time code"]
        ) else {
            return nil
        }

        return WebImportSessionSetupDetails(
            backendURL: backendURL,
            sessionID: sessionID,
            uploadCode: uploadCode
        )
    }

    private static func value(in lines: [String], labels: [String]) -> String? {
        for line in lines {
            let lowercasedLine = line.lowercased()
            for label in labels {
                let lowercasedLabel = label.lowercased()
                guard lowercasedLine.hasPrefix(lowercasedLabel) else {
                    continue
                }
                let suffix = String(line.dropFirst(label.count))
                    .trimmingCharacters(in: CharacterSet(charactersIn: " \t:-=\u{2013}\u{2014}"))
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if !suffix.isEmpty {
                    return suffix
                }
            }
        }
        return nil
    }
}

enum WebImportSessionUploadOperation: String {
    case dryRun = "dry-run"
    case commit
}

enum WebImportSessionUploadError: Error, Equatable {
    case invalidBackendURL
    case missingSessionID
    case missingUploadCode
    case missingMetadataFile
    case invalidResponse
    case server(statusCode: Int, message: String)

    var userMessage: String {
        switch self {
        case .invalidBackendURL:
            return "Enter a public HTTPS backend API URL."
        case .missingSessionID:
            return "Enter the import session ID from the web app."
        case .missingUploadCode:
            return "Enter the one-time upload code from the web app."
        case .missingMetadataFile:
            return "The temporary upload export did not include metadata.json."
        case .invalidResponse:
            return "The web backend returned an unexpected response."
        case let .server(statusCode, message):
            if !message.isEmpty {
                return message
            }
            return "The web backend rejected the upload with HTTP \(statusCode)."
        }
    }
}

protocol WebImportSessionHTTPClient {
    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

final class URLSessionWebImportSessionHTTPClient: NSObject, WebImportSessionHTTPClient, URLSessionTaskDelegate {
    private lazy var session: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.waitsForConnectivity = true
        return URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
    }()

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw WebImportSessionUploadError.invalidResponse
        }
        return (data, httpResponse)
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

struct WebImportSessionUploadService {
    static let backendURLDefaultsKey = "WebImportSessionBackendURL"
    static let defaultBackendURLString = "https://api.cliniccasemanager.app"
    static let approvedBackendHosts: Set<String> = ["api.cliniccasemanager.app"]

    private let httpClient: WebImportSessionHTTPClient
    private let backupExporter: (ModelContext) throws -> URL
    private let backupCleaner: (URL) -> Void

    init(
        httpClient: WebImportSessionHTTPClient = URLSessionWebImportSessionHTTPClient(),
        backupExporter: @escaping (ModelContext) throws -> URL = AppBackupService.exportWebImportMetadata(in:),
        backupCleaner: @escaping (URL) -> Void = AppBackupService.cleanupPreparedBackup(at:)
    ) {
        self.httpClient = httpClient
        self.backupExporter = backupExporter
        self.backupCleaner = backupCleaner
    }

    @MainActor
    func previewUpload(
        apiBaseURL: String,
        sessionID: String,
        uploadCode: String,
        context: ModelContext
    ) async throws -> WebImportSessionUploadSummary {
        try await upload(
            operation: .dryRun,
            apiBaseURL: apiBaseURL,
            sessionID: sessionID,
            uploadCode: uploadCode,
            context: context
        )
    }

    @MainActor
    func commitUpload(
        apiBaseURL: String,
        sessionID: String,
        uploadCode: String,
        context: ModelContext
    ) async throws -> WebImportSessionUploadSummary {
        try await upload(
            operation: .commit,
            apiBaseURL: apiBaseURL,
            sessionID: sessionID,
            uploadCode: uploadCode,
            context: context
        )
    }

    func buildRequest(
        operation: WebImportSessionUploadOperation,
        apiBaseURL: String,
        sessionID: String,
        uploadCode: String,
        metadataURL: URL
    ) throws -> URLRequest {
        let baseURL = try validatedBaseURL(apiBaseURL)
        let trimmedSessionID = try validatedSessionID(sessionID)
        let trimmedCode = try validatedUploadCode(uploadCode)
        guard FileManager.default.fileExists(atPath: metadataURL.path) else {
            throw WebImportSessionUploadError.missingMetadataFile
        }

        let boundary = "CCMImportSession-\(UUID().uuidString)"
        var request = URLRequest(url: try endpointURL(baseURL: baseURL, sessionID: trimmedSessionID, operation: operation))
        request.httpMethod = "POST"
        request.setValue(trimmedCode, forHTTPHeaderField: "X-Import-Session-Code")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = try multipartBody(metadataURL: metadataURL, boundary: boundary)
        return request
    }

    @MainActor
    private func upload(
        operation: WebImportSessionUploadOperation,
        apiBaseURL: String,
        sessionID: String,
        uploadCode: String,
        context: ModelContext
    ) async throws -> WebImportSessionUploadSummary {
        let backupURL = try backupExporter(context)
        defer {
            backupCleaner(backupURL)
        }

        let metadataURL = AppBackupService.metadataURL(in: backupURL)
        let request = try buildRequest(
            operation: operation,
            apiBaseURL: apiBaseURL,
            sessionID: sessionID,
            uploadCode: uploadCode,
            metadataURL: metadataURL
        )
        let (data, response) = try await httpClient.data(for: request)
        guard (200..<300).contains(response.statusCode) else {
            throw WebImportSessionUploadError.server(
                statusCode: response.statusCode,
                message: friendlyServerMessage(statusCode: response.statusCode, data: data)
            )
        }
        do {
            return try JSONDecoder().decode(WebImportSessionUploadSummary.self, from: data)
        } catch {
            throw WebImportSessionUploadError.invalidResponse
        }
    }

    private func validatedBaseURL(_ rawValue: String) throws -> URL {
        guard let url = OutboundURLValidator.validatedURL(from: rawValue, policy: .productionHTTPS) else {
            throw WebImportSessionUploadError.invalidBackendURL
        }
        guard let host = url.host?.lowercased(),
              Self.approvedBackendHosts.contains(host) else {
            throw WebImportSessionUploadError.invalidBackendURL
        }
        return url
    }

    private func validatedSessionID(_ rawValue: String) throws -> String {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw WebImportSessionUploadError.missingSessionID
        }
        return trimmed
    }

    private func validatedUploadCode(_ rawValue: String) throws -> String {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw WebImportSessionUploadError.missingUploadCode
        }
        return trimmed
    }

    private func endpointURL(
        baseURL: URL,
        sessionID: String,
        operation: WebImportSessionUploadOperation
    ) throws -> URL {
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw WebImportSessionUploadError.invalidBackendURL
        }
        let existingPath = components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let prefix = existingPath.isEmpty ? "" : "/\(existingPath)"
        components.path = "\(prefix)/v1/imports/iphone-backup/sessions/\(encodedPathSegment(sessionID))/\(operation.rawValue)-upload"
        components.query = nil
        components.fragment = nil
        guard let url = components.url else {
            throw WebImportSessionUploadError.invalidBackendURL
        }
        return url
    }

    private func encodedPathSegment(_ value: String) -> String {
        var allowed = CharacterSet.urlPathAllowed
        allowed.remove(charactersIn: "/?#")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    private func multipartBody(metadataURL: URL, boundary: String) throws -> Data {
        var body = Data()
        body.appendUTF8("--\(boundary)\r\n")
        body.appendUTF8("Content-Disposition: form-data; name=\"file\"; filename=\"metadata.json\"\r\n")
        body.appendUTF8("Content-Type: application/json\r\n\r\n")
        body.append(try Data(contentsOf: metadataURL))
        body.appendUTF8("\r\n--\(boundary)--\r\n")
        return body
    }

    private func friendlyServerMessage(statusCode: Int, data: Data) -> String {
        let serverError = decodedServerError(from: data)
        switch statusCode {
        case 401, 403:
            return "The one-time upload code was not accepted. Check the code and create a new session if needed."
        case 404:
            return "The import session was not found, expired, or import is disabled on the web backend."
        case 409:
            return "This import session cannot be used again. Create a new web import session."
        case 413:
            return "The backup metadata is too large for this import window."
        case 500...599:
            return "The web backend is temporarily unavailable. Try again after the import window is confirmed."
        default:
            if let serverError, !serverError.isEmpty {
                return "The web backend rejected the upload: \(serverError)."
            }
            return "The web backend rejected the upload with HTTP \(statusCode)."
        }
    }

    private func decodedServerError(from data: Data) -> String? {
        guard !data.isEmpty,
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let error = object["error"] as? String else {
            return nil
        }
        return error
    }
}

private extension Data {
    mutating func appendUTF8(_ value: String) {
        append(Data(value.utf8))
    }
}
