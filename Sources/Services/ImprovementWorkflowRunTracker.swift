import Foundation

/// Duration buckets for workflow lifecycle events. Thresholds intentionally match
/// `ImprovementInstrumentationService.durationBucket(for:)` (parity is unit-tested on macOS);
/// kept here so this file stays pure Foundation for the Linux test harness.
enum ImprovementWorkflowDuration {
    static func bucket(for seconds: TimeInterval) -> ImprovementDurationBucketV1 {
        guard seconds.isFinite, seconds >= 0 else { return .notMeasured }
        switch seconds {
        case ..<1: return .under1s
        case ..<5: return .from1sTo5s
        case ..<15: return .from5sTo15s
        case ..<30: return .from15sTo30s
        case ..<60: return .from30sTo60s
        default: return .over60s
        }
    }
}

/// Emits `workflow_started` once per run and at most one finish
/// (`workflow_completed` or `workflow_abandoned`) per run, all sharing one
/// `workflowRunId`. Finishing is idempotent: a second finish returns `false` and emits
/// nothing. A finish is suppressed when the run's start was refused by the sink.
/// The outbox-backed sink refuses lifecycle writes when the queue is at its bounds, so
/// lifecycle events never cause existing queued events to be evicted (a refused finish
/// leaves an unmatched start, which run analysis already ignores).
/// Nothing is emitted from `deinit`. Events carry only the enum-only envelope
/// fields (no field keys, counts, free text or identifiers).
final class ImprovementWorkflowRunTracker: @unchecked Sendable {
    typealias Sink = (ImprovementEventEnvelopeV1) -> Bool

    let workflow: ImprovementWorkflowV1

    private let configurationVersion: () -> String
    private let sink: Sink
    private let uptime: () -> TimeInterval
    private let now: () -> Date
    private let lock = NSLock()
    private var runId: UUID?
    private var startedUptime: TimeInterval?
    /// Whether the open run's `workflow_started` was accepted by the sink. A finish is
    /// only emitted for an accepted start, so a refused start (collection off, invalid
    /// version) can never leave an orphan completion that promotion evidence would count.
    private var startAccepted = false

    /// Sink that records into `outbox` only when the event fits within the outbox's
    /// count and byte bounds; otherwise it refuses (returns `false`) without writing.
    ///
    /// Why: `ImprovementEventOutbox.record` currently enforces its bounds by evicting the
    /// oldest queued events (and trimming an active reservation). Lifecycle events must
    /// never displace existing queued events, so the tracker refuses first. This guard is
    /// best-effort (status read and record are separate lock scopes); PR #162 changes the
    /// outbox bound policy to refuse incoming events, which closes that window. This guard
    /// never deletes, evicts or rewrites anything.
    static func boundedOutboxSink(_ outbox: ImprovementEventOutbox) -> Sink {
        { event in
            guard ImprovementWorkflowRunTracker.hasRoom(for: event, in: outbox.status()) else { return false }
            return outbox.record(event)
        }
    }

    /// Whether appending `event` keeps the queue at or under both outbox bounds. The byte
    /// estimate is the event's wire encoding plus one separator, against the encoded
    /// queue size `status()` reports (the same measure the outbox bounds use).
    static func hasRoom(for event: ImprovementEventEnvelopeV1, in status: ImprovementOutboxStatus) -> Bool {
        guard status.queuedEventCount < ImprovementEventOutbox.maximumEventCount,
              let eventBytes = try? ImprovementEventOutbox.wireEncoder().encode(event).count else {
            return false
        }
        return status.queuedByteCount + eventBytes + 1 <= ImprovementEventOutbox.maximumByteCount
    }

    init(
        workflow: ImprovementWorkflowV1,
        configurationVersion: @escaping () -> String,
        sink: @escaping Sink = ImprovementWorkflowRunTracker.boundedOutboxSink(.shared),
        uptime: @escaping () -> TimeInterval = { ProcessInfo.processInfo.systemUptime },
        now: @escaping () -> Date = Date.init
    ) {
        self.workflow = workflow
        self.configurationVersion = configurationVersion
        self.sink = sink
        self.uptime = uptime
        self.now = now
    }

    /// The run id of the currently open run; `nil` before start and after finish.
    var activeRunId: UUID? {
        lock.lock()
        defer { lock.unlock() }
        return runId
    }

