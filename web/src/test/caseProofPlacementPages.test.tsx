import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultCdlTurnaroundRuleSettings } from "../domain/cdlTurnaroundPolicy";
import { DashboardPage } from "../pages/DashboardPage";
import { ExecutiveReportPage } from "../pages/ExecutiveReportPage";

function expectCaseProofAbsent(container: HTMLElement) {
  expect(container.textContent).not.toMatch(/CaseProof/i);
  expect(screen.queryByRole("region", { name: /CaseProof/i })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /CaseProof/i })).not.toBeInTheDocument();
}

describe("CaseProof page placement boundaries", () => {
  it("keeps the Dashboard directly mounted surface CaseProof-free", () => {
    const { container } = render(
      <DashboardPage
        cases={[]}
        turnaroundSettings={defaultCdlTurnaroundRuleSettings()}
        health={{ ok: true, service: "sync-backend", time: "2026-07-04T12:00:00.000Z" }}
        iphoneDashboardSnapshot={null}
        lastRefreshedAt={null}
        stale={false}
        onOpenCase={vi.fn()}
        onOpenCaseQueue={vi.fn()}
        onOpenLab={vi.fn()}
        onOpenPatients={vi.fn()}
        onOpenExecutiveReport={vi.fn()}
        onOpenReports={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Clinic Case Manager" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open synced patients" })).toBeInTheDocument();
    expectCaseProofAbsent(container);
  });

  it("keeps the Executive Report directly mounted surface CaseProof-free", () => {
    const { container } = render(
      <ExecutiveReportPage cases={[]} iphoneDashboardSnapshot={null} turnaroundSettings={defaultCdlTurnaroundRuleSettings()} />
    );

    expect(screen.getByRole("heading", { name: "Executive Report" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Executive report preview" })).toBeInTheDocument();
    expectCaseProofAbsent(container);
  });
});
