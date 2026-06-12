import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

// Stamp each build with a unique id, emitted both into the bundle
// (import.meta.env.VITE_BUILD_ID) and as dist/version.json. The running app
// polls version.json (cache-bypassed) and shows an update banner when the
// server has a newer build - otherwise installed PWAs and long-lived tabs
// keep running stale code indefinitely.
const buildId = Date.now().toString(36);

function versionFilePlugin(): Plugin {
  return {
    name: "ccm-version-file",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ buildId })
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), versionFilePlugin()],
  define: {
    "import.meta.env.VITE_BUILD_ID": JSON.stringify(buildId)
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
