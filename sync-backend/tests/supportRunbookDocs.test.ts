import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { failureMetadata, type FailureCode } from "../src/observability/failureCodes";

it("documents exactly the closed failure codes, components and operations", () => {
  const registry = readFileSync(resolve(__dirname, "../src/observability/failureCodes.ts"), "utf8");
  const runbook = readFileSync(resolve(__dirname, "../../docs/web-sync/support-diagnosis-runbook.md"), "utf8")
    .replace(/\r\n/gu, "\n");
  const codes = [...registry.matchAll(/^ {2}([a-z_]+): \{ component:/gmu)].map((match) => match[1] as FailureCode);
  const table = runbook.split("## Closed failure codes\n")[1]?.split("\n## ")[0] ?? "";
  const rows = table.split("\n").filter((line) => line.startsWith("|")).slice(2);
  const expected = codes.map((code) => {
    const { component, operation } = failureMetadata(code);
    return `| \`${code}\` | \`${component}\` | \`${operation}\` |`;
  });
  expect(expected.length).toBeGreaterThan(0);
  expect(rows.sort()).toEqual(expected.sort());
});
