import type { FastifyInstance } from "fastify";
import { requireAnyRole } from "../auth/auth";
import type { AppConfig } from "../config";

export function registerIdentityRoute(app: FastifyInstance, config: AppConfig): void {
  const allowedRoles = config.caseProofSyntheticTesterHostEnabled
    ? (["caseproof_tester"] as const)
    : (["viewer", "operator", "admin"] as const);

  app.get(
    "/v1/me",
    { preHandler: requireAnyRole(config, allowedRoles) },
    async (request, reply) => {
      const actor = request.actor!;
      const linkedDoctor = !config.caseProofSyntheticTesterHostEnabled && request.staffDoctorContactId
        ? await request.server.staffLinkStore?.findStaffLinkedDoctor(request.staffDoctorContactId)
        : undefined;
      return reply.send({
        id: actor.id,
        role: actor.role,
        email: actor.email,
        displayName: actor.displayName,
        authMode: actor.authMode,
        ...(linkedDoctor ? { linkedDoctor } : {})
      });
    }
  );
}
