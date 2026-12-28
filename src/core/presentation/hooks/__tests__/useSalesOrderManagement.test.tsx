import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SalesOrderBillDTO } from "../../../application/dtos/SalesOrderDTO";

const service = vi.hoisted(() => ({
  getSalesOrderBill: vi.fn(),
  getSalesOrders: vi.fn(),
  getSalesOrderById: vi.fn(),
}));

vi.mock("../../../infrastructure/di/container", () => ({
  default: { resolve: () => service },
}));

import { useSalesOrderManagement } from "../useSalesOrderManagement";

const bill: SalesOrderBillDTO = {
  orderId: "order-1",
  subtotal: "100.0000",
  totalDiscount: "10.0000",
  addedTax: "0.0000",
  totalTax: "0.0000",
  serviceCharge: "9.0000",
  serviceChargeTax: "0.0000",
  grandTotal: "99.0000",
};

describe("useSalesOrderManagement bill preview", () => {
  beforeEach(() => vi.clearAllMocks());

  it("exposes a stable callback and does not mutate shared state while fetching", async () => {
    let resolveBill!: (value: SalesOrderBillDTO) => void;
    service.getSalesOrderBill.mockImplementationOnce(
      () => new Promise<SalesOrderBillDTO>((resolve) => { resolveBill = resolve; })
    );
    const { result, rerender } = renderHook(() => useSalesOrderManagement());
    const initial = result.current;
    const query = { discount: "10", includeTax: false, includeServiceCharge: true };
    let request!: Promise<SalesOrderBillDTO>;

    act(() => { request = result.current.fetchOrderBill("order-1", query); });

    expect(service.getSalesOrderBill).toHaveBeenCalledWith("order-1", query);
    expect(result.current).toBe(initial);
    expect(result.current.isLoading).toBe(false);

    await act(async () => {
      resolveBill(bill);
      expect(await request).toBe(bill);
    });

    expect(result.current).toBe(initial);
    rerender();
    expect(result.current.fetchOrderBill).toBe(initial.fetchOrderBill);
  });

  it("propagates preview errors without changing shared loading, error or selection state", async () => {
    const error = new Error("Preview unavailable");
    service.getSalesOrderBill.mockRejectedValueOnce(error);
    const { result } = renderHook(() => useSalesOrderManagement());
    const initial = result.current;

    await act(async () => {
      await expect(result.current.fetchOrderBill("order-1")).rejects.toBe(error);
    });

    expect(result.current).toBe(initial);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.selectedOrder).toBeNull();
    expect(service.getSalesOrderBill).toHaveBeenCalledWith("order-1", undefined);
  });
});

describe("useSalesOrderManagement order list", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fills a missing list table from order detail without changing selection", async () => {
    const row = { id: "order-1", serviceType: "DINE_IN", status: "DRAFT", grandTotal: "0.0000", orderNumber: "SO-1" };
    service.getSalesOrders.mockResolvedValue({
      orders: [row], total: 1, page: 1, limit: 20, totalPages: 1,
    });
    service.getSalesOrderById.mockResolvedValue({
      ...row, place: { kind: "TABLE", number: "T-18" },
    });
    service.getSalesOrderBill.mockResolvedValue({ ...bill, orderId: "order-1", grandTotal: "30000.0000" });
    const { result } = renderHook(() => useSalesOrderManagement());

    await act(async () => { await result.current.fetchOrders(); });
    await act(async () => { await vi.waitFor(() => expect(result.current.orders[0].place?.number).toBe("T-18")); });

    expect(service.getSalesOrderById).toHaveBeenCalledWith("order-1");
    expect(service.getSalesOrderBill).toHaveBeenCalledWith("order-1");
    expect(result.current.orders[0].grandTotal).toBe("30000.0000");
    expect(result.current.selectedOrder).toBeNull();
  });
});
