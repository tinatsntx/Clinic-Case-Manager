import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { IPhoneImportSessionService } from "../src/services/importSessionService";
import { IPhoneBackupImportService } from "../src/services/iphoneBackupImportService";

const adminHeaders = {
  "x-dev-user": "synthetic-admin",
  "x-dev-role": "admin"
};

const viewerHeaders = {
  "x-dev-user": "synthetic-viewer",
  "x-dev-role": "viewer"
};

function appWithStore(store = new MemoryCaseStore(), overrides = {}) {
  return buildApp({
    config: testConfig({
      iphoneBackupImportEnabled: true,
      iphoneImportSessionEnabled: true,
      ...overrides
    }),
    store
  });
}

function backupRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "00000000-0000-0000-0000-000000002001",
    date: "2026-05-28T14:00:00Z",
    direction: "Outgoing",
    status: "at-CDL",
    provider: "Synthetic Provider Session",
    patientId: "SYNTHETIC, S2001",
    caseType: "Crown",
    priority: "routine",
    sentToCdlAt: "2026-05-28T15:00:00Z",
    receivedFromCdlAt: null,
    completedAt: null,
    notes: null,
    caseKey: "2026-05-28 | synthetic, s2001 | synthetic provider session | crown",
    label: "Synthetic session import",
    digitalCase: true,
    deliveryMode: "courier",
    labName: "CDL",
    docCaseId: "SYN-SESSION-2001",
    product: "Synthetic Crown",
    tooth: "12",
    shade: "A1",
    shipDate: null,
    estimatedArrivalAtCdl: null,
    requestedReturnDate: "2026-06-04T20:00:00Z",
    nextWalkoverDate: null,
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
    createdAt: "2026-05-28T14:05:00Z",
    updatedAt: "2026-05-28T14:10:00Z",
    ...overrides
  };
}

function backupPayload(cdlCases: unknown[] = [backupRecord()]) {
  return {
    schemaVersion: 5,
    exportedAt: "2026-05-28T23:00:00Z",
    cdlCases,
    imageFilenames: []
  };
}

function multipartPayload() {
  const boundary = "----ccm-import-session-boundary";
  const content = JSON.stringify(backupPayload());
  return {
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          `Content-Disposition: form-data; name="backup"; filename="SyntheticSession.ccmbackup/metadata.json"\r\n` +
          "Content-Type: application/json\r\n\r\n",
        "utf8"
      ),
      Buffer.from(content, "utf8"),
      Buffer.from(`\r\n--${boundary}--\r\n`, "utf8")
    ])
  };
}

async function createSession(app: ReturnType<typeof buildApp>) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/imports/iphone-backup/sessions",
    headers: adminHeaders
  });
  expect(response.statusCode).toBe(201);
  const body = response.json();
  expect(body.uploadCode).toEqual(expect.any(String));
  expect(body.session.id).toEqual(expect.any(String));
  return body as { uploadCode: string; session: { id: string; status: string } };
}

