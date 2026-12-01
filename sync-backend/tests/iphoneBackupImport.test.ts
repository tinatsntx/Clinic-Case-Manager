import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { syntheticSeedCases } from "../src/db/seedData";
import type { CDLCaseSyncEnvelope } from "../src/types";

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer",
  "x-dev-role": "viewer"
};

const operatorHeaders = {
  "x-dev-user": "synthetic-operator",
  "x-dev-role": "operator"
};

const adminHeaders = {
  "x-dev-user": "synthetic-admin",
  "x-dev-role": "admin"
};

function appWithStore(store = new MemoryCaseStore(), overrides = {}) {
  return buildApp({
    config: testConfig({ iphoneBackupImportEnabled: true, ...overrides }),
    store
  });
}

function upload(app: ReturnType<typeof appWithStore>, action: "dry-run" | "commit", payload: object, headers = adminHeaders) {
  return app.inject({ method: "POST", url: `/v1/imports/iphone-backup/${action}`, headers, payload });
}

function previewHeaders(preview: { json(): { previewToken: string } }) {
  return { ...adminHeaders, "x-import-preview-token": preview.json().previewToken };
}

async function previewAndCommit(app: ReturnType<typeof appWithStore>, payload: object) {
  const preview = await upload(app, "dry-run", payload);
  expect(preview.statusCode).toBe(200);
  return upload(app, "commit", payload, previewHeaders(preview));
}

function backupRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "00000000-0000-0000-0000-000000001001",
    date: "2026-05-20T14:00:00Z",
    direction: "Outgoing",
    status: "at-CDL",
    provider: "Synthetic Provider Import",
    patientId: "SYNTHETIC, S1001",
    caseType: "Crown",
    priority: "routine",
    sentToCdlAt: "2026-05-20T15:00:00Z",
    receivedFromCdlAt: null,
    completedAt: null,
    notes: null,
    caseKey: "2026-05-20 | synthetic, s1001 | synthetic provider import | crown",
    label: "Synthetic label",
    digitalCase: true,
    deliveryMode: "courier",
    labName: "CDL",
    docCaseId: "SYN-IMPORT-1001",
    product: "Synthetic Crown",
    tooth: "12",
    shade: "A1",
    shipDate: "2026-05-20T18:00:00Z",
    estimatedArrivalAtCdl: "2026-05-21T15:00:00Z",
    requestedReturnDate: "2026-05-27T20:00:00Z",
    nextWalkoverDate: "2026-05-20T18:00:00Z",
    cdlLastStatusRequestSentAt: "2026-05-27T13:00:00Z",
    cdlFollowUpResponseSummary: "Synthetic CDL response: waiting on remake.",
    cdlPromisedReturnDate: "2026-05-30T20:00:00Z",
    cdlFollowUpAfterDate: "2026-06-01T14:00:00Z",
    cdlFollowUpRecordedAt: "2026-05-27T13:10:00Z",
    rxInstructionsRaw: null,
    chartingNotesRaw: null,
    needsReview: false,
    attachments: null,
    handoffBatchCode: null,
    handoffDeliveredAt: null,
    handoffDeliveredTo: null,
    handoffBoxCount: null,
    handoffNote: null,
    handoffProofAttachments: null,
    createdAt: "2026-05-20T14:05:00Z",
    updatedAt: "2026-05-20T14:10:00Z",
    ...overrides
  };
}

function backupPayload(cdlCases: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 5,
    exportedAt: "2026-05-28T12:00:00Z",
    patients: [],
    caseRecords: [],
    tasks: [],
    notes: [],
    appointments: [],
    cdlCases,
    labWorkLogs: [],
    doctorContacts: [],
    doctorReportLogs: [],
    operationalAssets: [],
    imageFilenames: [],
    ...overrides
  };
}

