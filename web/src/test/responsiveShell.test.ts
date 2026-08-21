import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

describe("responsive app shell", () => {
  it("does not force the document wider than a 320px viewport with a scrollbar", () => {
    const css = readFileSync(resolve(process.cwd(), "src/styles/app.css"), "utf8");
    const bodyRule = css.match(/body\s*\{(?<declarations>[^}]*)\}/)?.groups?.declarations;

    expect(bodyRule).toBeDefined();
    expect(bodyRule).toMatch(/min-width:\s*0\s*;/);
    expect(bodyRule).not.toMatch(/min-width:\s*320px\s*;/);
  });
});
