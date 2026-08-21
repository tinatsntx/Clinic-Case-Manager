import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Eye,
  ImageIcon,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles
} from "lucide-react";
import type {
  CaseProofSyntheticVisionDemoClient,
  SyntheticVisionConfidenceBand,
  SyntheticVisionFieldSuggestion,
  SyntheticVisionFixture,
  SyntheticVisionHumanDecision,
  SyntheticVisionObservation,
  SyntheticVisionReview
} from "./CaseProofSyntheticVisionTypes";
import { durationBucketFor, type ImprovementEventEnvelopeV1 } from "../../improvement/contracts";
import { createImprovementWorkflowRunId, type ImprovementEventDraft } from "../../improvement/sessionImprovementOutbox";
import "./CaseProofSyntheticVisionDemo.css";

export type {
  CaseProofSyntheticVisionDemoClient,
  SyntheticVisionFixture,
  SyntheticVisionReview
} from "./CaseProofSyntheticVisionTypes";

interface CaseProofSyntheticVisionDemoProps {
  client: CaseProofSyntheticVisionDemoClient;
  onImprovementEvent?: (event: ImprovementEventDraft) => void;
}

type DemoStage = "start" | "capture" | "ai_review" | "human_check" | "packet_status" | "readout";

const stages: Array<{ id: Exclude<DemoStage, "start">; label: string; icon: typeof ImageIcon }> = [
  { id: "capture", label: "Capture", icon: ImageIcon },
  { id: "ai_review", label: "AI Review", icon: ScanLine },
  { id: "human_check", label: "Human Check", icon: Eye },
  { id: "packet_status", label: "Packet Status", icon: ShieldCheck },
  { id: "readout", label: "Readout", icon: CheckCircle2 }
];

const decisionLabels: Record<SyntheticVisionHumanDecision, string> = {
  confirm: "Confirm",
  missing: "Missing",
  unclear: "Unclear",
  not_applicable: "Not applicable"
};

type ImprovementFieldKey = NonNullable<ImprovementEventEnvelopeV1["fieldKey"]>;

const fieldKeys: Record<string, ImprovementFieldKey> = {
  tooth: "tooth",
  product: "case_type",
  shade: "shade"
};

const requirementFieldKeys: Record<string, ImprovementFieldKey> = {
  rx_document: "prescription",
  requested_return_date: "requested_return_date",
  scan_or_impression: "lower_arch",
  opposing: "upper_arch",
  bite: "bite_registration"
};

function confidenceLabel(confidence: SyntheticVisionConfidenceBand): string {
  return confidence === "not_applicable"
    ? "Not applicable"
    : `${confidence[0].toUpperCase()}${confidence.slice(1)} confidence`;
}

function citedEvidenceIds(item: { evidenceId: string; evidenceIds?: string[] }): string[] {
  return Array.from(new Set(item.evidenceIds?.length ? item.evidenceIds : [item.evidenceId]));
}

function readinessFrom(
  review: SyntheticVisionReview | null,
  decisions: Record<string, SyntheticVisionHumanDecision>
): "ready" | "blocked" {
  if (!review) return "blocked";
  const reviewItems = [
    ...review.fieldSuggestions.map((field) => ({ key: `field:${field.fieldKey}`, required: field.required })),
    ...review.observations.map((observation) => ({
      key: `observation:${observation.observationKey}`,
      required: observation.required
    }))
  ];
  return reviewItems.length > 0 && reviewItems.every((item) => {
    const decision = decisions[item.key];
    return decision === "confirm" || (decision === "not_applicable" && !item.required);
  })
    ? "ready"
    : "blocked";
}

function DecisionControls({
  label,
  decisionKey,
  decisions,
  onDecision,
  confirmLabel = "Confirm",
  allowConfirm = true
}: {
  label: string;
  decisionKey: string;
  decisions?: Record<string, SyntheticVisionHumanDecision>;
  onDecision?: (decisionKey: string, decision: SyntheticVisionHumanDecision) => void;
  confirmLabel?: string;
  allowConfirm?: boolean;
}) {
  const decision = decisions?.[decisionKey];
  if (!onDecision) {
    if (!decision) return null;
    return (
      <div className="caseproof-vision-decisions caseproof-vision-decision-summary">
        <span>Human decision: {decision === "confirm" ? confirmLabel : decisionLabels[decision]}</span>
      </div>
    );
  }
  return (
    <div className="caseproof-vision-decisions" aria-label={`${label} decision`}>
      {(Object.keys(decisionLabels) as SyntheticVisionHumanDecision[]).map((decision) => (
        <button
          type="button"
          key={decision}
          aria-pressed={decisions?.[decisionKey] === decision}
          className={decisions?.[decisionKey] === decision ? "selected" : undefined}
          onClick={() => onDecision(decisionKey, decision)}
          disabled={decision === "confirm" && !allowConfirm}
        >
          {decision === "confirm" ? confirmLabel : decisionLabels[decision]}
        </button>
      ))}
    </div>
  );
}

