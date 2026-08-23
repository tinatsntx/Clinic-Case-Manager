import { createHash, randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireAnyRole } from "../auth/auth";
import type { AppConfig } from "../config";
import {
  evaluateAiCaseReviewObservations,
  type AiCaseReviewInputManifest,
  type AiCaseReviewObservation,
  type AiEvidenceCategory,
  type AiEvidenceLabelCode
} from "../platform/aiCasePacketReview";
import {
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS,
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
  caseProofSyntheticVisionAssetManifestSha256,
  getCaseProofSyntheticVisionFixture,
  listCaseProofSyntheticVisionFixtures,
  type CaseProofSyntheticVisionFixture,
  type CaseProofSyntheticVisionFixtureAsset
} from "../platform/caseProofSyntheticDentalEvidenceRegistry";
import {
  CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION,
  type CaseProofSyntheticVisionAssetAcceptanceWriteResult,
  type CaseProofSyntheticVisionObservationStore,
  type CaseProofSyntheticVisionObservationWriteResult
} from "../platform/caseProofSyntheticVisionObservationStore";
import {
  buildCaseProofSyntheticTesterAssetAcceptanceEvidence,
  parseCaseProofSyntheticTesterAssetAcceptanceEvidence
} from "../platform/caseProofSyntheticTesterAssetAcceptanceEvidence";
import type { CaseProofTemplateKey } from "../platform/caseRequirementTemplates";
import type { FetchFn } from "./aiExtract";

export {
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS,
  CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
  CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION
};
export const CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID = CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS[0];
export const CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION = "caseproof.syntheticDentalEvidencePrompt.v7";
export const CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION = "caseproof.syntheticDentalEvidenceModelPolicy.v2";
export const CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION = "caseproof.packetCompletenessEvaluator.v2";
export const CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION = "caseproof.syntheticDentalEvidenceTrial.v2";
export const CASEPROOF_SYNTHETIC_VISION_TIMEOUT_MS = 45_000;
export const CASEPROOF_SYNTHETIC_VISION_READINESS_TIMEOUT_MS = 5_000;
export const CASEPROOF_SYNTHETIC_VISION_RATE_LIMIT = 3;
export const CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS = 15 * 60 * 1000;

const MAX_ASSET_BYTES = 8 * 1024 * 1024;
const MAX_REVIEW_ASSET_BYTES = 16 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const confidenceBandSchema = z.enum(["high", "medium", "low"]);
const caseTypeSchema = z.enum(["single_crown", "partial_denture", "implant_crown", "complete_denture", "unknown"]);
const sourceTypeSchema = z.enum([
  "rx_document",
  "impression",
  "model",
  "bite_registration",
  "component_evidence",
  "unknown"
]);
const archSchema = z.enum(["upper", "lower", "bite", "not_applicable", "unknown"]);
const sourceRoleSchema = z.enum(["prescription", "working", "opposing", "bite", "component", "unknown"]);
const presenceSchema = z.enum(["appears_present", "appears_missing", "unclear", "not_applicable"]);
const reasonCodeSchema = z.enum([
  "visible_text",
  "visible_anatomy",
  "visible_geometry",
  "visible_component",
  "visible_marking",
  "quality_defect_visible",
  "required_evidence_absent",
  "sources_consistent",
  "sources_conflict",
  "insufficient_evidence",
  "low_image_quality",
  "not_applicable"
]);
const requirementKeySchema = z.enum([
  "rx_document",
  "requested_return_date",
  "scan_or_impression",
  "working_model_or_impression",
  "opposing",
  "bite",
  "partial_design",
  "complete_design",
  "rx_consistency",
  "implant_parts_confirmed",
  "impression_quality"
]);
const qualityCategorySchema = z.enum([
  "void_or_pull",
  "distortion",
  "incomplete_anatomy",
  "model_damage",
  "design_marking_visibility",
  "bite_capture",
  "image_quality",
  "component_label_legibility"
]);
const consistencyCheckKeySchema = z.enum(["case_type_match", "arch_match", "component_match"]);
const evidenceIdSchema = z.string().regex(/^evidence:source-\d{2}$/u);
const regionSchema = z
  .object({
    x: z.number().int().min(0).max(999),
    y: z.number().int().min(0).max(999),
    width: z.number().int().min(1).max(1000),
    height: z.number().int().min(1).max(1000)
  })
  .strict()
  .refine((region) => region.x + region.width <= 1000 && region.y + region.height <= 1000, {
    message: "Evidence regions must remain inside normalized bounds."
  });
const citationSchema = z
  .object({ evidenceId: evidenceIdSchema, region: regionSchema })
  .strict();
const citationsSchema = z.array(citationSchema).min(1).max(8);
const runtimeReadinessSchema = z
  .object({
    schemaVersion: z.literal("caseproof.syntheticVisionRuntimeReadiness.v1"),
    status: z.literal("ready"),
    syntheticOnly: z.literal(true),
    providerCallMade: z.literal(false)
  })
  .strict();

const reviewBodySchema = z
  .object({
    schemaVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION),
    fixtureId: z.enum(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS)
  })
  .strict();
const fixtureParamsSchema = z.object({ fixtureId: z.enum(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS) }).strict();
const assetParamsSchema = z
  .object({
    fixtureId: z.enum(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS),
    assetId: z.string().regex(/^source-\d{2}$/u)
  })
  .strict();

const fieldKeySchema = z.enum([
  "tooth_or_site",
  "shade",
  "prescribed_arch",
  "retention_mode",
  "return_date_status",
  "material_or_design"
]);
const fieldValueCodeSchema = z.string().regex(
  /^(?:(?:tooth|site)_(?:0[1-9]|[12][0-9]|3[0-2])|shade_(?:a1|a2|a3|a3_5|a4|b[1-4]|c[1-4]|d[2-4]|bl[1-4])|upper|lower|both_arches|screw_retained|cement_retained|provided|not_provided|monolithic_zirconia|cast_metal_framework|pencil_design_visible|complete_denture_setup|other_visible)$/u
);

