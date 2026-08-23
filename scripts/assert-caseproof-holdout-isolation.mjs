import { readdir, readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const runtimeRoots = ["Sources", "Supporting", "sync-backend/src", "sync-backend/assets", "ai-proxy/src", "web/src", "web/public"];
const packagingFiles = [
  "project.yml",
  "render.yaml",
  "docker-compose.web-sync.yml",
  "docker-compose.web-sync.synthetic-staging.yml",
  "sync-backend/Dockerfile",
  "ai-proxy/Dockerfile.synthetic-runtime",
  "web/Dockerfile"
];
const forbidden = [
  "evaluation-only/caseproof-holdout",
  "caseproof.syntheticDentalEvidenceHoldoutRegistry",
  "caseproof.syntheticDentalEvidenceHoldoutTruth",
  "caseproof.syntheticDentalEvidenceHoldoutFixtures",
  "holdout-01-v1"
];
const textExtensions = new Set([".js", ".mjs", ".ts", ".tsx", ".json", ".css", ".html", ".swift"]);

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  }));
  return nested.flat();
}

const violations = [];
for (const relativeRoot of runtimeRoots) {
  for (const path of await files(resolve(root, relativeRoot))) {
    if (!textExtensions.has(extname(path))) continue;
    const text = await readFile(path, "utf8");
    const marker = forbidden.find((value) => text.replaceAll("\\", "/").includes(value));
    if (marker) violations.push(`${relativeRoot}:${path.slice(resolve(root, relativeRoot).length + 1)}:${marker}`);
  }
}

for (const relativePath of packagingFiles) {
  const text = (await readFile(resolve(root, relativePath), "utf8")).replaceAll("\\", "/");
  const marker = forbidden.find((value) => text.includes(value));
  if (marker) violations.push(`${relativePath}:${marker}`);
}

if (violations.length) {
  process.stderr.write(`${violations.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write("CaseProof holdout contract is absent from runtime source and asset roots.\n");
}
