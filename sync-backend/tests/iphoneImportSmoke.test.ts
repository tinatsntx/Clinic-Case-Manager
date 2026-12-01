import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type ImportSmokeModule = typeof import("../../scripts/web-sync-iphone-import-smoke.mjs");

async function loadImportSmoke(): Promise<ImportSmokeModule> {
  return import("../../scripts/web-sync-iphone-import-smoke.mjs") as Promise<ImportSmokeModule>;
}

function writeFixture(records = 2) {
  const root = mkdtempSync(join(tmpdir(), "ccm-iphone-import-smoke-"));
  const fixtureDir = join(root, "SyntheticSmoke.ccmbackup");
  const imageDir = join(fixtureDir, "images");
  mkdirSync(imageDir, { recursive: true });
  const cdlCases = Array.from({ length: records }, (_, index) => {
    const number = 9401 + index;
    return {
      id: `00000000-0000-0000-0000-00000000${number}`,
      date: "2026-05-28T14:00:00Z",
      direction: "Outgoing",
      status: "at-CDL",
      provider: "Synthetic Provider Import",
      patientId: `SYNTHETIC, S${number}`,
      caseType: "Crown",
      priority: "routine",
      sentToCdlAt: "2026-05-28T15:00:00Z",
      receivedFromCdlAt: null,
      completedAt: null,
      notes: null,
      caseKey: `2026-05-28 | synthetic, s${number} | synthetic provider import | crown`,
      label: "Synthetic smoke import",
      digitalCase: true,
      deliveryMode: "courier",
      labName: "CDL",
      docCaseId: `SYN-IMPORT-${number}`,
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
      updatedAt: "2026-05-28T14:10:00Z"
    };
  });
  writeFileSync(join(fixtureDir, "metadata.json"), JSON.stringify({
    schemaVersion: 5,
    exportedAt: "2026-05-28T23:27:00Z",
    cdlCases,
    imageFilenames: ["images/ignored-placeholder.txt"]
  }));
  writeFileSync(join(imageDir, "ignored-placeholder.txt"), "synthetic ignored image placeholder");
  return { fixtureDir };
}

function validEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    IMPORT_SMOKE_BACKEND_URL: "https://api.synthetic-test.example.invalid",
    IMPORT_SMOKE_API_TOKEN: "synthetic-import-smoke-token",
    IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY: "true",
    IMPORT_SMOKE_EXPECTED_RECORDS: "2",
    IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT: "0",
    ...overrides
  };
}

