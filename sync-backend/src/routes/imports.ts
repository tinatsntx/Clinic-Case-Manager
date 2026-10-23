import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import {
  IPhoneBackupImportError,
  IPhoneBackupImportService,
  type IPhoneBackupImportUploadFile
} from "../services/iphoneBackupImportService";
import { ImportSessionError, IPhoneImportSessionService } from "../services/importSessionService";

function disabled(reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function handleImportError(error: unknown, reply: FastifyReply) {
  if (error instanceof z.ZodError) {
    return reply.code(400).send({ error: "validation_failed" });
  }
  if (error instanceof IPhoneBackupImportError) {
    const status = error.code === "file_too_large" ? 413 : 400;
    return reply.code(status).send({ error: error.code });
  }
  if (error instanceof ImportSessionError) {
    return reply.code(error.statusCode).send({ error: error.code });
  }
  throw error;
}

const idParamsSchema = z.object({ id: z.string().guid() }).strict();

interface MultipartFilePart {
  type: "file";
  filename?: string;
  mimetype?: string;
  fieldname: string;
  file: AsyncIterable<Buffer | Uint8Array | string>;
}

type MultipartCapableRequest = FastifyRequest & {
  isMultipart?: () => boolean;
  parts?: () => AsyncIterable<unknown>;
};

function isMultipartFilePart(part: unknown): part is MultipartFilePart {
  const file = (part as { file?: unknown } | null)?.file;
  return (
    typeof part === "object" &&
    part !== null &&
    (part as { type?: unknown }).type === "file" &&
    typeof (file as AsyncIterable<unknown> | undefined)?.[Symbol.asyncIterator] === "function"
  );
}

function chunkBuffer(chunk: Buffer | Uint8Array | string): Buffer {
  return Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
}

async function bufferPartWithinTotalLimit(
  part: MultipartFilePart,
  state: { maxBytes: number; totalBytes: number }
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let exceeded = false;

  for await (const chunk of part.file) {
    const buffer = chunkBuffer(chunk);
    state.totalBytes += buffer.byteLength;
    if (state.totalBytes > state.maxBytes) {
      exceeded = true;
      chunks.length = 0;
      continue;
    }
    if (!exceeded) {
      chunks.push(buffer);
    }
  }

  if (exceeded) {
    throw new IPhoneBackupImportError("file_too_large", "iPhone backup import file is too large.");
  }

  return Buffer.concat(chunks);
}

async function uploadedFiles(request: FastifyRequest, maxBytes: number): Promise<IPhoneBackupImportUploadFile[] | null> {
  const multipartRequest = request as MultipartCapableRequest;
  if (!multipartRequest.isMultipart?.()) {
    return null;
  }
  const parts = multipartRequest.parts?.();
  if (!parts) {
    return [];
  }
  const files: IPhoneBackupImportUploadFile[] = [];
  const state = { maxBytes, totalBytes: 0 };
  for await (const part of parts) {
    if (!isMultipartFilePart(part)) {
      continue;
    }
    let buffer: Buffer;
    try {
      buffer = await bufferPartWithinTotalLimit(part, state);
    } catch (error) {
      files.length = 0;
      throw error;
    }
    files.push({
      filename: part.filename || part.fieldname,
      mimetype: part.mimetype,
      buffer
    });
  }
  return files;
}

export function registerImportRoutes(
  app: FastifyInstance,
  config: AppConfig,
  importService: IPhoneBackupImportService,
  importSessionService?: IPhoneImportSessionService
): void {
  app.post(
    "/v1/imports/iphone-backup/dry-run",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      if (!config.iphoneBackupImportEnabled) {
        return disabled(reply);
      }
      try {
        const files = await uploadedFiles(request, config.iphoneBackupImportMaxBytes);
        return reply.send(files ? await importService.dryRunFiles(files) : await importService.dryRun(request.body));
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );

  app.post(
    "/v1/imports/iphone-backup/commit",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      if (!config.iphoneBackupImportEnabled) {
        return disabled(reply);
      }
      try {
        const files = await uploadedFiles(request, config.iphoneBackupImportMaxBytes);
        return reply.send(
          files ? await importService.commitFiles(files, request.actor!) : await importService.commit(request.body, request.actor!)
        );
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );

  function sessionsDisabled(reply: FastifyReply) {
    if (!config.iphoneBackupImportEnabled || !config.iphoneImportSessionEnabled || !importSessionService) {
      return disabled(reply);
    }
    return null;
  }

  app.post(
    "/v1/imports/iphone-backup/sessions",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      const disabledResponse = sessionsDisabled(reply);
      if (disabledResponse) return disabledResponse;
      try {
        return reply.code(201).send(await importSessionService!.create(request.actor!));
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );

  app.get(
    "/v1/imports/iphone-backup/sessions/:id",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      const disabledResponse = sessionsDisabled(reply);
      if (disabledResponse) return disabledResponse;
      try {
        const { id } = idParamsSchema.parse(request.params);
        return reply.send({ session: await importSessionService!.get(id) });
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );

  app.post(
    "/v1/imports/iphone-backup/sessions/:id/cancel",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      const disabledResponse = sessionsDisabled(reply);
      if (disabledResponse) return disabledResponse;
      try {
        const { id } = idParamsSchema.parse(request.params);
        return reply.send({ session: await importSessionService!.cancel(id, request.actor!) });
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );

  function uploadCode(request: FastifyRequest): string | undefined {
    const value = request.headers["x-import-session-code"];
    return Array.isArray(value) ? value[0] : value;
  }

  async function authorizeSessionUpload(request: FastifyRequest, reply: FastifyReply) {
    const disabledResponse = sessionsDisabled(reply);
    if (disabledResponse) return disabledResponse;
    try {
      const { id } = idParamsSchema.parse(request.params);
      await importSessionService!.authorizeUpload(id, uploadCode(request));
    } catch (error) {
      return handleImportError(error, reply);
    }
  }

  app.post("/v1/imports/iphone-backup/sessions/:id/dry-run-upload", { onRequest: authorizeSessionUpload }, async (request, reply) => {
    const disabledResponse = sessionsDisabled(reply);
    if (disabledResponse) return disabledResponse;
    try {
      const { id } = idParamsSchema.parse(request.params);
      const files = await uploadedFiles(request, config.iphoneBackupImportMaxBytes);
      return reply.send(await importSessionService!.dryRunUpload(id, uploadCode(request), files ?? request.body));
    } catch (error) {
      return handleImportError(error, reply);
    }
  });

  app.post("/v1/imports/iphone-backup/sessions/:id/commit-upload", { onRequest: authorizeSessionUpload }, async (request, reply) => {
    const disabledResponse = sessionsDisabled(reply);
    if (disabledResponse) return disabledResponse;
    try {
      const { id } = idParamsSchema.parse(request.params);
      const files = await uploadedFiles(request, config.iphoneBackupImportMaxBytes);
      return reply.send(await importSessionService!.commitUpload(id, uploadCode(request), files ?? request.body));
    } catch (error) {
      return handleImportError(error, reply);
    }
  });
}