function StageTracker({ stage }: { stage: DemoStage }) {
  const activeIndex = stages.findIndex((item) => item.id === stage);

  return (
    <ol className="caseproof-vision-stages" aria-label="Synthetic review stages">
      {stages.map((item, index) => {
        const Icon = item.icon;
        const state = index < activeIndex ? "complete" : index === activeIndex ? "active" : "pending";
        return (
          <li key={item.id} data-state={state}>
            <Icon size={16} aria-hidden="true" />
            <span>{item.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function FixtureImages({
  fixture,
  assetUrls,
  review,
  onAssetLoad,
  onAssetError
}: {
  fixture: SyntheticVisionFixture;
  assetUrls: Record<string, string>;
  review?: SyntheticVisionReview;
  onAssetLoad?: (assetId: string) => void;
  onAssetError?: (assetId: string) => void;
}) {
  return (
    <div className="caseproof-vision-assets" aria-label="Synthetic packet sources">
      {fixture.assets.map((asset, index) => {
        const classifications = review
          ? [
              ...review.fieldSuggestions
                .filter((suggestion) => citedEvidenceIds(suggestion).includes(asset.evidenceId))
                .map((suggestion) => `${suggestion.label}: ${suggestion.value}`),
              ...review.observations
                .filter((observation) => citedEvidenceIds(observation).includes(asset.evidenceId))
                .map((observation) => `${observation.label}: ${observation.presence.replaceAll("_", " ")}`)
            ]
          : [];
        return (
        <figure key={asset.assetId}>
          {assetUrls[asset.assetId] ? (
            <img
              src={assetUrls[asset.assetId]}
              alt={`Source ${index + 1}`}
              onLoad={() => onAssetLoad?.(asset.assetId)}
              onError={() => onAssetError?.(asset.assetId)}
            />
          ) : (
            <div className="caseproof-vision-source-loading" role="status">Loading source {index + 1}</div>
          )}
          <figcaption>
            <strong>Source {index + 1}</strong>
            <span>Evidence ID: {asset.evidenceId}</span>
            {review ? (
              <span className="caseproof-vision-model-classification">
                {classifications.length ? `Model classification: ${classifications.join("; ")}` : "No model classification cited"}
              </span>
            ) : null}
          </figcaption>
        </figure>
        );
      })}
    </div>
  );
}

function ObservationList({
  observations,
  decisions,
  onDecision
}: {
  observations: SyntheticVisionObservation[];
  decisions?: Record<string, SyntheticVisionHumanDecision>;
  onDecision?: (observationKey: string, decision: SyntheticVisionHumanDecision, fieldKey: ImprovementFieldKey) => void;
}) {
  return (
    <div className="caseproof-vision-observations" aria-label="Packet observations">
      {observations.map((observation) => (
        <article key={observation.observationKey} aria-label={observation.label}>
          <div>
            <strong>{observation.label}</strong>
            <span>Evidence IDs: {citedEvidenceIds(observation).join(", ")}</span>
          </div>
          <div className="caseproof-vision-observation-state">
            <span className={`caseproof-vision-badge caseproof-vision-badge--${observation.presence}`}>
              {observation.presence.replaceAll("_", " ")}
            </span>
            <span className="caseproof-vision-confidence">{confidenceLabel(observation.confidenceBand)}</span>
          </div>
          <DecisionControls
            label={observation.label}
            decisionKey={`observation:${observation.observationKey}`}
            decisions={decisions}
            onDecision={onDecision ? (decisionKey, decision) => onDecision(decisionKey, decision, requirementFieldKeys[observation.requirementKey]) : undefined}
            confirmLabel="Present"
          />
        </article>
      ))}
    </div>
  );
}

function FieldSuggestionList({
  fields,
  decisions,
  onDecision
}: {
  fields: SyntheticVisionFieldSuggestion[];
  decisions?: Record<string, SyntheticVisionHumanDecision>;
  onDecision?: (decisionKey: string, decision: SyntheticVisionHumanDecision, fieldKey: ImprovementFieldKey) => void;
}) {
  return (
    <div className="caseproof-vision-suggestions" aria-label="Field suggestions">
      {fields.map((field) => (
        <article key={field.fieldKey} aria-label={`${field.label} field suggestion`}>
          <span>{field.label}</span>
          <strong>{field.value}</strong>
          <small>Evidence IDs: {citedEvidenceIds(field).join(", ")} ({confidenceLabel(field.confidenceBand)})</small>
          <DecisionControls
            label={`${field.label} field`}
            decisionKey={`field:${field.fieldKey}`}
            decisions={decisions}
            onDecision={onDecision ? (decisionKey, decision) => onDecision(decisionKey, decision, fieldKeys[field.fieldKey]) : undefined}
            confirmLabel="Confirm value"
            allowConfirm={field.value !== "Not detected"}
          />
        </article>
      ))}
    </div>
  );
}

export function CaseProofSyntheticVisionDemo({ client, onImprovementEvent }: CaseProofSyntheticVisionDemoProps) {
  const [fixtures, setFixtures] = useState<SyntheticVisionFixture[]>([]);
  const [fixtureError, setFixtureError] = useState<string | null>(null);
  const [selectedFixture, setSelectedFixture] = useState<SyntheticVisionFixture | null>(null);
  const [review, setReview] = useState<SyntheticVisionReview | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [loadingFixtures, setLoadingFixtures] = useState(true);
  const [reviewing, setReviewing] = useState(false);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [decodedAssetIds, setDecodedAssetIds] = useState<Record<string, true>>({});
  const [assetLoadError, setAssetLoadError] = useState<string | null>(null);
  const [assetReloadKey, setAssetReloadKey] = useState(0);
  const [stage, setStage] = useState<DemoStage>("start");
  const [decisions, setDecisions] = useState<Record<string, SyntheticVisionHumanDecision>>({});
  const [workflowRunId, setWorkflowRunId] = useState<string | null>(null);
  const reviewStartedAtRef = useRef<number | null>(null);

  const emit = (
    event: Pick<ImprovementEventDraft, "stage" | "eventType"> &
      Partial<Omit<ImprovementEventDraft, "workflowRunId" | "appSurface" | "workflow" | "stage" | "eventType" | "appVersion" | "buildVersion" | "configurationVersion">>,
    runId = workflowRunId
  ) => {
    if (!onImprovementEvent || !runId) return;
    onImprovementEvent({
      workflowRunId: runId,
      appSurface: "caseproof",
      workflow: "synthetic_vision",
      appVersion: "caseproof-web.v1",
      buildVersion: "web.local",
      configurationVersion: review?.evaluationBaseline.configurationVersion ?? "caseproof.syntheticVisionDemo.v1",
      ...event
    });
  };

  const loadFixtures = async () => {
    setLoadingFixtures(true);
    setFixtureError(null);
    try {
      const result = await client.listFixtures();
      setFixtures(result.fixtures);
      if (!result.fixtures.length) {
        setFixtureError("No synthetic packet is available right now.");
      }
    } catch {
      setFixtureError("Synthetic packet sources could not be loaded. Try again.");
    } finally {
      setLoadingFixtures(false);
    }
  };

  useEffect(() => {
    void loadFixtures();
  }, [client]);

  useEffect(() => {
    if (!selectedFixture) {
      setAssetUrls({});
      setDecodedAssetIds({});
      setAssetLoadError(null);
      return;
    }

    let active = true;
    const loadedUrls: string[] = [];
    setAssetUrls({});
    setDecodedAssetIds({});
    setAssetLoadError(null);
    void Promise.all(
      selectedFixture.assets.map(async (asset) => {
        const url = await client.loadAsset(selectedFixture.fixtureId, asset.assetId);
        if (!active) {
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
          return [asset.assetId, ""] as const;
        }
        loadedUrls.push(url);
        return [asset.assetId, url] as const;
      })
    ).then(
      (entries) => {
        if (active) setAssetUrls(Object.fromEntries(entries));
      },
      () => {
        if (active) setAssetLoadError("One or more authenticated fixture images could not be loaded.");
      }
    );

    return () => {
      active = false;
      for (const url of loadedUrls) {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      }
    };
  }, [assetReloadKey, client, selectedFixture]);

  const allAssetsDecoded = selectedFixture
    ? selectedFixture.assets.every((asset) => decodedAssetIds[asset.assetId])
    : false;

  const markAssetDecoded = (assetId: string) => {
    setDecodedAssetIds((current) => (current[assetId] ? current : { ...current, [assetId]: true }));
  };

  const markAssetFailed = (assetId: string) => {
    setDecodedAssetIds((current) => {
      if (!current[assetId]) return current;
      const next = { ...current };
      delete next[assetId];
      return next;
    });
    setAssetLoadError("One or more authenticated fixture images could not be displayed. Retry the source images.");
  };

  const readiness = useMemo(() => readinessFrom(review, decisions), [decisions, review]);
  const allDecided = review
    ? review.fieldSuggestions.every((field) => Boolean(decisions[`field:${field.fieldKey}`])) &&
      review.observations.every((observation) => Boolean(decisions[`observation:${observation.observationKey}`]))
    : false;

  const start = () => {
    const [fixture] = fixtures;
    if (!fixture) return;
    const nextWorkflowRunId = createImprovementWorkflowRunId();
    setWorkflowRunId(nextWorkflowRunId);
    emit({ stage: "capture", eventType: "workflow_started", outcomeCode: "not_measured" }, nextWorkflowRunId);
    setSelectedFixture(fixture);
    setReview(null);
    setReviewError(null);
    setDecisions({});
    setAssetReloadKey(0);
    setStage("capture");
  };

  const runReview = async () => {
    if (!selectedFixture || reviewing) return;
    setReviewing(true);
    setReviewError(null);
    reviewStartedAtRef.current = performance.now();
    emit({
      stage: "ai_review",
      eventType: "ai_requested",
      promptVersion: "caseproof.syntheticVisionPrompt.v1",
      evaluatorVersion: "caseproof.packetCompletenessEvaluator.v1",
      outcomeCode: "not_measured"
    });
    try {
      const result = await client.reviewFixture(selectedFixture.fixtureId);
      if (
        result.schemaVersion !== "caseproof.syntheticVisionReview.v1" ||
        result.fixtureId !== selectedFixture.fixtureId ||
        result.assetVersion !== selectedFixture.assetVersion ||
        !result.humanReviewRequired ||
        result.autonomousApprovalAllowed
      ) {
        throw new Error("invalid-review");
      }
      setReview(result);
      setDecisions({});
      setStage("ai_review");
      emit({
        stage: "ai_review",
        eventType: "ai_succeeded",
        outcomeCode: "success",
        durationBucket: durationBucketFor(result.durationMs),
        promptVersion: result.evaluationBaseline.promptVersion,
        modelLabel: result.modelLabel,
        evaluatorVersion: result.evaluationBaseline.evaluatorVersion
      });
    } catch {
      setReview(null);
      setReviewError("Vision review did not complete. No suggestions were created. Try again.");
      emit({
        stage: "ai_review",
        eventType: "ai_failed",
        outcomeCode: "retryable_failure",
        errorCode: "provider_unavailable",
        durationBucket: durationBucketFor(
          reviewStartedAtRef.current === null ? null : performance.now() - reviewStartedAtRef.current
        )
      });
    } finally {
      setReviewing(false);
    }
  };

  const reset = () => {
    setSelectedFixture(null);
    setReview(null);
    setReviewError(null);
    setDecisions({});
    setAssetReloadKey(0);
    setWorkflowRunId(null);
    setStage("start");
  };

  const recordDecision = (decisionKey: string, decision: SyntheticVisionHumanDecision, fieldKey: ImprovementFieldKey) => {
    setDecisions((current) => ({ ...current, [decisionKey]: decision }));
    emit({
      stage: "human_check",
      eventType: decision === "confirm" ? "ai_suggestion_accepted" : "ai_suggestion_rejected",
      fieldKey,
      disposition: decision === "confirm" ? "confirmed" : decision === "not_applicable" ? "not_applicable" : decision,
      outcomeCode: decision === "confirm" ? "success" : "human_override"
    });
  };

  const showPacketStatus = () => {
    setStage("packet_status");
  };

  const showReadout = () => {
    emit({
      stage: "readout",
      eventType: "workflow_completed",
      outcomeCode: readiness === "ready" ? "success" : "partial"
    });
    setStage("readout");
  };

  return (
    <section className="caseproof-vision-demo" aria-labelledby="caseproof-vision-heading">
      <header className="caseproof-vision-header">
        <div>
          <span className="eyebrow-label">Synthetic-only vision review</span>
          <h1 id="caseproof-vision-heading">Capture a packet. Review the evidence.</h1>
          <p>Fixture images are authenticated, reviewed by the model, and checked by a person before readiness is shown.</p>
        </div>
        <span className="caseproof-vision-boundary"><ShieldCheck size={17} aria-hidden="true" /> Human review required</span>
      </header>

      {stage !== "start" ? <StageTracker stage={stage} /> : null}

      {stage === "start" ? (
        <div className="caseproof-vision-start">
          <div>
            <Sparkles size={28} aria-hidden="true" />
            <h2>Start a synthetic packet review</h2>
            <p>One versioned crown packet with source images and a deliberate missing requirement.</p>
          </div>
          {fixtureError ? <p role="alert">{fixtureError}</p> : null}
          <button type="button" onClick={fixtureError ? () => void loadFixtures() : start} disabled={loadingFixtures || (!fixtureError && !fixtures.length)}>
            {loadingFixtures ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : fixtureError ? <RefreshCw size={17} aria-hidden="true" /> : <ScanLine size={17} aria-hidden="true" />}
            {fixtureError ? "Retry sources" : "Start synthetic packet review"}
          </button>
        </div>
      ) : null}

      {stage === "capture" && selectedFixture ? (
        <div className="caseproof-vision-step">
          <div className="caseproof-vision-step-heading">
            <div>
              <span>1. Capture</span>
              <h2>{selectedFixture.packetLabel}</h2>
              <p>{selectedFixture.caseTypeLabel} · {selectedFixture.assetVersion}</p>
            </div>
            <span
              className={`caseproof-vision-badge${
                allAssetsDecoded ? " caseproof-vision-badge--captured" : assetLoadError ? " caseproof-vision-badge--blocked" : ""
              }`}
            >
              {allAssetsDecoded ? "Captured" : assetLoadError ? "Source unavailable" : "Loading sources"}
            </span>
          </div>
          <FixtureImages
            fixture={selectedFixture}
            assetUrls={assetUrls}
            onAssetLoad={markAssetDecoded}
            onAssetError={markAssetFailed}
          />
          <p className="caseproof-vision-provenance">Captured from authenticated synthetic fixtures for this browser session. Nothing is saved.</p>
          {assetLoadError ? (
            <p className="caseproof-vision-error" role="alert"><CircleAlert size={17} aria-hidden="true" /> {assetLoadError}</p>
          ) : null}
          {reviewError ? <p className="caseproof-vision-error" role="alert"><CircleAlert size={17} aria-hidden="true" /> {reviewError}</p> : null}
          <div className="caseproof-vision-actions">
            <button
              type="button"
              onClick={assetLoadError ? () => setAssetReloadKey((value) => value + 1) : () => void runReview()}
              disabled={reviewing || (!assetLoadError && !allAssetsDecoded)}
            >
              {reviewing || (!assetLoadError && !allAssetsDecoded) ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : <Bot size={17} aria-hidden="true" />}
              {reviewing ? "Reviewing fixture" : assetLoadError ? "Retry source images" : !allAssetsDecoded ? "Loading source images" : reviewError ? "Retry vision review" : "Run AI review"}
            </button>
            <button type="button" className="caseproof-vision-quiet-button" onClick={reset} disabled={reviewing}><RotateCcw size={16} aria-hidden="true" /> Reset</button>
          </div>
        </div>
      ) : null}

      {stage === "ai_review" && selectedFixture && review ? (
        <div className="caseproof-vision-step">
          <div className="caseproof-vision-step-heading">
            <div>
              <span>2. AI Review</span>
              <h2>Suggestions linked to packet evidence</h2>
              <p>These are model suggestions, not a packet approval.</p>
            </div>
            <span className="caseproof-vision-badge caseproof-vision-badge--reviewed">Review completed</span>
          </div>
          <div className="caseproof-vision-telemetry" aria-label="Vision review telemetry">
            <span><Bot size={15} aria-hidden="true" /> {review.providerLabel}</span>
            <span>{review.modelLabel}</span>
            <span>{review.durationMs} ms</span>
            <span>{review.evaluationBaseline.configurationVersion}</span>
          </div>
          <FixtureImages fixture={selectedFixture} assetUrls={assetUrls} review={review} />
          <FieldSuggestionList fields={review.fieldSuggestions} />
          <ObservationList observations={review.observations} />
          <div className="caseproof-vision-actions">
            <button type="button" onClick={() => setStage("human_check")}><Eye size={17} aria-hidden="true" /> Continue to human check</button>
            <button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button>
          </div>
        </div>
      ) : null}

      {stage === "human_check" && selectedFixture && review ? (
        <div className="caseproof-vision-step">
          <div className="caseproof-vision-step-heading">
            <div>
              <span>3. Human Check</span>
              <h2>Confirm each requirement</h2>
              <p>Readiness uses these decisions only. The AI cannot approve a packet.</p>
            </div>
            <span className="caseproof-vision-badge caseproof-vision-badge--human">Human review required</span>
          </div>
          <FixtureImages fixture={selectedFixture} assetUrls={assetUrls} review={review} />
          <h3>Suggested fields</h3>
          <FieldSuggestionList
            fields={review.fieldSuggestions}
            decisions={decisions}
            onDecision={recordDecision}
          />
          <h3>Evidence observations</h3>
          <ObservationList
            observations={review.observations}
            decisions={decisions}
            onDecision={recordDecision}
          />
          <div className="caseproof-vision-actions">
            <button type="button" onClick={showPacketStatus} disabled={!allDecided}><ChevronRight size={17} aria-hidden="true" /> Continue to packet status</button>
            <button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button>
          </div>
        </div>
      ) : null}

      {stage === "packet_status" && review ? (
        <div className="caseproof-vision-step">
          <div className="caseproof-vision-step-heading">
            <div>
              <span>4. Packet Status</span>
              <h2>{readiness === "ready" ? "Packet is ready for human handoff" : "Packet is blocked"}</h2>
              <p>{readiness === "ready" ? "Every requirement was confirmed or marked not applicable." : "A missing or unclear requirement keeps this packet blocked."}</p>
            </div>
            <span className={`caseproof-vision-badge caseproof-vision-badge--${readiness}`}>{readiness}</span>
          </div>
          <FieldSuggestionList fields={review.fieldSuggestions} decisions={decisions} />
          <ObservationList observations={review.observations} decisions={decisions} />
          <div className="caseproof-vision-actions">
            <button type="button" onClick={showReadout}><CheckCircle2 size={17} aria-hidden="true" /> View readout</button>
            <button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("human_check")}><Eye size={16} aria-hidden="true" /> Change decisions</button>
          </div>
        </div>
      ) : null}

      {stage === "readout" && selectedFixture && review ? (
        <div className="caseproof-vision-step caseproof-vision-readout">
          <div className="caseproof-vision-step-heading">
            <div>
              <span>5. Readout</span>
              <h2>{readiness === "ready" ? "Synthetic packet ready" : "Synthetic packet remains blocked"}</h2>
              <p>Source images, model suggestions, and human decisions remain visible for this session only.</p>
            </div>
            <span className={`caseproof-vision-badge caseproof-vision-badge--${readiness}`}>{readiness}</span>
          </div>
          <div className="caseproof-vision-readout-chain" aria-label="Packet evidence chain">
            <span><ImageIcon size={17} aria-hidden="true" /> Captured</span>
            <ChevronRight size={16} aria-hidden="true" />
            <span><Sparkles size={17} aria-hidden="true" /> AI suggested</span>
            <ChevronRight size={16} aria-hidden="true" />
            <span><Eye size={17} aria-hidden="true" /> Human checked</span>
            <ChevronRight size={16} aria-hidden="true" />
            <span><ShieldCheck size={17} aria-hidden="true" /> {readiness}</span>
          </div>
          <FixtureImages fixture={selectedFixture} assetUrls={assetUrls} review={review} />
          <FieldSuggestionList fields={review.fieldSuggestions} decisions={decisions} />
          <ObservationList observations={review.observations} decisions={decisions} />
          <div className="caseproof-vision-actions">
            <button type="button" onClick={reset}><RotateCcw size={17} aria-hidden="true" /> Start a new synthetic review</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
