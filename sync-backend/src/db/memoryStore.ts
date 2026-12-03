import type { BulkArchivePolicy } from "../config";
import { archiveAllowance, archiveCharges, archiveHoldAudit, chargesForArchiveAudit, exceedsAllowance, type ArchiveIntent, type ArchiveCharge } from "./bulkArchive";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { auditActions, type Actor, type AuditEvent, type CDLCaseSyncEnvelope, type StoredIPhoneDashboardSnapshot } from "../types";
import { clinicSettingsSchema, type ClinicSettingsSection, type ClinicSettingsValue } from "../validation/clinicSettings";
import {
  checkStaffLinkMutation, nextStaffLink, publicStaffLink, type StaffLinkEdit, type StaffLinkMutation,
  type StaffLoginScope, type StoredStaffLink
} from "./staffLinks";
import type { DoctorContactEdit, DoctorContactEnvelope, DoctorContactItem } from "../validation/doctorContact";
import type { LabWorkLogEnvelope } from "../validation/labWorkLog";
import type { OperationalAssetEnvelope } from "../validation/operationalAsset";
import type { PatientEnvelope } from "../validation/patient";
import type { PendingReviewBatch, PendingReviewResolutionRequest } from "../validation/pendingReview";
import type { TaskItemEnvelope } from "../validation/taskItem";
import {
  contactEditableFields, doctorContactAudit, type DoctorContactAuthorityStore, type DoctorContactMutation,
  type DoctorContactPage, type DoctorContactRead
} from "./doctorContactAuthority";
import { deviceRecordAudit, deviceRecordConflictMetadata, deviceRecordFieldValue, deviceRecordProjection } from "./deviceRecordPush";
import {
  assertCaseArchiveTransitionAudit,
  clinicSettingsAuditEvent,
  clinicSettingsWithDefaults,
  pendingReviewPushAudit,
  type ClinicSettingsRecord,
  type ClinicSettingsStore,
  SYNC_FEED_COUNT_LIMIT,
  type AuditEventListOptions,
  type AuditEventPageOptions,
  type AuditEventPosition,
  type PositionedAuditEvent,
  type CaseArchiveTransition,
  type CaseAuditEventMatch,
  type CaseStore,
  type ArchivedCasePosition,
  type CaseSyncPosition,
  type PositionedCase,
  type CaseSyncPage,
  type CaseSyncPageOptions,
  type DeviceRecordConflict,
  type DeviceRecordEnvelope,
  type DeviceRecordPushResult,
  type DeviceRecordPushStore,
  type DeviceRecordType,
  type DoctorContactStore,
  type ImportSessionUpdate,
  type ImportSessionUpdateOptions,
  type IPhoneImportSessionRecord,
  type LabWorkLogStore,
  type OperationalAssetStore,
  type PatientStore,
  type PendingReviewProjection,
  type PendingReviewStore,
  type SaveCaseOptions,
  type SaveLabWorkLogOptions,
  type SavePatientOptions,
  type SaveTaskItemOptions,
  type StoredResolutionRequest,
  type SyncFeedEpoch,
  type SyncFeedStatus,
  type TaskItemStore
} from "./types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

interface SyncFeedItemTransaction {
  stableId: string;
  caseWrite?: CDLCaseSyncEnvelope;
  audits: AuditEvent[];
  finished: Promise<void>;
}

function pagingTimestamp(value: string): string {
  const fraction = /\.(\d+)/u.exec(value)?.[1] ?? "";
  const micros = fraction.padEnd(6, "0").slice(3, 6);
  return new Date(value).toISOString().replace(/Z$/u, micros + "Z");
}

function compareAuditPositions(a: AuditEventPosition, b: AuditEventPosition): number {
  if (a.timestamp !== b.timestamp) return a.timestamp > b.timestamp ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id > b.id ? -1 : 1;
}

export class MemoryCaseStore implements CaseStore, LabWorkLogStore, DoctorContactStore, DoctorContactAuthorityStore, PendingReviewStore, PatientStore, TaskItemStore, OperationalAssetStore, ClinicSettingsStore, DeviceRecordPushStore {
  private readonly cases = new Map<string, CDLCaseSyncEnvelope>();
  private readonly auditEvents: AuditEvent[] = [];
  private archiveAdmissions: (ArchiveCharge & { at: number; inFlight: number })[] = [];

  async admitArchiveBatch(actor: Pick<Actor, "id" | "role">, intents: ArchiveIntent[], policy: BulkArchivePolicy) {
    // No await between checking and publishing the admission.
    const now = Date.now();
    const cutoff = now - policy.windowMinutes * 60_000;
    this.archiveAdmissions = this.archiveAdmissions.filter(row => row.inFlight > 0 || row.at > now - 86_400_000);
    const recent: ArchiveCharge[] = this.archiveAdmissions.filter(row => row.inFlight > 0 || row.at > cutoff);
    for (const event of this.auditEvents) {
      if (event.action === "iphone_sync_archive" && Date.parse(event.timestamp) > cutoff) {
        recent.push(...chargesForArchiveAudit(event.id, event.actorId, event.recordId, event.changedFields));
      }
    }
    const requested = archiveCharges(actor.id, intents);
    const active = [...this.cases.values()].filter(row => !row.sync.deletedAt).length;
    const limit = archiveAllowance(active, policy);
    if (exceedsAllowance(recent, requested, limit)) {
      this.writeAudit(archiveHoldAudit(actor, intents.length, limit));
      return false;
    }
    for (const charge of requested) {
      const existing = this.archiveAdmissions.find(row => row.scope === charge.scope && row.item === charge.item);
      if (existing) existing.at = now;
      else this.archiveAdmissions.push({ ...charge, at: now, inFlight: 0 });
    }
    return true;
  }

