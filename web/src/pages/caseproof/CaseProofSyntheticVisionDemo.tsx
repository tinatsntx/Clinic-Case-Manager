import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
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
  SyntheticVisionFixture,
  SyntheticVisionHumanDecision,
  SyntheticVisionRegion,
  SyntheticVisionReview,
  SyntheticVisionReviewItem
} from "./CaseProofSyntheticVisionTypes";
import type { ImprovementEventDraft } from "../../improvement/sessionImprovementOutbox";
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

type DemoStage = "start" | "capture" | "classify" | "inspect" | "cross_check" | "human_review" | "packet_status";
type DecisionMap = Record<string, SyntheticVisionHumanDecision>;

const stages: Array<{ id: Exclude<DemoStage, "start">; label: string; icon: typeof ImageIcon }> = [
  { id: "capture", label: "Capture", icon: ImageIcon },
  { id: "classify", label: "Classify", icon: ScanLine },
  { id: "inspect", label: "Inspect", icon: Eye },
  { id: "cross_check", label: "Cross-check", icon: ClipboardCheck },
  { id: "human_review", label: "Human Review", icon: ShieldCheck },
  { id: "packet_status", label: "Packet Status", icon: CheckCircle2 }
];

const decisionLabels: Record<SyntheticVisionHumanDecision, string> = {
  confirm: "Confirm",
  missing: "Missing",
  unclear: "Unclear",
  not_applicable: "Not applicable"
};

const caseTypeLabels: Record<SyntheticVisionReview["classification"]["caseType"], string> = {
  single_crown: "Single crown",
  partial_denture: "Removable partial",
  implant_crown: "Implant crown",
  complete_denture: "Complete denture",
  unknown: "Unable to classify"
};

const actionByRequirement: Record<string, string> = {
  requested_return_date: "Request a return date",
  impression_quality: "Request a new impression",
  rx_consistency: "Request a corrected Rx",
  partial_design: "Request design clarification",
  complete_design: "Request setup or jaw-relation instructions",
  implant_parts_confirmed: "Request component verification",
  component_match: "Request component verification",
  arch_match: "Request Rx or model clarification"
};

function confidenceLabel(confidence: SyntheticVisionConfidenceBand): string {
  return confidence === "not_applicable" ? "Not applicable" : `${confidence[0].toUpperCase()}${confidence.slice(1)} confidence`;
}

function enumLabel(value: string): string {
  const label = value.replaceAll("_", " ");
  return `${label[0]?.toUpperCase() ?? ""}${label.slice(1)}`;
}

function humanItemKey(prefix: string, key: string): string {
  return `${prefix}:${key}`;
}

function citedEvidenceIds(item: { evidenceIds: string[] }): string[] {
  return Array.from(new Set(item.evidenceIds));
}

function evidenceDisplayLabel(evidenceId: string): string {
  const ordinal = evidenceId.match(/source-(\d+)$/u)?.[1];
  return ordinal ? `Source ${Number(ordinal)}` : "Cited source";
}

function reviewItems(review: SyntheticVisionReview): Array<{ decisionKey: string; item: SyntheticVisionReviewItem }> {
  return [
    ...review.requirements.map((item) => ({ decisionKey: humanItemKey("requirement", item.itemKey), item })),
    ...review.qualityFindings.map((item) => ({ decisionKey: humanItemKey("quality", item.itemKey), item })),
    ...review.crossChecks.map((item) => ({ decisionKey: humanItemKey("cross_check", item.itemKey), item }))
  ];
}

function humanDecisionKeys(review: SyntheticVisionReview): string[] {
  return [
    "classification",
    ...review.sourceClassifications.map((item) => humanItemKey("source", item.sourceId)),
    ...review.fieldSuggestions.map((item) => humanItemKey("field", item.fieldKey)),
    ...reviewItems(review).map(({ decisionKey }) => decisionKey)
  ];
}

export function reviewedDisposition(
  kind: "field" | "requirement" | "quality" | "cross_check",
  decision: SyntheticVisionHumanDecision | undefined,
  state: string,
  required: boolean
): "clear" | "blocked" {
  if (decision === "not_applicable") return required ? "blocked" : "clear";
  if (decision !== "confirm") return "blocked";
  if (kind === "field") return state === "detected" ? "clear" : "blocked";
  if (kind === "requirement") return state === "present" ? "clear" : "blocked";
  if (kind === "quality") return state === "not_observed" ? "clear" : "blocked";
  return state === "consistent" ? "clear" : "blocked";
}

