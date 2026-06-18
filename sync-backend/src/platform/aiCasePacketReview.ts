import { z } from "zod";
import { listRequirementTemplates, type CaseProofTemplateKey } from "./caseRequirementTemplates";

const boundedIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._:-]+$/u, "Expected a safe AI review identifier.");
const boundedRequirementKey = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z_]{0,79}$/u, "Expected a non-PHI requirement key.");

export const aiCaseReviewContextSchema = z.enum([
  "pre_ship_review",
  "receive_review",
  "lab_intake_review",
  "missing_info_followup_review"
]);

export const aiEvidenceCategorySchema = z.enum([
  "case_packet_scalar_fields",
  "rx_document",
  "case_photo",
  "shade_photo",
  "stump_shade_photo",
  "prep_photo",
  "bite_record",
  "opposing_record",
  "scan_or_impression",
  "implant_parts",
  "implant_label_or_package",
  "shipping_or_handoff_photo",
  "human_confirmation"
]);

export const aiEvidencePresenceSchema = z.enum([
  "appears_present",
  "appears_missing",
  "unclear",
  "not_applicable",
  "not_reviewed"
]);

export const aiReviewConfidenceBandSchema = z.enum(["high", "medium", "low", "not_applicable"]);
export const aiCaseReviewStatusSchema = z.enum([
  "draft_only",
  "requires_human_review",
  "insufficient_evidence",
  "blocked_by_policy",
  "not_run"
]);

export const aiReviewReasonCodeSchema = z.enum([
  "metadata_match",
  "category_appears_present",
  "category_appears_missing",
  "category_unclear",
  "human_confirmation_needed",
  "not_applicable_to_template",
  "not_reviewed"
]);

export const aiEvidenceLabelCodeSchema = z.enum([
  "case_fields",
  "rx_document",
  "case_photo",
  "shade_photo",
  "stump_shade_photo",
  "prep_photo",
  "bite_record",
  "opposing_record",
  "scan_or_impression",
  "implant_parts",
  "implant_label_or_package",
  "shipping_or_handoff_photo",
  "human_confirmation"
]);

const caseProofTemplateKeys = listRequirementTemplates().map((template) => template.templateKey) as [
  CaseProofTemplateKey,
  ...CaseProofTemplateKey[]
];
export const caseProofAiReviewTemplateKeySchema = z.enum(caseProofTemplateKeys);

export const aiCaseReviewEvidenceManifestSchema = z
  .object({
    evidenceId: boundedIdentifier,
    evidenceCategory: aiEvidenceCategorySchema,
    labelCode: aiEvidenceLabelCodeSchema,
    payloadIncluded: z.literal(false)
  })
  .strict();

export const aiCaseReviewEvidenceExpectationSchema = z
  .object({
    requirementKey: boundedRequirementKey,
    evidenceCategory: aiEvidenceCategorySchema,
    required: z.boolean(),
    labelCode: aiEvidenceLabelCodeSchema
  })
  .strict();

export const aiCaseReviewInputManifestSchema = z
  .object({
    manifestId: boundedIdentifier,
    packetId: boundedIdentifier,
    reviewContext: aiCaseReviewContextSchema,
    templateKey: caseProofAiReviewTemplateKeySchema,
    payloadIncluded: z.literal(false),
    expectedEvidence: z.array(aiCaseReviewEvidenceExpectationSchema).min(1).max(80),
    availableEvidence: z.array(aiCaseReviewEvidenceManifestSchema).max(80).default([])
  })
  .strict();

export const aiCaseReviewObservationSchema = z
  .object({
    observationKey: boundedIdentifier,
    requirementKey: boundedRequirementKey,
    evidenceCategory: aiEvidenceCategorySchema,
    presence: aiEvidencePresenceSchema,
    confidenceBand: aiReviewConfidenceBandSchema,
    reasonCode: aiReviewReasonCodeSchema
  })
  .strict();

export type AiCaseReviewContext = z.infer<typeof aiCaseReviewContextSchema>;
export type AiEvidenceCategory = z.infer<typeof aiEvidenceCategorySchema>;
export type AiEvidencePresence = z.infer<typeof aiEvidencePresenceSchema>;
export type AiReviewConfidenceBand = z.infer<typeof aiReviewConfidenceBandSchema>;
export type AiCaseReviewStatus = z.infer<typeof aiCaseReviewStatusSchema>;
export type AiReviewReasonCode = z.infer<typeof aiReviewReasonCodeSchema>;
export type AiEvidenceLabelCode = z.infer<typeof aiEvidenceLabelCodeSchema>;
export type AiCaseReviewEvidenceManifest = z.infer<typeof aiCaseReviewEvidenceManifestSchema>;
export type AiCaseReviewEvidenceExpectation = z.infer<typeof aiCaseReviewEvidenceExpectationSchema>;
export type AiCaseReviewInputManifest = z.infer<typeof aiCaseReviewInputManifestSchema>;
export type AiCaseReviewObservation = z.infer<typeof aiCaseReviewObservationSchema>;

