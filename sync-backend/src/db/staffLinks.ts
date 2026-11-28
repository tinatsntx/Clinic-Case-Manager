import { randomUUID } from "node:crypto";
import type { Actor, ActorAuthMode, AuditEvent } from "../types";

export const defaultDevelopmentActorId = "local-dev-user";

export interface StaffLoginScope {
  authMode: ActorAuthMode;
  issuer: string;
}

export interface StaffLinkEdit {
  doctorContactId: string | null;
  active: boolean;
}

export interface StaffLink extends StaffLinkEdit {
  loginKey: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

export type StoredStaffLink = StaffLink & { id: string };

export type StaffLinkMutation =
  | { status: "created" | "updated"; item: StaffLink }
  | { status: "version_conflict"; currentVersion: number }
  | { status: "invalid_doctor_contact" | "self_deactivation" | "protected_login" | "last_active_admin" };

export interface StaffLinkStore {
  findStaffLink(scope: StaffLoginScope, loginKey: string): Promise<StaffLinkEdit | null>;
  findStaffLinkedDoctor(doctorContactId: string): Promise<{ doctorContactId: string; name: string } | null>;
  listStaffLinks(scope: StaffLoginScope): Promise<StaffLink[]>;
  mutateStaffLink(
    scope: StaffLoginScope, loginKey: string, version: number, actor: Actor, edit: StaffLinkEdit
  ): Promise<StaffLinkMutation>;
}

export function checkStaffLinkMutation(
  scope: StaffLoginScope, loginKey: string, version: number, actor: Actor, edit: StaffLinkEdit,
  current: StoredStaffLink | undefined, actingLink: StoredStaffLink | undefined
): StaffLinkMutation | undefined {
  // The verified writer is the surviving admin, including when they have no link.
  // Recheck under the mutation lock in case another admin just deactivated them.
  if (actingLink?.active === false) return { status: "last_active_admin" };
  const currentVersion = current?.version ?? 0;
  if (version !== currentVersion) return { status: "version_conflict", currentVersion };
  if (edit.active) return undefined;
  if (loginKey === actor.id) return { status: "self_deactivation" };
  if (scope.authMode === "token" || (scope.authMode === "dev" && loginKey === defaultDevelopmentActorId)) {
    return { status: "protected_login" };
  }
}

export function nextStaffLink(loginKey: string, edit: StaffLinkEdit, actor: Actor, current?: StoredStaffLink) {
  const item: StoredStaffLink = {
    ...edit, loginKey, id: current?.id ?? randomUUID(), version: (current?.version ?? 0) + 1,
    updatedAt: new Date().toISOString(), updatedBy: actor.id
  };
  const changedFields: string[] = [];
  if ((current?.doctorContactId ?? null) !== edit.doctorContactId) changedFields.push("doctorContactId");
  if (current?.active !== edit.active) changedFields.push("active");
  const audit: AuditEvent = {
    id: randomUUID(), actorId: actor.id, role: actor.role,
    // A login with no link counts as active, so creating an inactive link is a deactivation.
    action: (current?.active ?? true) && !edit.active ? "staff_link_deactivate" : !current ? "staff_link_create" : "staff_link_update",
    recordId: item.id, sourceClient: "web", timestamp: item.updatedAt, changedFields
  };
  return { item, audit, status: current ? "updated" as const : "created" as const };
}

export function publicStaffLink({ id: _id, ...item }: StoredStaffLink): StaffLink {
  return item;
}
