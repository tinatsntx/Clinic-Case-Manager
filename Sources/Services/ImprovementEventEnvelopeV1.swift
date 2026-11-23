import Foundation

enum ImprovementEventValidationError: Error, Equatable {
    case invalidVersion
    case invalidSchemaVersion
    case invalidCount
    case invalidEventCombination
    case invalidWorkflowRunID
}

struct ImprovementVersionToken: Codable, Equatable, Hashable, Sendable {
    let rawValue: String

    init(_ rawValue: String) throws {
        let firstAllowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._:-")
        guard let first = rawValue.unicodeScalars.first,
              firstAllowed.contains(first),
              rawValue.count <= 64,
              rawValue.unicodeScalars.allSatisfy({ allowed.contains($0) }) else {
            throw ImprovementEventValidationError.invalidVersion
        }
        self.rawValue = rawValue
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        try self.init(try container.decode(String.self))
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(rawValue)
    }
}

enum ImprovementAppSurfaceV1: String, Codable, Sendable { case iphone }
enum ImprovementWorkflowV1: String, Codable, Sendable {
    case caseImport = "case_import"
    case caseManagement = "case_management"
    case labWork = "lab_work"
    case sync
}
enum ImprovementStageV1: String, Codable, Sendable {
    case parse
    case aiReview = "ai_review"
    case humanCheck = "human_check"
    case persistence
    case transport
    // Additive (workflow lifecycle). Never rename: queued events decode by raw value.
    case capture
}
enum ImprovementEventTypeV1: String, Codable, Sendable {
    case parserMissedField = "parser_missed_field"
    case aiRequested = "ai_requested"
    case aiSucceeded = "ai_succeeded"
    case aiFailed = "ai_failed"
    case aiSuggestionAccepted = "ai_suggestion_accepted"
    case aiSuggestionRejected = "ai_suggestion_rejected"
    case fieldCorrected = "field_corrected"
    case caseStatusChanged = "case_status_changed"
    case caseReworkRecorded = "case_rework_recorded"
    case labTaskStarted = "lab_task_started"
    case labTaskCompleted = "lab_task_completed"
    case syncSucceeded = "sync_succeeded"
    case syncFailed = "sync_failed"
    case syncConflict = "sync_conflict"
    // Additive workflow lifecycle events; raw values match the server contract exactly.
    case workflowStarted = "workflow_started"
    case workflowCompleted = "workflow_completed"
    case workflowAbandoned = "workflow_abandoned"
}
enum ImprovementFieldKeyV1: String, Codable, Sendable {
    case patientIdentifier = "patient_identifier"
    case provider
    case caseType = "case_type"
    case tooth
    case shade
    case requestedReturnDate = "requested_return_date"
    case upperArch = "upper_arch"
    case lowerArch = "lower_arch"
    case biteRegistration = "bite_registration"
    case prescription
}
enum ImprovementDispositionV1: String, Codable, Sendable {
    case confirmed, corrected, missing, unclear, rejected
    case notApplicable = "not_applicable"
}
enum ImprovementConfidenceBandV1: String, Codable, Sendable {
    case low, medium, high
    case notProvided = "not_provided"
}
enum ImprovementOutcomeCodeV1: String, Codable, Sendable {
    case success, partial, rework
    case retryableFailure = "retryable_failure"
    case terminalFailure = "terminal_failure"
    case humanOverride = "human_override"
    case notMeasured = "not_measured"
}
enum ImprovementErrorCodeV1: String, Codable, Sendable {
    case none, timeout, network, authentication, authorization, validation, conflict, storage, unknown
    case providerUnavailable = "provider_unavailable"
    case malformedResponse = "malformed_response"
}
enum ImprovementDurationBucketV1: String, Codable, Sendable {
    case under1s = "under_1s"
    case from1sTo5s = "1s_to_5s"
    case from5sTo15s = "5s_to_15s"
    case from15sTo30s = "15s_to_30s"
    case from30sTo60s = "30s_to_60s"
    case over60s = "over_60s"
    case notMeasured = "not_measured"
}

