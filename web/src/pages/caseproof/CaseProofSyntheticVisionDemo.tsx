import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  Eye,
  ImageIcon,
  LoaderCircle,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import type {
  CaseProofSyntheticVisionDemoClient,
  SyntheticVisionConfidenceBand,
  SyntheticVisionEvidenceRegion,
  SyntheticVisionFixture,
  SyntheticVisionHumanDecision,
  SyntheticVisionAssetAcceptanceReceipt,
  SyntheticVisionTesterAssetAcceptanceEvidence,
  SyntheticVisionObservationReceipt,
  SyntheticVisionObservationSessionContext,
  SyntheticVisionRegion,
  SyntheticVisionReview,
  SyntheticVisionReviewItem
} from "./CaseProofSyntheticVisionTypes";
import type { ImprovementEventDraft } from "../../improvement/sessionImprovementOutbox";
import "./CaseProofSyntheticVisionDemo.css";

export type {
  CaseProofSyntheticVisionDemoClient,
  SyntheticVisionAssetAcceptanceReceipt,
  SyntheticVisionFixture,
  SyntheticVisionObservationReceipt,
  SyntheticVisionReview
} from "./CaseProofSyntheticVisionTypes";

interface CaseProofSyntheticVisionDemoProps {
  client: CaseProofSyntheticVisionDemoClient;
  onImprovementEvent?: (event: ImprovementEventDraft) => void;
  sessionMode?: "admin_facilitated" | "tester_controlled";
  /** Leaves the review when its runtime is unavailable. Omitted on the tester host. */
  onExit?: () => void;
}

type DemoStage = "start" | "capture" | "classify" | "inspect" | "cross_check" | "human_review" | "packet_status";
type FacilitatedSessionState = "idle" | "handoff" | "in_progress" | "checklist_complete";
type AssetAssessment = "acceptable" | "needs_revision" | "not_assessed";
type ComprehensionAssessment = "demonstrated" | "needs_review" | "not_assessed";
type DecisionMap = Record<string, SyntheticVisionHumanDecision>;
type EvidenceInspectHandler = (evidenceId: string, evidenceRegions: SyntheticVisionEvidenceRegion[]) => void;

interface ReviewedPacketResult {
  fixtureId: string;
  caseType: SyntheticVisionReview["classification"]["caseType"];
  readiness: "ready" | "blocked";
  actionPlan: string[];
  review: SyntheticVisionReview;
  decisions: DecisionMap;
}

interface ReviewedFollowUp {
  action: string;
  blockerLabels: string[];
  evidenceIds: string[];
  evidenceRegions: SyntheticVisionEvidenceRegion[];
}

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

const facilitatedFixtureIds = new Set([
  "synthetic-evidence-case-01-v2",
  "synthetic-evidence-case-02-v2",
  "synthetic-evidence-case-03-v2",
  "synthetic-evidence-case-04-v2"
]);

const comprehensionChecks = [
  { key: "human_authority", label: "Explains that AI suggests and a person determines packet status" },
  { key: "cited_evidence", label: "Finds the cited source image and highlighted evidence region" },
  { key: "case_family", label: "Explains the identified dental case family" },
  { key: "blocker", label: "Identifies the missing, unclear, or conflicting requirement" },
  { key: "packet_status", label: "Explains why the human-reviewed packet is ready or blocked" },
  { key: "next_action", label: "Finds the recommended next action" }
] as const;

function fixtureSetKey(fixtures: SyntheticVisionFixture[]): string {
  return fixtures.map((fixture) => `${fixture.fixtureId}:${fixture.assetVersion}:${fixture.assets.map((asset) => asset.assetId).join(",")}`).join("|");
}

function assetAssessmentKey(fixtureId: string, assetId: string): string {
  return `${fixtureId}:${assetId}`;
}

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

const reasonExplanations: Record<string, string> = {
  visible_text: "Readable prescription text supports this suggestion.",
  visible_anatomy: "Visible dental anatomy supports this classification.",
  visible_geometry: "The cited shape and geometry support this finding.",
  visible_component: "A visible component supports this finding.",
  visible_marking: "A visible design marking supports this finding.",
  quality_defect_visible: "A visible quality concern appears in the highlighted region.",
  required_evidence_absent: "The required evidence is not present in the packet.",
  sources_consistent: "The cited prescription and physical sources agree.",
  sources_conflict: "The cited prescription and physical sources do not agree.",
  insufficient_evidence: "The cited evidence is not clear enough for a reliable conclusion.",
  low_image_quality: "Image quality limits a reliable conclusion.",
  not_applicable: "This check does not apply to the suggested case type."
};

