import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { requireAnyRole, requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { ClinicSettingsRecord, ClinicSettingsStore } from "../db/types";
import { requestIdHeader } from "../observability/requestContext";
import { clinicSettingsSchema, clinicSettingsSectionSchema, type ClinicSettingsSection } from "../validation/clinicSettings";

const settingsPath = "/v1/settings/clinic";
const sectionPath = `${settingsPath}/:section`;
const bodySchema = z.object({ value: z.unknown() }).strict();
const maxStoredVersion = 2_147_483_647; // PostgreSQL integer.

export function registerDisabledClinicSettingsWriteRoute(app: FastifyInstance): void {
  const notFound = async (_request: unknown, reply: FastifyReply) => reply.code(404).send({ error: "not_found" });
  app.put(sectionPath, { onRequest: notFound }, notFound);
}

function matchesIfNoneMatch(header: string | string[] | undefined, etag: string): boolean {
  if (!header) return false;
  const raw = Array.isArray(header) ? header.join(",") : header;
  return raw
    .split(",")
    .map((part) => part.trim())
    .some((token) => token === "*" || token === etag || token === `W/${etag}`);
}

function sendSection(reply: FastifyReply, settings: ClinicSettingsRecord, ifNoneMatch?: string | string[]) {
  const etag = `"${settings.version}"`;
  reply
    .header("ETag", etag)
    .header("Cache-Control", "private, no-cache")
    .header("Access-Control-Expose-Headers", `${requestIdHeader}, ETag`);
  if (matchesIfNoneMatch(ifNoneMatch, etag)) {
    return reply.code(304).send();
  }
  return reply.send(settings);
}

function safeFieldPath(section: ClinicSettingsSection, path: PropertyKey[]): string {
  // Map keys are client data, including free-text case types and contact IDs.
  const [, field] = path;
  if (section === "turnaround_rules" && (field === "defaultWorkdays" || field === "caseTypeOverrides")) {
    return `value.${field}`;
  }
  return section === "labs" && typeof field === "number" ? `value.${field}` : "value";
}

export function registerClinicSettingsRoutes(app: FastifyInstance, config: AppConfig, store: ClinicSettingsStore): void {
  const readAccess = { preHandler: requireAnyRole(config, ["viewer", "operator", "admin"]) };
  app.get(settingsPath, readAccess, async (_request, reply) => {
    return reply.send({ sections: await store.getClinicSettings() });
  });

  app.get<{ Params: { section: string } }>(sectionPath, readAccess, async (request, reply) => {
    const section = clinicSettingsSectionSchema.safeParse(request.params.section);
    if (!section.success) return reply.code(404).send({ error: "not_found" });
    return sendSection(reply, await store.getClinicSettings(section.data), request.headers["if-none-match"]);
  });

  app.put<{ Params: { section: string } }>(sectionPath, { preHandler: requireRole(config, "admin") }, async (request, reply) => {
    const section = clinicSettingsSectionSchema.safeParse(request.params.section);
    if (!section.success) return reply.code(404).send({ error: "not_found" });

    const ifMatch = request.headers["if-match"];
    if (ifMatch === undefined) return reply.code(428).send({ error: "precondition_required" });
    const quotedVersion = typeof ifMatch === "string" ? /^"(0|[1-9][0-9]*)"$/u.exec(ifMatch) : null;
    const expectedVersion = Number(quotedVersion?.[1]);
    if (!quotedVersion || expectedVersion > maxStoredVersion) {
      return reply.code(400).send({ error: "invalid_if_match" });
    }

    const body = bodySchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_body", fields: ["value"] });
    const settings = clinicSettingsSchema.safeParse({ section: section.data, value: body.data.value });
    if (!settings.success) {
      const fields = [...new Set(settings.error.issues.map((issue) => safeFieldPath(section.data, issue.path)))];
      return reply.code(400).send({ error: "invalid_body", fields });
    }

    // The app-level write pause runs before parsing. The store commits audit with the compare-and-set.
    const saved = await store.saveClinicSettings(settings.data, expectedVersion, request.actor!);
    if (!saved) {
      const current = await store.getClinicSettings(section.data);
      return reply.code(409).send({ error: "sync_conflict", currentVersion: current.version });
    }
    return sendSection(reply, saved);
  });
}
