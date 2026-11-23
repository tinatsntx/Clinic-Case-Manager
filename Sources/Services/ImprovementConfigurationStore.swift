import Foundation

/// Single source of truth for the on-device parser version label.
/// Events and the Improvement settings screen both read this constant.
enum ImprovementParserVersion {
    static let current = "parser-v1"

    static var token: ImprovementVersionToken? {
        try? ImprovementVersionToken(current)
    }
}

// The remote config enums are Decodable-only in the upload service; the configuration store
// persists them, so add Encodable here. RawRepresentable String enums get encode(to:) for free.
extension ImprovementRemoteConfigV1.LayoutDensity: Encodable {}
extension ImprovementRemoteConfigV1.DefaultTab: Encodable {}
extension ImprovementRemoteConfigV1.DefaultSort: Encodable {}
extension ImprovementRemoteConfigV1.Shortcut: Encodable {}
extension ImprovementRemoteConfigV1.WorkflowPresentation: Encodable {}

/// Root tab the app opens on at launch. Maps onto existing `RootTab` cases only.
enum ImprovementLaunchDestination: String, Equatable, Sendable {
    case home
    case cases
    case tasks
}

/// A validated, presentation-only configuration. It carries enum values and a bounded version
/// token only: no free text, names, values or identifiers from the server.
struct ImprovementConfigurationSnapshot: Codable, Equatable, Sendable {
    enum Source: String, Codable, Sendable {
        case bundled
        case serverBuiltin = "server_builtin"
        case release
    }

    static let bundledVersion = "local-foundation-v1"
    /// The only version the server may send with `source: builtin`.
    static let serverBuiltinVersion = "builtin.v1"

    static let bundledVersionToken: ImprovementVersionToken = {
        // "local-foundation-v1" satisfies the ImprovementVersionToken grammar; this cannot fail.
        try!ImprovementVersionToken(bundledVersion)
    }()

    /// Reproduces the app's behaviour before configuration could be applied. Presentation values
    /// are identical to the server built-in configuration (`builtin.v1`).
    static let bundledDefault = ImprovementConfigurationSnapshot(
        configVersion: bundledVersionToken,
        source: .bundled,
        activeReleaseId: nil,
        layoutDensity: .comfortable,
        defaultTab: .overview,
        defaultSort: .updatedDescending,
        optionalShortcuts: [],
        workflowPresentation: .standard
    )

    let configVersion: ImprovementVersionToken
    let source: Source
    /// UUID string only when `source == .release`.
    let activeReleaseId: String?
    let layoutDensity: ImprovementRemoteConfigV1.LayoutDensity
    let defaultTab: ImprovementRemoteConfigV1.DefaultTab
    let defaultSort: ImprovementRemoteConfigV1.DefaultSort
    let optionalShortcuts: [ImprovementRemoteConfigV1.Shortcut]
    let workflowPresentation: ImprovementRemoteConfigV1.WorkflowPresentation

    /// `caseproof` has no iOS tab, so it opens Home.
    var launchDestination: ImprovementLaunchDestination {
        switch defaultTab {
        case .overview, .caseproof:
            return .home
        case .cases:
            return .cases
        case .tasks:
            return .tasks
        }
    }

    var sourceLabel: String {
        switch source {
        case .bundled:
            return "bundled"
        case .serverBuiltin:
            return "server built-in"
        case .release:
            return "release"
        }
    }

    /// True when source, version, release identity and all five presentation fields equal the
    /// server built-in (`builtin.v1`, sync-backend improvementContracts.ts).
    var matchesServerBuiltin: Bool {
        source == .serverBuiltin &&
            configVersion.rawValue == Self.serverBuiltinVersion &&
            activeReleaseId == nil &&
            hasSamePresentation(as: Self.bundledDefault)
    }

    /// Compares the five presentation fields only (not version, source or release identity).
    func hasSamePresentation(as other: ImprovementConfigurationSnapshot) -> Bool {
        layoutDensity == other.layoutDensity &&
            defaultTab == other.defaultTab &&
            defaultSort == other.defaultSort &&
            optionalShortcuts == other.optionalShortcuts &&
            workflowPresentation == other.workflowPresentation
    }