const upstreamResponseSchema = z
  .object({
    schemaVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION),
    fixtureSetVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION),
    fixtureId: z.enum(CASEPROOF_SYNTHETIC_VISION_FIXTURE_IDS),
    fixtureVersion: z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/u),
    requestNonce: z.string().uuid(),
    assetReceipts: z
      .array(
        z
          .object({
            evidenceId: evidenceIdSchema,
            assetVersion: z.string().regex(/^asset-\d{2}\.v[1-9]\d*$/u),
            sha256: z.string().regex(/^[a-f0-9]{64}$/u)
          })
          .strict()
      )
      .min(1)
      .max(8),
    providerLabel: z.literal("openai"),
    modelLabel: z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/u),
    modelPolicyVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION),
    promptVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION),
    caseClassification: z
      .object({
        caseType: caseTypeSchema,
        confidenceBand: confidenceBandSchema,
        reasonCode: reasonCodeSchema,
        evidence: citationsSchema
      })
      .strict(),
    sourceClassifications: z
      .array(
        z
          .object({
            evidenceId: evidenceIdSchema,
            sourceType: sourceTypeSchema,
            arch: archSchema,
            role: sourceRoleSchema,
            confidenceBand: confidenceBandSchema,
            reasonCode: reasonCodeSchema,
            regions: z.array(regionSchema).min(1).max(4)
          })
          .strict()
      )
      .min(1)
      .max(8),
    fieldSuggestions: z.array(
      z.object({
        fieldKey: fieldKeySchema,
        valueCode: fieldValueCodeSchema,
        confidenceBand: confidenceBandSchema,
        reasonCode: reasonCodeSchema,
        evidence: citationsSchema
      }).strict()
    ).max(6),
    requirements: z
      .array(
        z
          .object({
            requirementKey: requirementKeySchema,
            presence: presenceSchema,
            confidenceBand: confidenceBandSchema,
            reasonCode: reasonCodeSchema,
            evidence: citationsSchema
          })
          .strict()
      )
      .max(16),
    qualityFindings: z
      .array(
        z
          .object({
            qualityCode: qualityCategorySchema,
            state: z.enum(["observed", "not_observed", "unclear"]),
            confidenceBand: confidenceBandSchema,
            reasonCode: reasonCodeSchema,
            evidence: citationsSchema
          })
          .strict()
      )
      .max(16),
    crossChecks: z
      .array(
        z
          .object({
            checkKey: consistencyCheckKeySchema,
            status: z.enum(["consistent", "conflict", "unclear", "not_applicable"]),
            confidenceBand: confidenceBandSchema,
            reasonCode: reasonCodeSchema,
            evidence: citationsSchema
          })
          .strict()
      )
      .min(1)
      .max(3)
  })
  .strict();

type Upstream = z.infer<typeof upstreamResponseSchema>;
type UpstreamRequirement = Upstream["requirements"][number];

const requirementSets: Record<Exclude<z.infer<typeof caseTypeSchema>, "unknown">, readonly z.infer<typeof requirementKeySchema>[]> = {
  single_crown: [
    "rx_document",
    "requested_return_date",
    "scan_or_impression",
    "opposing",
    "bite",
    "impression_quality"
  ],
  partial_denture: [
    "rx_document",
    "requested_return_date",
    "working_model_or_impression",
    "opposing",
    "bite",
    "partial_design",
    "rx_consistency"
  ],
  implant_crown: [
    "rx_document",
    "requested_return_date",
    "scan_or_impression",
    "opposing",
    "bite",
    "implant_parts_confirmed",
    "impression_quality"
  ],
  complete_denture: [
    "rx_document",
    "requested_return_date",
    "working_model_or_impression",
    "opposing",
    "bite",
    "complete_design",
    "rx_consistency"
  ]
};

const requiredFieldSets: Record<Exclude<z.infer<typeof caseTypeSchema>, "unknown">, readonly z.infer<typeof fieldKeySchema>[]> = {
  single_crown: ["tooth_or_site", "shade", "return_date_status", "material_or_design"],
  partial_denture: ["prescribed_arch", "return_date_status", "material_or_design"],
  implant_crown: ["tooth_or_site", "shade", "retention_mode", "return_date_status", "material_or_design"],
  complete_denture: ["prescribed_arch", "return_date_status", "material_or_design"]
};

const requirementEvidenceCategories: Record<z.infer<typeof requirementKeySchema>, AiEvidenceCategory> = {
  rx_document: "rx_document",
  requested_return_date: "rx_document",
  scan_or_impression: "scan_or_impression",
  working_model_or_impression: "scan_or_impression",
  opposing: "opposing_record",
  bite: "bite_record",
  partial_design: "scan_or_impression",
  complete_design: "rx_document",
  rx_consistency: "rx_document",
  implant_parts_confirmed: "implant_parts",
  impression_quality: "scan_or_impression"
};

export interface CaseProofSyntheticVisionRouteOptions {
  fetchFn?: FetchFn;
  assetDirectory?: string;
  observationStore?: CaseProofSyntheticVisionObservationStore;
  assetOrderFn?: (
    assets: readonly CaseProofSyntheticVisionFixtureAsset[]
  ) => readonly CaseProofSyntheticVisionFixtureAsset[];
}

