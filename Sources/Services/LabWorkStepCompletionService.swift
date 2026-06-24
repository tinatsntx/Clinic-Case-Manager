import Foundation

struct LabWorkStepCompletionResult: Equatable {
    let completedStepKey: String
    let remainingStepKeys: [String]
    let completedWholeCase: Bool
}

enum LabWorkStepCompletionService {
    static func completeStep(
        _ taskKey: String,
        for row: LabWorkLog,
        actorName: String?,
        timestamp: Date = .now,
        pauseWhenRemaining: Bool
    ) -> LabWorkStepCompletionResult? {
        let normalizedTaskKey = taskKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedTaskKey.isEmpty,
              row.workflowTaskStepKeys.contains(normalizedTaskKey) else {
            return nil
        }

        if row.activeTaskStepKeyForTiming != normalizedTaskKey {
            row.startTaskStep(normalizedTaskKey, actorName: actorName, timestamp: timestamp)
        }
        row.completeTaskStep(normalizedTaskKey, actorName: actorName, timestamp: timestamp)

        let remainingStepKeys = row.incompleteTaskStepKeys
        let completedWholeCase = remainingStepKeys.isEmpty
        if completedWholeCase {
            row.updateStatus(.completed, actorName: actorName, timestamp: timestamp)
        } else if pauseWhenRemaining {
            row.updateStatus(.onHold, actorName: actorName, timestamp: timestamp)
        }

        return LabWorkStepCompletionResult(
            completedStepKey: normalizedTaskKey,
            remainingStepKeys: remainingStepKeys,
            completedWholeCase: completedWholeCase
        )
    }
}
