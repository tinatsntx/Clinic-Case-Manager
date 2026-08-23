import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";

function readGitValue(command: string): string | null {
  try {
    return execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

// Stamp each build with a unique id, emitted both into the bundle
// (import.meta.env.VITE_BUILD_ID) and as dist/version.json. The running app
// polls version.json (cache-bypassed) and shows an update banner when the
// server has a newer build - otherwise installed PWAs and long-lived tabs
// keep running stale code indefinitely.
const buildId = Date.now().toString(36);
const buildCommit = process.env.VITE_BUILD_COMMIT || readGitValue("git rev-parse --short=8 HEAD") || "local";
const buildTimestamp = new Date().toISOString();
const caseProofTesterHostEnabled = process.env.VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED === "true";
const caseProofSyntheticVisionDemoEnabled =
  process.env.VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED === "true";

function versionFilePlugin(): Plugin {
  return {
    name: "ccm-version-file",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({
          buildId,
          buildCommit,
          buildTimestamp,
          caseProofTesterHostEnabled,
          caseProofSyntheticVisionDemoEnabled
        })
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), versionFilePlugin()],
  define: {
    "import.meta.env.VITE_BUILD_ID": JSON.stringify(buildId),
    "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(buildCommit),
    "import.meta.env.VITE_BUILD_TIMESTAMP": JSON.stringify(buildTimestamp)
  },
  server: {
    port: 5173
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true
  }
});