const observationCountSchema = z.number().int().min(0).max(20);
const observationBodySchema = z.object({
  schemaVersion: z.literal(1),
  fixtureSetVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION),
  sessionContext: z.enum(["unfamiliar_dental_tester_observed", "assisted_rehearsal"]),
  assetAssessmentCounts: z.object({
    acceptable: observationCountSchema,
    needsRevision: observationCountSchema,
    notAssessed: observationCountSchema
  }).strict(),
  comprehensionAssessmentCounts: z.object({
    demonstrated: observationCountSchema,
    needsReview: observationCountSchema,
    notAssessed: observationCountSchema
  }).strict(),
  sessionConditions: z.object({
    participantControlledBrowser: z.literal(true),
    visibleGuidanceOnly: z.literal(true),
    syntheticDataOnly: z.literal(true),
    ownerAttestedObservedSession: z.literal(true)
  }).strict()
}).strict().refine(
  (value) => Object.values(value.assetAssessmentCounts).reduce((total, count) => total + count, 0) === 20 &&
    Object.values(value.comprehensionAssessmentCounts).reduce((total, count) => total + count, 0) === 6,
  { message: "Assessment counts must match the fixed four-packet fixture set." }
);
const observationReceiptParamsSchema = z.object({ receiptId: z.string().uuid() }).strict();
const assetAcceptanceBodySchema = z.object({
  schemaVersion: z.literal(1),
  fixtureSetVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_OBSERVATION_FIXTURE_SET_VERSION),
  assetAssessmentCounts: z.object({
    acceptable: observationCountSchema,
    needsRevision: observationCountSchema,
    notAssessed: observationCountSchema
  }).strict(),
  ownerAttestedAssetAssessment: z.literal(true)
}).strict().refine(
  (value) => Object.values(value.assetAssessmentCounts).reduce((total, count) => total + count, 0) === 20,
  { message: "Asset assessment counts must match the fixed fixture set." }
);
const observationCloseBodySchema = z.object({
  schemaVersion: z.literal(1),
  closeoutChoice: z.literal("closed_synthetic_only")
}).strict();

function observationEtag(receiptId: string, revision: number): string {
  return `\"${receiptId}:${revision}\"`;
}

function parseObservationIfMatch(value: unknown, receiptId: string): number | null {
  if (typeof value !== "string") return null;
  const match = /^"([0-9a-f-]{36}):(1|2)"$/u.exec(value);
  return match && match[1] === receiptId ? Number(match[2]) : null;
}

function sendObservationWriteResult(reply: FastifyReply, result: CaseProofSyntheticVisionObservationWriteResult) {
  if ("receipt" in result) {
    reply.header("Cache-Control", "no-store, private");
    reply.header("ETag", observationEtag(result.receipt.receiptId, result.receipt.revision));
    return reply.code(result.kind === "saved" ? 201 : 200).send({ receipt: result.receipt });
  }
  if (result.kind === "not_found") return reply.code(404).send({ error: "not_found" });
  if (result.kind === "unavailable") return reply.code(503).send({ error: "observation_unavailable" });
  return reply.code(409).send({ error: result.kind === "stale" ? "stale_observation" : "ambiguous_scope" });
}

function sendAssetAcceptanceWriteResult(
  reply: FastifyReply,
  result: CaseProofSyntheticVisionAssetAcceptanceWriteResult
) {
  if ("receipt" in result) {
    reply.header("Cache-Control", "no-store, private");
    return reply.code(result.kind === "saved" ? 201 : 200).send({ receipt: result.receipt });
  }
  if (result.kind === "not_found") return reply.code(404).send({ error: "not_found" });
  if (result.kind === "unavailable") return reply.code(503).send({ error: "asset_acceptance_unavailable" });
  return reply.code(409).send({ error: result.kind === "stale" ? "asset_acceptance_already_recorded" : "ambiguous_scope" });
}

function randomizedAssetOrder(
  assets: readonly CaseProofSyntheticVisionFixtureAsset[]
): CaseProofSyntheticVisionFixtureAsset[] {
  const result = assets.map((asset) => ({ ...asset }));
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  if (result.length > 1 && result.every((asset, index) => asset.sha256 === assets[index].sha256)) {
    result.push(result.shift()!);
  }
  return result;
}

function reviewFixture(
  fixture: CaseProofSyntheticVisionFixture,
  assetOrderFn: (
    assets: readonly CaseProofSyntheticVisionFixtureAsset[]
  ) => readonly CaseProofSyntheticVisionFixtureAsset[] = randomizedAssetOrder
): CaseProofSyntheticVisionFixture {
  const ordered = assetOrderFn(fixture.assets).map((asset) => ({ ...asset }));
  const approvedHashes = new Set(fixture.assets.map((asset) => asset.sha256));
  if (
    ordered.length !== fixture.assets.length ||
    new Set(ordered.map((asset) => asset.sha256)).size !== ordered.length ||
    ordered.some((asset) => !approvedHashes.has(asset.sha256))
  ) {
    throw new Error("fixture_asset_order_invalid");
  }
  return {
    ...fixture,
    assets: ordered.map((asset, index) => ({
      ...asset,
      evidenceId: `evidence:source-${String(index + 1).padStart(2, "0")}`
    }))
  };
}

function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function fixtureMetadata() {
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtures: listCaseProofSyntheticVisionFixtures().map((fixture) => ({
      fixtureId: fixture.fixtureId,
      packetLabel: fixture.packetLabel,
      assetVersion: fixture.fixtureVersion,
      evidenceAssets: fixture.assets.map(({ assetId, evidenceId, mediaType }, index) => ({
        sourceId: assetId,
        sourceLabel: `Source image ${index + 1}`,
        evidenceId,
        mediaType
      }))
    }))
  };
}

function assetForId(fixture: CaseProofSyntheticVisionFixture, assetId: string) {
  return fixture.assets.find((asset) => asset.assetId === assetId);
}

async function defaultFetch(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  return { status: response.status, json: () => response.json() as Promise<unknown> };
}

async function loadFixtureAsset(assetDirectory: string, asset: CaseProofSyntheticVisionFixtureAsset): Promise<Buffer> {
  const bytes = await readFile(resolve(assetDirectory, asset.fileName));
  if (
    bytes.length === 0 ||
    bytes.length > MAX_ASSET_BYTES ||
    bytes.length < PNG_SIGNATURE.length ||
    !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
    createHash("sha256").update(bytes).digest("hex") !== asset.sha256
  ) {
    throw new Error("fixture_asset_unavailable");
  }
  return bytes;
}

