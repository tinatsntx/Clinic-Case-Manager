import { afterAll, describe } from "vitest";
import { buildApp } from "../src/app";
import { testConfig } from "../src/config";
import { MemoryCaseStore } from "../src/db/memoryStore";
import { auditPagingContract } from "./helpers/auditPaging";

describe("in-memory audit paging", () => {
  const store = new MemoryCaseStore();
  const app = buildApp({ config: testConfig(), store });

  afterAll(() => app.close());
  auditPagingContract(() => ({ app, store }));
});