function caseToBackup(item: CDLCaseSyncEnvelope, overrides: Record<string, unknown> = {}) {
  return backupRecord({
    id: item.record.id,
    date: item.record.caseDate,
    direction: item.record.direction,
    status: item.record.status,
    provider: item.record.providerName,
    patientId: item.record.patientIdentifier,
    caseType: item.record.caseType,
    priority: item.record.priority,
    sentToCdlAt: item.record.sentToCdlAt,
    receivedFromCdlAt: item.record.receivedFromCdlAt,
    completedAt: item.record.completedAt,
    labName: item.record.labName,
    docCaseId: item.record.doctorCaseId,
    digitalCase: item.record.digitalCase,
    deliveryMode: item.record.deliveryMode,
    product: item.record.product,
    tooth: item.record.tooth,
    shade: item.record.shade,
    shipDate: item.record.shipDate,
    estimatedArrivalAtCdl: item.record.estimatedArrivalAtCdl,
    requestedReturnDate: item.record.requestedReturnDate,
    nextWalkoverDate: item.record.nextWalkoverDate,
    cdlLastStatusRequestSentAt: item.record.cdlLastStatusRequestSentAt,
    cdlFollowUpResponseSummary: item.record.cdlFollowUpResponseSummary,
    cdlPromisedReturnDate: item.record.cdlPromisedReturnDate,
    cdlFollowUpAfterDate: item.record.cdlFollowUpAfterDate,
    cdlFollowUpRecordedAt: item.record.cdlFollowUpRecordedAt,
    needsReview: item.record.needsReview,
    createdAt: item.sync.createdAt,
    updatedAt: item.sync.updatedAt,
    ...overrides
  });
}