  async withAdmittedArchive<T>(actorId: string, intent: ArchiveIntent, policy: BulkArchivePolicy, write: () => Promise<T>) {
    const cutoff = Date.now() - policy.windowMinutes * 60_000;
    const charges = archiveCharges(actorId, [intent]);
    const reserved = this.archiveAdmissions.filter(row => (row.inFlight > 0 || row.at > cutoff) &&
      charges.some(charge => charge.scope === row.scope && charge.item === row.item));
    if (reserved.length !== charges.length) return undefined;
    for (const row of reserved) row.inFlight++;
    try {
      return await write();
    } finally {
      for (const row of reserved) { row.inFlight--; row.at = Date.now(); }
    }
  }

  private readonly syncFeedItem = new AsyncLocalStorage<SyncFeedItemTransaction>();
  private readonly pendingCaseWrites = new Map<string, SyncFeedItemTransaction>();
  private readonly importSessions = new Map<string, IPhoneImportSessionRecord>();
  private iphoneDashboardSnapshot: StoredIPhoneDashboardSnapshot | null = null;
  private readonly labWorkLogs = new Map<string, LabWorkLogEnvelope>();
  private readonly clinicSettings = new Map<ClinicSettingsSection, ClinicSettingsRecord>();
  private readonly staffLinks = new Map<string, StoredStaffLink>();
  private readonly doctorContacts = new Map<string, DoctorContactEnvelope>();
  private readonly doctorContactChanges = new Map<string, { practice: string | null; phone: string | null; position: bigint }>();
  private doctorContactMark = 0n;
  private readonly pendingReviewProjections = new Map<string, PendingReviewProjection>();
  private readonly resolutionRequests = new Map<string, StoredResolutionRequest>();
  private readonly patients = new Map<string, PatientEnvelope>();
  private readonly taskItems = new Map<string, TaskItemEnvelope>();
  private readonly operationalAssets = new Map<string, OperationalAssetEnvelope>();

  constructor(
    seed: CDLCaseSyncEnvelope[] = [],
    private readonly syncFeedEpoch: SyncFeedEpoch = { feedEpoch: randomUUID(), reason: "initial" }
  ) {
    for (const item of [...seed].sort((a, b) => a.sync.stableId.localeCompare(b.sync.stableId))) {
      this.cases.set(item.sync.stableId, clone(item));
      this.recordCaseSyncChange(item.sync.stableId);
    }
  }