function reasonExplanation(reasonCode: string): string {
  return reasonExplanations[reasonCode] ?? "The suggestion is limited to the cited evidence shown here.";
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

function testerRequiredEvidenceIds(review: SyntheticVisionReview): string[] {
  const evidenceIds = new Set<string>();
  const addEvidence = (ids: string[]) => ids.forEach((id) => evidenceIds.add(id));

  review.sourceClassifications.forEach((source) => {
    if (
      source.sourceType === "unknown" ||
      source.arch === "unknown" ||
      source.role === "unknown" ||
      source.confidenceBand === "low"
    ) addEvidence(source.evidenceIds);
  });
  review.fieldSuggestions.forEach((field) => {
    if (field.required && (field.value === "Not detected" || field.confidenceBand === "low")) {
      addEvidence(field.evidenceIds);
    }
  });
  review.requirements.forEach((item) => {
    if (item.required && (item.state === "missing" || item.state === "unclear")) addEvidence(item.evidenceIds);
  });
  review.qualityFindings.forEach((item) => {
    if (item.state === "observed" || item.state === "unclear") addEvidence(item.evidenceIds);
  });
  review.crossChecks.forEach((item) => {
    if (item.state === "conflict" || item.state === "unclear") addEvidence(item.evidenceIds);
  });

  return [...evidenceIds];
}

function evidenceRegionsFor(review: SyntheticVisionReview, evidenceId: string): SyntheticVisionEvidenceRegion[] {
  return [
    ...review.classification.evidenceRegions,
    ...review.sourceClassifications.flatMap((source) => source.evidenceRegions),
    ...review.fieldSuggestions.flatMap((field) => field.evidenceRegions),
    ...reviewItems(review).flatMap(({ item }) => item.evidenceRegions)
  ].filter((reference) => reference.evidenceId === evidenceId);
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

function reviewedFollowUps(result: ReviewedPacketResult): ReviewedFollowUp[] {
  const followUps = new Map<string, { blockerLabels: Set<string>; evidenceIds: Set<string>; evidenceRegions: Map<string, SyntheticVisionEvidenceRegion> }>();
  const add = (action: string, blockerLabel: string, evidenceIds: string[], evidenceRegions: SyntheticVisionEvidenceRegion[]) => {
    const current = followUps.get(action) ?? { blockerLabels: new Set<string>(), evidenceIds: new Set<string>(), evidenceRegions: new Map<string, SyntheticVisionEvidenceRegion>() };
    current.blockerLabels.add(blockerLabel);
    evidenceIds.forEach((evidenceId) => current.evidenceIds.add(evidenceId));
    evidenceRegions.forEach((reference) => current.evidenceRegions.set(
      `${reference.evidenceId}:${reference.region.x}:${reference.region.y}:${reference.region.width}:${reference.region.height}`,
      reference
    ));
    followUps.set(action, current);
  };
  const { review, decisions } = result;

  if (decisions.classification !== "confirm" || review.classification.caseType === "unknown") {
    add("Request technician classification", "Case type needs review", review.classification.evidenceIds, review.classification.evidenceRegions);
  }
  review.sourceClassifications.forEach((source, index) => {
    if (
      decisions[humanItemKey("source", source.sourceId)] !== "confirm" ||
      source.sourceType === "unknown" ||
      source.arch === "unknown" ||
      source.role === "unknown" ||
      source.confidenceBand === "low"
    ) {
      add("Request source classification review", `Source ${index + 1} classification`, source.evidenceIds, source.evidenceRegions);
    }
  });
  review.fieldSuggestions.forEach((field) => {
    if (
      reviewedDisposition(
        "field",
        decisions[humanItemKey("field", field.fieldKey)],
        field.value === "Not detected" ? "not_detected" : "detected",
        field.required
      ) === "blocked"
    ) {
      add("Request human technician review", field.label, field.evidenceIds, field.evidenceRegions);
    }
  });
  reviewItems(review).forEach(({ decisionKey, item }) => {
    const kind = item.itemKey.startsWith("quality:")
      ? "quality"
      : item.itemKey.startsWith("cross_check:")
        ? "cross_check"
        : "requirement";
    if (reviewedDisposition(kind, decisions[decisionKey], item.state, item.required) === "blocked") {
      add(actionByRequirement[item.requirementKey] ?? "Request human technician review", item.label, item.evidenceIds, item.evidenceRegions);
    }
  });

  return result.actionPlan.map((action) => {
    const detail = followUps.get(action);
    return {
      action,
      blockerLabels: detail ? [...detail.blockerLabels] : [],
      evidenceIds: detail ? [...detail.evidenceIds] : [],
      evidenceRegions: detail ? [...detail.evidenceRegions.values()] : []
    };
  });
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

const testerTaskGuidance: Record<Exclude<DemoStage, "start">, { action: string; completion: string }> = {
  capture: {
    action: "Open each source image and make sure all five are visible before starting the AI review.",
    completion: "All five sources are loaded and the AI review action is available."
  },
  classify: {
    action: "Inspect the cited source, then decide whether the visible evidence supports the suggested case type.",
    completion: "The case type is confirmed from evidence, or the packet stays blocked for human review."
  },
  inspect: {
    action: "Compare the large source image with its source classification, extracted fields, and quality findings.",
    completion: "You can point to the source for each finding you will carry into cross-check."
  },
  cross_check: {
    action: "Compare the Rx evidence with the physical evidence and inspect every conflict or missing requirement.",
    completion: "Every surfaced conflict and packet requirement has been reviewed against its cited source."
  },
  human_review: {
    action: "Open every source and cited blocker, then choose one fixed human decision for every item.",
    completion: "All source inspections, blocker inspections, and fixed decisions are complete."
  },
  packet_status: {
    action: "Read the human-derived packet status, blockers, cited evidence, and next actions before continuing.",
    completion: "You can explain why the packet is ready or blocked and what must happen next."
  }
};

function TesterTaskGuide({
  stage,
  packetIndex,
  packetCount,
  remainingWork
}: {
  stage: Exclude<DemoStage, "start">;
  packetIndex: number;
  packetCount: number;
  remainingWork: string;
}) {
  const guidance = testerTaskGuidance[stage];
  return (
    <section
      className="caseproof-vision-task-guide"
      aria-label="Current review task"
    >
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {stages.find((item) => item.id === stage)?.label}. Packet {packetIndex} of {packetCount}. {remainingWork}.
      </span>
      <div>
        <span>Packet {packetIndex} of {packetCount} · {remainingWork}</span>
        <strong>Do this now</strong>
        <p>{guidance.action}</p>
      </div>
      <div>
        <strong>Done when</strong>
        <p>{guidance.completion}</p>
      </div>
      <p className="caseproof-vision-task-rule">
        <ShieldCheck size={16} aria-hidden="true" />
        Confirm only what the cited source visibly supports. Choose Missing or Unclear when it does not. Never confirm from the AI label alone.
      </p>
    </section>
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
    <fieldset className="caseproof-vision-decisions" data-decision-key={decisionKey} tabIndex={-1}>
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
  evidenceRegions,
  onInspectEvidence
}: {
  evidenceIds: string[];
  evidenceRegions: SyntheticVisionEvidenceRegion[];
  onInspectEvidence: EvidenceInspectHandler;
}) {
  return <span className="caseproof-vision-evidence-links" aria-label="Cited evidence actions">{citedEvidenceIds({ evidenceIds }).map((evidenceId) => <button type="button" key={evidenceId} className="caseproof-vision-evidence-link" onClick={() => onInspectEvidence(evidenceId, evidenceRegions)}><Eye size={15} aria-hidden="true" /> Inspect {evidenceDisplayLabel(evidenceId)}</button>)}</span>;
}

function EvidenceBoard({
  fixture,
  review,
  assetUrls,
  assetFailures,
  decodedAssets,
  assetRequestKey,
  selectedAssetId,
  focusedEvidenceRegions,
  onSelectedAsset,
  onAssetLoad,
  onSelectedAssetLoad,
  onAssetError,
  boardRef
}: {
  fixture: SyntheticVisionFixture;
  review?: SyntheticVisionReview | null;
  assetUrls: Record<string, string>;
  assetFailures?: Record<string, true>;
  decodedAssets?: Record<string, true>;
  assetRequestKey?: string;
  selectedAssetId: string | null;
  focusedEvidenceRegions?: SyntheticVisionEvidenceRegion[];
  onSelectedAsset: (assetId: string) => void;
  onAssetLoad?: (assetId: string, assetRequestKey: string) => void;
  onSelectedAssetLoad?: (assetId: string, assetRequestKey: string) => void;
  onAssetError?: (assetId: string, assetRequestKey: string) => void;
  boardRef?: RefObject<HTMLElement>;
}) {
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorZoom, setInspectorZoom] = useState(100);
  const openInspectorButtonRef = useRef<HTMLButtonElement>(null);
  const closeInspectorButtonRef = useRef<HTMLButtonElement>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const selectedAsset = fixture.assets.find((asset) => asset.assetId === selectedAssetId) ?? fixture.assets[0];
  const selectedAssetAvailable = Boolean(
    assetUrls[selectedAsset.assetId] && !assetFailures?.[selectedAsset.assetId]
  );
  const sourceClassification = review?.sourceClassifications.find((item) => item.sourceId === selectedAsset.assetId);
  const focusedRegions = focusedEvidenceRegions?.filter((item) => item.evidenceId === selectedAsset.evidenceId).map((item) => item.region) ?? [];
  const regions = focusedRegions.length ? focusedRegions : sourceClassification?.regions ?? [];
  const regionLabel = focusedRegions.length ? "Selected finding evidence region" : "Source classification evidence region";
  const relatedItems = review ? [
    ...review.fieldSuggestions.filter((item) => citedEvidenceIds(item).includes(selectedAsset.evidenceId)),
    ...review.qualityFindings.filter((item) => item.evidenceIds.includes(selectedAsset.evidenceId)),
    ...review.crossChecks.filter((item) => item.evidenceIds.includes(selectedAsset.evidenceId))
  ] : [];

  useEffect(() => {
    if (!inspectorOpen) return;
    const appRoot = document.getElementById("root");
    appRoot?.setAttribute("inert", "");
    document.body.classList.add("caseproof-modal-open");
    closeInspectorButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setInspectorOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(inspectorRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ) ?? []);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!inspectorRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      appRoot?.removeAttribute("inert");
      document.body.classList.remove("caseproof-modal-open");
      requestAnimationFrame(() => openInspectorButtonRef.current?.focus());
    };
  }, [inspectorOpen]);

  useEffect(() => {
    setInspectorOpen(false);
    setInspectorZoom(100);
  }, [selectedAsset.assetId]);

  useEffect(() => {
    if (!selectedAssetAvailable) setInspectorOpen(false);
  }, [selectedAssetAvailable]);

  const closeInspector = () => {
    setInspectorOpen(false);
  };

  const evidenceRegions = (className = "caseproof-evidence-region") => regions.length ? (
    <svg className={className} viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label={`${regionLabel} regions`}>
      {regions.map((region, index) => <rect
        key={`${region.x}-${region.y}-${index}`}
        aria-label={`${regionLabel} ${index + 1}`}
        x={region.x}
        y={region.y}
        width={region.width}
        height={region.height}
      />)}
    </svg>
  ) : null;

  return (
    <section ref={boardRef} className="caseproof-evidence-board" aria-label="Evidence board">
      <ul className="caseproof-evidence-queue" aria-label="Packet source images">
        {fixture.assets.map((asset, index) => (
          <li key={asset.assetId}><button
              type="button"
              aria-pressed={asset.assetId === selectedAsset.assetId}
              onClick={() => onSelectedAsset(asset.assetId)}
            >
              {assetUrls[asset.assetId] && !assetFailures?.[asset.assetId] ? <img src={assetUrls[asset.assetId]} alt="" onLoad={() => onAssetLoad?.(asset.assetId, assetRequestKey ?? "")} onError={() => onAssetError?.(asset.assetId, assetRequestKey ?? "")} /> : <ImageIcon size={18} aria-hidden="true" />}
              <span>Source {index + 1}</span>
              <small aria-hidden="true">{assetFailures?.[asset.assetId] ? "Unavailable" : decodedAssets?.[asset.assetId] ? "Ready" : assetUrls[asset.assetId] ? "Decoding" : "Loading"}</small>
            </button></li>
        ))}
      </ul>
      <figure className="caseproof-evidence-image">
        {assetFailures?.[selectedAsset.assetId] ? (
          <div className="caseproof-vision-source-loading caseproof-vision-source-loading--failed" role="alert">{selectedAsset.sourceLabel} could not be displayed.</div>
        ) : assetUrls[selectedAsset.assetId] ? (
          <div className="caseproof-evidence-image-frame">
            <div className="caseproof-evidence-image-canvas">
              <img
                src={assetUrls[selectedAsset.assetId]}
                alt={`${selectedAsset.sourceLabel}, synthetic evidence source`}
                onLoad={() => {
                  onAssetLoad?.(selectedAsset.assetId, assetRequestKey ?? "");
                  onSelectedAssetLoad?.(selectedAsset.assetId, assetRequestKey ?? "");
                }}
                onError={() => onAssetError?.(selectedAsset.assetId, assetRequestKey ?? "")}
              />
              {evidenceRegions()}
            </div>
          </div>
        ) : <div className="caseproof-vision-source-loading" role="status">Loading selected source</div>}
        <figcaption><span><strong>{selectedAsset.sourceLabel}</strong><span>{focusedRegions.length ? "Selected finding evidence" : sourceClassification ? "Source classification evidence" : "Authenticated synthetic source"}</span></span>{selectedAssetAvailable ? <button ref={openInspectorButtonRef} type="button" className="caseproof-vision-quiet-button" aria-label={`Open ${selectedAsset.sourceLabel} full size`} onClick={() => { setInspectorZoom(100); setInspectorOpen(true); }}><Maximize2 size={16} aria-hidden="true" /> Open full size</button> : null}</figcaption>
        <span className="sr-only" role="status" aria-label="Evidence region selection status">{focusedRegions.length ? `${focusedRegions.length} selected finding evidence region${focusedRegions.length === 1 ? "" : "s"} shown on ${selectedAsset.sourceLabel}.` : sourceClassification ? `Source classification evidence shown on ${selectedAsset.sourceLabel}.` : `No model evidence region selected on ${selectedAsset.sourceLabel}.`}</span>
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
      {inspectorOpen && selectedAssetAvailable ? createPortal(<div className="caseproof-evidence-inspector-backdrop"><section ref={inspectorRef} className="caseproof-evidence-inspector" role="dialog" aria-modal="true" aria-labelledby="caseproof-evidence-inspector-title"><header><div><span>Evidence inspector</span><h2 id="caseproof-evidence-inspector-title">{selectedAsset.sourceLabel}</h2></div><button ref={closeInspectorButtonRef} type="button" className="caseproof-vision-quiet-button" aria-label="Close full-size source" onClick={closeInspector}><X size={19} aria-hidden="true" /></button></header><div className="caseproof-evidence-inspector-toolbar" aria-label="Evidence image zoom controls"><button type="button" className="caseproof-vision-quiet-button" aria-label="Zoom out" disabled={inspectorZoom === 100} onClick={() => setInspectorZoom((value) => Math.max(100, value - 50))}><Minus size={17} aria-hidden="true" /></button><output aria-live="polite">{inspectorZoom}%</output><button type="button" className="caseproof-vision-quiet-button" aria-label="Zoom in" disabled={inspectorZoom === 200} onClick={() => setInspectorZoom((value) => Math.min(200, value + 50))}><Plus size={17} aria-hidden="true" /></button><span>{focusedRegions.length ? "Showing the selected finding" : sourceClassification ? "Showing classification evidence" : "No model region selected"}</span></div><div className="caseproof-evidence-inspector-viewport"><div className={`caseproof-evidence-inspector-canvas caseproof-evidence-inspector-canvas--zoom-${inspectorZoom}`}><img src={assetUrls[selectedAsset.assetId]} alt={`${selectedAsset.sourceLabel}, full-size synthetic evidence`} />{evidenceRegions("caseproof-evidence-region caseproof-evidence-region--inspector")}</div></div></section></div>, document.body) : null}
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
  onInspectEvidence?: EvidenceInspectHandler;
}) {
  if (!items.length) return null;
  return <section className="caseproof-vision-review-list" aria-label={title}><h3>{title}</h3>{items.map((item) => {
    const decisionKey = humanItemKey(prefix, item.itemKey);
    return <article key={item.itemKey} aria-label={item.label}><div><strong>{item.label}</strong><span>{reasonExplanation(item.reasonCode)}</span><span>Evidence: {item.evidenceIds.map(evidenceDisplayLabel).join(", ")}</span></div><div><span className={`caseproof-vision-badge caseproof-vision-badge--${item.state}`}>{item.state.replaceAll("_", " ")}</span><span className="caseproof-vision-confidence">{confidenceLabel(item.confidenceBand)}</span>{onInspectEvidence ? <EvidenceLinks evidenceIds={item.evidenceIds} evidenceRegions={item.evidenceRegions} onInspectEvidence={onInspectEvidence} /> : null}</div>{decisions && onDecision ? <DecisionControls label={`${item.label} human decision`} decisionKey={decisionKey} decisions={decisions} onDecision={onDecision} /> : null}</article>;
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
  onInspectEvidence: EvidenceInspectHandler;
}) {
  return <section className="caseproof-vision-review-list" aria-label="Source classifications"><h3>Source classifications</h3>{review.sourceClassifications.map((source) => {
    const decisionKey = humanItemKey("source", source.sourceId);
    const sourceLabel = `Source ${source.sourceId.replace(/^source-/u, "")}`;
    const canConfirm = source.sourceType !== "unknown" && source.arch !== "unknown" && source.role !== "unknown" && source.confidenceBand !== "low";
    return <article key={source.sourceId} aria-label={`${sourceLabel} classification`}><div><strong>{sourceLabel}</strong><span>{enumLabel(source.sourceType)} · {enumLabel(source.arch)} · {enumLabel(source.role)}</span></div><div><span className="caseproof-vision-confidence">{confidenceLabel(source.confidenceBand)}</span><EvidenceLinks evidenceIds={source.evidenceIds} evidenceRegions={source.evidenceRegions} onInspectEvidence={onInspectEvidence} /></div><DecisionControls label={`${sourceLabel} classification human decision`} decisionKey={decisionKey} decisions={decisions} onDecision={onDecision} confirmLabel="Confirm source" allowConfirm={canConfirm} /></article>;
  })}</section>;
}

function FieldSuggestionList({ fields, decisions, onDecision, onInspectEvidence }: { fields: SyntheticVisionReview["fieldSuggestions"]; decisions?: DecisionMap; onDecision?: (key: string, decision: SyntheticVisionHumanDecision) => void; onInspectEvidence?: EvidenceInspectHandler }) {
  return <section className="caseproof-vision-suggestions" aria-label="Extracted fields"><h3>Extracted fields</h3>{fields.map((field) => {
    const decisionKey = humanItemKey("field", field.fieldKey);
    return <article key={field.fieldKey} aria-label={`${field.label} field`}><span>{field.label}</span><strong>{field.value}</strong><small>Evidence: {citedEvidenceIds(field).map(evidenceDisplayLabel).join(", ")} ({confidenceLabel(field.confidenceBand)})</small>{onInspectEvidence ? <EvidenceLinks evidenceIds={field.evidenceIds} evidenceRegions={field.evidenceRegions} onInspectEvidence={onInspectEvidence} /> : null}{decisions && onDecision ? <DecisionControls label={`${field.label} human decision`} decisionKey={decisionKey} decisions={decisions} onDecision={onDecision} allowConfirm={field.value !== "Not detected"} confirmLabel="Confirm value" /> : null}</article>;
  })}</section>;
}

function CaseTypeContext({
  review,
  decision,
  onInspectEvidence,
  onChange
}: {
  review: SyntheticVisionReview;
  decision: SyntheticVisionHumanDecision | undefined;
  onInspectEvidence: EvidenceInspectHandler;
  onChange: () => void;
}) {
  return <section className="caseproof-vision-case-context" aria-label="Case type under review"><div><span>Case type under review</span><strong>{caseTypeLabels[review.classification.caseType]}</strong><small>{decision === "confirm" ? "Human confirmed" : "Human confirmation required"} - {confidenceLabel(review.classification.confidenceBand)}</small></div><EvidenceLinks evidenceIds={review.classification.evidenceIds} evidenceRegions={review.classification.evidenceRegions} onInspectEvidence={onInspectEvidence} /><button type="button" className="caseproof-vision-quiet-button" onClick={onChange}>Change case-type decision</button></section>;
}

function AiIntakeBrief({
  review,
  onInspectEvidence
}: {
  review: SyntheticVisionReview;
  onInspectEvidence: EvidenceInspectHandler;
}) {
  const recognizedSources = review.sourceClassifications.filter((source) =>
    source.sourceType !== "unknown" && source.role !== "unknown"
  );
  const detectedFields = review.fieldSuggestions.filter((field) => field.value !== "Not detected");
  const blockers = [
    ...review.requirements.filter((item) => item.state === "missing" || item.state === "unclear"),
    ...review.qualityFindings.filter((item) => item.state === "observed" || item.state === "unclear"),
    ...review.crossChecks.filter((item) => item.state === "conflict" || item.state === "unclear")
  ];

  return <section className="caseproof-ai-intake-brief" aria-label="AI intake brief">
    <header>
      <div><Bot size={20} aria-hidden="true" /><span><strong>AI intake brief</strong><small>Model suggestions from the displayed synthetic images</small></span></div>
      <span className="caseproof-vision-badge caseproof-vision-badge--human">Human check required</span>
    </header>
    <dl>
      <div><dt>Case family</dt><dd>AI suggests {caseTypeLabels[review.classification.caseType]}</dd><small>{confidenceLabel(review.classification.confidenceBand)}</small></div>
      <div><dt>Sources recognized</dt><dd>{recognizedSources.length} of {review.sourceClassifications.length}</dd><small>Type and packet role inferred</small></div>
      <div><dt>Rx fields found</dt><dd>{detectedFields.length}</dd><small>Bounded fields only</small></div>
      <div><dt>Possible blockers</dt><dd>{blockers.length}</dd><small>Missing, unclear, conflicting, or observed</small></div>
    </dl>
    <section aria-label="AI source inventory">
      <h3>What the AI sees in this packet</h3>
      <ul>{review.sourceClassifications.map((source) => <li key={source.sourceId}>
        <span><strong>{evidenceDisplayLabel(source.evidenceIds[0] ?? source.sourceId)}</strong><small>{enumLabel(source.sourceType)} · {enumLabel(source.arch)} · {enumLabel(source.role)}</small></span>
        {source.evidenceIds[0] ? <button type="button" className="caseproof-vision-evidence-link" onClick={() => onInspectEvidence(source.evidenceIds[0], source.evidenceRegions)}><Eye size={15} aria-hidden="true" /> View from brief</button> : null}
      </li>)}</ul>
    </section>
    <section aria-label="AI blocker summary">
      <h3>{blockers.length ? "What needs attention" : "No blocker suggested"}</h3>
      {blockers.length ? <ul>{blockers.map((item) => <li key={item.itemKey}>
        <span><strong>{item.label}</strong><small>{reasonExplanation(item.reasonCode)}</small></span>
        {item.evidenceIds[0] ? <button type="button" className="caseproof-vision-evidence-link" onClick={() => onInspectEvidence(item.evidenceIds[0], item.evidenceRegions)}><Eye size={15} aria-hidden="true" /> View evidence</button> : null}
      </li>)}</ul> : <p>The model found no missing, unclear, conflicting, or visible-quality blocker. A person must still inspect and decide every item.</p>}
    </section>
  </section>;
}

function FacilitatedAssetReviewer({
  client,
  fixtures,
  assessments,
  saving,
  onAssessment
}: {
  client: CaseProofSyntheticVisionDemoClient;
  fixtures: SyntheticVisionFixture[];
  assessments: Record<string, AssetAssessment>;
  saving: boolean;
  onAssessment: (key: string, value: AssetAssessment | "") => void;
}) {
  const sources = useMemo(() => fixtures.flatMap((fixture, fixtureIndex) =>
    fixture.assets.map((asset, assetIndex) => ({ fixture, fixtureIndex, asset, assetIndex }))
  ), [fixtures]);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const source = sources[sourceIndex];
  const assessmentKey = source ? assetAssessmentKey(source.fixture.fixtureId, source.asset.assetId) : "";
  const currentAssessment = assessmentKey ? assessments[assessmentKey] : undefined;
  const assessedCount = sources.filter(({ fixture, asset }) => Boolean(assessments[assetAssessmentKey(fixture.fixtureId, asset.assetId)])).length;

  useEffect(() => {
    if (!source) return;
    let active = true;
    let loadedUrl: string | null = null;
    setImageUrl(null);
    setImageReady(false);
    setImageFailed(false);
    void (async () => {
      try {
        const url = await client.loadAsset(source.fixture.fixtureId, source.asset.assetId);
        if (typeof url !== "string" || !url) throw new Error("synthetic_asset_unavailable");
        if (!active) {
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
          return;
        }
        loadedUrl = url;
        setImageUrl(url);
      } catch {
        if (active) {
          setImageFailed(true);
          if (currentAssessment) onAssessment(assessmentKey, "");
        }
      }
    })();
    return () => {
      active = false;
      if (loadedUrl?.startsWith("blob:")) URL.revokeObjectURL(loadedUrl);
    };
  }, [client, reloadKey, source]);

  useEffect(() => {
    setExpanded(false);
    setZoom(1);
  }, [sourceIndex]);

  useEffect(() => {
    if (!expanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [expanded]);

  if (!source) return <p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />No synthetic images are available for acceptance review.</p>;

  const chooseAssessment = (assessment: AssetAssessment) => {
    onAssessment(assessmentKey, assessment);
    if (sourceIndex < sources.length - 1) setSourceIndex((index) => index + 1);
  };

  const sourceName = `Packet ${source.fixtureIndex + 1}, source ${source.assetIndex + 1}`;
  return <div className="caseproof-vision-asset-reviewer">
    <div className="caseproof-vision-asset-reviewer-heading" aria-live="polite">
      <div><strong>Image {sourceIndex + 1} of {sources.length}</strong><span>{sourceName}</span></div>
      <span>{assessedCount} of {sources.length} assessed</span>
    </div>
    <div className="caseproof-vision-asset-reviewer-body">
      <figure>
        <div className="caseproof-vision-asset-reviewer-image">
          {!imageUrl && !imageFailed ? <span role="status"><LoaderCircle className="caseproof-vision-spin" size={22} aria-hidden="true" /> Loading synthetic image</span> : null}
          {imageUrl && !imageFailed ? <button type="button" className="caseproof-vision-asset-expand" onClick={() => setExpanded(true)} aria-label={`Inspect ${sourceName} full size`}><img src={imageUrl} alt={`${sourceName}, synthetic image under acceptance review`} onLoad={() => { setImageReady(true); setImageFailed(false); }} onError={() => { setImageReady(false); setImageFailed(true); if (currentAssessment) onAssessment(assessmentKey, ""); }} /><span><Maximize2 size={16} aria-hidden="true" /> Inspect full size</span></button> : null}
          {imageFailed ? <div role="alert"><CircleAlert size={22} aria-hidden="true" /><strong>Image unavailable</strong><span>Mark it not assessed or retry the authenticated synthetic source.</span><button type="button" className="caseproof-vision-quiet-button" onClick={() => setReloadKey((value) => value + 1)} disabled={saving}><RefreshCw size={16} aria-hidden="true" /> Retry image</button></div> : null}
        </div>
        <figcaption>Assess the visible synthetic image itself. The choice remains in this browser until the aggregate outcome is recorded.</figcaption>
      </figure>
      <div className="caseproof-vision-asset-reviewer-controls">
        <div role="group" aria-label={`${sourceName} image assessment`}>
          <button type="button" aria-pressed={currentAssessment === "acceptable"} onClick={() => chooseAssessment("acceptable")} disabled={saving || !imageReady}><CheckCircle2 size={17} aria-hidden="true" /> Acceptable</button>
          <button type="button" aria-pressed={currentAssessment === "needs_revision"} onClick={() => chooseAssessment("needs_revision")} disabled={saving || !imageReady}><CircleAlert size={17} aria-hidden="true" /> Needs revision</button>
          <button type="button" aria-pressed={currentAssessment === "not_assessed"} onClick={() => chooseAssessment("not_assessed")} disabled={saving}>Not assessed</button>
        </div>
        <div className="caseproof-vision-asset-reviewer-navigation">
          <button type="button" className="caseproof-vision-quiet-button" onClick={() => setSourceIndex((index) => Math.max(0, index - 1))} disabled={saving || sourceIndex === 0}><ChevronLeft size={17} aria-hidden="true" /> Previous image</button>
          <button type="button" className="caseproof-vision-quiet-button" onClick={() => setSourceIndex((index) => Math.min(sources.length - 1, index + 1))} disabled={saving || sourceIndex === sources.length - 1}>Next image <ChevronRight size={17} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
    <ol className="caseproof-vision-asset-jump-list" aria-label="Synthetic image review progress">
      {sources.map((candidate, index) => {
        const key = assetAssessmentKey(candidate.fixture.fixtureId, candidate.asset.assetId);
        const assessment = assessments[key];
        const label = `Image ${index + 1}, packet ${candidate.fixtureIndex + 1}, source ${candidate.assetIndex + 1}`;
        return <li key={key}><button type="button" aria-current={index === sourceIndex ? "step" : undefined} aria-label={`${label}${assessment ? `, ${assessment.replace("_", " ")}` : ", not reviewed"}`} data-assessment={assessment ?? "pending"} onClick={() => setSourceIndex(index)} disabled={saving}><span>{index + 1}</span><small>P{candidate.fixtureIndex + 1}</small></button></li>;
      })}
    </ol>
    {expanded && imageUrl && imageReady ? createPortal(
      <div className="caseproof-vision-asset-inspector-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpanded(false); }}>
        <section className="caseproof-vision-asset-inspector" role="dialog" aria-modal="true" aria-label={`${sourceName} full-size inspection`}>
          <header><div><strong>{sourceName}</strong><span>Image {sourceIndex + 1} of {sources.length}</span></div><div role="group" aria-label="Image zoom controls"><button type="button" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(1, value - 0.5))} disabled={zoom <= 1}><Minus size={18} aria-hidden="true" /></button><span>{Math.round(zoom * 100)}%</span><button type="button" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(3, value + 0.5))} disabled={zoom >= 3}><Plus size={18} aria-hidden="true" /></button><button type="button" aria-label="Close full-size inspection" onClick={() => setExpanded(false)}><X size={19} aria-hidden="true" /></button></div></header>
          <div className="caseproof-vision-asset-inspector-canvas"><img className={`caseproof-vision-asset-zoom-${Math.round(zoom * 100)}`} src={imageUrl} alt={`${sourceName}, full-size synthetic image`} /></div>
          <footer>Inspect the image closely, then close this view to record the fixed assessment.</footer>
        </section>
      </div>,
      document.body
    ) : null}
  </div>;
}

