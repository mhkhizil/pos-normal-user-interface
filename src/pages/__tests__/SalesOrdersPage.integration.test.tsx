import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SalesOrdersPage } from "../SalesOrdersPage";

const mocks = vi.hoisted(() => ({
  fetchOrders: vi.fn(),
  fetchOrderById: vi.fn(),
  fetchOrderLines: vi.fn(),
  createOrder: vi.fn(),
  deleteOrder: vi.fn(),
  printReceipt: vi.fn().mockResolvedValue(undefined),
  selectedOrder: null as Record<string, unknown> | null,
  orderLines: [] as Record<string, unknown>[],
  sellsAt: ["BAR", "KTV", "SPA"] as string[],
  orders: null as Record<string, unknown>[] | null,
}));

const order = {
  id: "order-1",
  tenantId: "tenant-1",
  locationId: "location-1",
  orderNumber: "SO-001",
  salesChannel: "POS",
  serviceType: "DINE_IN",
  status: "DRAFT",
  subtotal: "10.0000",
  totalDiscount: "0.0000",
  totalTax: "0.0000",
  grandTotal: "10.0000",
  customerName: "Jane Doe",
  itemSummary: "Coffee",
  itemCount: 1,
  place: { kind: "TABLE", number: "T-05", openedAt: "2026-01-01T00:00:00.000Z" },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      const labels: Record<string, string> = {
        "salesOrders.tabs.open": "Open",
        "salesOrders.tabs.completed": "Completed",
        "salesOrders.tabs.voided": "Voided",
        "salesOrders.search": "Search order number, customer, or item",
        "salesOrders.create": "Create sales order",
        "salesOrders.empty": "No orders yet",
        "salesOrders.detailTitle": "Sales order",
        "salesOrders.lines": "Items",
        "salesOrders.noLines": "No items on this order",
        "salesOrders.walkIn": "Walk-in",
        "salesOrders.total": "Total",
        "cashier.serviceTypes.dineIn": "Dine In",
        "salesOrders.created": `Order ${options?.number ?? ""} created`,
        "common.delete": "Delete",
        "common.cancel": "Cancel",
      };
      return labels[key] || key;
    },
  }),
}));

vi.mock("@/core/presentation/hooks/useVenueSetting", () => ({
  useVenueSetting: () => ({ taxShown: { BAR: true, SPA: true, KTV: true } }),
}));

vi.mock("../salesOrders/EditOrderDialog", () => ({
  EditOrderDialog: () => null,
}));

vi.mock("@/lib/i18n/formatters", () => ({
  useDateFormatter: () => ({
    formatDateTime: (value: string) => value,
  }),
  useNumberFormatter: () => ({
    formatCurrency: (value: number) => `$${value.toFixed(2)}`,
  }),
}));

vi.mock("@/core/presentation/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "user-1", tenantId: "tenant-1" },
  }),
}));

vi.mock("@/core/presentation/hooks/usePosWorkspace", () => ({
  usePosWorkspace: () => ({
    activeLocationId: "location-1",
    activePosRegisterId: "register-1",
    currentShift: { sellsAt: mocks.sellsAt },
  }),
}));

vi.mock("@/core/presentation/hooks/useExtraFees", () => ({
  useExtraFees: () => ({ fees: [], isFeeLine: () => false }),
}));

vi.mock("@/core/presentation/hooks/useWorkingHostesses", () => ({
  useWorkingHostesses: () => ({ hostesses: [], load: () => Promise.resolve() }),
}));

vi.mock("@/core/presentation/hooks/useRoomText", () => ({
  useRoomText: () => (key: string) => key,
}));

vi.mock("@/core/presentation/hooks/usePrinterConnection", () => ({
  usePrinterConnection: () => ({
    printReceipt: mocks.printReceipt,
    printKitchen: vi.fn().mockResolvedValue([]),
  }),
}));

vi.mock("@/core/presentation/hooks/useSalesOrderManagement", () => ({
  useSalesOrderManagement: () => ({
    orders: mocks.orders ?? [order],
    page: 1,
    totalPages: 1,
    selectedOrder: mocks.selectedOrder,
    orderLines: mocks.orderLines,
    isLoading: false,
    error: null,
    fetchOrders: mocks.fetchOrders,
    fetchOrderById: mocks.fetchOrderById,
    fetchOrderLines: mocks.fetchOrderLines,
    createOrder: mocks.createOrder,
    deleteOrder: mocks.deleteOrder,
    updateOrder: vi.fn(),
    addOrderLine: vi.fn(),
    updateOrderLine: vi.fn(),
    deleteOrderLine: vi.fn(),
    fireOrderLine: vi.fn(),
    readyOrderLine: vi.fn(),
    serveOrderLine: vi.fn(),
    voidOrderLine: vi.fn(),
    compOrderLine: vi.fn(),
    previewOrderEdit: vi.fn(),
    editOrder: vi.fn(),
    fetchOrderEdits: vi.fn().mockResolvedValue([]),
    clearSelectedOrder: vi.fn(),
    clearError: vi.fn(),
  }),
}));

