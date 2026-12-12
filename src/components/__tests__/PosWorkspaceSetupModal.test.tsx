import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PosWorkspaceSetupModal } from "../PosWorkspaceSetupModal";
import type { CurrentShift } from "@/core/domain/entities/Shift";

vi.mock("@/components/shift/shiftApi", () => ({
  shiftApi: () => ({ summary: () => new Promise(() => undefined) }),
  money: (value: number) => String(value),
  errorText: (_: unknown, fallback: string) => fallback,
}));

vi.mock("@/components/shift/useShiftPrinter", () => ({
  useShiftPrinter: () => vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => (values?.name ? `${key}:${values.name}` : key),
  }),
}));

const till = (over: Partial<CurrentShift> = {}): CurrentShift => ({
  registerId: "reg-1",
  registerName: "Front desk",
  shiftRule: "PER_LOGIN",
  sellsAt: ["BAR", "KTV", "SPA"],
  shift: null,
  dueAt: null,
  overdue: false,
  lastClosedAt: null,
  ...over,
});

const renderModal = (props: Partial<Parameters<typeof PosWorkspaceSetupModal>[0]> = {}) => {
  const handlers = {
    onOpenSession: vi.fn(),
    onReplaceEmptyShift: vi.fn(),
    onShiftClosed: vi.fn(),
    onContinue: vi.fn(),
  };
  render(
    <PosWorkspaceSetupModal
      open
      inventoryLocations={[{ id: "loc-1", name: "Main" } as never]}
      activeLocationId="loc-1"
      posRegisters={[{ id: "reg-1", name: "Front desk", code: "R1" } as never]}
      activePosRegisterId="reg-1"
      activePosSessionId=""
      isLoading={false}
      currentShift={till()}
      recentCloseAt={null}
      onLocationChange={vi.fn()}
      onRegisterChange={vi.fn()}
      {...handlers}
      {...props}
    />
  );
  return handlers;
};

describe("PosWorkspaceSetupModal shifts", () => {
  it("opens a free till's shift with one tap", () => {
    const { onOpenSession } = renderModal();
    fireEvent.click(screen.getByText("shift.openButton"));
    expect(onOpenSession).toHaveBeenCalled();
  });

  it("names whoever has the till and offers to close their shift", () => {
    renderModal({
      currentShift: till({
        shift: {
          id: "shift-9",
          openedAt: "2026-10-07T08:00:00Z",
          openingCashFloat: 30000,
          cashierId: "user-9",
          cashierName: "Ma Aye",
          isEmpty: false,
        },
      }),
    });

    expect(screen.getByText("shift.openBy:Ma Aye")).toBeInTheDocument();
    expect(screen.getByText("shift.openButton").closest("button")).toBeDisabled();
    fireEvent.click(screen.getByText("shift.closeTheirs"));
    expect(screen.getByRole("dialog", { name: "shift.endShift" })).toBeInTheDocument();
  });

  it("closes someone else's empty shift and starts yours with one tap", () => {
    const { onReplaceEmptyShift } = renderModal({
      currentShift: till({
        shift: {
          id: "shift-9",
          openedAt: "2026-12-07T16:39:00Z",
          openingCashFloat: 0,
          cashierId: "user-9",
          cashierName: "Zin Ko Ko Htet",
          isEmpty: true,
        },
      }),
    });

    expect(screen.queryByText("shift.closeTheirs")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("shift.replaceEmpty"));
    expect(onReplaceEmptyShift).toHaveBeenCalledWith("shift-9");
    expect(screen.queryByRole("dialog", { name: "shift.endShift" })).not.toBeInTheDocument();
  });

  it("says when the device's shift was just closed, and still lets you open one", () => {
    const { onOpenSession } = renderModal({
      currentShift: till({ lastClosedAt: "2026-12-07T16:34:00Z" }),
      recentCloseAt: "2026-12-07T16:34:00Z",
    });

    expect(screen.getByText("shift.closedAt")).toBeInTheDocument();
    expect(screen.queryByText("shift.openHint")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("shift.openButton"));
    expect(onOpenSession).toHaveBeenCalled();
  });

  it("stops a daily shift whose day is over until the day is closed", () => {
    const { onContinue } = renderModal({
      activePosSessionId: "shift-1",
      currentShift: till({ shiftRule: "DAILY", overdue: true, dueAt: "2026-10-07T08:00:00Z" }),
    });

    expect(screen.getByText("shift.dayOver")).toBeInTheDocument();
    fireEvent.click(screen.getByText("cashier.pos.continue"));
    expect(onContinue).not.toHaveBeenCalled();
  });

  it("lists tills by name only, in name order", () => {
    renderModal({
      posRegisters: [
        { id: "reg-2", name: "Bar counter", code: "R02" },
        { id: "reg-1", name: "Front desk", code: "R01" },
      ] as never,
    });

    const labels = screen.getAllByRole("option").map((option) => option.textContent ?? "");

    expect(labels).toContain("Front desk");
    expect(labels).toContain("Bar counter");
    expect(screen.queryByText("Front desk (R01)")).toBeNull();
    expect(labels.some((label) => /\(R\d+\)/.test(label))).toBe(false);
    expect(labels.indexOf("Bar counter")).toBeLessThan(labels.indexOf("Front desk"));
  });

  it("locks the dialog and says it is loading while the workspace resolves", () => {
    renderModal({ isLoading: true });

    expect(screen.getByRole("status")).toHaveTextContent("common.loading");
    expect(screen.getByLabelText("cashier.location")).toBeDisabled();
    expect(screen.getByLabelText("cashier.pos.register")).toBeDisabled();
    expect(screen.getByText("shift.openButton").closest("button")).toBeDisabled();
    expect(screen.getByText("cashier.pos.continue").closest("button")).toBeDisabled();
  });
});
