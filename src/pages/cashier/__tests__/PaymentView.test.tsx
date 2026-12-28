import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { PaymentMethod } from "@/core/domain/entities/Cashier";
import { PaymentView } from "../PaymentView";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const methods = [
  new PaymentMethod({ id: "cash", tenantId: "t1", name: "Cash" }),
  new PaymentMethod({
    id: "local-member-card",
    tenantId: "",
    name: "Member Card",
    isLocalFallback: true,
  }),
];

const renderPaymentView = (
  props: Partial<ComponentProps<typeof PaymentView>> = {}
) =>
  render(
    <PaymentView
      methods={methods}
      selectedMethodId="cash"
      paymentAmount="10.5000"
      total="10.5000"
      isSplitMode={false}
      splitTenders={[]}
      onSelectMethod={vi.fn()}
      onPaymentAmountChange={vi.fn()}
      onOpenSplit={vi.fn()}
      onClosePay={vi.fn()}
      onAddTender={vi.fn()}
      onRemoveTender={vi.fn()}
      {...props}
    />
  );

describe("PaymentView", () => {
  it("opens bill options below the bill and toggles each charge independently", () => {
    const onChange = vi.fn();
    const onClosePay = vi.fn();
    renderPaymentView({
      onClosePay,
      billOptions: { includeTax: true, includeServiceCharge: true, isLoading: false, onChange },
    });
    const options = screen.getByRole("button", { name: "cashier.payment.options" });
    expect(options).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(options);
    expect(options).toHaveAttribute("aria-expanded", "true");
    const tax = screen.getByRole("checkbox", { name: "cashier.payment.includeTax" });
    const service = screen.getByRole("checkbox", { name: "cashier.payment.includeServiceCharge" });
    expect(tax).toBeChecked();
    expect(service).toBeChecked();
    fireEvent.click(tax);
    expect(onChange).toHaveBeenCalledWith("includeTax", false);
    fireEvent.click(service);
    expect(onChange).toHaveBeenCalledWith("includeServiceCharge", false);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(options).toHaveAttribute("aria-expanded", "false");
    expect(onClosePay).not.toHaveBeenCalled();
  });

  it("places the whole-bill FOC action beneath Options on the pay screen", () => {
    const onFocBill = vi.fn();
    renderPaymentView({
      billOptions: { includeTax: true, includeServiceCharge: true, isLoading: false, onChange: vi.fn() },
      focBill: { disabled: false, onClick: onFocBill },
    });

    const options = screen.getByRole("button", { name: "cashier.payment.options" });
    const focBill = screen.getByRole("button", { name: "cashier.focBill.button" });
    expect(options.parentElement?.querySelectorAll("button")[1]).toBe(focBill);
    fireEvent.click(focBill);
    expect(onFocBill).toHaveBeenCalledOnce();
  });

  it("announces quote loading and failure and prevents changes while payment is submitting", () => {
    renderPaymentView({
      isLoading: true,
      billOptions: { includeTax: false, includeServiceCharge: true, isLoading: true, error: "Offline", onChange: vi.fn() },
    });
    fireEvent.click(screen.getByRole("button", { name: "cashier.payment.options" }));
    expect(screen.getByRole("status")).toHaveTextContent("cashier.payment.updatingBill");
    expect(screen.getByRole("alert")).toHaveTextContent("cashier.payment.billOptionsError");
    expect(screen.getByRole("checkbox", { name: "cashier.payment.includeTax" })).toBeDisabled();
  });

  it("keeps the payment methods reachable when the member lookup takes vertical space", () => {
    renderPaymentView();

    const methodsGrid = screen.getByRole("button", { name: /memberCard/i }).parentElement;
    // At desktop widths the methods rail keeps its own scrolling…
    expect(methodsGrid).toHaveClass("min-[1100px]:min-h-40", "min-[1100px]:overflow-y-auto");
    expect(methodsGrid?.parentElement).toHaveClass(
      "min-w-0",
      "min-[1100px]:overflow-y-auto"
    );
    // …while a phone stacks the panes in one column that scrolls as a whole, so
    // the methods are never squeezed into slivers (shrink-0) or cut off.
    expect(methodsGrid?.parentElement).toHaveClass("shrink-0");
    expect(methodsGrid?.parentElement?.parentElement).toHaveClass(
      "flex",
      "overflow-y-auto"
    );
  });

  it("selects member card and can add a split tender", () => {
    const onSelectMethod = vi.fn();
    const onAddTender = vi.fn();
    const onOpenSplit = vi.fn();

    renderPaymentView({
      isSplitMode: true,
      onSelectMethod,
      onOpenSplit,
      onAddTender,
    });

    fireEvent.click(screen.getByRole("button", { name: /memberCard/i }));
    expect(onSelectMethod).toHaveBeenCalledWith("local-member-card");
    fireEvent.click(screen.getByRole("button", { name: "cashier.payment.split" }));
    expect(onOpenSplit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "cashier.payment.addTender" }));
    expect(onAddTender).toHaveBeenCalled();
  });

  it("closes the payment panel from the close button", () => {
    const onClosePay = vi.fn();

    renderPaymentView({ onClosePay });

    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.closePayTitle" })
    );
    expect(onClosePay).toHaveBeenCalledTimes(1);
  });

  it("opens split from the rail without closing it on a second tap", () => {
    const onOpenSplit = vi.fn();
    const onClosePay = vi.fn();

    const { rerender } = renderPaymentView({
      onOpenSplit,
      onClosePay,
    });

    fireEvent.click(screen.getByRole("button", { name: "cashier.payment.split" }));
    expect(onOpenSplit).toHaveBeenCalledTimes(1);

    rerender(
      <PaymentView
        methods={methods}
        selectedMethodId="cash"
        paymentAmount="10.5000"
        total="10.5000"
        isSplitMode
        splitTenders={[]}
        onSelectMethod={vi.fn()}
        onPaymentAmountChange={vi.fn()}
        onOpenSplit={onOpenSplit}
        onClosePay={onClosePay}
        onAddTender={vi.fn()}
        onRemoveTender={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "cashier.payment.split" }));
    expect(onOpenSplit).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.closePayTitle" })
    );
    expect(onClosePay).toHaveBeenCalledTimes(1);
  });

  it("asks before closing payment when split tenders exist", () => {
    const onClosePay = vi.fn();

    renderPaymentView({
      isSplitMode: true,
      paymentAmount: "4.0000",
      splitTenders: [
        {
          id: "t1",
          paymentMethodId: "cash",
          amount: "4.0000",
        },
      ],
      onClosePay,
    });

    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.closePayTitle" })
    );
    expect(onClosePay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "cashier.payment.keepSplit" }));
    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.closePayTitle" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.confirmCloseSplit" })
    );
    expect(onClosePay).toHaveBeenCalledTimes(1);
  });

  it("shows a covered state when split tenders match the bill", () => {
    renderPaymentView({
      isSplitMode: true,
      paymentAmount: "0.0000",
      splitTenders: [
        {
          id: "t1",
          paymentMethodId: "cash",
          amount: "10.5000",
        },
      ],
    });

    expect(screen.getByText("cashier.payment.splitCovered")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "cashier.payment.addTender" })
    ).toBeDisabled();
  });

  it("shows guest card lookup when member card is selected", () => {
    renderPaymentView({
      selectedMethodId: "local-member-card",
      memberCardLookup: {
        cardUid: "MC-001",
        guestName: "Ko Aung",
        walletNumber: "W-000041",
        balance: "88600",
        status: "ACTIVE",
        error: null,
        isLoading: false,
        nfcSupported: false,
        nfcActive: false,
        nfcError: null,
        onEnableNfc: vi.fn(),
        onCardUidChange: vi.fn(),
        onDetect: vi.fn(),
      },
    });

    expect(screen.getByText("cashier.payment.lookupMemberCard")).toBeInTheDocument();
    expect(screen.getByText("Ko Aung")).toBeInTheDocument();
    expect(screen.getByText("W-000041")).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "cashier.payment.tapMemberCard" })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.closeCardLookup" })
    );
    expect(screen.getByText("cashier.payment.reopenCardLookup")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "cashier.payment.reopenCardLookup" })
    );
    expect(
      screen.getByRole("dialog", { name: "cashier.payment.tapMemberCard" })
    ).toBeInTheDocument();
  });

  it("shows the guest card id on a split member-card tender", () => {
    renderPaymentView({
      isSplitMode: true,
      selectedMethodId: "local-member-card",
      splitTenders: [
        {
          id: "t1",
          paymentMethodId: "local-member-card",
          amount: "4.0000",
          guestCardId: "card-1",
        },
      ],
    });

    expect(screen.getByText(/card-1/)).toBeInTheDocument();
  });

  it("shows how the bill adds up, leaving out rows that come to nothing", () => {
    renderPaymentView({
      total: "44100.0000",
      breakdown: {
        subtotal: 56000, priceChange: -2000, promotion: 12000, foc: 0, itemDiscount: 0,
        billDiscount: 0, serviceCharge: 0, tax: 2100, includedTax: 0, tip: 0, total: 44100,
      },
    });
    expect(screen.getByText("cashier.breakdown.subtotal").nextSibling).toHaveTextContent("56,000");
    expect(screen.getByText("cashier.breakdown.priceDiscount").nextSibling).toHaveTextContent("−2,000");
    expect(screen.getByText("cashier.breakdown.promotion").nextSibling).toHaveTextContent("−12,000");
    expect(screen.getByText("cashier.breakdown.tax").nextSibling).toHaveTextContent("+2,100");
    expect(screen.queryByText("FOC")).not.toBeInTheDocument();
    expect(screen.queryByText("Service charge")).not.toBeInTheDocument();
  });
});
