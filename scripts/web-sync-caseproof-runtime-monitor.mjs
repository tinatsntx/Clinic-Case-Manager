import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import {
  caseProofHostedAdmissionReceiptFailures,
  caseProofHostedPreattestedMissionFailures,
  verifyCaseProofHostedWorkflowAttestation
} from "./caseproof-hosted-admission-receipt.mjs";
import {
  createPinnedCaseProofFetch,
  loadApprovedCaseProofTargets,
  validateApprovedHostedSyntheticTarget
} from "./caseproof-hosted-synthetic-target.mjs";
import { loadEnvFile, mergeSmokeEnv } from "./web-sync-production-smoke.mjs";
import {
  acquireSyntheticOidcToken,
  SYNTHETIC_STAGING_AUDIENCE,
  SYNTHETIC_STAGING_BACKEND_URL,
  SYNTHETIC_STAGING_CLIENT_ID,
  SYNTHETIC_STAGING_LABEL,
  SYNTHETIC_STAGING_WEB_URL,
  validateSyntheticStagingEnv
} from "./web-sync-caseproof-synthetic-staging-smoke.mjs";

const MODES = new Set(["exact_local", "hosted_synthetic"]);
const MAX_JSON_BYTES = 64 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;
const SETUP_TIMEOUT_MS = 10_000;
const INVALID_MONITOR_TOKEN = ["invalid", "caseproof", "monitor", "token"].join("-");
const HOSTED_OIDC_TOKEN_MUTATIONS = Object.freeze(["POST /synthetic-oidc/token"]);
const CHECKS = [
  "web_root",
  "backend_health",
  "authenticated_viewer",
  "runtime_posture",
  "invalid_token_rejection"
];

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function pushFailure(failures, condition, name) {
  if (condition) failures.push({ name });
}

export function isPublicMonitorAddress(address) {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
    if (a === 192 && b === 88 && c === 99) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && c === 100) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  if (family === 6) {
    const normalized = address.toLowerCase();
    return /^[23]/u.test(normalized) && !/^2001:0?db8:/u.test(normalized);
  }
  return false;
}

export async function loadApprovedCaseProofMonitorTargets(path) {
  return loadApprovedCaseProofTargets(path);
}

