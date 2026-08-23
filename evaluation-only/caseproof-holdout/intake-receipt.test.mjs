import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";

import {
  CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
  caseProofHoldoutAcceptanceReceiptSha256,
  loadCaseProofHoldoutCandidateCorpus
} from "./admission.mjs";
import {
  inspectTinaAcceptanceReceipt,
  installTinaAcceptanceReceipt,
  runReceiptIntakeCommand
} from "./intake-receipt.mjs";

const reviewedAt = "2026-08-23T12:00:00.000Z";
const now = new Date("2026-08-24T12:00:00.000Z");

function receipt() {
  const candidate = loadCaseProofHoldoutCandidateCorpus();
  return {
    receiptVersion: CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_VERSION,
    fixtureSetVersion: candidate.corpus.registry.fixtureSetVersion,
    registrySha256: candidate.registrySha256,
    truthSha256: candidate.truthSha256,
    assetManifestSha256: candidate.assetManifestSha256,
    fixtureIds: candidate.corpus.registry.fixtures.map((fixture) => fixture.fixtureId),
    assetSha256: [...candidate.assetSha256],
    decision: "accepted",
    reviewerGitHubLogin: "tinatsntx",
    reviewedAt,
    expiresAt: "2026-09-22T12:00:00.000Z",
    syntheticOnly: true,
    boundaries: {
      providerEvaluation: "separate_explicit_gate_required",
      production: "closed",
      phi: "excluded",
      clinicalValidation: "not_claimed",
      outsideLabValidation: "not_claimed"
    }
  };
}

async function fixture() {
  const directory = await mkdtemp(resolve(tmpdir(), "caseproof-receipt-intake-"));
  const sourcePath = resolve(directory, "downloaded.json");
  const targetPath = resolve(directory, "receipts", "tina-acceptance.v1.json");
  const value = receipt();
  await writeFile(sourcePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await mkdir(resolve(directory, "receipts"));
  return {
    directory,
    sourcePath,
    targetPath,
    value,
    expectedReceiptSha256: caseProofHoldoutAcceptanceReceiptSha256(value)
  };
}

test("validates and atomically installs only an exact current downloaded receipt", async (context) => {
  const value = await fixture();
  context.after(() => rm(value.directory, { recursive: true, force: true }));
  const expectedDigest = value.expectedReceiptSha256;
  const inspected = await inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: expectedDigest,
    now
  });
  assert.equal(inspected.receiptSha256, expectedDigest);

  const installed = await installTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: expectedDigest,
    targetPath: value.targetPath,
    now
  });
  assert.deepEqual(installed, {
    status: "installed",
    receiptSha256: expectedDigest,
    syntheticOnly: true
  });
  assert.deepEqual(JSON.parse(await readFile(value.targetPath, "utf8")), value.value);

  const repeated = await installTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: expectedDigest,
    targetPath: value.targetPath,
    now
  });
  assert.equal(repeated.status, "already_installed");
  assert.equal(repeated.receiptSha256, expectedDigest);
});

test("refuses malformed, stale, oversized, symlinked, and corpus-drifted input", async (context) => {
  const value = await fixture();
  context.after(() => rm(value.directory, { recursive: true, force: true }));

  await writeFile(value.sourcePath, "not json", "utf8");
  await assert.rejects(() => inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: value.expectedReceiptSha256,
    now
  }), /exact reviewer JSON/u);
  await writeFile(value.sourcePath, JSON.stringify(value.value), "utf8");
  await assert.rejects(() => inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: value.expectedReceiptSha256,
    now
  }), /exact reviewer JSON/u);
  await writeFile(value.sourcePath, "x".repeat(32 * 1024 + 1), "utf8");
  await assert.rejects(() => inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: value.expectedReceiptSha256,
    now
  }), /bounded regular/u);

  const stale = { ...value.value, expiresAt: "2026-08-24T11:59:59.000Z" };
  await writeFile(value.sourcePath, `${JSON.stringify(stale, null, 2)}\n`, "utf8");
  await assert.rejects(() => inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: caseProofHoldoutAcceptanceReceiptSha256(stale),
    now
  }), /expired/u);

  const drifted = { ...value.value, registrySha256: "a".repeat(64) };
  await writeFile(value.sourcePath, `${JSON.stringify(drifted, null, 2)}\n`, "utf8");
  await assert.rejects(() => inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: caseProofHoldoutAcceptanceReceiptSha256(drifted),
    now
  }), /frozen corpus/u);

  await writeFile(value.sourcePath, `${JSON.stringify(value.value, null, 2)}\n`, "utf8");
  const linkedPath = resolve(value.directory, "linked.json");
  try {
    await symlink(value.sourcePath, linkedPath, "file");
    await assert.rejects(() => inspectTinaAcceptanceReceipt({
      sourcePath: linkedPath,
      expectedReceiptSha256: value.expectedReceiptSha256,
      now
    }), /symbolic path/u);
  } catch (error) {
    if (error?.code !== "EPERM") throw error;
  }
});

test("never replaces a different installed receipt and requires explicit command intent", async (context) => {
  const value = await fixture();
  context.after(() => rm(value.directory, { recursive: true, force: true }));
  await writeFile(value.targetPath, "{}", { encoding: "utf8", flag: "wx" });
  await assert.rejects(() => installTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: value.expectedReceiptSha256,
    targetPath: value.targetPath,
    now
  }));
  await assert.rejects(() => runReceiptIntakeCommand([]), /--check or --install/u);
  await assert.rejects(() => runReceiptIntakeCommand(["--install"]), /--check or --install/u);
  await assert.rejects(() => runReceiptIntakeCommand(["--accept", value.sourcePath]), /--check or --install/u);
  await assert.rejects(() => runReceiptIntakeCommand(["--check", value.sourcePath], {}), /protected receipt digest/u);
  await assert.rejects(() => inspectTinaAcceptanceReceipt({
    sourcePath: value.sourcePath,
    expectedReceiptSha256: "b".repeat(64),
    now
  }), /protected value/u);
  const checked = await runReceiptIntakeCommand(
    ["--check", value.sourcePath],
    { CASEPROOF_HOLDOUT_ACCEPTANCE_RECEIPT_SHA256: value.expectedReceiptSha256 },
    now
  );
  assert.equal(checked.status, "validated_not_installed");
});
