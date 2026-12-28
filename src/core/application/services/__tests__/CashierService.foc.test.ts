import { describe, expect, it, vi } from "vitest";
import type { ICashierRepository } from "@/core/domain/repositories/ICashierRepository";
import { CashierService } from "../CashierService";

describe("CashierService FOC checkout", () => {
  it("keeps payment required for normal checkout but passes a FOC zero-payment table to the API", async () => {
    const checkoutTableSession = vi.fn().mockResolvedValue({ sessionState: "CLOSED" });
    const getPaymentMethods = vi.fn();
    const service = new CashierService({
      checkoutTableSession,
      getPaymentMethods,
    } as unknown as ICashierRepository);
    const payload = { posSessionId: "shift-1", payments: [] };

    await expect(service.checkoutTableSession("session-1", payload)).rejects.toThrow("At least one payment is required");
    expect(checkoutTableSession).not.toHaveBeenCalled();

    await service.checkoutTableSession("session-1", payload, true);
    expect(checkoutTableSession).toHaveBeenCalledWith("session-1", payload);
    expect(getPaymentMethods).not.toHaveBeenCalled();
  });
});
