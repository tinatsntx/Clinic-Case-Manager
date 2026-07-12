import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const workflowPath = resolve(process.cwd(), "..", ".github", "workflows", "web-sync-ci.yml");

describe("web sync CI synthetic staging log privacy gate", () => {
  it("fails closed on Docker collection errors and incomplete stage logs", () => {
    const workflow = readFileSync(workflowPath, "utf8");

    expect(workflow).toContain(
      'docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml logs --no-color > "$RUNNER_TEMP/caseproof-synthetic-staging-reset.log"'
    );
    expect(workflow).not.toContain(
      'docker compose -p ccm-caseproof-synthetic-staging -f docker-compose.web-sync.synthetic-staging.yml logs --no-color > "$RUNNER_TEMP/caseproof-synthetic-staging-reset.log" || true'
    );
    expect(workflow).toContain('log_dir / "caseproof-synthetic-staging-initial.log"');
    expect(workflow).toContain('log_dir / "caseproof-synthetic-staging-reset.log"');
    expect(workflow).toContain('if not path.is_file() or path.stat().st_size == 0');
    expect(workflow).toContain('if: always()\n        run: node scripts/web-sync-caseproof-synthetic-staging.mjs down');
  });
});