    /// Opens a run (emitting `workflow_started`) if none is open; otherwise returns the
    /// open run's id without emitting anything.
    ///
    /// Lifecycle operations are serialized: the lock is held across the sink call, so a
    /// concurrent `complete()`/`abandon()` waits until the start's acceptance is known
    /// and can never close the run while `startAccepted` is still undecided (which would
    /// drop the finish and leave an unmatched start). The sink must therefore never call
    /// back into this tracker (the outbox recorder does not).
    @discardableResult
    func startIfNeeded() -> UUID {
        lock.lock()
        defer { lock.unlock() }
        if let runId {
            return runId
        }
        let newRunId = UUID()
        runId = newRunId
        startedUptime = uptime()
        let event = makeEvent(runId: newRunId, stage: .capture, eventType: .workflowStarted)
        startAccepted = event.map { sink($0) } ?? false
        return newRunId
    }

    /// Closes the open run as completed. Returns `false` (no emission) if no run is open.
    @discardableResult
    func complete(
        outcome: ImprovementOutcomeCodeV1 = .success,
        stage: ImprovementStageV1,
        duration: TimeInterval? = nil
    ) -> Bool {
        finish(eventType: .workflowCompleted, stage: stage, outcome: outcome, errorCode: nil, duration: duration)
    }

    /// Closes the open run as abandoned. Returns `false` (no emission) if no run is open.
    @discardableResult
    func abandon(
        stage: ImprovementStageV1,
        outcome: ImprovementOutcomeCodeV1? = .notMeasured,
        errorCode: ImprovementErrorCodeV1? = nil,
        duration: TimeInterval? = nil
    ) -> Bool {
        finish(eventType: .workflowAbandoned, stage: stage, outcome: outcome, errorCode: errorCode, duration: duration)
    }

    private func finish(
        eventType: ImprovementEventTypeV1,
        stage: ImprovementStageV1,
        outcome: ImprovementOutcomeCodeV1?,
        errorCode: ImprovementErrorCodeV1?,
        duration: TimeInterval?
    ) -> Bool {
        // Held across the sink call; see `startIfNeeded()` for why lifecycle operations
        // are serialized.
        lock.lock()
        defer { lock.unlock() }
        guard let closingRunId = runId else {
            return false
        }
        let elapsed = duration ?? startedUptime.map { uptime() - $0 } ?? .nan
        let shouldEmit = startAccepted
        // The run is closed even if the event fails validation or the sink refuses
        // (collection off), so there is never a retry or a second finish.
        runId = nil
        startedUptime = nil
        startAccepted = false
        guard shouldEmit else {
            // The start never reached the queue: emitting a finish would create a
            // completion/abandonment with no matching start.
            return true
        }
        // Known residual (not fixed here; would require editing ImprovementEventOutbox,
        // owned by #162): if the accepted start is still queued when the user confirms
        // opt-out, the reset deletes it; if collection is re-enabled before this finish,
        // the finish is recorded without its start. #165's run analysis already requires
        // started AND completed; its promotion evidence query should also require a
        // `workflow_started` in the same run (server-side follow-up).
        let event = makeEvent(
            runId: closingRunId,
            stage: stage,
            eventType: eventType,
            outcomeCode: outcome,
            errorCode: errorCode,
            durationBucket: ImprovementWorkflowDuration.bucket(for: elapsed)
        )
        if let event { _ = sink(event) }
        return true
    }

    private func makeEvent(
        runId: UUID,
        stage: ImprovementStageV1,
        eventType: ImprovementEventTypeV1,
        outcomeCode: ImprovementOutcomeCodeV1? = nil,
        errorCode: ImprovementErrorCodeV1? = nil,
        durationBucket: ImprovementDurationBucketV1? = nil
    ) -> ImprovementEventEnvelopeV1? {
        guard let appVersion = Self.versionToken(for: "CFBundleShortVersionString"),
              let buildVersion = Self.versionToken(for: "CFBundleVersion"),
              let configurationVersion = try? ImprovementVersionToken(configurationVersion()) else {
            return nil
        }
        return try? ImprovementEventEnvelopeV1(
            workflowRunId: runId,
            occurredAt: now(),
            appSurface: .iphone,
            workflow: workflow,
            stage: stage,
            eventType: eventType,
            appVersion: appVersion,
            buildVersion: buildVersion,
            configurationVersion: configurationVersion,
            outcomeCode: outcomeCode,
            errorCode: errorCode,
            durationBucket: durationBucket
        )
    }

    private static func versionToken(for key: String) -> ImprovementVersionToken? {
        let value = (Bundle.main.object(forInfoDictionaryKey: key) as? String) ?? "unknown"
        return try? ImprovementVersionToken(value)
    }
}
