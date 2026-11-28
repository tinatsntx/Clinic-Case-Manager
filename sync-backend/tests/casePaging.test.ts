import { randomUUID } from "node:crypto";
import { afterAll, describe } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import type { SyncFeedEpoch } from "../src/db/types";
import { casePagingContract } from "./helpers/casePaging";

describe("in-memory case paging", () => {
  const epoch: SyncFeedEpoch = { feedEpoch: randomUUID(), reason: "initial" };
  const store = new MemoryCaseStore([], epoch);
  const app = buildApp({ config: testConfig(), store });

  afterAll(() => app.close());
  casePagingContract(() => ({
    app,
    store,
    advanceEpoch() {
      epoch.feedEpoch = randomUUID();
      epoch.reason = "restore_rebaseline";
    }
  }));
});
