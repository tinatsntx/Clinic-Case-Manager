import XCTest
@testable import ClinicCaseManagerAgent

final class CapturingImprovementEventRecorder: ImprovementEventRecording {
    private(set) var events: [ImprovementEventEnvelopeV1] = []

    @discardableResult
    func record(_ event: ImprovementEventEnvelopeV1) -> Bool {
        events.append(event)
        return true
    }
}

final class ImprovementInstrumentationServiceTests: XCTestCase {
    func testAIHumanReviewEmitsOnlyControlledDecisionsWithoutRawDomainValues() throws {
        let rawPatientValue = "PRIVATE-PATIENT-VALUE"
        let rawProviderValue = "PRIVATE-PROVIDER-VALUE"
        let rawToothValue = "PRIVATE-TOOTH-VALUE"
        let suggested: [AIExtractionField: String] = [
            .patientID: rawPatientValue,
            .doctor: rawProviderValue,
            .tooth: rawToothValue,
            .product: "PRIVATE-PRODUCT-VALUE"
        ]
        let current: [AIExtractionField: String] = [
            .patientID: rawPatientValue,
            .doctor: "CHANGED-PROVIDER-VALUE",
            .tooth: "",
            .product: "PRIVATE-PRODUCT-VALUE"
        ]
        let metadata = Dictionary(
            uniqueKeysWithValues: AIExtractionField.allCases.map {
                ($0, AIExtractionFieldMetadata(source: .ai, confidence: 0.9))
            }
        )

        let decisions = AIImportHumanDecisionClassifier.classify(
            suggestedValues: suggested,
            currentValues: current,
            metadata: metadata
        )
        XCTAssertEqual(decisions.count, 4)
        XCTAssertEqual(decisions.first(where: { $0.fieldKey == .patientIdentifier })?.eventType, .aiSuggestionAccepted)
        XCTAssertEqual(decisions.first(where: { $0.fieldKey == .provider })?.eventType, .fieldCorrected)
        XCTAssertEqual(decisions.first(where: { $0.fieldKey == .tooth })?.eventType, .aiSuggestionRejected)
        XCTAssertEqual(decisions.filter { $0.fieldKey == nil }.count, 1)

        let recorder = CapturingImprovementEventRecorder()
        let workflowRunId = UUID()
        ImprovementInstrumentationService.recordAIHumanDecisions(
            decisions,
            workflowRunId: workflowRunId,
            occurredAt: Date(timeIntervalSince1970: 1_700_000_000),
            recorder: recorder
        )

        XCTAssertEqual(recorder.events.count, 4)
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)), Set([workflowRunId]))
        for event in recorder.events {
            XCTAssertEqual(event.workflow, .caseImport)
            XCTAssertEqual(event.stage, .humanCheck)
            XCTAssertNil(event.count)
            let data = try ImprovementEventOutbox.wireEncoder().encode(event)
            let wireText = try XCTUnwrap(String(data: data, encoding: .utf8))
            XCTAssertFalse(wireText.contains(rawPatientValue))
            XCTAssertFalse(wireText.contains(rawProviderValue))
            XCTAssertFalse(wireText.contains(rawToothValue))
            XCTAssertFalse(wireText.contains("PRIVATE-PRODUCT-VALUE"))
            let object = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
            for forbiddenKey in ["accountId", "roleClass", "actor", "device", "patientId", "caseId", "workId", "payload", "value", "text", "notes", "image", "ocr"] {
                XCTAssertNil(object[forbiddenKey], "Unexpected wire key: \(forbiddenKey)")
            }
        }
    }

    func testSyncEventsUseOneRandomRunAndControlledFailureCodes() {
        let recorder = CapturingImprovementEventRecorder()
        let workflowRunId = UUID()
        ImprovementInstrumentationService.recordSyncSuccess(
            conflictCount: 2,
            duration: 6,
            workflowRunId: workflowRunId,
            recorder: recorder
        )

        XCTAssertEqual(recorder.events.map(\.eventType), [.syncSucceeded, .syncConflict])
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)), Set([workflowRunId]))
        XCTAssertEqual(recorder.events.first?.durationBucket, .from5sTo15s)
        XCTAssertEqual(recorder.events.last?.count, 2)
        XCTAssertEqual(recorder.events.last?.errorCode, .conflict)

        ImprovementInstrumentationService.recordSyncFailure(
            WebCDLSyncError.unauthorized,
            duration: 1,
            recorder: recorder
        )
        XCTAssertEqual(recorder.events.last?.eventType, .syncFailed)
        XCTAssertEqual(recorder.events.last?.errorCode, .authentication)
    }

    func testCaseReworkAndLabActionsEmitOnlyExactPublicEvents() {
        let recorder = CapturingImprovementEventRecorder()
        ImprovementInstrumentationService.recordCaseStatusChange(isRework: true, recorder: recorder)
        ImprovementInstrumentationService.recordLabTaskAction(.labTaskStarted, recorder: recorder)
        ImprovementInstrumentationService.recordLabTaskAction(.labTaskCompleted, recorder: recorder)
        ImprovementInstrumentationService.recordLabTaskAction(.caseStatusChanged, recorder: recorder)

        XCTAssertEqual(
            recorder.events.map(\.eventType),
            [.caseStatusChanged, .caseReworkRecorded, .labTaskStarted, .labTaskCompleted]
        )
        XCTAssertEqual(recorder.events[0].workflow, .caseManagement)
        XCTAssertEqual(recorder.events[1].outcomeCode, .rework)
        XCTAssertEqual(recorder.events[2].workflow, .labWork)
        XCTAssertEqual(recorder.events[3].stage, .persistence)
    }

    func testEventsCarryActiveConfigurationVersionAfterApply() throws {
        let directoryURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ImprovementInstrumentationConfig-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: directoryURL) }
        let store = try ImprovementConfigurationStore(
            fileURL: directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName)
        )
        XCTAssertEqual(store.eventConfigurationVersion.rawValue, "local-foundation-v1")

        let remote = ImprovementRemoteConfigV1(
            schemaVersion: ImprovementRemoteConfigV1.schemaVersion,
            configVersion: try ImprovementVersionToken("2026.11.23-r1"),
            source: .release,
            activeReleaseId: "6F1C2B3A-0000-4000-8000-0000000000A1",
            rollbackAvailable: true,
            layoutDensity: .comfortable,
            defaultTab: .tasks,
            defaultSort: .updatedDescending,
            optionalShortcuts: [],
            workflowPresentation: .standard
        )
        // Before apply: every normal entry point stamps the bundled version from the store.
        let beforeApply = recordThroughAllEntryPoints(store: store)
        XCTAssertEqual(Set(beforeApply.map(\.configurationVersion.rawValue)), ["local-foundation-v1"])

        XCTAssertEqual(store.apply(remote: remote), .applied)

        // After apply: no version is passed in; the instrumentation boundary reads the store.
        let afterApply = recordThroughAllEntryPoints(store: store)
        XCTAssertEqual(afterApply.count, 8)
        XCTAssertEqual(Set(afterApply.map(\.configurationVersion.rawValue)), ["2026.11.23-r1"])
        XCTAssertEqual(
            afterApply.first(where: { $0.eventType == .parserMissedField })?.parserVersion?.rawValue,
            ImprovementParserVersion.current
        )

        // After rollback: the same entry points follow the store back to the bundled version.
        XCTAssertEqual(store.rollbackToPrevious(), .rolledBack)
        let afterRollback = recordThroughAllEntryPoints(store: store)
        XCTAssertEqual(afterRollback.count, 8)
        XCTAssertEqual(Set(afterRollback.map(\.configurationVersion.rawValue)), ["local-foundation-v1"])

        // A fresh store reading the persisted file stamps the same way across relaunch.
        XCTAssertEqual(store.rollbackToPrevious(), .rolledBack)
        let relaunched = try ImprovementConfigurationStore(
            fileURL: directoryURL.appendingPathComponent(ImprovementConfigurationStore.fileName)
        )
        XCTAssertEqual(Set(recordThroughAllEntryPoints(store: relaunched).map(\.configurationVersion.rawValue)), ["2026.11.23-r1"])
    }

    /// Records through every production entry point with an injected store and no explicit
    /// version: 1 AI decision + 2 sync success/conflict + 1 sync failure + 2 status/rework +
    /// 1 lab action + 1 import event = 8 events.
    private func recordThroughAllEntryPoints(store: ImprovementConfigurationStore) -> [ImprovementEventEnvelopeV1] {
        let recorder = CapturingImprovementEventRecorder()
        ImprovementInstrumentationService.recordAIHumanDecisions(
            [AIImportHumanDecisionV1(fieldKey: .shade, eventType: .aiSuggestionAccepted, disposition: .confirmed, confidenceBand: .high)],
            configurationStore: store,
            recorder: recorder
        )
        ImprovementInstrumentationService.recordSyncSuccess(conflictCount: 1, duration: 2, configurationStore: store, recorder: recorder)
        ImprovementInstrumentationService.recordSyncFailure(WebCDLSyncError.networkUnavailable, duration: 1, configurationStore: store, recorder: recorder)
        ImprovementInstrumentationService.recordCaseStatusChange(isRework: true, configurationStore: store, recorder: recorder)
        ImprovementInstrumentationService.recordLabTaskAction(.labTaskStarted, configurationStore: store, recorder: recorder)
        var events = recorder.events
        if let importEvent = ImprovementEventEnvelopeV1.importEvent(
            for: ImportTelemetryService.parserMissingFields,
            count: 1,
            workflowRunId: UUID(),
            configurationStore: store
        ) {
            events.append(importEvent)
        }
        return events
    }

    func testDefaultEventStampReadsSharedConfigurationStore() throws {
        // The default argument is the shared store; whatever it holds is what events carry.
        let expected = ImprovementConfigurationStore.shared.eventConfigurationVersion
        let recorder = CapturingImprovementEventRecorder()

        ImprovementInstrumentationService.recordLabTaskAction(.labTaskCompleted, recorder: recorder)
        let importEvent = try XCTUnwrap(ImprovementEventEnvelopeV1.importEvent(
            for: ImportTelemetryService.aiFallbackInvoked,
            count: 1,
            workflowRunId: UUID()
        ))

        XCTAssertEqual(recorder.events.first?.configurationVersion, expected)
        XCTAssertEqual(importEvent.configurationVersion, expected)
    }

    func testExpandedEnvelopeRejectsCrossWorkflowEventCombination() throws {
        XCTAssertThrowsError(
            try ImprovementEventEnvelopeV1(
                appSurface: .iphone,
                workflow: .labWork,
                stage: .transport,
                eventType: .syncSucceeded,
                appVersion: ImprovementVersionToken("test"),
                buildVersion: ImprovementVersionToken("1"),
                configurationVersion: ImprovementVersionToken("local-foundation-v1"),
                outcomeCode: .success,
                durationBucket: .under1s
            )
        )
    }
}