struct ImprovementEventEnvelopeV1: Codable, Equatable, Identifiable, Sendable {
    static let schemaVersion = "ccm.improvementEvent.v1"

    let schemaVersion: String
    let eventId: UUID
    let workflowRunId: UUID
    let occurredAt: Date
    let appSurface: ImprovementAppSurfaceV1
    let workflow: ImprovementWorkflowV1
    let stage: ImprovementStageV1
    let eventType: ImprovementEventTypeV1
    let appVersion: ImprovementVersionToken
    let buildVersion: ImprovementVersionToken
    let configurationVersion: ImprovementVersionToken
    let fieldKey: ImprovementFieldKeyV1?
    let disposition: ImprovementDispositionV1?
    let confidenceBand: ImprovementConfidenceBandV1?
    let outcomeCode: ImprovementOutcomeCodeV1?
    let errorCode: ImprovementErrorCodeV1?
    let count: Int?
    let durationBucket: ImprovementDurationBucketV1?
    let promptVersion: ImprovementVersionToken?
    let parserVersion: ImprovementVersionToken?
    let modelLabel: ImprovementVersionToken?
    let evaluatorVersion: ImprovementVersionToken?

    var id: UUID { eventId }

    private enum CodingKeys: String, CodingKey {
        case schemaVersion, eventId, workflowRunId, occurredAt, appSurface, workflow, stage, eventType
        case appVersion, buildVersion, configurationVersion, fieldKey, disposition, confidenceBand
        case outcomeCode, errorCode, count, durationBucket, promptVersion, parserVersion, modelLabel, evaluatorVersion
    }

