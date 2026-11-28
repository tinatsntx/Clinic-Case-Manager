import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { failureMetadata, isFailureCode } from "../src/observability/failureCodes";

it("documents the registered retention maintenance failure code at each operator checkpoint", () => {
  const runbook = readFileSync(resolve("../docs/web-sync/improvement-production-switch-on-runbook.md"), "utf8");
  const code = failureMetadata("improvement_retention_maintenance_failure").failureCode;
  const checkpoints = [...runbook.matchAll(/(?:logs|checks the deploy logs for) the failure code `([a-z_]+)`/g)];
  expect(checkpoints.map((match) => match[1])).toEqual([code, code, code]);
  expect(isFailureCode(code)).toBe(true);
});
