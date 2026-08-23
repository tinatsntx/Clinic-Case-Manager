import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("web deployment security headers", () => {
  it("keeps the Docker nginx CSP strict and origin-scoped", () => {
    const nginxConfig = readProjectFile("nginx.conf");

    expect(nginxConfig).toContain("Content-Security-Policy");
    expect(nginxConfig).toContain("default-src 'self'");
    expect(nginxConfig).toContain("script-src 'self'");
    expect(nginxConfig).toContain("style-src 'self'");
    expect(nginxConfig).toContain("img-src 'self' data: blob:");
    expect(nginxConfig).toContain("connect-src 'self' ${CSP_CONNECT_SRC}");
    expect(nginxConfig).toContain("frame-ancestors 'none'");
    expect(nginxConfig).toContain("frame-src ${CSP_FRAME_SRC}");
    expect(nginxConfig).not.toMatch(/unsafe-inline|unsafe-eval|connect-src[^;]*\*/);
  });

  it("keeps browser hardening and SPA cache behavior in nginx", () => {
    const nginxConfig = readProjectFile("nginx.conf");

    expect(nginxConfig).toContain('X-Content-Type-Options "nosniff"');
    expect(nginxConfig).toContain('Referrer-Policy "no-referrer"');
    expect(nginxConfig).toContain("Permissions-Policy");
    expect(nginxConfig).toContain('X-Frame-Options "DENY"');
    expect(nginxConfig).toContain('Cache-Control "no-store"');
    expect(nginxConfig).toContain('Cache-Control "public, max-age=31536000, immutable"');
    expect(nginxConfig).toContain("try_files $uri $uri/ /index.html;");
    expect(nginxConfig).toContain("location = /manifest.webmanifest");
    expect(nginxConfig).toContain("location = /version.json");
    expect(nginxConfig).toContain("try_files /version.json =404;");
    expect(nginxConfig).toContain("location = /sw.js");
  });

  it("defines matching Render static-site security headers", () => {
    const renderBlueprint = readProjectFile("../deploy/render/web-sync-render.yaml");

    expect(renderBlueprint).toContain("headers:");
    expect(renderBlueprint).toContain("name: Content-Security-Policy");
    expect(renderBlueprint).toContain("default-src 'self'");
    expect(renderBlueprint).toContain("img-src 'self' data: blob:");
    expect(renderBlueprint).toContain(
      "connect-src 'self' https://api.cliniccasemanager.app https://login.microsoftonline.com",
    );
    expect(renderBlueprint).not.toContain("https://clinic-case-manager-sync-backend.onrender.com");
    expect(renderBlueprint).toContain("name: X-Content-Type-Options");
    expect(renderBlueprint).toContain("value: nosniff");
    expect(renderBlueprint).toContain("name: Referrer-Policy");
    expect(renderBlueprint).toContain("value: no-referrer");
    expect(renderBlueprint).toContain("name: Permissions-Policy");
    expect(renderBlueprint).toContain("name: X-Frame-Options");
    expect(renderBlueprint).toContain("value: DENY");
    expect(renderBlueprint).toContain("path: /assets/*");
    expect(renderBlueprint).toContain("path: /manifest.webmanifest");
    expect(renderBlueprint).toContain("path: /version.json");
    expect(renderBlueprint).toContain("path: /sw.js");
    expect(renderBlueprint).not.toMatch(/unsafe-inline|unsafe-eval|connect-src[^;]*\*/);
  });

  it("keeps version.json non-cacheable in all Render web blueprints", () => {
    const renderBlueprints = [
      readProjectFile("../deploy/render/web-sync-render.yaml"),
      readProjectFile("../deploy/render/web-sync-prod-rehearsal.yaml"),
      readProjectFile("../deploy/render/web-sync-phi-production.yaml")
    ];

    for (const renderBlueprint of renderBlueprints) {
      expect(renderBlueprint).toMatch(/path: \/version\.json\s+name: Cache-Control\s+value: no-store/);
    }
  });

  it("publishes tester-host activation posture in the metadata-only build receipt", () => {
    const viteConfig = readProjectFile("vite.config.ts");
    expect(viteConfig).toContain("caseProofTesterHostEnabled");
    expect(viteConfig).toContain("caseProofSyntheticVisionDemoEnabled");
    expect(viteConfig).toContain("VITE_CASEPROOF_SYNTHETIC_TESTER_HOST_ENABLED");
    expect(viteConfig).toContain("VITE_CASEPROOF_SYNTHETIC_VISION_DEMO_ENABLED");
  });

  it("permits private object URLs in every CaseProof-capable Render web CSP", () => {
    const renderBlueprints = [
      readProjectFile("../deploy/render/web-sync-render.yaml"),
      readProjectFile("../deploy/render/web-sync-prod-rehearsal.yaml"),
      readProjectFile("../deploy/render/web-sync-phi-production.yaml"),
      readProjectFile("../deploy/render/web-sync-caseproof-synthetic-staging.yaml")
    ];

    for (const renderBlueprint of renderBlueprints) {
      expect(renderBlueprint).toContain("img-src 'self' data: blob:");
    }
  });
});