function readinessFrom(review: SyntheticVisionReview | null, decisions: DecisionMap): "ready" | "blocked" {
  if (!review || decisions.classification !== "confirm" || review.classification.caseType === "unknown") return "blocked";
  const sourcesAreClear = review.sourceClassifications.every((source) =>
    decisions[humanItemKey("source", source.sourceId)] === "confirm" &&
    source.sourceType !== "unknown" && source.arch !== "unknown" && source.role !== "unknown" && source.confidenceBand !== "low"
  );
  const fieldsAreClear = review.fieldSuggestions.every((field) =>
    reviewedDisposition("field", decisions[humanItemKey("field", field.fieldKey)], field.value === "Not detected" ? "not_detected" : "detected", field.required) === "clear"
  );
  return sourcesAreClear && fieldsAreClear && reviewItems(review).every(({ decisionKey, item }) =>
    reviewedDisposition(
      item.itemKey.startsWith("quality:") ? "quality" : item.itemKey.startsWith("cross_check:") ? "cross_check" : "requirement",
      decisions[decisionKey],
      item.state,
      item.required
    ) === "clear"
  ) ? "ready" : "blocked";
}

function actionPlanFrom(review: SyntheticVisionReview | null, decisions: DecisionMap): string[] {
  if (!review) return [];
  const actions = new Set<string>();
  if (decisions.classification !== "confirm" || review.classification.caseType === "unknown") {
    actions.add("Request technician classification");
  }
  for (const source of review.sourceClassifications) {
    if (decisions[humanItemKey("source", source.sourceId)] !== "confirm" || source.sourceType === "unknown" ||
      source.arch === "unknown" || source.role === "unknown" || source.confidenceBand === "low") {
      actions.add("Request source classification review");
    }
  }
  for (const field of review.fieldSuggestions) {
    if (reviewedDisposition(
      "field",
      decisions[humanItemKey("field", field.fieldKey)],
      field.value === "Not detected" ? "not_detected" : "detected",
      field.required
    ) === "blocked") actions.add("Request human technician review");
  }
  for (const { decisionKey, item } of reviewItems(review)) {
    const kind = item.itemKey.startsWith("quality:") ? "quality" : item.itemKey.startsWith("cross_check:") ? "cross_check" : "requirement";
    if (reviewedDisposition(kind, decisions[decisionKey], item.state, item.required) === "blocked") {
      actions.add(actionByRequirement[item.requirementKey] ?? "Request human technician review");
    }
  }
  return [...actions];
}

function StageTracker({ stage }: { stage: DemoStage }) {
  const activeIndex = stages.findIndex((item) => item.id === stage);
  return (
    <ol className="caseproof-vision-stages" aria-label="Synthetic packet review stages">
      {stages.map((item, index) => {
        const Icon = item.icon;
        const state = index < activeIndex ? "complete" : index === activeIndex ? "active" : "pending";
        return <li key={item.id} data-state={state}><Icon size={16} aria-hidden="true" /><span>{item.label}</span></li>;
      })}
    </ol>
  );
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
  decisions: DecisionMap;
  onDecision: (decisionKey: string, decision: SyntheticVisionHumanDecision) => void;
  confirmLabel?: string;
  allowConfirm?: boolean;
}) {
  return (
    <fieldset className="caseproof-vision-decisions">
      <legend>{label}</legend>
      {(Object.keys(decisionLabels) as SyntheticVisionHumanDecision[]).map((decision) => (
        <button
          type="button"
          key={decision}
          aria-pressed={decisions[decisionKey] === decision}
          className={decisions[decisionKey] === decision ? "selected" : undefined}
          onClick={() => onDecision(decisionKey, decision)}
          disabled={decision === "confirm" && !allowConfirm}
        >
          {decision === "confirm" ? confirmLabel : decisionLabels[decision]}
        </button>
      ))}
    </fieldset>
  );
}

