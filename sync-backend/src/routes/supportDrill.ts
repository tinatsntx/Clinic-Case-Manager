import type { FastifyInstance } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import { OperationalFailure } from "../observability/failureCodes";

export function registerSupportDrillRoute(app: FastifyInstance, config: AppConfig): void {
  if (!config.supportFailureDrillEnabled) return;

  app.post("/v1/support/failure-drill", { onRequest: requireRole(config, "admin") }, async () => {
    throw new OperationalFailure("support_failure_drill", {
      cause: new Error("Synthetic drill LOGSENTINEL exception detail")
    });
  });
}
