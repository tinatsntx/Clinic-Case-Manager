import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import {
  evaluateAiCaseReviewObservations,
  type AiCaseReviewInputManifest,
  type AiCaseReviewObservation
} from "../platform/aiCasePacketReview";
import { getRequirementTemplate } from "../platform/caseRequirementTemplates";
import type { FetchFn } from "./aiExtract";

export const CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID = "synthetic-crown-missing-return-date-v1";
export const CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION = "caseproof.syntheticVisionReview.v1";
export const CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION = "caseproof.syntheticVisionPrompt.v1";
export const CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION = "caseproof.syntheticVisionModelPolicy.v1";
export const CASEPROOF_SYNTHETIC_VISION_EVALUATOR_VERSION = "caseproof.packetCompletenessEvaluator.v1";
export const CASEPROOF_SYNTHETIC_VISION_CONFIGURATION_VERSION = "caseproof.syntheticVisionDemo.v1";
export const CASEPROOF_SYNTHETIC_VISION_TIMEOUT_MS = 45_000;
export const CASEPROOF_SYNTHETIC_VISION_RATE_LIMIT = 3;
export const CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS = 15 * 60 * 1000;

type FixtureAsset = {
  assetId: "image-01" | "image-02" | "image-03" | "image-04";
  fileName: "rx-card-v1.png" | "prep-impression-v1.png" | "opposing-impression-v1.png" | "bite-registration-v1.png";
  mediaType: "image/png";
  evidenceId: "evidence:image-01" | "evidence:image-02" | "evidence:image-03" | "evidence:image-04";
  evidenceCategory: "rx_document" | "scan_or_impression" | "opposing_record" | "bite_record";
  labelCode: "rx_document" | "scan_or_impression" | "opposing_record" | "bite_record";
};

const fixtureAssets: readonly FixtureAsset[] = [
  {
    assetId: "image-01",
    fileName: "rx-card-v1.png",
    mediaType: "image/png",
    evidenceId: "evidence:image-01",
    evidenceCategory: "rx_document",
    labelCode: "rx_document"
  },
  {
    assetId: "image-02",
    fileName: "prep-impression-v1.png",
    mediaType: "image/png",
    evidenceId: "evidence:image-02",
    evidenceCategory: "scan_or_impression",
    labelCode: "scan_or_impression"
  },
  {
    assetId: "image-03",
    fileName: "opposing-impression-v1.png",
    mediaType: "image/png",
    evidenceId: "evidence:image-03",
    evidenceCategory: "opposing_record",
    labelCode: "opposing_record"
  },
  {
    assetId: "image-04",
    fileName: "bite-registration-v1.png",
    mediaType: "image/png",
    evidenceId: "evidence:image-04",
    evidenceCategory: "bite_record",
    labelCode: "bite_record"
  }
] as const;

const reviewBodySchema = z
  .object({
    schemaVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION),
    fixtureId: z.literal(CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID)
  })
  .strict();

const fixtureParamsSchema = z
  .object({ fixtureId: z.literal(CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID) })
  .strict();

const assetParamsSchema = fixtureParamsSchema
  .extend({ assetId: z.enum(["image-01", "image-02", "image-03", "image-04"]) })
  .strict();

const proxyEvidenceIdSchema = z.enum([
  "evidence:image-01",
  "evidence:image-02",
  "evidence:image-03",
  "evidence:image-04"
]);

const toothValueSchema = z.enum([
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16",
  "17", "18", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30", "31", "32"
]);
const productValueSchema = z.enum(["single_crown", "bridge", "implant_crown", "partial_denture", "full_denture"]);
const shadeValueSchema = z.enum([
  "A1", "A2", "A3", "A3.5", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D2", "D3", "D4",
  "BL1", "BL2", "BL3", "BL4"
]);
const uniqueProxyEvidenceIds = z.array(proxyEvidenceIdSchema).min(1).max(4).refine(
  (evidenceIds) => new Set(evidenceIds).size === evidenceIds.length,
  "Evidence IDs must be unique."
);

function fieldSuggestionSchema<Value extends z.ZodTypeAny>(value: Value) {
  return z
    .object({
      value,
      evidenceIds: uniqueProxyEvidenceIds,
      confidenceBand: z.enum(["high", "medium", "low"])
    })
    .strict();
}