    /// Re-checked whenever a snapshot is loaded from disk.
    var isInternallyValid: Bool {
        switch source {
        case .bundled:
            return self == Self.bundledDefault
        case .serverBuiltin:
            return matchesServerBuiltin && ImprovementConfigurationValidator.presentationRejection(for: self) == nil
        case .release:
            return activeReleaseId.flatMap { UUID(uuidString: $0) } != nil &&
                ImprovementConfigurationValidator.presentationRejection(for: self) == nil
        }
    }
}

/// Why a downloaded configuration was refused. Fixed enum only; no server text is stored.
enum ImprovementConfigurationRejection: String, Codable, Equatable, Sendable, Error {
    case malformedResponse = "malformed_response"
    case oversizedResponse = "oversized_response"
    case schemaVersionMismatch = "schema_version_mismatch"
    case invalidVersionToken = "invalid_version_token"
    case reservedVersion = "reserved_version"
    case releaseIdentityInvalid = "release_identity_invalid"
    case tooManyShortcuts = "too_many_shortcuts"
    case duplicateShortcuts = "duplicate_shortcuts"
    case versionReusedWithDifferentContent = "version_reused_with_different_content"
    case builtinMismatch = "builtin_mismatch"

    var userDescription: String {
        switch self {
        case .malformedResponse:
            return "unexpected response"
        case .oversizedResponse:
            return "response too large"
        case .schemaVersionMismatch:
            return "unsupported schema version"
        case .invalidVersionToken:
            return "invalid version"
        case .reservedVersion:
            return "reserved version"
        case .releaseIdentityInvalid:
            return "invalid release identity"
        case .tooManyShortcuts:
            return "too many shortcuts"
        case .duplicateShortcuts:
            return "duplicate shortcuts"
        case .versionReusedWithDifferentContent:
            return "version reused with different content"
        case .builtinMismatch:
            return "built-in configuration does not match"
        }
    }
}

/// Strict client-side validation of `GET /v1/improvement/config`.
///
/// Integrity today is: approved HTTPS backend host + OIDC bearer + exact-scope response + this
/// validation + a response size bound. The server does not sign configurations (there is no
/// signature field in the contract); cryptographic signing would require a server change and is
/// intentionally not invented here.
enum ImprovementConfigurationValidator {
    static let maximumResponseBytes = 4_096
    static let maximumShortcutCount = 4
    static let maximumVersionLength = 64

    static func validate(
        _ remote: ImprovementRemoteConfigV1
    ) -> Result<ImprovementConfigurationSnapshot, ImprovementConfigurationRejection> {
        guard remote.schemaVersion == ImprovementRemoteConfigV1.schemaVersion else {
            return .failure(.schemaVersionMismatch)
        }
        let source: ImprovementConfigurationSnapshot.Source
        switch remote.source {
        case .builtin:
            guard remote.activeReleaseId == nil else { return .failure(.releaseIdentityInvalid) }
            // The server builtin is a fixed tuple. Anything else claiming to be builtin could change
            // launch behaviour without a release, so it is refused.
            guard remote.configVersion.rawValue == ImprovementConfigurationSnapshot.serverBuiltinVersion,
                  remote.rollbackAvailable == false else {
                return .failure(.builtinMismatch)
            }
            source = .serverBuiltin
        case .release:
            guard let releaseId = remote.activeReleaseId, UUID(uuidString: releaseId) != nil else {
                return .failure(.releaseIdentityInvalid)
            }
            source = .release
        }
        let snapshot = ImprovementConfigurationSnapshot(
            configVersion: remote.configVersion,
            source: source,
            activeReleaseId: remote.activeReleaseId,
            layoutDensity: remote.layoutDensity,
            defaultTab: remote.defaultTab,
            defaultSort: remote.defaultSort,
            optionalShortcuts: remote.optionalShortcuts,
            workflowPresentation: remote.workflowPresentation
        )
        if let rejection = presentationRejection(for: snapshot) {
            return .failure(rejection)
        }
        if source == .serverBuiltin, !snapshot.matchesServerBuiltin {
            return .failure(.builtinMismatch)
        }
        return .success(snapshot)
    }

