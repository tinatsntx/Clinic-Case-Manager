import { randomUUID } from "node:crypto";
import type { Actor, AuditEvent } from "../types";
import type { DoctorContactEdit, DoctorContactItem } from "../validation/doctorContact";

export interface DoctorContactTombstone {
  stableId: string;
  syncVersion: number;
  deletedAt: string;
}

export type DoctorContactEntry = DoctorContactItem | DoctorContactTombstone;

export interface DoctorContactRead {
  limit: number;
  after?: string;
  // Zero is the special beginning checkpoint and includes positions of zero.
  since?: string;
  upper?: string;
}

export interface DoctorContactPage {
  feedEpoch: string;
  currentMark: string;
  anchorKnown: boolean;
  entries: DoctorContactEntry[];
}

export type DoctorContactMutation =
  | { status: "created" | "updated"; item: DoctorContactItem }
  | { status: "deleted"; item: DoctorContactTombstone }
  | { status: "not_found" }
  | { status: "version_conflict"; currentVersion: number; deleted: boolean };

export interface DoctorContactAuthorityStore {
  readDoctorContactPage(read: DoctorContactRead): Promise<DoctorContactPage>;
  mutateDoctorContact(
    id: string, version: number, actor: Pick<Actor, "id" | "role">, edit?: DoctorContactEdit
  ): Promise<DoctorContactMutation>;
}

export const contactEditableFields = [
  ["name", "doctor_display_name"],
  ["practice", "practice"],
  ["phone", "phone"],
  ["email", "email"]
] as const;

export function doctorContactAudit(
  id: string,
  kind: "create" | "update" | "delete",
  actor: Pick<Actor, "id" | "role">,
  changedFields: string[] = []
): AuditEvent {
  return {
    id: randomUUID(),
    actorId: actor.id,
    role: actor.role,
    action: `doctor_contact_web_${kind}`,
    recordId: id,
    sourceClient: "web",
    timestamp: new Date().toISOString(),
    changedFields
  };
}
