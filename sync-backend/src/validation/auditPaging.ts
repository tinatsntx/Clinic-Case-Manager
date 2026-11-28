import { z } from "zod";
import type { AuditEventPosition } from "../db/types";
import type { Actor } from "../types";
import {
  decodeListCursor, listCursorScope, listPagingQuerySchema, pagingTimestampSchema
} from "./listPaging";

export { encodeListCursor as encodeAuditCursor } from "./listPaging";

export const caseAuditPageSize = 500;
export const conflictAuditPageSize = 50;
export const caseAuditQuerySchema = listPagingQuerySchema(caseAuditPageSize);
export const conflictAuditQuerySchema = listPagingQuerySchema(100);
export type AuditPagingQuery = z.output<typeof caseAuditQuerySchema>;

const auditPositionSchema = z.object({ timestamp: pagingTimestampSchema, id: z.string().guid() });

export function auditCursorScope(recordId: string | undefined, actor: Actor): string {
  return listCursorScope(recordId?.toLowerCase() ?? null, actor);
}

export function decodeAuditCursor(value: string, scope: string): AuditEventPosition {
  return decodeListCursor(value, scope, auditPositionSchema);
}
