import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Toaster } from "@/components/ui/Toaster";
import { KtvBoardPage } from "../KtvBoardPage";

/** Opens every bill row, as tapping each one does. */
const openBillRows = () =>
  screen
    .queryAllByRole("button", { name: /lineDetails/ })
    .forEach((row) => fireEvent.click(row));

const promotionState: {
  running: Record<string, unknown>[];
  discounts: Record<string, { discount: number; names: string[] }>;
  promotionName: (id: string | undefined) => string | undefined;
} = { running: [], discounts: {}, promotionName: () => undefined };

let rentalsState: {
  variantId: string;
  productId: string;
  name: string;
  unitPrice: number;
  blockMinutes: number;
  minimumUnits: number;
}[] = [];
let orderLinesState: {
  id: string;
  variantId: string;
  quantity: string;
  unitPrice: string;
  hostessId?: string;
  askWhoServed?: boolean;
  productName?: string;
  note?: string;
}[] = [];
let discountReasonsState: {
  id: string;
  name: string;
  isActive: boolean;
}[] = [];

const spaPackages: {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
  variantId: string;
  items: { name: string; quantity: number }[];
}[] = [];

let venueState: {
  paymentTiming: "PAY_WHEN_ORDERING" | "PAY_AT_END";
  spaMenuOrdering?: boolean;
  ktvMenuOrdering?: boolean;
  quickNotes?: string[];
} = {
  paymentTiming: "PAY_WHEN_ORDERING",
};

const mocks = vi.hoisted(() => ({
  approve: vi.fn(),
  fetchProduct: vi.fn(),
  fetchBoard: vi.fn(),
  fetchOrderBill: vi.fn(),
  getQuote: vi.fn(),
  openSession: vi.fn(),
  extendSession: vi.fn(),
  chargeItems: vi.fn(),
  closeSession: vi.fn(),
  updateRoom: vi.fn(),
  fetchOrderLines: vi.fn(),
  compOrderLine: vi.fn(),
  fetchDiscountReasons: vi.fn(),
  lookupCard: vi.fn(),
  getWallet: vi.fn(),
  requireCashierContext: vi.fn(),
  printReceipt: vi.fn(),
  loadHostesses: vi.fn(),
  printKitchen: vi.fn(),
  listStations: vi.fn(),
  noop: vi.fn(),
}));

const wallet = {
  id: "wallet-1",
  tenantId: "tenant-1",
  guestName: "Ko Aung",
  tierNameSnapshot: "Gold",
  discountBpsSnapshot: 0,
  balance: "200000.0000",
  status: "ACTIVE",
};
const card = { id: "card-1", cardUid: "04A3B2C1", walletId: "wallet-1", wallet };

const freeRoom = {
  id: "ktv-1",
  tenantId: "tenant-1",
  locationId: "location-1",
  roomNumber: "K1",
  name: "Gold Room",
  capacity: 8,
  rateVariantId: "variant-ktv",
  rateProductId: "product-ktv",
  sessionPrice: 30000,
  priceNow: 35000,
  rateLabel: "Peak",
  minimumMinutes: 60,
  incrementMinutes: 30,
  graceMinutes: 5,
  roundingMode: "UP",
  status: "AVAILABLE",
  sessions: [] as Record<string, unknown>[],
};
const busyRoom = {
  ...freeRoom,
  status: "OCCUPIED",
  sessions: [
    {
      id: "ktv-session-1",
      roomId: "ktv-1",
      guestWalletId: "wallet-1",
      salesOrderId: "order-1",
      guestCount: 4,
      openedAt: "2026-09-26T12:00:00Z",
      sessionState: "OPEN",
      plannedMinutes: 120,
    },
  ],
};
const paidQuote = {
  sessionId: "ktv-session-1",
  roomId: "ktv-1",
  roomNumber: "K1",
  state: "OPEN",
  openedAt: "2026-09-26T12:00:00Z",
  asOf: "2026-09-26T13:00:00Z",
  elapsedMinutes: 60,
  pausedMinutes: 0,
  segments: [],
  roomCharge: "70000.0000",
  fnbCharge: "0.0000",
  runningTotal: "70000.0000",
  prepaid: true,
  paidTotal: "70000.0000",
};

let rooms: Record<string, unknown>[] = [freeRoom];
/** The quote the board reads; a room paid at the end answers differently. */
let quoteState = paidQuote;

