import { rename } from "node:fs/promises";
import { resolve } from "node:path";

const dist = resolve(process.cwd(), "dist");
await rename(resolve(dist, "caseproof-tester.html"), resolve(dist, "index.html"));