export function validateCaseProofMonitorEnv(
  inputEnv = process.env,
  modeOverride,
  approvedTargets = { contractVersion: 1, targets: [] }
) {
  const env = { ...inputEnv };
  const mode = trim(modeOverride || env.CASEPROOF_MONITOR_MODE).toLowerCase();
  const failures = [];
  pushFailure(failures, !MODES.has(mode), "CASEPROOF_MONITOR_MODE");

  if (mode === "exact_local") {
    const local = validateSyntheticStagingEnv(env);
    failures.push(...local.failures.map((failure) => ({ name: failure.name })));
    return {
      ok: failures.length === 0,
      failures,
      mode,
      env,
      webUrl: local.webUrl,
      backendUrl: local.backendUrl,
      localOidcPlan: local,
      authToken: undefined
    };
  }

  const environmentLabel = trim(env.CASEPROOF_MONITOR_ENVIRONMENT_LABEL);
  const authToken = trim(env.CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN);
  const syntheticOidcBootstrap =
    trim(env.CASEPROOF_MONITOR_SYNTHETIC_OIDC_BOOTSTRAP).toLowerCase() === "true";
  const hostedApproved = trim(env.CASEPROOF_MONITOR_HOSTED_APPROVED).toLowerCase() === "true";
  const hosted = validateApprovedHostedSyntheticTarget(
    {
      hostedApproved,
      environmentLabel,
      webOrigin: env.CASEPROOF_MONITOR_WEB_URL,
      backendOrigin: env.CASEPROOF_MONITOR_BACKEND_URL
    },
    approvedTargets,
    {
      hostedApproved: "CASEPROOF_MONITOR_HOSTED_APPROVED",
      environmentLabel: "CASEPROOF_MONITOR_ENVIRONMENT_LABEL",
      webOrigin: "CASEPROOF_MONITOR_WEB_URL",
      backendOrigin: "CASEPROOF_MONITOR_BACKEND_URL",
      targetSeparation: "CASEPROOF_MONITOR_TARGET_SEPARATION",
      approvedTargets: "CASEPROOF_MONITOR_APPROVED_TARGETS"
    }
  );
  failures.push(...hosted.failures);
  pushFailure(
    failures,
    !syntheticOidcBootstrap && !authToken,
    "CASEPROOF_MONITOR_OIDC_ACCESS_TOKEN"
  );
  pushFailure(
    failures,
    syntheticOidcBootstrap && Boolean(authToken),
    "CASEPROOF_MONITOR_AUTH_SOURCE"
  );
  if (syntheticOidcBootstrap) {
    pushFailure(
      failures,
      trim(env.CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED).toLowerCase() !== "true",
      "CASEPROOF_HOSTED_SYNTHETIC_ACCEPTANCE_APPROVED"
    );
    failures.push(
      ...caseProofHostedAdmissionReceiptFailures(env).map((name) => ({ name }))
    );
  }

  let hostedOidcPlan;
  if (syntheticOidcBootstrap) {
    hostedOidcPlan = validateSyntheticStagingEnv(
      {
        CASEPROOF_SYNTHETIC_STAGING_PROFILE: "hosted_synthetic",
        CASEPROOF_SYNTHETIC_STAGING_HOSTED_APPROVED: hostedApproved ? "true" : "false",
        CASEPROOF_SYNTHETIC_STAGING_LABEL: environmentLabel,
        SMOKE_WEB_URL: hosted.webUrl?.origin,
        SMOKE_BACKEND_URL: hosted.backendUrl?.origin,
        SMOKE_OIDC_ISSUER: hosted.backendUrl
          ? `${hosted.backendUrl.origin}/synthetic-oidc`
          : "",
        SMOKE_OIDC_CLIENT_ID: SYNTHETIC_STAGING_CLIENT_ID,
        SMOKE_OIDC_AUDIENCE: SYNTHETIC_STAGING_AUDIENCE
      },
      approvedTargets
    );
    failures.push(...hostedOidcPlan.failures.map((failure) => ({ name: failure.name })));
  }

  return {
    ok: failures.length === 0,
    failures,
    mode,
    env,
    webUrl: hosted.webUrl,
    backendUrl: hosted.backendUrl,
    localOidcPlan: undefined,
    hostedOidcPlan,
    syntheticOidcBootstrap,
    authToken
  };
}

export function buildCaseProofMonitorPlan(inputEnv = process.env, modeOverride, approvedTargets) {
  const validation = validateCaseProofMonitorEnv(inputEnv, modeOverride, approvedTargets);
  return { ...validation, checks: [...CHECKS] };
}

export function createCancellableDnsLookup(hostname) {
  let rejectLookup;
  let settled = false;
  const worker = new Worker(
    `
      const { parentPort, workerData } = require("node:worker_threads");
      require("node:dns").promises.lookup(workerData.hostname, { all: true, verbatim: true })
        .then((records) => parentPort.postMessage({ records }))
        .catch(() => parentPort.postMessage({ error: true }));
    `,
    { eval: true, workerData: { hostname } }
  );
  const promise = new Promise((resolveLookup, reject) => {
    rejectLookup = reject;
    worker.once("message", (message) => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      if (message?.error) reject(new Error("dns_lookup_failed"));
      else resolveLookup(message.records);
    });
    worker.once("error", () => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      reject(new Error("dns_lookup_failed"));
    });
    worker.once("exit", (code) => {
      if (settled || code === 0) return;
      settled = true;
      reject(new Error("dns_lookup_failed"));
    });
  });
  return {
    promise,
    cancel() {
      if (settled) return;
      settled = true;
      void worker.terminate();
      rejectLookup(new Error("dns_lookup_cancelled"));
    }
  };
}