    /// Size-bounds, decodes and validates a raw response body. Unknown enum values, missing keys
    /// and malformed version tokens all fail decoding and are reported as `.malformedResponse`.
    static func decodeAndValidate(
        _ data: Data
    ) -> Result<ImprovementConfigurationSnapshot, ImprovementConfigurationRejection> {
        guard data.count <= maximumResponseBytes else { return .failure(.oversizedResponse) }
        guard let remote = try? JSONDecoder().decode(ImprovementRemoteConfigV1.self, from: data) else {
            return .failure(.malformedResponse)
        }
        return validate(remote)
    }

    /// The one digitless token the backend accepts (sync-backend improvementContracts.ts
    /// `versionTokenSchema`: `/\d/.test(value) || value === "web.local"`). Exact, case-sensitive.
    static let digitlessVersionTokenException = "web.local"

    /// Matches the server's version-token grammar (`^[A-Za-z0-9][A-Za-z0-9.:-]*$`, at most 64
    /// characters, contains a digit or is exactly `web.local`). Stricter than
    /// `ImprovementVersionToken`, which also allows `_`; that type is deliberately left unchanged
    /// so queued events keep decoding.
    static func isServerGradeVersionToken(_ raw: String) -> Bool {
        let scalars = Array(raw.unicodeScalars)
        guard let first = scalars.first, scalars.count <= maximumVersionLength else { return false }
        let alphanumerics = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.:-")
        let digits = CharacterSet(charactersIn: "0123456789")
        return alphanumerics.contains(first) &&
            scalars.allSatisfy { allowed.contains($0) } &&
            (scalars.contains { digits.contains($0) } || raw == digitlessVersionTokenException)
    }

    static func presentationRejection(
        for snapshot: ImprovementConfigurationSnapshot
    ) -> ImprovementConfigurationRejection? {
        guard isServerGradeVersionToken(snapshot.configVersion.rawValue) else { return .invalidVersionToken }
        // A server must never be able to impersonate the bundled default.
        guard snapshot.configVersion.rawValue.lowercased() != ImprovementConfigurationSnapshot.bundledVersion else {
            return .reservedVersion
        }
        // `builtin.v1` always means the canonical server builtin presentation, whatever the
        // source, so a release cannot reuse that version with different launch behaviour.
        // Also enforced on disk load via `isInternallyValid`.
        if snapshot.configVersion.rawValue == ImprovementConfigurationSnapshot.serverBuiltinVersion,
           !snapshot.hasSamePresentation(as: ImprovementConfigurationSnapshot.bundledDefault) {
            return .builtinMismatch
        }
        guard snapshot.optionalShortcuts.count <= maximumShortcutCount else { return .tooManyShortcuts }
        guard Set(snapshot.optionalShortcuts.map(\.rawValue)).count == snapshot.optionalShortcuts.count else {
            return .duplicateShortcuts
        }
        return nil
    }
}

enum ImprovementConfigurationApplyResult: Equatable, Sendable {
    case applied
    case unchanged
    /// The offered version is the one the user rolled back (or reset) away from on this device.
    /// Only returned when the caller asks to honour on-device rollback.
    case keptRolledBack
    case rejected(ImprovementConfigurationRejection)
    case persistenceFailed
}

enum ImprovementConfigurationRollbackResult: Equatable, Sendable {
    case rolledBack
    case noPrevious
    case alreadyBundledDefault
    case persistenceFailed
}

enum ImprovementConfigurationCheckResult: String, Codable, Equatable, Sendable {
    case applied
    case unchanged
    case rejected
    case keptRolledBack = "kept_rolled_back"
    case unavailableOnServer = "unavailable_on_server"
    case authenticationRequired = "authentication_required"
    case exactScopeRequired = "exact_scope_required"
    case oidcConfigurationRequired = "oidc_configuration_required"
    case networkUnavailable = "network_unavailable"
    case temporarilyUnavailable = "temporarily_unavailable"
    case storageFailed = "storage_failed"