function FacilitatedSessionChecklist({
  assetAcceptanceReceipt,
  comprehensionAssessments,
  complete,
  ready,
  receipt,
  saving,
  error,
  onComprehensionAssessment,
  onComplete,
  onRefresh
}: {
  assetAcceptanceReceipt: SyntheticVisionAssetAcceptanceReceipt;
  comprehensionAssessments: Record<string, ComprehensionAssessment>;
  complete: boolean;
  ready: boolean;
  receipt: SyntheticVisionObservationReceipt | null;
  saving: boolean;
  error: string | null;
  onComprehensionAssessment: (key: string, value: ComprehensionAssessment | "") => void;
  onComplete: () => void;
  onRefresh: () => void;
}) {
  if (complete) {
    return <section className="caseproof-vision-facilitated-summary" aria-label="Facilitated session summary">
      <div><CheckCircle2 size={22} aria-hidden="true" /><div><h4>Owner-attested synthetic observation recorded</h4><p>The server saved only fixed aggregate counts and explicit safety boundaries. Workflow completion was not server-verified.</p></div></div>
      <dl>
        <div><dt>Images acceptable</dt><dd>{receipt?.assetAssessmentCounts.acceptable ?? 0} of 20</dd></div>
        <div><dt>Images needing revision</dt><dd>{receipt?.assetAssessmentCounts.needsRevision ?? 0}</dd></div>
        <div><dt>Concepts demonstrated</dt><dd>{receipt?.comprehensionAssessmentCounts.demonstrated ?? 0} of 6</dd></div>
        <div><dt>Concepts needing review</dt><dd>{receipt?.comprehensionAssessmentCounts.needsReview ?? 0}</dd></div>
      </dl>
      <p>Owner-selected context: {receipt?.sessionContext === "unfamiliar_dental_tester_observed" ? "unfamiliar dental tester observed" : "assisted rehearsal"}. Tester identity is not verified or recorded. Outside-lab validation is not claimed; PHI and production use remain closed.</p>
      {receipt ? <p role="status">Receipt {receipt.receiptId.slice(0, 8)} · {receipt.status === "recorded" ? "Open owner-attested synthetic observation" : "Closed synthetic-only"}</p> : null}
      {error ? <><p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />{error}</p><button type="button" className="caseproof-vision-quiet-button" onClick={onRefresh} disabled={saving}><RefreshCw size={16} aria-hidden="true" /> Refresh observation status</button></> : null}
    </section>;
  }

  return <section className="caseproof-vision-facilitated-checklist" aria-label="Facilitated session checklist">
    <div><h4>Record fixed session checks</h4><p>Tina keeps control of this admin browser while the tester directs the review. These choices stay in memory and do not change packet decisions or readiness.</p></div>
    <section className="caseproof-vision-asset-acceptance-result caseproof-vision-asset-acceptance-result--accepted" aria-label="Accepted synthetic asset set"><ShieldCheck size={18} aria-hidden="true" /><span><strong>Accepted asset set remains fixed</strong><small>{assetAcceptanceReceipt.assetAssessmentCounts.acceptable} acceptable · {assetAcceptanceReceipt.assetAssessmentCounts.needsRevision} needing revision · {assetAcceptanceReceipt.assetAssessmentCounts.notAssessed} not assessed</small><small>Manifest {assetAcceptanceReceipt.assetManifestSha256.slice(0, 12)} · change requires a separately versioned asset set</small></span></section>
    <fieldset><legend>Tester comprehension</legend><div className="caseproof-vision-comprehension-list">
      {comprehensionChecks.map(({ key, label }) => <label key={key}><span>{label}</span><select disabled={saving} aria-label={`${label} assessment`} value={comprehensionAssessments[key] ?? ""} onChange={(event) => onComprehensionAssessment(key, event.target.value as ComprehensionAssessment | "")}><option value="">Choose</option><option value="demonstrated">Demonstrated</option><option value="needs_review">Needs review</option><option value="not_assessed">Not assessed</option></select></label>)}
    </div></fieldset>
    <p className="caseproof-vision-observed-boundary">This checklist collects no identity, notes, free text, raw AI output, or per-item saved answers. Recording saves only aggregate counts. Fixture-only AI requests still use allowlisted synthetic images with provider storage disabled.</p>
    {error ? <p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />{error}</p> : null}
    <button type="button" onClick={onComplete} disabled={!ready || saving}>{saving ? <LoaderCircle className="caseproof-vision-spin" size={16} aria-hidden="true" /> : <ClipboardCheck size={16} aria-hidden="true" />} {saving ? "Recording outcome" : "Record facilitated outcome"}</button>
  </section>;
}

