import { readFile } from "node:fs/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

function defaultApprovedTargetsPath() {
  try {
    return fileURLToPath(
      new URL("../deploy/caseproof-runtime-monitor-approved-targets.json", import.meta.url)
    );
  } catch {
    return resolve(process.cwd(), "..", "deploy", "caseproof-runtime-monitor-approved-targets.json");
  }
}

export const CASEPROOF_HOSTED_TARGETS_PATH = defaultApprovedTargetsPath();

const PRODUCTION_LIKE = /(?:^|[-.])(prod|production)(?:[-.]|$)|cliniccasemanager\.app/iu;
const DEFAULT_SETUP_TIMEOUT_MS = 10_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_REQUEST_BYTES = 128 * 1024;
const DEFAULT_MAX_RESPONSE_BYTES = 1024 * 1024;
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const UUID_PATH_SEGMENT = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FORBIDDEN_REQUEST_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "transfer-encoding",
  "upgrade"
]);

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function failureName(names, key, fallback) {
  return trim(names?.[key]) || fallback;
}

function parseBaseOrigin(raw) {
  try {
    const url = new URL(trim(raw));
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.pathname !== "" && url.pathname !== "/")
    ) {
      return undefined;
    }
    return url;
  } catch {
    return undefined;
  }
}

function isPrivateOrLoopbackHost(hostname) {
  const host = trim(hostname).toLowerCase().replace(/^\[|\]$/gu, "");
  if (["localhost", "::1"].includes(host) || host.endsWith(".localhost") || host.endsWith(".local")) {
    return true;
  }
  if (/^127\./u.test(host) || /^10\./u.test(host) || /^192\.168\./u.test(host) || /^169\.254\./u.test(host)) {
    return true;
  }
  const match = host.match(/^172\.(\d{1,3})\./u);
  return Boolean(match && Number(match[1]) >= 16 && Number(match[1]) <= 31);
}

