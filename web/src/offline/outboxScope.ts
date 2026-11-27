import type { BackendAuthMode } from "../types";

/** Scope by the complete configured backend URL and the backend-verified identity. */
export function outboxScopeKey(backendUrl: string, authMode: BackendAuthMode, userId: string): string {
  // A JSON tuple preserves the URL spelling and each field's boundaries. The
  // pipe in the version prefix also keeps v2 names outside the legacy namespace.
  return `v2|${JSON.stringify([backendUrl, authMode, userId])}`;
}
