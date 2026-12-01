import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { runMigrations } from "../src/db/migrate";
import { syntheticSeedCases } from "../src/db/seedData";
import { cdlCaseEnvelopeSchema } from "../src/validation/cdlCase";

const requireScript = createRequire(import.meta.url);
const repoRoot = resolve(process.cwd(), "..");
const workflowPath = resolve(repoRoot, ".github", "workflows", "web-sync-ci.yml");
const ledgerScriptPath = resolve(repoRoot, "scripts", "web-sync-ci-migration-ledger.cjs");
const runtimeLogsScriptPath = resolve(repoRoot, "scripts", "web-sync-ci-runtime-logs.cjs");
const versionMatrixScriptPath = resolve(repoRoot, "scripts", "web-sync-ci-version-matrix.cjs");
const migrationsDir = resolve(process.cwd(), "src", "db", "migrations");

/* eslint-disable @typescript-eslint/no-explicit-any */
const ledger = requireScript(ledgerScriptPath) as any;
const runtimeLogs = requireScript(runtimeLogsScriptPath) as any;

interface WorkflowStep {
  name?: string;
  uses?: string;
  run?: string;
  if?: string;
  shell?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
  "continue-on-error"?: unknown;
  "working-directory"?: string;
}

function readText(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n/gu, "\n");
}

function readWorkflow(): any {
  return parse(readText(workflowPath));
}

function clinicJob(): any {
  return readWorkflow().jobs["clinic-postgres"];
}

function clinicSteps(): WorkflowStep[] {
  return clinicJob().steps as WorkflowStep[];
}

const GATE_STEPS = [
  "Start disposable clinic PostgreSQL 16",
  "Prove clinic migration ledger rerun and mutation guards",
  "Run clinic PostgreSQL live suites",
  "Prove clinic sync across a long PostgreSQL transaction",
  "Exercise clinic API and scan runtime logs"
];
const TEARDOWN_STEP = "Tear down disposable clinic PostgreSQL";

describe("web sync CI clinic-version-matrix job", () => {
  const releaseApi = "7ce4d0bd0cce769a9e9a1c8a70820f542e54b477";

  it("requires the independent matrix against one disposable PostgreSQL 16 service", () => {
    const job = readWorkflow().jobs["clinic-version-matrix"];
    expect(job["runs-on"]).toBe("ubuntu-latest");
    expect(job["timeout-minutes"]).toBe(20);
    expect(job.defaults).toEqual({ run: { "working-directory": "sync-backend" } });
    for (const key of ["needs", "if", "permissions", "continue-on-error"]) {
      expect(job[key]).toBeUndefined();
    }
    expect(Object.keys(job.services)).toEqual(["postgres"]);
    const postgres = job.services.postgres;
    expect(postgres.image).toMatch(/^postgres:16-alpine@sha256:[0-9a-f]{64}$/u);
    expect(postgres.env).toEqual({
      POSTGRES_USER: "synthetic_bootstrap",
      POSTGRES_DB: "ccm_clinic_version_matrix",
      POSTGRES_HOST_AUTH_METHOD: "trust"
    });
    expect(postgres.ports).toEqual(["5432/tcp"]);
    expect(postgres.options).toContain("pg_isready -h 127.0.0.1 -U synthetic_bootstrap -d ccm_clinic_version_matrix");
  });

  it("builds the exact archived release separately and runs the full matrix as a hard gate", () => {
    const steps = readWorkflow().jobs["clinic-version-matrix"].steps as WorkflowStep[];
    expect(steps).toHaveLength(6);
    expect(steps[0].uses).toBe("actions/checkout@v4");
    expect(steps[1]).toEqual({
      uses: "actions/setup-node@v4",
      with: { "node-version": "20", cache: "npm", "cache-dependency-path": "sync-backend/package-lock.json" }
    });
    expect(steps.slice(2, 4).map((step) => step.run)).toEqual(["npm ci", "npm run build"]);
    const [archive, matrix] = steps.slice(4);
    expect(archive.shell).toBe("bash");
    expect(archive["working-directory"]).toBe(".");
    expect(archive.run?.split("\n").slice(1, -1)).toEqual([
      `release_api=${releaseApi}`,
      'release_dir="$RUNNER_TEMP/clinic-version-matrix-release"',
      'git fetch --depth=1 origin "$release_api"',
      'mkdir "$release_dir"',
      'git archive "$release_api" sync-backend | tar -x -C "$release_dir"',
      'cd "$release_dir/sync-backend"',
      "npm ci --no-audit",
      "npm run build"
    ]);
    expect(matrix.env).toEqual({
      CLINIC_MATRIX_DATABASE_PORT: "${{ job.services.postgres.ports[5432] }}",
      CLINIC_MATRIX_CANDIDATE_SHA: "${{ github.sha }}"
    });
    expect(matrix.run).toBe(
      'node ../scripts/web-sync-ci-version-matrix.cjs "$RUNNER_TEMP/clinic-version-matrix-release/sync-backend"'
    );
    expect(readText(versionMatrixScriptPath)).toContain(`const RELEASE_API = "${releaseApi}"`);
    for (const step of steps) {
      expect(step.if).toBeUndefined();
      expect(step["continue-on-error"]).toBeUndefined();
      expect(step.run ?? "").not.toMatch(/\|\|\s*true\b|set \+e|\bnpm audit\b/u);
    }
  });
});

