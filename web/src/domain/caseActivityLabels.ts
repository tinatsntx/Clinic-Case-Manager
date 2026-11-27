import type { AuditEvent } from "../types";

/** Safe display label for a sync source or audit `sourceClient` value. */
export function sourceLabel(value: string | null): string {
  const normalized = (value ?? "").trim().toLowerCase();
  if (!normalized) return "System";
  if (normalized.includes("iphone") && normalized.includes("import")) return "iPhone backup import";
  if (normalized.includes("import")) return "iPhone backup import";
  if (normalized.includes("iphone") || normalized === "iphone") return "iPhone sync";
  if (normalized.includes("web") || normalized === "chrome-web-app") return "Web app";
  if (normalized.includes("admin")) return "Admin cleanup";
  if (normalized.includes("backup") || normalized.includes("restore")) return "Backup restore";
  if (normalized.includes("seed")) return "Synthetic seed";
  return "System";
}

/** Safe display label for a case history entry's action. */
export function actionLabel(event: Pick<AuditEvent, "action">): string {
  if (event.action === "create") return "Web user created case";
  if (event.action === "update" || event.action === "batch_update") return "Web user updated case";
  if (event.action === "soft_delete") return "Case archived";
  if (event.action === "iphone_sync_archive") return "Archived from iPhone";
  if (event.action === "soft_restore") return "Case restored";
  if (event.action === "iphone_backup_import") return "Case imported from iPhone backup";
  if (event.action === "iphone_sync_pull") return "iPhone sync pulled web changes";
  if (event.action === "iphone_sync_push") return "iPhone sync uploaded changes";
  if (event.action === "iphone_sync_conflict") return "iPhone sync found a conflict";
  if (event.action.startsWith("iphone_import_session")) return "iPhone backup session updated";
  return "Case activity recorded";
}

const safeFieldLabels: Record<string, string> = {
  caseDate: "case date",
  direction: "direction",
  status: "status",
  providerName: "provider",
  caseType: "case type",
  priority: "priority",
  labName: "lab",
  doctorCaseId: "doctor case ID",
  digitalCase: "digital case",
  deliveryMode: "delivery mode",
  product: "product",
  tooth: "tooth",
  shade: "shade",
  shipDate: "ship date",
  estimatedArrivalAtCdl: "estimated arrival",
  requestedReturnDate: "requested return",
  nextWalkoverDate: "next walkover",
  sentToCdlAt: "sent to CDL",
  receivedFromCdlAt: "received from CDL",
  completedAt: "completed",
  cdlLastStatusRequestSentAt: "last CDL status request",
  cdlFollowUpResponseSummary: "CDL response summary",
  cdlPromisedReturnDate: "CDL promised return",
  cdlFollowUpAfterDate: "CDL recheck date",
  cdlFollowUpRecordedAt: "CDL response recorded",
  cdlPartialReturnRecords: "CDL component returns",
  needsReview: "review flag",
  deletedAt: "archive status",
  syncVersion: "sync version",
  pulledCases: "pulled case count",
  pulledTombstones: "pulled archive count",
  accepted: "accepted change count",
  conflicts: "conflict count",
  rejected: "rejected change count",
  dryRunSummary: "dry-run summary",
  commitSummary: "commit summary",
  expiresAt: "expiration",
  usedAt: "used time"
};

const syncDetailLabel = "sync detail";

/**
 * Display label for one plain field name. Entries in `prefix:value` form are sync
 * details, not field names: they may carry identifiers, so this never shows or
 * reformats one and returns a neutral label instead. `fieldSummary` reads the known ones.
 */
export function fieldLabel(value: string): string {
  if (Object.prototype.hasOwnProperty.call(safeFieldLabels, value)) return safeFieldLabels[value];
  if (value.includes(":")) return syncDetailLabel;
  return value.replace(/([A-Z])/g, " $1").toLowerCase();
}

const versionPattern = /^\d+$/u;

/**
 * Readable summary of a history entry's `changedFields`. The server-owned retry evidence an
 * iPhone archive records (`baseSyncVersion:B`, `syncVersion:B+1`, `clientId:<id>`) becomes
 * "from version B to B+1"; the pseudonymous client ID is never shown, and any other
 * prefixed entry is shown only as "sync detail".
 */
export function fieldSummary(fields: readonly string[]): string {
  const labels: string[] = [];
  let fromVersion: string | null = null;
  let toVersion: string | null = null;
  for (const entry of fields) {
    const separator = entry.indexOf(":");
    if (separator <= 0) {
      labels.push(fieldLabel(entry));
      continue;
    }
    const prefix = entry.slice(0, separator);
    const detail = entry.slice(separator + 1);
    if (prefix === "baseSyncVersion") {
      if (versionPattern.test(detail)) fromVersion = detail;
      continue;
    }
    if (prefix === "syncVersion") {
      if (versionPattern.test(detail)) toVersion = detail;
      continue;
    }
    if (prefix === "clientId") continue;
    // Unknown prefixed entries may carry identifiers; never show their raw value.
    if (!labels.includes(syncDetailLabel)) labels.push(syncDetailLabel);
  }
  const shown = labels.slice(0, 6);
  if (fromVersion !== null && toVersion !== null) shown.push(`from version ${fromVersion} to ${toVersion}`);
  else if (fromVersion !== null) shown.push(`from version ${fromVersion}`);
  else if (toVersion !== null) shown.push(`to version ${toVersion}`);
  return shown.length ? shown.join(", ") : "No field changes";
}