  async listCases(includeDeleted = false): Promise<CDLCaseSyncEnvelope[]> {
    return [...this.cases.values()]
      .filter((item) => includeDeleted || !item.sync.deletedAt)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  async listActiveCasePage(limit: number, after?: CaseSyncPosition) {
    const boundary = after && BigInt(after.xid);
    const rows = [...this.cases.values()]
      .filter(({ sync }) => sync.deletedAt === null)
      .map((envelope) => {
        const stableId = envelope.sync.stableId.toLowerCase();
        const xid = this.caseSyncXids.get(envelope.sync.stableId) ?? 0n;
        return { envelope, stableId, xid };
      })
      .filter(({ xid, stableId }) => !after || xid < boundary! ||
        (xid === boundary && stableId < after.stableId))
      .sort((a, b) => a.xid === b.xid
        ? b.stableId.localeCompare(a.stableId)
        : a.xid > b.xid ? -1 : 1)
      .slice(0, limit)
      .map(({ envelope, stableId, xid }) => ({ envelope: clone(envelope), position: { xid: xid.toString(), stableId } }));

    return { feedEpoch: this.syncFeedEpoch.feedEpoch, rows };
  }

  async listArchivedCasePage(limit: number, after?: ArchivedCasePosition): Promise<PositionedCase<ArchivedCasePosition>[]> {
    return [...this.cases.values()]
      .flatMap((envelope) => {
        const { deletedAt, stableId } = envelope.sync;
        return deletedAt ? [{ envelope, position: { deletedAt: pagingTimestamp(deletedAt), stableId: stableId.toLowerCase() } }] : [];
      })
      .filter(({ position }) => !after || position.deletedAt < after.deletedAt ||
        (position.deletedAt === after.deletedAt && position.stableId < after.stableId))
      .sort((a, b) => b.position.deletedAt.localeCompare(a.position.deletedAt) ||
        b.position.stableId.localeCompare(a.position.stableId))
      .slice(0, limit)
      .map(({ envelope, position }) => ({ envelope: clone(envelope), position }));
  }

  async getCase(stableId: string): Promise<CDLCaseSyncEnvelope | null> {
    const item = this.caseInView(stableId);
    return item ? clone(item) : null;
  }

  async listArchivedCaseIds(stableIds: string[]): Promise<string[]> {
    const requested = new Set(stableIds);
    return [...this.cases.values()]
      .filter(({ sync }) => sync.deletedAt && requested.has(sync.stableId.toLowerCase()))
      .map(({ sync }) => sync.stableId.toLowerCase());
  }

  private readonly caseSyncXids = new Map<string, bigint>();
  private lastCaseSyncXid = 0n;

  async readSyncFeedEpoch(): Promise<SyncFeedEpoch> {
    return { ...this.syncFeedEpoch };
  }

  async syncFeedStatus(): Promise<SyncFeedStatus> {
    let tombstoneRows = 0;
    for (const item of this.cases.values()) {
      if (item.sync.deletedAt !== null) tombstoneRows += 1;
    }
    return {
      ...this.syncFeedEpoch,
      generation: this.syncFeedEpoch.reason === "initial" ? "1" : "2",
      snapshotXmax: (this.lastCaseSyncXid + 1n).toString(),
      hasFutureRows: false,
      counts: {
        activeRows: Math.min(this.cases.size - tombstoneRows, SYNC_FEED_COUNT_LIMIT),
        tombstoneRows: Math.min(tombstoneRows, SYNC_FEED_COUNT_LIMIT),
        futureRows: 0
      }
    };
  }

  async withSyncFeedItemTransaction<T>(stableId: string | null, write: () => Promise<T>): Promise<T> {
    if (stableId === null) return write();
    let finish!: () => void;
    const finished = new Promise<void>(resolve => { finish = resolve; });
    const transaction: SyncFeedItemTransaction = { stableId, audits: [], finished };
    try {
      const result = await this.syncFeedItem.run(transaction, write);
      // Publish the case, its feed position and its audit rows without yielding.
      if (transaction.caseWrite) this.commitCaseWrite(transaction.caseWrite);
      for (const audit of transaction.audits) this.auditEvents.push(audit);
      return result;
    } finally {
      if (this.pendingCaseWrites.get(stableId) === transaction) this.pendingCaseWrites.delete(stableId);
      finish();
    }
  }

  private async withCaseWrite<T>(stableId: string, write: () => T): Promise<T> {
    const transaction = this.syncFeedItem.getStore();
    if (transaction && transaction.stableId !== stableId) {
      throw new Error("A sync feed item can write only its own case.");
    }
    let pending = this.pendingCaseWrites.get(stableId);
    while (pending && pending !== transaction) {
      await pending.finished;
      pending = this.pendingCaseWrites.get(stableId);
    }
    if (transaction) this.pendingCaseWrites.set(stableId, transaction);
    return write();
  }

  private writeCase(envelope: CDLCaseSyncEnvelope): void {
    const transaction = this.syncFeedItem.getStore();
    if (transaction) transaction.caseWrite = envelope;
    else this.commitCaseWrite(envelope);
  }

  private commitCaseWrite(envelope: CDLCaseSyncEnvelope): void {
    this.cases.set(envelope.sync.stableId, envelope);
    this.recordCaseSyncChange(envelope.sync.stableId);
  }

  private caseInView(stableId: string): CDLCaseSyncEnvelope | undefined {
    const transaction = this.syncFeedItem.getStore();
    const staged = transaction?.stableId === stableId ? transaction.caseWrite : undefined;
    return staged ?? this.cases.get(stableId);
  }

  private get caseAudits(): AuditEvent[] {
    const transaction = this.syncFeedItem.getStore();
    return transaction ? [...this.auditEvents, ...transaction.audits] : this.auditEvents;
  }

  private writeAudit(event: AuditEvent): void {
    const transaction = this.syncFeedItem.getStore();
    (transaction?.audits ?? this.auditEvents).push(clone(event));
  }

  async getCasesByIds(stableIds: string[]): Promise<Map<string, CDLCaseSyncEnvelope>> {
    const found = new Map<string, CDLCaseSyncEnvelope>();
    for (const id of stableIds) {
      const existing = this.caseInView(id);
      if (existing) {
        found.set(id, clone(existing));
      }
    }
    return found;
  }

  async readCaseSyncPage(options: CaseSyncPageOptions): Promise<CaseSyncPage> {
    // No await between content and positions: one atomic in-memory snapshot.
    const stableIdSet = options.stableIds ? new Set(options.stableIds) : null;
    const afterXid = options.after ? BigInt(options.after.xid) : null;
    const filtered = [...this.cases.values()]
      .map(envelope => ({
        envelope,
        xid: this.caseSyncXids.get(envelope.sync.stableId)!,
        stableId: envelope.sync.stableId
      }))
      .filter(({ xid, stableId }) =>
        (!stableIdSet || stableIdSet.has(stableId)) &&
        (!options.after || xid > afterXid! || (xid === afterXid! && stableId > options.after.stableId))
      )
      .sort((a, b) => {
        const xidOrder = a.xid < b.xid ? -1 : a.xid > b.xid ? 1 : 0;
        return (xidOrder || a.stableId.localeCompare(b.stableId)) * (options.descending ? -1 : 1);
      })
      .slice(0, options.limit)
      .map(({ envelope, xid, stableId }) => ({
        envelope: clone(envelope),
        position: { xid: xid.toString(), stableId }
      }));
    const snapshotXmax = (this.lastCaseSyncXid + 1n).toString();
    return {
      rows: filtered,
      feedEpoch: this.syncFeedEpoch.feedEpoch,
      snapshotXmax,
      cursorKnown: !options.cursorStableId || this.cases.has(options.cursorStableId),
      fenceXid: snapshotXmax,
      hasWaiting: false
    };
  }

  private recordCaseSyncChange(stableId: string): void {
    this.caseSyncXids.set(stableId, ++this.lastCaseSyncXid);
  }

  async saveCase(envelope: CDLCaseSyncEnvelope, options: SaveCaseOptions = {}): Promise<CDLCaseSyncEnvelope | null> {
    return this.withCaseWrite(envelope.sync.stableId, () => {
      const existing = this.caseInView(envelope.sync.stableId);
      if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
        if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
          return null;
        }
      } else if (existing && !options.allowIdempotentUpsert) {
        return null;
      }

      const copy = clone(envelope);
      this.writeCase(copy);
      return clone(copy);
    });
  }

  async applyCaseArchiveTransition(transition: CaseArchiveTransition): Promise<CDLCaseSyncEnvelope | null> {
    return this.withCaseWrite(transition.stableId, () => {
      assertCaseArchiveTransitionAudit(transition);
      // No await between the version check, the audit insert and the case write: one atomic step,
      // mirroring the single PostgreSQL statement.
      const existing = this.caseInView(transition.stableId);
      if (!existing || existing.sync.syncVersion !== transition.expectedSyncVersion) {
        return null;
      }
      const archived = Boolean(existing.sync.deletedAt);
      if (transition.kind === "archive" ? archived : !archived) {
        return null;
      }
      const next: CDLCaseSyncEnvelope = clone({
        ...existing,
        sync: {
          ...existing.sync,
          syncVersion: existing.sync.syncVersion + 1,
          baseSyncVersion: existing.sync.syncVersion,
          updatedAt: transition.timestamp,
          deletedAt: transition.kind === "archive" ? transition.timestamp : null,
          updateSource: transition.updateSource,
          sourceDeviceId: transition.sourceDeviceId,
          updatedByUserId: transition.audit.actorId,
          conflict: null
        }
      });
      // The audit insert runs before the case write; if it throws, the case is left unchanged.
      this.insertTransitionAuditEvent(transition.audit);
      this.writeCase(next);
      return clone(next);
    });
  }

  /** Mirrors the audit_events CHECK constraints. Test doubles override this to simulate failure. */
  protected insertTransitionAuditEvent(event: AuditEvent): void {
    if (!(auditActions as readonly string[]).includes(event.action)) {
      throw new Error("audit_events_action_check violation");
    }
    if (this.caseAudits.some((candidate) => candidate.id === event.id)) {
      throw new Error("audit_events_pkey violation");
    }
    this.writeAudit(event);
  }

  async casesSince(since?: string): Promise<CDLCaseSyncEnvelope[]> {
    const sinceMs = since ? Date.parse(since) : 0;
    return [...this.cases.values()]
      .filter((item) => Date.parse(item.sync.updatedAt) > sinceMs || (item.sync.deletedAt && Date.parse(item.sync.deletedAt) > sinceMs))
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  async addAuditEvent(event: AuditEvent): Promise<void> {
    this.writeAudit(event);
  }

  async listAuditEvents(recordId?: string, options: AuditEventListOptions = {}): Promise<AuditEvent[]> {
    return this.matchingAuditEvents(recordId, options)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, options.limit)
      .map(clone);
  }

  async listAuditEventPage(
    recordId: string | undefined,
    options: AuditEventPageOptions
  ): Promise<PositionedAuditEvent[]> {
    return this.matchingAuditEvents(recordId, options)
      .map((event) => ({
        event, position: { timestamp: pagingTimestamp(event.timestamp), id: event.id.toLowerCase() }
      }))
      .filter(({ position }) => !options.after || compareAuditPositions(position, options.after) > 0)
      .sort((a, b) => compareAuditPositions(a.position, b.position))
      .slice(0, options.limit)
      .map(clone);
  }

  private matchingAuditEvents(recordId: string | undefined, options: AuditEventListOptions): AuditEvent[] {
    return this.auditEvents
      .filter((event) => !recordId || event.recordId === recordId)
      .filter((event) => !options.action || event.action === options.action)
      .filter((event) => {
        const sync = this.cases.get(event.recordId)?.sync;
        return !options.activeCasesOnly || sync?.deletedAt === null;
      });
  }

  async findCaseAuditEvent(recordId: string, match: CaseAuditEventMatch): Promise<AuditEvent | null> {
    let latest: AuditEvent | null = null;
    for (const event of this.caseAudits) {
      if (
        event.recordId !== recordId ||
        event.action !== match.action ||
        event.actorId !== match.actorId ||
        !match.changedFields.every((field) => event.changedFields.includes(field))
      ) {
        continue;
      }
      // Same order as PostgreSQL among several matches: timestamp DESC, then id DESC.
      if (!latest || event.timestamp > latest.timestamp || (event.timestamp === latest.timestamp && event.id > latest.id)) {
        latest = event;
      }
    }
    return latest ? clone(latest) : null;
  }

  async getIPhoneDashboardSnapshot(): Promise<StoredIPhoneDashboardSnapshot | null> {
    return this.iphoneDashboardSnapshot ? clone(this.iphoneDashboardSnapshot) : null;
  }

  async saveIPhoneDashboardSnapshot(snapshot: StoredIPhoneDashboardSnapshot): Promise<StoredIPhoneDashboardSnapshot> {
    const existing = this.iphoneDashboardSnapshot;
    if (existing) {
      const upgradesContract = snapshot.schemaVersion > existing.schemaVersion;
      const sameContractIsCurrent =
        snapshot.schemaVersion === existing.schemaVersion &&
        Date.parse(snapshot.capturedAt) >= Date.parse(existing.capturedAt);
      if (!upgradesContract && !sameContractIsCurrent) {
        return clone(existing);
      }
    }
    const copy = clone(snapshot);
    this.iphoneDashboardSnapshot = copy;
    return clone(copy);
  }

  async createImportSession(session: IPhoneImportSessionRecord): Promise<IPhoneImportSessionRecord> {
    const copy = clone(session);
    this.importSessions.set(copy.id, copy);
    return clone(copy);
  }

  async getImportSession(id: string): Promise<IPhoneImportSessionRecord | null> {
    const session = this.importSessions.get(id);
    return session ? clone(session) : null;
  }

  async updateImportSession(
    id: string,
    update: ImportSessionUpdate,
    options: ImportSessionUpdateOptions = {}
  ): Promise<IPhoneImportSessionRecord | null> {
    const current = this.importSessions.get(id);
    if (!current) {
      return null;
    }
    if (options.expectedStatuses && !options.expectedStatuses.includes(current.status)) {
      return null;
    }
    const next = clone({
      ...current,
      ...update,
      updatedAt: update.updatedAt ?? new Date().toISOString()
    });
    this.importSessions.set(id, next);
    return clone(next);
  }

  // ─── LabWorkLogStore ──────────────────────────────────────────────────────

  async getLabWorkLog(stableId: string): Promise<LabWorkLogEnvelope | null> {
    const item = this.labWorkLogs.get(stableId);
    return item ? clone(item) : null;
  }

  async saveLabWorkLog(envelope: LabWorkLogEnvelope, options: SaveLabWorkLogOptions = {}): Promise<LabWorkLogEnvelope | null> {
    const existing = this.labWorkLogs.get(envelope.sync.stableId);
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing && !options.allowIdempotentUpsert) {
      return null;
    }
    const copy = clone(envelope);
    this.labWorkLogs.set(copy.sync.stableId, copy);
    return clone(copy);
  }

  async labWorkLogsSince(since?: string): Promise<LabWorkLogEnvelope[]> {
    const sinceMs = since ? Date.parse(since) : 0;
    return [...this.labWorkLogs.values()]
      .filter((item) => Date.parse(item.sync.updatedAt) > sinceMs || (item.sync.deletedAt && Date.parse(item.sync.deletedAt) > sinceMs))
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── DoctorContactStore ───────────────────────────────────────────────────

  getClinicSettings(): Promise<ClinicSettingsRecord[]>;
  getClinicSettings(section: ClinicSettingsSection): Promise<ClinicSettingsRecord>;
  async getClinicSettings(section?: ClinicSettingsSection): Promise<ClinicSettingsRecord[] | ClinicSettingsRecord> {
    const settings = clinicSettingsWithDefaults([...this.clinicSettings.values()], section);
    return clone(section === undefined ? settings : settings[0]);
  }

  async saveClinicSettings(
    settings: ClinicSettingsValue,
    expectedVersion: number,
    actor: Pick<Actor, "id" | "role">
  ): Promise<ClinicSettingsRecord | null> {
    const parsed = clinicSettingsSchema.parse(settings);
    const currentVersion = this.clinicSettings.get(parsed.section)?.version ?? 0;
    if (currentVersion !== expectedVersion) {
      return null;
    }

    const audit = clinicSettingsAuditEvent(parsed.section, actor);
    const saved: ClinicSettingsRecord = {
      ...parsed,
      version: currentVersion + 1,
      updatedAt: audit.timestamp,
      updatedBy: audit.actorId
    };
    const result = clone(saved);

    // There is no await between the version check, audit and write. These are
    // clinic settings, so their audit is independent from case feed transactions.
    this.auditEvents.push(audit);
    this.clinicSettings.set(parsed.section, saved);
    return result;
  }

  private markDoctorContactChange(id: string, edit?: DoctorContactEdit): void {
    const previous = this.doctorContactChanges.get(id);
    this.doctorContactChanges.set(id, {
      practice: edit ? edit.practice ?? null : previous?.practice ?? null,
      phone: edit ? edit.phone ?? null : previous?.phone ?? null,
      position: ++this.doctorContactMark
    });
  }

  private doctorContactItem(id: string, envelope: DoctorContactEnvelope): DoctorContactItem {
    const details = this.doctorContactChanges.get(id);
    const { record, sync } = envelope;
    return {
      id,
      name: record.doctorDisplayName,
      practice: details?.practice ?? null,
      phone: details?.phone ?? null,
      email: record.emailTo || null,
      emailCc: record.emailCC === null ? [] : [record.emailCC],
      sendDailyReport: record.sendDailyReport,
      ...(record.preferredTimezone ? { preferredTimezone: record.preferredTimezone } : {}),
      syncVersion: sync.syncVersion,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    };
  }

  async readDoctorContactPage(read: DoctorContactRead): Promise<DoctorContactPage> {
    const upper = BigInt(read.upper ?? this.doctorContactMark);
    const since = read.since === undefined ? null : BigInt(read.since);
    const ids = [...this.doctorContacts.keys()].sort().filter((id) => {
      if (read.after && id <= read.after) return false;
      if (since === null) return !this.doctorContacts.get(id)!.sync.deletedAt;
      const { position } = this.doctorContactChanges.get(id)!;
      return (since === 0n || position > since) && position <= upper;
    });
    return {
      feedEpoch: this.syncFeedEpoch.feedEpoch,
      currentMark: String(this.doctorContactMark),
      anchorKnown: read.after === undefined || this.doctorContacts.has(read.after),
      entries: ids.slice(0, read.limit).map((id) => {
        const contact = this.doctorContacts.get(id)!;
        const { deletedAt, syncVersion } = contact.sync;
        return deletedAt ? { stableId: id, deletedAt, syncVersion } : this.doctorContactItem(id, contact);
      })
    };
  }

  async mutateDoctorContact(
    id: string, version: number, actor: Pick<Actor, "id" | "role">, edit?: DoctorContactEdit
  ): Promise<DoctorContactMutation> {
    const current = this.doctorContacts.get(id);
    const currentVersion = current?.sync.syncVersion ?? 0;
    const deletedAt = current?.sync.deletedAt ?? null;
    if (!current && (!edit || version !== 0)) return { status: "not_found" };
    if (currentVersion !== version) return { status: "version_conflict", currentVersion, deleted: deletedAt !== null };
    if (!edit && deletedAt) return { status: "deleted", item: { stableId: id, syncVersion: version, deletedAt } };

    const prior = current && this.doctorContactItem(id, current);
    const audit = doctorContactAudit(id, edit ? current ? "update" : "create" : "delete", actor, edit
      ? contactEditableFields.filter(([field]) => (edit[field] ?? null) !== (prior?.[field] ?? null)).map(([field]) => field) : []);
    if (!edit || deletedAt) audit.changedFields.push("deletedAt");
    const now = audit.timestamp;
    const syncVersion = version + 1;
    if (syncVersion > 2_147_483_647) throw new RangeError("Doctor contact sync version is out of range.");
    const createdAt = current?.sync.createdAt ?? now;
    const envelope: DoctorContactEnvelope = {
      contractVersion: 1,
      recordType: "doctorContact",
      record: {
        id,
        createdAt,
        updatedAt: now,
        doctorDisplayName: edit?.name ?? current!.record.doctorDisplayName,
        emailTo: edit ? edit.email ?? "" : current!.record.emailTo,
        emailCC: current?.record.emailCC ?? null,
        sendDailyReport: current?.record.sendDailyReport ?? true,
        preferredTimezone: current?.record.preferredTimezone ?? null
      },
      sync: {
        stableId: id,
        syncVersion,
        baseSyncVersion: version,
        createdAt,
        updatedAt: now,
        deletedAt: edit ? null : now,
        lastSyncedAt: current?.sync.lastSyncedAt ?? null,
        updateSource: "web",
        sourceDeviceId: null,
        updatedByUserId: actor.id,
        conflict: null
      }
    };
    this.auditEvents.push(audit);
    this.doctorContacts.set(id, envelope);
    this.markDoctorContactChange(id, edit);
    return edit ? { status: current ? "updated" : "created", item: this.doctorContactItem(id, envelope) }
      : { status: "deleted", item: { stableId: id, syncVersion, deletedAt: now } };
  }

  private staffLinkKey(scope: StaffLoginScope, loginKey: string): string {
    return JSON.stringify([scope.authMode, scope.issuer, loginKey]);
  }

  async findStaffLink(scope: StaffLoginScope, loginKey: string): Promise<StaffLinkEdit | null> {
    const link = this.staffLinks.get(this.staffLinkKey(scope, loginKey));
    return link ? { active: link.active, doctorContactId: link.doctorContactId } : null;
  }

  async findStaffLinkedDoctor(doctorContactId: string) {
    const contact = this.doctorContacts.get(doctorContactId);
    return contact && !contact.sync.deletedAt
      ? { doctorContactId, name: this.doctorContactItem(doctorContactId, contact).name }
      : null;
  }

  async listStaffLinks(scope: StaffLoginScope) {
    return [...this.staffLinks.entries()]
      .filter(([key, item]) => key === this.staffLinkKey(scope, item.loginKey))
      .map(([, item]) => publicStaffLink(item))
      .sort((left, right) => left.loginKey.localeCompare(right.loginKey));
  }

  async mutateStaffLink(
    scope: StaffLoginScope, loginKey: string, version: number, actor: Actor, edit: StaffLinkEdit
  ): Promise<StaffLinkMutation> {
    const key = this.staffLinkKey(scope, loginKey);
    const current = this.staffLinks.get(key);
    const actingLink = this.staffLinks.get(this.staffLinkKey(scope, actor.id));
    const conflict = checkStaffLinkMutation(scope, loginKey, version, actor, edit, current, actingLink);
    if (conflict) return conflict;
    if (edit.doctorContactId !== null && !this.doctorContacts.has(edit.doctorContactId)) {
      return { status: "invalid_doctor_contact" };
    }
    // All operations are synchronous, so no request can observe a partial mutation.
    const { status, item, audit } = nextStaffLink(loginKey, edit, actor, current);
    this.writeAudit(audit);
    this.staffLinks.set(key, item);
    return { status, item: publicStaffLink(item) };
  }

  async getDoctorContact(stableId: string): Promise<DoctorContactEnvelope | null> {
    const item = this.doctorContacts.get(stableId.toLowerCase());
    return item ? clone(item) : null;
  }

  async getOperationalAsset(stableId: string): Promise<OperationalAssetEnvelope | null> {
    const item = this.operationalAssets.get(stableId.toLowerCase());
    return item ? clone(item) : null;
  }

  async applyDeviceRecordPushWrite(
    envelope: DeviceRecordEnvelope,
    actor: Pick<Actor, "id" | "role">
  ): Promise<DeviceRecordPushResult> {
    const { recordType, sync } = envelope;
    const stableId = sync.stableId.toLowerCase();
    const records = this.deviceRecords(recordType);
    const current = records.get(stableId);
    const base = sync.baseSyncVersion ?? 0;
    if (current?.sync.deletedAt) return { status: "backend_deleted" };
    if (!current && base !== 0) return { status: "unknown_base_version" };
    if (current && (base === 0 || base !== current.sync.syncVersion)) return { status: "sync_conflict" };

    const changedFields = deviceRecordProjection[recordType].fields
      .filter((field) => !current || deviceRecordFieldValue(current.record, field) !== deviceRecordFieldValue(envelope.record, field))
      .map(([name]) => name);
    if (current && changedFields.length === 0) {
      return { status: "unchanged", syncVersion: current.sync.syncVersion };
    }

    const audit = deviceRecordAudit(recordType, "push", stableId, actor);
    const createdAt = current?.record.createdAt ?? new Date(envelope.record.createdAt).toISOString();
    const syncVersion = base + 1;
    if (syncVersion > 2_147_483_647) throw new RangeError("Device-record sync version is out of range.");
    const saved = clone(current ?? envelope);
    for (const field of deviceRecordProjection[recordType].fields) {
      Object.assign(saved.record, { [field[0]]: deviceRecordFieldValue(envelope.record, field) });
    }
    Object.assign(saved.record, { id: stableId, createdAt, updatedAt: audit.timestamp });
    saved.sync = {
      stableId,
      createdAt,
      updatedAt: audit.timestamp,
      deletedAt: null,
      lastSyncedAt: audit.timestamp,
      syncVersion,
      baseSyncVersion: base,
      updateSource: "iphone",
      sourceDeviceId: sync.sourceDeviceId,
      updatedByUserId: actor.id,
      conflict: null
    };

    // No async boundary between the read, audit and write.
    this.auditEvents.push({ ...audit, changedFields });
    records.set(stableId, saved);
    if (recordType === "doctorContact") this.markDoctorContactChange(stableId);
    return { status: "upserted", syncVersion };
  }

  async setDeviceRecordConflict(
    recordType: DeviceRecordType,
    stableId: string,
    conflict: DeviceRecordConflict,
    actor: Pick<Actor, "id" | "role">
  ): Promise<boolean> {
    const key = stableId.toLowerCase();
    const records = this.deviceRecords(recordType);
    const current = records.get(key);
    if (!current || current.sync.syncVersion !== conflict.serverSyncVersion) return false;

    const metadata = deviceRecordConflictMetadata(recordType, conflict);
    const audit = deviceRecordAudit(recordType, "conflict", key, actor);
    records.set(key, { ...current, sync: { ...current.sync, conflict: metadata } });
    this.auditEvents.push({ ...audit, changedFields: [...metadata.conflictingFields] });
    if (recordType === "doctorContact") this.markDoctorContactChange(key);
    return true;
  }

  private deviceRecords(recordType: DeviceRecordType): Map<string, DeviceRecordEnvelope> {
    switch (recordType) {
      case "patient": return this.patients;
      case "taskItem": return this.taskItems;
      case "doctorContact": return this.doctorContacts;
      case "operationalAsset": return this.operationalAssets;
    }
  }

  async upsertDoctorContact(envelope: DoctorContactEnvelope): Promise<DoctorContactEnvelope> {
    const copy = clone(envelope);
    const id = copy.sync.stableId.toLowerCase();
    this.doctorContacts.set(id, copy);
    this.markDoctorContactChange(id);
    return clone(copy);
  }

  async listDoctorContacts(includeDeleted = false): Promise<DoctorContactEnvelope[]> {
    return [...this.doctorContacts.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── PendingReviewStore ───────────────────────────────────────────────────

  async replaceDeviceProjection(deviceId: string, batch: PendingReviewBatch, actor: Pick<Actor, "id" | "role">): Promise<PendingReviewProjection> {
    const projection: PendingReviewProjection = {
      deviceId,
      batch: clone(batch),
      storedAt: new Date().toISOString()
    };
    this.auditEvents.push(pendingReviewPushAudit(deviceId, actor, projection.storedAt));
    this.pendingReviewProjections.set(deviceId, clone(projection));
    return clone(projection);
  }

  async listPendingReviewProjections(): Promise<PendingReviewProjection[]> {
    return [...this.pendingReviewProjections.values()]
      .sort((a, b) => b.storedAt.localeCompare(a.storedAt))
      .map(clone);
  }

  async saveResolutionRequest(request: PendingReviewResolutionRequest): Promise<StoredResolutionRequest> {
    const stored: StoredResolutionRequest = { ...clone(request), acknowledgedAt: null };
    this.resolutionRequests.set(request.stableId, stored);
    return clone(stored);
  }

  async listUnacknowledgedResolutionRequests(): Promise<StoredResolutionRequest[]> {
    return [...this.resolutionRequests.values()]
      .filter((r) => r.acknowledgedAt === null)
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt))
      .map(clone);
  }

  async acknowledgeResolutionRequests(stableIds: string[], acknowledgedAt: string): Promise<void> {
    for (const stableId of stableIds) {
      const existing = this.resolutionRequests.get(stableId);
      if (existing) {
        this.resolutionRequests.set(stableId, clone({ ...existing, acknowledgedAt }));
      }
    }
  }

  // ─── PatientStore ─────────────────────────────────────────────────────────

  async getPatient(stableId: string): Promise<PatientEnvelope | null> {
    const item = this.patients.get(stableId.toLowerCase());
    return item ? clone(item) : null;
  }

  async savePatient(envelope: PatientEnvelope, options: SavePatientOptions = {}): Promise<PatientEnvelope | null> {
    const existing = this.patients.get(envelope.sync.stableId.toLowerCase());
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing) {
      // No expectedSyncVersion provided and record exists → reject to force explicit CAS
      return null;
    }
    const copy = clone(envelope);
    this.patients.set(copy.sync.stableId.toLowerCase(), copy);
    return clone(copy);
  }

  async upsertPatient(envelope: PatientEnvelope): Promise<PatientEnvelope> {
    const copy = clone(envelope);
    this.patients.set(copy.sync.stableId.toLowerCase(), copy);
    return clone(copy);
  }

  async listPatients(includeDeleted = false): Promise<PatientEnvelope[]> {
    return [...this.patients.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── TaskItemStore ────────────────────────────────────────────────────────

  async getTaskItem(stableId: string): Promise<TaskItemEnvelope | null> {
    const item = this.taskItems.get(stableId.toLowerCase());
    return item ? clone(item) : null;
  }

  async saveTaskItem(envelope: TaskItemEnvelope, options: SaveTaskItemOptions = {}): Promise<TaskItemEnvelope | null> {
    const existing = this.taskItems.get(envelope.sync.stableId.toLowerCase());
    if (options.expectedSyncVersion !== undefined && options.expectedSyncVersion !== null) {
      if (!existing || existing.sync.syncVersion !== options.expectedSyncVersion) {
        return null;
      }
    } else if (existing) {
      // No expectedSyncVersion provided and record exists → reject to force explicit CAS
      return null;
    }
    const copy = clone(envelope);
    this.taskItems.set(copy.sync.stableId.toLowerCase(), copy);
    return clone(copy);
  }

  async upsertTaskItem(envelope: TaskItemEnvelope): Promise<TaskItemEnvelope> {
    const copy = clone(envelope);
    this.taskItems.set(copy.sync.stableId.toLowerCase(), copy);
    return clone(copy);
  }

  async listTaskItems(includeDeleted = false): Promise<TaskItemEnvelope[]> {
    return [...this.taskItems.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }

  // ─── OperationalAssetStore ────────────────────────────────────────────────

  async upsertOperationalAsset(envelope: OperationalAssetEnvelope): Promise<OperationalAssetEnvelope> {
    const copy = clone(envelope);
    this.operationalAssets.set(copy.sync.stableId.toLowerCase(), copy);
    return clone(copy);
  }

  async listOperationalAssets(includeDeleted = false): Promise<OperationalAssetEnvelope[]> {
    return [...this.operationalAssets.values()]
      .filter((item) => includeDeleted || item.sync.deletedAt === null)
      .sort((a, b) => b.sync.updatedAt.localeCompare(a.sync.updatedAt))
      .map(clone);
  }
}