describe("web sync CI clinic-postgres job", () => {
  it("is a standalone clinic job that does not depend on the CaseProof compose stack", () => {
    const workflow = readWorkflow();
    const job = clinicJob();
    expect(job).toBeDefined();
    expect(job["runs-on"]).toBe("ubuntu-latest");
    expect(job["timeout-minutes"]).toBeGreaterThan(0);
    expect(job["timeout-minutes"]).toBeLessThanOrEqual(30);
    expect(job.needs).toBeUndefined();
    expect(job.permissions).toBeUndefined();
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(job["continue-on-error"]).toBeUndefined();
    expect(job.if).toBeUndefined();
    expect(job.defaults).toEqual({ run: { "working-directory": "sync-backend" } });

    const jobText = JSON.stringify(job);
    expect(jobText).not.toContain("docker compose");
    expect(jobText).not.toContain("docker-compose.web-sync");
    expect(jobText).not.toContain("caseproof");
    expect(jobText).not.toContain("secrets.");
  });

  it("builds on Node 20 and runs the gate steps in order before teardown", () => {
    const steps = clinicSteps();
    expect(steps[0].uses).toBe("actions/checkout@v4");
    expect(steps[1].uses).toBe("actions/setup-node@v4");
    expect(steps[1].with).toEqual({
      "node-version": "20",
      cache: "npm",
      "cache-dependency-path": "sync-backend/package-lock.json"
    });
    expect(steps[2].run).toBe("npm ci");
    expect(steps[3].run).toBe("npm run build");
    expect(steps.slice(4).map((step) => step.name)).toEqual([...GATE_STEPS, TEARDOWN_STEP]);
  });

  it("never lets a gate step soften or skip failures", () => {
    for (const step of clinicSteps()) {
      expect(step["continue-on-error"]).toBeUndefined();
      expect(step.run ?? "").not.toMatch(/\|\|\s*true\b/u);
      expect(step.run ?? "").not.toContain("set +e");
      if (step.name === TEARDOWN_STEP) {
        expect(step.if).toBe("always()");
      } else {
        expect(step.if).toBeUndefined();
      }
    }
  });

  it("starts one loopback-only PostgreSQL 16 container matching the long-transaction script's local mode", () => {
    const start = clinicSteps().find((step) => step.name === GATE_STEPS[0])!;
    const run = start.run!;
    const job = clinicJob();
    expect(job.env.CLINIC_POSTGRES_CONTAINER).toBe("ccm-clinic-ci-postgres");
    expect(run).toContain('docker run --detach --name "$CLINIC_POSTGRES_CONTAINER"');
    expect(run.match(/--publish\s+\S+/gu)).toEqual(["--publish 127.0.0.1:55439:5432"]);
    expect(run).not.toMatch(/\s-p\s/u);
    expect(run).toContain("--env POSTGRES_USER=synthetic_bootstrap");
    expect(run).toContain("--env POSTGRES_DB=synthetic_bootstrap");
    expect(run).toContain("--env POSTGRES_HOST_AUTH_METHOD=trust");
    expect(run).not.toContain("POSTGRES_PASSWORD");
    expect(run).toMatch(/postgres:16-alpine@sha256:[0-9a-f]{64}/u);
    expect(run).toContain("postgres -c max_prepared_transactions=10");
    // Bounded readiness wait that fails the step.
    expect(run).toContain("for attempt in $(seq 1 60); do");
    expect(run).toContain("'SELECT 1'");
    expect(run).toContain("exit 1");
    expect(run).toContain("CREATE DATABASE ccm_clinic_ci");

    const lateCommit = readText(resolve(repoRoot, "scripts", "test-case-sync-late-commit.cjs"));
    expect(lateCommit).toContain("const host = local ? '127.0.0.1:55439'");
    expect(lateCommit).toContain("const bootstrapRole = local ? 'synthetic_bootstrap'");
    expect(lateCommit).toContain("SHOW max_prepared_transactions");
    expect(job.env.CLINIC_DATABASE_URL).toBe("postgresql://synthetic_bootstrap@127.0.0.1:55439/ccm_clinic_ci");
  });

  it("runs the ledger, long-transaction and runtime-log helpers against the clinic database", () => {
    const steps = clinicSteps();
    const [, ledgerStep, liveStep, longTx, runtime] = GATE_STEPS.map((name) => steps.find((step) => step.name === name)!);
    expect(ledgerStep.run).toBe("node ../scripts/web-sync-ci-migration-ledger.cjs");
    expect(ledgerStep.env).toEqual({ DATABASE_URL: "${{ env.CLINIC_DATABASE_URL }}" });
    expect(liveStep.run).toBe("npx vitest run --no-file-parallelism tests/*Postgres.live.test.ts");
    expect(liveStep.env).toEqual({ CLINIC_POSTGRES_TEST_DATABASE_URL: "${{ env.CLINIC_DATABASE_URL }}" });
    const liveSuites = readdirSync(resolve(process.cwd(), "tests")).filter((name) => name.endsWith("Postgres.live.test.ts"));
    // Required clinic live suites must stay matched by the CI glob; renaming or deleting one fails here.
    for (const required of ["cdlCaseArchiveTransitionPostgres.live.test.ts", "migrationLedgerUpgradePostgres.live.test.ts"]) {
      expect(liveSuites).toContain(required);
    }
    for (const filename of liveSuites) {
      expect(readText(resolve(process.cwd(), "tests", filename))).toContain("process.env.CLINIC_POSTGRES_TEST_DATABASE_URL");
    }
    expect(longTx.run).toBe("node - --local-synthetic < ../scripts/test-case-sync-late-commit.cjs");
    expect(longTx.shell).toBe("bash");
    expect(runtime.run).toBe(
      'node ../scripts/web-sync-ci-runtime-logs.cjs exercise --log "$RUNNER_TEMP/clinic-runtime.log"'
    );
    expect(runtime.env).toEqual({ DATABASE_URL: "${{ env.CLINIC_DATABASE_URL }}" });
  });

  it("tears down only the named container", () => {
    const teardown = clinicSteps().find((step) => step.name === TEARDOWN_STEP)!;
    const start = clinicSteps().find((step) => step.name === "Start disposable clinic PostgreSQL 16")!;
    expect(start.run).toContain('--cidfile "$RUNNER_TEMP/clinic-postgres.cid"');
    expect(teardown.run).toContain('cidfile="$RUNNER_TEMP/clinic-postgres.cid"');
    expect(teardown.run).toContain('docker rm --force --volumes "$(cat "$cidfile")"');
    expect(teardown.run).not.toContain('docker rm --force --volumes "$CLINIC_POSTGRES_CONTAINER"');
    expect(teardown.run).not.toMatch(/prune|docker ps|\$\(docker/u);
  });

  it("derives the ledger count from built migration files instead of hardcoding it", () => {
    const jobText = JSON.stringify(clinicJob());
    expect(jobText).not.toMatch(/ledger_count|= "\d+"|\b42\b/u);
    const ledgerScript = readText(ledgerScriptPath);
    expect(ledgerScript).not.toMatch(/\b42\b/u);
    expect(ledgerScript).toContain('migrationsDir: "dist/db/migrations"');
    expect(ledgerScript).toContain('migrator: "dist/db/migrate.js"');

    const sqlFiles = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql"));
    const expected = ledger.expectedLedgerFromDirectory(migrationsDir);
    expect(expected).toHaveLength(sqlFiles.length);
    expect(expected.map((row: { version: number }) => row.version)).toEqual(sqlFiles.map((_, index) => index + 1));
  });

  it("keeps the CaseProof synthetic-staging gates in place", () => {
    const steps = (readWorkflow().jobs["synthetic-staging"].steps as WorkflowStep[]).map((step) => step.name);
    expect(steps).toContain("Prove migration ledger rerun and mutation guards");
    expect(steps).toContain("Prove settled case pull across a long PostgreSQL transaction");
    expect(steps).toContain("Review synthetic staging logs");
  });

  it("scans for at least every pattern label the CaseProof log review uses", () => {
    const workflow = readText(workflowPath);
    const reviewStart = workflow.indexOf("- name: Review synthetic staging logs");
    const reviewEnd = workflow.indexOf("- name: Tear down isolated CaseProof synthetic staging");
    const review = workflow.slice(reviewStart, reviewEnd);
    const caseProofLabels = [...review.matchAll(/^\s+"([^"]+)": re\.compile\(/gmu)].map((match) => match[1]);
    expect(caseProofLabels.length).toBeGreaterThanOrEqual(13);
    const clinicLabels = runtimeLogs.SENSITIVE_LOG_PATTERNS.map(([label]: [string]) => label);
    for (const label of caseProofLabels) expect(clinicLabels).toContain(label);
  });
});

describe("clinic migration ledger helper", () => {
  const fileA = { filename: "001_alpha.sql", source: "CREATE TABLE a (id int);\n" };
  const fileB = { filename: "002_beta.sql", source: "CREATE TABLE b (id int);\n" };

  it("orders by version and normalizes BOM/CRLF like the migrator", () => {
    const rows = ledger.expectedLedgerFromFiles([fileB, fileA, { filename: "README.md", source: "x" }]);
    expect(rows.map((row: { filename: string }) => row.filename)).toEqual(["001_alpha.sql", "002_beta.sql"]);
    expect(ledger.migrationChecksum("﻿SELECT 1;\r\n")).toBe(ledger.migrationChecksum("SELECT 1;\n"));
    expect(() => ledger.expectedLedgerFromFiles([{ filename: "1_bad.sql", source: "" }])).toThrow(/Invalid migration filename/u);
  });

  it("computes the same checksums the built migrator records", async () => {
    const inserted: unknown[][] = [];
    const client = {
      async query(sql: string, values?: unknown[]) {
        if (sql.includes("columns_valid")) {
          return { rows: [{ columns_valid: true, constraints_valid: true, mutation_trigger_valid: true, truncate_trigger_valid: true }] };
        }
        if (sql.includes("pg_get_indexdef") && sql.includes("AS verified")) {
          return { rows: [{ verified: true }] };
        }
        if (sql.includes("INSERT INTO public.ccm_schema_migrations")) inserted.push(values ?? []);
        return { rows: [] };
      },
      release() {}
    };
    await runMigrations("postgresql://fixture-host/fixture", {
      migrationsDir,
      createPool: () => ({ connect: async () => client, end: async () => {} })
    });
    const expected = ledger.expectedLedgerFromDirectory(migrationsDir);
    expect(inserted).toEqual(
      expected.map((row: { version: number; filename: string; checksum: string }) => [row.version, row.filename, row.checksum])
    );
  });

  it("reports count, order and checksum drift, and accepts an identical rerun", () => {
    const expected = ledger.expectedLedgerFromFiles([fileA, fileB]);
    const pgRows = expected.map((row: { version: number; filename: string; checksum: string }) => ({
      version: String(row.version),
      filename: row.filename,
      checksum_sha256: row.checksum
    }));
    const actual = ledger.normalizeLedgerRows(pgRows);
    expect(ledger.compareLedgerRows(expected, actual)).toEqual([]);
    expect(ledger.compareLedgerRows(expected, actual.slice(0, 1))).toEqual(["ledger: expected 2 rows, found 1"]);
    const drifted = actual.map((row: { checksum: string }, index: number) =>
      index === 1 ? { ...row, checksum: "0".repeat(64) } : row);
    expect(ledger.compareLedgerRows(expected, drifted, "rerun")).toEqual(["rerun: row 2 checksum differs"]);
    expect(ledger.compareLedgerRows([], actual)).toEqual(["ledger: expected ledger is empty"]);
  });

  it("treats a rerun that re-creates receipts with new applied_at values as drift", () => {
    const expected = ledger.expectedLedgerFromFiles([fileA, fileB]);
    const receipts = (appliedAt: string[]) => ledger.normalizeLedgerRows(
      expected.map((row: { version: number; filename: string; checksum: string }, index: number) => ({
        version: String(row.version),
        filename: row.filename,
        checksum_sha256: row.checksum,
        applied_at: appliedAt[index]
      })));
    const first = receipts(["2026-11-26 10:00:00+00", "2026-11-26 10:00:01+00"]);
    const same = receipts(["2026-11-26 10:00:00+00", "2026-11-26 10:00:01+00"]);
    const recreated = receipts(["2026-11-26 10:05:00+00", "2026-11-26 10:00:01+00"]);
    expect(ledger.compareLedgerRows(first, same, "rerun", ledger.RECEIPT_FIELDS)).toEqual([]);
    expect(ledger.compareLedgerRows(first, recreated, "rerun", ledger.RECEIPT_FIELDS)).toEqual(["rerun: row 1 appliedAt differs"]);
    // File-derived comparison ignores applied_at; receipt comparison refuses missing timestamps.
    expect(ledger.compareLedgerRows(expected, recreated)).toEqual([]);
    expect(ledger.compareLedgerRows(expected, first, "rerun", ledger.RECEIPT_FIELDS)).toEqual([
      "rerun: row 1 appliedAt missing",
      "rerun: row 2 appliedAt missing"
    ]);
    const readSql = readText(resolve(process.cwd(), "..", "scripts", "web-sync-ci-migration-ledger.cjs"));
    expect(readSql).toContain("applied_at::text AS applied_at");
  });

  it("requires every ledger mutation to fail with the append-only SQLSTATE", () => {
    expect(ledger.LEDGER_MUTATIONS.map((mutation: { label: string }) => mutation.label)).toEqual(["UPDATE", "DELETE", "TRUNCATE"]);
    expect(ledger.APPEND_ONLY_SQLSTATE).toBe("55000");
    expect(readText(resolve(process.cwd(), "src", "db", "migrate.ts"))).toContain("USING ERRCODE = '55000'");
    expect(ledger.mutationProblem("DELETE", { succeeded: false, code: "55000" })).toBeNull();
    expect(ledger.mutationProblem("DELETE", { succeeded: true })).toMatch(/unexpectedly succeeded/u);
    expect(ledger.mutationProblem("UPDATE", { succeeded: false, code: "42501" })).toMatch(/SQLSTATE 42501, expected 55000/u);
  });
});

describe("clinic runtime log scanner", () => {
  const tempDirs: string[] = [];
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  function tempLog(content: string): string {
    const dir = mkdtempSync(join(tmpdir(), "clinic-ci-log-"));
    tempDirs.push(dir);
    const file = join(dir, "clinic-runtime.log");
    writeFileSync(file, content);
    return file;
  }

  type ExpectedRequest = { method: string; path: string; status: number };
  function requestPairLines(requests: readonly ExpectedRequest[]): string[] {
    return requests.flatMap((request, index) => [
      `{"level":30,"time":${2 * index + 2},"pid":1,"hostname":"runner","reqId":"req-${index + 1}","req":{"method":"${request.method}","url":"${request.path}","host":"127.0.0.1:18788","remoteAddress":"127.0.0.1","remotePort":5},"msg":"incoming request"}`,
      `{"level":30,"time":${2 * index + 3},"pid":1,"hostname":"runner","reqId":"req-${index + 1}","res":{"statusCode":${request.status}},"responseTime":1.2,"msg":"request completed"}`
    ]);
  }
  const expectedRequests = runtimeLogs.EXPECTED_REQUESTS as readonly ExpectedRequest[];
  const listening = '{"level":30,"time":1,"pid":1,"hostname":"runner","msg":"Server listening at http://127.0.0.1:18788"}';
  const cleanLog = [listening, ...requestPairLines(expectedRequests)].join("\n");

  it("passes a clean fictional INFO log", () => {
    expect(runtimeLogs.scanLogText(cleanLog)).toEqual([]);
    expect(runtimeLogs.exercisedLogProblems(cleanLog)).toEqual([]);
    expect(runtimeLogs.scanLogFiles([tempLog(cleanLog)])).toEqual([]);
    expect(runtimeLogs.scannerSelfTestPasses()).toBe(true);
  });

  it("labels each leaking pattern without echoing matched text", () => {
    // Built by concatenation so the repository secret scan does not flag fixtures.
    const segment = "A".repeat(12);
    const leaks: Record<string, string> = {
      "authorization header": '"Author' + 'ization":"redacted"',
      "bearer token": "Bear" + "er fixture",
      "OIDC token field": '"access' + '_token":"x"',
      "JWT-looking value": "ey" + "J" + segment + "." + segment + "." + segment,
      "database URL": "postgres" + "ql://fixture-host/db",
      "claim code": "CPTRIAL-" + "A".repeat(24),
      "synthetic actor identifier": "synthetic-" + "operator-1",
      "dev identity header": '"x-dev-' + 'user":"x"',
      "precondition header": '"if-' + 'match":"1"',
      "workspace identity field": '"workspaceId":"' + "00000000-0000-4000-8000-000000000000" + '"',
      "email-like value": "someone" + "@" + "clinic-ci.invalid",
      "patient identifier field": '"patient' + 'Identifier":"x"',
      "raw record payload": '{"rec' + 'ord": {}}'
    };
    for (const [label, leak] of Object.entries(leaks)) {
      const findings = runtimeLogs.scanLogText(`${cleanLog}\n${leak}`, {});
      expect(findings).toContain(label);
      expect(findings.join(" ")).not.toContain(leak);
    }
  });

  it("flags every exact fixture sentinel and caller-supplied exact value", () => {
    for (const [label, value] of Object.entries(runtimeLogs.FIXTURE_SENTINELS as Record<string, string>)) {
      expect(runtimeLogs.scanLogText(`${cleanLog}\n${value}`)).toContain(label);
    }
    const token = "fixture-" + "f".repeat(30);
    const findings = runtimeLogs.scanLogText(`${cleanLog}\n${token}`, { "API token value": token });
    expect(findings).toEqual(["API token value"]);
    expect(findings.join(" ")).not.toContain(token);
  });

  it("fails closed on missing, empty or unexercised logs", () => {
    const missing = join(tmpdir(), "clinic-ci-log-does-not-exist", "clinic-runtime.log");
    expect(runtimeLogs.scanLogFiles([missing])).toEqual(["missing or empty log: clinic-runtime.log"]);
    expect(runtimeLogs.scanLogFiles([tempLog("")])).toEqual(["missing or empty log: clinic-runtime.log"]);
    expect(runtimeLogs.scanLogFiles([])).toEqual(["no log files given"]);
    expect(runtimeLogs.scanLogFiles([tempLog('{"level":30,"msg":"Server listening"}')])).toEqual([
      "no INFO incoming/completed request log pair"
    ]);
  });

  it("requires a logged request pair for every exercised request, not just health", () => {
    const healthOnly = [listening, ...requestPairLines([{ method: "GET", path: "/health", status: 200 }])].join("\n");
    const healthProblems = runtimeLogs.exercisedLogProblems(healthOnly);
    expect(healthProblems).toHaveLength(expectedRequests.length - 1);
    expect(healthProblems).toContain("no INFO request log pair for POST /v1/sync/cdl-cases/pull -> 200");
    expect(runtimeLogs.scanLogFiles([tempLog(healthOnly)])).toEqual(healthProblems);

    for (const [index, missing] of expectedRequests.entries()) {
      const withoutOne = [listening, ...requestPairLines(expectedRequests.filter((_, other) => other !== index))].join("\n");
      expect(runtimeLogs.exercisedLogProblems(withoutOne)).toEqual([
        `no INFO request log pair for ${missing.method} ${missing.path.replace(runtimeLogs.FIXTURE.caseId, ":id")} -> ${missing.status}`
      ]);
    }

    // An incoming record without its completion (or the wrong status) does not count.
    const lines = requestPairLines(expectedRequests);
    const lastCompletion = expectedRequests.findIndex((request) => request.method === "POST" && request.status === 400) * 2 + 1;
    const unpaired = [listening, ...lines.filter((_, index) => index !== lastCompletion)].join("\n");
    expect(runtimeLogs.exercisedLogProblems(unpaired)).toEqual(["no INFO request log pair for POST /v1/cdl-cases -> 400"]);
    const wrongStatus = cleanLog.replace('"statusCode":400', '"statusCode":500');
    expect(runtimeLogs.exercisedLogProblems(wrongStatus)).toEqual(["no INFO request log pair for POST /v1/cdl-cases -> 400"]);
  });

  it("requires one bounded drill error tied to the HTTP response and release", () => {
    const requestId = "00000000-0000-4000-8000-000000000001";
    const buildCommit = "a".repeat(40);
    const code = "support_failure_drill";
    const record = { level: 50, time: 2, buildCommit, reqId: requestId, failureCode: code,
      component: "support", operation: "failure_drill", msg: code };
    const line = JSON.stringify(record);

    expect(runtimeLogs.drillLogProblems(line, requestId, buildCommit)).toEqual([]);
    for (const text of [
      "", [line, line].join("\n"),
      [line, JSON.stringify({ level: 50, reqId: requestId, failureCode: "framework_error" })].join("\n"),
      JSON.stringify({ ...record, reqId: "00000000-0000-4000-8000-000000000002" }),
      JSON.stringify({ ...record, buildCommit: "b".repeat(40) }),
      JSON.stringify({ ...record, err: "fixture-detail" }),
      JSON.stringify({ ...record, operation: "unexpected" })
    ]) {
      expect(runtimeLogs.drillLogProblems(text, requestId, buildCommit)).toHaveLength(1);
    }
  });

  it("sends a schema-valid fictional case and a schema-invalid one", () => {
    const fixture = runtimeLogs.FIXTURE;
    const valid = runtimeLogs.syntheticCaseEnvelope(syntheticSeedCases[0], fixture.patientIdentifier);
    expect(cdlCaseEnvelopeSchema.safeParse(valid).success).toBe(true);
    expect(valid.record.providerName).toContain(fixture.providerEmail);
    const invalid = runtimeLogs.syntheticCaseEnvelope(syntheticSeedCases[0], fixture.invalidPatientIdentifier);
    expect(cdlCaseEnvelopeSchema.safeParse(invalid).success).toBe(false);
    expect(syntheticSeedCases[0].record.id).not.toBe(fixture.caseId);
  });

  it("starts the built backend in token mode at INFO with fictional values only", () => {
    const source = readText(runtimeLogsScriptPath);
    for (const fragment of [
      'NODE_ENV: "production"',
      'AUTH_MODE: "token"',
      'DEV_AUTH_ENABLED: "false"',
      'LOG_LEVEL: "info"',
      'IPHONE_BIDIRECTIONAL_SYNC_ENABLED: "true"',
      'spawn(process.execPath, ["dist/server.js"]',
      "randomBytes(24)"
    ]) {
      expect(source).toContain(fragment);
    }
    expect(source).not.toMatch(/process\.env\s*,?\s*\.\.\.|\.\.\.process\.env/u);
  });
});
