import {
  appendFileSync,
  chmodSync,
  closeSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON_ENV,
  CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV,
  parseHostedOidcTokenBundle
} from "./caseproof-hosted-oidc-token-bundle.mjs";

const currentFile = fileURLToPath(import.meta.url);
const CREDENTIAL_DIRECTORY_PREFIX = "caseproof-hosted-credentials-";
const CREDENTIAL_DIRECTORY_PATTERN = /^caseproof-hosted-credentials-[A-Za-z0-9]{6}$/u;
const STALE_CREDENTIAL_DIRECTORY_MS =
  2 * 60 * 60 * 1000 + 5 * 60 * 1000;

function pathIsWithin(parent, child) {
  const pathFromParent = relative(resolve(parent), resolve(child));
  return pathFromParent === "" || (!pathFromParent.startsWith("..") && !isAbsolute(pathFromParent));
}

function removeStaleCredentialDirectories(root, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const platform = options.platform ?? process.platform;
  const expectedUid = options.uid ?? (typeof process.getuid === "function" ? process.getuid() : undefined);
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!CREDENTIAL_DIRECTORY_PATTERN.test(entry.name)) continue;
    const candidate = resolve(root, entry.name);
    try {
      const metadata = lstatSync(candidate);
      if (
        !entry.isDirectory() ||
        !metadata.isDirectory() ||
        metadata.isSymbolicLink() ||
        nowMs - metadata.mtimeMs <= STALE_CREDENTIAL_DIRECTORY_MS ||
        (platform === "linux" && (expectedUid === undefined || metadata.uid !== expectedUid))
      ) {
        continue;
      }
      rmSync(candidate, { recursive: true, force: true });
    } catch {
      // A stale path that cannot be proven safe remains untouched and the new run continues isolated.
    }
  }
}

export function materializeHostedOidcTokenBundle(inputEnv = process.env, options = {}) {
  const raw = typeof inputEnv[CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON_ENV] === "string"
    ? inputEnv[CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_JSON_ENV]
    : "";
  const parsed = parseHostedOidcTokenBundle(raw, options);
  const githubEnv = typeof inputEnv.GITHUB_ENV === "string" ? inputEnv.GITHUB_ENV.trim() : "";
  if (!parsed.ok || !githubEnv) {
    return { ok: false, failures: [...parsed.failures, ...(!githubEnv ? ["GITHUB_ENV"] : [])] };
  }

  const root = resolve(options.root ?? String(inputEnv.RUNNER_TEMP ?? ""));
  const workspace = String(options.workspace ?? inputEnv.GITHUB_WORKSPACE ?? "").trim();
  if (
    !isAbsolute(options.root ?? String(inputEnv.RUNNER_TEMP ?? "")) ||
    (workspace && pathIsWithin(workspace, root))
  ) {
    return { ok: false, failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_RUNNER_TEMP"] };
  }
  let directory;
  let bundlePath;
  let descriptor;
  try {
    const rootMetadata = lstatSync(root);
    if (!rootMetadata.isDirectory() || rootMetadata.isSymbolicLink()) {
      throw new Error("unsafe runner temp");
    }
    removeStaleCredentialDirectories(root, options);
    directory = mkdtempSync(resolve(root, CREDENTIAL_DIRECTORY_PREFIX));
    bundlePath = resolve(directory, "oidc-token-bundle.json");
    if ((options.platform ?? process.platform) === "linux") {
      chmodSync(directory, 0o700);
      const directoryMetadata = lstatSync(directory);
      const expectedUid = options.uid ?? (typeof process.getuid === "function" ? process.getuid() : undefined);
      if (
        !directoryMetadata.isDirectory() ||
        directoryMetadata.isSymbolicLink() ||
        expectedUid === undefined ||
        directoryMetadata.uid !== expectedUid ||
        (directoryMetadata.mode & 0o777) !== 0o700
      ) {
        throw new Error("unsafe credential directory");
      }
    }
    descriptor = openSync(bundlePath, "wx", 0o600);
    writeFileSync(descriptor, raw, { encoding: "utf8" });
    closeSync(descriptor);
    descriptor = undefined;
    appendFileSync(githubEnv, `${CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV}=${bundlePath}\n`, "utf8");
    return { ok: true, failures: [], bundlePath };
  } catch {
    if (descriptor !== undefined) {
      try { closeSync(descriptor); } catch { /* fixed failure below */ }
    }
    if (bundlePath) {
      try { unlinkSync(bundlePath); } catch { /* no retained partial credential */ }
    }
    if (directory) {
      try { rmSync(directory, { recursive: true, force: true }); } catch { /* fixed failure below */ }
    }
    return { ok: false, failures: ["CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_MATERIALIZATION"] };
  }
}

export function formatHostedOidcTokenBundleMaterialization(result) {
  return `${[
    "CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE",
    `DECISION=${result.ok ? "READY" : "BLOCKED"}`,
    ...(result.ok ? ["STORAGE=OWNER_ONLY_EPHEMERAL_FILE"] : [`REASONS=${result.failures.join(",")}`])
  ].join("\n")}\n`;
}

export function main(inputEnv = process.env) {
  const result = materializeHostedOidcTokenBundle(inputEnv);
  process.stdout.write(formatHostedOidcTokenBundleMaterialization(result));
  return result.ok ? 0 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  process.exitCode = main();
}
