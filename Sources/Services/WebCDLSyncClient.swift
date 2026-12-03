import Foundation

struct WebCDLSyncSupportReference: Equatable {
    private static let requestIdPattern =
        #"^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"#

    // Keep in step with sync-backend/src/observability/failureCodes.ts.
    private static let failureCodes: Set<String> = [
        "unexpected_error",
        "framework_error",
        "support_failure_drill",
        "authentication_rejected",
        "identity_provider_unavailable",
        "improvement_retention_maintenance_failure",
        "cdl_sync_fence_lag",
        "cdl_sync_pull_failed",
        "cdl_sync_push_failed",
        "cdl_sync_dashboard_read_failed",
        "cdl_sync_dashboard_write_failed",
        "cdl_sync_feed_future_rows",
        "cdl_sync_feed_status_unavailable",
        "server_closing",
        "database_unavailable",
        "schema_behind",
        "schema_mismatch",
        "release_manifest_invalid",
        "database_pool_error",
        "database_client_error",
        "process_uncaught_exception",
        "process_unhandled_rejection",
        "shutdown_failed",
        "shutdown_timeout",
        "startup_failed",
        "support_drill_forbidden",
        "writes_pause_invalid",
        "migration_failed",
        "migration_connection_failed",
        "migration_ledger_mismatch",
        "migration_database_url_required",
        "migration_invalid_arguments",
        "seed_failed",
        "seed_database_url_required",
    ]

    let requestId: String
    let failureCode: String?

    init?(requestId: String?, failureCode: String?) {
        guard let requestId, requestId.utf8.count == 36,
              requestId.range(of: Self.requestIdPattern, options: [.regularExpression, .caseInsensitive]) != nil
        else { return nil }

        self.requestId = requestId
        self.failureCode = failureCode.flatMap { Self.failureCodes.contains($0) ? $0 : nil }
    }

    var label: String { "Support reference: \(requestId.prefix(8))" }

    var copyText: String {
        [requestId, failureCode].compactMap { $0 }.joined(separator: "\n")
    }
}

enum WebCDLSyncError: Error, Equatable {
    case invalidBackendURL
    case missingAuthToken
    case unauthorized
    case insufficientRole
    case syncDisabled
    case conflict
    case cursorReset
    case payloadTooLarge
    case rateLimited
    case serverUnavailable
    case invalidResponse
    case networkUnavailable

    var userMessage: String {
        switch self {
        case .invalidBackendURL:
            return "Use the approved HTTPS web sync API URL."
        case .missingAuthToken:
            return "Web sync is not connected. Sign-in/session setup is required before syncing."
        case .unauthorized:
            return "Web sync sign-in is no longer valid. Sign in again before syncing."
        case .insufficientRole:
            return "This account does not have permission to perform that sync action."
        case .syncDisabled:
            return "Web sync is disabled on the backend or not available at this endpoint."
        case .conflict:
            return "The web backend reported a sync conflict that needs review."
        case .cursorReset:
            return "Web sync could not verify the server feed. Local changes are still on this iPhone. Try Sync Now again after the web connection is stable."
        case .payloadTooLarge:
            return "The sync payload is too large for this sync window."
        case .rateLimited:
            return "The web sync backend is busy. Try again shortly."
        case .serverUnavailable:
            return "The web sync backend is temporarily unavailable."
        case .invalidResponse:
            return "The web sync backend returned an unexpected response."
        case .networkUnavailable:
            return "Network connection failed. Try again when the web backend is reachable."
        }
    }
}

enum WebCDLDashboardSnapshotUploadError: Error, Equatable {
    case unsupportedContract
}

private struct WebCDLSyncErrorEnvelope: Decodable {
    var error: String
    var reason: String?
}

private struct WebCDLSyncFailureCodeEnvelope: Decodable {
    let failureCode: String
}

protocol WebCDLSyncHTTPClient {
    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

struct WebCDLSyncAuthenticatedActor: Decodable, Equatable {
    var id: String
    var role: String
    var email: String?
    var authMode: String
    var displayName: String? = nil
}

struct WebCDLPendingReviewResolutionRequest: Decodable, Equatable {
    var stableId: String
    var choice: String
    var requestedAt: String
    var requestedByUserId: String?

