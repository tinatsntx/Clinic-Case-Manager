import Combine
import Foundation
import UIKit

/// Process-wide owner of the manual multi-batch improvement upload so leaving and re-entering the settings
/// screen cannot start a second concurrent run. Holds no upload logic; see `ImprovementEventUploadService.uploadAll`.
@MainActor
final class ImprovementUploadRunner: ObservableObject {
    static let shared = ImprovementUploadRunner()

    @Published private(set) var isUploading = false
    @Published private(set) var progress: ImprovementUploadProgress?
    @Published private(set) var lastOutcome: ImprovementUploadRunOutcome?
    @Published private(set) var lastRun: ImprovementUploadLastRun? = ImprovementUploadLastRun.load()

    private var task: Task<Void, Never>?
    private var backgroundTaskID: UIBackgroundTaskIdentifier = .invalid

    func start(service: ImprovementEventUploadService = .live()) {
        guard !isUploading else { return }
        isUploading = true
        progress = nil
        lastOutcome = nil

        // Ask for extra time if the app is backgrounded mid-run. On expiry the run is cancelled; an in-flight
        // batch stays reserved on disk and is re-sent next time, so nothing is lost.
        // UIKit calls the expiration handler on the main thread.
        backgroundTaskID = UIApplication.shared.beginBackgroundTask(withName: "ImprovementEventUpload") {
            MainActor.assumeIsolated {
                ImprovementUploadRunner.shared.handleBackgroundExpiration()
            }
        }

        task = Task { @MainActor in
            let outcome = await service.uploadAll { progress in
                await ImprovementUploadRunner.shared.publish(progress)
            }
            ImprovementUploadRunner.shared.finish(outcome)
        }
    }

    func cancel() {
        task?.cancel()
    }

    private func publish(_ progress: ImprovementUploadProgress) {
        self.progress = progress
    }

    private func handleBackgroundExpiration() {
        task?.cancel()
        endBackgroundTask()
    }

    private func finish(_ outcome: ImprovementUploadRunOutcome) {
        let summary = ImprovementUploadLastRun(outcome: outcome)
        summary.save()
        lastRun = summary
        lastOutcome = outcome
        isUploading = false
        task = nil
        endBackgroundTask()
    }

    private func endBackgroundTask() {
        guard backgroundTaskID != .invalid else { return }
        UIApplication.shared.endBackgroundTask(backgroundTaskID)
        backgroundTaskID = .invalid
    }
}