const upstreamResponseSchema = z
  .object({
    schemaVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION),
    providerLabel: z.literal("openai"),
    modelLabel: z.string().regex(/^[A-Za-z0-9._:-]{1,80}$/u),
    modelPolicyVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_MODEL_POLICY_VERSION),
    promptVersion: z.literal(CASEPROOF_SYNTHETIC_VISION_PROMPT_VERSION),
    fieldSuggestions: z
      .object({
        tooth: fieldSuggestionSchema(z.union([toothValueSchema, z.null()])),
        product: fieldSuggestionSchema(z.union([productValueSchema, z.null()])),
        shade: fieldSuggestionSchema(z.union([shadeValueSchema, z.null()]))
      })
      .strict(),
    observations: z
      .array(
        z
          .object({
            observationKey: z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/u),
            requirementKey: z.enum(["rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite"]),
            presence: z.enum([
              "appears_present",
              "appears_missing",
              "unclear",
              "not_applicable",
              "not_reviewed"
            ]),
            confidenceBand: z.enum(["high", "medium", "low", "not_applicable"]),
            reasonCode: z.enum([
              "metadata_match",
              "category_appears_present",
              "category_appears_missing",
              "category_unclear",
              "human_confirmation_needed",
              "not_applicable_to_template",
              "not_reviewed"
            ]),
            evidenceIds: uniqueProxyEvidenceIds
          })
          .strict()
      )
      .length(5)
      .superRefine((observations, context) => {
        const required = ["rx_document", "requested_return_date", "scan_or_impression", "opposing", "bite"] as const;
        for (const requirementKey of required) {
          if (observations.filter((observation) => observation.requirementKey === requirementKey).length !== 1) {
            context.addIssue({ code: z.ZodIssueCode.custom, message: "Each required observation must appear exactly once." });
            return;
          }
        }
      })
  })
  .strict();

export interface CaseProofSyntheticVisionRouteOptions {
  fetchFn?: FetchFn;
  assetDirectory?: string;
}

function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function fixtureManifest(): AiCaseReviewInputManifest {
  return {
    manifestId: "caseproof:synthetic-crown-missing-return-date-v1:vision",
    packetId: "synthetic-crown-missing-return-date-v1",
    reviewContext: "pre_ship_review",
    templateKey: "single_crown",
    payloadIncluded: false,
    expectedEvidence: [
      {
        requirementKey: "rx_document",
        evidenceCategory: "rx_document",
        required: true,
        labelCode: "rx_document"
      },
      {
        requirementKey: "requested_return_date",
        evidenceCategory: "rx_document",
        required: true,
        labelCode: "rx_document"
      },
      {
        requirementKey: "scan_or_impression",
        evidenceCategory: "scan_or_impression",
        required: true,
        labelCode: "scan_or_impression"
      },
      {
        requirementKey: "opposing",
        evidenceCategory: "opposing_record",
        required: true,
        labelCode: "opposing_record"
      },
      {
        requirementKey: "bite",
        evidenceCategory: "bite_record",
        required: true,
        labelCode: "bite_record"
      }
    ],
    availableEvidence: fixtureAssets.map((asset) => ({
      evidenceId: asset.evidenceId,
      evidenceCategory: asset.evidenceCategory,
      labelCode: asset.labelCode,
      payloadIncluded: false
    }))
  };
}

function fixtureMetadata() {
  const template = getRequirementTemplate("single_crown");
  return {
    schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
    fixtures: [
      {
        fixtureId: CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID,
        template: {
          templateKey: template.templateKey,
          label: template.label,
          requirements: template.requirements.map(({ key, label, evidenceKind, importance }) => ({
            key,
            label,
            evidenceKind,
            importance
          }))
        },
        evidenceAssets: fixtureAssets.map(({ assetId, evidenceId, mediaType }, index) => ({
          sourceId: assetId,
          sourceLabel: `Source image ${index + 1}`,
          evidenceId,
          mediaType
        }))
      }
    ]
  };
}

function assetForId(assetId: string): FixtureAsset | undefined {
  return fixtureAssets.find((asset) => asset.assetId === assetId);
}

function evaluationObservation(
  observation: z.infer<typeof upstreamResponseSchema>["observations"][number]
): AiCaseReviewObservation {
  const categories = {
    rx_document: "rx_document",
    requested_return_date: "rx_document",
    scan_or_impression: "scan_or_impression",
    opposing: "opposing_record",
    bite: "bite_record"
  } as const;
  const { evidenceIds: _evidenceIds, ...withoutProvenance } = observation;
  return {
    ...withoutProvenance,
    evidenceCategory: categories[observation.requirementKey]
  };
}

function normalizedFieldSuggestions(fields: z.infer<typeof upstreamResponseSchema>["fieldSuggestions"]) {
  const normalize = <Value>(suggestion: { value: Value; confidenceBand: "high" | "medium" | "low"; evidenceIds: string[] }) =>
    suggestion.value !== null && suggestion.confidenceBand === "low"
      ? { ...suggestion, value: null }
      : suggestion;
  return {
    tooth: normalize(fields.tooth),
    product: normalize(fields.product),
    shade: normalize(fields.shade)
  };
}

async function defaultFetch(url: string, init: RequestInit) {
  const response = await fetch(url, init);
  return { status: response.status, json: () => response.json() as Promise<unknown> };
}

async function loadFixtureAsset(assetDirectory: string, asset: FixtureAsset): Promise<Buffer> {
  const bytes = await readFile(resolve(assetDirectory, asset.fileName));
  if (bytes.length === 0 || bytes.length > 8 * 1024 * 1024) {
    throw new Error("fixture_asset_unavailable");
  }
  return bytes;
}