    enum CodingKeys: String, CodingKey {
        case stableId
        case choice
        case requestedAt
        case requestedByUserId
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        stableId = try container.decode(String.self, forKey: .stableId)
        choice = try container.decode(String.self, forKey: .choice)
        requestedAt = try container.decode(String.self, forKey: .requestedAt)
        requestedByUserId = try container.decodeIfPresent(String.self, forKey: .requestedByUserId)
    }

    init(stableId: String, choice: String, requestedAt: String, requestedByUserId: String?) {
        self.stableId = stableId
        self.choice = choice
        self.requestedAt = requestedAt
        self.requestedByUserId = requestedByUserId
    }
}

struct WebCDLPendingReviewResolutionRequestsResponse: Decodable, Equatable {
    var requests: [WebCDLPendingReviewResolutionRequest]

    enum CodingKeys: String, CodingKey {
        case requests
    }

    init(requests: [WebCDLPendingReviewResolutionRequest]) {
        self.requests = requests
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        requests = try container.decodeIfPresent([WebCDLPendingReviewResolutionRequest].self, forKey: .requests) ?? []
    }
}

struct WebCDLPendingReviewResolutionAcknowledgeRequest: Encodable, Equatable {
    var stableIds: [String]
}

final class URLSessionWebCDLSyncHTTPClient: NSObject, WebCDLSyncHTTPClient {
    static let shared = URLSessionWebCDLSyncHTTPClient()

    private final class RedirectBlockerDelegate: NSObject, URLSessionTaskDelegate {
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

    private let sessionLock = NSLock()
    private var _session: URLSession?

    private var session: URLSession {
        sessionLock.lock()
        defer { sessionLock.unlock() }
        if let existing = _session {
            return existing
        }
        let configuration = URLSessionConfiguration.default
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.waitsForConnectivity = true
        let created = URLSession(configuration: configuration, delegate: RedirectBlockerDelegate(), delegateQueue: nil)
        _session = created
        return created
    }

    deinit {
        _session?.finishTasksAndInvalidate()
    }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw WebCDLSyncError.invalidResponse
        }
        return (data, httpResponse)
    }
}

struct WebCDLSyncClient {
    static let defaultBackendURLString = "https://api.cliniccasemanager.app"
    static let approvedBackendHosts: Set<String> = ["api.cliniccasemanager.app"]

    private let baseURL: URL
    private let httpClient: WebCDLSyncHTTPClient
    private let recordFailure: (WebCDLSyncSupportReference?) -> Void
    private let authTokenProvider: () async throws -> String?

    init(
        baseURLString: String = Self.defaultBackendURLString,
        allowTestHosts: Bool = false,
        httpClient: WebCDLSyncHTTPClient = URLSessionWebCDLSyncHTTPClient.shared,
        recordFailure: @escaping (WebCDLSyncSupportReference?) -> Void = { _ in },
        authTokenProvider: @escaping () async throws -> String?
    ) throws {
        baseURL = try Self.validatedBaseURL(baseURLString, allowTestHosts: allowTestHosts)
        self.httpClient = httpClient
        self.recordFailure = recordFailure
        self.authTokenProvider = authTokenProvider
    }

