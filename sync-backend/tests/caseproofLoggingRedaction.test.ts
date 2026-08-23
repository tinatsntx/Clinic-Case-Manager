import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pino from "pino";
import { describe, expect, it } from "vitest";
import {
  APP_LOG_REDACTION_PATHS,
  buildSafeOperationalFailureMetadata
} from "../src/app";

describe("CaseProof internal synthetic test logging boundaries", () => {
  it("redacts the tester asset-acceptance signing key", () => {
    expect(APP_LOG_REDACTION_PATHS).toContain("CASEPROOF_SYNTHETIC_TESTER_ASSET_ACCEPTANCE_SIGNING_KEY");
    expect(APP_LOG_REDACTION_PATHS).toContain("caseProofSyntheticTesterAssetAcceptanceSigningKey");
  });

  it("redacts claim codes across request, response, and nested logger shapes", () => {
    const appSource = readFileSync(resolve(process.cwd(), "src", "app.ts"), "utf8");

    for (const path of [
      '"claimCode"',
      '"*.claimCode"',
      '"req.body.claimCode"',
      '"body.claimCode"',
      '"res.body.claimCode"',
      '"response.claimCode"',
      '"*.body.claimCode"'
    ]) {
      expect(appSource).toContain(path);
    }
  });

  it("removes direct and nested claim codes from serialized Pino output", () => {
    const secret = "CPTRIAL-ABCDEFGHIJKLMNOPQRSTUVWX";
    const lines: string[] = [];
    const logger = pino(
      { level: "info", redact: [...APP_LOG_REDACTION_PATHS] },
      { write: (chunk: string) => lines.push(chunk) }
    );

    logger.info({
      claimCode: secret,
      nested: { claimCode: secret },
      req: { body: { claimCode: secret } },
      body: { claimCode: secret },
      res: { body: { claimCode: secret } },
      response: { claimCode: secret },
      envelope: { body: { claimCode: secret } },
      safe: "synthetic-only"
    });

    expect(lines).toHaveLength(1);
    const record = JSON.parse(lines[0]!) as Record<string, any>;
    expect(JSON.stringify(record)).not.toContain(secret);
    expect(record.claimCode).toBe("[Redacted]");
    expect(record.nested.claimCode).toBe("[Redacted]");
    expect(record.req.body.claimCode).toBe("[Redacted]");
    expect(record.body.claimCode).toBe("[Redacted]");
    expect(record.res.body.claimCode).toBe("[Redacted]");
    expect(record.response.claimCode).toBe("[Redacted]");
    expect(record.envelope.body.claimCode).toBe("[Redacted]");
    expect(record.safe).toBe("synthetic-only");
  });

  it("redacts synthetic actor headers and workspace-bearing preconditions", () => {
    const actor = "synthetic-participant-actor";
    const precondition = '"11111111-1111-4111-8111-111111111111:1"';
    const lines: string[] = [];
    const logger = pino(
      { level: "info", redact: [...APP_LOG_REDACTION_PATHS] },
      { write: (chunk: string) => lines.push(chunk) }
    );

    logger.info({
      req: { headers: { "x-dev-user": actor, "x-dev-role": "operator", "if-match": precondition } },
      headers: { "x-dev-user": actor, "x-dev-role": "operator", "if-match": precondition }
    });

    const serialized = lines.join("");
    expect(serialized).not.toContain(actor);
    expect(serialized).not.toContain(precondition);
  });

  it("does not echo raw browser errors in the synthetic smoke debug path", () => {
    const browserRunner = readFileSync(
      resolve(process.cwd(), "..", "web", "scripts", "caseproof-synthetic-staging-browser-smoke.mjs"),
      "utf8"
    );

    expect(browserRunner).toContain("Raw browser errors are suppressed");
    expect(browserRunner).not.toMatch(/error instanceof Error \? error\.stack/iu);
  });

  it("reduces operational failures to fixed metadata before Pino serialization", () => {
    const bearerSentinel = ["Bear", "er ", "header", ".payload", ".signature"].join("");
    const sensitiveError = new Error(
      "CPTRIAL-ABCDEFGHIJKLMNOPQRSTUVWX user@example.invalid 11111111-1111-4111-8111-111111111111"
    );
    sensitiveError.stack = `${bearerSentinel}\n${sensitiveError.message}`;
    const lines: string[] = [];
    const logger = pino(
      { level: "error", redact: [...APP_LOG_REDACTION_PATHS] },
      { write: (chunk: string) => lines.push(chunk) }
    );

    logger.error(
      buildSafeOperationalFailureMetadata("unhandled_request_failure", sensitiveError),
      "Unhandled request failure"
    );
    logger.error(
      buildSafeOperationalFailureMetadata("improvement_retention_maintenance_failure", "raw secret"),
      "Bounded improvement retention maintenance failed."
    );

    expect(lines).toHaveLength(2);
    const serialized = lines.join("");
    expect(serialized).not.toContain(sensitiveError.message);
    expect(serialized).not.toContain(bearerSentinel);
    expect(serialized).not.toContain("raw secret");
    expect(JSON.parse(lines[0]!)).toMatchObject({
      event: "unhandled_request_failure",
      failureKind: "error"
    });
    expect(JSON.parse(lines[1]!)).toMatchObject({
      event: "improvement_retention_maintenance_failure",
      failureKind: "non_error"
    });
  });
});