    var label: String {
        switch self {
        case .applied:
            return "Applied"
        case .unchanged:
            return "Already current"
        case .rejected:
            return "Rejected"
        case .keptRolledBack:
            return "Kept on-device rollback"
        case .unavailableOnServer:
            return "Unavailable on server"
        case .authenticationRequired:
            return "Sign-in required"
        case .exactScopeRequired:
            return "Account scope not verified"
        case .oidcConfigurationRequired:
            return "Web sync sign-in not configured"
        case .networkUnavailable:
            return "Backend unreachable"
        case .temporarilyUnavailable:
            return "Backend temporarily unavailable"
        case .storageFailed:
            return "Could not save on this device"
        }
    }
}

enum ImprovementConfigurationTransition: String, Codable, Sendable {
    case applied
    case rolledBack = "rolled_back"
    case resetToBundled = "reset_to_bundled"
}

struct ImprovementConfigurationCheckRecord: Codable, Equatable, Sendable {
    let at: Date
    let result: ImprovementConfigurationCheckResult
    let rejection: ImprovementConfigurationRejection?
}

struct ImprovementConfigurationLabels: Equatable, Sendable {
    let configuration: String
    let parser: String
    let model: String
    let rollback: String
    let lastCheck: String

    static let modelLabel = "None (presentation-only configuration)"
}

/// Persisted, versioned improvement configuration with one level of history.
///
/// Stored in its own file (`Application Support/ClinicCaseManager/improvement-config-v1.json`).
/// This type never opens, reads, writes or deletes the improvement events file.
final class ImprovementConfigurationStore: @unchecked Sendable {
    static let fileName = "improvement-config-v1.json"

    /// Never fails: if Application Support cannot be resolved, an in-memory store holding the
    /// bundled default is used and every mutation reports `.persistenceFailed`.
    static let shared: ImprovementConfigurationStore = {
        (try? ImprovementConfigurationStore()) ?? ImprovementConfigurationStore(unavailableStorage: ())
    }()

    /// Total: always returns a version token, so event recording is never blocked by this store.
    static func activeEventConfigurationVersion() -> ImprovementVersionToken {
        shared.eventConfigurationVersion
    }

    private let fileURL: URL?
    private let lock = NSLock()
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder
    private var state: PersistedState
    /// True when the file exists but could not be read (for example, before first unlock).
    /// While set, the store retries loading and refuses to overwrite the file.
    private var pendingReload = false
    private var recoveredFromUnreadableFile = false

    init(fileURL: URL? = nil) throws {
        let resolvedURL = try fileURL ?? Self.defaultFileURL()
        self.fileURL = resolvedURL
        encoder = ImprovementEventOutbox.wireEncoder()
        decoder = ImprovementEventOutbox.wireDecoder()
        state = .initial
        adoptLocked(Self.load(from: resolvedURL, decoder: decoder))
    }

    private init(unavailableStorage _: Void) {
        fileURL = nil
        encoder = ImprovementEventOutbox.wireEncoder()
        decoder = ImprovementEventOutbox.wireDecoder()
        state = .initial
    }

    // MARK: Reads

    var active: ImprovementConfigurationSnapshot {
        withLock { $0.active }
    }

    var previous: ImprovementConfigurationSnapshot? {
        withLock { $0.previous }
    }

    var appliedAt: Date? {
        withLock { $0.appliedAt }
    }

    var lastCheck: ImprovementConfigurationCheckRecord? {
        withLock { $0.lastCheck }
    }

    var lastTransition: ImprovementConfigurationTransition? {
        withLock { $0.lastTransition }
    }

    var didRecoverFromUnreadableFile: Bool {
        lock.lock()
        defer { lock.unlock() }
        return recoveredFromUnreadableFile
    }

