import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  link,
  open,
  unlink
} from "node:fs/promises";
import { dirname, isAbsolute, parse, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  admitTinaAcceptedCaseProofHoldoutCorpus,
  caseProofHoldoutAcceptanceReceiptSha256
} from "./admission.mjs";

const baseDirectory = dirname(fileURLToPath(import.meta.url));
const MAX_RECEIPT_BYTES = 32 * 1024;
const HASH = /^[0-9a-f]{64}$/u;
export const CASEPROOF_HOLDOUT_RECEIPT_PATH = resolve(
  baseDirectory,
  "receipts",
  "tina-acceptance.v1.json"
);

async function assertNoSymbolicPathComponents(filePath, label) {
  const parsed = parse(filePath);
  const components = filePath.slice(parsed.root.length).split(sep).filter(Boolean);
  let current = parsed.root;
  for (const component of components) {
    current = resolve(current, component);
    let stat;
    try {
      stat = await lstat(current);
    } catch {
      throw new Error(`${label} is unavailable.`);
    }
    if (stat.isSymbolicLink()) throw new Error(`${label} contains a symbolic path component.`);
  }
}

function sameFileIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino && left.size === right.size &&
    left.mtimeMs === right.mtimeMs;
}

async function regularFileBytes(filePath, label) {
  const resolvedPath = resolve(filePath);
  await assertNoSymbolicPathComponents(resolvedPath, label);
  let before;
  try {
    before = await lstat(resolvedPath);
  } catch {
    throw new Error(`${label} is unavailable.`);
  }
  if (before.isSymbolicLink() || !before.isFile() || before.size <= 0 || before.size > MAX_RECEIPT_BYTES) {
    throw new Error(`${label} must be a bounded regular file.`);
  }
  const flags = constants.O_RDONLY |
    (process.platform === "win32" ? 0 : (constants.O_NOFOLLOW ?? 0));
  const handle = await open(resolvedPath, flags);
  try {
    const opened = await handle.stat();
    if (!opened.isFile() || !sameFileIdentity(before, opened)) {
      throw new Error(`${label} changed before it could be read.`);
    }
    const bytes = await handle.readFile();
    const after = await handle.stat();
    const pathAfter = await lstat(resolvedPath);
    if (bytes.length !== opened.size || !sameFileIdentity(opened, after) ||
        pathAfter.isSymbolicLink() || !sameFileIdentity(opened, pathAfter)) {
      throw new Error(`${label} changed while it was being read.`);
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

function parseReceipt(bytes) {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("The Tina acceptance receipt is not valid UTF-8.");
  }
  try {
    const receipt = JSON.parse(text);
    if (text !== `${JSON.stringify(receipt, null, 2)}\n`) {
      throw new Error("noncanonical");
    }
    return receipt;
  } catch {
    throw new Error("The Tina acceptance receipt is not exact reviewer JSON.");
  }
}

export function inspectTinaAcceptanceReceiptBytes({
  receiptBytes,
  expectedReceiptSha256,
  now = new Date()
}) {
  if (!(receiptBytes instanceof Uint8Array) || receiptBytes.byteLength <= 0 ||
      receiptBytes.byteLength > MAX_RECEIPT_BYTES) {
    throw new Error("The Tina acceptance receipt must be bounded bytes.");
  }
  if (!HASH.test(String(expectedReceiptSha256 ?? ""))) {
    throw new Error("An independently supplied protected receipt digest is required.");
  }
  const receipt = parseReceipt(receiptBytes);
  const receiptSha256 = caseProofHoldoutAcceptanceReceiptSha256(receipt);
  admitTinaAcceptedCaseProofHoldoutCorpus({
    receipt,
    expectedReceiptSha256,
    now
  });
  return Object.freeze({
    receipt,
    receiptSha256,
    normalizedJson: `${JSON.stringify(receipt, null, 2)}\n`
  });
}

export async function inspectTinaAcceptanceReceipt({ sourcePath, expectedReceiptSha256, now = new Date() }) {
  if (typeof sourcePath !== "string" || !sourcePath.trim() || !isAbsolute(sourcePath)) {
    throw new Error("An explicit absolute Tina acceptance receipt path is required.");
  }
  return inspectTinaAcceptanceReceiptBytes({
    receiptBytes: await regularFileBytes(resolve(sourcePath), "The Tina acceptance receipt"),
    expectedReceiptSha256,
    now
  });
}

async function existingTargetStatus(targetPath, receiptSha256, expectedReceiptSha256, now) {
  try {
    const existing = await inspectTinaAcceptanceReceipt({
      sourcePath: targetPath,
      expectedReceiptSha256,
      now
    });
    if (existing.receiptSha256 !== receiptSha256) {
      throw new Error("A different Tina acceptance receipt is already installed.");
    }
    return "already_installed";
  } catch (error) {
    try {
      await lstat(targetPath);
    } catch {
      return null;
    }
    throw error;
  }
}

async function syncDirectory(directoryPath) {
  if (process.platform === "win32") return;
  const handle = await open(directoryPath, constants.O_RDONLY);
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function installInspectedTinaAcceptanceReceipt({
  inspected,
  expectedReceiptSha256,
  targetPath = CASEPROOF_HOLDOUT_RECEIPT_PATH,
  now = new Date()
}) {
  const resolvedTarget = resolve(targetPath);
  const existingStatus = await existingTargetStatus(
    resolvedTarget,
    inspected.receiptSha256,
    expectedReceiptSha256,
    now
  );
  if (existingStatus) {
    return Object.freeze({
      status: existingStatus,
      receiptSha256: inspected.receiptSha256,
      syntheticOnly: true
    });
  }

  const targetDirectory = dirname(resolvedTarget);
  await assertNoSymbolicPathComponents(targetDirectory, "The Tina acceptance receipt directory");
  const directoryStat = await lstat(targetDirectory);
  if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) {
    throw new Error("The Tina acceptance receipt directory is unsafe.");
  }

  const temporaryPath = resolve(
    targetDirectory,
    `.tina-acceptance.${process.pid}.${randomUUID()}.tmp`
  );
  let handle;
  try {
    handle = await open(temporaryPath, "wx", 0o600);
    await handle.writeFile(inspected.normalizedJson, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    const temporaryReceipt = await inspectTinaAcceptanceReceipt({
      sourcePath: temporaryPath,
      expectedReceiptSha256,
      now
    });
    if (temporaryReceipt.receiptSha256 !== inspected.receiptSha256) {
      throw new Error("The staged Tina acceptance receipt changed.");
    }
    await link(temporaryPath, resolvedTarget);
    const installedReceipt = await inspectTinaAcceptanceReceipt({
      sourcePath: resolvedTarget,
      expectedReceiptSha256,
      now
    });
    if (installedReceipt.receiptSha256 !== inspected.receiptSha256) {
      throw new Error("The installed Tina acceptance receipt changed.");
    }
    await syncDirectory(targetDirectory);
  } finally {
    await handle?.close().catch(() => undefined);
    await unlink(temporaryPath).catch(() => undefined);
  }

  return Object.freeze({
    status: "installed",
    receiptSha256: inspected.receiptSha256,
    syntheticOnly: true
  });
}

export async function installTinaAcceptanceReceipt({
  sourcePath,
  expectedReceiptSha256,
  targetPath = CASEPROOF_HOLDOUT_RECEIPT_PATH,
  now = new Date()
}) {
  return installInspectedTinaAcceptanceReceipt({
    inspected: await inspectTinaAcceptanceReceipt({ sourcePath, expectedReceiptSha256, now }),
    expectedReceiptSha256,
    targetPath,
    now
  });
}

export async function installTinaAcceptanceReceiptBytes({
  receiptBytes,
  expectedReceiptSha256,
  targetPath = CASEPROOF_HOLDOUT_RECEIPT_PATH,
  now = new Date()
}) {
  return installInspectedTinaAcceptanceReceipt({
    inspected: inspectTinaAcceptanceReceiptBytes({ receiptBytes, expectedReceiptSha256, now }),
    expectedReceiptSha256,
    targetPath,
    now
  });
}

function parseCommand(argv) {
  if (!Array.isArray(argv) || argv.length !== 2 || !["--check", "--install"].includes(argv[0])) {
    throw new Error("Use --check or --install with one explicit receipt path.");
  }
  return { mode: argv[0], sourcePath: argv[1] };
}

export async function runReceiptIntakeCommand(argv, environment = process.env, now = new Date()) {
  const { mode, sourcePath } = parseCommand(argv);
  const expectedReceiptSha256 = environment.CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256;
  if (mode === "--check") {
    const inspected = await inspectTinaAcceptanceReceipt({
      sourcePath,
      expectedReceiptSha256,
      now
    });
    return {
      status: "validated_not_installed",
      receiptSha256: inspected.receiptSha256,
      syntheticOnly: true
    };
  }
  return installTinaAcceptanceReceipt({ sourcePath, expectedReceiptSha256, now });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runReceiptIntakeCommand(process.argv.slice(2));
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch {
    process.stdout.write('{"status":"rejected","syntheticOnly":true}\n');
    process.exitCode = 1;
  }
}
