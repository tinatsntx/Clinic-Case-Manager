import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type {
  CaseStore,
  IPhoneImportSessionRecord,
  IPhoneImportSessionStatus
} from "../db/types";
import type { Actor, AuditEvent } from "../types";
import {
  IPhoneBackupImportService,
  type IPhoneBackupImportSummary,
  type IPhoneBackupImportUploadFile
} from "./iphoneBackupImportService";

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const sourceClient = "web-import-session";

export class ImportSessionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400
  ) {
    super(message);
  }
}

export interface IPhoneImportSessionPublic {
  id: string;
  status: IPhoneImportSessionStatus;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  updatedAt: string;
  dryRunSummary: IPhoneBackupImportSummary | null;
  commitSummary: IPhoneBackupImportSummary | null;
  sourceType: IPhoneBackupImportSummary["sourceType"] | null;
}

export interface CreateIPhoneImportSessionResult {
  id: string;
  session: IPhoneImportSessionPublic;
  uploadCode: string;
  expiresAt: string;
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashImportCode(code: string): string {
  return createHash("sha256").update(normalizeCode(code), "utf8").digest("hex");
}

function safeHashEquals(expectedHash: string, candidateCode: string): boolean {
  const candidateHash = hashImportCode(candidateCode);
  const expected = Buffer.from(expectedHash, "hex");
  const candidate = Buffer.from(candidateHash, "hex");
  return expected.length === candidate.length && timingSafeEqual(expected, candidate);
}

function groupedCode(raw: string): string {
  return raw.match(/.{1,4}/g)?.join("-") ?? raw;
}

function generateUploadCode(byteCount: number): string {
  const bytes = randomBytes(Math.max(8, byteCount));
  let raw = "";
  for (const byte of bytes) {
    raw += codeAlphabet[byte % codeAlphabet.length];
  }
  return groupedCode(raw);
}

function publicSession(session: IPhoneImportSessionRecord): IPhoneImportSessionPublic {
  return {
    id: session.id,
    status: session.status,
    expiresAt: session.expiresAt,
    usedAt: session.usedAt,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    dryRunSummary: session.dryRunSummary,
    commitSummary: session.commitSummary,
    sourceType: session.sourceType
  };
}

function auditEvent(actor: Actor, action: AuditEvent["action"], sessionId: string, changedFields: string[]): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action,
    recordId: sessionId,
    sourceClient,
    timestamp: new Date().toISOString(),
    changedFields
  };
}

function actorFromSession(session: IPhoneImportSessionRecord): Actor {
  return {
    id: session.createdByActorId,
    role: session.createdByRole,
    authMode: "token"
  };
}

function isOpenStatus(status: IPhoneImportSessionStatus): boolean {
  return status === "pending" || status === "dry_run_complete";
}

export class IPhoneImportSessionService {
  constructor(
    private readonly store: CaseStore,
    private readonly importService: IPhoneBackupImportService,
    private readonly ttlMinutes: number,
    private readonly codeBytes: number,
    private readonly frozenActorIds: ReadonlySet<string>
  ) {}

  async create(actor: Actor): Promise<CreateIPhoneImportSessionResult> {
    const now = new Date();
    const uploadCode = generateUploadCode(this.codeBytes);
    const session: IPhoneImportSessionRecord = {
      id: randomUUID(),
      codeHash: hashImportCode(uploadCode),
      createdByActorId: actor.id,
      createdByRole: actor.role,
      status: "pending",
      expiresAt: new Date(now.getTime() + Math.max(0, this.ttlMinutes) * 60_000).toISOString(),
      usedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      dryRunSummary: null,
      commitSummary: null,
      sourceType: null
    };
    const saved = await this.store.createImportSession(session);
    await this.store.addAuditEvent(auditEvent(actor, "iphone_import_session_created", saved.id, ["status", "expiresAt"]));
    return { id: saved.id, session: publicSession(saved), uploadCode, expiresAt: saved.expiresAt };
  }

  async get(id: string): Promise<IPhoneImportSessionPublic> {
    return publicSession(await this.requireSession(id));
  }

