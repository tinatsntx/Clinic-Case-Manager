import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { createPostgresPool } from "../src/db/pool";
import { exerciseShutdown } from "./helpers/exerciseShutdown";

it("logs a bounded pool failure without crashing or passing along the error", async () => {
  const log = vi.fn();
  const pool = createPostgresPool({}, log);
  try {
    pool.emit("error", new Error("LOGSENTINEL-POOL-DETAIL"));
    expect(log).toHaveBeenCalledExactlyOnceWith({
      component: "database", operation: "pool", failureCode: "database_pool_error"
    });
    expect(process.exitCode).toBeUndefined();
  } finally {
    await pool.end();
  }
});

it("handles a client error while pg-pool has no idle listener attached", async () => {
  const log = vi.fn();
  const pool = createPostgresPool({}, log);
  try {
    const client = new EventEmitter();
    pool.emit("connect", client);
    client.emit("error", new Error("LOGSENTINEL-CLIENT-DETAIL"));
    expect(log).toHaveBeenCalledExactlyOnceWith({
      component: "database", operation: "pool", failureCode: "database_client_error"
    });
  } finally {
    await pool.end();
  }
});

it.each([
  ["setImmediate(() => { throw error; })", "process_uncaught_exception"],
  ["void Promise.reject(error)", "process_unhandled_rejection"]
])("exits promptly with one bounded line for %s", (trigger, failureCode) => {
  const result = spawnSync(process.execPath, ["--import", "tsx", "-e", `
    require("./src/serverLifecycle.ts").installFatalErrorHandlers();
    const error = new Error("LOGSENTINEL-PROCESS-DETAIL");
    error.stack = "LOGSENTINEL-PROCESS-STACK";
    setInterval(() => {}, 60_000);
    ${trigger};
  `], { encoding: "utf8", timeout: 5_000 });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(JSON.parse(result.stderr)).toEqual({ component: "server", operation: "run", failureCode });
});

it.each(["SIGTERM", "SIGINT"] as const)("drains active HTTP requests and closes stores on %s", async (signal) => {
  await exerciseShutdown(signal);
}, 30_000);
