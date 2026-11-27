import Foundation

protocol ImprovementEventRecording: AnyObject {
    @discardableResult
    func record(_ event: ImprovementEventEnvelopeV1) -> Bool
}

extension ImprovementEventOutbox: ImprovementEventRecording {}

struct AIImportHumanDecisionV1: Equatable, Sendable {
    let fieldKey: ImprovementFieldKeyV1?
    let eventType: ImprovementEventTypeV1
    let disposition: ImprovementDispositionV1
    let confidenceBand: ImprovementConfidenceBandV1
}

enum AIImportHumanDecisionClassifier {
    static func classify(
        suggestedValues: [AIExtractionField: String],
        currentValues: [AIExtractionField: String],
        metadata: [AIExtractionField: AIExtractionFieldMetadata]
    ) -> [AIImportHumanDecisionV1] {
        suggestedValues.keys
            .sorted { $0.rawValue < $1.rawValue }
            .compactMap { field in
                guard metadata[field]?.source == .ai,
                      let suggested = normalized(suggestedValues[field]) else {
                    return nil
                }

                let current = normalized(currentValues[field])
                let decision: (ImprovementEventTypeV1, ImprovementDispositionV1)
                if current == nil {
                    decision = (.aiSuggestionRejected, .rejected)
                } else if current == suggested {
                    decision = (.aiSuggestionAccepted, .confirmed)
                } else {
                    decision = (.fieldCorrected, .corrected)
                }

                return AIImportHumanDecisionV1(
                    fieldKey: field.improvementFieldKey,
                    eventType: decision.0,
                    disposition: decision.1,
                    confidenceBand: confidenceBand(for: metadata[field]?.confidence)
                )
            }
    }