function EvidenceLinks({
  evidenceIds,
  onInspectEvidence
}: {
  evidenceIds: string[];
  onInspectEvidence: (evidenceId: string) => void;
}) {
  return <span className="caseproof-vision-evidence-links" aria-label="Cited evidence actions">{citedEvidenceIds({ evidenceIds }).map((evidenceId) => <button type="button" key={evidenceId} className="caseproof-vision-evidence-link" onClick={() => onInspectEvidence(evidenceId)}><Eye size={15} aria-hidden="true" /> Inspect {evidenceDisplayLabel(evidenceId)}</button>)}</span>;
}

function EvidenceBoard({
  fixture,
  review,
  assetUrls,
  selectedAssetId,
  onSelectedAsset,
  onAssetLoad,
  onAssetError,
  boardRef
}: {
  fixture: SyntheticVisionFixture;
  review?: SyntheticVisionReview | null;
  assetUrls: Record<string, string>;
  selectedAssetId: string | null;
  onSelectedAsset: (assetId: string) => void;
  onAssetLoad?: (assetId: string) => void;
  onAssetError?: (assetId: string) => void;
  boardRef?: RefObject<HTMLElement>;
}) {
  const selectedAsset = fixture.assets.find((asset) => asset.assetId === selectedAssetId) ?? fixture.assets[0];
  const sourceClassification = review?.sourceClassifications.find((item) => item.sourceId === selectedAsset.assetId);
  const regions = sourceClassification?.regions ?? [];
  const relatedItems = review ? [
    ...review.fieldSuggestions.filter((item) => citedEvidenceIds(item).includes(selectedAsset.evidenceId)),
    ...review.qualityFindings.filter((item) => item.evidenceIds.includes(selectedAsset.evidenceId)),
    ...review.crossChecks.filter((item) => item.evidenceIds.includes(selectedAsset.evidenceId))
  ] : [];

  return (
    <section ref={boardRef} className="caseproof-evidence-board" aria-label="Evidence board">
      <ul className="caseproof-evidence-queue" aria-label="Packet source images">
        {fixture.assets.map((asset, index) => (
          <li key={asset.assetId}><button
              type="button"
              aria-pressed={asset.assetId === selectedAsset.assetId}
              onClick={() => onSelectedAsset(asset.assetId)}
            >
              {assetUrls[asset.assetId] ? <img src={assetUrls[asset.assetId]} alt="" onLoad={() => onAssetLoad?.(asset.assetId)} onError={() => onAssetError?.(asset.assetId)} /> : <ImageIcon size={18} aria-hidden="true" />}
              <span>Source {index + 1}</span>
            </button></li>
        ))}
      </ul>
      <figure className="caseproof-evidence-image">
        {assetUrls[selectedAsset.assetId] ? (
          <div className="caseproof-evidence-image-frame">
            <img
              src={assetUrls[selectedAsset.assetId]}
              alt={`${selectedAsset.sourceLabel}, synthetic evidence source`}
              onLoad={() => onAssetLoad?.(selectedAsset.assetId)}
              onError={() => onAssetError?.(selectedAsset.assetId)}
            />
            {regions.map((region, index) => (
              <span
                key={`${region.x}-${region.y}-${index}`}
                className="caseproof-evidence-region"
                style={{ left: `${region.x / 10}%`, top: `${region.y / 10}%`, width: `${region.width / 10}%`, height: `${region.height / 10}%` }}
                aria-label={`Model evidence region ${index + 1}`}
              />
            ))}
          </div>
        ) : <div className="caseproof-vision-source-loading" role="status">Loading selected source</div>}
        <figcaption><strong>{selectedAsset.sourceLabel}</strong><span>Authenticated synthetic source</span></figcaption>
      </figure>
      <aside className="caseproof-evidence-findings" aria-live="polite">
        {sourceClassification ? (
          <>
            <h3>Source classification</h3>
            <dl>
              <div><dt>Type</dt><dd>{enumLabel(sourceClassification.sourceType)}</dd></div>
              <div><dt>Arch</dt><dd>{enumLabel(sourceClassification.arch)}</dd></div>
              <div><dt>Role</dt><dd>{enumLabel(sourceClassification.role)}</dd></div>
              <div><dt>Confidence</dt><dd>{confidenceLabel(sourceClassification.confidenceBand)}</dd></div>
            </dl>
          </>
        ) : <p>Select a source to inspect it before model review begins.</p>}
        {relatedItems.length ? <><h3>Evidence-linked findings</h3><ul>{relatedItems.map((item) => <li key={"itemKey" in item ? item.itemKey : item.fieldKey}>{item.label}: {"value" in item ? item.value : item.state.replaceAll("_", " ")}</li>)}</ul></> : null}
      </aside>
    </section>
  );
}

