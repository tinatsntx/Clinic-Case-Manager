import type { FastifyInstance } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { Actor } from "../types";

type RuntimeEnvironment = "local_development" | "test" | "synthetic_staging" | "production_closed";

function runtimeEnvironment(config: AppConfig): RuntimeEnvironment {
  if (config.nodeEnv === "production") {
    return "production_closed";
  }
  if (config.nodeEnv === "staging" && config.caseProofSyntheticStagingEnabled) {
    return "synthetic_staging";
  }
  if (config.nodeEnv === "test") {
    return "test";
  }
  return "local_development";
}

function mfaPosture(config: AppConfig, actor: Actor): "verified" | "not_configured" | "not_applicable" {
  if (actor.authMode !== "oidc") {
    return "not_applicable";
  }
  return config.oidcMfaClaim && config.oidcRequiredMfaValue ? "verified" : "not_configured";
}

export function registerCaseProofRuntimePostureRoute(app: FastifyInstance, config: AppConfig): void {
  app.get(
    "/v1/internal/caseproof/runtime-posture",
    { preHandler: requireRole(config, "viewer") },
    async (request, reply) => {
      const environment = runtimeEnvironment(config);
      return reply.send({
        contractVersion: 1,
        environment,
        dataBoundary:
          environment === "production_closed"
            ? "production_closed"
            : environment === "synthetic_staging"
              ? "synthetic_only"
              : "local_configuration",
        auth: {
          mode: request.actor!.authMode,
          mfa: mfaPosture(config, request.actor!)
        },
        gates: {
          accountsEnabled: config.caseProofAccountsEnabled,
          labDirectoryEnabled: config.caseProofLabDirectoryEnabled,
          externalExchangeEnabled: config.caseProofExternalExchangeEnabled,
          syntheticTrialWorkspaceEnabled: config.caseProofSyntheticTrialWorkspaceEnabled,
          syntheticCaseSummariesEnabled: config.caseProofSyntheticCaseSummariesEnabled,
          syntheticTrialReviewProgressEnabled:
            config.caseProofSyntheticTrialReviewProgressEnabled,
          syntheticTrialMissingInformationResolutionEnabled:
            config.caseProofSyntheticTrialMissingInformationResolutionEnabled,
          syntheticTrialProductionHoldChoiceEnabled:
            config.caseProofSyntheticTrialProductionHoldChoiceEnabled,
          syntheticTrialHandoffRehearsalEnabled:
            config.caseProofSyntheticTrialHandoffRehearsalEnabled,
          packetReadinessEnabled: config.caseProofPacketReadinessEnabled,
          productionEnabled: false
        },
        actions: {
          workspaceResetAvailable:
            environment !== "production_closed" && config.caseProofSyntheticTrialWorkspaceEnabled,
          sendingAvailable: false,
          uploadsAvailable: false,
          aiAvailable: false
        }
      });
    }
  );
}