describe("iPhone backup import sessions", () => {
  it("keeps session endpoints disabled by default", async () => {
    const app = buildApp({ config: testConfig({ iphoneBackupImportEnabled: true }), store: new MemoryCaseStore() });

    const response = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/sessions",
      headers: adminHeaders
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("requires import flag and admin role to create sessions", async () => {
    const app = appWithStore(new MemoryCaseStore(), { iphoneBackupImportEnabled: false });
    const disabled = await app.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/sessions",
      headers: adminHeaders
    });
    await app.close();

    const roleApp = appWithStore();
    const viewer = await roleApp.inject({
      method: "POST",
      url: "/v1/imports/iphone-backup/sessions",
      headers: viewerHeaders
    });

    expect(disabled.statusCode).toBe(404);
    expect(viewer.statusCode).toBe(403);
    await roleApp.close();
  });

  it("creates, reads, and cancels a session without returning the raw code after create", async () => {
    const app = appWithStore();
    const { session, uploadCode } = await createSession(app);

    const status = await app.inject({
      method: "GET",
      url: `/v1/imports/iphone-backup/sessions/${session.id}`,
      headers: adminHeaders
    });
    const cancel = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/cancel`,
      headers: adminHeaders
    });

    expect(status.statusCode).toBe(200);
    expect(status.json().session.status).toBe("pending");
    expect(JSON.stringify(status.json())).not.toContain(uploadCode);
    expect(JSON.stringify(status.json())).not.toContain("codeHash");
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json().session.status).toBe("cancelled");
    expect(JSON.stringify(cancel.json())).not.toContain(uploadCode);
    await app.close();
  });

  it("dry-runs and commits a multipart upload with the one-time code", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    const { session, uploadCode } = await createSession(app);
    const packageFiles = multipartPayload();

    const dryRun = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/dry-run-upload`,
      headers: { ...packageFiles.headers, "x-import-session-code": uploadCode },
      payload: packageFiles.payload
    });
    const listAfterDryRun = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    const commit = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/commit-upload`,
      headers: { ...packageFiles.headers, "x-import-session-code": uploadCode },
      payload: packageFiles.payload
    });
    const reuse = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/commit-upload`,
      headers: { ...packageFiles.headers, "x-import-session-code": uploadCode },
      payload: packageFiles.payload
    });
    const status = await app.inject({
      method: "GET",
      url: `/v1/imports/iphone-backup/sessions/${session.id}`,
      headers: adminHeaders
    });
    const listAfterCommit = await app.inject({ method: "GET", url: "/v1/cdl-cases", headers: viewerHeaders });
    const audit = await store.listAuditEvents(session.id);

    expect(dryRun.statusCode).toBe(200);
    expect(dryRun.json()).toMatchObject({ sourceType: "ccmbackup_package", recordsFound: 1, committed: false });
    expect(listAfterDryRun.json().data).toHaveLength(0);
    expect(commit.statusCode).toBe(200);
    expect(commit.json()).toMatchObject({ sourceType: "ccmbackup_package", recordsFound: 1, committed: true });
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json()).toEqual({ error: "session_not_available" });
    expect(status.json().session.status).toBe("committed");
    expect(status.json().session.commitSummary.recordsFound).toBe(1);
    expect(JSON.stringify(status.json())).not.toContain(uploadCode);
    expect(listAfterCommit.json().data).toHaveLength(1);
    expect(audit.map((event) => event.action)).toEqual(expect.arrayContaining([
      "iphone_import_session_created",
      "iphone_import_session_dry_run",
      "iphone_import_session_committed"
    ]));
    expect(JSON.stringify(audit)).not.toContain(uploadCode);
    await app.close();
  });

  it("rejects missing, wrong, expired, and cancelled session codes safely", async () => {
    const app = appWithStore();
    const { session, uploadCode } = await createSession(app);

    const missing = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/dry-run-upload`,
      payload: backupPayload()
    });
    const wrong = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/dry-run-upload`,
      headers: { "x-import-session-code": "WRNG-CODE" },
      payload: backupPayload()
    });
    await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/cancel`,
      headers: adminHeaders
    });
    const cancelled = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/dry-run-upload`,
      headers: { "x-import-session-code": uploadCode },
      payload: backupPayload()
    });
    await app.close();

    const expiredApp = appWithStore(new MemoryCaseStore(), { iphoneImportSessionTtlMinutes: 0 });
    const expiredSession = await createSession(expiredApp);
    const expired = await expiredApp.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${expiredSession.session.id}/dry-run-upload`,
      headers: { "x-import-session-code": expiredSession.uploadCode },
      payload: backupPayload()
    });

    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toEqual({ error: "invalid_import_session" });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toEqual({ error: "invalid_import_session" });
    expect(cancelled.statusCode).toBe(409);
    expect(cancelled.json()).toEqual({ error: "session_not_available" });
    expect(expired.statusCode).toBe(409);
    expect(expired.json()).toEqual({ error: "session_not_available" });
    await expiredApp.close();
  });

  it("rolls back session state to failed if commit throws an error", async () => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store);
    const { session, uploadCode } = await createSession(app);
    const packageFiles = multipartPayload();

    const commitSpy = vi.spyOn(IPhoneBackupImportService.prototype, "commitFiles").mockRejectedValueOnce(new Error("Simulated commit failure"));

    const response = await app.inject({
      method: "POST",
      url: `/v1/imports/iphone-backup/sessions/${session.id}/commit-upload`,
      headers: { ...packageFiles.headers, "x-import-session-code": uploadCode },
      payload: packageFiles.payload
    });

    expect(response.statusCode).toBe(500);

    const status = await app.inject({
      method: "GET",
      url: `/v1/imports/iphone-backup/sessions/${session.id}`,
      headers: adminHeaders
    });

    expect(status.json().session.status).toBe("failed");

    const audit = await store.listAuditEvents(session.id);
    expect(audit.map(event => event.action)).not.toContain("iphone_import_session_committed");

    commitSpy.mockRestore();
    await app.close();
  });
});

describe("legacy phone import containment", () => {
  const uploader = "synthetic-uploader-not-session-owner";
  const uploadPaths = ["dry-run-upload", "commit-upload"] as const;

  it.each(uploadPaths)("checks the build before reading or changing the session on %s", async (path) => {
    const store = new MemoryCaseStore();
    const app = appWithStore(store, { iphoneMinWriteBuild: 700 });
    try {
      const { session, uploadCode } = await createSession(app);
      const get = vi.spyOn(store, "getImportSession");
      const update = vi.spyOn(store, "updateImportSession");
      const url = `/v1/imports/iphone-backup/sessions/${session.id}/${path}`;
      const send = (headers: Record<string, string>) => app.inject({
        method: "POST", url, headers: { "x-import-session-code": uploadCode, ...headers }, payload: backupPayload()
      });
      for (const build of [undefined, "699"]) {
        const response = await send(build ? { "x-ccm-client-build": build } : {});
        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({ error: "client_build_unsupported" });
      }
      expect(get).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();

      expect((await send({ "x-ccm-client-build": "700" })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it("holds a different account's session before store access while the uploader is frozen", async () => {
    const store = new MemoryCaseStore();
    const heldApp = appWithStore(store, { iphoneFrozenActorIds: new Set([uploader]) });
    const resumedApp = appWithStore(store);
    try {
      // The web creator is allowed. The phone uploader is known to this fixture
      // but presents only the session code, as installed phones do.
      const { session, uploadCode } = await createSession(heldApp);
      const original = await store.getImportSession(session.id);
      expect(original?.createdByActorId).toBe(adminHeaders["x-dev-user"]);
      expect(original?.createdByActorId).not.toBe(uploader);
      const get = vi.spyOn(store, "getImportSession");
      const update = vi.spyOn(store, "updateImportSession");
      const upload = (app: typeof heldApp, path: (typeof uploadPaths)[number]) => app.inject({
        method: "POST", url: `/v1/imports/iphone-backup/sessions/${session.id}/${path}`,
        headers: { "x-import-session-code": uploadCode }, payload: backupPayload()
      });

      for (const path of uploadPaths) {
        const held = await upload(heldApp, path);
        expect(held.statusCode).toBe(503);
        expect(held.json()).toEqual({ error: "account_writes_frozen" });
      }
      expect(get).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(await store.getImportSession(session.id)).toEqual(original);

      for (const path of uploadPaths) {
        expect((await upload(resumedApp, path)).statusCode).toBe(200);
      }
      expect((await store.getImportSession(session.id))?.status).toBe("committed");
    } finally {
      await heldApp.close();
      await resumedApp.close();
    }
  });

  it("independently refuses a frozen session owner before dry-run or commit can change the session", async () => {
    const store = new MemoryCaseStore();
    const importer = new IPhoneBackupImportService(store, 5_242_880);
    const sessions = new IPhoneImportSessionService(store, importer, 10, 16, new Set([adminHeaders["x-dev-user"]]));
    const { id, uploadCode } = await sessions.create({ id: adminHeaders["x-dev-user"], role: "admin" });
    const update = vi.spyOn(store, "updateImportSession");
    const dryRun = vi.spyOn(importer, "dryRun");
    await expect(sessions.dryRunUpload(id, uploadCode, backupPayload())).rejects
      .toMatchObject({ code: "account_writes_frozen", statusCode: 503 });
    await expect(sessions.commitUpload(id, uploadCode, backupPayload())).rejects
      .toMatchObject({ code: "account_writes_frozen", statusCode: 503 });
    expect(update).not.toHaveBeenCalled();
    expect(dryRun).not.toHaveBeenCalled();
  });
});
