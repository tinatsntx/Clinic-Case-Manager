import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { opaqueActorId } from "../auth/actorId";
import { requireRole, staffLoginScope } from "../auth/auth";
import type { AppConfig } from "../config";
import type { StaffLinkStore } from "../db/staffLinks";
import { requestIdHeader } from "../observability/requestContext";

const staffLinkPath = "/v1/staff-links";
const editSchema = z.strictObject({
  doctorContactId: z.string().guid().transform((id) => id.toLowerCase()).nullable(),
  active: z.boolean()
});

export function registerStaffLinkRoutes(app: FastifyInstance, config: AppConfig, store: StaffLinkStore) {
  app.decorate("staffLinkStore", store);
  const requireAdmin = requireRole(config, "admin");

  app.get(staffLinkPath, { preHandler: requireAdmin }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    return { staffLinks: await store.listStaffLinks(staffLoginScope(request.actor!, config)) };
  });

  // The wildcard permits URL-encoded actor IDs up to the auth layer's limit,
  // beyond the router's default length for named parameters.
  app.put<{ Params: { "*": string } }>(
    `${staffLinkPath}/*`,
    { onRequest: [requireAdmin, async (_request, reply) => {
      if (config.writesPaused) return reply.header("Cache-Control", "no-store").code(503).send({ error: "writes_paused" });
    }] },
    async (request, reply) => {
      reply.header("Cache-Control", "private, no-store");
      const ifMatch = request.headers["if-match"];
      if (ifMatch === undefined) return reply.code(428).send({ error: "precondition_required" });
      const parsed = typeof ifMatch === "string" ? /^"(0|[1-9][0-9]*)"$/u.exec(ifMatch) : null;
      const version = Number(parsed?.[1]);
      if (!parsed || version > 2_147_483_647) return reply.code(400).send({ error: "invalid_if_match" });

      const loginKey = opaqueActorId(request.params["*"]);
      if (!loginKey) return reply.code(400).send({ error: "invalid_params" });
      const edit = editSchema.safeParse(request.body);
      if (!edit.success) return reply.code(400).send({ error: "invalid_body" });

      const actor = request.actor!;
      const outcome = await store.mutateStaffLink(staffLoginScope(actor, config), loginKey, version, actor, edit.data);
      switch (outcome.status) {
        case "created":
        case "updated":
          return reply.header("ETag", `"${outcome.item.version}"`)
            .header("Access-Control-Expose-Headers", `${requestIdHeader}, ETag`)
            .code(outcome.status === "created" ? 201 : 200).send(outcome.item);
        case "version_conflict":
          return reply.code(409).send({ error: outcome.status, currentVersion: outcome.currentVersion });
        case "invalid_doctor_contact":
          return reply.code(400).send({ error: outcome.status });
        default:
          return reply.code(409).send({ error: outcome.status });
      }
    }
  );
}
