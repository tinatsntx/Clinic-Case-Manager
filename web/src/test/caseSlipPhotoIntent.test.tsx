import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CaseSlipPhotoAid } from "../components/CaseSlipPhotoAid";
import { createApiClient } from "../api/client";

const file = (name = "synthetic.jpg") => new File(["synthetic-image"], name, { type: "image/jpeg" });
const result = { values: { doctor: "Synthetic Doctor" }, confidence_by_field: { doctor: 0.9 } };
const scanButton = () => screen.getByRole("button", { name: /scan photo and fill.*AI/i });
const select = (name?: string) => fireEvent.change(screen.getByLabelText(/Add case slip photo|Replace case slip photo/), {
  target: { files: [file(name)] }
});

describe("case-slip photo disclosure boundary", () => {
  let readers: { result: string; onload: (() => void) | null }[];

  beforeEach(() => {
    readers = [];
    vi.stubGlobal("fetch", vi.fn());
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.stubGlobal("FileReader", class {
      result = "data:image/jpeg;base64,c3ludGhldGlj";
      onload: (() => void) | null = null;
      readAsDataURL() { readers.push(this); }
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function finishPreparation() {
    await act(async () => { readers.splice(0).forEach((reader) => reader.onload?.()); });
  }

  it("does not encode or fetch on repeated selection, replacement, picker cancel or removal", async () => {
    const api = createApiClient({ baseUrl: "https://synthetic.invalid", getSession: () => null, authMode: "token", devAuthEnabled: false });
    render(<CaseSlipPhotoAid extractAvailable onExtract={api.extractCaseFields} onExtracted={vi.fn()} />);
    select();
    select("synthetic-replacement.jpg");
    fireEvent.change(screen.getByLabelText("Replace case slip photo"), { target: { files: [] } });
    expect(screen.getByAltText("Case slip reference photo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    select();
    await finishPreparation();
    expect(readers).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["remove", "replace", "reset", "unmount", "disable"])(
    "does not transmit an explicitly requested scan if %s happens during preparation", async (action) => {
      const onExtract = vi.fn().mockResolvedValue(result);
      const onExtracted = vi.fn();
      const props = { extractAvailable: true, onExtract, onExtracted, resetKey: 0 };
      const view = render(<CaseSlipPhotoAid {...props} />);
      select();
      fireEvent.click(scanButton());
      expect(readers).toHaveLength(1);
      if (action === "remove") fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
      if (action === "replace") select("synthetic-replacement.jpg");
      if (action === "reset") view.rerender(<CaseSlipPhotoAid {...props} resetKey={1} />);
      if (action === "unmount") view.unmount();
      if (action === "disable") view.rerender(<CaseSlipPhotoAid {...props} extractAvailable={false} />);
      await finishPreparation();
      expect(onExtract).not.toHaveBeenCalled();
      expect(onExtracted).not.toHaveBeenCalled();
    }
  );

  it.each(["remove", "replace", "reset", "unmount", "disable"])(
    "does not resend during transient retry after %s", async (action) => {
      vi.useFakeTimers();
      const onExtract = vi.fn().mockRejectedValue(new TypeError("synthetic failure"));
      const onExtracted = vi.fn();
      const props = { extractAvailable: true, onExtract, onExtracted, resetKey: 0 };
      const view = render(<CaseSlipPhotoAid {...props} />);
      select();
      fireEvent.click(scanButton());
      await finishPreparation();
      expect(onExtract).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("alert")).toHaveTextContent(/warming up/i);
      if (action === "remove") fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
      if (action === "replace") select("synthetic-replacement.jpg");
      if (action === "reset") view.rerender(<CaseSlipPhotoAid {...props} resetKey={1} />);
      if (action === "unmount") view.unmount();
      if (action === "disable") view.rerender(<CaseSlipPhotoAid {...props} extractAvailable={false} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(4_001); });
      expect(onExtract).toHaveBeenCalledTimes(1);
      expect(onExtracted).not.toHaveBeenCalled();
    }
  );

  it("requires a fresh explicit action for a replacement and ignores the prior response", async () => {
    let resolveFirst!: (value: typeof result) => void;
    const onExtract = vi.fn().mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValue(result);
    const onExtracted = vi.fn();
    render(<CaseSlipPhotoAid extractAvailable onExtract={onExtract} onExtracted={onExtracted} />);
    select();
    fireEvent.click(scanButton());
    await finishPreparation();
    select("synthetic-replacement.jpg");
    await act(async () => { resolveFirst(result); });
    expect(onExtracted).not.toHaveBeenCalled();
    expect(onExtract).toHaveBeenCalledTimes(1);
    const button = scanButton();
    // Both clicks land before React re-renders, so the second one reaches the in-flight guard.
    act(() => {
      button.click();
      button.click();
    });
    await finishPreparation();
    expect(onExtract).toHaveBeenCalledTimes(2);
    expect(onExtracted).toHaveBeenCalledTimes(1);
  });

  it("keeps a disabled selection local after enabling, then sends the explicit photo and draft", async () => {
    const onExtract = vi.fn().mockResolvedValue(result);
    const onExtracted = vi.fn();
    const props = { onExtract, onExtracted, currentDraftFields: { doctor: "Synthetic Hint" } };
    const view = render(<CaseSlipPhotoAid {...props} extractAvailable={false} />);
    select();
    expect(screen.queryByRole("button", { name: /scan photo/i })).not.toBeInTheDocument();
    view.rerender(<CaseSlipPhotoAid {...props} extractAvailable />);
    expect(onExtract).not.toHaveBeenCalled();
    expect(scanButton()).toHaveAccessibleDescription(/sends the photo and current form values.*OpenAI/i);
    fireEvent.click(scanButton());
    await finishPreparation();
    expect(onExtract).toHaveBeenCalledWith(expect.objectContaining({
      image_base64: "c3ludGhldGlj", draft_fields: { doctor: "Synthetic Hint" }
    }));
    expect(onExtracted).toHaveBeenCalledWith(result.values, result.confidence_by_field);
  });
});