export function registerCaseProofSyntheticVisionRoutes(
  app: FastifyInstance,
  config: AppConfig,
  options: CaseProofSyntheticVisionRouteOptions = {}
): void {
  const assetDirectory = options.assetDirectory ?? resolve(process.cwd(), "assets", "caseproof-synthetic-vision");
  const fetchFn = options.fetchFn ?? defaultFetch;
  const startedReviewTimes = new Map<string, number[]>();
  let reviewInFlight = false;
  const gate = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!config.caseProofSyntheticVisionDemoEnabled) {
      return disabled(request, reply);
    }
  };

  app.get(
    "/v1/internal/caseproof/synthetic-vision/fixtures",
    { onRequest: gate, preHandler: requireRole(config, "admin") },
    async (_request, reply) => {
      reply.header("Cache-Control", "no-store, private");
      return reply.send(fixtureMetadata());
    }
  );

  app.get(
    "/v1/internal/caseproof/synthetic-vision/fixtures/:fixtureId/assets/:assetId",
    { onRequest: gate, preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      const parsed = assetParamsSchema.safeParse(request.params);
      if (!parsed.success) return reply.code(404).send({ error: "not_found" });
      const asset = assetForId(parsed.data.assetId);
      if (!asset) return reply.code(404).send({ error: "not_found" });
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
    { onRequest: gate, preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      const parsed = reviewBodySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_body" });

      const actorId = request.actor!.id;
      const now = Date.now();
      const recentReviews = (startedReviewTimes.get(actorId) ?? []).filter(
        (startedAt) => startedAt > now - CASEPROOF_SYNTHETIC_VISION_RATE_WINDOW_MS
      );
      if (recentReviews.length >= CASEPROOF_SYNTHETIC_VISION_RATE_LIMIT) {
        return reply.code(429).send({ error: "rate_limited" });
      }
      if (reviewInFlight) {
        return reply.code(409).send({ error: "review_in_progress" });
      }

      reviewInFlight = true;
      startedReviewTimes.set(actorId, [...recentReviews, now]);
      const startedAt = Date.now();
      try {
        const loadedAssets = await Promise.all(
          fixtureAssets.map(async (asset) => ({ asset, bytes: await loadFixtureAsset(assetDirectory, asset) }))
        );
        const manifest = fixtureManifest();
        const upstreamResponse = await fetchFn(new URL(
          "/v1/caseproof/synthetic-vision-review",
          config.aiProxyUrl
        ).toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.caseProofSyntheticVisionProxyBearerToken}`
          },
          body: JSON.stringify({
            schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
            reviewSetId: "synthetic-vision-set-01",
            images: loadedAssets.map(({ asset, bytes }) => ({
              evidenceId: asset.evidenceId,
              mediaType: asset.mediaType,
              imageBase64: bytes.toString("base64")
            }))
          }),
          signal: AbortSignal.timeout(CASEPROOF_SYNTHETIC_VISION_TIMEOUT_MS)
        });
        if (upstreamResponse.status !== 200) {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        let upstreamPayload: unknown;
        try {
          upstreamPayload = await upstreamResponse.json();
        } catch {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        const upstream = upstreamResponseSchema.safeParse(upstreamPayload);
        if (!upstream.success) {
          return reply.code(502).send({ error: "vision_review_unavailable" });
        }
        const result = evaluateAiCaseReviewObservations(
          manifest,
          upstream.data.observations.map(evaluationObservation),
          { resultId: `caseproof:synthetic-vision:${randomUUID()}` }
        );
        const fieldSuggestions = normalizedFieldSuggestions(upstream.data.fieldSuggestions);
        reply.header("Cache-Control", "no-store, private");
        return reply.send({
          schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
          fixtureId: parsed.data.fixtureId,
          evidence: fixtureAssets.map(({ assetId, evidenceId, mediaType }, index) => ({
            sourceId: assetId,
            sourceLabel: `Source image ${index + 1}`,
            evidenceId,
            mediaType
          })),
          fieldSuggestions,
          review: {
            status: result.status,
            observations: result.observations.map(({ evidenceCategory: _evidenceCategory, ...observation }) => ({
              ...observation,
              evidenceIds: upstream.data.observations.find(
                (candidate) => candidate.requirementKey === observation.requirementKey
              )?.evidenceIds ?? []
            })),
            issues: result.issues.map(({ code, requirementKey }) => ({
              code,
              requirementKey
            }))
          },
          telemetry: {
            providerLabel: upstream.data.providerLabel,
            modelLabel: upstream.data.modelLabel,
            durationMs: Date.now() - startedAt
          },
          evaluationBaseline: {
            schemaVersion: CASEPROOF_SYNTHETIC_VISION_SCHEMA_VERSION,
            fixtureVersion: CASEPROOF_SYNTHETIC_VISION_FIXTURE_ID,
            promptVersion: upstream.data.promptVersion,
            modelLabel: upstream.data.modelLabel,
            modelPolicyVersion: upstream.data.modelPolicyVersion,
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
