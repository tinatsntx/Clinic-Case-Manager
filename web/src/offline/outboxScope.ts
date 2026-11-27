import type { BackendAuthMode } from "../types";

/** Scope by the normalized backend URL, auth mode and account. */
export function outboxScopeKey(backendUrl: string, authMode: BackendAuthMode, userId: string): string {
  const url = new URL(backendUrl, window.location.origin);
  const normalized = `${url.origin}${url.pathname.replace(/\/+$/, "")}${url.search}${url.hash}`;
  // Keep field boundaries even when a path or account contains delimiters.
  return `v2|${JSON.stringify([normalized, authMode, userId])}`;
}
