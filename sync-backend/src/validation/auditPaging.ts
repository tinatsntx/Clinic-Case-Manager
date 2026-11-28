import { createHash } from "node:crypto";
import { z } from "zod";
import type { AuditEventPosition } from "../db/types";
import type { Actor } from "../types";

export const caseAuditPageSize = 500;
export const conflictAuditPageSize = 50;

function auditQuerySchema(max: number) {
  return z.strictObject({
    limit: z.string().regex(/^[0-9]+$/u).transform(Number).pipe(z.number().int().min(1).max(max)).optional(),
    cursor: z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/u).optional()
  });
}

export const caseAuditQuerySchema = auditQuerySchema(caseAuditPageSize);
export const conflictAuditQuerySchema = auditQuerySchema(100);
export type AuditPagingQuery = z.output<typeof caseAuditQuerySchema>;

const auditCursorSchema = z.strictObject({
  v: z.literal(1),
  scope: z.string(),
  timestamp: z.iso.datetime({ precision: 6 }).refine((value) => !value.startsWith("0000-")),
  id: z.string().guid()
});

export class InvalidAuditCursorError extends Error {}

export function auditCursorScope(recordId: string | undefined, actor: Actor): string {
  // The record filter also identifies the endpoint. A missing filter denotes the conflict list.
  return createHash("sha256").update(JSON.stringify([recordId?.toLowerCase() ?? null, actor.authMode, actor.role, actor.id]))
    .digest("base64url");
}

export function encodeAuditCursor(scope: string, position: AuditEventPosition): string {
  return Buffer.from(JSON.stringify({ v: 1, scope, ...position })).toString("base64url");
}

export function decodeAuditCursor(value: string, scope: string): AuditEventPosition {
  try {
    const cursor = auditCursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
    const { timestamp, id } = cursor;
    if (cursor.scope === scope && encodeAuditCursor(scope, { timestamp, id }) === value) {
      return { timestamp, id };
    }
  } catch {
    // Return the same validation error for unreadable and out-of-scope cursors.
  }
  throw new InvalidAuditCursorError();
}