function validateUpstreamForFixture(
  upstream: Upstream,
  fixture: CaseProofSyntheticVisionFixture,
  requestNonce: string
): boolean {
  if (
    upstream.fixtureId !== fixture.fixtureId ||
    upstream.fixtureSetVersion !== CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION ||
    upstream.fixtureVersion !== fixture.fixtureVersion ||
    upstream.requestNonce !== requestNonce
  ) {
    return false;
  }
  if (
    upstream.assetReceipts.length !== fixture.assets.length ||
    new Set(upstream.assetReceipts.map((receipt) => receipt.evidenceId)).size !== upstream.assetReceipts.length ||
    fixture.assets.some((asset) => !upstream.assetReceipts.some(
      (receipt) =>
        receipt.evidenceId === asset.evidenceId &&
        receipt.assetVersion === asset.assetVersion &&
        receipt.sha256 === asset.sha256
    ))
  ) {
    return false;
  }
  const evidenceIds = new Set(fixture.assets.map((asset) => asset.evidenceId));
  const classifications = upstream.sourceClassifications;
  if (
    classifications.length !== fixture.assets.length ||
    new Set(classifications.map((classification) => classification.evidenceId)).size !== classifications.length ||
    classifications.some((classification) => !evidenceIds.has(classification.evidenceId))
  ) {
    return false;
  }

  const allCitations = [
    ...upstream.caseClassification.evidence,
    ...upstream.fieldSuggestions.flatMap((field) => field.evidence),
    ...upstream.requirements.flatMap((requirement) => requirement.evidence),
    ...upstream.qualityFindings.flatMap((finding) => finding.evidence),
    ...upstream.crossChecks.flatMap((check) => check.evidence)
  ];
  if (allCitations.some((citation) => !evidenceIds.has(citation.evidenceId))) return false;

  const nonRxCaseEvidence = upstream.caseClassification.evidence.some((citation) =>
    classifications.some(
      (classification) =>
        classification.evidenceId === citation.evidenceId && classification.sourceType !== "rx_document"
    )
  );
  if (!nonRxCaseEvidence) return false;

  const caseType = upstream.caseClassification.caseType;
  const expectedRequirements = caseType === "unknown" ? [] : requirementSets[caseType];
  if (caseType !== "unknown" && !exactUniqueKeys(upstream.requirements.map((item) => item.requirementKey), expectedRequirements)) {
    return false;
  }
  if (new Set(upstream.requirements.map((item) => item.requirementKey)).size !== upstream.requirements.length) return false;
  if (new Set(upstream.fieldSuggestions.map((item) => item.fieldKey)).size !== upstream.fieldSuggestions.length) return false;
  if (upstream.fieldSuggestions.some((item) => !fieldValueAllowed(item.fieldKey, item.valueCode))) return false;
  if (
    caseType !== "unknown" &&
    requiredFieldSets[caseType].some((fieldKey) => !upstream.fieldSuggestions.some((item) => item.fieldKey === fieldKey))
  ) return false;
  if (new Set(upstream.crossChecks.map((item) => item.checkKey)).size !== upstream.crossChecks.length) return false;
  return true;
}

function fieldValueAllowed(fieldKey: z.infer<typeof fieldKeySchema>, valueCode: string): boolean {
  if (fieldKey === "tooth_or_site") return /^(?:tooth|site)_(?:0[1-9]|[12][0-9]|3[0-2])$/u.test(valueCode);
  if (fieldKey === "shade") return /^shade_(?:a1|a2|a3|a3_5|a4|b[1-4]|c[1-4]|d[2-4]|bl[1-4])$/u.test(valueCode);
  if (fieldKey === "prescribed_arch") return valueCode === "upper" || valueCode === "lower" || valueCode === "both_arches";
  if (fieldKey === "retention_mode") return valueCode === "screw_retained" || valueCode === "cement_retained";
  if (fieldKey === "return_date_status") return valueCode === "provided" || valueCode === "not_provided";
  return ["monolithic_zirconia", "cast_metal_framework", "pencil_design_visible", "complete_denture_setup", "other_visible"].includes(valueCode);
}

function exactUniqueKeys(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length &&
    new Set(actual).size === actual.length &&
    expected.every((key) => actual.includes(key));
}

function availableEvidence(upstream: Upstream) {
  const result: AiCaseReviewInputManifest["availableEvidence"] = [];
  for (const source of upstream.sourceClassifications) {
    const category = sourceEvidenceCategory(source.sourceType, source.role);
    if (!category) continue;
    result.push({
      evidenceId: source.evidenceId,
      evidenceCategory: category,
      labelCode: evidenceLabelCode(category),
      payloadIncluded: false
    });
  }
  return result;
}

function evidenceLabelCode(category: AiEvidenceCategory): AiEvidenceLabelCode {
  return category === "case_packet_scalar_fields" ? "case_fields" : category;
}

function sourceEvidenceCategory(
  sourceType: z.infer<typeof sourceTypeSchema>,
  role: z.infer<typeof sourceRoleSchema>
): AiEvidenceCategory | null {
  if (sourceType === "rx_document") return "rx_document";
  if (sourceType === "bite_registration") return "bite_record";
  if (sourceType === "component_evidence") return "implant_parts";
  if ((sourceType === "impression" || sourceType === "model") && role === "opposing") return "opposing_record";
  if (sourceType === "impression" || sourceType === "model") return "scan_or_impression";
  return null;
}

function buildManifest(
  fixture: CaseProofSyntheticVisionFixture,
  templateKey: CaseProofTemplateKey,
  upstream: Upstream
): AiCaseReviewInputManifest {
  return {
    manifestId: `caseproof:${fixture.fixtureId}:vision-v2`,
    packetId: fixture.fixtureId,
    reviewContext: "pre_ship_review",
    templateKey,
    payloadIncluded: false,
    expectedEvidence: requirementSets[templateKey as keyof typeof requirementSets].map((requirementKey) => ({
      requirementKey,
      evidenceCategory: requirementEvidenceCategories[requirementKey],
      required: true,
      labelCode: evidenceLabelCode(requirementEvidenceCategories[requirementKey])
    })),
    availableEvidence: availableEvidence(upstream)
  };
}

function normalizedRequirement(requirement: UpstreamRequirement): UpstreamRequirement {
  return requirement.presence === "appears_present" && requirement.confidenceBand === "low"
    ? { ...requirement, presence: "unclear", reasonCode: "insufficient_evidence" }
    : requirement;
}