export type AiCaseReviewIssueCode =
  | "invalid_manifest"
  | "invalid_observation"
  | "payload_not_allowed"
  | "missing_required_evidence"
  | "unclear_required_evidence"
  | "not_applicable_required_evidence"
  | "not_reviewed_required_evidence"
  | "ungrounded_observation"
  | "unexpected_observation"
  | "duplicate_observation"
  | "low_confidence_required_evidence"
  | "human_review_required";

export interface AiCaseReviewIssue {
  code: AiCaseReviewIssueCode;
  requirementKey?: string;
  evidenceCategory?: AiEvidenceCategory;
  message: string;
}

export interface AiCaseReviewValidationResult {
  valid: boolean;
  manifest: AiCaseReviewInputManifest | null;
  issues: AiCaseReviewIssue[];
}

export interface AiCaseReviewDraftResult {
  resultId: string;
  manifestId: string | null;
  packetId: string | null;
  reviewContext: AiCaseReviewContext | null;
  templateKey: CaseProofTemplateKey | null;
  status: AiCaseReviewStatus;
  payloadIncluded: false;
  observations: AiCaseReviewObservation[];
  issues: AiCaseReviewIssue[];
  humanReviewRequired: true;
  autonomousApprovalAllowed: false;
  clinicalDecisionAllowed: false;
}

const forbiddenPayloadKeys = new Set([
  "payload",
  "imagePayload",
  "imageBase64",
  "image_base64",
  "base64",
  "ocrText",
  "ocr_text",
  "rawText",
  "rawOcrText",
  "fileBytes",
  "fileData",
  "storageRef",
  "storageUri",
  "fileUrl"
]);

export function validateAiCaseReviewInputManifest(input: unknown): AiCaseReviewValidationResult {
  const payloadIssue = findPayloadBoundaryIssue(input);
  if (payloadIssue) {
    return { valid: false, manifest: null, issues: [payloadIssue] };
  }

  const parsed = aiCaseReviewInputManifestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      valid: false,
      manifest: null,
      issues: [{ code: "invalid_manifest", message: "AI case review manifest failed contract validation." }]
    };
  }

  return { valid: true, manifest: parsed.data, issues: [] };
}

export function buildAiCaseReviewNotRunResult(
  manifestInput: unknown,
  options: { resultId?: string } = {}
): AiCaseReviewDraftResult {
  const validation = validateAiCaseReviewInputManifest(manifestInput);
  if (!validation.valid || !validation.manifest) {
    return buildResult({
      resultId: options.resultId ?? "ai-review:not-run:invalid-manifest",
      manifest: null,
      status: "blocked_by_policy",
      observations: [],
      issues: validation.issues
    });
  }

  return buildResult({
    resultId: options.resultId ?? `ai-review:not-run:${validation.manifest.manifestId}`,
    manifest: validation.manifest,
    status: "not_run",
    observations: [],
    issues: [buildHumanReviewIssue()]
  });
}