    func pull(_ request: WebCDLSyncPullRequest) async throws -> WebCDLSyncPullResponse {
        let urlRequest = try await buildRequest(path: "/v1/sync/cdl-cases/pull", body: request)
        let (data, response) = try await data(for: urlRequest, tracksFailure: true)
        try validateCaseSyncSuccess(response, data: data)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncPullResponse.self, from: data)
        } catch {
            recordResponseFailure(response, data: data)
            throw WebCDLSyncError.invalidResponse
        }
    }

    func push(_ request: WebCDLSyncPushRequest) async throws -> WebCDLSyncPushResponse {
        try await sendPush(request)
    }

    func pushConflictResolution(
        _ request: WebCDLSyncPushRequest,
        authorize: @escaping @MainActor () -> Bool
    ) async throws -> WebCDLSyncPushResponse {
        try await sendPush(request, authorize: authorize)
    }

    private func sendPush(
        _ request: WebCDLSyncPushRequest,
        authorize: (@MainActor () -> Bool)? = nil
    ) async throws -> WebCDLSyncPushResponse {
        let urlRequest = try await buildRequest(path: "/v1/sync/cdl-cases/push", body: request)
        // The credential provider can suspend or rotate the token while constructing this request.
        if let authorize {
            guard await authorize() else { throw WebCDLSyncConflictAuthorizationError() }
        }
        let (data, response) = try await data(for: urlRequest, tracksFailure: true)
        try validateCaseSyncSuccess(response, data: data)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncPushResponse.self, from: data)
        } catch {
            recordResponseFailure(response, data: data)
            throw WebCDLSyncError.invalidResponse
        }
    }

    func activeCaseExists(_ stableId: UUID) async throws -> Bool {
        let id = stableId.uuidString.lowercased()
        let request = try await buildAuthorizedRequest(path: "/v1/cdl-cases/\(id)", method: "GET")
        let (data, response) = try await data(for: request)
        if response.statusCode == 404,
           let body = try? JSONDecoder().decode(WebCDLSyncErrorEnvelope.self, from: data),
           body.error == "not_found", body.reason == "case_not_found" {
            return false
        }
        try validateSuccess(response)
        guard response.statusCode == 200 else { throw WebCDLSyncError.invalidResponse }
        return true
    }

    func putDashboardSnapshot(_ request: WebCDLDashboardSnapshotRequest) async throws -> WebCDLDashboardSnapshotResponse {
        let urlRequest = try await buildRequest(path: "/v1/sync/iphone-dashboard", method: "PUT", body: request)
        let (data, response) = try await data(for: urlRequest, tracksFailure: true)
        if request.schemaVersion == 2,
           response.statusCode == 400,
           (try? JSONDecoder().decode(WebCDLSyncErrorEnvelope.self, from: data).error) == "validation_failed" {
            throw WebCDLDashboardSnapshotUploadError.unsupportedContract
        }
        try validateTrackedSuccess(response, data: data)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(WebCDLDashboardSnapshotResponse.self, from: data)
        } catch {
            recordResponseFailure(response, data: data)
            throw WebCDLSyncError.invalidResponse
        }
    }

    func fetchClinicSettings() async throws -> ClinicSettingsValues? {
        let request = try await buildAuthorizedRequest(path: "/v1/settings/clinic", method: "GET")
        let (data, response) = try await data(for: request)
        if response.statusCode == 404 { return nil }
        try validateSuccess(response)
        return try WebCDLSyncCoding.makeDecoder().decode(ClinicSettingsValues.Response.self, from: data).values
    }

    func fetchDoctorContacts(query: URLQueryItem?) async throws -> ClinicDoctorContactPage? {
        let request = try await buildAuthorizedRequest(
            path: "/v1/doctor-contacts",
            method: "GET",
            query: query
        )
        let (data, response) = try await data(for: request)
        if response.statusCode == 404 { return nil }
        if response.statusCode == 410,
           (try? JSONDecoder().decode(WebCDLSyncErrorEnvelope.self, from: data).error) == "cursor_reset" {
            throw ClinicContactFeedError.cursorReset
        }
        try validateSuccess(response)
        return try WebCDLSyncCoding.makeDecoder().decode(ClinicDoctorContactPage.self, from: data)
    }

    func postPendingReviewBatch(_ request: WebCDLPendingReviewBatchRequest) async throws -> WebCDLPendingReviewBatchResponse {
        let urlRequest = try await buildRequest(path: "/v1/sync/pending-reviews/push", body: request)
        let (data, response) = try await data(for: urlRequest)
        if response.statusCode == 404 {
            return WebCDLPendingReviewBatchResponse(replaced: false)
        }
        try validateSuccess(response)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(WebCDLPendingReviewBatchResponse.self, from: data)
        } catch {
            throw WebCDLSyncError.invalidResponse
        }
    }

    func fetchPendingReviewResolutionRequests() async throws -> WebCDLPendingReviewResolutionRequestsResponse {
        let urlRequest = try await buildAuthorizedRequest(
            path: "/v1/sync/pending-reviews/resolution-requests",
            method: "GET"
        )
        let (data, response) = try await self.data(for: urlRequest)
        if response.statusCode == 404 {
            return WebCDLPendingReviewResolutionRequestsResponse(requests: [])
        }
        try validateSuccess(response)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(
                WebCDLPendingReviewResolutionRequestsResponse.self,
                from: data
            )
        } catch {
            throw WebCDLSyncError.invalidResponse
        }
    }

    func acknowledgePendingReviewResolutionRequests(stableIds: [String]) async throws {
        let body = WebCDLPendingReviewResolutionAcknowledgeRequest(stableIds: stableIds)
        let urlRequest = try await buildRequest(
            path: "/v1/sync/pending-reviews/resolution-requests/acknowledge",
            body: body
        )
        let (_, response) = try await self.data(for: urlRequest)
        if response.statusCode == 404 {
            return
        }
        try validateSuccess(response)
    }

    func postPatientBatch(_ request: WebCDLPatientBatchRequest) async throws -> WebCDLPatientBatchResponse {
        try await postVersionCheckedDeviceBatch(path: "/v1/sync/patients/push", body: request)
    }

    func postTaskItemBatch(_ request: WebCDLTaskItemBatchRequest) async throws -> WebCDLTaskItemBatchResponse {
        try await postVersionCheckedDeviceBatch(path: "/v1/sync/task-items/push", body: request)
    }

    func postOperationalAssetBatch(_ request: WebCDLOperationalAssetBatchRequest) async throws -> WebCDLOperationalAssetBatchResponse {
        try await postVersionCheckedDeviceBatch(path: "/v1/sync/operational-assets/push", body: request)
    }

    private func postVersionCheckedDeviceBatch<Batch: Encodable>(
        path: String, body: Batch
    ) async throws -> WebCDLDeviceRecordBatchResponse {
        let request = try await buildRequest(path: path, body: body)
        let (data, response) = try await data(for: request)
        switch response.statusCode {
        case 400: throw WebCDLDeviceRecordPushError.badRequest
        case 404: return .disabledRoute
        default: try validateSuccess(response)
        }
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(WebCDLDeviceRecordBatchResponse.self, from: data)
        } catch {
            throw WebCDLSyncError.invalidResponse
        }
    }

    func me() async throws -> WebCDLSyncAuthenticatedActor {
        let urlRequest = try await buildAuthorizedRequest(path: "/v1/me", method: "GET")
        let (data, response) = try await data(for: urlRequest)
        try validateSuccess(response)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(WebCDLSyncAuthenticatedActor.self, from: data)
        } catch {
            throw WebCDLSyncError.invalidResponse
        }
    }

    /// Upload pre-check. Lenient about unknown top-level keys, so an additive server field never
    /// halts event uploads.
    func fetchImprovementConfig() async throws -> ImprovementRemoteConfigV1 {
        try await fetchImprovementConfigResponse().config
    }

    /// Size bound, lenient typed decode (unknown top-level keys ignored) and exact-scope check,
    /// returning the raw body too so the config-apply path can enforce the exact key set itself.
    func fetchImprovementConfigResponse() async throws -> ImprovementFetchedRemoteConfigV1 {
        let urlRequest = try await buildAuthorizedRequest(path: "/v1/improvement/config", method: "GET")
        let (data, response) = try await self.data(for: urlRequest)
        guard response.statusCode == 200 else {
            try validateSuccess(response)
            throw WebCDLSyncError.invalidResponse
        }
        // Defense in depth only: this bounds decoding, not the download, which `data(for:)` has
        // already buffered. Accepted risk: the response comes from the single approved HTTPS
        // backend host behind the OIDC bearer, so an unbounded streaming read is not implemented.
        switch ImprovementConfigurationValidator.decodeRemote(
            data,
            decoder: WebCDLSyncCoding.makeDecoder(),
            enforcingExactTopLevelKeys: false
        ) {
        case .failure:
            throw WebCDLSyncError.invalidResponse
        case let .success(config):
            guard config.isValidExactScopeResponse else { throw WebCDLSyncError.invalidResponse }
            return ImprovementFetchedRemoteConfigV1(config: config, rawBody: data)
        }
    }

    func postImprovementEventBatch(encodedBatch: Data) async throws -> ImprovementEventUploadReceiptV1 {
        var urlRequest = try await buildAuthorizedRequest(path: "/v1/improvement/events/batch", method: "POST")
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        urlRequest.httpBody = encodedBatch
        let (data, response) = try await self.data(for: urlRequest)
        guard response.statusCode == 202 else {
            try validateSuccess(response)
            throw WebCDLSyncError.invalidResponse
        }
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(ImprovementEventUploadReceiptV1.self, from: data)
        } catch {
            throw WebCDLSyncError.invalidResponse
        }
    }

    func buildPullURLRequest(_ request: WebCDLSyncPullRequest) async throws -> URLRequest {
        try await buildRequest(path: "/v1/sync/cdl-cases/pull", body: request)
    }

    func buildPushURLRequest(_ request: WebCDLSyncPushRequest) async throws -> URLRequest {
        try await buildRequest(path: "/v1/sync/cdl-cases/push", body: request)
    }

    func buildMeURLRequest() async throws -> URLRequest {
        try await buildAuthorizedRequest(path: "/v1/me", method: "GET")
    }

    static func validatedBaseURL(
        _ rawValue: String,
        allowTestHosts: Bool = false,
        allowSimulatorLoopbackHTTP: Bool = true
    ) throws -> URL {
        #if DEBUG && targetEnvironment(simulator)
        if allowSimulatorLoopbackHTTP,
           let components = URLComponents(string: rawValue.trimmingCharacters(in: .whitespacesAndNewlines)),
           components.scheme?.lowercased() == "http",
           components.user == nil, components.password == nil,
           let host = components.percentEncodedHost?.lowercased(),
           ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host),
           let url = components.url {
            return url
        }
        #endif
        guard let url = OutboundURLValidator.validatedURL(from: rawValue, policy: .productionHTTPS),
              let host = url.host?.lowercased(),
              allowTestHosts || approvedBackendHosts.contains(host) else {
            throw WebCDLSyncError.invalidBackendURL
        }
        return url
    }

    private func buildRequest<T: Encodable>(path: String, method: String = "POST", body: T) async throws -> URLRequest {
        var request = try await buildAuthorizedRequest(path: path, method: method)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try WebCDLSyncCoding.makeEncoder().encode(body)
        return request
    }

    private func buildAuthorizedRequest(path: String, method: String, query: URLQueryItem? = nil) async throws -> URLRequest {
        let rawToken = try await authTokenProvider()
        let token = rawToken?.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let token, !token.isEmpty else {
            throw WebCDLSyncError.missingAuthToken
        }
        var request = URLRequest(url: try endpointURL(path: path, query: query))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        #if DEBUG && targetEnvironment(simulator)
        // A reserved synthetic value in the existing token field opts into local dev auth.
        let simulatorDevPrefix = "simulator-dev:"
        if !AppUITestConfiguration.isEnabled, token.hasPrefix(simulatorDevPrefix) {
            let actorID = String(token.dropFirst(simulatorDevPrefix.count))
            guard baseURL.scheme?.lowercased() == "http",
                  actorID.range(of: #"\Asynthetic-[a-z0-9-]{1,48}\z"#, options: .regularExpression) != nil else {
                throw WebCDLSyncError.unauthorized
            }
            request.setValue(actorID, forHTTPHeaderField: "X-Dev-User")
            request.setValue("admin", forHTTPHeaderField: "X-Dev-Role")
            return request
        }
        #endif
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        return request
    }

    private func endpointURL(path: String, query: URLQueryItem?) throws -> URL {
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw WebCDLSyncError.invalidBackendURL
        }
        let existingPath = components.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let prefix = existingPath.isEmpty ? "" : "/\(existingPath)"
        components.path = "\(prefix)\(path)"
        components.queryItems = query.map { [$0] }
        components.fragment = nil
        guard let url = components.url else {
            throw WebCDLSyncError.invalidBackendURL
        }
        return url
    }

    private func data(
        for request: URLRequest,
        tracksFailure: Bool = false
    ) async throws -> (Data, HTTPURLResponse) {
        // A previous request in this run may have failed and recovered.
        if tracksFailure { recordFailure(nil) }
        do {
            return try await httpClient.data(for: request)
        } catch let error as WebCDLSyncError {
            throw error
        } catch {
            throw WebCDLSyncError.networkUnavailable
        }
    }

    private func validateCaseSyncSuccess(_ response: HTTPURLResponse, data: Data) throws {
        if response.statusCode == 410 {
            throw WebCDLSyncError.cursorReset
        }
        if response.statusCode == 400,
           let code = try? JSONDecoder().decode(WebCDLSyncErrorEnvelope.self, from: data).error,
           ["invalid_cursor", "unknown_cursor", "cursor_reset"].contains(code) {
            throw WebCDLSyncError.cursorReset
        }
        try validateTrackedSuccess(response, data: data)
    }

    private func validateTrackedSuccess(_ response: HTTPURLResponse, data: Data) throws {
        do {
            try validateSuccess(response)
        } catch {
            recordResponseFailure(response, data: data)
            throw error
        }
    }

    private func recordResponseFailure(_ response: HTTPURLResponse, data: Data) {
        let failureCode: String?
        if response.statusCode == 500, data.count <= 4_096 {
            failureCode = (try? JSONDecoder().decode(WebCDLSyncFailureCodeEnvelope.self, from: data))?.failureCode
        } else {
            failureCode = nil
        }
        recordFailure(WebCDLSyncSupportReference(
            requestId: response.value(forHTTPHeaderField: "X-Request-Id"),
            failureCode: failureCode
        ))
    }

    private func validateSuccess(_ response: HTTPURLResponse) throws {
        guard !(200..<300).contains(response.statusCode) else { return }
        switch response.statusCode {
        case 401:
            throw WebCDLSyncError.unauthorized
        case 403:
            throw WebCDLSyncError.insufficientRole
        case 404:
            throw WebCDLSyncError.syncDisabled
        case 409:
            throw WebCDLSyncError.conflict
        case 413:
            throw WebCDLSyncError.payloadTooLarge
        case 429:
            throw WebCDLSyncError.rateLimited
        case 500...599:
            throw WebCDLSyncError.serverUnavailable
        default:
            throw WebCDLSyncError.invalidResponse
        }
    }
}

