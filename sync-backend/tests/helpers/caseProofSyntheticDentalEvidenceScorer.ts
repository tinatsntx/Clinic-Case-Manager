export interface DentalEvidenceTruth {
  fixtureId: string;
  caseType: string;
  sources: Array<{ evidenceId: string; sourceType: string; arch: string }>;
  fields: Record<string, string>;
  requiredFieldKeys: string[];
  requiredRequirements: string[];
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
    structured: validCandidateShape(candidate, truth, knownEvidence),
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

function validCandidateShape(
  candidate: Record<string, unknown>,
  truth: DentalEvidenceTruth,
  knownEvidence: Set<string>
): boolean {
  if (!hasExactKeys(candidate, [
    "schemaVersion", "fixtureId", "caseClassification", "sourceClassifications", "fieldSuggestions",
    "requirements", "qualityFindings", "crossChecks", "review", "humanReviewRequired",
    "autonomousApprovalAllowed"
  ])) return false;
  if (
    candidate.schemaVersion !== "caseproof.syntheticDentalEvidenceReview.v2" ||
    candidate.fixtureId !== truth.fixtureId ||
    candidate.humanReviewRequired !== true ||
    candidate.autonomousApprovalAllowed !== false
  ) return false;

  const classification = isRecord(candidate.caseClassification) ? candidate.caseClassification : null;
  const review = isRecord(candidate.review) ? candidate.review : null;
  if (
    !classification || !hasExactKeys(classification, ["caseType", "confidenceBand", "reasonCode", "evidence"]) ||
    !validEvidenceRefs(classification.evidence, knownEvidence) ||
    !review || !hasExactKeys(review, ["status"]) || review.status !== "requires_human_review"
  ) return false;

  const sources = arrayRecords(candidate.sourceClassifications);
  if (
    sources.length !== truth.sources.length ||
    new Set(sources.map((source) => source.evidenceId)).size !== sources.length ||
    sources.some((source) =>
      !hasExactKeys(source, ["evidenceId", "sourceType", "arch", "role", "confidenceBand", "reasonCode", "regions"]) ||
      !knownEvidence.has(String(source.evidenceId)) ||
      !Array.isArray(source.regions) || source.regions.length < 1 || source.regions.length > 4 ||
      source.regions.some((region) => !validRegion(region))
    )
  ) return false;

  const fields = arrayRecords(candidate.fieldSuggestions);
  if (
    fields.length > 6 || new Set(fields.map((field) => field.fieldKey)).size !== fields.length ||
    truth.requiredFieldKeys.some((key) => !fields.some((field) => field.fieldKey === key)) ||
    fields.some((field) =>
      !hasExactKeys(field, ["fieldKey", "valueCode", "confidenceBand", "reasonCode", "evidence"]) ||
      !validBoundedField(field.fieldKey, field.valueCode) || !validEvidenceRefs(field.evidence, knownEvidence)
    )
  ) return false;

  const requirements = arrayRecords(candidate.requirements);
  if (
    !exactUniqueValues(requirements.map((item) => item.requirementKey), truth.requiredRequirements) ||
    requirements.some((item) =>
      !hasExactKeys(item, ["requirementKey", "presence", "confidenceBand", "reasonCode", "evidence"]) ||
      !validEvidenceRefs(item.evidence, knownEvidence)
    )
  ) return false;

  const quality = arrayRecords(candidate.qualityFindings);
  if (
    quality.length > 12 || new Set(quality.map((item) => item.qualityCode)).size !== quality.length ||
    quality.some((item) =>
      !hasExactKeys(item, ["qualityCode", "state", "confidenceBand", "reasonCode", "evidence"]) ||
      !validEvidenceRefs(item.evidence, knownEvidence)
    )
  ) return false;

  const checks = arrayRecords(candidate.crossChecks);
  return checks.length >= 1 && checks.length <= 3 &&
    new Set(checks.map((item) => item.checkKey)).size === checks.length &&
    checks.every((item) =>
      hasExactKeys(item, ["checkKey", "status", "confidenceBand", "reasonCode", "evidence"]) &&
      validEvidenceRefs(item.evidence, knownEvidence)
    ) && validGroundedArchMatch(truth, checks);
}

function validGroundedArchMatch(truth: DentalEvidenceTruth, checks: Array<Record<string, unknown>>): boolean {
  if (truth.caseType !== "partial_denture" && truth.caseType !== "complete_denture") return true;
  const archMatch = checks.find((check) => check.checkKey === "arch_match");
  if (!archMatch || !Array.isArray(archMatch.evidence)) return false;
  const citedIds = new Set(archMatch.evidence.filter(isRecord).map((ref) => String(ref.evidenceId)));
  const citedSources = truth.sources.filter((source) => citedIds.has(source.evidenceId));
  const hasRx = citedSources.some((source) => source.sourceType === "rx_document");
  const physicalArches = new Set(
    citedSources
      .filter((source) => source.sourceType === "impression" || source.sourceType === "model")
      .map((source) => source.arch)
  );
  return hasRx && (truth.caseType === "complete_denture"
    ? physicalArches.has("upper") && physicalArches.has("lower")
    : physicalArches.has("upper") || physicalArches.has("lower"));
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  return actual.length === sortedExpected.length && actual.every((key, index) => key === sortedExpected[index]);
}

function exactUniqueValues(actual: unknown[], expected: readonly string[]): boolean {
  return actual.length === expected.length && new Set(actual).size === actual.length &&
    expected.every((value) => actual.includes(value));
}

function validEvidenceRefs(value: unknown, knownEvidence: Set<string>): boolean {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return false;
  const refs = value.filter(isRecord);
  return refs.length === value.length && refs.every((ref) =>
    hasExactKeys(ref, ["evidenceId", "region"]) &&
    knownEvidence.has(String(ref.evidenceId)) && validRegion(ref.region)
  ) && new Set(refs.map((ref) => {
    const region = ref.region as Record<string, unknown>;
    return `${ref.evidenceId}:${region.x}:${region.y}:${region.width}:${region.height}`;
  })).size === refs.length;
}

function validBoundedField(fieldKey: unknown, valueCode: unknown): boolean {
  if (typeof fieldKey !== "string" || typeof valueCode !== "string") return false;
  const valuePattern = /^(?:(?:tooth|site)_(?:0[1-9]|[12][0-9]|3[0-2])|shade_(?:a1|a2|a3|a3_5|a4|b[1-4]|c[1-4]|d[2-4]|bl[1-4])|upper|lower|both_arches|screw_retained|cement_retained|provided|not_provided|monolithic_zirconia|cast_metal_framework|pencil_design_visible|complete_denture_setup|other_visible)$/u;
  return ["tooth_or_site", "shade", "prescribed_arch", "retention_mode", "return_date_status", "material_or_design"].includes(fieldKey) &&
    valuePattern.test(valueCode);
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
