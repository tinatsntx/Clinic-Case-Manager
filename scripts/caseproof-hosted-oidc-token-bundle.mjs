import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync
} from "node:fs";
import { isAbsolute } from "node:path";

export const CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV =
  "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH";
export const CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON_ENV =
  "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON";
export const CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MINIMUM_REMAINING_MS = 15 * 60 * 1000;
export const CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MAXIMUM_REMAINING_MS = 2 * 60 * 60 * 1000;

const TOKEN_KEYS = Object.freeze([
  "viewer",
  "ownerOperator",
  "participantOperator",
  "admin"
]);
const MAX_BUNDLE_BYTES = 64 * 1024;
const TOKEN_PATTERN = /^[\x21-\x7e]{20,16384}$/u;

function trim(value) {
  return typeof value === "string" ? value.trim() : "";
}

function exactKeys(value, keys) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === [...keys].sort().join(",")
  );
}

function tokenExpiryMs(token) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) return Number.NaN;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return Number.isSafeInteger(claims?.exp) ? claims.exp * 1000 : Number.NaN;
  } catch {
    return Number.NaN;
  }
}

export function parseHostedOidcTokenBundle(raw, options = {}) {
  const failures = [];
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON"] };
  }

  if (!exactKeys(value, ["contractVersion", "expiresAt", "tokens"])) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_SHAPE");
  }
  if (value?.contractVersion !== 1) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_VERSION");
  }
  const expiresAt = trim(value?.expiresAt);
  const expiresAtMs = Date.parse(expiresAt);
  const nowMs = options.nowMs ?? Date.now();
  if (
    !expiresAt ||
    !Number.isFinite(expiresAtMs) ||
    new Date(expiresAtMs).toISOString() !== expiresAt ||
    expiresAtMs < nowMs + CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MINIMUM_REMAINING_MS ||
    expiresAtMs > nowMs + CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MAXIMUM_REMAINING_MS
  ) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_EXPIRY");
  }
  if (!exactKeys(value?.tokens, TOKEN_KEYS)) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_TOKEN_SHAPE");
  }
  const tokens = {};
  for (const key of TOKEN_KEYS) {
    const token = trim(value?.tokens?.[key]);
    if (!TOKEN_PATTERN.test(token)) {
      failures.push(`CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_${key.toUpperCase()}_TOKEN`);
    } else {
      const tokenExpiresAtMs = tokenExpiryMs(token);
      if (
        !Number.isFinite(tokenExpiresAtMs) ||
        tokenExpiresAtMs < nowMs + CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MINIMUM_REMAINING_MS ||
        tokenExpiresAtMs > nowMs + CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MAXIMUM_REMAINING_MS ||
        !Number.isFinite(expiresAtMs) ||
        expiresAtMs > tokenExpiresAtMs
      ) {
        failures.push(`CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_${key.toUpperCase()}_EXPIRY`);
      }
    }
    tokens[key] = token;
  }
  if (new Set(Object.values(tokens).filter(Boolean)).size !== TOKEN_KEYS.length) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_DISTINCT_TOKENS");
  }

  return {
    ok: failures.length === 0,
    failures: [...new Set(failures)].sort(),
    expiresAt,
    expiresAtMs,
    tokens
  };
}

function validateBundleMetadata(metadata, platform, expectedUid) {
  const failures = [];
  if (!metadata.isFile() || metadata.isSymbolicLink?.()) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_REGULAR_FILE");
  }
  if (!Number.isSafeInteger(metadata.size) || metadata.size <= 0 || metadata.size > MAX_BUNDLE_BYTES) {
    failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_SIZE");
  }
  if (platform === "linux") {
    if (expectedUid === undefined || metadata.uid !== expectedUid) {
      failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_OWNER");
    }
    if ((metadata.mode & 0o777) !== 0o600) {
      failures.push("CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MODE");
    }
  }
  return failures;
}

function sameFile(left, right) {
  return (
    Number.isSafeInteger(left.dev) &&
    Number.isSafeInteger(left.ino) &&
    Number.isSafeInteger(right.dev) &&
    Number.isSafeInteger(right.ino)
  )
    ? left.dev === right.dev && left.ino === right.ino
    : true;
}

export function loadHostedOidcTokenBundle(inputEnv = process.env, options = {}) {
  const bundlePath = trim(inputEnv[CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV]);
  if (!bundlePath || !isAbsolute(bundlePath)) {
    return { ok: false, failures: [CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV] };
  }
  const lstat = options.lstat ?? lstatSync;
  let metadata;
  try {
    metadata = lstat(bundlePath);
  } catch {
    return { ok: false, failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_FILE"] };
  }
  const platform = options.platform ?? process.platform;
  const expectedUid = options.uid ?? (typeof process.getuid === "function" ? process.getuid() : undefined);
  const failures = validateBundleMetadata(metadata, platform, expectedUid);
  if (failures.length) return { ok: false, failures: [...new Set(failures)].sort() };

  const injectedRead = options.readFile;
  let raw;
  let descriptor;
  try {
    if (injectedRead) {
      raw = injectedRead(bundlePath, "utf8");
    } else {
      descriptor = openSync(bundlePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const openedMetadata = fstatSync(descriptor);
      const openedFailures = validateBundleMetadata(openedMetadata, platform, expectedUid);
      if (!sameFile(metadata, openedMetadata) || openedFailures.length) {
        return {
          ok: false,
          failures: [
            ...(!sameFile(metadata, openedMetadata)
              ? ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_FILE_CHANGED"]
              : []),
            ...openedFailures
          ].sort()
        };
      }
      raw = readFileSync(descriptor, "utf8");
    }
  } catch {
    return { ok: false, failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_READ"] };
  } finally {
    if (descriptor !== undefined) {
      try { closeSync(descriptor); } catch { /* read result remains fail-closed upstream */ }
    }
  }
  if (Buffer.byteLength(raw, "utf8") > MAX_BUNDLE_BYTES) {
    return { ok: false, failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_SIZE"] };
  }
  return parseHostedOidcTokenBundle(raw, options);
}
