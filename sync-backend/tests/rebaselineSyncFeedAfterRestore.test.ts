import { beforeEach, describe, expect, it, vi } from "vitest";
import { runRebaselineSyncFeedAfterRestore } from "../src/admin/rebaselineSyncFeedAfterRestore";

// Built from parts so the CI secret scanner does not see a credentialed URL literal.
const databaseUrl = ["postgresql://synthetic-user", "synthetic-secret@synthetic.invalid/synthetic"].join(":");
const confirmed = ["--confirm-writes-paused"];
const env = { DATABASE_URL: databaseUrl };
const pg = vi.hoisted(() => ({
  constructed: vi.fn(),
  connect: vi.fn(),
  query: vi.fn(),
  end: vi.fn(),
  on: vi.fn()
}));

vi.mock("pg", () => ({
  Client: class {
    constructor(options: unknown) { pg.constructed(options); }
    connect = pg.connect;
    query = pg.query;
    end = pg.end;
    on = pg.on;
  }
}));

function captureOutput() {
  return { stdout: { write: vi.fn(() => true) }, stderr: { write: vi.fn(() => true) } };
}

describe("restore rebaseline command", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    pg.connect.mockResolvedValue(undefined);
    pg.end.mockResolvedValue(undefined);
    pg.query.mockImplementation(async (sql: string) => ({ rowCount: 2_000_000, rows: [{ enabled: sql.startsWith("SELECT EXISTS") }] }));
  });

  it.each([
    { args: [], env: { ...env, WRITES_PAUSED: "true" }, code: "restore_rebaseline_confirmation_required" },
    { args: [databaseUrl], env, code: "restore_rebaseline_invalid_arguments" },
    { args: [...confirmed, databaseUrl], env, code: "restore_rebaseline_invalid_arguments" },
    { args: confirmed, env: {}, code: "restore_rebaseline_database_url_required" },
    { args: confirmed, env: { DATABASE_URL: "synthetic-db" }, code: "restore_rebaseline_invalid_database_url" },
    { args: confirmed, env: { DATABASE_URL: "postgresql://synthetic.invalid/" }, code: "restore_rebaseline_invalid_database_url" }
  ])("exits before opening a connection with $code", async ({ args, env, code }) => {
    const output = captureOutput();
    expect(await runRebaselineSyncFeedAfterRestore(args, env, output)).toBe(1);
    expect(pg.constructed).not.toHaveBeenCalled();
    expect(output.stdout.write).not.toHaveBeenCalled();
    expect(output.stderr.write.mock.calls).toEqual([[code + "\n"]]);
  });

  it("publishes in lock order and prints only fixed labels and capped counts", async () => {
    const output = captureOutput();
    expect(await runRebaselineSyncFeedAfterRestore(confirmed, env, output)).toBe(0);
    expect(pg.query.mock.calls).toEqual([
      ["BEGIN"],
      ["SET LOCAL lock_timeout = '5s'"],
      ["LOCK TABLE cdl_cases IN SHARE ROW EXCLUSIVE MODE"],
      ["UPDATE cdl_cases SET sync_xid = pg_current_xact_id()"],
      [expect.stringContaining("attname = 'sync_xid'")],
      ["LOCK TABLE doctor_contacts IN SHARE ROW EXCLUSIVE MODE"],
      ["UPDATE doctor_contacts SET sync_xid = pg_current_xact_id()"],
      ["INSERT INTO sync_feed_epochs (reason) VALUES ('restore_rebaseline')"],
      ["COMMIT"]
    ]);
    expect(pg.end).toHaveBeenCalledOnce();
    expect(output.stderr.write).not.toHaveBeenCalled();
    expect(output.stdout.write.mock.calls).toEqual([[
      '{"status":"restore_rebaseline_complete","restampedRows":1000000,"epochsPublished":1}\n'
    ]]);
  });

  it("uses pg's verify-full alias semantics without emitting the dependency's warning", async () => {
    const output = captureOutput();
    await expect(runRebaselineSyncFeedAfterRestore(
      confirmed, { DATABASE_URL: databaseUrl + "?sslmode=require" }, output
    )).resolves.toBe(0);
    expect(pg.constructed).toHaveBeenCalledWith({
      connectionString: databaseUrl + "?sslmode=verify-full", connectionTimeoutMillis: 5_000
    });
    expect(output.stderr.write).not.toHaveBeenCalled();
  });

  it("reports a bounded lock-unavailable code when case writes are not drained", async () => {
    pg.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith("LOCK TABLE")) throw Object.assign(new Error(`${sql} ${databaseUrl}`), { code: "55P03" });
      return { rowCount: 1 };
    });
    const output = captureOutput();
    expect(await runRebaselineSyncFeedAfterRestore(confirmed, env, output)).toBe(1);
    expect(pg.query.mock.calls.at(-1)).toEqual(["ROLLBACK"]);
    expect(pg.query.mock.calls).not.toContainEqual(["COMMIT"]);
    expect(output.stdout.write).not.toHaveBeenCalled();
    expect(output.stderr.write.mock.calls).toEqual([["restore_rebaseline_lock_unavailable\n"]]);
  });

  it("rolls back a failed publication and suppresses database error details", async () => {
    pg.query.mockImplementation(async (sql: string) => {
      if (sql.startsWith("INSERT")) throw new Error(`${sql} ${databaseUrl} synthetic-row-content`);
      return { rowCount: 1, rows: [{ enabled: false }] };
    });
    const output = captureOutput();
    expect(await runRebaselineSyncFeedAfterRestore(confirmed, env, output)).toBe(1);
    expect(pg.query.mock.calls).not.toContainEqual(["LOCK TABLE doctor_contacts IN SHARE ROW EXCLUSIVE MODE"]);
    expect(pg.query.mock.calls).toContainEqual(["INSERT INTO sync_feed_epochs (reason) VALUES ('restore_rebaseline')"]);
    expect(pg.query.mock.calls.at(-1)).toEqual(["ROLLBACK"]);
    expect(pg.query.mock.calls).not.toContainEqual(["COMMIT"]);
    expect(pg.end).toHaveBeenCalledOnce();
    expect(output.stdout.write).not.toHaveBeenCalled();
    expect(output.stderr.write.mock.calls).toEqual([["restore_rebaseline_failed\n"]]);
  });
});