    var eventConfigurationVersion: ImprovementVersionToken {
        withLock { $0.active.configVersion }
    }

    func labels() -> ImprovementConfigurationLabels {
        withLock { Self.labels(for: $0) }
    }

    // MARK: Mutations

    /// Validates, then applies under one lock. A rejection is recorded as the last check (best
    /// effort: persisted when possible, otherwise kept in memory) while the active configuration,
    /// history, `appliedAt` and transition are left untouched.
    ///
    /// - Parameter honoringDeviceRollback: when true (server checks), a version the user rolled
    ///   back or reset away from on this device is not re-applied; `.keptRolledBack` is returned.
    @discardableResult
    func apply(
        remote: ImprovementRemoteConfigV1,
        now: Date = Date(),
        honoringDeviceRollback: Bool = false
    ) -> ImprovementConfigurationApplyResult {
        let validation = ImprovementConfigurationValidator.validate(remote)
        lock.lock()
        defer { lock.unlock() }
        reloadIfPendingLocked()
        switch validation {
        case let .failure(rejection):
            recordRejectionLocked(rejection, now: now)
            return .rejected(rejection)
        case let .success(snapshot):
            return applyLocked(validated: snapshot, now: now, honoringDeviceRollback: honoringDeviceRollback)
        }
    }

    @discardableResult
    func rollbackToPrevious(now: Date = Date()) -> ImprovementConfigurationRollbackResult {
        lock.lock()
        defer { lock.unlock() }
        reloadIfPendingLocked()
        guard let previous = state.previous else { return .noPrevious }
        var next = state
        next.active = previous
        next.previous = state.active
        next.appliedAt = now
        next.lastTransition = .rolledBack
        next.rolledBackFromVersion = state.active.configVersion
        return commitLocked(next) ? .rolledBack : .persistenceFailed
    }

    @discardableResult
    func resetToBundledDefault(now: Date = Date()) -> ImprovementConfigurationRollbackResult {
        lock.lock()
        defer { lock.unlock() }
        reloadIfPendingLocked()
        guard state.active != .bundledDefault else { return .alreadyBundledDefault }
        var next = state
        next.active = .bundledDefault
        next.previous = state.active
        next.appliedAt = now
        next.lastTransition = .resetToBundled
        next.rolledBackFromVersion = state.active.configVersion
        return commitLocked(next) ? .rolledBack : .persistenceFailed
    }

