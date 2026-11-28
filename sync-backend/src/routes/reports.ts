import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { CaseStore, ClinicSettingsStore } from "../db/types";
import { DEFAULT_CLINIC_TIME_ZONE, clinicDayKey } from "../reporting/businessDays";
import { buildExecutiveReport } from "../reporting/executiveReport";

const executiveReportQuerySchema = z
  .object({
    period: z.enum(["week", "month", "quarter", "year"]).default("week"),
    asOf: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD.")
      .optional()
  })
  .strict();

async function disabled(_request: FastifyRequest, reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

/**
 * Read-only executive report API.
 *
 * Disabled by default behind `EXECUTIVE_REPORT_API_ENABLED` (404), admin
 * only when enabled, and metadata-only by construction: the report carries
 * counts, rates, provider names, case-type labels, and generated action
 * text — never patient identifiers, notes, or raw payloads.
 */
export function registerReportRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: CaseStore,
  clinicSettingsStore?: ClinicSettingsStore
): void {
  app.get(
    "/v1/reports/executive",
    {
      onRequest: async (request, reply) => {
        if (!config.executiveReportApiEnabled) {
          return disabled(request, reply);
        }
      },
      preHandler: requireRole(config, "admin")
    },
    async (request, reply) => {
      const parsedQuery = executiveReportQuerySchema.safeParse(request.query ?? {});
      if (!parsedQuery.success) {
        return reply.code(400).send({ error: "invalid_query" });
      }
      const asOfDate = parsedQuery.data.asOf ?? clinicDayKey(new Date(), DEFAULT_CLINIC_TIME_ZONE);
      const [rows, snapshot, turnaround] = await Promise.all([
        store.listCases(false),
        store.getIPhoneDashboardSnapshot(),
        clinicSettingsStore?.getClinicSettings("turnaround_rules")
      ]);
      const turnaroundRules = turnaround?.section === "turnaround_rules" && turnaround.version > 0
        ? turnaround.value
        : undefined;
      const report = buildExecutiveReport(rows, snapshot, turnaroundRules, {
        period: parsedQuery.data.period,
        asOfDate
      });
      return reply.send({ report });
    }
  );
}