    private static func normalized(_ value: String?) -> String? {
        let trimmed = (value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func confidenceBand(for confidence: Double?) -> ImprovementConfidenceBandV1 {
        guard let confidence, confidence.isFinite else { return .notProvided }
        if confidence < 0.65 { return .low }
        if confidence < 0.85 { return .medium }
        return .high
    }
}

enum ImprovementInstrumentationService {
    /// Bundled fallback; events are stamped with the session-effective configuration version (the
    /// configuration the app is running this session, not one applied or rolled back since, which
    /// takes effect at the next launch) read from the injected `ImprovementConfigurationStore`
    /// (default `.shared`) at record time. That read is total (falls back to this value), so
    /// recording is never blocked by the store.
    static let configurationVersion = ImprovementConfigurationSnapshot.bundledVersion

    static func recordAIHumanDecisions(
        _ decisions: [AIImportHumanDecisionV1],
        workflowRunId: UUID = UUID(),
        occurredAt: Date = Date(),
        configurationStore: ImprovementConfigurationStore = .shared,
        recorder: any ImprovementEventRecording = ImprovementEventOutbox.shared
    ) {
        let configurationVersion = configurationStore.eventConfigurationVersion
        for decision in decisions {
            let outcome: ImprovementOutcomeCodeV1 = decision.eventType == .aiSuggestionAccepted
                ? .success
                : .humanOverride
            guard let event = makeEvent(
                workflowRunId: workflowRunId,
                occurredAt: occurredAt,
                configurationVersion: configurationVersion,
                workflow: .caseImport,
                stage: .humanCheck,
                eventType: decision.eventType,
                fieldKey: decision.fieldKey,
                disposition: decision.disposition,
                confidenceBand: decision.confidenceBand,
                outcomeCode: outcome,
                durationBucket: .notMeasured
            ) else { continue }
            recorder.record(event)
        }
    }

    static func recordSyncSuccess(
        conflictCount: Int,
        duration: TimeInterval,
        workflowRunId: UUID = UUID(),
        occurredAt: Date = Date(),
        configurationStore: ImprovementConfigurationStore = .shared,
        recorder: any ImprovementEventRecording = ImprovementEventOutbox.shared
    ) {
        let configurationVersion = configurationStore.eventConfigurationVersion
        if let event = makeEvent(
            workflowRunId: workflowRunId,
            occurredAt: occurredAt,
            configurationVersion: configurationVersion,
            workflow: .sync,
            stage: .transport,
            eventType: .syncSucceeded,
            outcomeCode: .success,
            durationBucket: durationBucket(for: duration)
        ) {
            recorder.record(event)
        }

        guard conflictCount > 0,
              let conflictEvent = makeEvent(
                workflowRunId: workflowRunId,
                occurredAt: occurredAt,
                configurationVersion: configurationVersion,
                workflow: .sync,
                stage: .transport,
                eventType: .syncConflict,
                outcomeCode: .partial,
                errorCode: .conflict,
                count: min(conflictCount, 1_000),
                durationBucket: durationBucket(for: duration)
              ) else { return }
        recorder.record(conflictEvent)
    }

    static func recordSyncFailure(
        _ error: Error,
        duration: TimeInterval,
        workflowRunId: UUID = UUID(),
        occurredAt: Date = Date(),
        configurationStore: ImprovementConfigurationStore = .shared,
        recorder: any ImprovementEventRecording = ImprovementEventOutbox.shared
    ) {
        let configurationVersion = configurationStore.eventConfigurationVersion
        guard let event = makeEvent(
            workflowRunId: workflowRunId,
            occurredAt: occurredAt,
            configurationVersion: configurationVersion,
            workflow: .sync,
            stage: .transport,
            eventType: .syncFailed,
            outcomeCode: .retryableFailure,
            errorCode: syncErrorCode(for: error),
            durationBucket: durationBucket(for: duration)
        ) else { return }
        recorder.record(event)
    }

    static func recordCaseStatusChange(
        isRework: Bool,
        workflowRunId: UUID = UUID(),
        occurredAt: Date = Date(),
        configurationStore: ImprovementConfigurationStore = .shared,
        recorder: any ImprovementEventRecording = ImprovementEventOutbox.shared
    ) {
        let configurationVersion = configurationStore.eventConfigurationVersion
        if let event = makeEvent(
            workflowRunId: workflowRunId,
            occurredAt: occurredAt,
            configurationVersion: configurationVersion,
            workflow: .caseManagement,
            stage: .persistence,
            eventType: .caseStatusChanged,
            outcomeCode: .success,
            durationBucket: .notMeasured
        ) {
            recorder.record(event)
        }
        guard isRework,
              let reworkEvent = makeEvent(
                workflowRunId: workflowRunId,
                occurredAt: occurredAt,
                configurationVersion: configurationVersion,
                workflow: .caseManagement,
                stage: .persistence,
                eventType: .caseReworkRecorded,
                outcomeCode: .rework,
                durationBucket: .notMeasured
              ) else { return }
        recorder.record(reworkEvent)
    }

    static func recordLabTaskAction(
        _ eventType: ImprovementEventTypeV1,
        workflowRunId: UUID = UUID(),
        occurredAt: Date = Date(),
        configurationStore: ImprovementConfigurationStore = .shared,
        recorder: any ImprovementEventRecording = ImprovementEventOutbox.shared
    ) {
        let configurationVersion = configurationStore.eventConfigurationVersion
        guard eventType == .labTaskStarted || eventType == .labTaskCompleted,
              let event = makeEvent(
                workflowRunId: workflowRunId,
                occurredAt: occurredAt,
                configurationVersion: configurationVersion,
                workflow: .labWork,
                stage: .persistence,
                eventType: eventType,
                outcomeCode: .success,
                durationBucket: .notMeasured
              ) else { return }
        recorder.record(event)
    }

    static func durationBucket(for duration: TimeInterval) -> ImprovementDurationBucketV1 {
        guard duration.isFinite, duration >= 0 else { return .notMeasured }
        switch duration {
        case ..<1: return .under1s
        case ..<5: return .from1sTo5s
        case ..<15: return .from5sTo15s
        case ..<30: return .from15sTo30s
        case ..<60: return .from30sTo60s
        default: return .over60s
        }
    }

    static func syncErrorCode(for error: Error) -> ImprovementErrorCodeV1 {
        guard let syncError = error as? WebCDLSyncError else { return .unknown }
        switch syncError {
        case .missingAuthToken, .unauthorized:
            return .authentication
        case .insufficientRole:
            return .authorization
        case .conflict, .cursorReset:
            return .conflict
        case .networkUnavailable:
            return .network
        case .invalidResponse:
            return .malformedResponse
        case .rateLimited, .serverUnavailable, .syncDisabled:
            return .providerUnavailable
        case .invalidBackendURL, .payloadTooLarge:
            return .validation
        }
    }

    private static func makeEvent(
        workflowRunId: UUID,
        occurredAt: Date,
        configurationVersion: ImprovementVersionToken,
        workflow: ImprovementWorkflowV1,
        stage: ImprovementStageV1,
        eventType: ImprovementEventTypeV1,
        fieldKey: ImprovementFieldKeyV1? = nil,
        disposition: ImprovementDispositionV1? = nil,
        confidenceBand: ImprovementConfidenceBandV1? = nil,
        outcomeCode: ImprovementOutcomeCodeV1,
        errorCode: ImprovementErrorCodeV1? = nil,
        count: Int? = nil,
        durationBucket: ImprovementDurationBucketV1
    ) -> ImprovementEventEnvelopeV1? {
        guard let appVersion = versionToken(for: "CFBundleShortVersionString"),
              let buildVersion = versionToken(for: "CFBundleVersion") else {
            return nil
        }
        return try? ImprovementEventEnvelopeV1(
            workflowRunId: workflowRunId,
            occurredAt: occurredAt,
            appSurface: .iphone,
            workflow: workflow,
            stage: stage,
            eventType: eventType,
            appVersion: appVersion,
            buildVersion: buildVersion,
            configurationVersion: configurationVersion,
            fieldKey: fieldKey,
            disposition: disposition,
            confidenceBand: confidenceBand,
            outcomeCode: outcomeCode,
            errorCode: errorCode,
            count: count,
            durationBucket: durationBucket
        )
    }

    private static func versionToken(for key: String) -> ImprovementVersionToken? {
        let value = (Bundle.main.object(forInfoDictionaryKey: key) as? String) ?? "unknown"
        return try? ImprovementVersionToken(value)
    }
}

private extension AIExtractionField {
    var improvementFieldKey: ImprovementFieldKeyV1? {
        switch self {
        case .patientID: return .patientIdentifier
        case .doctor: return .provider
        case .caseType: return .caseType
        case .tooth: return .tooth
        case .shade: return .shade
        case .product: return nil
        }
    }
}