function evaluationObservation(requirement: UpstreamRequirement): AiCaseReviewObservation {
  const reasonCode = requirement.presence === "appears_present"
    ? "category_appears_present"
    : requirement.presence === "appears_missing"
      ? "category_appears_missing"
      : requirement.presence === "not_applicable"
        ? "not_applicable_to_template"
        : "category_unclear";
  return {
    observationKey: `obs:${requirement.requirementKey}`,
    requirementKey: requirement.requirementKey,
    evidenceCategory: requirementEvidenceCategories[requirement.requirementKey],
    presence: requirement.presence,
    confidenceBand: requirement.confidenceBand,
    reasonCode
  };
}

function normalizedFields(fields: Upstream["fieldSuggestions"]) {
  return fields.map((field) => field.confidenceBand === "low"
    ? { ...field, valueCode: null, reasonCode: "insufficient_evidence" as const }
    : field
  );
}

function hasGroundedArchMatch(
  upstream: Upstream,
  caseType: z.infer<typeof caseTypeSchema>
): boolean {
  if (caseType !== "partial_denture" && caseType !== "complete_denture") return true;
  const archMatch = upstream.crossChecks.find((check) => check.checkKey === "arch_match");
  if (!archMatch) return false;
  const sourceByEvidence = new Map(
    upstream.sourceClassifications.map((source) => [source.evidenceId, source])
  );
  const citedSources = [...new Set(archMatch.evidence.map((ref) => ref.evidenceId))]
    .map((evidenceId) => sourceByEvidence.get(evidenceId))
    .filter((source): source is Upstream["sourceClassifications"][number] => Boolean(source));
  const hasRx = citedSources.some((source) => source.sourceType === "rx_document");
  const physicalArches = new Set(
    citedSources
      .filter((source) => source.sourceType === "impression" || source.sourceType === "model")
      .map((source) => source.arch)
  );
  return hasRx && (caseType === "complete_denture"
    ? physicalArches.has("upper") && physicalArches.has("lower")
    : physicalArches.has("upper") || physicalArches.has("lower"));
}

const fieldLabels: Record<z.infer<typeof fieldKeySchema>, string> = {
  tooth_or_site: "Tooth or implant site",
  shade: "Shade",
  prescribed_arch: "Prescribed arch",
  retention_mode: "Retention mode",
  return_date_status: "Return date",
  material_or_design: "Material or design"
};

const requirementLabels: Record<z.infer<typeof requirementKeySchema>, string> = {
  rx_document: "Prescription",
  requested_return_date: "Requested return date",
  scan_or_impression: "Working scan or impression",
  working_model_or_impression: "Working model or impression",
  opposing: "Opposing evidence",
  bite: "Bite registration",
  partial_design: "Partial design",
  complete_design: "Complete denture setup instructions",
  rx_consistency: "Prescription and physical evidence agree",
  implant_parts_confirmed: "Implant components confirmed",
  impression_quality: "Impression quality"
};

function displayFieldValue(valueCode: string | null): string | null {
  if (valueCode === null) return null;
  const numbered = /^(?:tooth|site)_(\d{2})$/u.exec(valueCode);
  if (numbered) return String(Number(numbered[1]));
  if (valueCode.startsWith("shade_")) {
    return valueCode.slice("shade_".length).replace("_", ".").toUpperCase();
  }
  const labels: Record<string, string> = {
    upper: "Upper",
    lower: "Lower",
    both_arches: "Upper and lower",
    screw_retained: "Screw retained",
    cement_retained: "Cement retained",
    provided: "Provided",
    not_provided: "Not provided",
    monolithic_zirconia: "Monolithic zirconia",
    cast_metal_framework: "Cast metal framework",
    pencil_design_visible: "Pencil design visible",
    complete_denture_setup: "Complete denture setup",
    other_visible: "Other visible material or design"
  };
  return labels[valueCode] ?? null;
}

function fieldRequired(fieldKey: z.infer<typeof fieldKeySchema>, templateKey: CaseProofTemplateKey | null): boolean {
  if (fieldKey === "return_date_status" || fieldKey === "material_or_design") return true;
  if (fieldKey === "tooth_or_site") return templateKey === "single_crown" || templateKey === "implant_crown";
  if (fieldKey === "shade") return templateKey === "single_crown" || templateKey === "implant_crown";
  if (fieldKey === "prescribed_arch") return templateKey === "partial_denture" || templateKey === "complete_denture";
  return templateKey === "implant_crown";
}

function requirementState(presence: UpstreamRequirement["presence"]) {
  if (presence === "appears_present") return "present" as const;
  if (presence === "appears_missing") return "missing" as const;
  return presence;
}

function publicEvidenceIds(
  evidence: Array<{ evidenceId: string }>,
  fixture: CaseProofSyntheticVisionFixture
): string[] {
  return [...new Set(evidence.map((item) => {
    const asset = fixture.assets.find((candidate) => candidate.evidenceId === item.evidenceId);
    if (!asset) throw new Error("fixture_evidence_mapping_invalid");
    return `evidence:${asset.assetId}`;
  }))];
}

function evidenceRegions(evidence: Array<{ region: z.infer<typeof regionSchema> }>) {
  return evidence.map((item) => item.region);
}

function publicEvidenceRegions(
  evidence: Array<{ evidenceId: string; region: z.infer<typeof regionSchema> }>,
  fixture: CaseProofSyntheticVisionFixture
) {
  return evidence.map((item) => ({
    evidenceId: publicEvidenceIds([{ evidenceId: item.evidenceId }], fixture)[0],
    region: item.region
  }));
}

function qualityRequirementKey(qualityCode: z.infer<typeof qualityCategorySchema>) {
  if (qualityCode === "design_marking_visibility") return "partial_design";
  if (qualityCode === "component_label_legibility") return "implant_parts_confirmed";
  if (qualityCode === "bite_capture") return "bite";
  return "impression_quality";
}

function qualityLabel(qualityCode: z.infer<typeof qualityCategorySchema>) {
  return qualityCode.split("_").map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}

function crossCheckRequirementKey(checkKey: z.infer<typeof consistencyCheckKeySchema>) {
  if (checkKey === "arch_match") return "rx_consistency";
  if (checkKey === "component_match") return "implant_parts_confirmed";
  return "case_type_classification";
}

function crossCheckLabel(checkKey: z.infer<typeof consistencyCheckKeySchema>) {
  if (checkKey === "arch_match") return "Prescription arch matches physical evidence";
  if (checkKey === "component_match") return "Implant component evidence matches prescription";
  return "Case type agrees across sources";
}

