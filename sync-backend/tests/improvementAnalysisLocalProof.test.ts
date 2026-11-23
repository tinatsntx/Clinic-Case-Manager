import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs dev-only proof script without type declarations
import { guardEnvironment, isLoopbackServerAddress, verifyConnectedDatabase } from "../scripts/improvement-analysis-local-proof.mjs";

const localUrl = "postgres://synthetic:dummy@127.0.0.1:5544/ccm_improvement_proof";

function env(overrides: Record<string, string | undefined> = {}) {
  return { IMPROVEMENT_PROOF_DISPOSABLE_DB: "yes", NODE_ENV: "development", DATABASE_URL: localUrl, ...overrides };
}

function fakeClient(row: Record<string, unknown>) {
  return { query: async () => ({ rows: [row] }) };
}

describe("improvement analysis local proof guards", () => {
  it("accepts only an explicitly disposable, loopback, named database outside production", () => {
    expect(guardEnvironment(env())).toBeNull();
    expect(guardEnvironment(env({ IMPROVEMENT_PROOF_DISPOSABLE_DB: undefined }))).toMatch(/DISPOSABLE/u);
    expect(guardEnvironment(env({ NODE_ENV: "production" }))).toMatch(/production/u);
    expect(guardEnvironment(env({ DATABASE_URL: "postgres://u:p@db.example.test:5432/x" }))).toMatch(/localhost/u);
    expect(guardEnvironment(env({ DATABASE_URL: `${localUrl}?host=/tmp` }))).toMatch(/query/u);
    expect(guardEnvironment(env({ DATABASE_URL: "postgres://u:p@127.0.0.1:5544/" }))).toMatch(/database/u);
  });

  it("treats only a Unix socket (NULL) or loopback as a local server address", () => {
    for (const address of [null, "127.0.0.1/32", "127.0.0.1", "::1/128", "::ffff:127.0.0.1"]) {
      expect(isLoopbackServerAddress(address)).toBe(true);
    }
    for (const address of ["10.0.0.5/32", "192.168.1.20", "203.0.113.7/32", "2001:db8::1/128", "not-an-ip"]) {
      expect(isLoopbackServerAddress(address)).toBe(false);
    }
  });

  it("refuses a forwarded non-loopback server or a different database after connecting", async () => {
    expect(await verifyConnectedDatabase(fakeClient({ server_addr: "127.0.0.1/32", database_name: "ccm_improvement_proof" }), localUrl)).toBeNull();
    expect(await verifyConnectedDatabase(fakeClient({ server_addr: null, database_name: "ccm_improvement_proof" }), localUrl)).toBeNull();
    expect(
      await verifyConnectedDatabase(fakeClient({ server_addr: "10.20.30.40/32", database_name: "ccm_improvement_proof" }), localUrl)
    ).toMatch(/not a Unix socket or loopback/u);
    expect(await verifyConnectedDatabase(fakeClient({ server_addr: "127.0.0.1/32", database_name: "other_db" }), localUrl)).toMatch(
      /does not match/u
    );
  });
});