function summary(overrides: Record<string, unknown> = {}) {
  return {
    source: "iphone_backup",
    sourceType: "ccmbackup_package",
    schemaVersion: 5,
    recordsFound: 2,
    newCases: 2,
    updates: 0,
    unchanged: 0,
    conflicts: 0,
    skipped: 0,
    warnings: ["Attachment/photo references were present and were not imported."],
    committed: false,
    ...overrides
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("iPhone import smoke runner", () => {
  it("lets env-file values override ambient env values", async () => {
    const { loadEnvFile, mergeImportSmokeEnv, validateImportSmokeEnv } = await loadImportSmoke();
    const { fixtureDir } = writeFixture();
    const dir = mkdtempSync(join(tmpdir(), "ccm-import-env-"));
    const envFile = join(dir, "import.env");
    writeFileSync(envFile, [
      "IMPORT_SMOKE_API_TOKEN=file-token",
      "IMPORT_SMOKE_EXPECTED_RECORDS=2"
    ].join("\n"));

    const merged = mergeImportSmokeEnv(validEnv({
      IMPORT_SMOKE_API_TOKEN: "ambient-token",
      IMPORT_SMOKE_EXPECTED_RECORDS: "1"
    }), loadEnvFile(envFile));
    const result = validateImportSmokeEnv(merged, { fixtureDir });

    expect(result.ok).toBe(true);
    expect(result.authToken).toBe("file-token");
    expect(result.expectedRecords).toBe(2);
  });

  it("fails when required env values are missing", async () => {
    const { validateImportSmokeEnv } = await loadImportSmoke();

    const result = validateImportSmokeEnv({}, {});

    expect(result.ok).toBe(false);
    expect(result.failures.map((failure) => failure.name)).toEqual(expect.arrayContaining([
      "IMPORT_SMOKE_BACKEND_URL",
      "IMPORT_SMOKE_API_TOKEN",
      "IMPORT_SMOKE_EXPECT_SYNTHETIC_ONLY",
      "IMPORT_SMOKE_EXPECTED_RECORDS",
      "IMPORT_SMOKE_EXPECTED_FINAL_ACTIVE_COUNT",
      "fixtureDir"
    ]));
  });

  it("rejects missing or invalid fixture directories", async () => {
    const { validateImportSmokeEnv } = await loadImportSmoke();
    const root = mkdtempSync(join(tmpdir(), "ccm-import-bad-fixture-"));
    const fixtureDir = join(root, "SyntheticSmoke");
    mkdirSync(fixtureDir);

    const result = validateImportSmokeEnv(validEnv(), { fixtureDir });

    expect(result.ok).toBe(false);
    expect(result.failures.map((failure) => failure.name)).toEqual(expect.arrayContaining([
      "fixtureDir",
      "metadata.json"
    ]));
  });

  it("requires synthetic fixture patient identifiers", async () => {
    const { validateImportSmokeEnv } = await loadImportSmoke();
    const { fixtureDir } = writeFixture(1);
    writeFileSync(join(fixtureDir, "metadata.json"), JSON.stringify({
      schemaVersion: 5,
      cdlCases: [{ patientId: "UNSAFE, U1234" }]
    }));

    const result = validateImportSmokeEnv(validEnv({ IMPORT_SMOKE_EXPECTED_RECORDS: "1" }), { fixtureDir });

    expect(result.ok).toBe(false);
    expect(result.failures.map((failure) => failure.name)).toContain("metadata.json");
  });

  it("constructs multipart form data with package-relative paths", async () => {
    const { buildImportSmokePlan, fixtureFormData } = await loadImportSmoke();
    const { fixtureDir } = writeFixture();
    const plan = buildImportSmokePlan(validEnv(), { fixtureDir });

    const formData = fixtureFormData(plan.fixture);
    const filenames = Array.from(formData.entries()).map(([, value]) => (value as File).name);

    expect(filenames).toEqual(expect.arrayContaining([
      "SyntheticSmoke.ccmbackup/metadata.json",
      "SyntheticSmoke.ccmbackup/images/ignored-placeholder.txt"
    ]));
  });

  it("formats output without printing tokens or raw fixture identifiers", async () => {
    const { buildImportSmokePlan, formatImportSmokeResult, formatPlan, redactSensitive } = await loadImportSmoke();
    const secret = "very-secret-import-smoke-token";
    const { fixtureDir } = writeFixture();
    const plan = buildImportSmokePlan(validEnv({ IMPORT_SMOKE_API_TOKEN: secret }), { fixtureDir });
    const output = formatPlan(plan) + formatImportSmokeResult({
      ok: false,
      results: [{ label: "sample", fact: "recordsFound=2" }],
      failures: [{ label: "sample", message: `Bearer ${secret}` }],
      warnings: [],
      safe: plan.safe,
      checkedAt: "2026-05-28T00:00:00.000Z"
    }, [secret]);

    const redacted = redactSensitive(output, [secret]);

    expect(redacted).not.toContain(secret);
    expect(redacted).not.toContain("SYNTHETIC, S9401");
    expect(redacted).toContain("Bearer REDACTED");
  });

  it("plans dry-run-only mode without commit or cleanup checks", async () => {
    const { buildImportSmokePlan } = await loadImportSmoke();
    const { fixtureDir } = writeFixture();

    const plan = buildImportSmokePlan(validEnv(), { fixtureDir, dryRunOnly: true });

    expect(plan.ok).toBe(true);
    expect(plan.checks.map((check) => check.key)).toEqual(["health", "dryRun"]);
  });

  it("runs health, dry-run, commit, idempotency, audit, and cleanup checks", async () => {
    const { buildImportSmokePlan, runImportSmokePlan } = await loadImportSmoke();
    const { fixtureDir } = writeFixture();
    const plan = buildImportSmokePlan(validEnv(), { fixtureDir });
    const calls: Array<{ path: string; method: string; filenames: string[]; contentType: string | null }> = [];
    let commitCalls = 0;
    let cleanupCalls = 0;

    const fetchImpl = async (url: string | URL, options: RequestInit = {}) => {
      const parsed = new URL(String(url));
      const method = options.method || "GET";
      const filenames = options.body instanceof FormData
        ? Array.from(options.body.entries()).map(([, value]) => (value as File).name)
        : [];
      const contentType = new Headers(options.headers).get("content-type");
      calls.push({ path: parsed.pathname, method, filenames, contentType });

      if (parsed.pathname === "/health") return jsonResponse({ ok: true });
      if (parsed.pathname.endsWith("/dry-run")) return jsonResponse({ ...summary(), previewToken: "synthetic-preview-token" });
      if (parsed.pathname.endsWith("/commit")) {
        expect(new Headers(options.headers).get("x-import-preview-token")).toBe("synthetic-preview-token");
        commitCalls += 1;
        return jsonResponse(summary(commitCalls === 1
          ? { committed: true }
          : { committed: true, newCases: 0, updates: 0, unchanged: 2 }));
      }
      if (parsed.pathname === "/v1/cdl-cases" && method === "GET") {
        if (cleanupCalls >= 2) return jsonResponse({ data: [] });
        return jsonResponse({
          data: [
            { record: { patientIdentifier: "SYNTHETIC, S9401" }, sync: { stableId: "stable-9401" } },
            { record: { patientIdentifier: "SYNTHETIC, S9402" }, sync: { stableId: "stable-9402" } }
          ]
        });
      }
      if (parsed.pathname.startsWith("/v1/audit/cdl-cases/")) {
        return jsonResponse({ data: [{ action: "iphone_backup_import" }] });
      }
      if (parsed.pathname.startsWith("/v1/cdl-cases/") && method === "DELETE") {
        cleanupCalls += 1;
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not_found" }, 404);
    };

    const result = await runImportSmokePlan(plan, fetchImpl as typeof fetch);

    expect(result.ok).toBe(true);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(expect.arrayContaining([
      "GET /health",
      "POST /v1/imports/iphone-backup/dry-run",
      "POST /v1/imports/iphone-backup/commit",
      "GET /v1/cdl-cases",
      "GET /v1/audit/cdl-cases/stable-9401",
      "DELETE /v1/cdl-cases/stable-9401"
    ]));
    expect(calls.find((call) => call.path.endsWith("/dry-run"))?.filenames).toContain("SyntheticSmoke.ccmbackup/metadata.json");
    expect(calls.find((call) => call.method === "DELETE")?.contentType).toBeNull();
  });

  it("can upload through a one-time import session code", async () => {
    const { buildImportSmokePlan, runImportSmokePlan } = await loadImportSmoke();
    const { fixtureDir } = writeFixture();
    const plan = buildImportSmokePlan(validEnv({
      IMPORT_SMOKE_SESSION_ID: "00000000-0000-0000-0000-00000000abcd",
      IMPORT_SMOKE_SESSION_CODE: "ABCD-1234"
    }), { fixtureDir });
    const calls: Array<{ path: string; method: string; sessionCode: string | null; authorization: string | null }> = [];
    let cleanupCalls = 0;

    const fetchImpl = async (url: string | URL, options: RequestInit = {}) => {
      const parsed = new URL(String(url));
      const method = options.method || "GET";
      const headers = new Headers(options.headers);
      calls.push({
        path: parsed.pathname,
        method,
        sessionCode: headers.get("x-import-session-code"),
        authorization: headers.get("authorization")
      });

      if (parsed.pathname === "/health") return jsonResponse({ ok: true });
      if (parsed.pathname.endsWith("/dry-run-upload")) return jsonResponse(summary());
      if (parsed.pathname.endsWith("/commit-upload")) {
        const previousSessionCommit = calls.filter((call) => call.path.endsWith("/commit-upload")).length > 1;
        return previousSessionCommit
          ? jsonResponse({ error: "session_not_available" }, 409)
          : jsonResponse(summary({ committed: true }));
      }
      if (parsed.pathname === "/v1/cdl-cases" && method === "GET") {
        if (cleanupCalls >= 2) return jsonResponse({ data: [] });
        return jsonResponse({
          data: [
            { record: { patientIdentifier: "SYNTHETIC, S9401" }, sync: { stableId: "stable-9401" } },
            { record: { patientIdentifier: "SYNTHETIC, S9402" }, sync: { stableId: "stable-9402" } }
          ]
        });
      }
      if (parsed.pathname.startsWith("/v1/audit/cdl-cases/")) {
        return jsonResponse({ data: [{ action: "iphone_backup_import" }] });
      }
      if (parsed.pathname.startsWith("/v1/cdl-cases/") && method === "DELETE") {
        cleanupCalls += 1;
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not_found" }, 404);
    };

    const result = await runImportSmokePlan(plan, fetchImpl as typeof fetch);

    expect(result.ok).toBe(true);
    expect(calls.find((call) => call.path.endsWith("/dry-run-upload"))?.sessionCode).toBe("ABCD-1234");
    expect(calls.find((call) => call.path.endsWith("/dry-run-upload"))?.authorization).toBeNull();
    expect(calls.find((call) => call.path === "/v1/cdl-cases")?.authorization).toBe(
      `Bearer ${"synthetic-import-smoke-token"}`
    );
    expect(result.results.map((item) => item.fact)).toContain("reuseRejected=409");
  });

  it("reports unexpected dry-run counts as failures", async () => {
    const { buildImportSmokePlan, runImportSmokePlan } = await loadImportSmoke();
    const { fixtureDir } = writeFixture();
    const plan = buildImportSmokePlan(validEnv(), { fixtureDir, dryRunOnly: true });
    const fetchImpl = async (url: string | URL) => {
      const parsed = new URL(String(url));
      if (parsed.pathname === "/health") return jsonResponse({ ok: true });
      return jsonResponse(summary({ recordsFound: 0 }));
    };

    const result = await runImportSmokePlan(plan, fetchImpl as typeof fetch);

    expect(result.ok).toBe(false);
    expect(result.failures.map((failure) => failure.label)).toContain("Import dry-run");
  });
});