    /// Best effort: the check result is kept in memory even if it cannot be persisted.
    @discardableResult
    func recordCheck(
        _ result: ImprovementConfigurationCheckResult,
        rejection: ImprovementConfigurationRejection? = nil,
        now: Date = Date()
    ) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        reloadIfPendingLocked()
        return recordCheckLocked(result, rejection: rejection, now: now)
    }

    // MARK: Private

    /// Changes only `lastCheck`; active, previous, appliedAt and transition are never touched.
    @discardableResult
    private func recordCheckLocked(
        _ result: ImprovementConfigurationCheckResult,
        rejection: ImprovementConfigurationRejection?,
        now: Date
    ) -> Bool {
        var next = state
        next.lastCheck = ImprovementConfigurationCheckRecord(at: now, result: result, rejection: rejection)
        if commitLocked(next) { return true }
        state.lastCheck = next.lastCheck
        return false
    }

    private func recordRejectionLocked(_ rejection: ImprovementConfigurationRejection, now: Date) {
        recordCheckLocked(.rejected, rejection: rejection, now: now)
    }

    private func applyLocked(
        validated snapshot: ImprovementConfigurationSnapshot,
        now: Date,
        honoringDeviceRollback: Bool
    ) -> ImprovementConfigurationApplyResult {
        // Same active version is a no-op, whatever release identity or content accompanies it.
        if snapshot.configVersion == state.active.configVersion { return .unchanged }
        // Returning to the previous version is allowed only with the same five presentation
        // fields; a different source or release identity for that version is fine.
        if let previous = state.previous,
           previous.configVersion == snapshot.configVersion,
           !previous.hasSamePresentation(as: snapshot) {
            recordRejectionLocked(.versionReusedWithDifferentContent, now: now)
            return .rejected(.versionReusedWithDifferentContent)
        }
        if honoringDeviceRollback,
           let transition = state.lastTransition,
           transition == .rolledBack || transition == .resetToBundled,
           state.rolledBackFromVersion == snapshot.configVersion {
            return .keptRolledBack
        }
        var next = state
        next.previous = state.active
        next.active = snapshot
        next.appliedAt = now
        next.lastTransition = .applied
        next.rolledBackFromVersion = nil
        return commitLocked(next) ? .applied : .persistenceFailed
    }

    private func withLock<T>(_ body: (PersistedState) -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        reloadIfPendingLocked()
        return body(state)
    }

    /// Persists first and only then swaps in-memory state, so a failed write keeps the old state.
    private func commitLocked(_ next: PersistedState) -> Bool {
        guard !pendingReload else { return false }
        do {
            try persistLocked(next)
            state = next
            return true
        } catch {
            return false
        }
    }

    private func reloadIfPendingLocked() {
        guard pendingReload, let fileURL else { return }
        adoptLocked(Self.load(from: fileURL, decoder: decoder))
    }

    private func adoptLocked(_ outcome: LoadOutcome) {
        switch outcome {
        case .missing:
            state = .initial
            pendingReload = false
        case let .loaded(loaded):
            state = loaded
            pendingReload = false
        case .readFailed:
            // Keep the current in-memory state (initially `.initial`, plus any best-effort
            // last-check record) so repeated failed reads do not erase it. Writes stay refused
            // while `pendingReload` is set.
            pendingReload = true
        case .invalid:
            // Leave the unreadable file in place; the next successful persist replaces it.
            state = .initial
            pendingReload = false
            recoveredFromUnreadableFile = true
        }
    }

    private func persistLocked(_ next: PersistedState) throws {
        guard let fileURL else { throw CocoaError(.fileWriteUnknown) }
        let directoryURL = fileURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directoryURL, withIntermediateDirectories: true)
        #if os(iOS)
        try FileManager.default.setAttributes(
            [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication],
            ofItemAtPath: directoryURL.path
        )
        #endif
        let data = try encoder.encode(next)
        let temporaryURL = directoryURL.appendingPathComponent(".\(fileURL.lastPathComponent).\(UUID().uuidString).tmp")
        #if os(iOS)
        try data.write(to: temporaryURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: temporaryURL, options: [.atomic])
        #endif
        do {
            if FileManager.default.fileExists(atPath: fileURL.path) {
                _ = try FileManager.default.replaceItemAt(fileURL, withItemAt: temporaryURL)
            } else {
                try FileManager.default.moveItem(at: temporaryURL, to: fileURL)
            }
        } catch {
            try? FileManager.default.removeItem(at: temporaryURL)
            throw error
        }
    }

    private enum LoadOutcome {
        case missing
        case loaded(PersistedState)
        case readFailed
        case invalid
    }

    private static func load(from fileURL: URL, decoder: JSONDecoder) -> LoadOutcome {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return .missing }
        let data: Data
        do {
            data = try Data(contentsOf: fileURL)
        } catch {
            return .readFailed
        }
        guard var loaded = try? decoder.decode(PersistedState.self, from: data),
              loaded.schemaVersion == PersistedState.currentSchemaVersion,
              loaded.active.isInternallyValid else {
            return .invalid
        }
        if let previous = loaded.previous, !previous.isInternallyValid {
            loaded.previous = nil
        }
        return .loaded(loaded)
    }

    private static func defaultFileURL() throws -> URL {
        guard let applicationSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            throw CocoaError(.fileNoSuchFile)
        }
        return applicationSupport
            .appendingPathComponent("ClinicCaseManager", isDirectory: true)
            .appendingPathComponent(fileName)
    }

    private static func labels(for state: PersistedState) -> ImprovementConfigurationLabels {
        let active = state.active
        let rollback: String
        switch state.lastTransition {
        case .rolledBack?:
            if let from = state.rolledBackFromVersion {
                rollback = "Rolled back to \(active.configVersion.rawValue) from \(from.rawValue)"
            } else {
                rollback = defaultRollbackLabel(previous: state.previous)
            }
        case .resetToBundled? where active.source == .bundled:
            if let previous = state.previous {
                rollback = "Using bundled default (previous: \(previous.configVersion.rawValue) available)"
            } else {
                rollback = "Using bundled default"
            }
        default:
            rollback = defaultRollbackLabel(previous: state.previous)
        }

        let lastCheck: String
        if let record = state.lastCheck {
            if record.result == .rejected, let rejection = record.rejection {
                lastCheck = "\(record.result.label): \(rejection.userDescription)"
            } else {
                lastCheck = record.result.label
            }
        } else {
            lastCheck = "Never checked"
        }

        return ImprovementConfigurationLabels(
            configuration: "\(active.configVersion.rawValue) (\(active.sourceLabel))",
            parser: ImprovementParserVersion.current,
            model: ImprovementConfigurationLabels.modelLabel,
            rollback: rollback,
            lastCheck: lastCheck
        )
    }

    private static func defaultRollbackLabel(previous: ImprovementConfigurationSnapshot?) -> String {
        guard let previous else { return "No previous configuration" }
        return "Previous: \(previous.configVersion.rawValue) available"
    }

    /// On-disk shape of `improvement-config-v1.json`. Every key except `schemaVersion` and
    /// `active` is optional on decode; non-critical history fields are decoded leniently so a
    /// future build's unknown values degrade to "absent" instead of discarding the active config.
    private struct PersistedState: Codable, Equatable {
        static let currentSchemaVersion = "ccm.improvementConfigurationState.v1"

        var schemaVersion: String
        var active: ImprovementConfigurationSnapshot
        var previous: ImprovementConfigurationSnapshot?
        var appliedAt: Date?
        var lastTransition: ImprovementConfigurationTransition?
        var rolledBackFromVersion: ImprovementVersionToken?
        var lastCheck: ImprovementConfigurationCheckRecord?

        static let initial = PersistedState(
            schemaVersion: currentSchemaVersion,
            active: .bundledDefault,
            previous: nil,
            appliedAt: nil,
            lastTransition: nil,
            rolledBackFromVersion: nil,
            lastCheck: nil
        )

        private enum CodingKeys: String, CodingKey {
            case schemaVersion, active, previous, appliedAt, lastTransition, rolledBackFromVersion, lastCheck
        }

        init(
            schemaVersion: String,
            active: ImprovementConfigurationSnapshot,
            previous: ImprovementConfigurationSnapshot?,
            appliedAt: Date?,
            lastTransition: ImprovementConfigurationTransition?,
            rolledBackFromVersion: ImprovementVersionToken?,
            lastCheck: ImprovementConfigurationCheckRecord?
        ) {
            self.schemaVersion = schemaVersion
            self.active = active
            self.previous = previous
            self.appliedAt = appliedAt
            self.lastTransition = lastTransition
            self.rolledBackFromVersion = rolledBackFromVersion
            self.lastCheck = lastCheck
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            schemaVersion = try container.decode(String.self, forKey: .schemaVersion)
            active = try container.decode(ImprovementConfigurationSnapshot.self, forKey: .active)
            previous = (try? container.decodeIfPresent(ImprovementConfigurationSnapshot.self, forKey: .previous)) ?? nil
            appliedAt = (try? container.decodeIfPresent(Date.self, forKey: .appliedAt)) ?? nil
            lastTransition = (try? container.decodeIfPresent(ImprovementConfigurationTransition.self, forKey: .lastTransition)) ?? nil
            rolledBackFromVersion = (try? container.decodeIfPresent(ImprovementVersionToken.self, forKey: .rolledBackFromVersion)) ?? nil
            lastCheck = (try? container.decodeIfPresent(ImprovementConfigurationCheckRecord.self, forKey: .lastCheck)) ?? nil
        }
    }
}
