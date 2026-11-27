import type { Session } from "../types";

export function isSessionExpired(session: Session): boolean {
  return session.expiresAt != null && Date.now() >= session.expiresAt * 1000;
}