function ReviewItemList({
  title,
  items,
  prefix,
  decisions,
  onDecision,
  onInspectEvidence
}: {
  title: string;
  items: SyntheticVisionReviewItem[];
  prefix: string;
  decisions?: DecisionMap;
  onDecision?: (key: string, decision: SyntheticVisionHumanDecision) => void;
  onInspectEvidence?: (evidenceId: string) => void;
}) {
  if (!items.length) return null;
  return <section className="caseproof-vision-review-list" aria-label={title}><h3>{title}</h3>{items.map((item) => {
    const decisionKey = humanItemKey(prefix, item.itemKey);
    return <article key={item.itemKey} aria-label={item.label}><div><strong>{item.label}</strong><span>Evidence: {item.evidenceIds.map(evidenceDisplayLabel).join(", ")}</span></div><div><span className={`caseproof-vision-badge caseproof-vision-badge--${item.state}`}>{item.state.replaceAll("_", " ")}</span><span className="caseproof-vision-confidence">{confidenceLabel(item.confidenceBand)}</span>{onInspectEvidence ? <EvidenceLinks evidenceIds={item.evidenceIds} onInspectEvidence={onInspectEvidence} /> : null}</div>{decisions && onDecision ? <DecisionControls label={`${item.label} human decision`} decisionKey={decisionKey} decisions={decisions} onDecision={onDecision} /> : null}</article>;
  })}</section>;
}

function SourceClassificationList({
  review,
  decisions,
  onDecision,
  onInspectEvidence
}: {
  review: SyntheticVisionReview;
  decisions: DecisionMap;
  onDecision: (key: string, decision: SyntheticVisionHumanDecision) => void;
  onInspectEvidence: (evidenceId: string) => void;
}) {
  return <section className="caseproof-vision-review-list" aria-label="Source classifications"><h3>Source classifications</h3>{review.sourceClassifications.map((source) => {
    const decisionKey = humanItemKey("source", source.sourceId);
    const sourceLabel = `Source ${source.sourceId.replace(/^source-/u, "")}`;
    const canConfirm = source.sourceType !== "unknown" && source.arch !== "unknown" && source.role !== "unknown" && source.confidenceBand !== "low";
    return <article key={source.sourceId} aria-label={`${sourceLabel} classification`}><div><strong>{sourceLabel}</strong><span>{enumLabel(source.sourceType)} · {enumLabel(source.arch)} · {enumLabel(source.role)}</span></div><div><span className="caseproof-vision-confidence">{confidenceLabel(source.confidenceBand)}</span><EvidenceLinks evidenceIds={source.evidenceIds} onInspectEvidence={onInspectEvidence} /></div><DecisionControls label={`${sourceLabel} classification human decision`} decisionKey={decisionKey} decisions={decisions} onDecision={onDecision} confirmLabel="Confirm source" allowConfirm={canConfirm} /></article>;
  })}</section>;
}

function FieldSuggestionList({ fields, decisions, onDecision, onInspectEvidence }: { fields: SyntheticVisionReview["fieldSuggestions"]; decisions?: DecisionMap; onDecision?: (key: string, decision: SyntheticVisionHumanDecision) => void; onInspectEvidence?: (evidenceId: string) => void }) {
  return <section className="caseproof-vision-suggestions" aria-label="Extracted fields"><h3>Extracted fields</h3>{fields.map((field) => {
    const decisionKey = humanItemKey("field", field.fieldKey);
    return <article key={field.fieldKey} aria-label={`${field.label} field`}><span>{field.label}</span><strong>{field.value}</strong><small>Evidence: {citedEvidenceIds(field).map(evidenceDisplayLabel).join(", ")} ({confidenceLabel(field.confidenceBand)})</small>{onInspectEvidence ? <EvidenceLinks evidenceIds={field.evidenceIds} onInspectEvidence={onInspectEvidence} /> : null}{decisions && onDecision ? <DecisionControls label={`${field.label} human decision`} decisionKey={decisionKey} decisions={decisions} onDecision={onDecision} allowConfirm={field.value !== "Not detected"} confirmLabel="Confirm value" /> : null}</article>;
  })}</section>;
}

