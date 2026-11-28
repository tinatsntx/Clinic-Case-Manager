import type { FastifyInstance } from "fastify";
import { exitWithFailure } from "./observability/failureCodes";

const shutdownTimeoutMs = 10_000;

export function installFatalErrorHandlers(): void {
  process.on("uncaughtException", () => exitWithFailure("process_uncaught_exception"));
  process.on("unhandledRejection", () => exitWithFailure("process_unhandled_rejection"));
}

export function installShutdownHandlers(app: FastifyInstance): void {
  let closing = false;
  app.addHook("onResponse", async () => {
    // A connection that was active at server.close() can become idle after its response.
    if (closing) app.server.closeIdleConnections();
  });
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => exitWithFailure("shutdown_timeout"), shutdownTimeoutMs);
    try {
      // Fastify stops accepting requests and drains active connections before onClose.
      await app.close();
    } catch {
      exitWithFailure("shutdown_failed");
    } finally {
      clearTimeout(deadline);
    }
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
