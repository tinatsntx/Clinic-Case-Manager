import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import { CaseFormPage } from "../pages/CaseFormPage";
import type { ExtractResponse } from "../types";

// Expose the form's photo reset signal and synthetic scan result, without a camera.
vi.mock("../components/CaseSlipPhotoAid", () => ({
  EXTRACTABLE_FIELDS: ["patient_id", "doctor", "case_type"],
  CaseSlipPhotoAid: ({ resetKey, onExtracted }: {
    resetKey: number;
    onExtracted: (values: ExtractResponse["values"], confidence: ExtractResponse["confidence_by_field"]) => void;
  }) => <button onClick={() => onExtracted({ patient_id: "SYNTHETIC, S9011", doctor: "Synthetic Provider", case_type: "Crown" }, {})}>
    Synthetic photo reset {resetKey}
  </button>
}));

afterEach(cleanup);

describe("case form preservation", () => {
  it.each(["rejected", "not-saved"])("keeps entered fields, photo and scan metadata after %s save", async (outcome) => {
    const onSubmit = outcome === "rejected"
      ? vi.fn().mockRejectedValueOnce(new Error("synthetic failure")).mockResolvedValue(true)
      : vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<AuthProvider authMode="token" initialSession={{ userId: "synthetic", role: "operator", authMode: "dev", backendVerified: true }}>
      <CaseFormPage cases={[]} turnaroundSettings={{ defaultWorkdays: 11, caseTypeOverrides: {}, caseTypeLabels: {} }}
        conflict={null} onSubmit={onSubmit} onCancel={() => {}} />
    </AuthProvider>);
    await userEvent.click(screen.getByRole("button", { name: "Synthetic photo reset 0" }));
    await userEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    expect(await screen.findByRole("button", { name: /^Save$/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Synthetic photo reset 0" })).toBeInTheDocument();
    expect(screen.getByText("Some fields were filled from the scan.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Patient identifier/)).toHaveValue("SYNTHETIC, S9011");
    expect(screen.getByLabelText(/^Provider/)).toHaveValue("Synthetic Provider");
    expect(screen.getByLabelText(/^Case type/)).toHaveValue("Crown");
    if (outcome === "rejected") expect(screen.getByRole("alert")).toHaveTextContent("Your entries are still here");

    await userEvent.click(screen.getByRole("button", { name: /^Save$/ }));
    await screen.findByRole("button", { name: "Synthetic photo reset 1" });
    expect(screen.queryByText("Some fields were filled from the scan.")).not.toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
});
