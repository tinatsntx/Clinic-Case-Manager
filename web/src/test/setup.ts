import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

afterEach(() => {
  window.history.replaceState({}, "", "/");
});
