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

    func testWorkflowDurationBucketMatchesInstrumentationBucket() {
        let samples: [TimeInterval] = [-1, 0, 0.5, 0.999, 1, 4.999, 5, 14.9, 15, 29.9, 30, 59.9, 60, 3_600, .nan, .infinity]
        for seconds in samples {
            XCTAssertEqual(
                ImprovementWorkflowDuration.bucket(for: seconds),
                ImprovementInstrumentationService.durationBucket(for: seconds),
                "\(seconds)"
            )
        }
    }

    func testMakeWorkflowRunTrackerRecordsThroughRecorder() {
        let recorder = CapturingImprovementEventRecorder()
        let fixedDate = Date(timeIntervalSince1970: 1_900_000_000)
        let tracker = ImprovementInstrumentationService.makeWorkflowRunTracker(
            workflow: .caseImport,
            recorder: recorder,
            now: { fixedDate }
        )

        let runId = tracker.startIfNeeded()
        tracker.complete(outcome: .success, stage: .humanCheck)
        tracker.abandon(stage: .humanCheck)

        XCTAssertEqual(recorder.events.map(\.eventType), [.workflowStarted, .workflowCompleted])
        XCTAssertEqual(Set(recorder.events.map(\.workflowRunId)), Set([runId]))
        XCTAssertTrue(recorder.events.allSatisfy {
            $0.configurationVersion.rawValue == ImprovementInstrumentationService.configurationVersion
                && $0.occurredAt == fixedDate
                && $0.fieldKey == nil
                && $0.count == nil
        })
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