function normalizeLookupHandle(result) {
  if (result?.promise && typeof result.cancel === "function") return result;
  return { promise: Promise.resolve(result), cancel: () => undefined };
}

async function withSetupTimeout(startOperation, timeoutMs = SETUP_TIMEOUT_MS) {
  const handle = normalizeLookupHandle(startOperation());
  let timer;
  try {
    return await Promise.race([
      handle.promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          handle.cancel();
          reject(new Error("monitor_setup_timeout"));
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function responseHeaders(rawHeaders) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(rawHeaders)) {
    if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
    else if (value !== undefined) headers.set(name, value);
  }
  return headers;
}

export async function createPinnedHostedFetch(
  plan,
  lookupImpl = createCancellableDnsLookup,
  httpsRequestImpl = httpsRequest,
  setupTimeoutMs = SETUP_TIMEOUT_MS
) {
  if (!plan.ok || plan.mode !== "hosted_synthetic") throw new Error("unsafe_hosted_plan");
  const allowedOrigins = new Set([plan.webUrl.origin, plan.backendUrl.origin]);
  const pinned = new Map();
  for (const url of [plan.webUrl, plan.backendUrl]) {
    const records = await withSetupTimeout(
      () => lookupImpl(url.hostname, { all: true, verbatim: true }),
      setupTimeoutMs
    );
    if (!records.length || records.some((record) => !isPublicMonitorAddress(record.address))) {
      throw new Error("unsafe_hosted_address");
    }
    pinned.set(url.hostname, records[0]);
  }

  return async (input, init = {}) => {
    const url = new URL(String(input));
    const method = trim(init.method || "GET").toUpperCase();
    const target = pinned.get(url.hostname);
    if (
      method !== "GET" ||
      url.protocol !== "https:" ||
      !allowedOrigins.has(url.origin) ||
      !target ||
      init.body
    ) {
      throw new Error("unsafe_monitor_request");
    }
    return new Promise((resolveRequest, rejectRequest) => {
      const request = httpsRequestImpl(
        {
          protocol: "https:",
          hostname: url.hostname,
          port: url.port || 443,
          path: `${url.pathname}${url.search}`,
          method,
          headers: Object.fromEntries(new Headers(init.headers).entries()),
          servername: url.hostname,
          rejectUnauthorized: true,
          signal: init.signal,
          lookup: (_hostname, _options, callback) => {
            callback(null, target.address, target.family);
          }
        },
        (response) => {
          resolveRequest(
            new Response(Readable.toWeb(response), {
              status: response.statusCode,
              statusText: response.statusMessage,
              headers: responseHeaders(response.headers)
            })
          );
        }
      );
      request.once("error", rejectRequest);
      request.end();
    });
  };
}

export function createExactLocalOidcFetch(plan, fetchImpl = globalThis.fetch) {
  if (!plan.ok || plan.mode !== "exact_local") throw new Error("unsafe_exact_local_plan");
  const issuer = new URL(plan.localOidcPlan.issuer);
  const basePath = issuer.pathname.replace(/\/$/u, "");
  const allowed = new Map([
    [`${basePath}/.well-known/openid-configuration`, "GET"],
    [`${basePath}/authorize/complete`, "GET"],
    [`${basePath}/token`, "POST"]
  ]);

  return async (input, init = {}) => {
    const url = new URL(String(input));
    const method = trim(init.method || "GET").toUpperCase();
    const expectedMethod = allowed.get(url.pathname);
    const tokenRequest = url.pathname === `${basePath}/token`;
    if (
      url.origin !== issuer.origin ||
      url.hash ||
      !expectedMethod ||
      method !== expectedMethod ||
      (url.search && url.pathname !== `${basePath}/authorize/complete`) ||
      (Boolean(init.body) !== tokenRequest)
    ) {
      throw new Error("unsafe_exact_local_oidc_request");
    }
    const response = await fetchImpl(url, {
      ...init,
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const body = await readBoundedBytes(response);
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers
    });
  };
}

export function createHostedSyntheticMonitorFetch(plan, pinnedFetch) {
  if (!plan.ok || plan.mode !== "hosted_synthetic" || !plan.syntheticOidcBootstrap) {
    throw new Error("unsafe_hosted_monitor_bootstrap");
  }
  const webOrigin = plan.webUrl.origin;
  const backendOrigin = plan.backendUrl.origin;
  const allowed = new Map([
    [`GET ${webOrigin}/`, false],
    [`GET ${backendOrigin}/health`, false],
    [`GET ${backendOrigin}/v1/me`, false],
    [`GET ${backendOrigin}/v1/internal/caseproof/runtime-posture`, false],
    [`GET ${backendOrigin}/synthetic-oidc/.well-known/openid-configuration`, false],
    [`GET ${backendOrigin}/synthetic-oidc/authorize/complete`, true],
    [`POST ${backendOrigin}/synthetic-oidc/token`, false]
  ]);

  return async (input, init = {}) => {
    const url = new URL(String(input));
    const method = trim(init.method || "GET").toUpperCase();
    const queryAllowed = allowed.get(`${method} ${url.origin}${url.pathname}`);
    if (
      queryAllowed === undefined ||
      url.username ||
      url.password ||
      url.hash ||
      (url.search && !queryAllowed)
    ) {
      throw new Error("unsafe_hosted_monitor_request");
    }
    return pinnedFetch(url, { ...init, method });
  };
}

function endpoint(baseUrl, path = "") {
  const url = new URL(baseUrl.toString());
  url.pathname = path || "/";
  url.search = "";
  url.hash = "";
  return url;
}

function requestInit(token) {
  return {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  };
}

async function readBoundedBytes(response) {
  if (!response.body) return undefined;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  let complete = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        complete = true;
        break;
      }
      total += value.byteLength;
      if (total > MAX_JSON_BYTES) throw new Error("response_too_large");
      chunks.push(value);
    }
  } finally {
    if (!complete) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function readBoundedJson(response) {
  const bytes = await readBoundedBytes(response);
  if (!bytes) return undefined;
  const text = new TextDecoder().decode(bytes);
  return text ? JSON.parse(text) : undefined;
}

async function cancelResponseBody(response) {
  await response.body?.cancel().catch(() => undefined);
}

async function inspectResponse(response, inspect) {
  try {
    return await inspect(response);
  } finally {
    await cancelResponseBody(response);
  }
}

function requireStatus(response, expected) {
  if (response.status !== expected) throw new Error("unexpected_status");
}

function assertRuntimePosture(posture) {
  const safe =
    posture?.contractVersion === 1 &&
    posture?.environment === "synthetic_staging" &&
    posture?.dataBoundary === "synthetic_only" &&
    posture?.auth?.mode === "oidc" &&
    posture?.auth?.mfa === "verified" &&
    posture?.gates?.accountsEnabled === true &&
    posture?.gates?.labDirectoryEnabled === true &&
    posture?.gates?.externalExchangeEnabled === false &&
    posture?.gates?.syntheticTrialWorkspaceEnabled === true &&
    posture?.gates?.syntheticCaseSummariesEnabled === true &&
    posture?.gates?.syntheticTrialReviewProgressEnabled === true &&
    posture?.gates?.productionEnabled === false &&
    posture?.actions?.workspaceResetAvailable === true &&
    posture?.actions?.sendingAvailable === false &&
    posture?.actions?.uploadsAvailable === false &&
    posture?.actions?.aiAvailable === false;
  if (!safe) throw new Error("runtime_posture_drift");
}

async function resolveViewerToken(plan, fetchImpl) {
  if (plan.mode === "hosted_synthetic") {
    if (!plan.syntheticOidcBootstrap) return plan.authToken;
    return acquireSyntheticOidcToken(plan.hostedOidcPlan, "viewer", fetchImpl);
  }
  return acquireSyntheticOidcToken(
    plan.localOidcPlan,
    "viewer",
    createExactLocalOidcFetch(plan, fetchImpl)
  );
}

export async function runCaseProofMonitorPlan(plan, fetchImpl = globalThis.fetch) {
  if (!plan.ok) {
    return {
      ok: false,
      decision: "KILL",
      checks: [],
      killReasons: ["target_validation_failed"]
    };
  }

  const checks = [];
  const killReasons = [];
  let viewerToken;

  async function check(name, killReason, fn) {
    try {
      await fn();
      checks.push({ name, status: "PASS" });
      return true;
    } catch {
      checks.push({ name, status: "FAIL" });
      if (!killReasons.includes(killReason)) killReasons.push(killReason);
      return false;
    }
  }

  await check("web_root", "web_unavailable", async () => {
    const response = await fetchImpl(endpoint(plan.webUrl), {
      ...requestInit(),
      headers: { Accept: "text/html,application/xhtml+xml" }
    });
    await inspectResponse(response, async () => {
      requireStatus(response, 200);
      if (!String(response.headers.get("content-type") ?? "").toLowerCase().includes("text/html")) {
        throw new Error("unexpected_content_type");
      }
    });
  });

  await check("backend_health", "backend_unhealthy", async () => {
    const response = await fetchImpl(endpoint(plan.backendUrl, "/health"), requestInit());
    await inspectResponse(response, async () => {
      requireStatus(response, 200);
      const json = await readBoundedJson(response);
      if (json?.ok !== true) throw new Error("health_not_ok");
    });
  });

  const authenticated = await check("authenticated_viewer", "authentication_failed", async () => {
    viewerToken = await resolveViewerToken(plan, fetchImpl);
    if (!viewerToken) throw new Error("missing_viewer_token");
    const response = await fetchImpl(endpoint(plan.backendUrl, "/v1/me"), requestInit(viewerToken));
    await inspectResponse(response, async () => {
      requireStatus(response, 200);
      const json = await readBoundedJson(response);
      if (json?.authMode !== "oidc" || json?.role !== "viewer") throw new Error("viewer_posture_drift");
    });
  });

  if (authenticated) {
    await check("runtime_posture", "runtime_posture_drift", async () => {
      const response = await fetchImpl(
        endpoint(plan.backendUrl, "/v1/internal/caseproof/runtime-posture"),
        requestInit(viewerToken)
      );
      await inspectResponse(response, async () => {
        requireStatus(response, 200);
        assertRuntimePosture(await readBoundedJson(response));
      });
    });
  } else {
    checks.push({ name: "runtime_posture", status: "SKIP" });
  }

  await check("invalid_token_rejection", "invalid_token_accepted", async () => {
    const response = await fetchImpl(
      endpoint(plan.backendUrl, "/v1/me"),
      requestInit(INVALID_MONITOR_TOKEN)
    );
    await inspectResponse(response, async () => requireStatus(response, 401));
  });

  return {
    ok: killReasons.length === 0,
    decision: killReasons.length === 0 ? "CONTINUE" : "KILL",
    checks,
    killReasons
  };
}

export function formatCaseProofMonitorPlan(plan) {
  const lines = [
    plan.ok
      ? "PASS: CaseProof runtime monitor target validation passed."
      : "KILL: CaseProof runtime monitor target validation failed.",
    `- profile: ${MODES.has(plan.mode) ? plan.mode : "invalid"}`,
    "- application checks: GET only",
    ...(plan.mode === "exact_local"
      ? ["- authentication bootstrap: isolated synthetic OIDC PKCE exchange"]
      : plan.syntheticOidcBootstrap
        ? ["- authentication bootstrap: short-lived synthetic OIDC PKCE exchange"]
        : []),
    ...plan.checks.map((check) => `- check: ${check}`)
  ];
  if (!plan.ok) {
    lines.push(...plan.failures.map((failure) => `- invalid setting: ${failure.name}`));
  }
  return `${lines.join("\n")}\n`;
}

export function formatCaseProofMonitorResult(result) {
  const lines = [
    result.ok ? "PASS: CaseProof runtime monitor passed." : "KILL: CaseProof runtime monitor failed.",
    ...result.checks.map((check) => `- ${check.name}: ${check.status}`),
    `- decision: ${result.decision}`,
    ...result.killReasons.map((reason) => `- kill reason: ${reason}`)
  ];
  return `${lines.join("\n")}\n`;
}

function parseArgs(argv) {
  const args = { exactLocal: false, envFile: undefined, planOnly: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--exact-local") args.exactLocal = true;
    else if (value === "--env-file") {
      args.envFile = argv[index + 1];
      index += 1;
    } else if (value === "--plan-only") args.planOnly = true;
    else if (value === "--help" || value === "-h") args.help = true;
    else throw new Error("invalid_arguments");
  }
  if (args.exactLocal && args.envFile) throw new Error("conflicting_target_profiles");
  return args;
}

function usage() {
  return [
    "Usage:",
    "  node scripts/web-sync-caseproof-runtime-monitor.mjs --exact-local [--plan-only]",
    "  node scripts/web-sync-caseproof-runtime-monitor.mjs --env-file <untracked-path> [--plan-only]"
  ].join("\n");
}

export async function main(
  argv = process.argv.slice(2),
  baseEnv = process.env,
  fetchImpl = globalThis.fetch,
  approvedTargetsOverride,
  options = {}
) {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }
  const fileEnv = args.envFile ? loadEnvFile(args.envFile) : {};
  const env = args.envFile ? mergeSmokeEnv(baseEnv, fileEnv) : { ...baseEnv };
  let approvedTargets = approvedTargetsOverride;
  if (!approvedTargets) {
    try {
      approvedTargets = await loadApprovedCaseProofMonitorTargets();
    } catch {
      approvedTargets = { contractVersion: 0, targets: [] };
    }
  }
  const plan = buildCaseProofMonitorPlan(
    env,
    args.exactLocal ? "exact_local" : undefined,
    approvedTargets
  );
  if (!plan.ok || args.planOnly) {
    process.stdout.write(formatCaseProofMonitorPlan(plan));
    return plan.ok ? 0 : 2;
  }
  if (plan.mode === "hosted_synthetic" && plan.syntheticOidcBootstrap) {
    const attestation = options.verifyWorkflowAttestation
      ? await options.verifyWorkflowAttestation(env)
      : env.CASEPROOF_HOSTED_WORKFLOW_PREATTESTED
        ? { ok: caseProofHostedPreattestedMissionFailures(env).length === 0 }
        : await verifyCaseProofHostedWorkflowAttestation(env);
    if (!attestation?.ok) {
      process.stdout.write(formatCaseProofMonitorPlan({
        ...plan,
        ok: false,
        failures: [{ name: "CASEPROOF_HOSTED_WORKFLOW_ATTESTATION" }]
      }));
      return 2;
    }
  }
  let monitorFetch = fetchImpl;
  if (plan.mode === "hosted_synthetic" && fetchImpl === globalThis.fetch) {
    try {
      if (plan.syntheticOidcBootstrap) {
        const pinnedFetch = await createPinnedCaseProofFetch(plan.hostedOidcPlan, {
          allowedMutations: HOSTED_OIDC_TOKEN_MUTATIONS
        });
        monitorFetch = createHostedSyntheticMonitorFetch(plan, pinnedFetch);
      } else {
        monitorFetch = await createPinnedHostedFetch(plan);
      }
    } catch {
      process.stdout.write(
        formatCaseProofMonitorPlan({
          ...plan,
          ok: false,
          failures: [{ name: "CASEPROOF_MONITOR_RESOLVED_TARGETS" }]
        })
      );
      return 2;
    }
  }
  process.stdout.write(formatCaseProofMonitorPlan(plan));
  const result = await runCaseProofMonitorPlan(plan, monitorFetch);
  process.stdout.write(formatCaseProofMonitorResult(result));
  return result.ok ? 0 : 1;
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  try {
    process.exitCode = await main();
  } catch {
    process.stderr.write("KILL: CaseProof runtime monitor could not start.\n");
    process.exitCode = 2;
  }
}