export function isPublicCaseProofAddress(address) {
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

export function isSyntheticStagingName(value) {
  const normalized = trim(value).toLowerCase();
  const labels = normalized.split(/[.-]/u).filter(Boolean);
  return labels.includes("synthetic") && labels.includes("staging") && !PRODUCTION_LIKE.test(normalized);
}

function hostedOriginIsSafe(url) {
  if (!url || url.protocol !== "https:" || !isSyntheticStagingName(url.hostname)) return false;
  if (isPrivateOrLoopbackHost(url.hostname)) return false;
  return !isIP(url.hostname) || isPublicCaseProofAddress(url.hostname);
}

function approvedTargetMatches(approvedTargets, environmentLabel, webUrl, backendUrl) {
  if (approvedTargets?.contractVersion !== 1 || !Array.isArray(approvedTargets.targets)) return false;
  const matches = approvedTargets.targets.filter(
    (target) =>
      target &&
      Object.keys(target).length === 3 &&
      target.environmentLabel === environmentLabel &&
      target.webOrigin === webUrl?.origin &&
      target.backendOrigin === backendUrl?.origin
  );
  return matches.length === 1;
}

export function validateApprovedHostedSyntheticTarget(
  input,
  approvedTargets = { contractVersion: 1, targets: [] },
  names = {}
) {
  const failures = [];
  const environmentLabel = trim(input?.environmentLabel);
  const webUrl = parseBaseOrigin(input?.webOrigin);
  const backendUrl = parseBaseOrigin(input?.backendOrigin);
  const addFailure = (condition, key, fallback) => {
    if (condition) failures.push({ name: failureName(names, key, fallback) });
  };

  addFailure(input?.hostedApproved !== true, "hostedApproved", "HOSTED_APPROVED");
  addFailure(!isSyntheticStagingName(environmentLabel), "environmentLabel", "ENVIRONMENT_LABEL");
  addFailure(!hostedOriginIsSafe(webUrl), "webOrigin", "WEB_ORIGIN");
  addFailure(!hostedOriginIsSafe(backendUrl), "backendOrigin", "BACKEND_ORIGIN");
  addFailure(
    Boolean(webUrl && backendUrl && webUrl.hostname === backendUrl.hostname),
    "targetSeparation",
    "TARGET_SEPARATION"
  );
  addFailure(
    !approvedTargetMatches(approvedTargets, environmentLabel, webUrl, backendUrl),
    "approvedTargets",
    "APPROVED_TARGETS"
  );

  return {
    ok: failures.length === 0,
    failures,
    environmentLabel,
    webUrl,
    backendUrl,
    mode: "hosted_synthetic"
  };
}

export async function loadApprovedCaseProofTargets(path = CASEPROOF_HOSTED_TARGETS_PATH) {
  return JSON.parse(await readFile(path, "utf8"));
}

export function createCancellableCaseProofDnsLookup(hostname) {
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
  const promise = new Promise((resolve, reject) => {
    rejectLookup = reject;
    worker.once("message", (message) => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      if (message?.error) reject(new Error("dns_lookup_failed"));
      else resolve(message.records);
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

async function withSetupTimeout(startOperation, timeoutMs) {
  const handle = normalizeLookupHandle(startOperation());
  let timer;
  try {
    return await Promise.race([
      handle.promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          handle.cancel();
          reject(new Error("hosted_target_setup_timeout"));
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function resolvePinnedCaseProofTargets(
  plan,
  lookupImpl = createCancellableCaseProofDnsLookup,
  setupTimeoutMs = DEFAULT_SETUP_TIMEOUT_MS
) {
  if (!plan?.ok || plan.mode !== "hosted_synthetic" || !plan.webUrl || !plan.backendUrl) {
    throw new Error("unsafe_hosted_plan");
  }
  const pinned = new Map();
  for (const url of [plan.webUrl, plan.backendUrl]) {
    const records = await withSetupTimeout(
      () => lookupImpl(url.hostname, { all: true, verbatim: true }),
      setupTimeoutMs
    );
    if (!Array.isArray(records) || !records.length || records.some((record) => !isPublicCaseProofAddress(record.address))) {
      throw new Error("unsafe_hosted_address");
    }
    const selected = records.find((record) => record.family === 4) ?? records[0];
    pinned.set(url.hostname, selected);
  }
  return pinned;
}

function responseHeaders(rawHeaders) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(rawHeaders)) {
    if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
    else if (value !== undefined) headers.set(name, value);
  }
  return headers;
}

async function requestBodyBytes(body, maxBytes) {
  if (body === undefined || body === null) return undefined;
  let bytes;
  if (typeof body === "string" || body instanceof URLSearchParams) {
    bytes = Buffer.from(String(body));
  } else if (body instanceof ArrayBuffer) {
    bytes = Buffer.from(body);
  } else if (ArrayBuffer.isView(body)) {
    bytes = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  } else if (typeof Blob !== "undefined" && body instanceof Blob) {
    bytes = Buffer.from(await body.arrayBuffer());
  } else {
    throw new Error("unsupported_hosted_request_body");
  }
  if (bytes.byteLength > maxBytes) throw new Error("hosted_request_too_large");
  return bytes;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function compileMutationAllowlist(entries) {
  if (!Array.isArray(entries)) throw new Error("invalid_hosted_mutation_allowlist");
  return entries.map((entry) => {
    const match = trim(entry).match(/^([A-Z]+) (\/[A-Za-z0-9_./:-]+)$/u);
    if (!match || !MUTATING_METHODS.has(match[1])) {
      throw new Error("invalid_hosted_mutation_allowlist");
    }
    const segments = match[2].split("/").map((segment) => {
      if (segment === ":uuid") return UUID_PATH_SEGMENT;
      if (segment.includes(":")) throw new Error("invalid_hosted_mutation_allowlist");
      return escapeRegExp(segment);
    });
    return { method: match[1], pathname: new RegExp(`^${segments.join("/")}$`, "iu") };
  });
}

function mutationIsAllowed(allowlist, method, url) {
  return (
    url.search === "" &&
    allowlist.some((entry) => entry.method === method && entry.pathname.test(url.pathname))
  );
}

function guardedRequestHeaders(inputHeaders, body) {
  const headers = new Headers(inputHeaders);
  for (const name of headers.keys()) {
    if (FORBIDDEN_REQUEST_HEADERS.has(name.toLowerCase())) {
      throw new Error("unsafe_hosted_request_header");
    }
  }
  if (body) headers.set("content-length", String(body.byteLength));
  return Object.fromEntries(headers.entries());
}

export async function createPinnedCaseProofFetch(
  plan,
  {
    allowedMutations = [],
    lookupImpl = createCancellableCaseProofDnsLookup,
    httpsRequestImpl = httpsRequest,
    setupTimeoutMs = DEFAULT_SETUP_TIMEOUT_MS,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    maxRequestBytes = DEFAULT_MAX_REQUEST_BYTES,
    maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES
  } = {}
) {
  const pinned = await resolvePinnedCaseProofTargets(plan, lookupImpl, setupTimeoutMs);
  const allowedOrigins = new Set([plan.webUrl.origin, plan.backendUrl.origin]);
  const mutationAllowlist = compileMutationAllowlist(allowedMutations);

  return async (input, init = {}) => {
    const url = new URL(String(input));
    const method = trim(init.method || "GET").toUpperCase();
    const target = pinned.get(url.hostname);
    const body = await requestBodyBytes(init.body, maxRequestBytes);
    const isWebRequest = url.origin === plan.webUrl.origin;
    const allowedMethod =
      method === "GET" ||
      method === "HEAD" ||
      (MUTATING_METHODS.has(method) && mutationIsAllowed(mutationAllowlist, method, url));
    if (
      url.username ||
      url.password ||
      url.hash ||
      !allowedOrigins.has(url.origin) ||
      !target ||
      !allowedMethod ||
      (isWebRequest && (method !== "GET" || body)) ||
      (Boolean(body) && !MUTATING_METHODS.has(method))
    ) {
      throw new Error("unsafe_hosted_request");
    }
    const requestHeaders = guardedRequestHeaders(init.headers, body);

    return new Promise((resolve, reject) => {
      let responseStream;
      let settled = false;
      let deadline;
      const finish = () => {
        if (deadline) clearTimeout(deadline);
      };
      const fail = (error) => {
        finish();
        if (!settled) reject(error);
        else responseStream?.destroy?.(error);
      };
      const request = httpsRequestImpl(
        {
          protocol: "https:",
          hostname: url.hostname,
          port: url.port || 443,
          path: `${url.pathname}${url.search}`,
          method,
          headers: requestHeaders,
          servername: url.hostname,
          rejectUnauthorized: true,
          signal: init.signal,
          lookup: (_hostname, _options, callback) => callback(null, target.address, target.family)
        },
        (response) => {
          responseStream = response;
          const bodyForbidden = method === "HEAD" || [204, 205, 304].includes(response.statusCode);
          let responseBody = null;
          if (bodyForbidden) {
            response.resume?.();
            response.once?.("end", finish);
            response.once?.("close", finish);
          } else {
            let receivedBytes = 0;
            const limiter = new Transform({
              transform(chunk, _encoding, callback) {
                receivedBytes += chunk.byteLength;
                callback(
                  receivedBytes > maxResponseBytes ? new Error("hosted_response_too_large") : null,
                  chunk
                );
              }
            });
            response.once?.("error", (error) => limiter.destroy(error));
            limiter.once("error", () => response.destroy?.());
            limiter.once("end", finish);
            limiter.once("close", finish);
            response.pipe(limiter);
            responseBody = Readable.toWeb(limiter);
          }
          settled = true;
          resolve(
            new Response(responseBody, {
              status: response.statusCode,
              statusText: response.statusMessage,
              headers: responseHeaders(response.headers)
            })
          );
        }
      );
      deadline = setTimeout(
        () => request.destroy(new Error("hosted_request_timeout")),
        requestTimeoutMs
      );
      request.once("error", fail);
      request.setTimeout?.(requestTimeoutMs, () => request.destroy(new Error("hosted_request_timeout")));
      if (body) request.write(body);
      request.end();
    });
  };
}

export async function buildPinnedChromiumHostResolverRules(plan, options = {}) {
  const pinned = await resolvePinnedCaseProofTargets(
    plan,
    options.lookupImpl ?? createCancellableCaseProofDnsLookup,
    options.setupTimeoutMs ?? DEFAULT_SETUP_TIMEOUT_MS
  );
  const rules = [];
  for (const [hostname, record] of pinned) {
    if (record.family !== 4) throw new Error("browser_target_requires_public_ipv4");
    rules.push(`MAP ${hostname} ${record.address}`);
  }
  return rules.join(", ");
}
