import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { configure } from "@testing-library/react";

// CI runners have rendered async UI just past Testing Library's 1 s default
// (WEB-08 settings form, the WEB-16 replay notice). Wait longer for find*/waitFor.
configure({ asyncUtilTimeout: 3000 });

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

afterEach(() => {
  window.history.replaceState({}, "", "/");
});
