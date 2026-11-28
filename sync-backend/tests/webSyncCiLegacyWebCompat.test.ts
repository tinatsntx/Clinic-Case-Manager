import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const repoRoot = resolve(process.cwd(), "..");
const workflow = parse(readFileSync(resolve(repoRoot, ".github/workflows/web-sync-ci.yml"), "utf8"));
const rollbackWebSha = "638624175752f22841b2eb3b94245828acc5fb54";
const smokePath = "web/scripts/legacy-web-compat-smoke.mjs";
const job = workflow.jobs["clinic-legacy-web-compat"];

describe("WEB-10 rollback web compatibility job", () => {
  it("runs independently using disposable trust-auth PostgreSQL and no secret inputs", () => {
    expect(job).toBeDefined();
    expect(job["runs-on"]).toBe("ubuntu-latest");
    expect(job.needs).toBeUndefined();
    expect(job.if).toBeUndefined();
    expect(job["continue-on-error"]).toBeUndefined();
    expect(job.services.postgres.env).toEqual({
      POSTGRES_USER: "synthetic_bootstrap",
      POSTGRES_DB: "ccm_clinic_legacy_web",
      POSTGRES_HOST_AUTH_METHOD: "trust"
    });
    expect(JSON.stringify(job)).not.toMatch(/\bsecrets\b|\bPOSTGRES_PASSWORD\b/u);
  });

  it("builds the pinned web snapshot and runs its browser smoke against the candidate build", () => {
    expect(existsSync(resolve(repoRoot, smokePath))).toBe(true);
    const steps = job.steps as Array<{ name?: string; run?: string; env?: Record<string, string> }>;
    const candidate = steps.find((step) => step.name === "Build the candidate API");
    const archive = steps.find((step) => step.name === "Build archived rollback web");
    const exercise = steps.find((step) => step.name === "Exercise rollback web against the candidate API");
    expect(candidate?.run).toContain("npm run build");
    expect(archive?.run).toContain(`release_web=${rollbackWebSha}\n`);
    expect(archive?.run).toContain('git fetch --depth=1 origin "$release_web"');
    expect(archive?.run).toContain('git archive "$release_web" web');
    expect(archive?.run).toContain(`cp ${smokePath} `);
    expect(archive?.run).toContain('VITE_API_BASE_URL="$LEGACY_WEB_API_ORIGIN"');
    expect(archive?.run).toContain('VITE_BUILD_COMMIT="$release_web" npm run build');
    expect(exercise?.env?.BUILD_COMMIT).toBe("${{ github.sha }}");
    expect(exercise?.run).toMatch(/node dist\/db\/migrate\.js[\s\S]*node dist\/db\/seed\.js[\s\S]*node dist\/server\.js/u);
    expect(exercise?.run).toContain('CORS_ORIGIN="$LEGACY_WEB_ORIGIN"');
    expect(exercise?.run).toContain("AUTH_MODE=token DEV_AUTH_ENABLED=false");
    expect(exercise?.run).toContain("export DOCTOR_CONTACT_SYNC_ENABLED=true AI_EXTRACT_ENABLED=false\n");
    expect(exercise?.run).toContain('require("node:crypto").randomBytes(24)');
    expect(exercise?.run).toContain("node scripts/legacy-web-compat-smoke.mjs");
  });
});