vi.mock("@/components/shift/shiftApi", () => ({
  shiftApi: () => ({ approve: mocks.approve }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      language: "en",
      exists: (key: string) => key.startsWith("ktvPos."),
    },
  }),
}));
vi.mock("@/components/LanguageSwitcher", () => ({ LanguageSwitcher: () => null }));
vi.mock("@/core/presentation/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1", tenantId: "tenant-1", name: "Cashier" } }),
}));
vi.mock("@/core/presentation/hooks/usePrinterConnection", () => ({
  usePrinterConnection: () => ({
    printReceipt: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock("@/core/presentation/hooks/useSpaManagement", () => ({
  useSpaManagement: () => ({ rooms: [], quote: null }),
}));
vi.mock("@/core/presentation/hooks/useVenueSetting", () => ({
  useVenueSetting: () => ({ spaMenuOrdering: true, ktvMenuOrdering: true, ...venueState }),
}));

vi.mock("@/core/presentation/hooks/useSpaPackages", () => ({
  useSpaPackages: () => ({ packages: spaPackages, error: null }),
}));

vi.mock("@/core/presentation/hooks/useRoomPromotions", () => ({
  useRoomPromotions: () => promotionState,
}));

vi.mock("@/core/presentation/hooks/useKtvManagement", () => ({
  useKtvManagement: () => ({
    rooms,
    quote: quoteState,
    isLoading: false,
    error: null,
    fetchBoard: mocks.fetchBoard,
    createRoom: mocks.noop,
    updateRoom: mocks.updateRoom,
    deleteRoom: mocks.noop,
    markRoomReady: mocks.noop,
    openSession: mocks.openSession,
    getQuote: mocks.getQuote,
    pauseSession: mocks.noop,
    resumeSession: mocks.noop,
    closeSession: mocks.closeSession,
    extendSession: mocks.extendSession,
    chargeItems: mocks.chargeItems,
    giveFree: mocks.noop,
    refundLine: mocks.noop,
    clearQuote: mocks.noop,
  }),
}));
vi.mock("@/core/presentation/hooks/usePlaceCharges", () => ({
  usePlaceCharges: () => rentalsState,
}));
vi.mock("@/core/presentation/hooks/useWorkingHostesses", () => ({
  useWorkingHostesses: () => ({
    hostesses: [
      { id: "hostess-snow", name: "Ma Hnin", nickname: "Snow", inRoom: null },
      { id: "hostess-rose", name: "Ma Thiri", nickname: "Rose", inRoom: { roomNumber: "K3", until: null } },
    ],
    isLoading: false,
    error: null,
    load: mocks.loadHostesses,
  }),
}));
vi.mock("@/core/presentation/hooks/useRoomFloor", () => ({
  useRoomFloor: () => ({ moveRoom: vi.fn(), mergeRoom: vi.fn(), splitRoom: vi.fn() }),
}));
vi.mock("@/core/presentation/hooks/useHostessBoard", () => ({
  useHostessBoard: () => ({
    hostesses: [
      { id: "hostess-lily", name: "Lily", nickname: null, inRoom: null },
      {
        id: "hostess-snow",
        name: "Ma Hnin",
        nickname: "Snow",
        inRoom: { roomNumber: "K1", roomId: "ktv-1", until: new Date(Date.now() + 5 * 60000).toISOString() },
      },
    ],
    error: null,
    loaded: true,
  }),
}));
vi.mock("@/core/presentation/hooks/useCashier", () => ({
  useCashier: () => ({
    products: [
      { id: "product-beer", name: "Myanmar Beer", categoryName: "Beer", basePrice: "4000.0000" },
      { id: "product-ktv", name: "KTV room K1", categoryName: "KTV Rooms", basePrice: "30000.0000" },
      {
        id: "product-hostess",
        name: "Hostess per hour",
        categoryName: "Hostess",
        basePrice: "20000.0000",
        kind: "SERVICE",
        soldAt: ["KTV"],
        askWhoServed: true,
      },
      { id: "product-tea", name: "Herbal tea", categoryName: "Spa drinks", basePrice: "2000.0000", soldAt: ["SPA"] },
    ],
    variantsByProductId: {
      "product-beer": [{ id: "variant-beer", productId: "product-beer", priceModifier: "0" }],
      "product-hostess": [{ id: "variant-hostess", productId: "product-hostess", priceModifier: "0" }],
    },
    paymentMethods: [
      { id: "card-method", tenantId: "tenant-1", name: "Guest Card", kind: "GUEST_CARD" },
    ],
    discountReasons: discountReasonsState,
    fetchDiscountReasons: mocks.fetchDiscountReasons,
    fetchProducts: mocks.noop,
    fetchProduct: mocks.fetchProduct,
    fetchProductVariants: mocks.noop,
    fetchPaymentMethods: mocks.noop,
  }),
}));
vi.mock("@/core/presentation/hooks/useSalesOrderManagement", () => ({
  useSalesOrderManagement: () => ({
    orderLines: orderLinesState,
    fetchOrderLines: mocks.fetchOrderLines,
    addOrderLine: mocks.noop,
    updateOrderLine: mocks.noop,
    deleteOrderLine: mocks.noop,
    settleOrder: mocks.noop,
    fetchOrderBill: mocks.fetchOrderBill,
    compOrderLine: mocks.compOrderLine,
  }),
}));
vi.mock("@/core/presentation/hooks/useExtraFees", () => ({
  useExtraFees: () => ({ fees: [], isFeeLine: () => false }),
}));
vi.mock("@/core/presentation/hooks/useGuestWalletManagement", () => ({
  useGuestWalletManagement: () => ({ lookupCard: mocks.lookupCard, getWallet: mocks.getWallet }),
}));
vi.mock("@/core/presentation/hooks/usePosWorkspace", () => ({
  usePosWorkspace: () => ({
    activeLocationId: "location-1",
    activePosRegisterId: "register-1",
    isWorkspaceReady: true,
    requireCashierContext: mocks.requireCashierContext,
  }),
}));
vi.mock("@/core/presentation/hooks/usePrinterConnection", () => ({
  usePrinterConnection: () => ({
    printReceipt: mocks.printReceipt,
    printKitchen: mocks.printKitchen,
    error: null,
  }),
}));

vi.mock("@/core/presentation/hooks/useKdsStationManagement", () => ({
  useKdsStationManagement: () => ({
    listStations: mocks.listStations,
  }),
}));

vi.mock("@/core/presentation/hooks/useKdsDeleteSlipShopSetting", () => ({
  useKdsDeleteSlipShopSetting: () => ({
    enabled: true,
    canWrite: false,
    isSaving: false,
    error: null,
    save: vi.fn(),
  }),
}));
vi.mock("@/core/presentation/hooks/useCardCapture", () => ({
  useCardCapture: () => ({
    nfcSupported: false,
    nfcActive: false,
    nfcError: null,
    lastUid: "",
    startNfc: vi.fn(),
  }),
}));

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/ktv"]}>
      <KtvBoardPage />
      <Toaster />
    </MemoryRouter>
  );

const tapCard = async () => {
  fireEvent.change(await screen.findByPlaceholderText("ktvPos.cardUid"), {
    target: { value: "04A3B2C1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "ktvPos.checkCard" }));
};

describe("KtvBoardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.approve.mockResolvedValue({ token: "approval-token" });
    venueState = { paymentTiming: "PAY_WHEN_ORDERING" };
    rooms = [freeRoom];
    quoteState = paidQuote;
    rentalsState = [];
    orderLinesState = [];
    discountReasonsState = [];
    promotionState.running = [];
    promotionState.discounts = {};
    mocks.fetchBoard.mockResolvedValue(rooms);
    mocks.getQuote.mockResolvedValue(paidQuote);
    mocks.fetchOrderLines.mockResolvedValue({ lines: [] });
    mocks.fetchDiscountReasons.mockResolvedValue(undefined);
    mocks.compOrderLine.mockResolvedValue({ id: "line-1", status: "COMPED" });
    mocks.lookupCard.mockResolvedValue(card);
    mocks.getWallet.mockResolvedValue(wallet);
    mocks.requireCashierContext.mockResolvedValue({
      tenantId: "tenant-1",
      locationId: "location-1",
      posRegisterId: "register-1",
      posSessionId: "pos-session-1",
    });
    mocks.printReceipt.mockResolvedValue(undefined);
    mocks.printKitchen.mockReset();
    mocks.printKitchen.mockResolvedValue({ jobs: [], unrouted: [], missingPrinterRoutes: [] });
    mocks.listStations.mockReset();
    mocks.listStations.mockResolvedValue({ stations: [] });
  });

  it("shows each room with the hourly price that applies now", () => {
    renderPage();
    expect(screen.getByText("ktvPos.boardTitle")).toBeInTheDocument();
    expect(screen.getByText("35,000")).toBeInTheDocument();
  });

  it("changes a room's status from Manage room", async () => {
    mocks.updateRoom.mockResolvedValue({ ...freeRoom, status: "CLEANING" });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.manageRoom" }));
    fireEvent.change(screen.getByLabelText("ktvPos.statusLabel"), {
      target: { value: "CLEANING" },
    });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));

    await waitFor(() =>
      expect(mocks.updateRoom).toHaveBeenCalledWith(
        "ktv-1",
        expect.objectContaining({ status: "CLEANING" })
      )
    );
  });

  it("leaves the status alone when a party is in the room", () => {
    rooms = [busyRoom];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.manageRoom" }));

    expect(screen.queryByLabelText("ktvPos.statusLabel")).not.toBeInTheDocument();
    expect(screen.getByText("ktvPos.statusInUseHint")).toBeInTheDocument();
  });

  it("starts a room for the chosen hours after one card tap", async () => {
    mocks.openSession.mockResolvedValue({
      id: "ktv-session-1",
      roomId: "ktv-1",
      salesOrderId: "order-1",
      guestWalletId: "wallet-1",
      guestCount: 1,
      openedAt: "2026-09-26T12:00:00Z",
      sessionState: "OPEN",
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /K1/ }));
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.moreSessions" }));
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.startAndPay" }));
    await tapCard();

    await waitFor(() =>
      expect(mocks.openSession).toHaveBeenCalledWith(
        expect.objectContaining({
          roomId: "ktv-1",
          guestWalletId: "wallet-1",
          hours: 2,
          prepay: expect.objectContaining({
            guestCardId: "card-1",
            paymentMethodId: "card-method",
          }),
        })
      )
    );
    expect(mocks.openSession.mock.calls[0][0]).not.toHaveProperty("sessions");
  });

  it("starts a room for the chosen hours on the bill when the business takes payment at the end", async () => {
    venueState = { paymentTiming: "PAY_AT_END" };
    mocks.openSession.mockResolvedValue({
      id: "ktv-session-1",
      roomId: "ktv-1",
      salesOrderId: "order-1",
      guestCount: 1,
      openedAt: "2026-09-26T12:00:00Z",
      sessionState: "OPEN",
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /K1/ }));
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.moreSessions" }));
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.startOnBill" }));

    await waitFor(() =>
      expect(mocks.openSession).toHaveBeenCalledWith(
        expect.objectContaining({ roomId: "ktv-1", hours: 2 })
      )
    );
    expect(mocks.openSession.mock.calls[0][0].prepay).toBeUndefined();
    expect(screen.queryByPlaceholderText("ktvPos.cardUid")).not.toBeInTheDocument();
  });

  it("sells more time by the hour with a tap", async () => {
    rooms = [busyRoom];
    mocks.extendSession.mockResolvedValue({
      charged: "35000.0000",
      balanceAfter: "165000.0000",
      quote: paidQuote,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /K1/ }));
    fireEvent.click(await screen.findByRole("button", { name: "ktvPos.extend" }));
    fireEvent.click(screen.getByRole("button", { name: "ktvPos.extendAndPay" }));
    await tapCard();

    await waitFor(() =>
      expect(mocks.extendSession).toHaveBeenCalledWith(
        "ktv-session-1",
        expect.objectContaining({ hours: 1, guestCardId: "card-1" })
      )
    );
  });

  it("keeps the room's own price product off the menu", async () => {
    rooms = [busyRoom];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /K1/ }));

    expect(await screen.findByRole("button", { name: /Myanmar Beer/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /KTV room K1/ })).not.toBeInTheDocument();
  });

  describe("rentals, free time and hostesses", () => {
    const ownRate = {
      variantId: "variant-ktv",
      productId: "product-ktv",
      name: "KTV room K1",
      unitPrice: 30000,
      blockMinutes: 60,
      minimumUnits: 1,
    };
    const vip = {
      variantId: "variant-vip",
      productId: "product-vip",
      name: "VIP hourly",
      unitPrice: 50000,
      blockMinutes: 60,
      minimumUnits: 2,
    };
    const started = {
      id: "ktv-session-1",
      roomId: "ktv-1",
      salesOrderId: "order-1",
      guestWalletId: "wallet-1",
      guestCount: 1,
      openedAt: "2026-09-26T12:00:00Z",
      sessionState: "OPEN",
    };

    it("starts a room on another rental the cashier picks, at its minimum", async () => {
      rentalsState = [ownRate, vip];
      mocks.openSession.mockResolvedValue(started);
      mocks.extendSession.mockResolvedValue({
        charged: "100000.0000",
        balanceAfter: "100000.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(screen.getByRole("button", { name: /VIP hourly/ }));
      fireEvent.click(screen.getByRole("button", { name: "ktvPos.startAndPay" }));
      await tapCard();

      // The room opens on its own rate, then the picked rate is added at its minimum.
      await waitFor(() =>
        expect(mocks.openSession).toHaveBeenCalledWith(
          expect.objectContaining({ rentalVariantId: "variant-ktv", hours: 1 })
        )
      );
      await waitFor(() =>
        expect(mocks.extendSession).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({ rentalVariantId: "variant-vip", hours: 2 })
        )
      );
    });

    const halfHour = {
      variantId: "variant-half",
      productId: "product-half",
      name: "KTV 30 min",
      unitPrice: 20000,
      blockMinutes: 30,
      minimumUnits: 1,
    };

    it("books 2 hours and a 30 min block as one 2 h 30 min party", async () => {
      rentalsState = [ownRate, halfHour];
      mocks.openSession.mockResolvedValue(started);
      mocks.extendSession.mockResolvedValue({
        charged: "20000.0000",
        balanceAfter: "80000.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      // The room's own rate starts at one hour: one more hour, then one 30 min block.
      fireEvent.click(screen.getAllByRole("button", { name: "ktvPos.moreRental" })[0]);
      fireEvent.click(screen.getByRole("button", { name: /KTV 30 min/ }));
      // 2 h at the room's price now (35,000) plus one 30 min block at 20,000.
      expect(screen.getByText(/ktvPos\.sessionsSummary/)).toHaveTextContent("90,000");

      fireEvent.click(screen.getByRole("button", { name: "ktvPos.startAndPay" }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.openSession).toHaveBeenCalledWith(
          expect.objectContaining({ rentalVariantId: "variant-ktv", hours: 2 })
        )
      );
      await waitFor(() =>
        expect(mocks.extendSession).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({ rentalVariantId: "variant-half", hours: 1 })
        )
      );
    });

    it("shows every rate on the bill as room time, without a stepper", async () => {
      rooms = [busyRoom];
      rentalsState = [ownRate, halfHour];
      orderLinesState = [
        { id: "line-1", variantId: "variant-ktv", quantity: "2", unitPrice: "40000" },
        { id: "line-2", variantId: "variant-half", quantity: "1", unitPrice: "20000" },
        { id: "line-3", variantId: "variant-beer", quantity: "2", unitPrice: "4000" },
      ];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      // Both rates read as room time; only the drinks keep their bill controls.
      expect(await screen.findAllByText("ktvPos.treatmentCharge")).toHaveLength(2);
      openBillRows();
      expect(screen.getAllByRole("button", { name: "ktvPos.increase" })).toHaveLength(1);
      expect(screen.getAllByRole("button", { name: "ktvPos.refundLine" })).toHaveLength(1);
    });

    it("prints the room's rates as one row, while the bill keeps them apart", async () => {
      rooms = [busyRoom];
      rentalsState = [ownRate, halfHour];
      orderLinesState = [
        { id: "line-1", variantId: "variant-ktv", quantity: "2", unitPrice: "40000" },
        { id: "line-2", variantId: "variant-half", quantity: "1", unitPrice: "20000" },
        { id: "line-3", variantId: "variant-beer", quantity: "1", unitPrice: "4000" },
      ];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      // The screen still lists each rate on its own line.
      expect(await screen.findAllByText("ktvPos.treatmentCharge")).toHaveLength(2);

      // The guest asks for the bill at the close: the dialog prints it.
      fireEvent.click(screen.getByRole("button", { name: "ktvPos.endTreatment" }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.printBill" }));

      await waitFor(() => expect(mocks.printReceipt).toHaveBeenCalled());
      const slip = mocks.printReceipt.mock.calls.at(-1)?.[0] as {
        lines: Array<Record<string, unknown>>;
      };
      // The paper gathers the room's time into one row, priced per rate.
      expect(slip.lines[0]).toEqual({
        name: "ktvPos.treatmentCharge",
        quantity: "3",
        amount: "100000.0000",
        priceRows: [
          { quantity: "2", unitPrice: "40000.0000" },
          { quantity: "1", unitPrice: "20000.0000" },
        ],
      });
      expect(slip.lines[1]).toEqual(
        expect.objectContaining({ name: "Myanmar Beer", quantity: "1" })
      );
    });

    it("prints the ladies' services as one lady charge, each lady named under it", async () => {
      rooms = [busyRoom];
      orderLinesState = [
        { id: "line-1", variantId: "variant-ktv", quantity: "1", unitPrice: "40000" },
        {
          // A hostess service the board's menu sells: Snow, 3 of them.
          id: "line-2",
          variantId: "variant-hostess",
          quantity: "3",
          unitPrice: "20000",
          hostessId: "hostess-snow",
        },
        {
          // A service the board's menu does not list: the line itself says so.
          id: "line-3",
          variantId: "variant-off-menu",
          quantity: "2",
          unitPrice: "50000",
          hostessId: "hostess-rose",
          askWhoServed: true,
          productName: "Cus Name",
        },
        {
          id: "line-4",
          variantId: "variant-beer",
          quantity: "1",
          unitPrice: "4000",
          hostessId: "hostess-snow",
          note: "No ice",
        },
      ];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      expect(await screen.findAllByText("ktvPos.treatmentCharge")).toHaveLength(1);

      fireEvent.click(screen.getByRole("button", { name: "ktvPos.endTreatment" }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.printBill" }));

      await waitFor(() => expect(mocks.printReceipt).toHaveBeenCalled());
      const slip = mocks.printReceipt.mock.calls.at(-1)?.[0] as {
        lines: Array<Record<string, unknown>>;
        amounts: Array<{
          label: string;
          amount: string;
          detail?: Array<{ label: string; amount: string }>;
        }>;
      };
      // The ladies' own charges leave the items: the slip prints them as one row,
      // below the service charge and above the total, each lady with her hours.
      const names = slip.lines.map((line) => line.name);
      expect(names).not.toContain("Hostess per hour");
      expect(names).not.toContain("Cus Name");
      expect(slip.amounts).toEqual([
        {
          label: "receipt.ladyCharge",
          amount: "160000.0000",
          detail: [
            { label: "Snow 3 × 20,000", amount: "60000.0000" },
            { label: "Rose 2 × 50,000", amount: "100000.0000" },
          ],
        },
      ]);
      // The drink a lady ordered for the room stays an item, with the bar's note.
      const beer = slip.lines.find((line) => line.name === "Myanmar Beer");
      expect(beer?.remarks).toBe("No ice");
    });

    it("leaves the lady who ordered a drink off the check slip", async () => {
      rooms = [busyRoom];
      orderLinesState = [
        { id: "line-1", variantId: "variant-ktv", quantity: "1", unitPrice: "40000" },
        {
          id: "line-2",
          variantId: "variant-beer",
          quantity: "1",
          unitPrice: "4000",
          hostessId: "hostess-snow",
        },
      ];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      expect(await screen.findAllByText("ktvPos.treatmentCharge")).toHaveLength(1);

      fireEvent.click(screen.getByRole("button", { name: "ktvPos.endTreatment" }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.printBill" }));

      await waitFor(() => expect(mocks.printReceipt).toHaveBeenCalled());
      const slip = mocks.printReceipt.mock.calls.at(-1)?.[0] as {
        lines: Array<Record<string, unknown>>;
      };
      const beer = slip.lines.find((line) => line.name === "Myanmar Beer");
      expect(beer).toBeDefined();
      expect(beer?.modifiers).toBeUndefined();
    });

    it("adds 2 hours and a 30 min block to a running room", async () => {
      rooms = [busyRoom];
      rentalsState = [ownRate, halfHour];
      mocks.extendSession.mockResolvedValue({
        charged: "40000.0000",
        balanceAfter: "60000.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.extend" }));

      fireEvent.click(screen.getAllByRole("button", { name: "ktvPos.moreRental" })[0]);
      fireEvent.click(screen.getByRole("button", { name: /KTV 30 min/ }));
      fireEvent.click(screen.getByRole("button", { name: "ktvPos.extendAndPay" }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.extendSession).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({ rentalVariantId: "variant-ktv", hours: 2 })
        )
      );
      await waitFor(() =>
        expect(mocks.extendSession).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({ rentalVariantId: "variant-half", hours: 1 })
        )
      );
    });

    const quarter = {
      variantId: "variant-15",
      productId: "product-15",
      name: "KTV 15 min",
      unitPrice: 8000,
      blockMinutes: 15,
      minimumUnits: 1,
    };

    it("extends a room on the rental already on its bill", async () => {
      rooms = [busyRoom];
      rentalsState = [ownRate, quarter];
      orderLinesState = [{ id: "line-1", variantId: "variant-15", quantity: "2", unitPrice: "8000" }];
      mocks.extendSession.mockResolvedValue({ charged: "8000.0000", balanceAfter: "0", quote: paidQuote });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.extend" }));

      expect(screen.getByRole("button", { name: /KTV 15 min/ })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "ktvPos.extendAndPay" }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.extendSession).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({ hours: 1, rentalVariantId: "variant-15" })
        )
      );
    });

    it("extends a room on another rental the cashier picks, at its minimum", async () => {
      rooms = [busyRoom];
      rentalsState = [ownRate, vip];
      mocks.extendSession.mockResolvedValue({ charged: "100000.0000", balanceAfter: "0", quote: paidQuote });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.extend" }));
      fireEvent.click(screen.getByRole("button", { name: /VIP hourly/ }));
      fireEvent.click(screen.getByRole("button", { name: "ktvPos.extendAndPay" }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.extendSession).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({ hours: 2, rentalVariantId: "variant-vip" })
        )
      );
    });

    it("does not offer a choice when the room has one rental", () => {
      rentalsState = [ownRate];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      expect(screen.queryByText("ktvPos.chooseRental")).not.toBeInTheDocument();
    });

    it("shows what a promotion takes off the hours before the card is tapped", () => {
      rentalsState = [ownRate];
      promotionState.discounts = { "variant-ktv": { discount: 7000, names: ["Happy hour"] } };
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      expect(screen.getByText("ktvPos.promotionDiscount −7,000")).toBeInTheDocument();
    });

    it("shows the free hours a running promotion adds", () => {
      rentalsState = [ownRate];
      promotionState.running = [
        {
          id: "b1g1",
          name: "1 hour + 1 free",
          discountType: "FREE_TIME",
          discountValue: 0,
          buyUnits: 1,
          freeUnits: 1,
          appliesTo: "ITEMS",
          variantIds: ["variant-ktv"],
          priorityLevel: 0,
        },
      ];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      expect(screen.getByText("ktvPos.freeTimeAdded")).toBeInTheDocument();
    });

    it("asks which hostess gives a hostess service and sends her with it", async () => {
      rooms = [busyRoom];
      mocks.chargeItems.mockResolvedValue({
        charged: "20000.0000",
        balanceAfter: "180000.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Hostess per hour/ }));

      expect(await screen.findByText("ktvPos.whoServes")).toBeInTheDocument();
      expect(screen.getByText("ktvPos.hostessInRoom")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Snow/ }));
      fireEvent.click(await screen.findByRole("button", { name: /ktvPos.addToBill/ }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.chargeItems).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({
            items: [{ variantId: "variant-hostess", quantity: 1, hostessId: "hostess-snow" }],
          })
        )
      );
    });

    it("sends the note written for the kitchen with the drink", async () => {
      rooms = [busyRoom];
      venueState = { ...venueState, quickNotes: ["No ice", "Less sugar"] };
      mocks.chargeItems.mockResolvedValue({
        charged: "4000.0000",
        balanceAfter: "196000.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Myanmar Beer/ }));

      fireEvent.click(await screen.findByRole("button", { name: "itemNote.title" }));
      const dialog = await screen.findByRole("dialog", { name: "itemNote.title" });
      fireEvent.click(within(dialog).getByRole("button", { name: "No ice" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "itemNote.save" }));

      expect(await screen.findByText("* No ice")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /ktvPos.addToBill/ }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.chargeItems).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({
            items: [{ variantId: "variant-beer", quantity: 1, note: "No ice" }],
          })
        )
      );
    });

    it("offers the options the menu list leaves out, as the cashier does", async () => {
      rooms = [busyRoom];
      mocks.fetchProduct.mockResolvedValueOnce({
        id: "product-beer",
        name: "Myanmar Beer",
        categoryName: "Beer",
        basePrice: "4000.0000",
        modifierGroups: [
          {
            id: "ice",
            name: "Ice",
            minSelection: 0,
            maxSelection: 1,
            isRequired: false,
            modifiers: [{ id: "extra-ice", name: "Extra ice", priceDelta: "500.0000", isDefault: false }],
          },
        ],
      });
      mocks.chargeItems.mockResolvedValue({
        charged: "4500.0000",
        balanceAfter: "195500.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Myanmar Beer/ }));

      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("radio", { name: /Extra ice/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "cashier.productMenu.add" }));
      expect(mocks.fetchProduct).toHaveBeenCalledWith("product-beer");

      fireEvent.click(await screen.findByRole("button", { name: /ktvPos.addToBill/ }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.chargeItems).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({
            items: [
              expect.objectContaining({
                variantId: "variant-beer",
                selectedModifiers: [{ modifierId: "extra-ice" }],
              }),
            ],
          })
        )
      );
    });

    it("sends the hostess who ordered a drink with it", async () => {
      rooms = [busyRoom];
      mocks.chargeItems.mockResolvedValue({
        charged: "25000.0000",
        balanceAfter: "175000.0000",
        quote: paidQuote,
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Hostess per hour/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Snow/ }));
      fireEvent.click(await screen.findByRole("button", { name: /Myanmar Beer/ }));

      const customer = await screen.findByRole("button", { name: /customer$/ });
      expect(customer).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "Snow" }));
      fireEvent.click(screen.getByRole("button", { name: /ktvPos.addToBill/ }));
      await tapCard();

      await waitFor(() =>
        expect(mocks.chargeItems).toHaveBeenCalledWith(
          "ktv-session-1",
          expect.objectContaining({
            items: expect.arrayContaining([
              expect.objectContaining({ variantId: "variant-hostess", hostessId: "hostess-snow" }),
              expect.objectContaining({ variantId: "variant-beer", hostessId: "hostess-snow" }),
            ]),
          })
        )
      );
    });

    it("shows each hostess with her room and time left, and opens her room", async () => {
      rooms = [busyRoom];
      renderPage();

      expect(await screen.findByText(/ktvPos.hostessesSummary/)).toBeInTheDocument();
      expect(screen.getByText("ktvPos.hostessesInRoom")).toBeInTheDocument();
      const snow = screen.getByRole("button", { name: "ktvPos.openHostessRoom" });
      expect(snow).toHaveTextContent("● K1");
      expect(snow).toHaveTextContent("⚠ ktvPos.hostessLeft");
      expect(screen.getByRole("button", { name: "Lily" })).toBeDisabled();

      fireEvent.click(snow);
      expect(await screen.findByRole("button", { name: /Myanmar Beer/ })).toBeInTheDocument();
    });

    it("keeps products sold only at the SPA off the KTV menu", async () => {
      rooms = [busyRoom];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      expect(await screen.findByRole("button", { name: /Myanmar Beer/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Herbal tea/ })).not.toBeInTheDocument();
    });
  });

  describe("FOC bill", () => {
    /** A room paid at the end: the bill waits at the till instead of on a card. */
    const dueQuote = {
      ...paidQuote,
      prepaid: false,
      paidTotal: "0.0000",
      paymentTiming: "PAY_AT_END",
      amountDue: "84000.0000",
      runningTotal: "84000.0000",
    };

    const openBillAtEnd = async () => {
      venueState = { paymentTiming: "PAY_AT_END" };
      rooms = [busyRoom];
      quoteState = dueQuote;
      orderLinesState = [
        { id: "line-1", variantId: "variant-ktv", quantity: "2", unitPrice: "40000" },
        { id: "line-2", variantId: "variant-beer", quantity: "1", unitPrice: "4000" },
      ];
      mocks.fetchOrderLines.mockResolvedValue({ lines: orderLinesState });
      mocks.fetchOrderBill.mockResolvedValue({
        orderId: "order-1",
        subtotal: "84000.0000",
        totalDiscount: "0.0000",
        addedTax: "0.0000",
        totalTax: "0.0000",
        serviceCharge: "0.0000",
        serviceChargeTax: "0.0000",
        grandTotal: "84000.0000",
      });
      mocks.closeSession.mockResolvedValue({
        ...dueQuote,
        state: "CLOSED",
        asOf: "2026-09-26T13:00:00Z",
      });
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.goToPay" }));
      fireEvent.click(await screen.findByRole("button", { name: "ktvPos.focBill" }));
    };

    it("comps every line, closes the room and prints a bill that comes to 0", async () => {
      discountReasonsState = [{ id: "reason-birthday", name: "Birthday", isActive: true }];
      await openBillAtEnd();

      fireEvent.click(await screen.findByRole("button", { name: "Birthday" }));
      fireEvent.click(screen.getByRole("button", { name: "ktvPos.focBillConfirm" }));

      // Each line is comped under the reason, so the FOC report can name it.
      await waitFor(() => expect(mocks.compOrderLine).toHaveBeenCalledTimes(2));
      expect(mocks.compOrderLine).toHaveBeenNthCalledWith(1, "order-1", "line-1", {
        compReasonId: "reason-birthday",
      });
      expect(mocks.compOrderLine).toHaveBeenNthCalledWith(2, "order-1", "line-2", {
        compReasonId: "reason-birthday",
      });
      // The room is closed after the comp, which is what completes the bill at 0.
      expect(mocks.closeSession).toHaveBeenCalledWith("ktv-session-1", expect.anything());

      await waitFor(() => expect(mocks.printReceipt).toHaveBeenCalled());
      const slip = mocks.printReceipt.mock.calls.at(-1)?.[0] as {
        title: string;
        total: string;
        paidAt: string;
        facts: Array<{ label: string; value: string }>;
        amounts: Array<{ label: string; amount: string }>;
      };
      expect(slip.title).toBe("ktvPos.focBillSlipTitle");
      expect(slip.total).toBe("0.0000");
      // The date is an instant the slip reads back in the till's own timezone;
      // a locale-formatted date can print the wrong day on a day-first device.
      expect(slip.paidAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
      expect(slip.facts).toEqual([{ label: "ktvPos.focBillReason", value: "Birthday" }]);
      // What the house paid for is taken off in one row, leaving nothing to collect.
      expect(slip.amounts).toContainEqual({
        label: "ktvPos.focBillGivenAway",
        amount: "-84000.0000",
      });
    });

    it("will not give the bill away without a reason to record", async () => {
      await openBillAtEnd();

      expect(await screen.findByText("ktvPos.focBillNoReason")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "ktvPos.focBillConfirm" })).toBeDisabled();
      expect(mocks.compOrderLine).not.toHaveBeenCalled();
    });

    it("keeps the FOC off a bill paid as it goes", async () => {
      rooms = [busyRoom];
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: /K1/ }));

      // The card already paid for this one; there is nothing left to comp.
      expect(await screen.findByRole("button", { name: "ktvPos.endTreatment" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "ktvPos.focBill" })).not.toBeInTheDocument();
    });
  });
});
