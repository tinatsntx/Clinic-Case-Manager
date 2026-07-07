import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { applyPwaUpdate, getPwaCapabilitySnapshot, registerPwaServiceWorker } from "../pwa";

const readProjectFile = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("PWA install and offline shell", () => {
  it("links a same-origin install manifest from the web entrypoint", () => {
    const indexHtml = readProjectFile("index.html");

    expect(indexHtml).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });

  it("defines an installable app manifest with the existing CCM icon", () => {
    const manifest = JSON.parse(readProjectFile("public/manifest.webmanifest")) as {
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; sizes: string; purpose: string }>;
    };

    expect(manifest.name).toBe("Clinic Case Manager");
    expect(manifest.short_name).toBe("CCM");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/ccm-logo.png",
          sizes: "1024x1024",
          purpose: expect.stringContaining("maskable"),
        }),
      ]),
    );
  });

  it("keeps the service worker scoped to app-shell GET requests", () => {
    const serviceWorker = readProjectFile("public/sw.js");

    expect(serviceWorker).toContain('const STATIC_CACHE_NAME = "ccm-app-shell-v3"');
    expect(serviceWorker).toContain("url.origin !== self.location.origin");
    expect(serviceWorker).toContain('url.pathname === "/version.json"');
    expect(serviceWorker).toContain('url.pathname === "/sw.js"');
    expect(serviceWorker).toContain('url.pathname.startsWith("/v1/")');
    expect(serviceWorker).toContain('url.pathname.startsWith("/auth/")');
    expect(serviceWorker).toContain('request.mode === "navigate"');
    expect(serviceWorker).toContain('fetch(request, { cache: "no-store" })');
    expect(serviceWorker).toMatch(/APP_SHELL_URLS\.includes\(url\.pathname\)[\s\S]*fetchFresh\(request\)/);
    expect(serviceWorker).toContain('url.pathname.startsWith("/assets/")');
  });

  it("reports PWA capability metadata without registering a worker in tests/dev", async () => {
    document.head.innerHTML = '<link rel="manifest" href="/manifest.webmanifest" />';

    expect(getPwaCapabilitySnapshot()).toEqual({
      hasManifestLink: true,
      hasServiceWorkerApi: "serviceWorker" in window.navigator,
      serviceWorkerUrl: "/sw.js",
      registrationMode: "development-disabled",
    });

    await expect(registerPwaServiceWorker()).resolves.toEqual({
      status: "skipped",
      reason: "development",
    });
  });

  it("clears cached app shells and unregisters workers before applying an update", async () => {
    const deletedCaches: string[] = [];
    const unregisteredWorkers: string[] = [];
    let reloaded = false;
    const win = {
      caches: {
        keys: async () => ["ccm-app-shell-v1", "ccm-app-shell-v2", "ccm-app-shell-v3"],
        delete: async (key: string) => {
          deletedCaches.push(key);
          return true;
        },
      },
      location: {
        reload: () => {
          reloaded = true;
        },
      },
      navigator: {
        serviceWorker: {
          getRegistrations: async () => [
            {
              unregister: async () => {
                unregisteredWorkers.push("old-worker");
                return true;
              },
            },
          ],
        },
      },
    } as unknown as Window;

    await applyPwaUpdate(win);

    expect(deletedCaches).toEqual(["ccm-app-shell-v1", "ccm-app-shell-v2", "ccm-app-shell-v3"]);
    expect(unregisteredWorkers).toEqual(["old-worker"]);
    expect(reloaded).toBe(true);
  });

  it("still reloads when update cache cleanup is unavailable", async () => {
    let reloaded = false;
    const win = {
      location: {
        reload: () => {
          reloaded = true;
        },
      },
      navigator: {},
    } as unknown as Window;

    await applyPwaUpdate(win);

    expect(reloaded).toBe(true);
  });
});
