import { createHash } from "node:crypto";
import { z } from "zod";
import type { Actor } from "../types";

export function listPagingQuerySchema(max: number) {
  return z.strictObject({
    limit: z.string().regex(/^[0-9]+$/u).transform(Number).pipe(z.number().int().min(1).max(max)).optional(),
    cursor: z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/u).optional()
  });
}

export const pagingTimestampSchema = z.iso.datetime({ precision: 6 }).refine((value) => !value.startsWith("0000-"));

export class InvalidPagingCursorError extends Error {}

export function listCursorScope(filter: string | null, actor: Actor): string {
  return createHash("sha256").update(JSON.stringify([filter, actor.authMode, actor.role, actor.id]))
    .digest("base64url");
}

export function encodeListCursor(scope: string, position: object): string {
  return Buffer.from(JSON.stringify({ v: 1, scope, ...position })).toString("base64url");
}

export function decodeListCursor<T extends object>(
  value: string, scope: string, positionSchema: z.ZodType<T>
): T {
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const position = positionSchema.parse(decoded);
    if (encodeListCursor(scope, position) === value) return position;
  } catch {
    // Unreadable and out-of-scope cursors have the same validation error.
  }
  throw new InvalidPagingCursorError();
}