export function CaseProofSyntheticVisionDemo({
  client,
  sessionMode = "admin_facilitated",
  onExit
}: CaseProofSyntheticVisionDemoProps) {
  const [fixtures, setFixtures] = useState<SyntheticVisionFixture[]>([]);
  const [fixtureError, setFixtureError] = useState<string | null>(null);
  const [selectedFixture, setSelectedFixture] = useState<SyntheticVisionFixture | null>(null);
  const [review, setReview] = useState<SyntheticVisionReview | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [loadingFixtures, setLoadingFixtures] = useState(true);
  const [runtimeReadiness, setRuntimeReadiness] = useState<"checking" | "ready" | "unavailable">("checking");
  const [reviewing, setReviewing] = useState(false);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [decodedAssetIds, setDecodedAssetIds] = useState<Record<string, true>>({});
  const [failedAssetIds, setFailedAssetIds] = useState<Record<string, true>>({});
  const [assetLoadError, setAssetLoadError] = useState<string | null>(null);
  const [assetReloadKey, setAssetReloadKey] = useState(0);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [focusedEvidenceRegions, setFocusedEvidenceRegions] = useState<SyntheticVisionEvidenceRegion[]>([]);
  const [stage, setStage] = useState<DemoStage>("start");
  const [decisions, setDecisions] = useState<DecisionMap>({});
  const [reviewedPackets, setReviewedPackets] = useState<Record<string, ReviewedPacketResult>>({});
  const [facilitatedSessionState, setFacilitatedSessionState] = useState<FacilitatedSessionState>("idle");
  const [facilitatedFixtureKey, setFacilitatedFixtureKey] = useState<string | null>(null);
  const [assetAssessments, setAssetAssessments] = useState<Record<string, AssetAssessment>>({});
  const [comprehensionAssessments, setComprehensionAssessments] = useState<Record<string, ComprehensionAssessment>>({});
  const [facilitatedSessionContext, setFacilitatedSessionContext] = useState<SyntheticVisionObservationSessionContext>("unfamiliar_dental_tester_observed");
  const [ownerAttestedObservedSession, setOwnerAttestedObservedSession] = useState(false);
  const [ownerAttestedAssetAssessment, setOwnerAttestedAssetAssessment] = useState(false);
  const [assetAcceptanceReceipt, setAssetAcceptanceReceipt] = useState<SyntheticVisionAssetAcceptanceReceipt | null>(null);
  const [assetAcceptanceStatus, setAssetAcceptanceStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [assetAcceptanceSaving, setAssetAcceptanceSaving] = useState(false);
  const [assetAcceptanceError, setAssetAcceptanceError] = useState<string | null>(null);
  const [admissionEvidenceStatus, setAdmissionEvidenceStatus] = useState<"idle" | "copying" | "copied" | "unavailable">("idle");
  const [observationReceipt, setObservationReceipt] = useState<SyntheticVisionObservationReceipt | null>(null);
  const [observationAccess, setObservationAccess] = useState<"loading" | "ready" | "missing" | "unavailable">("loading");
  const [observationSaving, setObservationSaving] = useState(false);
  const [observationError, setObservationError] = useState<string | null>(null);
  const [inspectedAssets, setInspectedAssets] = useState<Record<string, true>>({});
  const [inspectedEvidence, setInspectedEvidence] = useState<Record<string, true>>({});
  const requestEpoch = useRef(0);
  const currentAssetRequestKey = useRef("");
  const evidenceBoardRef = useRef<HTMLElement>(null);
  const assetRequestKey = selectedFixture
    ? `${selectedFixture.fixtureId}:${assetReloadKey}`
    : `none:${assetReloadKey}`;
  currentAssetRequestKey.current = assetRequestKey;

  const clearActivePacket = () => {
    requestEpoch.current += 1;
    setSelectedFixture(null); setReview(null); setReviewError(null); setDecisions({});
    setAssetUrls({}); setDecodedAssetIds({}); setFailedAssetIds({}); setAssetLoadError(null); setSelectedAssetId(null); setFocusedEvidenceRegions([]); setStage("start"); setReviewing(false);
  };

  const clearSession = () => {
    clearActivePacket();
    setReviewedPackets({});
    setFacilitatedSessionState("idle");
    setFacilitatedFixtureKey(null);
    setAssetAssessments({});
    setComprehensionAssessments({});
    setOwnerAttestedAssetAssessment(false);
    setAdmissionEvidenceStatus("idle");
    setInspectedAssets({});
    setInspectedEvidence({});
  };

  const loadFixtures = async () => {
    setLoadingFixtures(true); setFixtureError(null);
    try {
      const result = await client.listFixtures();
      if (
        result.fixtures.length !== 4 ||
        result.fixtures.some((fixture) => !facilitatedFixtureIds.has(fixture.fixtureId) || fixture.assets.length !== 5) ||
        new Set(result.fixtures.map((fixture) => fixture.fixtureId)).size !== 4
      ) {
        setFixtures([]);
        setFixtureError("The four-packet synthetic set is unavailable right now.");
        return;
      }
      setFixtures(result.fixtures);
    } catch { setFixtures([]); setFixtureError("Synthetic packet sources could not be loaded. Try again."); }
    finally { setLoadingFixtures(false); }
  };

  const initializeEntry = async () => {
    setRuntimeReadiness("checking");
    setLoadingFixtures(true);
    setFixtureError(null);
    setFixtures([]);
    try {
      await client.checkReadiness();
      setRuntimeReadiness("ready");
      await loadFixtures();
    } catch {
      setRuntimeReadiness("unavailable");
      setLoadingFixtures(false);
    }
  };

  useEffect(() => { clearSession(); void initializeEntry(); }, [client]);

  useEffect(() => {
    let active = true;
    if (sessionMode !== "admin_facilitated") return;
    if (!client.getFacilitatedObservation || !client.prepareFacilitatedObservationScope || !client.recordFacilitatedObservation || !client.closeFacilitatedObservation || !client.getAssetAcceptance || !client.recordAssetAcceptance) {
      setObservationAccess("unavailable");
      setAssetAcceptanceStatus("unavailable");
      return;
    }
    setObservationAccess("loading");
    setObservationError(null);
    setAssetAcceptanceStatus("loading");
    setAssetAcceptanceError(null);
    void client.getFacilitatedObservation().then(
      (access) => {
        if (active) {
          setObservationReceipt(access.receipt);
          setObservationAccess(access.scopeStatus === "ready" ? "ready" : "missing");
        }
      },
      () => { if (active) { setObservationAccess("unavailable"); setObservationError("The facilitated observation receipt could not be loaded."); } }
    );
    void client.getAssetAcceptance().then(
      (receipt) => { if (active) { setAssetAcceptanceReceipt(receipt); setAssetAcceptanceStatus("ready"); } },
      () => { if (active) { setAssetAcceptanceStatus("unavailable"); setAssetAcceptanceError("Synthetic asset acceptance could not be loaded."); } }
    );
    return () => { active = false; };
  }, [client, sessionMode]);

  const refreshFacilitatedObservation = async () => {
    if (!client.getFacilitatedObservation) return;
    setObservationSaving(true); setObservationError(null);
    try {
      const access = await client.getFacilitatedObservation();
      setObservationReceipt(access.receipt);
      setObservationAccess(access.scopeStatus === "ready" ? "ready" : "missing");
    } catch {
      setObservationAccess("unavailable");
      setObservationError("The facilitated observation receipt could not be loaded.");
    } finally { setObservationSaving(false); }
  };

  const refreshAssetAcceptance = async () => {
    if (!client.getAssetAcceptance) return;
    setAssetAcceptanceSaving(true); setAssetAcceptanceError(null);
    try {
      setAssetAcceptanceReceipt(await client.getAssetAcceptance());
      setAssetAcceptanceStatus("ready");
    } catch {
      setAssetAcceptanceStatus("unavailable");
      setAssetAcceptanceError("Synthetic asset acceptance could not be loaded.");
    } finally { setAssetAcceptanceSaving(false); }
  };

  const prepareFacilitatedObservationScope = async () => {
    if (!client.prepareFacilitatedObservationScope || !client.getFacilitatedObservation) return;
    setObservationSaving(true); setObservationError(null);
    try {
      await client.prepareFacilitatedObservationScope();
      const access = await client.getFacilitatedObservation();
      if (access.scopeStatus !== "ready") throw new Error("scope_not_ready");
      setObservationReceipt(access.receipt);
      setObservationAccess("ready");
      if (client.getAssetAcceptance) {
        setAssetAcceptanceReceipt(await client.getAssetAcceptance());
        setAssetAcceptanceStatus("ready");
      }
    } catch {
      setObservationAccess("unavailable");
      setObservationError("The synthetic trial workspace could not be prepared. Refresh access before retrying.");
    } finally { setObservationSaving(false); }
  };

  useEffect(() => { setFocusedEvidenceRegions([]); }, [stage]);

  useEffect(() => {
    if (!selectedFixture) return;
    const epoch = requestEpoch.current;
    let active = true;
    const loadedUrls: string[] = [];
    setAssetUrls({}); setDecodedAssetIds({}); setFailedAssetIds({}); setAssetLoadError(null);
    void Promise.allSettled(selectedFixture.assets.map(async (asset) => ({
      assetId: asset.assetId,
      url: await client.loadAsset(selectedFixture.fixtureId, asset.assetId)
    }))).then((results) => {
      if (!active || requestEpoch.current !== epoch) {
        for (const result of results) {
          if (result.status === "fulfilled" && result.value.url.startsWith("blob:")) URL.revokeObjectURL(result.value.url);
        }
        return;
      }
      const urls: Record<string, string> = {};
      const failures: Record<string, true> = {};
      results.forEach((result, index) => {
        const asset = selectedFixture.assets[index];
        if (!asset) return;
        if (result.status === "fulfilled") {
          urls[asset.assetId] = result.value.url;
          loadedUrls.push(result.value.url);
        } else {
          failures[asset.assetId] = true;
        }
      });
      setAssetUrls(urls);
      setFailedAssetIds(failures);
      const failedSources = selectedFixture.assets
        .map((asset, index) => failures[asset.assetId] ? `Source ${index + 1}` : null)
        .filter((label): label is string => Boolean(label));
      if (failedSources.length) {
        setAssetLoadError(`${failedSources.join(", ")} could not be loaded. Other available sources remain visible.`);
      }
    });
    return () => { active = false; for (const url of loadedUrls) if (url.startsWith("blob:")) URL.revokeObjectURL(url); };
  }, [assetReloadKey, client, selectedFixture]);

  const allAssetsDecoded = selectedFixture ? selectedFixture.assets.every((asset) => decodedAssetIds[asset.assetId]) : false;
  const decisionKeys = review ? humanDecisionKeys(review) : [];
  const reviewedDecisionCount = decisionKeys.filter((key) => Boolean(decisions[key])).length;
  const allHumanItemsDecided = decisionKeys.length > 0 && reviewedDecisionCount === decisionKeys.length;
  const testerEvidenceIds = useMemo(() => review ? testerRequiredEvidenceIds(review) : [], [review]);
  const inspectedAssetCount = selectedFixture
    ? selectedFixture.assets.filter((asset) => inspectedAssets[`${selectedFixture.fixtureId}:${asset.assetId}`]).length
    : 0;
  const inspectedEvidenceCount = selectedFixture
    ? testerEvidenceIds.filter((evidenceId) => inspectedEvidence[`${selectedFixture.fixtureId}:${evidenceId}`]).length
    : 0;
  const allSourcesInspected = Boolean(selectedFixture) && inspectedAssetCount === selectedFixture?.assets.length;
  const allRequiredEvidenceInspected = inspectedEvidenceCount === testerEvidenceIds.length;
  const classificationEvidenceInspected = selectedFixture && review
    ? review.classification.evidenceIds.every((evidenceId) =>
        inspectedEvidence[`${selectedFixture.fixtureId}:classification:${evidenceId}`]
      )
    : false;
  const humanEvidenceReady = allSourcesInspected && allRequiredEvidenceInspected && !assetLoadError;
  const remainingSourceCount = Math.max(0, (selectedFixture?.assets.length ?? 0) - inspectedAssetCount);
  const remainingEvidenceCount = Math.max(0, testerEvidenceIds.length - inspectedEvidenceCount);
  const remainingDecisionCount = Math.max(0, decisionKeys.length - reviewedDecisionCount);
  const nextUninspectedAsset = selectedFixture?.assets.find(
    (asset) => !inspectedAssets[`${selectedFixture.fixtureId}:${asset.assetId}`]
  );
  const nextUninspectedEvidenceId = selectedFixture
    ? testerEvidenceIds.find((evidenceId) => !inspectedEvidence[`${selectedFixture.fixtureId}:${evidenceId}`])
    : undefined;
  const nextUndecidedKey = decisionKeys.find((key) => !decisions[key]);
  const humanReviewGateParts = [
    remainingSourceCount
      ? `${remainingSourceCount} source image${remainingSourceCount === 1 ? "" : "s"}`
      : null,
    remainingEvidenceCount
      ? `${remainingEvidenceCount} cited blocker${remainingEvidenceCount === 1 ? "" : "s"}`
      : null,
    remainingDecisionCount
      ? `${remainingDecisionCount} human decision${remainingDecisionCount === 1 ? "" : "s"}`
      : null
  ].filter((part): part is string => Boolean(part));
  const readiness = useMemo(() => readinessFrom(review, decisions), [review, decisions]);
  const actionPlan = useMemo(() => actionPlanFrom(review, decisions), [review, decisions]);
  const reviewedPacketCount = Object.keys(reviewedPackets).length;
  const nextUnreviewedFixture = fixtures.find((fixture) => !reviewedPackets[fixture.fixtureId]);
  const selectedPacketIndex = selectedFixture ? fixtures.findIndex((fixture) => fixture.fixtureId === selectedFixture.fixtureId) + 1 : 0;
  const nextPacketIndex = nextUnreviewedFixture
    ? fixtures.findIndex((fixture) => fixture.fixtureId === nextUnreviewedFixture.fixtureId) + 1
    : 0;
  const currentStageLabel = stages.find((item) => item.id === stage)?.label ?? "Packet queue";
  const testerRemainingWork = stage === "human_review"
    ? !allSourcesInspected
      ? `${(selectedFixture?.assets.length ?? 0) - inspectedAssetCount} sources remain`
      : !allRequiredEvidenceInspected
        ? `${testerEvidenceIds.length - inspectedEvidenceCount} cited blockers remain`
        : `${decisionKeys.length - reviewedDecisionCount} decisions remain`
    : stage === "packet_status"
      ? `${fixtures.length - reviewedPacketCount} packets remain`
      : "Follow the highlighted next action";
  const facilitatedSessionActive = facilitatedSessionState === "in_progress" || facilitatedSessionState === "checklist_complete";
  const facilitatedObservationAvailable = observationAccess === "ready";
  const assetSetAccepted = assetAcceptanceReceipt?.outcome === "accepted";
  const facilitatedAssetKeys = fixtures.flatMap((fixture) => fixture.assets.map((asset) => assetAssessmentKey(fixture.fixtureId, asset.assetId)));
  const facilitatedAssessedAssetCount = facilitatedAssetKeys.filter((key) => Boolean(assetAssessments[key])).length;
  const facilitatedPreflightReady = facilitatedAssetKeys.length === 20 && facilitatedAssessedAssetCount === facilitatedAssetKeys.length;
  const facilitatedChecklistReady =
    assetSetAccepted &&
    comprehensionChecks.every(({ key }) => Boolean(comprehensionAssessments[key]));
  const facilitatedStartStatus = loadingFixtures || fixtures.length !== 4
    ? "Loading the fixed four-packet synthetic test materials."
    : observationAccess === "loading"
      ? "Step 1 of 4: checking access to the private synthetic workspace."
      : observationAccess === "missing"
        ? "Step 1 of 4: prepare the private synthetic workspace before reviewing assets."
        : observationAccess === "unavailable"
          ? "Step 1 of 4 is blocked because the private synthetic workspace is unavailable or ambiguous."
          : assetAcceptanceStatus === "loading"
            ? "Step 2 of 4: checking the synthetic asset-set acceptance receipt."
            : assetAcceptanceStatus === "unavailable"
              ? "Step 2 of 4 is blocked because synthetic asset acceptance is unavailable."
              : !assetAcceptanceReceipt
                ? `Step 2 of 4: ${20 - facilitatedAssessedAssetCount} ${20 - facilitatedAssessedAssetCount === 1 ? "image remains" : "images remain"}. Review and record the synthetic asset set.`
                : !assetSetAccepted
                  ? "Step 2 of 4 is held for asset revision and unfamiliar-user testing cannot begin."
                  : !ownerAttestedObservedSession
                    ? "Step 3 of 4: choose the session context and check the owner attestation."
                    : observationReceipt?.status === "recorded"
                      ? "An open synthetic observation exists. Close it before starting another test."
                      : "Step 4 of 4: the accepted asset set and owner attestation are ready. Launch the session.";

  const beginFixture = (fixture: SyntheticVisionFixture) => {
    requestEpoch.current += 1;
    if (facilitatedSessionState === "in_progress" || facilitatedSessionState === "checklist_complete") {
      setComprehensionAssessments({});
      setFacilitatedSessionState("in_progress");
    }
    setInspectedAssets((current) => Object.fromEntries(
      Object.entries(current).filter(([key]) => !key.startsWith(`${fixture.fixtureId}:`))
    ));
    setInspectedEvidence((current) => Object.fromEntries(
      Object.entries(current).filter(([key]) => !key.startsWith(`${fixture.fixtureId}:`))
    ));
    setSelectedFixture(fixture); setSelectedAssetId(fixture.assets[0]?.assetId ?? null); setFocusedEvidenceRegions([]); setReview(null); setReviewError(null); setDecisions({}); setAssetUrls({}); setDecodedAssetIds({}); setFailedAssetIds({}); setAssetLoadError(null); setAssetReloadKey((value) => value + 1); setStage("capture");
  };

  const openReviewedPacket = (
    fixture: SyntheticVisionFixture,
    result: ReviewedPacketResult,
    selectedEvidence?: { assetId: string; regions: SyntheticVisionEvidenceRegion[] }
  ) => {
    requestEpoch.current += 1;
    setSelectedFixture(fixture); setSelectedAssetId(selectedEvidence?.assetId ?? fixture.assets[0]?.assetId ?? null); setFocusedEvidenceRegions(selectedEvidence?.regions ?? []); setReview(result.review); setReviewError(null); setDecisions(result.decisions); setAssetUrls({}); setDecodedAssetIds({}); setFailedAssetIds({}); setAssetLoadError(null); setAssetReloadKey((value) => value + 1); setStage("packet_status");
  };

  const openReviewedEvidence = (fixture: SyntheticVisionFixture, result: ReviewedPacketResult, followUp: ReviewedFollowUp) => {
    const evidenceId = followUp.evidenceIds[0];
    const source = fixture.assets.find((item) => item.evidenceId === evidenceId);
    openReviewedPacket(fixture, result, source ? {
      assetId: source.assetId,
      regions: followUp.evidenceRegions.filter((reference) => reference.evidenceId === evidenceId)
    } : undefined);
  };

  const start = () => {
    const fixture = selectedFixture ?? nextUnreviewedFixture ?? fixtures[0];
    if (!fixture) return;
    const completed = reviewedPackets[fixture.fixtureId];
    if (completed) openReviewedPacket(fixture, completed);
    else beginFixture(fixture);
  };

  const prepareFacilitatedSession = () => {
    clearActivePacket();
    setReviewedPackets({});
    setAssetAssessments({});
    setComprehensionAssessments({});
    setOwnerAttestedObservedSession(false);
    setOwnerAttestedAssetAssessment(false);
    setFacilitatedFixtureKey(fixtureSetKey(fixtures));
    setFacilitatedSessionState("handoff");
  };

  const beginFacilitatedSession = () => {
    const firstFixture = fixtures[0];
    if (!firstFixture || facilitatedFixtureKey !== fixtureSetKey(fixtures)) {
      clearSession();
      setFixtureError("The synthetic fixture set changed. Start a new facilitated session.");
      return;
    }
    if (
      !assetSetAccepted ||
      !ownerAttestedObservedSession ||
      !facilitatedObservationAvailable ||
      observationReceipt?.status === "recorded"
    ) return;
    setReviewedPackets({});
    setFacilitatedSessionState("in_progress");
    beginFixture(firstFixture);
  };

  const recordAssetAssessment = (key: string, value: AssetAssessment | "") => {
    setOwnerAttestedAssetAssessment(false);
    setAssetAssessments((current) => {
      if (!value) { const next = { ...current }; delete next[key]; return next; }
      return { ...current, [key]: value };
    });
  };

  const recordAssetAcceptance = async () => {
    if (
      !client.recordAssetAcceptance ||
      !facilitatedPreflightReady ||
      !ownerAttestedAssetAssessment ||
      observationAccess !== "ready" ||
      assetAcceptanceReceipt
    ) return;
    const values = Object.values(assetAssessments);
    setAssetAcceptanceSaving(true); setAssetAcceptanceError(null);
    try {
      const receipt = await client.recordAssetAcceptance({
        schemaVersion: 1,
        fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
        assetAssessmentCounts: {
          acceptable: values.filter((value) => value === "acceptable").length,
          needsRevision: values.filter((value) => value === "needs_revision").length,
          notAssessed: values.filter((value) => value === "not_assessed").length
        },
        ownerAttestedAssetAssessment: true
      });
      setAssetAcceptanceReceipt(receipt);
      setAssetAcceptanceStatus("ready");
    } catch {
      setAssetAcceptanceError("The synthetic asset assessment was not recorded. Refresh the receipt before retrying.");
    } finally { setAssetAcceptanceSaving(false); }
  };

  const recordComprehensionAssessment = (key: string, value: ComprehensionAssessment | "") => {
    setComprehensionAssessments((current) => {
      if (!value) { const next = { ...current }; delete next[key]; return next; }
      return { ...current, [key]: value };
    });
  };

  const copyTesterAdmissionAssetEvidence = async () => {
    if (!client.getTesterAdmissionAssetEvidence || !navigator.clipboard?.writeText) {
      setAdmissionEvidenceStatus("unavailable");
      return;
    }
    setAdmissionEvidenceStatus("copying");
    try {
      const evidence: SyntheticVisionTesterAssetAcceptanceEvidence =
        await client.getTesterAdmissionAssetEvidence();
      await navigator.clipboard.writeText(JSON.stringify(evidence));
      setAdmissionEvidenceStatus("copied");
    } catch {
      setAdmissionEvidenceStatus("unavailable");
    }
  };

  const completeFacilitatedChecklist = async () => {
    if (facilitatedSessionState !== "in_progress" || !facilitatedChecklistReady || !ownerAttestedObservedSession || !client.recordFacilitatedObservation || !assetAcceptanceReceipt) return;
    const comprehensionValues = Object.values(comprehensionAssessments);
    setObservationSaving(true); setObservationError(null);
    try {
      const receipt = await client.recordFacilitatedObservation({
        schemaVersion: 1,
        fixtureSetVersion: "caseproof.syntheticDentalEvidenceFixtures.v2.4",
        sessionContext: facilitatedSessionContext,
        assetAssessmentCounts: assetAcceptanceReceipt.assetAssessmentCounts,
        comprehensionAssessmentCounts: {
          demonstrated: comprehensionValues.filter((value) => value === "demonstrated").length,
          needsReview: comprehensionValues.filter((value) => value === "needs_review").length,
          notAssessed: comprehensionValues.filter((value) => value === "not_assessed").length
        },
        sessionConditions: { participantControlledBrowser: true, visibleGuidanceOnly: true, syntheticDataOnly: true, ownerAttestedObservedSession: true }
      });
      setObservationReceipt(receipt);
      setFacilitatedSessionState("checklist_complete");
    } catch {
      setObservationError("The minimized outcome was not recorded. Review any existing open receipt, then retry.");
    } finally { setObservationSaving(false); }
  };

  const closeFacilitatedObservation = async () => {
    if (!observationReceipt || observationReceipt.status !== "recorded" || !client.closeFacilitatedObservation) return;
    setObservationSaving(true); setObservationError(null);
    try {
      setObservationReceipt(await client.closeFacilitatedObservation(observationReceipt));
    } catch { setObservationError("The synthetic observation could not be closed. Refresh its status and retry."); }
    finally { setObservationSaving(false); }
  };

  const invalidateFacilitatedChecklist = () => {
    if (facilitatedSessionState !== "in_progress" && facilitatedSessionState !== "checklist_complete") return;
    setComprehensionAssessments({});
    setFacilitatedSessionState("in_progress");
  };

  const recordAssetLoadSuccess = (assetId: string, requestKey: string) => {
    if (currentAssetRequestKey.current !== requestKey) return;
    setFailedAssetIds((items) => Object.fromEntries(Object.entries(items).filter(([id]) => id !== assetId)));
    setDecodedAssetIds((items) => ({ ...items, [assetId]: true }));
  };

  const recordAssetLoadFailure = (assetId: string, requestKey: string) => {
    if (currentAssetRequestKey.current !== requestKey) return;
    const sourceIndex = selectedFixture?.assets.findIndex((asset) => asset.assetId === assetId) ?? -1;
    const sourceLabel = sourceIndex >= 0 ? `Source ${sourceIndex + 1}` : "A source image";
    setFailedAssetIds((items) => ({ ...items, [assetId]: true }));
    setDecodedAssetIds((items) => Object.fromEntries(Object.entries(items).filter(([id]) => id !== assetId)));
    setAssetLoadError(`${sourceLabel} could not be displayed. Other available sources remain visible.`);
    if (selectedFixture) {
      const fixturePrefix = `${selectedFixture.fixtureId}:`;
      setInspectedAssets((current) => Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(fixturePrefix))
      ));
      setInspectedEvidence((current) => Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(fixturePrefix))
      ));
      setDecisions({});
    }
    if (facilitatedSessionState === "in_progress" || facilitatedSessionState === "checklist_complete") {
      setComprehensionAssessments({});
      setFacilitatedSessionState("in_progress");
    }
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
      setReview(result); setDecisions({}); setFocusedEvidenceRegions([]); setStage("classify");
    } catch {
      if (requestEpoch.current === epoch) { setReview(null); setReviewError("Vision review did not complete. No suggestions were created. Try again."); }
    } finally { if (requestEpoch.current === epoch) setReviewing(false); }
  };

  const recordDecision = (key: string, decision: SyntheticVisionHumanDecision) => {
    invalidateFacilitatedChecklist();
    setDecisions((current) => ({ ...current, [key]: decision }));
  };
  const selectAsset = (assetId: string) => {
    setSelectedAssetId(assetId);
    setFocusedEvidenceRegions([]);
  };
  const recordSelectedAssetInspection = (assetId: string, requestKey?: string) => {
    if (
      (requestKey && currentAssetRequestKey.current !== requestKey) ||
      !selectedFixture
    ) return;
    setInspectedAssets((current) => ({
      ...current,
      [`${selectedFixture.fixtureId}:${assetId}`]: true
    }));
  };
  const inspectEvidence: EvidenceInspectHandler = (evidenceId, evidenceRegions) => {
    const fixtureId = selectedFixture?.fixtureId;
    const asset = selectedFixture?.assets.find((item) => item.evidenceId === evidenceId);
    if (!asset || !fixtureId) return;
    setSelectedAssetId(asset.assetId);
    setFocusedEvidenceRegions(evidenceRegions);
    setInspectedEvidence((current) => ({
      ...current,
      [stage === "classify"
        ? `${fixtureId}:classification:${evidenceId}`
        : `${fixtureId}:${evidenceId}`]: true
    }));
    requestAnimationFrame(() => evidenceBoardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  };
  const continueHumanReview = () => {
    if (assetLoadError) {
      retrySourceImages();
      return;
    }
    if (nextUninspectedAsset) {
      selectAsset(nextUninspectedAsset.assetId);
      requestAnimationFrame(() => evidenceBoardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
      return;
    }
    if (nextUninspectedEvidenceId && review) {
      inspectEvidence(nextUninspectedEvidenceId, evidenceRegionsFor(review, nextUninspectedEvidenceId));
      return;
    }
    if (nextUndecidedKey) {
      const decisionControl = Array.from(document.querySelectorAll<HTMLElement>("[data-decision-key]"))
        .find((element) => element.dataset.decisionKey === nextUndecidedKey);
      decisionControl?.scrollIntoView({ behavior: "smooth", block: "center" });
      decisionControl?.focus({ preventScroll: true });
    }
  };
  const completePacketReview = () => {
    if (!selectedFixture || !review || !allHumanItemsDecided || !humanEvidenceReady) return;
    setReviewedPackets((current) => ({
      ...current,
      [selectedFixture.fixtureId]: {
        fixtureId: selectedFixture.fixtureId,
        caseType: review.classification.caseType,
        readiness,
        actionPlan,
        review,
        decisions: { ...decisions }
      }
    }));
    setStage("packet_status");
  };
  const reviewNextPacket = () => {
    const next = fixtures.find((fixture) => !reviewedPackets[fixture.fixtureId]);
    if (next) beginFixture(next);
  };
  const retrySourceImages = () => {
    if (selectedFixture) {
      const fixturePrefix = `${selectedFixture.fixtureId}:`;
      setInspectedAssets((current) => Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(fixturePrefix))
      ));
      setInspectedEvidence((current) => Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(fixturePrefix))
      ));
    }
    setFocusedEvidenceRegions([]);
    if (review) {
      setDecisions({});
      setStage("classify");
    }
    setAssetReloadKey((value) => value + 1);
  };
  const reset = () => { clearSession(); void initializeEntry(); };
  const evidenceBoardAssetProps = {
    assetFailures: failedAssetIds,
    decodedAssets: decodedAssetIds,
    assetRequestKey,
    onAssetLoad: recordAssetLoadSuccess,
    onAssetError: recordAssetLoadFailure
  };

  return <section className="caseproof-vision-demo" aria-labelledby="caseproof-vision-heading">
    <header className="caseproof-vision-header"><div><span className="eyebrow-label">Synthetic-only dental evidence intelligence</span><h1 id="caseproof-vision-heading">See AI identify the case and what it needs.</h1><p>The AI classifies each packet from its photos, identifies the evidence, and checks what that case requires. A person decides what counts.</p></div><span className="caseproof-vision-boundary"><ShieldCheck size={17} aria-hidden="true" /> Human review required</span></header>
    {sessionMode === "admin_facilitated" && observationReceipt ? <section className="caseproof-vision-observed-status" aria-label="Latest facilitated observation receipt" aria-live="polite"><div><strong>Latest owner-attested synthetic observation</strong><span>{observationReceipt.status === "recorded" ? "Recorded and awaiting owner closeout" : "Closed synthetic-only"}</span></div><span>Owner-selected context: {observationReceipt.sessionContext === "unfamiliar_dental_tester_observed" ? "unfamiliar tester observed" : "assisted rehearsal"}</span><span>Not server-verified or external validation</span><span>{observationReceipt.assetAssessmentCounts.acceptable} of 20 images acceptable · {observationReceipt.comprehensionAssessmentCounts.demonstrated} of 6 concepts demonstrated</span>{observationReceipt.status === "recorded" ? <button type="button" className="caseproof-vision-quiet-button" onClick={() => void closeFacilitatedObservation()} disabled={observationSaving}><ShieldCheck size={16} aria-hidden="true" />{observationSaving ? "Closing" : "Close synthetic review"}</button> : null}{observationError ? <button type="button" className="caseproof-vision-quiet-button" onClick={() => void refreshFacilitatedObservation()} disabled={observationSaving}><RefreshCw size={16} aria-hidden="true" /> Refresh observation status</button> : null}</section> : null}
    {sessionMode === "admin_facilitated" && (facilitatedSessionState === "in_progress" || facilitatedSessionState === "checklist_complete") && stage !== "start" ? <section className="caseproof-vision-observed-status" aria-label="Facilitated usability session status"><div><strong>Facilitated session in progress</strong><span>Packet {selectedPacketIndex} of 4</span></div><span>Synthetic data only</span><span>Tester details are not collected</span></section> : null}
    {sessionMode === "tester_controlled" && runtimeReadiness === "ready" ? <section className="caseproof-vision-observed-status" aria-label="Synthetic evidence test status"><div><strong>Packet {selectedPacketIndex || nextPacketIndex || 1} of {fixtures.length || 4}</strong><span>{currentStageLabel}</span></div><span>{reviewedPacketCount} reviewed</span><span>{testerRemainingWork}</span></section> : null}
    {stage !== "start" ? <><StageTracker stage={stage} /><TesterTaskGuide stage={stage} packetIndex={selectedPacketIndex} packetCount={fixtures.length} remainingWork={testerRemainingWork} /></> : null}
    {stage !== "start" && stage !== "capture" && assetLoadError ? <section className="caseproof-vision-source-recovery" role="alert"><CircleAlert size={17} aria-hidden="true" /><span>{assetLoadError} Retry before continuing the human review.</span><button type="button" className="caseproof-vision-quiet-button" onClick={retrySourceImages}><RefreshCw size={16} aria-hidden="true" /> Retry failed source from alert</button></section> : null}
    {stage === "start" ? <section className="caseproof-vision-start">
      {runtimeReadiness === "ready" ? <p className="caseproof-vision-entry-note"><ShieldCheck size={16} aria-hidden="true" /> Vision runtime configured for this fixed synthetic review. This check did not send images or call AI.</p> : null}
      {runtimeReadiness !== "ready" ? <section className="caseproof-vision-handoff" aria-label="Synthetic vision runtime readiness" aria-live="polite">
        <div>{runtimeReadiness === "checking" ? <LoaderCircle className="caseproof-vision-spin" size={28} aria-hidden="true" /> : <CircleAlert size={28} aria-hidden="true" />}<span className="eyebrow-label">Synthetic-only runtime check</span><h2>{runtimeReadiness === "checking" ? "Checking vision runtime" : "Vision runtime unavailable"}</h2><p>{runtimeReadiness === "checking" ? "Verifying the authenticated backend-to-proxy path before any synthetic images are loaded." : "The fixed synthetic review cannot start right now. No images were sent to AI."}</p></div>
        <div className="caseproof-vision-actions"><button type="button" onClick={() => void initializeEntry()} disabled={runtimeReadiness === "checking"}>{runtimeReadiness === "checking" ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : <RefreshCw size={17} aria-hidden="true" />}{runtimeReadiness === "checking" ? "Checking vision runtime" : "Retry vision runtime"}</button>{runtimeReadiness !== "checking" && onExit ? <button type="button" className="caseproof-vision-quiet-button" onClick={onExit}>Back to CaseProof</button> : null}</div>
      </section> : sessionMode === "admin_facilitated" && facilitatedSessionState === "handoff" ? <section className="caseproof-vision-handoff" aria-label="Facilitated usability session preparation">
        <div><ClipboardCheck size={28} aria-hidden="true" /><span className="eyebrow-label">Owner-facilitated session</span><h2>Synthetic usability test</h2><p>Tina keeps control of this admin browser while the tester directs each action without coaching.</p></div>
        <ul><li>Four fixed synthetic dental packets and 20 images</li><li>Existing in-app guidance only</li><li>Fixed image and comprehension checks stay in browser memory</li><li>Only aggregate counts and safety boundaries are saved; no tester identity, notes, free text, per-item answers, images, or AI output</li></ul>
        {facilitatedObservationAvailable ? <section className="caseproof-vision-asset-acceptance" aria-label="Synthetic asset-set acceptance">
          <div><strong>Synthetic asset acceptance</strong><span>Tina reviews the exact 20-image synthetic set. This is separate from unfamiliar-user comprehension.</span></div>
          {assetAcceptanceReceipt ? <><div role="status" className={`caseproof-vision-asset-acceptance-result caseproof-vision-asset-acceptance-result--${assetAcceptanceReceipt.outcome}`}><ShieldCheck size={18} aria-hidden="true" /><span><strong>{assetAcceptanceReceipt.outcome === "accepted" ? "Accepted for synthetic usability testing" : assetAcceptanceReceipt.outcome === "needs_revision" ? "Held for revision" : "Acceptance incomplete"}</strong><small>{assetAcceptanceReceipt.assetAssessmentCounts.acceptable} acceptable · {assetAcceptanceReceipt.assetAssessmentCounts.needsRevision} needing revision · {assetAcceptanceReceipt.assetAssessmentCounts.notAssessed} not assessed</small><small>Manifest {assetAcceptanceReceipt.assetManifestSha256.slice(0, 12)} · unfamiliar-user and outside-lab validation not claimed</small></span></div>{assetAcceptanceReceipt.outcome === "accepted" && client.getTesterAdmissionAssetEvidence ? <div className="caseproof-vision-actions"><button type="button" className="caseproof-vision-quiet-button" onClick={() => void copyTesterAdmissionAssetEvidence()} disabled={admissionEvidenceStatus === "copying"}><ClipboardCheck size={16} aria-hidden="true" />{admissionEvidenceStatus === "copying" ? "Preparing evidence" : "Copy tester admission evidence"}</button><span role="status" aria-live="polite">{admissionEvidenceStatus === "copied" ? "Admission evidence copied. Tester access remains disabled until the separate provider and ingress review passes." : admissionEvidenceStatus === "unavailable" ? "Admission evidence could not be copied. The tester host remains disabled." : ""}</span></div> : null}</> : <>
            <fieldset><legend>Visual asset preflight</legend><p>Review all 20 generated images. Mark Acceptable only when the displayed image is visually usable for this synthetic trial.</p><FacilitatedAssetReviewer client={client} fixtures={fixtures} assessments={assetAssessments} saving={assetAcceptanceSaving} onAssessment={recordAssetAssessment} /></fieldset>
            <label className="caseproof-vision-asset-attestation"><input type="checkbox" checked={ownerAttestedAssetAssessment} disabled={!facilitatedPreflightReady || assetAcceptanceSaving} onChange={(event) => setOwnerAttestedAssetAssessment(event.target.checked)} /><span><strong>I attest that these fixed choices describe my review of this exact synthetic asset set.</strong><small>This records asset quality only. It does not validate tester comprehension, outside-lab use, production, or real cases.</small></span></label>
            {assetAcceptanceError ? <p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />{assetAcceptanceError}</p> : null}
            <button type="button" className="caseproof-vision-quiet-button" onClick={() => void recordAssetAcceptance()} disabled={!facilitatedPreflightReady || !ownerAttestedAssetAssessment || observationAccess !== "ready" || assetAcceptanceSaving}><ClipboardCheck size={16} aria-hidden="true" />{assetAcceptanceSaving ? "Recording asset assessment" : "Record synthetic asset assessment"}</button>
          </>}
          {assetAcceptanceStatus === "unavailable" ? <button type="button" className="caseproof-vision-quiet-button" onClick={() => void refreshAssetAcceptance()} disabled={assetAcceptanceSaving}><RefreshCw size={16} aria-hidden="true" /> Refresh asset acceptance</button> : null}
        </section> : null}
        <fieldset><legend>Owner-selected session context</legend><label><input type="radio" name="facilitated-session-context" value="unfamiliar_dental_tester_observed" checked={facilitatedSessionContext === "unfamiliar_dental_tester_observed"} onChange={() => setFacilitatedSessionContext("unfamiliar_dental_tester_observed")} /> Unfamiliar dental tester observed</label><label><input type="radio" name="facilitated-session-context" value="assisted_rehearsal" checked={facilitatedSessionContext === "assisted_rehearsal"} onChange={() => setFacilitatedSessionContext("assisted_rehearsal")} /> Assisted rehearsal</label></fieldset>
        <label><input type="checkbox" checked={ownerAttestedObservedSession} onChange={(event) => setOwnerAttestedObservedSession(event.target.checked)} /> I attest that this fixed context describes the synthetic session I will observe. This is not server verification or external validation.</label>
        {observationAccess === "missing" ? <div className="caseproof-vision-scope-preparation"><div><ShieldCheck size={18} aria-hidden="true" /><span><strong>Prepare this synthetic test</strong><small>Uses exactly one private demo workspace for your authenticated account, creating it only when none exists. No patient data, uploads, or production case access.</small></span></div><button type="button" className="caseproof-vision-quiet-button" onClick={() => void prepareFacilitatedObservationScope()} disabled={observationSaving}><Plus size={16} aria-hidden="true" />{observationSaving ? "Preparing" : "Prepare synthetic trial workspace"}</button></div> : observationAccess === "unavailable" ? <div className="caseproof-vision-scope-preparation"><p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />Durable observation access is unavailable or ambiguous. This test stays closed.</p><button type="button" className="caseproof-vision-quiet-button" onClick={() => void refreshFacilitatedObservation()} disabled={observationSaving}><RefreshCw size={16} aria-hidden="true" />{observationSaving ? "Checking access" : "Refresh observation access"}</button></div> : !facilitatedObservationAvailable ? <p role="status" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />Checking durable observation access.</p> : observationReceipt?.status === "recorded" ? <p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />Close the existing synthetic observation before starting another.</p> : null}
        <p id="caseproof-facilitated-start-status" role="status" aria-live="polite">{facilitatedStartStatus}</p>
        <div className="caseproof-vision-actions"><button type="button" aria-describedby="caseproof-facilitated-start-status" onClick={beginFacilitatedSession} disabled={loadingFixtures || fixtures.length !== 4 || !assetSetAccepted || !facilitatedObservationAvailable || observationReceipt?.status === "recorded" || !ownerAttestedObservedSession}><ChevronRight size={17} aria-hidden="true" /> Start facilitated session</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setFacilitatedSessionState("idle")}>Cancel</button></div>
      </section> : <>
        <div><Sparkles size={28} aria-hidden="true" /><h2>{reviewedPacketCount === fixtures.length && fixtures.length ? "Four-packet trial complete" : sessionMode === "tester_controlled" ? "Review four synthetic dental packets" : "Choose a synthetic packet"}</h2><p>{reviewedPacketCount} of {fixtures.length} packets reviewed in this session. Case type stays hidden until the model reviews the evidence.</p></div>
        {sessionMode === "tester_controlled" && reviewedPacketCount === 0 ? <section className="caseproof-vision-test-briefing" aria-label="How this test works">
          <div><strong>How this test works</strong><span>Complete each packet in order. Nothing is saved after this browser session.</span></div>
          <ol><li>Let AI suggest the case type, source types, and possible concerns.</li><li>Inspect each cited image and highlighted region.</li><li>Use only the fixed human decisions to confirm, mark missing, unclear, or not applicable.</li><li>Read the human-reviewed packet status and every follow-up action.</li></ol>
          <p><ShieldCheck size={16} aria-hidden="true" /> AI never approves a packet. Your fixed decisions determine its status.</p>
        </section> : null}
        <ul className="caseproof-vision-packet-queue" aria-label="Synthetic packet queue">{fixtures.map((fixture, index) => { const completed = reviewedPackets[fixture.fixtureId]; const summary = completed ? `${caseTypeLabels[completed.caseType]} - ${completed.readiness}` : `${fixture.assets.length} source images`; return <li key={fixture.fixtureId}>{sessionMode === "tester_controlled" ? <div className={index + 1 === nextPacketIndex ? "caseproof-vision-packet-status caseproof-vision-packet-status--next" : "caseproof-vision-packet-status"}><span>Packet {index + 1}</span><small>{summary}</small>{completed ? <strong>Reviewed</strong> : index + 1 === nextPacketIndex ? <strong>Next</strong> : null}</div> : <button type="button" aria-pressed={selectedFixture?.fixtureId === fixture.fixtureId} onClick={() => setSelectedFixture(fixture)}><span>Packet {index + 1}</span><small>{summary}</small>{completed ? <strong>Reviewed</strong> : null}</button>}</li>; })}</ul>
        {fixtureError ? <p role="alert" className="caseproof-vision-error"><CircleAlert size={17} aria-hidden="true" />{fixtureError}</p> : null}
        {sessionMode === "tester_controlled" ? <div className="caseproof-vision-actions"><button type="button" onClick={fixtureError ? () => void loadFixtures() : start} disabled={loadingFixtures || (!fixtureError && !fixtures.length)}>{loadingFixtures ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : fixtureError ? <RefreshCw size={17} aria-hidden="true" /> : <ScanLine size={17} aria-hidden="true" />}{fixtureError ? "Retry sources" : reviewedPacketCount === fixtures.length && fixtures.length ? "Open final readout" : `Start Packet ${nextPacketIndex || 1}`}</button>{reviewedPacketCount ? <button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset four-packet trial</button> : null}</div> : <>
          <p id="caseproof-admin-entry-note" className="caseproof-vision-entry-note" role="status">{reviewedPacketCount ? "This exploration creates no facilitated-session record. Reset it before running a tester session." : "The facilitated tester session includes asset acceptance and an owner-attested outcome. Explore one packet creates no session record."}</p>
          <div className="caseproof-vision-actions">
            {!reviewedPacketCount ? <button type="button" onClick={fixtureError ? () => void loadFixtures() : prepareFacilitatedSession} disabled={loadingFixtures || (!fixtureError && fixtures.length !== 4)}>{loadingFixtures ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : fixtureError ? <RefreshCw size={17} aria-hidden="true" /> : <ClipboardCheck size={17} aria-hidden="true" />}{loadingFixtures ? "Loading tester session" : fixtureError ? "Retry sources" : "Run facilitated tester session"}</button> : null}
            <button type="button" className="caseproof-vision-quiet-button" aria-describedby="caseproof-admin-entry-note" onClick={start} disabled={loadingFixtures || Boolean(fixtureError) || !fixtures.length}><ScanLine size={17} aria-hidden="true" />{selectedFixture && reviewedPackets[selectedFixture.fixtureId] ? "Open reviewed packet" : "Explore one packet"}</button>
            {reviewedPacketCount ? <button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset four-packet trial</button> : null}
          </div>
        </>}
      </>}
    </section> : null}
    {stage === "capture" && selectedFixture ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>1. Capture</span><h2>{selectedFixture.packetLabel}</h2><p>Committed synthetic images load into this browser and are sent for AI review. No clinic uploads, durable image storage, or raw model output are enabled.</p></div><span className={`caseproof-vision-badge${allAssetsDecoded ? " caseproof-vision-badge--captured" : assetLoadError ? " caseproof-vision-badge--blocked" : ""}`}>{allAssetsDecoded ? "Captured" : assetLoadError ? "Source unavailable" : "Loading sources"}</span></div><EvidenceBoard fixture={selectedFixture} assetUrls={assetUrls} assetFailures={failedAssetIds} decodedAssets={decodedAssetIds} assetRequestKey={assetRequestKey} selectedAssetId={selectedAssetId} focusedEvidenceRegions={focusedEvidenceRegions} onSelectedAsset={selectAsset} onSelectedAssetLoad={recordSelectedAssetInspection} onAssetLoad={recordAssetLoadSuccess} onAssetError={recordAssetLoadFailure} />{assetLoadError || reviewError ? <p className="caseproof-vision-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{assetLoadError ?? reviewError}</p> : null}<div className="caseproof-vision-actions"><button type="button" onClick={assetLoadError ? retrySourceImages : () => void runReview()} disabled={reviewing || (!assetLoadError && !allAssetsDecoded)}>{reviewing || (!assetLoadError && !allAssetsDecoded) ? <LoaderCircle className="caseproof-vision-spin" size={17} aria-hidden="true" /> : assetLoadError ? <RefreshCw size={17} aria-hidden="true" /> : <Bot size={17} aria-hidden="true" />}{reviewing ? "Reviewing fixture" : assetLoadError ? "Retry source images" : !allAssetsDecoded ? "Loading source images" : reviewError ? "Retry vision review" : "Run AI review"}</button><button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button></div></section> : null}
    {stage === "classify" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>2. Classify</span><h2>Model classification needs human confirmation</h2><p>The requirement template remains closed until the cited source is inspected and this classification is confirmed.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--human">Template gated</span></div><AiIntakeBrief review={review} onInspectEvidence={inspectEvidence} /><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} assetRequestKey={assetRequestKey} selectedAssetId={selectedAssetId} focusedEvidenceRegions={focusedEvidenceRegions} onSelectedAsset={selectAsset} onSelectedAssetLoad={recordSelectedAssetInspection} boardRef={evidenceBoardRef} /><article className="caseproof-vision-classification"><span>Suggested case type</span><strong>{caseTypeLabels[review.classification.caseType]}</strong><small>{reasonExplanation(review.classification.reasonCode)}</small><small>Evidence: {review.classification.evidenceIds.map(evidenceDisplayLabel).join(", ")} ({confidenceLabel(review.classification.confidenceBand)})</small><EvidenceLinks evidenceIds={review.classification.evidenceIds} evidenceRegions={review.classification.evidenceRegions} onInspectEvidence={inspectEvidence} /><DecisionControls label="Case type human decision" decisionKey="classification" decisions={decisions} onDecision={recordDecision} confirmLabel="Confirm case type" allowConfirm={review.classification.caseType !== "unknown" && classificationEvidenceInspected} /></article><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("inspect")} disabled={decisions.classification !== "confirm"}><ChevronRight size={17} aria-hidden="true" /> Continue to inspect</button><button type="button" className="caseproof-vision-quiet-button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Reset</button></div></section> : null}
    {stage === "inspect" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>3. Inspect</span><h2>Inspect evidence and quality findings</h2><p>Source type and arch are model suggestions. Image colors are not classification rules.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--reviewed">Evidence linked</span></div><CaseTypeContext review={review} decision={decisions.classification} onInspectEvidence={inspectEvidence} onChange={() => setStage("classify")} /><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} assetRequestKey={assetRequestKey} selectedAssetId={selectedAssetId} focusedEvidenceRegions={focusedEvidenceRegions} onSelectedAsset={selectAsset} onSelectedAssetLoad={recordSelectedAssetInspection} boardRef={evidenceBoardRef} /><FieldSuggestionList fields={review.fieldSuggestions} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Quality findings" items={review.qualityFindings} prefix="quality" onInspectEvidence={inspectEvidence} /><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("cross_check")}><ChevronRight size={17} aria-hidden="true" /> Continue to cross-check</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("classify")}>Back to classify</button></div></section> : null}
    {stage === "cross_check" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>4. Cross-check</span><h2>Compare Rx and physical evidence</h2><p>Conflicts are surfaced for review. The model cannot resolve or approve them.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--human">Review required</span></div><CaseTypeContext review={review} decision={decisions.classification} onInspectEvidence={inspectEvidence} onChange={() => setStage("classify")} /><EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} assetRequestKey={assetRequestKey} selectedAssetId={selectedAssetId} focusedEvidenceRegions={focusedEvidenceRegions} onSelectedAsset={selectAsset} onSelectedAssetLoad={recordSelectedAssetInspection} boardRef={evidenceBoardRef} /><ReviewItemList title="Cross-source checks" items={review.crossChecks} prefix="cross_check" onInspectEvidence={inspectEvidence} /><ReviewItemList title="Packet requirements" items={review.requirements} prefix="requirement" onInspectEvidence={inspectEvidence} /><div className="caseproof-vision-actions"><button type="button" onClick={() => setStage("human_review")}><ChevronRight size={17} aria-hidden="true" /> Continue to human review</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("inspect")}>Back to inspect</button></div></section> : null}
    {stage === "human_review" && selectedFixture && review ? <section className="caseproof-vision-step"><div className="caseproof-vision-step-heading"><div><span>5. Human Review</span><h2>Set the packet record</h2><p>Only these fixed decisions control the final packet status and action plan.</p></div><span className="caseproof-vision-badge caseproof-vision-badge--human">Human decision required</span></div><CaseTypeContext review={review} decision={decisions.classification} onInspectEvidence={inspectEvidence} onChange={() => setStage("classify")} /><section className="caseproof-vision-inspection-progress" aria-label="Evidence inspection progress"><div><strong>{inspectedAssetCount} of {selectedFixture.assets.length} sources inspected</strong><span>{allSourcesInspected ? "Every packet source has been viewed." : "Open each source in the large evidence view."}</span></div><div><strong>{inspectedEvidenceCount} of {testerEvidenceIds.length} cited blockers inspected</strong><span>{allRequiredEvidenceInspected ? "Every cited blocker has been opened." : "Use the Inspect Source buttons on missing, unclear, conflicting, or observed findings."}</span></div></section><section className="caseproof-vision-review-progress" aria-label="Human review progress"><div><strong>{reviewedDecisionCount} of {decisionKeys.length} reviewed</strong><span>{allHumanItemsDecided ? "All decisions are selected for this session." : `${decisionKeys.length - reviewedDecisionCount} decisions remain.`}</span></div><progress aria-label="Human review completion" value={reviewedDecisionCount} max={decisionKeys.length}>{reviewedDecisionCount} of {decisionKeys.length}</progress></section>{sessionMode === "tester_controlled" ? <section className="caseproof-vision-decision-guide" aria-label="Fixed decision guide"><h3>Choose what the evidence supports</h3><dl><div><dt>Confirm</dt><dd>The displayed evidence supports the suggestion.</dd></div><div><dt>Missing</dt><dd>A required item is absent from the packet.</dd></div><div><dt>Unclear</dt><dd>The evidence cannot support a reliable decision.</dd></div><div><dt>Not applicable</dt><dd>The item is not required for the confirmed case type.</dd></div></dl></section> : null}<EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} {...evidenceBoardAssetProps} selectedAssetId={selectedAssetId} focusedEvidenceRegions={focusedEvidenceRegions} onSelectedAsset={selectAsset} onSelectedAssetLoad={recordSelectedAssetInspection} boardRef={evidenceBoardRef} /><SourceClassificationList review={review} decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><FieldSuggestionList fields={review.fieldSuggestions} decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Requirements" items={review.requirements} prefix="requirement" decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Quality findings" items={review.qualityFindings} prefix="quality" decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><ReviewItemList title="Cross-source checks" items={review.crossChecks} prefix="cross_check" decisions={decisions} onDecision={recordDecision} onInspectEvidence={inspectEvidence} /><section id="caseproof-packet-status-requirements" className={`caseproof-vision-completion-gate${humanReviewGateParts.length || assetLoadError ? "" : " caseproof-vision-completion-gate--ready"}`} role="status" aria-live="polite" aria-label="Packet status requirements"><div><strong>{humanReviewGateParts.length || assetLoadError ? "Human review is not finished" : "Ready for packet status"}</strong><span>{assetLoadError ? "A source image must be retried before packet status can be calculated." : humanReviewGateParts.length ? `To continue, complete ${humanReviewGateParts.join(", ")}.` : "Every source, cited blocker, and fixed human decision is complete."}</span></div>{humanReviewGateParts.length || assetLoadError ? <button type="button" onClick={continueHumanReview}>{assetLoadError ? <RefreshCw size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}{assetLoadError ? "Retry source images" : nextUninspectedAsset ? "Review next source" : nextUninspectedEvidenceId ? "Inspect next cited blocker" : "Answer next decision"}</button> : null}</section><div className="caseproof-vision-actions"><button type="button" aria-describedby="caseproof-packet-status-requirements" onClick={completePacketReview} disabled={!allHumanItemsDecided || !humanEvidenceReady}><ChevronRight size={17} aria-hidden="true" /> Continue to packet status</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("cross_check")}>Back to cross-check</button></div></section> : null}
    {stage === "packet_status" && selectedFixture && review ? <section className="caseproof-vision-step">
      <div className="caseproof-vision-step-heading"><div><span>6. Packet Status</span><h2>{readiness === "ready" ? "Packet ready for human handoff" : "Packet remains blocked"}</h2><p>{readiness === "ready" ? "Human decisions confirmed every required item." : "Missing, unclear, or unconfirmed evidence keeps the packet blocked."}</p></div><span className={`caseproof-vision-badge caseproof-vision-badge--${readiness}`}>{readiness}</span></div>
      <CaseTypeContext review={review} decision={decisions.classification} onInspectEvidence={inspectEvidence} onChange={() => setStage("classify")} />
      <section className="caseproof-vision-review-progress" aria-label="Four-packet trial progress"><div><strong>{reviewedPacketCount} of {fixtures.length} packets reviewed</strong><span>{reviewedPacketCount === fixtures.length ? "The four-case session readout is complete." : `${fixtures.length - reviewedPacketCount} packets remain.`}</span></div><progress aria-label="Four-packet trial completion" value={reviewedPacketCount} max={fixtures.length}>{reviewedPacketCount} of {fixtures.length}</progress></section>
      <EvidenceBoard fixture={selectedFixture} review={review} assetUrls={assetUrls} {...evidenceBoardAssetProps} selectedAssetId={selectedAssetId} focusedEvidenceRegions={focusedEvidenceRegions} onSelectedAsset={selectAsset} onSelectedAssetLoad={recordSelectedAssetInspection} />
      <section className="caseproof-vision-action-plan" aria-label="Human-reviewed action plan"><h3>Action plan</h3>{actionPlan.length ? <ul>{actionPlan.map((action) => <li key={action}>{action}</li>)}</ul> : <p>No follow-up action is required by the selected human decisions.</p>}</section>
      {reviewedPacketCount === fixtures.length ? <section className="caseproof-vision-trial-readout" aria-label="Four-packet trial readout">
        <div><h3>{facilitatedSessionActive ? facilitatedSessionState === "checklist_complete" ? "Facilitated session checklist complete" : "Facilitated session review" : "Four-packet trial complete"}</h3><p>{facilitatedSessionActive ? "All four packets have human-reviewed status and next actions. Complete the fixed session checks below before clearing this browser memory." : "Each packet has a human-reviewed status and next action for this browser session."}</p></div>
        <ul>{fixtures.map((fixture, index) => { const result = reviewedPackets[fixture.fixtureId]; const followUps = result ? reviewedFollowUps(result) : []; return result ? <li key={fixture.fixtureId}><div><strong>Packet {index + 1}: {caseTypeLabels[result.caseType]}</strong><span>{result.readiness === "ready" ? "Ready for human handoff" : "Blocked for follow-up"}</span></div><div className="caseproof-vision-readout-actions">{followUps.length ? followUps.map((followUp) => <div key={followUp.action}><strong>{followUp.action}</strong><span>{followUp.blockerLabels.join("; ") || "Human review required"}</span><small>{followUp.evidenceIds.length ? `Cited ${followUp.evidenceIds.map(evidenceDisplayLabel).join(", ")}` : "No cited source"}</small>{followUp.evidenceIds.length ? <button type="button" className="caseproof-vision-quiet-button" onClick={() => openReviewedEvidence(fixture, result, followUp)} disabled={facilitatedSessionState === "checklist_complete"}><Eye size={16} aria-hidden="true" /> Inspect cited evidence</button> : null}</div>) : <span>No follow-up action</span>}</div><button type="button" className="caseproof-vision-quiet-button" onClick={() => openReviewedPacket(fixture, result)} disabled={facilitatedSessionState === "checklist_complete"}><Eye size={16} aria-hidden="true" /> Open reviewed packet</button></li> : null; })}</ul>
        {facilitatedSessionActive && assetAcceptanceReceipt ? <FacilitatedSessionChecklist assetAcceptanceReceipt={assetAcceptanceReceipt} comprehensionAssessments={comprehensionAssessments} complete={facilitatedSessionState === "checklist_complete"} ready={facilitatedChecklistReady && ownerAttestedObservedSession} receipt={observationReceipt} saving={observationSaving} error={observationError} onComprehensionAssessment={recordComprehensionAssessment} onComplete={() => void completeFacilitatedChecklist()} onRefresh={() => void refreshFacilitatedObservation()} /> : null}
      </section> : null}
      <div className="caseproof-vision-actions">{nextUnreviewedFixture ? <button type="button" onClick={reviewNextPacket}><ChevronRight size={17} aria-hidden="true" /> Review next packet</button> : null}{facilitatedSessionActive && reviewedPacketCount === fixtures.length ? <button type="button" onClick={reset}><RotateCcw size={16} aria-hidden="true" /> End and clear facilitated session</button> : null}{!facilitatedSessionActive ? <button type="button" className="caseproof-vision-quiet-button" onClick={clearActivePacket}>Return to packet queue</button> : null}{facilitatedSessionState !== "checklist_complete" ? <><button type="button" className="caseproof-vision-quiet-button" onClick={() => setStage("human_review")}><Eye size={16} aria-hidden="true" /> Change decisions</button><button type="button" className="caseproof-vision-quiet-button" onClick={() => beginFixture(selectedFixture)}><RefreshCw size={16} aria-hidden="true" /> Review packet again</button></> : null}</div>
    </section> : null}
  </section>;
}
