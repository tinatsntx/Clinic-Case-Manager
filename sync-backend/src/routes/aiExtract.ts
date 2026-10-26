import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { AuditEvent } from "../types";

// ~3 MB base64 length (4/3 * 3_145_728 = 4_194_304, rounded up)
const MAX_IMAGE_BASE64_LENGTH = 4_194_304;
const MAX_OCR_TEXT_LENGTH = 20_000;
const MAX_DRAFT_FIELD_VALUE_LENGTH = 200;
const MAX_DRAFT_FIELDS = 20;
const MAX_REQUIRED_FIELDS = 20;
const MAX_REQUIRED_FIELD_LENGTH = 80;
// Vision extraction can take close to a minute on noisy phone photos. Keep the
// relay timeout above the proxy/provider timeout so the backend does not abort
// a still-healthy scan first.
export const UPSTREAM_TIMEOUT_MS = 120_000;

const aiExtractBodySchema = z
  .object({
    image_base64: z.string().max(MAX_IMAGE_BASE64_LENGTH),
    ocr_text: z.string().max(MAX_OCR_TEXT_LENGTH).optional(),
    draft_fields: z
      .record(z.string(), z.string().max(MAX_DRAFT_FIELD_VALUE_LENGTH))
      .refine((obj) => Object.keys(obj).length <= MAX_DRAFT_FIELDS, {
        message: `draft_fields may have at most ${MAX_DRAFT_FIELDS} keys`
      })
      .optional(),
    required_fields: z
      .array(z.string().max(MAX_REQUIRED_FIELD_LENGTH))
      .max(MAX_REQUIRED_FIELDS)
      .optional()
  })
  .strict();

export type AiExtractBody = z.infer<typeof aiExtractBodySchema>;

export interface AuditWriter {
  addAuditEvent(event: AuditEvent): Promise<void>;
}

export type FetchFn = (url: string, init: RequestInit) => Promise<{ status: number; json: () => Promise<unknown> }>;

export const AI_EXTRACT_AUDIT_RECORD_ID = "00000000-0000-4000-8000-000000000001";

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

export function registerAIExtractRoutes(
  app: FastifyInstance,
  config: AppConfig,
  auditWriter: AuditWriter,
  fetchFn: FetchFn = defaultFetch
): void {
  app.post(
    "/v1/ai/extract-case",
    {
      onRequest: async (request, reply) => {
        if (!config.aiExtractEnabled || !config.aiProxyUrl) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "operator")
    },
    async (request, reply) => {
      const parsed = aiExtractBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "invalid_body" });
      }

      const body = parsed.data;
      const actor = request.actor!;
      const imageBytes = Math.ceil((body.image_base64.length * 3) / 4);
      const fieldCount = Object.keys(body.draft_fields ?? {}).length;

      // The upstream proxy requires a non-empty ocr_text (the iPhone always
      // sends on-device Vision OCR). Browsers have no OCR, so substitute an
      // instructive placeholder - the proxy sends the image itself to a
      // vision model, which reads the slip directly.
      const trimmedOcrText = (body.ocr_text ?? "").trim();
      const effectiveOcrText = trimmedOcrText.length > 0
        ? trimmedOcrText
        : "(no device OCR text available; read every field directly from the attached image)";

      const upstreamBody: Record<string, unknown> = {
        image_base64: body.image_base64,
        ocr_text: effectiveOcrText,
        draft_fields: body.draft_fields ?? {},
        required_fields: body.required_fields ?? []
      };

      const upstreamHeaders: Record<string, string> = {
        "Content-Type": "application/json"
      };
      if (config.aiProxyBearerToken) {
        upstreamHeaders["Authorization"] = `Bearer ${config.aiProxyBearerToken}`;
      }

      let upstreamResponse: { status: number; json: () => Promise<unknown> };
      try {
        upstreamResponse = await fetchFn(`${config.aiProxyUrl}/v1/cdl/extract-fields`, {
          method: "POST",
          headers: upstreamHeaders,
          body: JSON.stringify(upstreamBody),
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
        });
      } catch {
        return reply.code(502).send({ error: "extraction_failed" });
      }

      if (upstreamResponse.status !== 200) {
        const upstreamError = await readUpstreamJson(upstreamResponse);
        if (isInvalidImageError(upstreamError)) {
          return reply.code(422).send({ error: "invalid_image" });
        }
        if (upstreamResponse.status === 413) {
          return reply.code(413).send({ error: "image_too_large" });
        }
        return reply.code(502).send({ error: "extraction_failed" });
      }

      let responseJson: unknown;
      try {
        responseJson = await upstreamResponse.json();
      } catch {
        return reply.code(502).send({ error: "extraction_failed" });
      }

      const auditEvent: AuditEvent = {
        id: randomUUID(),
        actorId: actor.id,
        role: actor.role,
        action: "ai_case_extraction",
        recordId: AI_EXTRACT_AUDIT_RECORD_ID,
        sourceClient: "web",
        timestamp: new Date().toISOString(),
        changedFields: [`imageBytes:${imageBytes}`, `fields:${fieldCount}`]
      };
      await auditWriter.addAuditEvent(auditEvent);

      return reply.code(200).send(responseJson);
    }
  );
}

async function defaultFetch(
  url: string,
  init: RequestInit
): Promise<{ status: number; json: () => Promise<unknown> }> {
  const response = await fetch(url, init);
  return {
    status: response.status,
    json: () => response.json() as Promise<unknown>
  };
}

async function readUpstreamJson(response: { json: () => Promise<unknown> }): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function isInvalidImageError(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") {
    return false;
  }
  const error = (payload as { error?: unknown }).error;
  if (typeof error !== "string") {
    return false;
  }
  const normalized = error.toLowerCase();
  return (
    normalized.includes("unsupported image") ||
    normalized.includes("image is valid") ||
    normalized.includes("following formats") ||
    normalized.includes("invalid_image")
  );
}
