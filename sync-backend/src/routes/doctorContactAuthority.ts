import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import type { DoctorContactAuthorityStore, DoctorContactRead } from "../db/doctorContactAuthority";
import { requestIdHeader } from "../observability/requestContext";
import { doctorContactEditSchema } from "../validation/doctorContact";

const contactPath = "/v1/doctor-contacts";
const pageSize = 200;
const maxStoredVersion = 2_147_483_647;
const idSchema = z.string().guid().transform((id) => id.toLowerCase());
const positionSchema = z.string().refine((value) =>
  /^(0|[1-9][0-9]{0,19})$/u.test(value) && BigInt(value) <= 18_446_744_073_709_551_615n);
const checkpointFields = {
  v: z.literal(1),
  epoch: z.string().guid(),
  upper: positionSchema
};
const checkpointSchema = z.strictObject(checkpointFields);
const cursorSchema = z.strictObject({
  ...checkpointFields,
  after: idSchema,
  since: positionSchema.optional()
});

function decodeToken(value: unknown): unknown {
  if (typeof value !== "string" || value.length > 512 || !/^[A-Za-z0-9_-]+$/u.test(value)) return null;
  const decoded = Buffer.from(value, "base64url");
  if (decoded.toString("base64url") !== value) return null;
  try {
    return JSON.parse(decoded.toString("utf8"));
  } catch {
    return null;
  }
}

function cursorReset(reply: FastifyReply) {
  return reply.code(410).send({ error: "cursor_reset" });
}

export function registerDoctorContactAuthorityRoutes(app: FastifyInstance, config: AppConfig, store: Partial<DoctorContactAuthorityStore>) {
  async function gate(_request: FastifyRequest, reply: FastifyReply) {
    if (!config.doctorContactSyncEnabled || !config.doctorContactAuthorityFeedEnabled) {
      return reply.code(404).send({ error: "not_found" });
    }
  }

  app.get<{ Querystring: { cursor?: unknown; since?: unknown } }>(
    contactPath, { onRequest: gate, preHandler: requireRole(config, "viewer") }, async (request, reply) => {
      reply.header("Cache-Control", "private, no-store");
      const { cursor, since } = request.query;
      if (cursor !== undefined && since !== undefined) return reply.code(400).send({ error: "invalid_query" });

      const read: DoctorContactRead = { limit: pageSize + 1 };
      let epoch: string | undefined;
      if (cursor !== undefined) {
        const decoded = cursorSchema.safeParse(decodeToken(cursor));
        if (!decoded.success) return cursorReset(reply);
        const { after, upper, since: lower } = decoded.data;
        epoch = decoded.data.epoch;
        Object.assign(read, { after, upper, since: lower });
      } else if (since === "0") {
        read.since = "0";
      } else if (since !== undefined) {
        const decoded = checkpointSchema.safeParse(decodeToken(since));
        if (!decoded.success) return cursorReset(reply);
        epoch = decoded.data.epoch;
        read.since = decoded.data.upper;
      }

      if (!store.readDoctorContactPage) throw new Error("Doctor contact feed store is unavailable.");
      const page = await store.readDoctorContactPage(read);
      const upper = read.upper ?? page.currentMark;
      if ((epoch !== undefined && epoch !== page.feedEpoch) || !page.anchorKnown ||
          BigInt(upper) > BigInt(page.currentMark) || BigInt(read.since ?? "0") > BigInt(upper)) {
        return cursorReset(reply);
      }

      const hasMore = page.entries.length > pageSize;
      const entries = page.entries.slice(0, pageSize);
      const last = entries.at(-1);
      const checkpoint = { v: 1, epoch: page.feedEpoch, upper };
      const token = hasMore && last
        ? { ...checkpoint, after: "id" in last ? last.id : last.stableId, since: read.since }
        : checkpoint;
      return reply.send({
        doctorContacts: entries.filter((entry) => "id" in entry),
        tombstones: entries.filter((entry) => "stableId" in entry),
        hasMore,
        nextCursor: Buffer.from(JSON.stringify(token)).toString("base64url")
      });
    }
  );

  const writeAccess = {
    onRequest: [gate, requireRole(config, "admin"), async (_request: FastifyRequest, reply: FastifyReply) => {
      if (config.writesPaused) return reply.header("Cache-Control", "no-store").code(503).send({ error: "writes_paused" });
    }]
  };
  app.route<{ Params: { id: string } }>({
    method: ["PUT", "DELETE"],
    url: `${contactPath}/:id`,
    ...writeAccess,
    async handler(request, reply) {
      reply.header("Cache-Control", "private, no-store");
      const ifMatch = request.headers["if-match"];
      if (ifMatch === undefined) return reply.code(428).send({ error: "precondition_required" });
      const parsedVersion = typeof ifMatch === "string" ? /^"(0|[1-9][0-9]*)"$/u.exec(ifMatch) : null;
      const expectedVersion = Number(parsedVersion?.[1]);
      if (!parsedVersion || expectedVersion > maxStoredVersion) {
        return reply.code(400).send({ error: "invalid_if_match" });
      }
      const id = idSchema.safeParse(request.params.id);
      if (!id.success) return reply.code(400).send({ error: "invalid_params" });

      const edit = request.method === "PUT" ? doctorContactEditSchema.safeParse(request.body) : undefined;
      if (edit && !edit.success) return reply.code(400).send({ error: "invalid_body" });
      if (!store.mutateDoctorContact) throw new Error("Doctor contact write store is unavailable.");
      const outcome = await store.mutateDoctorContact(id.data, expectedVersion, request.actor!, edit?.data);
      switch (outcome.status) {
        case "not_found": return reply.code(404).send({ error: "not_found" });
        case "version_conflict":
          return reply.code(409).send({ error: outcome.status, currentVersion: outcome.currentVersion, deleted: outcome.deleted });
        case "deleted": return reply.send(outcome.item);
        default:
          return reply.header("ETag", `"${outcome.item.syncVersion}"`)
            .header("Access-Control-Expose-Headers", `${requestIdHeader}, ETag`)
            .code(outcome.status === "created" ? 201 : 200).send(outcome.item);
      }
    }
  });
}