    init(
        eventId: UUID = UUID(),
        workflowRunId: UUID = UUID(),
        occurredAt: Date = Date(),
        appSurface: ImprovementAppSurfaceV1,
        workflow: ImprovementWorkflowV1,
        stage: ImprovementStageV1,
        eventType: ImprovementEventTypeV1,
        appVersion: ImprovementVersionToken,
        buildVersion: ImprovementVersionToken,
        configurationVersion: ImprovementVersionToken,
        fieldKey: ImprovementFieldKeyV1? = nil,
        disposition: ImprovementDispositionV1? = nil,
        confidenceBand: ImprovementConfidenceBandV1? = nil,
        outcomeCode: ImprovementOutcomeCodeV1? = nil,
        errorCode: ImprovementErrorCodeV1? = nil,
        count: Int? = nil,
        durationBucket: ImprovementDurationBucketV1? = nil,
        promptVersion: ImprovementVersionToken? = nil,
        parserVersion: ImprovementVersionToken? = nil,
        modelLabel: ImprovementVersionToken? = nil,
        evaluatorVersion: ImprovementVersionToken? = nil,
        schemaVersion: String = ImprovementEventEnvelopeV1.schemaVersion
    ) throws {
        guard schemaVersion == Self.schemaVersion else { throw ImprovementEventValidationError.invalidSchemaVersion }
        guard workflowRunId.uuidString != "00000000-0000-0000-0000-000000000000" else { throw ImprovementEventValidationError.invalidWorkflowRunID }
        guard count.map({ (1...1_000).contains($0) }) ?? true else { throw ImprovementEventValidationError.invalidCount }
        guard appSurface == .iphone,
              Self.valid(workflow: workflow, stage: stage, eventType: eventType),
              Self.validLifecycleFields(
                  eventType: eventType,
                  fieldKey: fieldKey,
                  disposition: disposition,
                  confidenceBand: confidenceBand,
                  outcomeCode: outcomeCode,
                  errorCode: errorCode,
                  count: count,
                  durationBucket: durationBucket,
                  promptVersion: promptVersion,
                  parserVersion: parserVersion,
                  modelLabel: modelLabel,
                  evaluatorVersion: evaluatorVersion
              ) else {
            throw ImprovementEventValidationError.invalidEventCombination
        }

        self.schemaVersion = schemaVersion
        self.eventId = eventId
        self.workflowRunId = workflowRunId
        self.occurredAt = Date(timeIntervalSince1970: occurredAt.timeIntervalSince1970.rounded())
        self.appSurface = appSurface
        self.workflow = workflow
        self.stage = stage
        self.eventType = eventType
        self.appVersion = appVersion
        self.buildVersion = buildVersion
        self.configurationVersion = configurationVersion
        self.fieldKey = fieldKey
        self.disposition = disposition
        self.confidenceBand = confidenceBand
        self.outcomeCode = outcomeCode
        self.errorCode = errorCode
        self.count = count
        self.durationBucket = durationBucket
        self.promptVersion = promptVersion
        self.parserVersion = parserVersion
        self.modelLabel = modelLabel
        self.evaluatorVersion = evaluatorVersion
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try self.init(
            eventId: try container.decode(UUID.self, forKey: .eventId),
            workflowRunId: try container.decode(UUID.self, forKey: .workflowRunId),
            occurredAt: try container.decode(Date.self, forKey: .occurredAt),
            appSurface: try container.decode(ImprovementAppSurfaceV1.self, forKey: .appSurface),
            workflow: try container.decode(ImprovementWorkflowV1.self, forKey: .workflow),
            stage: try container.decode(ImprovementStageV1.self, forKey: .stage),
            eventType: try container.decode(ImprovementEventTypeV1.self, forKey: .eventType),
            appVersion: try container.decode(ImprovementVersionToken.self, forKey: .appVersion),
            buildVersion: try container.decode(ImprovementVersionToken.self, forKey: .buildVersion),
            configurationVersion: try container.decode(ImprovementVersionToken.self, forKey: .configurationVersion),
            fieldKey: try container.decodeIfPresent(ImprovementFieldKeyV1.self, forKey: .fieldKey),
            disposition: try container.decodeIfPresent(ImprovementDispositionV1.self, forKey: .disposition),
            confidenceBand: try container.decodeIfPresent(ImprovementConfidenceBandV1.self, forKey: .confidenceBand),
            outcomeCode: try container.decodeIfPresent(ImprovementOutcomeCodeV1.self, forKey: .outcomeCode),
            errorCode: try container.decodeIfPresent(ImprovementErrorCodeV1.self, forKey: .errorCode),
            count: try container.decodeIfPresent(Int.self, forKey: .count),
            durationBucket: try container.decodeIfPresent(ImprovementDurationBucketV1.self, forKey: .durationBucket),
            promptVersion: try container.decodeIfPresent(ImprovementVersionToken.self, forKey: .promptVersion),
            parserVersion: try container.decodeIfPresent(ImprovementVersionToken.self, forKey: .parserVersion),
            modelLabel: try container.decodeIfPresent(ImprovementVersionToken.self, forKey: .modelLabel),
            evaluatorVersion: try container.decodeIfPresent(ImprovementVersionToken.self, forKey: .evaluatorVersion),
            schemaVersion: try container.decode(String.self, forKey: .schemaVersion)
        )
    }

    static func importEvent(for metric: String, count: Int, workflowRunId: UUID) -> ImprovementEventEnvelopeV1? {
        guard let appVersion = bundleVersion(for: "CFBundleShortVersionString"),
              let buildVersion = bundleVersion(for: "CFBundleVersion"),
              let configurationVersion = try? ImprovementVersionToken("local-foundation-v1") else { return nil }

        let event: (ImprovementStageV1, ImprovementEventTypeV1, ImprovementOutcomeCodeV1?, ImprovementErrorCodeV1?, ImprovementVersionToken?)
        switch metric {
        case ImportTelemetryService.parserMissingFields:
            event = (.parse, .parserMissedField, .partial, nil, try? ImprovementVersionToken("parser-v1"))
        case ImportTelemetryService.aiFallbackInvoked:
            event = (.aiReview, .aiRequested, .notMeasured, nil, nil)
        case ImportTelemetryService.aiFieldsApplied:
            event = (.aiReview, .aiSucceeded, .success, nil, nil)
        case ImportTelemetryService.aiFailed:
            event = (.aiReview, .aiFailed, .retryableFailure, .unknown, nil)
        default:
            return nil
        }

        return try? ImprovementEventEnvelopeV1(
            workflowRunId: workflowRunId,
            appSurface: .iphone,
            workflow: .caseImport,
            stage: event.0,
            eventType: event.1,
            appVersion: appVersion,
            buildVersion: buildVersion,
            configurationVersion: configurationVersion,
            outcomeCode: event.2,
            errorCode: event.3,
            count: count,
            parserVersion: event.4
        )
    }

