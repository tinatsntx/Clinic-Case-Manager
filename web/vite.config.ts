import { defineConfig } from "vitest/config";
import { loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { resolve } from "node:path";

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
function versionFilePlugin({
  buildId,
  buildCommit,
  buildTimestamp,
  caseProofTesterHostEnabled,
  caseProofSyntheticVisionDemoEnabled
}: {
  buildId: string;
  buildCommit: string;
  buildTimestamp: string;
  caseProofTesterHostEnabled: boolean;
  caseProofSyntheticVisionDemoEnabled: boolean;
}): Plugin {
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

export default defineConfig(({ mode }) => {
  const modeEnv = loadEnv(mode, process.cwd(), "");
  const testerBuild = mode === "caseproof-tester";
  const buildId = Date.now().toString(36);
  const buildCommit = process.env.VITE_BUILD_COMMIT || modeEnv.VITE_BUILD_COMMIT || readGitValue("git rev-parse --short=8 HEAD") || "local";
  const buildTimestamp = new Date().toISOString();
  const caseProofTesterHostEnabled = testerBuild ||
    (process.env.VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED ?? modeEnv.VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED) === "true";
  const caseProofSyntheticVisionDemoEnabled =
    (process.env.VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED ?? modeEnv.VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED) === "true";

  return {
    publicDir: testerBuild ? false : undefined,
    build: testerBuild ? {
      rollupOptions: { input: resolve(process.cwd(), "caseproof-tester.html") }
    } : undefined,
    plugins: [
      react(),
      versionFilePlugin({
        buildId,
        buildCommit,
        buildTimestamp,
        caseProofTesterHostEnabled,
        caseProofSyntheticVisionDemoEnabled
      })
    ],
    define: {
      "import.meta.env.VITE_BUILD_ID": JSON.stringify(buildId),
      "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(buildCommit),
      "import.meta.env.VITE_BUILD_TIMESTAMP": JSON.stringify(buildTimestamp)
    },
    server: { port: 5173 },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      globals: true,
      // Above the 3 s async-utility timeout in src/test/setup.ts.
      testTimeout: 15000
    }
  };
});