export function pruneSyntheticVisionReviewStarts(
  startedReviewTimes: Map<string, number[]>,
  now: number
): void {
  const cutoff = now - CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS;
  for (const [key, startedAtValues] of startedReviewTimes) {
    const recent = startedAtValues.filter((startedAt) => startedAt > cutoff);
    if (recent.length === 0) startedReviewTimes.delete(key);
    else if (recent.length !== startedAtValues.length) startedReviewTimes.set(key, recent);
  }
}

export function registerCaseProofSyntheticVisionRoutes(
  app: FastifyInstance,
  config: AppConfig,
  options: CaseProofSyntheticVisionRouteOptions = {}
): void {
  const assetDirectory = options.assetDirectory ?? resolve(process.cwd(), "assets", "caseproof-synthetic-vision");
  const fetchFn = options.fetchFn ?? defaultFetch;
  const assetOrderFn = options.assetOrderFn ?? randomizedAssetOrder;
  const startedReviewTimes = new Map<string, number[]>();
  let reviewInFlight = false;
  const configuredTesterAssetAcceptance =
    parseCaseProofSyntheticTesterAssetAcceptanceEvidence(
      config.caseProofSyntheticTesterAssetAcceptanceEvidenceJson,
      config.caseProofSyntheticTesterAssetAcceptanceSigningKey
    );
  const testerAssetAcceptanceReady = !config.caseProofSyntheticTesterEnabled || Boolean(
    configuredTesterAssetAcceptance &&
    config.caseProofSyntheticTesterAssetAcceptanceManifestSha256 ===
      configuredTesterAssetAcceptance.assetManifestSha256 &&
    config.caseProofSyntheticTesterAssetAcceptanceReceiptSha256 ===
      configuredTesterAssetAcceptance.receiptSha256
  );
  const gate = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!config.caseProofSyntheticVisionDemoEnabled || !testerAssetAcceptanceReady) {
      return disabled(request, reply);
    }
  };
  const requireSyntheticVisionRole = requireAnyRole(
    config,
    config.caseProofSyntheticTesterEnabled ? ["caseproof_tester", "admin"] : ["admin"]
  );
  const requireObservationOwner = requireAnyRole(config, ["admin"]);

  app.get(
    "/v1/internal/caseproof/synthetic-vision/fixtures",
    { onRequest: gate, preHandler: requireSyntheticVisionRole },
    async (_request, reply) => {
      reply.header("Cache-Control", "no-store, private");
      return reply.send(fixtureMetadata());
    }
  );

  app.get(
    "/v1/internal/caseproof/synthetic-vision/readiness",
    { onRequest: gate, preHandler: requireSyntheticVisionRole },
    async (_request, reply) => {
      reply.header("Cache-Control", "no-store, private");
      try {
        const upstreamResponse = await fetchFn(
          new URL("/v1/caseproof/synthetic-vision-readiness", config.aiProxyUrl).toString(),
          {
            method: "GET",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${config.caseProofSyntheticVisionProxyBearerToken}`
            },
            redirect: "error",
            signal: AbortSignal.timeout(CASEPROOF_SYNTHETIC_VISION_READINESS_TIMEOUT_MS)
          }
        );
        if (upstreamResponse.status !== 200) {
          return reply.code(503).send({ error: "vision_runtime_unavailable" });
        }
        const parsed = runtimeReadinessSchema.safeParse(await upstreamResponse.json());
        if (!parsed.success) {
          return reply.code(503).send({ error: "vision_runtime_unavailable" });
        }
        return reply.send(parsed.data);
      } catch {
        return reply.code(503).send({ error: "vision_runtime_unavailable" });
      }
    }
  );

  if (options.observationStore) {
    if (
      options.observationStore.getAssetAcceptanceForActor &&
      options.observationStore.recordAssetAcceptanceForActor
    ) {
      app.get(
        "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
        { onRequest: gate, preHandler: requireObservationOwner },
        async (request, reply) => {
          const result = await options.observationStore!.getAssetAcceptanceForActor!(request.actor!.id);
          if (result.kind === "ready") {
            reply.header("Cache-Control", "no-store, private");
            return reply.send({ receipt: result.receipt });
          }
          if (result.kind === "not_found") return reply.code(404).send({ error: "not_found" });
          if (result.kind === "unavailable") return reply.code(503).send({ error: "asset_acceptance_unavailable" });
          return reply.code(409).send({ error: "ambiguous_scope" });
        }
      );

      app.get(
        "/v1/internal/caseproof/synthetic-vision/asset-acceptance/admission-evidence",
        { onRequest: gate, preHandler: requireObservationOwner },
        async (request, reply) => {
          const result = await options.observationStore!.getAssetAcceptanceForActor!(request.actor!.id);
          if (result.kind === "ready") {
            const evidence = result.receipt
              ? buildCaseProofSyntheticTesterAssetAcceptanceEvidence(
                  result.receipt,
                  config.caseProofSyntheticTesterAssetAcceptanceSigningKey
                )
              : null;
            if (!evidence) return reply.code(409).send({ error: "asset_acceptance_not_accepted" });
            reply.header("Cache-Control", "no-store, private");
            return reply.send({ assetAcceptance: evidence });
          }
          if (result.kind === "not_found") return reply.code(404).send({ error: "not_found" });
          if (result.kind === "unavailable") return reply.code(503).send({ error: "asset_acceptance_unavailable" });
          return reply.code(409).send({ error: "ambiguous_scope" });
        }
      );

      app.put(
        "/v1/internal/caseproof/synthetic-vision/asset-acceptance",
        { onRequest: gate, preHandler: requireObservationOwner },
        async (request, reply) => {
          const parsed = assetAcceptanceBodySchema.safeParse(request.body);
          if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
          return sendAssetAcceptanceWriteResult(
            reply,
            await options.observationStore!.recordAssetAcceptanceForActor!(request.actor!.id, {
              ...parsed.data,
              assetManifestSha256: caseProofSyntheticVisionAssetManifestSha256()
            })
          );
        }
      );
    }

    app.put(
      "/v1/internal/caseproof/synthetic-vision/facilitated-observation/scope",
      { onRequest: gate, preHandler: requireObservationOwner },
      async (request, reply) => {
        const result = await options.observationStore!.prepareForActor(request.actor!.id);
        if (result.kind === "created" || result.kind === "ready") {
          reply.header("Cache-Control", "no-store, private");
          return reply.code(result.kind === "created" ? 201 : 200).send({
            scopeStatus: "ready",
            created: result.kind === "created",
            syntheticOnly: true,
            production: "closed",
            phi: "excluded"
          });
        }
        if (result.kind === "unavailable") {
          return reply.code(503).send({ error: "observation_unavailable" });
        }
        return reply.code(409).send({ error: "ambiguous_scope" });
      }
    );

    app.get(
      "/v1/internal/caseproof/synthetic-vision/facilitated-observation",
      { onRequest: gate, preHandler: requireObservationOwner },
      async (request, reply) => {
        const result = await options.observationStore!.getLatestForActor(request.actor!.id);
        if (result.kind === "ready") {
          reply.header("Cache-Control", "no-store, private");
          if (result.receipt) reply.header("ETag", observationEtag(result.receipt.receiptId, result.receipt.revision));
          return reply.send({ receipt: result.receipt });
        }
        if (result.kind === "not_found") return reply.code(404).send({ error: "not_found" });
        if (result.kind === "unavailable") return reply.code(503).send({ error: "observation_unavailable" });
        return reply.code(409).send({ error: "ambiguous_scope" });
      }
    );

    app.put(
      "/v1/internal/caseproof/synthetic-vision/facilitated-observation",
      { onRequest: gate, preHandler: requireObservationOwner },
      async (request, reply) => {
        const parsed = observationBodySchema.safeParse(request.body);
        if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
        return sendObservationWriteResult(
          reply,
          await options.observationStore!.recordForActor(request.actor!.id, parsed.data)
        );
      }
    );

    app.put(
      "/v1/internal/caseproof/synthetic-vision/facilitated-observation/:receiptId/closeout",
      { onRequest: gate, preHandler: requireObservationOwner },
      async (request, reply) => {
        const params = observationReceiptParamsSchema.safeParse(request.params);
        const body = observationCloseBodySchema.safeParse(request.body);
        if (!params.success || !body.success) return reply.code(400).send({ error: "invalid_request" });
        const expectedRevision = parseObservationIfMatch(request.headers["if-match"], params.data.receiptId);
        if (expectedRevision === null) return reply.code(428).send({ error: "if_match_required" });
        return sendObservationWriteResult(
          reply,
          await options.observationStore!.closeForActor(
            request.actor!.id,
            params.data.receiptId,
            expectedRevision
          )
        );
      }
    );
  }

  app.get(
    "/v1/internal/caseproof/synthetic-vision/fixtures/:fixtureId/assets/:assetId",
    { onRequest: gate, preHandler: requireSyntheticVisionRole },
    async (request, reply) => {
      const parsed = assetParamsSchema.safeParse(request.params);
      if (!parsed.success) return reply.code(404).send({ error: "not_found" });
      const fixture = getCaseProofSyntheticVisionFixture(parsed.data.fixtureId);
      const asset = fixture && assetForId(fixture, parsed.data.assetId);
      if (!fixture || !asset) return reply.code(404).send({ error: "not_found" });
      try {
        const bytes = await loadFixtureAsset(assetDirectory, asset);
        reply.header("Cache-Control", "no-store, private");
        return reply.type(asset.mediaType).send(bytes);
      } catch {
        return reply.code(503).send({ error: "fixture_unavailable" });
      }
    }
  );

  app.post(
    "/v1/internal/caseproof/synthetic-vision/reviews",
    { onRequest: gate, preHandler: requireSyntheticVisionRole },
    async (request, reply) => {
      const parsed = reviewBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });
      const fixture = getCaseProofSyntheticVisionFixture(parsed.data.fixtureId);
      if (!fixture) return reply.code(404).send({ error: "not_found" });

      const rateKey = `${request.actor!.id}\u0000${fixture.fixtureId}`;
      const now = Date.now();
      pruneSyntheticVisionReviewStarts(startedReviewTimes, now);
      const recentReviews = (startedReviewTimes.get(rateKey) ?? []).filter(
        (startedAt) => startedAt > now - CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS
      );
      if (recentReviews.length >= CASEPROOF_SYNTHETIC_VISION_RATE_LIMIT) {
        return reply.code(429).send({ error: "rate_limited" });
      }
      if (reviewInFlight) return reply.code(409).send({ error: "review_in_progress" });

      reviewInFlight = true;
      startedReviewTimes.set(rateKey, [...recentReviews, now]);
      const startedAt = Date.now();
      try {
        const orderedFixture = reviewFixture(fixture, assetOrderFn);
        const loadedAssets = await Promise.all(
          orderedFixture.assets.map(async (asset) => ({ asset, bytes: await loadFixtureAsset(assetDirectory, asset) }))
        );
        if (loadedAssets.reduce((total, item) => total + item.bytes.length, 0) > MAX_REVIEW_ASSET_BYTES) {
          return reply.code(503).send({ error: "fixture_unavailable" });
        }
        const requestNonce = randomUUID();
        const upstreamResponse = await fetchFn(
          new URL("/v1/caseproof/synthetic-vision-review", config.aiProxyUrl).toString(),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${config.caseProofSyntheticVisionProxyBearerToken}`
            },
            body: JSON.stringify({
              schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
              fixtureSetVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_SET_VERSION,
              fixtureId: fixture.fixtureId,
              fixtureVersion: fixture.fixtureVersion,
              requestNonce,
              images: loadedAssets.map(({ asset, bytes }, index) => ({
                sourceId: `source-${String(index + 1).padStart(2, "0")}`,
                evidenceId: asset.evidenceId,
                assetVersion: asset.assetVersion,
                mediaType: asset.mediaType,
                sha256: asset.sha256,
                imageBase64: bytes.toString("base64")
              }))
            }),
            signal: AbortSignal.timeout(CASEPROOF_SYNTHETIC_VISION_TIMEOUT_MS)
          }
        );
        if (upstreamResponse.status !== 200) {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        let upstreamPayload: unknown;
        try {
          upstreamPayload = await upstreamResponse.json();
        } catch {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        const parsedUpstream = upstreamResponseSchema.safeParse(upstreamPayload);
        if (!parsedUpstream.success || !validateUpstreamForFixture(parsedUpstream.data, orderedFixture, requestNonce)) {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        const upstream = parsedUpstream.data;
        const normalizedRequirements = upstream.requirements.map(normalizedRequirement);
        const inferredCaseType = upstream.caseClassification.confidenceBand === "low"
          ? "unknown"
          : upstream.caseClassification.caseType;
        if (!hasGroundedArchMatch(upstream, inferredCaseType)) {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        const templateKey: CaseProofTemplateKey | null = inferredCaseType === "unknown" ? null : inferredCaseType;
        const result = templateKey
          ? evaluateAiCaseReviewObservations(
              buildManifest(orderedFixture, templateKey, upstream),
              normalizedRequirements.map(evaluationObservation),
              { resultId: `caseproof:synthetic-vision:${randomUUID()}` }
            )
          : null;
        const normalizedFieldSuggestions = normalizedFields(upstream.fieldSuggestions);
        const publicRequirements = normalizedRequirements.map((requirement) => ({
          itemKey: `requirement:${requirement.requirementKey}`,
          requirementKey: requirement.requirementKey,
          label: requirementLabels[requirement.requirementKey],
          state: requirementState(requirement.presence),
          confidenceBand: requirement.confidenceBand,
          reasonCode: requirement.reasonCode,
          evidenceIds: publicEvidenceIds(requirement.evidence, orderedFixture),
          evidenceRegions: publicEvidenceRegions(requirement.evidence, orderedFixture),
          required: true,
          regions: evidenceRegions(requirement.evidence)
        }));

        reply.header("Cache-Control", "no-store, private");
        return reply.send({
          schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
          fixtureId: fixture.fixtureId,
          assetVersion: fixture.fixtureVersion,
          evidence: orderedFixture.assets.map(({ assetId, mediaType }, index) => ({
            sourceId: assetId,
            sourceLabel: `Source image ${index + 1}`,
            evidenceId: `evidence:${assetId}`,
            mediaType
          })),
          classification: {
            caseType: inferredCaseType,
            confidenceBand: upstream.caseClassification.confidenceBand,
            reasonCode: upstream.caseClassification.reasonCode,
            evidenceIds: publicEvidenceIds(upstream.caseClassification.evidence, orderedFixture),
            evidenceRegions: publicEvidenceRegions(upstream.caseClassification.evidence, orderedFixture)
          },
          sourceClassifications: upstream.sourceClassifications.map((classification) => ({
            sourceId: orderedFixture.assets.find((asset) => asset.evidenceId === classification.evidenceId)!.assetId,
            evidenceIds: publicEvidenceIds([{ evidenceId: classification.evidenceId }], orderedFixture),
            sourceType: classification.sourceType,
            arch: classification.arch,
            role: classification.role,
            confidenceBand: classification.confidenceBand,
            evidenceRegions: classification.regions.map((region) => ({
              evidenceId: publicEvidenceIds([{ evidenceId: classification.evidenceId }], orderedFixture)[0],
              region
            })),
            regions: classification.regions
          })),
          fieldSuggestions: normalizedFieldSuggestions.map((field) => ({
            fieldKey: field.fieldKey,
            label: fieldLabels[field.fieldKey],
            value: displayFieldValue(field.valueCode),
            evidenceIds: publicEvidenceIds(field.evidence, orderedFixture),
            evidenceRegions: publicEvidenceRegions(field.evidence, orderedFixture),
            confidenceBand: field.confidenceBand,
            required: fieldRequired(field.fieldKey, templateKey),
            regions: evidenceRegions(field.evidence)
          })),
          qualityFindings: upstream.qualityFindings.map((finding, index) => ({
            itemKey: `quality:${finding.qualityCode}:${index + 1}`,
            requirementKey: qualityRequirementKey(finding.qualityCode),
            label: qualityLabel(finding.qualityCode),
            state: finding.state,
            confidenceBand: finding.confidenceBand,
            reasonCode: finding.reasonCode,
            evidenceIds: publicEvidenceIds(finding.evidence, orderedFixture),
            evidenceRegions: publicEvidenceRegions(finding.evidence, orderedFixture),
            required: true,
            regions: evidenceRegions(finding.evidence)
          })),
          crossChecks: upstream.crossChecks.map((check) => ({
            itemKey: `cross_check:${check.checkKey}`,
            requirementKey: crossCheckRequirementKey(check.checkKey),
            label: crossCheckLabel(check.checkKey),
            state: check.status,
            confidenceBand: check.confidenceBand,
            reasonCode: check.reasonCode,
            evidenceIds: publicEvidenceIds(check.evidence, orderedFixture),
            evidenceRegions: publicEvidenceRegions(check.evidence, orderedFixture),
            required: true,
            regions: evidenceRegions(check.evidence)
          })),
          review: result
            ? {
                status: result.status,
                requirements: publicRequirements,
                issues: result.issues.map(({ code, requirementKey }) => ({ code, requirementKey }))
              }
            : {
                status: "insufficient_evidence",
                requirements: publicRequirements,
                issues: [{ code: "case_type_unclear" }]
              },
          telemetry: {
            providerLabel: upstream.providerLabel,
            modelLabel: upstream.modelLabel,
            durationMs: Date.now() - startedAt
          },
          evaluationBaseline: {
            schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
            fixtureVersion: fixture.fixtureVersion,
            promptVersion: upstream.promptVersion,
            modelLabel: upstream.modelLabel,
            modelPolicyVersion: upstream.modelPolicyVersion,
            evaluatorVersion: CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION,
            configurationVersion: CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION
          },
          humanReviewRequired: true,
          autonomousApprovalAllowed: false
        });
      } catch {
        return reply.code(502).send({ error: "vision_review_unavailable" });
      } finally {
        reviewInFlight = false;
      }
    }
  );
}
