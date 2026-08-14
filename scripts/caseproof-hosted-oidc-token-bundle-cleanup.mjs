import { lstatSync, rmdirSync, unlinkSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV } from "./caseproof-hosted-oidc-token-bundle.mjs";

const currentFile = fileURLToPath(import.meta.url);

export function cleanupHostedOidcTokenBundle(inputEnv = process.env, options = {}) {
  const bundlePath = typeof inputEnv[CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV] === "string"
    ? inputEnv[CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_PATH_ENV].trim()
    : "";
  if (!bundlePath) return { ok: true, removed: false };
  const rootInput = options.root ?? inputEnv.RUNNER_TEMP;
  if (typeof rootInput !== "string" || !isAbsolute(rootInput)) {
    return { ok: false, removed: false };
  }
  const expectedRoot = resolve(rootInput);
  const resolvedPath = resolve(bundlePath);
  const expectedDirectory = dirname(resolvedPath);
  if (
    dirname(expectedDirectory) !== expectedRoot ||
    !/^caseproof-hosted-credentials-[A-Za-z0-9]{6}$/u.test(basename(expectedDirectory)) ||
    basename(resolvedPath) !== "oidc-token-bundle.json"
  ) {
    return { ok: false, removed: false };
  }
  try {
    const metadata = (options.lstat ?? lstatSync)(resolvedPath);
    if (!metadata.isFile() || metadata.isSymbolicLink()) return { ok: false, removed: false };
    (options.unlink ?? unlinkSync)(resolvedPath);
    (options.rmdir ?? rmdirSync)(expectedDirectory);
    return { ok: true, removed: true };
  } catch (error) {
    return error?.code === "ENOENT"
      ? { ok: true, removed: false }
      : { ok: false, removed: false };
  }
}

export function main(inputEnv = process.env) {
  const result = cleanupHostedOidcTokenBundle(inputEnv);
  process.stdout.write(
    `CASEPROOF_HOSTED_OIDC_TOKEN_BUNDLE_CLEANUP\nDECISION=${result.ok ? "CLEAR" : "BLOCKED"}\n`
  );
  return result.ok ? 0 : 2;
}

if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  process.exitCode = main();
}
