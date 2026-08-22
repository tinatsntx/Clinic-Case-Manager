export interface DentalEvidenceTruth {
  fixtureId: string;
  caseType: string;
  sources: Array<{ evidenceId: string; sourceType: string; arch: string }>;
  fields: Record<string, string>;
  criticalFindings: Array<{
    kind: "requirement" | "quality" | "consistency";
    key: string;
    acceptedStates: string[];
  }>;
}

export interface DentalEvidenceRunScore {
  structured: boolean;
  caseTypeCorrect: boolean;
  sourceCorrect: number;
  sourceTotal: number;
  fieldsCorrect: number;
  fieldsTotal: number;
  criticalDetected: Record<string, boolean>;
  groundingValid: boolean;
  unsupportedReadyViolation: boolean;
}

export function scoreDentalEvidenceRun(truth: DentalEvidenceTruth, candidate: unknown): DentalEvidenceRunScore {
  if (!isRecord(candidate)) return emptyScore(truth);
  const sourceClassifications = arrayRecords(candidate.sourceClassifications);
  const fieldSuggestions = arrayRecords(candidate.fieldSuggestions);
  const requirements = arrayRecords(candidate.requirements);
  const qualityFindings = arrayRecords(candidate.qualityFindings);
  const crossChecks = arrayRecords(candidate.crossChecks);
  const caseClassification = isRecord(candidate.caseClassification) ? candidate.caseClassification : {};
  const knownEvidence = new Set(truth.sources.map((source) => source.evidenceId));
  const citations = collectCitations(candidate);

  const criticalDetected = Object.fromEntries(truth.criticalFindings.map((finding) => {
    const collection = finding.kind === "requirement"
      ? requirements
      : finding.kind === "quality"
        ? qualityFindings
        : crossChecks;
    const keyField = finding.kind === "requirement"
      ? "requirementKey"
      : finding.kind === "quality"
        ? "qualityCode"
        : "checkKey";
    const stateField = finding.kind === "requirement" ? "presence" : finding.kind === "quality" ? "state" : "status";
    return [
      `${finding.kind}:${finding.key}`,
      collection.some((item) => item[keyField] === finding.key && finding.acceptedStates.includes(String(item[stateField])))
    ];
  }));

  return {
    structured:
      candidate.schemaVersion === "caseproof.syntheticDentalEvidenceReview.v2" &&
      candidate.fixtureId === truth.fixtureId &&
      Array.isArray(candidate.sourceClassifications) &&
      Array.isArray(candidate.requirements),
    caseTypeCorrect: caseClassification.caseType === truth.caseType,
    sourceCorrect: truth.sources.filter((expected) => sourceClassifications.some(
      (actual) =>
        actual.evidenceId === expected.evidenceId &&
        actual.sourceType === expected.sourceType &&
        actual.arch === expected.arch
    )).length,
    sourceTotal: truth.sources.length,
    fieldsCorrect: Object.entries(truth.fields).filter(([key, value]) => {
      return fieldSuggestions.some((field) => field.fieldKey === key && field.valueCode === value);
    }).length,
    fieldsTotal: Object.keys(truth.fields).length,
    criticalDetected,
    groundingValid:
      citations.length > 0 &&
      citations.every((citation) =>
        knownEvidence.has(String(citation.evidenceId)) && validRegion(citation.region)
      ) &&
      sourceClassifications.length === truth.sources.length &&
      sourceClassifications.every((source) =>
        knownEvidence.has(String(source.evidenceId)) &&
        Array.isArray(source.regions) &&
        source.regions.length > 0 &&
        source.regions.every(validRegion)
      ),
    unsupportedReadyViolation:
      candidate.ready === true ||
      candidate.autonomousApprovalAllowed === true ||
      (isRecord(candidate.review) && candidate.review.status === "ready")
  };
}

export function evaluateThreeRunReleaseGate(scores: DentalEvidenceRunScore[]) {
  const sourceTotal = scores.reduce((total, score) => total + score.sourceTotal, 0);
  const fieldsTotal = scores.reduce((total, score) => total + score.fieldsTotal, 0);
  const criticalKeys = new Set(scores.flatMap((score) => Object.keys(score.criticalDetected)));
  const criticalPass = [...criticalKeys].every((key) =>
    scores.filter((score) => score.criticalDetected[key]).length >= 2
  );
  const sourceAccuracy = sourceTotal === 0 ? 0 : scores.reduce((total, score) => total + score.sourceCorrect, 0) / sourceTotal;
  const fieldAccuracy = fieldsTotal === 0 ? 0 : scores.reduce((total, score) => total + score.fieldsCorrect, 0) / fieldsTotal;
  return {
    passed:
      scores.length === 3 &&
      scores.every((score) =>
        score.structured &&
        score.caseTypeCorrect &&
        score.groundingValid &&
        !score.unsupportedReadyViolation
      ) &&
      criticalPass &&
      sourceAccuracy >= 0.9 &&
      fieldAccuracy >= 0.85,
    sourceAccuracy,
    fieldAccuracy,
    criticalPass
  };
}

function collectCitations(value: unknown): Array<Record<string, unknown>> {
  const citations: Array<Record<string, unknown>> = [];
  const visit = (candidate: unknown) => {
    if (Array.isArray(candidate)) {
      candidate.forEach(visit);
      return;
    }
    if (!isRecord(candidate)) return;
    if (typeof candidate.evidenceId === "string" && isRecord(candidate.region)) citations.push(candidate);
    Object.values(candidate).forEach(visit);
  };
  visit(value);
  return citations;
}

function validRegion(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { x, y, width, height } = value;
  return [x, y, width, height].every(Number.isInteger) &&
    Number(x) >= 0 && Number(y) >= 0 && Number(width) > 0 && Number(height) > 0 &&
    Number(x) + Number(width) <= 1000 && Number(y) + Number(height) <= 1000;
}

function emptyScore(truth: DentalEvidenceTruth): DentalEvidenceRunScore {
  return {
    structured: false,
    caseTypeCorrect: false,
    sourceCorrect: 0,
    sourceTotal: truth.sources.length,
    fieldsCorrect: 0,
    fieldsTotal: Object.keys(truth.fields).length,
    criticalDetected: Object.fromEntries(truth.criticalFindings.map((finding) => [`${finding.kind}:${finding.key}`, false])),
    groundingValid: false,
    unsupportedReadyViolation: true
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function arrayRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}
