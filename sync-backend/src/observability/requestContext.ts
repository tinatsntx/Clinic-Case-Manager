import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const requestIdHeader = "X-Request-Id";

// RFC 9562 UUID versions and the reserved Nil and Max UUIDs.
const uuid = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

const requestIds = new WeakMap<IncomingMessage, string>();

export function getRequestId(request: IncomingMessage): string {
  const existing = requestIds.get(request);
  if (existing) return existing;
  const inbound = request.headers["x-request-id"];
  const requestId = typeof inbound === "string" && inbound.length === 36 && uuid.test(inbound)
    ? inbound
    : randomUUID();
  requestIds.set(request, requestId);
  return requestId;
}

export function nonServerFailureStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return undefined;
  const value = error.statusCode;
  const statusCode = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(statusCode) && statusCode >= 100 && statusCode < 500 ? statusCode : undefined;
}