extension WebCDLSyncClient: WebCDLDeviceRecordPullClienting {
    private struct PatientList: Decodable {
        let patients: [WebCDLDeviceRecordPullRow<WebCDLPatientRecord>]
        let pushContract: String?
    }

    private struct TaskItemList: Decodable {
        let taskItems: [WebCDLDeviceRecordPullRow<WebCDLTaskItemRecord>]
        let pushContract: String?
    }

    private struct OperationalAssetList: Decodable {
        let operationalAssets: [WebCDLDeviceRecordPullRow<WebCDLOperationalAssetRecord>]
        let pushContract: String?
    }

    func fetchPatients() async throws -> WebCDLDeviceRecordList<WebCDLPatientRecord>? {
        guard let list = try await fetchDeviceRecords("/v1/sync/patients", as: PatientList.self) else { return nil }
        return .init(rows: list.patients, pushContract: list.pushContract)
    }

    func fetchTaskItems() async throws -> WebCDLDeviceRecordList<WebCDLTaskItemRecord>? {
        guard let list = try await fetchDeviceRecords("/v1/sync/task-items", as: TaskItemList.self) else { return nil }
        return .init(rows: list.taskItems, pushContract: list.pushContract)
    }

    func fetchOperationalAssets() async throws -> WebCDLDeviceRecordList<WebCDLOperationalAssetRecord>? {
        guard let list = try await fetchDeviceRecords("/v1/sync/operational-assets", as: OperationalAssetList.self) else { return nil }
        return .init(rows: list.operationalAssets, pushContract: list.pushContract)
    }

    private func fetchDeviceRecords<List: Decodable>(_ path: String, as type: List.Type) async throws -> List? {
        let request = try await buildAuthorizedRequest(path: path, method: "GET")
        let (data, response) = try await data(for: request)
        if response.statusCode == 404 { return nil }
        try validateSuccess(response)
        do {
            return try WebCDLSyncCoding.makeDecoder().decode(type, from: data)
        } catch {
            throw WebCDLSyncError.invalidResponse
        }
    }
}
