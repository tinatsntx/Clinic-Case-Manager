import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

const dist = resolve(process.cwd(), "dist");
const index = await readFile(resolve(dist, "index.html"), "utf8");
const version = JSON.parse(await readFile(resolve(dist, "version.json"), "utf8"));
const assets = await readdir(resolve(dist, "assets"));
const scripts = assets.filter((name) => name.endsWith(".js"));
const source = (await Promise.all(scripts.map((name) => readFile(resolve(dist, "assets", name), "utf8")))).join("\n");
const forbidden = [
  "/v1/cdl-cases",
  "/v1/sync/patients",
  "/v1/imports/iphone-backup",
  "/v1/improvement/",
  "/v1/caseproof/account-scopes",
  "/v1/caseproof/lab-directory",
  "manifest.webmanifest"
];
const failures = [
  ...(index.includes("/src/main.tsx") ? ["generic_entry"] : []),
  ...(index.includes("manifest.webmanifest") ? ["pwa_manifest"] : []),
  ...(version.caseProofTesterHostEnabled === true ? [] : ["tester_version_posture"]),
  ...forbidden.filter((value) => source.includes(value)).map((value) => `forbidden_bundle:${value}`)
];
if (failures.length) {
  process.stderr.write(`CASEPROOF_TESTER_BUILD=BLOCKED REASONS=${failures.join(",")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`CASEPROOF_TESTER_BUILD=PASS SCRIPTS=${scripts.length}\n`);
}
