import SwiftUI

/// Observable wrapper around `ImprovementConfigurationStore` for SwiftUI.
///
/// `effective` reads `store.sessionEffective` on every access. That is fixed at launch, so a
/// configuration applied or rolled back mid-session never changes the visible app until the next
/// launch, and the launch tab and the event stamp come from the same session-effective
/// configuration; because it is not cached here, a later read also sees an identity reset to the
/// bundled default.
final class ImprovementConfigurationModel: ObservableObject {
    static let shared = ImprovementConfigurationModel()

    /// The configuration the app is using for this session (`store.sessionEffective`). Not
    /// published: reading it does not trigger view updates.
    var effective: ImprovementConfigurationSnapshot { store.sessionEffective }

    @Published private(set) var stored: ImprovementConfigurationSnapshot
    @Published private(set) var previous: ImprovementConfigurationSnapshot?
    @Published private(set) var labels: ImprovementConfigurationLabels
    @Published private(set) var isChecking = false
    @Published var message: String?
    @Published var messageIsFailure = false

    private let store: ImprovementConfigurationStore
    private let makeService: () -> ImprovementConfigurationService

    init(
        store: ImprovementConfigurationStore = .shared,
        makeService: (() -> ImprovementConfigurationService)? = nil
    ) {
        self.store = store
        if let makeService {
            self.makeService = makeService
        } else {
            self.makeService = { ImprovementConfigurationService.live(store: store) }
        }
        stored = store.active
        previous = store.previous
        labels = store.labels()
    }

    static let identityUnavailableMessage = "Couldn't confirm the Web Sync account on this device right now. Current configuration kept. Try again after unlocking your iPhone."

    var canRollBack: Bool { previous != nil }
    var isBundledDefaultActive: Bool { stored == .bundledDefault }

    @MainActor
    func reload() {
        stored = store.active
        previous = store.previous
        labels = store.labels()
    }

    @MainActor
    func check() async {
        guard !isChecking else { return }
        isChecking = true
        message = "Checking the server for an approved configuration."
        messageIsFailure = false
        let outcome = await makeService().refresh()
        message = outcome.message
        messageIsFailure = outcome.isFailure
        isChecking = false
        reload()
    }

    @MainActor
    func rollback() {
        let target = previous?.configVersion.rawValue
        switch store.rollbackToPrevious() {
        case .rolledBack:
            message = "Rolled back to \(target ?? "the previous configuration"). Changes take effect the next time the app launches."
            messageIsFailure = false
        case .noPrevious:
            message = "No previous configuration is available on this device."
            messageIsFailure = true
        case .alreadyBundledDefault:
            message = "The bundled default is already active."
            messageIsFailure = false
        case .persistenceFailed:
            message = "The rollback could not be saved on this device. Current configuration kept."
            messageIsFailure = true
        case .identityUnavailable:
            message = Self.identityUnavailableMessage
            messageIsFailure = true
        }
        reload()
    }

    @MainActor
    func useBundledDefault() {
        switch store.resetToBundledDefault() {
        case .rolledBack:
            message = "Using the bundled default \(ImprovementConfigurationSnapshot.bundledVersion). Changes take effect the next time the app launches."
            messageIsFailure = false
        case .alreadyBundledDefault:
            message = "The bundled default is already active."
            messageIsFailure = false
        case .noPrevious:
            message = nil
            messageIsFailure = false
        case .persistenceFailed:
            message = "The change could not be saved on this device. Current configuration kept."
            messageIsFailure = true
        case .identityUnavailable:
            message = Self.identityUnavailableMessage
            messageIsFailure = true
        }
        reload()
    }
}