function multipartPayload(files: { filename: string; content: string; type?: string }[]) {
  const boundary = "----ccm-import-test-boundary";
  const chunks: Buffer[] = [];
  for (const file of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="backup"; filename="${file.filename}"\r\n` +
          `Content-Type: ${file.type ?? "application/octet-stream"}\r\n\r\n`,
        "utf8"
      ),
      Buffer.from(file.content, "utf8"),
      Buffer.from("\r\n", "utf8")
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));
  return {
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat(chunks)
  };
}

describe("iPhone backup import", () => {
  it("keeps import endpoints disabled by default", async () => {
    const app = buildApp({ config: testConfig(), store: new MemoryCaseStore() });
    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: backupPayload([backupRecord()])
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("requires admin role", async () => {
    const app = appWithStore();
    const viewer = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: viewerHeaders,
      payload: backupPayload([backupRecord()])
    });
    const operator = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/commit",
      headers: operatorHeaders,
      payload: backupPayload([backupRecord()])
    });

    expect(viewer.statusCode).toBe(403);
    expect(operator.statusCode).toBe(403);
    await app.close();
  });

  it("dry-runs with a safe summary and opaque token and writes nothing", async () => {
    const app = appWithStore();
    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: backupPayload([backupRecord({ notes: "Synthetic note", attachments: ["synthetic-photo.jpg"] })])
    });
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json().previewToken).toMatch(/^\d+\.[0-9a-f]{64}$/);
    expect(response.json()).toMatchObject({
      source: "iphone_backup",
      sourceType: "metadata_json",
      schemaVersion: 5,
      recordsFound: 1,
      newCases: 1,
      committed: false
    });
    expect(JSON.stringify(response.json())).not.toContain("SYNTHETIC, S1001");
    expect(response.json().warnings).toContain("Attachment/photo references were present and were not imported.");
    expect(response.json().warnings).toContain("Free-text notes were present and were not imported.");
    expect(list.json().data).toHaveLength(0);
    await app.close();
  });

  it("keeps non-empty lab work logs outside the current CDL-only import", async () => {
    const app = appWithStore();
    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: backupPayload([], {
        labWorkLogs: [
          {
            id: "00000000-0000-0000-0000-000000009001",
            doctorName: "Synthetic Lab Doctor",
            patientDisplayKey: "SYNTHETIC, S9001",
            taskTypeKeys: ["customTray"],
            instructionNote: "Synthetic lab note excluded",
            cardPhotoRelativePath: "synthetic-lab-card.jpg",
            receivedAt: "2026-05-20T14:00:00Z",
            updatedAt: "2026-05-20T14:10:00Z"
          }
        ]
      })
    });
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    const bodyText = response.body;

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      source: "iphone_backup",
      sourceType: "metadata_json",
      schemaVersion: 5,
      recordsFound: 0,
      newCases: 0,
      committed: false
    });
    expect(response.json().warnings).toContain("Backup contained no CDL cases.");
    expect(bodyText).not.toContain("SYNTHETIC, S9001");
    expect(bodyText).not.toContain("Synthetic Lab Doctor");
    expect(bodyText).not.toContain("synthetic-lab-card.jpg");
    expect(list.json().data).toHaveLength(0);
    await app.close();
  });

  it("imports a .ccmbackup package upload by extracting root metadata.json and ignoring images", async () => {
    const app = appWithStore();
    const packageFiles = multipartPayload([
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/metadata.json",
        type: "application/json",
        content: JSON.stringify(backupPayload([backupRecord()], { imageFilenames: ["synthetic-photo.jpg"] }))
      },
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/images/synthetic-photo.jpg",
        type: "image/jpeg",
        content: "synthetic image bytes ignored by web import"
      }
    ]);

    const dryRun = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: { ...adminHeaders, ...packageFiles.headers },
      payload: packageFiles.payload
    });
    const commit = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/commit",
      headers: { ...previewHeaders(dryRun), ...packageFiles.headers },
      payload: packageFiles.payload
    });
    const second = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/commit",
      headers: { ...previewHeaders(dryRun), ...packageFiles.headers },
      payload: packageFiles.payload
    });
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });

    expect(dryRun.statusCode).toBe(200);
    expect(dryRun.json()).toMatchObject({
      sourceType: "ccmbackup_package",
      recordsFound: 1,
      newCases: 1,
      committed: false
    });
    expect(dryRun.json().warnings).toContain("Attachment/photo references were present and were not imported.");
    expect(commit.statusCode).toBe(200);
    expect(commit.json()).toMatchObject({ sourceType: "ccmbackup_package", newCases: 1, committed: true });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ newCases: 0, unchanged: 1, committed: true });
    expect(list.json().data).toHaveLength(1);
    await app.close();
  });

  it("rejects multipart package uploads when ignored image bytes exceed the aggregate import limit", async () => {
    const metadataContent = JSON.stringify(backupPayload([backupRecord()]));
    const app = appWithStore(new MemoryCaseStore(), {
      iphoneBackupImportMaxBytes: Buffer.byteLength(metadataContent) + 8
    });
    const packageFiles = multipartPayload([
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/metadata.json",
        type: "application/json",
        content: metadataContent
      },
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/images/ignored-one.jpg",
        type: "image/jpeg",
        content: "12345"
      },
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/images/ignored-two.jpg",
        type: "image/jpeg",
        content: "67890"
      }
    ]);

    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/commit",
      headers: { ...adminHeaders, ...packageFiles.headers },
      payload: packageFiles.payload
    });
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: "file_too_large" });
    expect(list.json().data).toHaveLength(0);
    await app.close();
  });

  it("rejects .ccmbackup package uploads with missing, ambiguous, or unsafe metadata paths", async () => {
    const app = appWithStore();
    const missing = multipartPayload([
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/images/synthetic-photo.jpg",
        content: "synthetic image bytes"
      }
    ]);
    const ambiguous = multipartPayload([
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/metadata.json",
        content: JSON.stringify(backupPayload([]))
      },
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/nested/metadata.json",
        content: JSON.stringify(backupPayload([]))
      }
    ]);
    const traversal = multipartPayload([
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/../metadata.json",
        content: JSON.stringify(backupPayload([]))
      }
    ]);
    const nestedOnly = multipartPayload([
      {
        filename: "ClinicCaseManager-backup-20260528.ccmbackup/nested/metadata.json",
        content: JSON.stringify(backupPayload([]))
      }
    ]);

    const missingResponse = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: { ...adminHeaders, ...missing.headers },
      payload: missing.payload
    });
    const ambiguousResponse = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: { ...adminHeaders, ...ambiguous.headers },
      payload: ambiguous.payload
    });
    const traversalResponse = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: { ...adminHeaders, ...traversal.headers },
      payload: traversal.payload
    });
    const nestedOnlyResponse = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: { ...adminHeaders, ...nestedOnly.headers },
      payload: nestedOnly.payload
    });

    expect(missingResponse.statusCode).toBe(400);
    expect(missingResponse.json()).toEqual({ error: "missing_metadata" });
    expect(ambiguousResponse.statusCode).toBe(400);
    expect(ambiguousResponse.json()).toEqual({ error: "ambiguous_metadata" });
    expect(traversalResponse.statusCode).toBe(400);
    expect(traversalResponse.json()).toEqual({ error: "invalid_archive_path" });
    expect(nestedOnlyResponse.statusCode).toBe(400);
    expect(nestedOnlyResponse.json()).toEqual({ error: "invalid_archive_path" });
    await app.close();
  });

  it("imports a v6 full backup and never keeps its device-only settings or history", async () => {
    const app = appWithStore();
    const sentinel = "synthetic-recipient-sentinel@example.invalid";
    const payload = backupPayload([backupRecord()], {
      schemaVersion: 6,
      settings: { reportRecipients: [sentinel], panColors: [{ name: "Synthetic red" }] },
      history: { caseEvents: [{ id: "synthetic-event", details: `changed patient ${sentinel}` }], labEvents: [] }
    });
    const dryRun = await app.inject({
      method: "POST", url: "/v1/imports/iphone-backup/dry-run", headers: adminHeaders, payload
    });
    const commit = await app.inject({
      method: "POST", url: "/v1/imports/iphone-backup/commit", headers: previewHeaders(dryRun), payload
    });
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    const imported = list.json().data[0] as CDLCaseSyncEnvelope;
    const audit = await app.inject({
      method: "GET", url: `/v1/audit/cdl-cases/${imported.record.id}`, headers: adminHeaders
    });

    expect(dryRun.statusCode).toBe(200);
    expect(dryRun.json()).toMatchObject({ schemaVersion: 6, recordsFound: 1, newCases: 1, committed: false });
    expect(commit.statusCode).toBe(200);
    expect(commit.json()).toMatchObject({ newCases: 1, committed: true });
    for (const body of [dryRun.body, commit.body, list.body, audit.body]) {
      expect(body).not.toContain(sentinel);
      expect(body).not.toContain("synthetic-event");
    }
    await app.close();
  });

  it("commits new synthetic cases and writes metadata-only import audit events", async () => {
    const app = appWithStore();
    const response = await previewAndCommit(app, backupPayload([backupRecord()]));
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    const imported = list.json().data[0] as CDLCaseSyncEnvelope;
    const audit = await app.inject({
      method: "GET",
      url: `/v1/audit/cdl-cases/${imported.record.id}`,
      headers: viewerHeaders
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ newCases: 1, updates: 0, committed: true });
    expect(imported.record.patientIdentifier).toBe("SYNTHETIC, S1001");
    expect(imported.record.digitalCase).toBe(true);
    expect(imported.record.deliveryMode).toBe("courier");
    expect(imported.record.shipDate).toBe("2026-05-20T18:00:00.000Z");
    expect(imported.record.estimatedArrivalAtCdl).toBe("2026-05-21T15:00:00.000Z");
    expect(imported.record.nextWalkoverDate).toBe("2026-05-20T18:00:00.000Z");
    expect(imported.record.cdlLastStatusRequestSentAt).toBe("2026-05-27T13:00:00.000Z");
    expect(imported.record.cdlFollowUpResponseSummary).toBe("Synthetic CDL response: waiting on remake.");
    expect(imported.record.cdlPromisedReturnDate).toBe("2026-05-30T20:00:00.000Z");
    expect(imported.record.cdlFollowUpAfterDate).toBe("2026-06-01T14:00:00.000Z");
    expect(imported.record.cdlFollowUpRecordedAt).toBe("2026-05-27T13:10:00.000Z");
    expect(imported.sync.updateSource).toBe("iphone");
    expect(imported.sync.sourceDeviceId).toBe("web-import");
    expect(audit.json().data[0]).toMatchObject({
      actorId: "synthetic-admin",
      role: "admin",
      action: "iphone_backup_import",
      sourceClient: "web-import"
    });
    expect(JSON.stringify(audit.json().data)).not.toContain("SYNTHETIC, S1001");
    await app.close();
  });

  it("is idempotent when the same backup is imported twice", async () => {
    const app = appWithStore();
    const payload = backupPayload([backupRecord()]);

    const dryRun = await upload(app, "dry-run", payload);
    await upload(app, "commit", payload, previewHeaders(dryRun));
    const second = await upload(app, "commit", payload, previewHeaders(dryRun));
    const list = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ newCases: 0, updates: 0, unchanged: 1, committed: true });
    expect(list.json().data).toHaveLength(1);
    await app.close();
  });

  it("updates when the backup record is newer and conflicts when the backend is newer", async () => {
    const store = new MemoryCaseStore(syntheticSeedCases);
    const app = appWithStore(store);
    const newer = caseToBackup(syntheticSeedCases[0], {
      status: "completed",
      receivedFromCdlAt: "2026-05-26T16:00:00Z",
      completedAt: "2026-05-26T17:00:00Z",
      updatedAt: "2026-05-26T17:00:00Z"
    });
    const older = caseToBackup(syntheticSeedCases[1], {
      status: "completed",
      updatedAt: "2026-05-24T00:00:00Z"
    });

    const response = await previewAndCommit(app, backupPayload([newer, older]));
    const updated = await app.inject({
      method: "GET",
      url: `/v1/cdl-cases/${syntheticSeedCases[0].record.id}`,
      headers: viewerHeaders
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ updates: 1, conflicts: 1, committed: true });
    expect(response.json().skippedBreakdown).toMatchObject({ backendNewerOrArchived: 1 });
    expect(response.json().warnings).toContain("Some records were skipped because the backend record is newer or already archived.");
    expect(updated.json().record.status).toBe("completed");
    expect(updated.json().sync.syncVersion).toBe(2);
    await app.close();
  });

  it("preserves omitted workflow fields on update and clears explicit empty values", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    try {
      const initial = backupRecord();
      expect((await previewAndCommit(app, backupPayload([initial]))).statusCode).toBe(200);
      const original = (await store.listCases())[0];
      const { digitalCase, deliveryMode, shipDate, estimatedArrivalAtCdl, nextWalkoverDate } = original.record;
      const expected = { digitalCase, deliveryMode, shipDate, estimatedArrivalAtCdl, nextWalkoverDate };
      const legacy = Object.fromEntries(Object.entries(initial).filter(([key]) => !Object.hasOwn(expected, key)));
      const updates = backupPayload([{ ...legacy, updatedAt: "2026-06-01T10:00:00Z" }]);
      const preview = await upload(app, "dry-run", updates);
      expect(preview.json()).toMatchObject({ updates: 1, conflicts: 0 });
      const commit = await upload(app, "commit", updates, previewHeaders(preview));
      expect(commit.json()).toMatchObject({ updates: 1, committed: true });
      expect((await store.listCases())[0].record).toMatchObject(expected);
      const sameTimestamp = await upload(app, "dry-run", updates);
      expect(sameTimestamp.json()).toMatchObject({ unchanged: 1, conflicts: 0 });

      const clear = { digitalCase: null, deliveryMode: "", shipDate: null, estimatedArrivalAtCdl: "", nextWalkoverDate: "" };
      const cleared = await previewAndCommit(app, backupPayload([{ ...legacy, ...clear, updatedAt: "2026-06-02T10:00:00Z" }]));
      expect(cleared.json()).toMatchObject({ updates: 1, committed: true });
      expect((await store.listCases())[0].record).toMatchObject({
        digitalCase: null, deliveryMode: null, shipDate: null, estimatedArrivalAtCdl: null, nextWalkoverDate: null
      });
    } finally {
      await app.close();
    }
  });

  it("rejects changed, expired, missing, tampered and foreign actor previews before any writes", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    try {
      const record = backupRecord();
      const payload = backupPayload([record]);
      const preview = await upload(app, "dry-run", payload);
      expect(preview.statusCode).toBe(200);
      const headers = previewHeaders(preview);
      const token = headers["x-import-preview-token"];
      const expiresAt = Number(token.split(".")[0]);

      const mismatched = await upload(app, "commit", backupPayload([{ ...record, deliveryMode: null }]), headers);
      const missing = await upload(app, "commit", payload);
      const tampered = await upload(app, "commit", payload, { ...headers, "x-import-preview-token": `1${token}` });
      const foreign = await upload(app, "commit", payload, { ...headers, "x-dev-user": "synthetic-other-admin" });
      const now = vi.spyOn(Date, "now").mockReturnValue(expiresAt);
      const expired = await upload(app, "commit", payload, headers).finally(() => now.mockRestore());

      for (const rejected of [mismatched, missing, tampered, foreign, expired]) {
        expect(rejected.statusCode).toBe(400);
        expect(rejected.json()).toMatchObject({ error: "invalid_import_preview" });
      }
      expect(await store.listCases(true)).toEqual([]);
      expect(await store.listAuditEvents()).toEqual([]);

      const reordered = Object.fromEntries(Object.entries(record).reverse());
      const matching = await upload(app, "commit", backupPayload([reordered]), headers);
      expect(matching.statusCode).toBe(200);
      expect(matching.json()).toMatchObject({ committed: true, newCases: 1 });
      expect(await store.listCases(true)).toHaveLength(1);
      expect(await store.listAuditEvents()).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("skips malformed, duplicate, and missing-patient records without leaking payload values", async () => {
    const app = appWithStore();
    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: backupPayload([
        backupRecord(),
        backupRecord({ doctorCaseId: "SYN-DUPLICATE-SECRET" }),
        backupRecord({ id: "00000000-0000-0000-0000-000000001002", patientId: "" }),
        "not-a-record"
      ])
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ recordsFound: 4, newCases: 1, skipped: 3 });
    expect(response.json().skippedBreakdown).toMatchObject({
      duplicates: 1,
      invalid: 2,
      missingPatientIdentifier: 1
    });
    expect(response.json().warnings).toContain("Duplicate case IDs were skipped.");
    expect(response.json().warnings).toContain("Some records were skipped because patient identifiers were missing or invalid.");
    expect(JSON.stringify(response.json())).not.toContain("SYN-DUPLICATE-SECRET");
    await app.close();
  });

  it("rejects invalid and unsupported backup payloads", async () => {
    const app = appWithStore();
    const invalid = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: { cdlCases: [] }
    });
    const unsupported = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: backupPayload([], { schemaVersion: 99 })
    });

    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toEqual({ error: "invalid_backup" });
    expect(unsupported.statusCode).toBe(400);
    expect(unsupported.json()).toEqual({ error: "unsupported_schema" });
    await app.close();
  });

  it("rejects a missing JSON body as an invalid backup instead of throwing", async () => {
    const app = appWithStore();
    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_backup" });
    await app.close();
  });

  it("refuses files over the configured import size limit", async () => {
    const app = appWithStore(new MemoryCaseStore(), { iphoneBackupImportMaxBytes: 120 });
    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/dry-run",
      headers: adminHeaders,
      payload: backupPayload([backupRecord()])
    });

    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: "file_too_large" });
    await app.close();
  });
});