  async cancel(id: string, actor: Actor): Promise<IPhoneImportSessionPublic> {
    const session = await this.requireSession(id);
    if (!isOpenStatus(session.status)) {
      throw new ImportSessionError("session_not_available", "Import session is not available.", 409);
    }
    const updated = await this.store.updateImportSession(id, { status: "cancelled" }, { expectedStatuses: ["pending", "dry_run_complete"] });
    if (!updated) {
      throw new ImportSessionError("session_not_available", "Import session is not available.", 409);
    }
    await this.store.addAuditEvent(auditEvent(actor, "iphone_import_session_cancelled", id, ["status"]));
    return publicSession(updated);
  }

  async dryRunUpload(
    id: string,
    code: string | undefined,
    input: unknown | IPhoneBackupImportUploadFile[]
  ): Promise<IPhoneBackupImportSummary> {
    const session = await this.requireAvailableSession(id, code);
    const summary = Array.isArray(input)
      ? await this.importService.dryRunFiles(input)
      : await this.importService.dryRun(input);
    const updated = await this.store.updateImportSession(id, {
      status: "dry_run_complete",
      dryRunSummary: summary,
      sourceType: summary.sourceType
    }, { expectedStatuses: ["pending", "dry_run_complete"] });
    if (!updated) {
      throw new ImportSessionError("session_not_available", "Import session is not available.", 409);
    }
    await this.store.addAuditEvent(auditEvent(actorFromSession(session), "iphone_import_session_dry_run", id, ["dryRunSummary", "status"]));
    return summary;
  }

  async commitUpload(
    id: string,
    code: string | undefined,
    input: unknown | IPhoneBackupImportUploadFile[]
  ): Promise<IPhoneBackupImportSummary> {
    const session = await this.requireAvailableSession(id, code);
    const validationSummary = Array.isArray(input)
      ? await this.importService.dryRunFiles(input)
      : await this.importService.dryRun(input);
    const now = new Date().toISOString();
    const claimed = await this.store.updateImportSession(id, {
      status: "committed",
      usedAt: now,
      dryRunSummary: validationSummary,
      sourceType: validationSummary.sourceType
    }, { expectedStatuses: ["pending", "dry_run_complete"] });
    if (!claimed) {
      throw new ImportSessionError("session_not_available", "Import session is not available.", 409);
    }

    try {
      const summary = Array.isArray(input)
        ? await this.importService.commitFiles(input, actorFromSession(session))
        : await this.importService.commit(input, actorFromSession(session));
      await this.store.updateImportSession(id, {
        status: "committed",
        usedAt: now,
        commitSummary: summary,
        sourceType: summary.sourceType
      });
      await this.store.addAuditEvent(auditEvent(actorFromSession(session), "iphone_import_session_committed", id, ["commitSummary", "status", "usedAt"]));
      return summary;
    } catch (error) {
      await this.store.updateImportSession(id, { status: "failed" });
      throw error;
    }
  }

  private async requireSession(id: string): Promise<IPhoneImportSessionRecord> {
    const session = await this.store.getImportSession(id);
    if (!session) {
      throw new ImportSessionError("not_found", "Import session was not found.", 404);
    }
    return this.expireIfNeeded(session);
  }

  private async requireAvailableSession(id: string, code: string | undefined): Promise<IPhoneImportSessionRecord> {
    if (!code || !normalizeCode(code)) {
      throw new ImportSessionError("invalid_import_session", "Import session could not be verified.", 401);
    }
    const session = await this.requireSession(id);
    if (!safeHashEquals(session.codeHash, code)) {
      throw new ImportSessionError("invalid_import_session", "Import session could not be verified.", 401);
    }
    if (this.frozenActorIds.has(session.createdByActorId)) {
      throw new ImportSessionError("account_writes_frozen", "iPhone writes are frozen for this account.", 503);
    }
    if (!isOpenStatus(session.status)) {
      throw new ImportSessionError("session_not_available", "Import session is not available.", 409);
    }
    return session;
  }

  private async expireIfNeeded(session: IPhoneImportSessionRecord): Promise<IPhoneImportSessionRecord> {
    if (isOpenStatus(session.status) && Date.parse(session.expiresAt) <= Date.now()) {
      const expired = await this.store.updateImportSession(session.id, { status: "expired" }, { expectedStatuses: ["pending", "dry_run_complete"] });
      return expired ?? { ...session, status: "expired" };
    }
    return session;
  }
}