export function CaseProofSyntheticVisionDemo({ client }: CaseProofSyntheticVisionDemoProps) {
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
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [stage, setStage] = useState<DemoStage>("start");
  const [decisions, setDecisions] = useState<DecisionMap>({});
  const requestEpoch = useRef(0);
  const evidenceBoardRef = useRef<HTMLElement>(null);

  const clearSession = () => {
    requestEpoch.current += 1;
    setSelectedFixture(null); setReview(null); setReviewError(null); setDecisions({});
    setAssetUrls({}); setDecodedAssetIds({}); setAssetLoadError(null); setSelectedAssetId(null); setStage("start"); setReviewing(false);
  };

  const loadFixtures = async () => {
    setLoadingFixtures(true); setFixtureError(null);
    try {
      const result = await client.listFixtures();
      setFixtures(result.fixtures);
      if (!result.fixtures.length) setFixtureError("No synthetic packets are available right now.");
    } catch { setFixtureError("Synthetic packet sources could not be loaded. Try again."); }
    finally { setLoadingFixtures(false); }
  };

  useEffect(() => { clearSession(); void loadFixtures(); }, [client]);

  useEffect(() => {
    if (!selectedFixture) return;
    const epoch = requestEpoch.current;
    let active = true;
    const loadedUrls: string[] = [];
    setAssetUrls({}); setDecodedAssetIds({}); setAssetLoadError(null);
    void Promise.all(selectedFixture.assets.map(async (asset) => {
      const url = await client.loadAsset(selectedFixture.fixtureId, asset.assetId);
      if (!active || requestEpoch.current !== epoch) { if (url.startsWith("blob:")) URL.revokeObjectURL(url); return [asset.assetId, ""] as const; }
      loadedUrls.push(url); return [asset.assetId, url] as const;
    })).then((entries) => { if (active && requestEpoch.current === epoch) setAssetUrls(Object.fromEntries(entries)); }, () => {
      if (active && requestEpoch.current === epoch) setAssetLoadError("One or more authenticated fixture images could not be loaded.");
    });
    return () => { active = false; for (const url of loadedUrls) if (url.startsWith("blob:")) URL.revokeObjectURL(url); };
  }, [assetReloadKey, client, selectedFixture]);

  const allAssetsDecoded = selectedFixture ? selectedFixture.assets.every((asset) => decodedAssetIds[asset.assetId]) : false;
  const decisionKeys = review ? humanDecisionKeys(review) : [];
  const reviewedDecisionCount = decisionKeys.filter((key) => Boolean(decisions[key])).length;
  const allHumanItemsDecided = decisionKeys.length > 0 && reviewedDecisionCount === decisionKeys.length;
  const readiness = useMemo(() => readinessFrom(review, decisions), [review, decisions]);
  const actionPlan = useMemo(() => actionPlanFrom(review, decisions), [review, decisions]);

  const start = () => {
    const fixture = selectedFixture ?? fixtures[0];
    if (!fixture) return;
    requestEpoch.current += 1;
    setSelectedFixture(fixture); setSelectedAssetId(fixture.assets[0]?.assetId ?? null); setReview(null); setReviewError(null); setDecisions({}); setAssetReloadKey((value) => value + 1); setStage("capture");
  };

  const runReview = async () => {
    if (!selectedFixture || reviewing || !allAssetsDecoded) return;
    const fixtureId = selectedFixture.fixtureId;
    const assetVersion = selectedFixture.assetVersion;
    const epoch = requestEpoch.current;
    setReviewing(true); setReviewError(null);
    try {
      const result = await client.reviewFixture(fixtureId);
      if (requestEpoch.current !== epoch || result.schemaVersion !== "caseproof.syntheticDentalEvidenceReview.v2" || result.fixtureId !== fixtureId || result.assetVersion !== assetVersion || !result.humanReviewRequired || result.autonomousApprovalAllowed) return;
      setReview(result); setDecisions({}); setStage("classify");
    } catch {
      if (requestEpoch.current === epoch) { setReview(null); setReviewError("Vision review did not complete. No suggestions were created. Try again."); }
    } finally { if (requestEpoch.current === epoch) setReviewing(false); }
  };

  const recordDecision = (key: string, decision: SyntheticVisionHumanDecision) => setDecisions((current) => ({ ...current, [key]: decision }));
  const inspectEvidence = (evidenceId: string) => {
    const asset = selectedFixture?.assets.find((item) => item.evidenceId === evidenceId);
    if (!asset) return;
    setSelectedAssetId(asset.assetId);
    requestAnimationFrame(() => evidenceBoardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  };
  const reset = () => { clearSession(); };

  return <section className="caseproof-vision-demo" aria-labelledby="caseproof-vision-heading">
    <header className="caseproof-vision-header"><div><span className="eyebrow-label">Synthetic-only dental evidence intelligence</span><h1 id="caseproof-vision-heading">See AI identify the case and what it needs.</h1><p>The AI classifies each packet from its photos, identifies the evidence, and checks what that case requires. A person decides what counts.</p></div><span className="caseproof-vision-boundary"><ShieldCheck size={17} aria-hidden="true" /> Human review required</span></header>
    {stage !== "start" ? <StageTracker stage={stage} /> : null}
    {stage === "start" ? <section className="caseproof-vision-start"><div><Sparkles size={28} aria-hidden="true" /><h2>Choose a synthetic packet</h2><p>The queue stays neutral until the model reviews evidence. Nothing is uploaded or saved.</p></div><ul className="caseproof-vision-packet-queue" aria-label="Synthetic packet queue">{fixtures.map((fixture, index) => <li key={fixture.fixtureId}><button type="button" aria-pressed={selectedFixture?.fixtureId === fixture.fixtureId} onClick={() => setSelectedFixture(fixture)}><span>Packet {index + 1}</span><small>{fixture.assets.length} source images</small></button></li>)}</ul>{fixtureError ? <p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />{fixtureError}</p> : null}<button type="button" onClick={fixtureError ? () => void loadFixtures() : start} disabled={loadingFixtures || (!fixtureError && !fixtures.length)}>{loadingFixtures ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : fixtureError ? <RefreshCw size={17} aria-hidden="true" /> : <ScanLine size={17} aria-hidden="true" />}{fixtureError ? "Retry sources" : "Start AI packet review"}</button></section> : null}
    {stage === "capture" && selectedFixture ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>1. Capture</span><h2>{selectedFixture.packetLabel}</h2><p>Authenticated synthetic images are loaded into this browser session only.</p></div><span className={`caseproof-vision-badge${allAssetsDecoded ? " caseproof-vision-badge--captured" : assetLoadError ? " caseproof-vision-badge--blocked" : ""}`}>{allAssetsDecoded ? "Captured" : assetLoadError ? "Source unavailable" : "Loading sources"}</span></div><EvidenceBoard fixture={selectedFixture} assetUrls={assetUrls} selectedAssetId={selectedAssetId} onSelectedAsset={setSelectedAssetId} onAssetLoad={(id) => setDecodedAssetIds((items) => ({ ...items, [id]: true }))} onAssetError={() => setAssetLoadError("One or more authenticated fixture images could not be displayed. Retry the source images.")} />{assetLoadError || reviewError ? <p className="caseproof-vision-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{assetLoadError ?? reviewError}</p> : null}<div className="caseproof-vision-actions"><button type="button" onClick={assetLoadError ? () => setAssetReloadKey((value) => value + 1) : () => void runReview()} disabled={reviewing || (!assetLoadError && !allAssetsDecoded)}>{reviewing || (!assetLoadError && !allAssetsDecoded) ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : <Bot size={17} aria-hidden="true" />}{reviewing ? "Reviewing fixture" : assetLoadError ? "Retry source images" : !allAssetsDecoded ? "Loading source images" : reviewError ? "Retry vision review" : "Run AI review"}</button><button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button></div></section> : null}
    {stage === "classify" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>2. Classify</span><h2>Model classification needs human confirmation</h2><p>The requirement template remains closed until this classification is confirmed.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--human">Template gated</span></div><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} selectedAssetId={selectedAssetId} onSelectedAsset={setSelectedAssetId} boardRef={evidenceBoardRef} /><article className="caseproof-vision-classification"><span>Suggested case type</span><strong>{caseTypeLabels[review.classification.caseType]}</strong><small>Evidence: {review.classification.evidenceIds.map(evidenceDisplayLabel).join(", ")} ({confidenceLabel(review.classification.confidenceBand)})</small><EvidenceLinks evidenceIds={review.classification.evidenceIds} onInspectEvidence={inspectEvidence} /><DecisionControls label="Case type human decision" decisionKey="classification" decisions={decisions} onDecision={recordDecision} confirmLabel="Confirm case type" allowConfirm={review.classification.caseType !== "unknown"} /></article><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("inspect")} disabled={decisions.classification !== "confirm"}><ChevronRight size={17} aria-hidden="true" /> Continue to inspect</button><button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button></div></section> : null}
    {stage === "inspect" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>3. Inspect</span><h2>Inspect evidence and quality findings</h2><p>Source type and arch are model suggestions. Image colors are not classification rules.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--reviewed">Evidence linked</span></div><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} selectedAssetId={selectedAssetId} onSelectedAsset={setSelectedAssetId} boardRef={evidenceBoardRef} /><FieldSuggestionList fields={review.fieldSuggestions} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Quality findings" items={review.qualityFindings} prefix="quality" onInspectEvidence={inspectEvidence} /><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("cross_check")}><ChevronRight size={17} aria-hidden="true" /> Continue to cross-check</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("classify")}>Back to classify</button></div></section> : null}
    {stage === "cross_check" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>4. Cross-check</span><h2>Compare Rx and physical evidence</h2><p>Conflicts are surfaced for review. The model cannot resolve or approve them.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--human">Review required</span></div><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} selectedAssetId={selectedAssetId} onSelectedAsset={setSelectedAssetId} boardRef={evidenceBoardRef} /><ReviewItemList title="Cross-source checks" items={review.crossChecks} prefix="cross_check" onInspectEvidence={inspectEvidence} /><ReviewItemList title="Packet requirements" items={review.requirements} prefix="requirement" onInspectEvidence={inspectEvidence} /><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("human_review")}><ChevronRight size={17} aria-hidden="true" /> Continue to human review</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("inspect")}>Back to inspect</button></div></section> : null}
    {stage === "human_review" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>5. Human Review</span><h2>Set the packet record</h2><p>Only these fixed decisions control the final packet status and action plan.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--human">Human decision required</span></div><section className="caseproof-vision-review-progress" aria-label="Human review progress"><div><strong>{reviewedDecisionCount} of {decisionKeys.length} reviewed</strong><span>{allHumanItemsDecided ? "All decisions are selected for this session." : `${decisionKeys.length - reviewedDecisionCount} decisions remain.`}</span></div><progress aria-label="Human review completion" value={reviewedDecisionCount} max={decisionKeys.length}>{reviewedDecisionCount} of {decisionKeys.length}</progress></section><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} selectedAssetId={selectedAssetId} onSelectedAsset={setSelectedAssetId} boardRef={evidenceBoardRef} /><SourceClassificationList review={review} decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><FieldSuggestionList fields={review.fieldSuggestions} decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Requirements" items={review.requirements} prefix="requirement" decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Quality findings" items={review.qualityFindings} prefix="quality" decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Cross-source checks" items={review.crossChecks} prefix="cross_check" decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("packet_status")} disabled={!allHumanItemsDecided}><ChevronRight size={17} aria-hidden="true" /> Continue to packet status</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("cross_check")}>Back to cross-check</button></div></section> : null}
    {stage === "packet_status" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>6. Packet Status</span><h2>{readiness === "ready" ? "Packet ready for human handoff" : "Packet remains blocked"}</h2><p>{readiness === "ready" ? "Human decisions confirmed every required item." : "Missing, unclear, or unconfirmed evidence keeps the packet blocked."}</p></div><span className={`caseproof-vision-badge caseproof-vision-badge--${readiness}`}>{readiness}</span></div><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} selectedAssetId={selectedAssetId} onSelectedAsset={setSelectedAssetId} /><section className="caseproof-vision-action-plan" aria-label="Human-reviewed action plan"><h3>Action plan</h3>{actionPlan.length ? <ul>{actionPlan.map((action) => <li key={action}>{action}</li>)}</ul> : <p>No follow-up action is required by the recorded human decisions.</p>}</section><div className="caseproof-vision-actions"><button type="button" onClick={reset}><RotateCcw size={17} aria-hidden="true" /> Start a new synthetic review</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("human_review")}><Eye size={16} aria-hidden="true" /> Change decisions</button></div></section> : null}
  </section>;
}
