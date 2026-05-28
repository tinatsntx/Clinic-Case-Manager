import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireRole } from "../auth/auth";
import type { AppConfig } from "../config";
import {
  IPhoneBackupImportError,
  IPhoneBackupImportService,
  type IPhoneBackupImportUploadFile
} from "../services/iphoneBackupImportService";

function disabled(reply: FastifyReply) {
  return reply.code(404).send({ error: "not_found" });
}

function handleImportError(error: unknown, reply: FastifyReply) {
  if (error instanceof IPhoneBackupImportError) {
    const status = error.code === "file_too_large" ? 413 : 400;
    return reply.code(status).send({ error: error.code });
  }
  throw error;
}

interface MultipartFilePart {
  type: "file";
  filename?: string;
  mimetype?: string;
  fieldname: string;
  toBuffer(): Promise<Buffer>;
}

type MultipartCapableRequest = FastifyRequest & {
  isMultipart?: () => boolean;
  parts?: () => AsyncIterable<unknown>;
};

function isMultipartFilePart(part: unknown): part is MultipartFilePart {
  return (
    typeof part === "object" &&
    part !== null &&
    (part as { type?: unknown }).type === "file" &&
    typeof (part as { toBuffer?: unknown }).toBuffer === "function"
  );
}

async function uploadedFiles(request: FastifyRequest): Promise<IPhoneBackupImportUploadFile[] | null> {
  const multipartRequest = request as MultipartCapableRequest;
  if (!multipartRequest.isMultipart?.()) {
    return null;
  }
  const parts = multipartRequest.parts?.();
  if (!parts) {
    return [];
  }
  const files: IPhoneBackupImportUploadFile[] = [];
  for await (const part of parts) {
    if (!isMultipartFilePart(part)) {
      continue;
    }
    files.push({
      filename: part.filename || part.fieldname,
      mimetype: part.mimetype,
      buffer: await part.toBuffer()
    });
  }
  return files;
}

export function registerImportRoutes(
  app: FastifyInstance,
  config: AppConfig,
  importService: IPhoneBackupImportService
): void {
  app.post(
    "/v1/imports/iphone-backup/dry-run",
    { preHandler: requireRole(config, "admin") },
    async (request, reply) => {
      if (!config.iphoneBackupImportEnabled) {
        return disabled(reply);
      }
      try {
        const files = await uploadedFiles(request);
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
        const files = await uploadedFiles(request);
        return reply.send(
          files ? await importService.commitFiles(files, request.actor!) : await importService.commit(request.body, request.actor!)
        );
      } catch (error) {
        return handleImportError(error, reply);
      }
    }
  );
}
