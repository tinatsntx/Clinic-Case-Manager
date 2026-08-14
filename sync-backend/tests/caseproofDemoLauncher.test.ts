import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { main } from "../../scripts/caseproof-demo.mjs";
import { SYNTHETIC_STAGING_LABEL } from "../../scripts/web-sync-caseproof-synthetic-staging-smoke.mjs";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

interface SpawnCall {
  executable: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

function fakeSpawn(calls: SpawnCall[], exitCode = 0) {
  return (executable: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
    calls.push({ executable, args, env: options.env });
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("close", exitCode));
    return child;
  };
}

describe("CaseProof demo launcher", () => {
  it("supplies the synthetic safety label so the reviewer does not have to", async () => {
    const calls: SpawnCall[] = [];

    const code = await main(["start"], fakeSpawn(calls) as never);

    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args[1]).toBe("up");
    expect(calls[0]!.args[0]).toMatch(/web-sync-caseproof-synthetic-staging\.mjs$/u);
    expect(calls[0]!.env.CASEPROOF_SYNTHETIC_STAGING_LABEL).toBe(SYNTHETIC_STAGING_LABEL);
  });

  it("maps stop and reset onto the isolated lifecycle commands", async () => {
    const stopCalls: SpawnCall[] = [];
    const resetCalls: SpawnCall[] = [];

    expect(await main(["stop"], fakeSpawn(stopCalls) as never)).toBe(0);
    expect(await main(["reset"], fakeSpawn(resetCalls) as never)).toBe(0);

    expect(stopCalls[0]!.args[1]).toBe("down");
    expect(resetCalls[0]!.args[1]).toBe("reset");
  });

  it("rejects unknown commands instead of guessing", async () => {
    const calls: SpawnCall[] = [];

    expect(await main(["deploy"], fakeSpawn(calls) as never)).toBe(2);
    expect(await main(["start", "extra"], fakeSpawn(calls) as never)).toBe(2);
    expect(calls).toHaveLength(0);
  });

  it("propagates lifecycle failure instead of reporting a running demo", async () => {
    const calls: SpawnCall[] = [];

    expect(await main(["start"], fakeSpawn(calls, 2) as never)).toBe(2);
  });

  it("keeps the demo stack synthetic-only with packet readiness visible", () => {
    const compose = readFileSync(
      resolve(repoRoot, "docker-compose.web-sync.synthetic-staging.yml"),
      "utf8"
    );

    expect(compose).toContain('CASEPROOF_PACKET_READINESS_ENABLED: "true"');
    expect(compose).toContain('SEED_SYNTHETIC_DATA: "true"');
    // Outbound and production-shaped behaviour stays closed in the demo.
    expect(compose).toContain('CASEPROOF_EXTERNAL_EXCHANGE_ENABLED: "false"');
    expect(compose).toContain('AI_EXTRACT_ENABLED: "false"');
    expect(compose).not.toContain('CASEPROOF_HOSTED_HUMAN_TRIAL_ENABLED: "true"');
  });
});
