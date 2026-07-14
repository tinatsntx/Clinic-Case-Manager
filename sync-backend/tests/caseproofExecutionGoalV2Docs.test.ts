import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

function readRepoFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("CaseProof execution goal V2 docs", () => {
  it("makes the capability-first goal authoritative ahead of historical slice instructions", () => {
    const masterGoal = readRepoFile("MASTER_GOAL_PROMPT.md");
    const activeGoalIndex = masterGoal.indexOf("## Active Goal V2");
    const historicalGoalIndex = masterGoal.indexOf("## Historical Goal V1");

    expect(activeGoalIndex).toBeGreaterThanOrEqual(0);
    expect(historicalGoalIndex).toBeGreaterThan(activeGoalIndex);

    const activeGoal = masterGoal.slice(activeGoalIndex, historicalGoalIndex);
    expect(activeGoal).toContain("cohesive user-workflow missions, not micro-slices");
    expect(activeGoal).toContain("synthetic-only read and write APIs");
    expect(activeGoal).toContain("Production remains disabled");
    expect(activeGoal).toContain("Dashboard navigation, Patients list, and patient detail/drill-in");
    expect(activeGoal).toContain("A new passive panel, focus-only link");
  });

  it("aligns the vision and short loop contract with capability graduation", () => {
    const vision = readRepoFile("VISION.md");
    const loop = readRepoFile("CODEX_AUTONOMOUS_LOOP.md");

    expect(vision).toContain("## Capability Graduation And Product Shape");
    expect(vision).toContain("production-fail-closed gates");
    expect(vision).toContain("Production data, production flags, external delivery");
    expect(loop).toContain("Active Goal V2 is the authoritative execution prompt");
    expect(loop).toContain("Passive mockups and closed controls alone do not satisfy completion");
  });

  it("puts a current Goal V2 capsule before historical packet and handoff entries", () => {
    const packet = readRepoFile(".codex/mastermind-packet.md");
    const handoff = readRepoFile("CHATGPT_CODEX_HANDOFF.md");
    const packetHead = packet.slice(
      packet.indexOf("## Active Mission Capsule - Goal V2"),
      packet.indexOf("\n## Historical", packet.indexOf("## Active Mission Capsule - Goal V2"))
    );
    const handoffHead = handoff.slice(
      handoff.indexOf("## 2026-07-12 Active Goal V2 Handoff"),
      handoff.indexOf("\n## Historical", handoff.indexOf("## 2026-07-12 Active Goal V2 Handoff"))
    );

    expect(packetHead).toContain("## Active Mission Capsule - Goal V2");
    expect(packetHead).toContain("Proven onboarding baseline");
    expect(packetHead).toContain("M2 is closed at commit");
    expect(packetHead).toContain("independent participant completion");
    expect(packetHead).toContain("current synthetic manual-code lifecycle now includes in-app acceptance");
    expect(packetHead).toContain("role-aware Trial Home");
    expect(packet).toContain("dd87aad0404f819bd0730e069f166e2477d24d12");
    expect(packet).toContain("exact-SHA Web Sync CI run `29353083919` passed all six jobs");
    expect(handoffHead).toContain("## 2026-07-12 Active Goal V2 Handoff");
    expect(handoffHead).toContain("Historical slice entries below are provenance");
    expect(handoffHead).toContain("M2 is closed at commit");
    expect(handoffHead).toContain("current internal synthetic manual-code lifecycle includes in-app acceptance");
    expect(handoffHead).toContain("direct Playwright browser rehearsal");
    expect(handoff).toContain("role-aware Trial Home");
    expect(handoff).toContain("dd87aad0404f819bd0730e069f166e2477d24d12");
  });
});