export function evaluateAiCaseReviewObservations(
  manifestInput: unknown,
  observationInput: unknown,
  options: { resultId?: string } = {}
): AiCaseReviewDraftResult {
  const validation = validateAiCaseReviewInputManifest(manifestInput);
  if (!validation.valid || !validation.manifest) {
    return buildResult({
      resultId: options.resultId ?? "ai-review:blocked:invalid-manifest",
      manifest: null,
      status: "blocked_by_policy",
      observations: [],
      issues: validation.issues
    });
  }

  const observationParse = z.array(aiCaseReviewObservationSchema).max(160).safeParse(observationInput);
  if (!observationParse.success) {
    return buildResult({
      resultId: options.resultId ?? `ai-review:blocked:${validation.manifest.manifestId}`,
      manifest: validation.manifest,
      status: "blocked_by_policy",
      observations: [],
      issues: [{ code: "invalid_observation", message: "AI case review observations failed contract validation." }]
    });
  }

  const issues: AiCaseReviewIssue[] = [];
  const normalizedObservations = observationParse.data.map((observation) => normalizeObservation(observation, issues));
  const requiredExpectations = validation.manifest.expectedEvidence.filter((expectation) => expectation.required);
  const expectedPairs = new Set(validation.manifest.expectedEvidence.map(evidencePairKey));
  const availableCategories = new Set(
    validation.manifest.availableEvidence.map((evidence) => evidence.evidenceCategory)
  );
  const seenObservationPairs = new Set<string>();

  for (const observation of normalizedObservations) {
    const pairKey = evidencePairKey(observation);
    if (!expectedPairs.has(pairKey)) {
      issues.push({
        code: "unexpected_observation",
        requirementKey: observation.requirementKey,
        evidenceCategory: observation.evidenceCategory,
        message: "Observation does not match an expected evidence requirement."
      });
    }

    if (seenObservationPairs.has(pairKey)) {
      issues.push({
        code: "duplicate_observation",
        requirementKey: observation.requirementKey,
        evidenceCategory: observation.evidenceCategory,
        message: "Observation duplicates an expected evidence requirement."
      });
    }
    seenObservationPairs.add(pairKey);
  }

  for (const expectation of requiredExpectations) {
    const observation = normalizedObservations.find(
      (candidate) =>
        candidate.requirementKey === expectation.requirementKey &&
        candidate.evidenceCategory === expectation.evidenceCategory
    );

    if (!observation) {
      issues.push({
        code: "not_reviewed_required_evidence",
        requirementKey: expectation.requirementKey,
        evidenceCategory: expectation.evidenceCategory,
        message: "Required evidence was not reviewed by AI."
      });
      continue;
    }

    if (observation.presence === "appears_present" && !availableCategories.has(expectation.evidenceCategory)) {
      issues.push({
        code: "ungrounded_observation",
        requirementKey: expectation.requirementKey,
        evidenceCategory: expectation.evidenceCategory,
        message: "Appears-present evidence is not grounded to the manifest."
      });
    }

    if (observation.presence === "appears_missing") {
      issues.push({
        code: "missing_required_evidence",
        requirementKey: expectation.requirementKey,
        evidenceCategory: expectation.evidenceCategory,
        message: "Required evidence appears missing and requires human review."
      });
    }

    if (observation.presence === "not_applicable") {
      issues.push({
        code: "not_applicable_required_evidence",
        requirementKey: expectation.requirementKey,
        evidenceCategory: expectation.evidenceCategory,
        message: "Required evidence was marked not applicable and requires human review."
      });
    }

    if (observation.presence === "unclear" || observation.presence === "not_reviewed") {
      issues.push({
        code: "unclear_required_evidence",
        requirementKey: expectation.requirementKey,
        evidenceCategory: expectation.evidenceCategory,
        message: "Required evidence was not clearly confirmed and requires human review."
      });
    }
  }

  issues.push(buildHumanReviewIssue());

  const blockingIssues = issues.filter((issue) => issue.code !== "human_review_required");
  const contractIssues = blockingIssues.filter((issue) =>
    issue.code === "duplicate_observation" || issue.code === "unexpected_observation"
  );
  return buildResult({
    resultId: options.resultId ?? `ai-review:draft:${validation.manifest.manifestId}`,
    manifest: validation.manifest,
    status: contractIssues.length > 0
      ? "blocked_by_policy"
      : blockingIssues.length > 0
        ? "insufficient_evidence"
        : "requires_human_review",
    observations: normalizedObservations,
    issues
  });
}

function normalizeObservation(
  observation: AiCaseReviewObservation,
  issues: AiCaseReviewIssue[]
): AiCaseReviewObservation {
  if (observation.presence !== "appears_present" || observation.confidenceBand !== "low") {
    return observation;
  }

  issues.push({
    code: "low_confidence_required_evidence",
    requirementKey: observation.requirementKey,
    evidenceCategory: observation.evidenceCategory,
    message: "Required evidence was low confidence and must remain unclear."
  });

  return { ...observation, presence: "unclear" };
}

function buildResult(input: {
  resultId: string;
  manifest: AiCaseReviewInputManifest | null;
  status: AiCaseReviewStatus;
  observations: AiCaseReviewObservation[];
  issues: AiCaseReviewIssue[];
}): AiCaseReviewDraftResult {
  return {
    resultId: input.resultId,
    manifestId: input.manifest?.manifestId ?? null,
    packetId: input.manifest?.packetId ?? null,
    reviewContext: input.manifest?.reviewContext ?? null,
    templateKey: input.manifest?.templateKey ?? null,
    status: input.status,
    payloadIncluded: false,
    observations: input.observations.map((observation) => ({ ...observation })),
    issues: input.issues.map((issue) => ({ ...issue })),
    humanReviewRequired: true,
    autonomousApprovalAllowed: false,
    clinicalDecisionAllowed: false
  };
}

function buildHumanReviewIssue(): AiCaseReviewIssue {
  return {
    code: "human_review_required",
    message: "AI case review is draft-only completeness assistance; human review is mandatory."
  };
}

function findPayloadBoundaryIssue(input: unknown): AiCaseReviewIssue | null {
  const seen = new Set<unknown>();

  function visit(value: unknown): AiCaseReviewIssue | null {
    if (!value || typeof value !== "object") {
      return null;
    }
    if (seen.has(value)) {
      return null;
    }
    seen.add(value);

    if (Array.isArray(value)) {
      for (const item of value) {
        const issue = visit(item);
        if (issue) {
          return issue;
        }
      }
      return null;
    }

    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key === "payloadIncluded" && child !== false) {
        return {
          code: "payload_not_allowed",
          message: "AI case review manifests must declare payloadIncluded: false."
        };
      }

      if (forbiddenPayloadKeys.has(key)) {
        return {
          code: "payload_not_allowed",
          message: "AI case review manifests must not include raw payload fields."
        };
      }

      const issue = visit(child);
      if (issue) {
        return issue;
      }
    }

    return null;
  }

  return visit(input);
}

function evidencePairKey(input: { requirementKey: string; evidenceCategory: AiEvidenceCategory }): string {
  return `${input.requirementKey}:${input.evidenceCategory}`;
}
