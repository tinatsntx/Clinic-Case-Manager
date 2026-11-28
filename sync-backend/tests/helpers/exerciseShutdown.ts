import { fork } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { expect } from "vitest";

export async function exerciseShutdown(signal: "SIGTERM" | "SIGINT", databaseUrl?: string) {
  const child = fork(resolve("tests/helpers/shutdownServer.ts"), [], {
    execArgv: ["--import", "tsx"],
    env: { ...process.env, CCM_SHUTDOWN_TEST_DATABASE_URL: databaseUrl ?? "" },
    stdio: ["ignore", "ignore", "pipe", "ipc"]
  });
  const timeout = AbortSignal.timeout(20_000);
  const exit = once(child, "exit");
  let stderr = "";
  child.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });
  const message = (stage: string) => Promise.race([
    once(child, "message", { signal: timeout }).then(([value]) => value, (error) => {
      throw new Error(`Shutdown fixture timed out at ${stage}.`, { cause: error });
    }),
    exit.then(([code]) => { throw new Error(`Shutdown fixture exited at ${stage} (${code}). ${stderr.trim()}`); })
  ]);

  try {
    const url = await message("listen");
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:/u);
    const requestStarted = message("active request");
    // Settle the promise even if the fixture fails before it tells us the request started.
    const active = fetch(`${url}/test/drain`, { signal: timeout }).catch((error: unknown) => error);
    expect(await requestStarted).toBe("request-started");

    const shutdownStarted = message("preClose");
    if (process.platform === "win32") child.send(signal);
    else child.kill(signal);
    expect(await shutdownStarted).toBe("shutdown-started");

    // A racing connection may get Fastify's 503 or be refused after server.close().
    const late = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2_000) }).catch(() => null);
    if (late) {
      expect(late.status).toBe(503);
      await late.text();
    }
    const storeClosed = message("store close");
    child.send("release-request");
    const response = await active;
    expect(response).toBeInstanceOf(Response);
    expect((response as Response).status).toBe(200);
    expect(await (response as Response).json()).toEqual({ drained: true });
    expect(await storeClosed).toBe("store-closed");
    expect(await exit).toEqual([0, null]);
    expect(stderr).toBe("");
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await exit;
  }
}