    private static func bundleVersion(for key: String) -> ImprovementVersionToken? {
        let rawValue = (Bundle.main.object(forInfoDictionaryKey: key) as? String) ?? "unknown"
        return try? ImprovementVersionToken(rawValue)
    }

    private static func valid(
        workflow: ImprovementWorkflowV1,
        stage: ImprovementStageV1,
        eventType: ImprovementEventTypeV1
    ) -> Bool {
        switch eventType {
        case .parserMissedField:
            return workflow == .caseImport && stage == .parse
        case .aiRequested, .aiSucceeded, .aiFailed:
            return workflow == .caseImport && stage == .aiReview
        case .aiSuggestionAccepted, .aiSuggestionRejected, .fieldCorrected:
            return workflow == .caseImport && stage == .humanCheck
        case .caseStatusChanged, .caseReworkRecorded:
            return workflow == .caseManagement && stage == .persistence
        case .labTaskStarted, .labTaskCompleted:
            return workflow == .labWork && stage == .persistence
        case .syncSucceeded, .syncFailed, .syncConflict:
            return workflow == .sync && stage == .transport
        case .workflowStarted:
            return stage == .capture
        case .workflowCompleted:
            switch workflow {
            case .caseImport: return stage == .humanCheck
            case .sync: return stage == .transport
            case .caseManagement, .labWork: return stage == .persistence
            }
        case .workflowAbandoned:
            switch workflow {
            case .caseImport: return [.capture, .parse, .aiReview, .humanCheck].contains(stage)
            case .sync: return [.capture, .transport].contains(stage)
            case .caseManagement, .labWork: return [.capture, .persistence].contains(stage)
            }
        }
    }

    /// Field rules for the workflow lifecycle events only. Every pre-existing event
    /// type returns `true`, so already-queued events are never newly rejected.
    private static func validLifecycleFields(
        eventType: ImprovementEventTypeV1,
        fieldKey: ImprovementFieldKeyV1?,
        disposition: ImprovementDispositionV1?,
        confidenceBand: ImprovementConfidenceBandV1?,
        outcomeCode: ImprovementOutcomeCodeV1?,
        errorCode: ImprovementErrorCodeV1?,
        count: Int?,
        durationBucket: ImprovementDurationBucketV1?,
        promptVersion: ImprovementVersionToken?,
        parserVersion: ImprovementVersionToken?,
        modelLabel: ImprovementVersionToken?,
        evaluatorVersion: ImprovementVersionToken?
    ) -> Bool {
        let hasNoDetailFields = fieldKey == nil
            && disposition == nil
            && confidenceBand == nil
            && count == nil
            && promptVersion == nil
            && parserVersion == nil
            && modelLabel == nil
            && evaluatorVersion == nil
        switch eventType {
        case .workflowStarted:
            return hasNoDetailFields && outcomeCode == nil && errorCode == nil && durationBucket == nil
        case .workflowCompleted:
            guard let outcomeCode else { return false }
            return hasNoDetailFields
                && (outcomeCode == .success || outcomeCode == .partial)
                && errorCode == nil
        case .workflowAbandoned:
            let isFailure = outcomeCode == .retryableFailure || outcomeCode == .terminalFailure
            let outcomeAllowed = outcomeCode == nil || outcomeCode == .notMeasured || isFailure
            return hasNoDetailFields && outcomeAllowed && (errorCode == nil || isFailure)
        case .parserMissedField, .aiRequested, .aiSucceeded, .aiFailed,
             .aiSuggestionAccepted, .aiSuggestionRejected, .fieldCorrected,
             .caseStatusChanged, .caseReworkRecorded, .labTaskStarted, .labTaskCompleted,
             .syncSucceeded, .syncFailed, .syncConflict:
            return true
        }
    }
}