describe("SalesOrdersPage integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectedOrder = null;
    mocks.orderLines = [];
    mocks.sellsAt = ["BAR", "KTV", "SPA"];
    mocks.orders = null;
    mocks.fetchOrders.mockResolvedValue({
      orders: [order],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    mocks.fetchOrderById.mockResolvedValue(order);
    mocks.fetchOrderLines.mockResolvedValue({ lines: [] });
    mocks.createOrder.mockResolvedValue(order);
  });

  it("loads orders and creates a draft sales order", async () => {
    render(<SalesOrdersPage />);

    await waitFor(() => expect(mocks.fetchOrders).toHaveBeenCalled());
    expect(screen.getByText("SO-001")).toBeInTheDocument();
    expect(screen.getByText("salesOrders.tableNumber")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "salesOrders.printCheckout" })).not.toBeInTheDocument();
    expect(screen.getByText("$10.00")).toBeInTheDocument();
    expect(screen.getByText(/Jane Doe · Dine In · Coffee/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Create sales order" })
    );

    await waitFor(() =>
      expect(mocks.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: "tenant-1",
          locationId: "location-1",
          status: "DRAFT",
        })
      )
    );
  });

  it("filters by status tab and opens order details", async () => {
    render(<SalesOrdersPage />);

    fireEvent.click(screen.getByRole("button", { name: "Completed" }));
    await waitFor(() =>
      expect(mocks.fetchOrders).toHaveBeenCalledWith(
        expect.objectContaining({ status: "COMPLETED" })
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "SO-001" }));
    await waitFor(() => {
      expect(mocks.fetchOrderById).toHaveBeenCalledWith("order-1");
      expect(mocks.fetchOrderLines).toHaveBeenCalledWith("order-1", {
        page: 1,
        limit: 50,
      });
    });
  });

  it("prints checkout and shows the completed payment row below the method in green", async () => {
    mocks.selectedOrder = {
      ...order,
      status: "COMPLETED",
      payments: [{ methodName: "Cash", amount: "10.0000" }],
    };
    render(<SalesOrdersPage />);

    const paymentDetail = screen.getByText("salesOrders.paymentDetail").parentElement;
    expect(paymentDetail).not.toBeNull();
    const rows = Array.from(paymentDetail!.children);
    expect(rows[1]).toHaveTextContent("Cash");
    expect(rows[2]).toHaveTextContent("salesOrders.status.completed");
    expect(rows[2]).toHaveClass("text-emerald-600");

    fireEvent.click(screen.getByRole("button", { name: "salesOrders.printCheckout" }));
    await waitFor(() => expect(mocks.printReceipt).toHaveBeenCalledTimes(1));
  });

  it("labels a completed fully comped zero bill as FOC without inventing a payment", () => {
    mocks.selectedOrder = { ...order, status: "COMPLETED", grandTotal: "0.0000", payments: [] };
    mocks.orderLines = [{ id: "line-1", salesOrderId: "order-1", status: "COMPED", compReasonId: "reason-foc" }];
    render(<SalesOrdersPage />);

    const paymentDetail = screen.getByText("salesOrders.paymentDetail").parentElement;
    expect(paymentDetail?.children[1]).toHaveTextContent("salesOrders.foc");
    expect(paymentDetail?.children[1]).toHaveTextContent("$0.00");
    expect(paymentDetail?.children[2]).toHaveTextContent("salesOrders.status.completed");
  });

  it("does not label an ordinary zero total completed bill as FOC", () => {
    mocks.selectedOrder = {
      ...order, status: "COMPLETED", grandTotal: "0.0000", payments: [],
      discountReasonId: "reason-discount", totalDiscount: "10.0000",
    };
    mocks.orderLines = [{ id: "line-1", salesOrderId: "order-1", status: "SERVED" }];
    render(<SalesOrdersPage />);

    expect(screen.queryByText("salesOrders.foc")).not.toBeInTheDocument();
  });

  it("requires a recorded FOC reason on every item even if the bill is zero", () => {
    mocks.selectedOrder = { ...order, status: "COMPLETED", grandTotal: "0.0000", payments: [] };
    mocks.orderLines = [
      { id: "line-1", salesOrderId: "order-1", status: "COMPED", compReasonId: "reason-foc" },
      { id: "line-2", salesOrderId: "order-1", status: "COMPED" },
    ];
    render(<SalesOrdersPage />);

    expect(screen.queryByText("salesOrders.foc")).not.toBeInTheDocument();
  });

  it("filters KTV and SPA room orders separately from dine in", () => {
    mocks.orders = [
      order,
      { ...order, id: "ktv-order", orderNumber: "SO-KTV", place: { kind: "KTV", number: "K-1" } },
      { ...order, id: "spa-order", orderNumber: "SO-SPA", place: { kind: "SPA", number: "S-1" } },
    ];
    render(<SalesOrdersPage />);

    fireEvent.click(screen.getByRole("button", { name: "salesOrders.serviceFilters.dineIn" }));
    expect(screen.getByRole("button", { name: "SO-001" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "SO-KTV" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "SO-SPA" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "salesOrders.serviceFilters.ktv" }));
    expect(screen.getByRole("button", { name: "SO-KTV" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "SO-001" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "salesOrders.serviceFilters.spa" }));
    expect(screen.getByRole("button", { name: "SO-SPA" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "SO-KTV" })).not.toBeInTheDocument();
  });

  it("shows only the room filters enabled for the current POS register", () => {
    mocks.sellsAt = ["BAR", "KTV"];
    render(<SalesOrdersPage />);

    expect(screen.getByRole("button", { name: "salesOrders.serviceFilters.ktv" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "salesOrders.serviceFilters.spa" })).not.toBeInTheDocument();
  });

  it("hides KTV and SPA filters on a BAR-only POS register", () => {
    mocks.sellsAt = ["BAR"];
    render(<SalesOrdersPage />);

    expect(screen.queryByRole("button", { name: "salesOrders.serviceFilters.ktv" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "salesOrders.serviceFilters.spa" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "salesOrders.serviceFilters.dineIn" })).toBeInTheDocument();
  });
});
