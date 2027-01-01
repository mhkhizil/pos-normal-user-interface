import { useCallback, useEffect, useState } from "react";
import { KdsTicket, type SalesOrderLine } from "../../domain/entities/Cashier";
import { KitchenPrinter } from "../../domain/entities/KitchenPrinter";
import { IKitchenPrinterService } from "../../domain/services/IKitchenPrinterService";
import { IKdsStationService } from "../../domain/services/IKdsStationService";
import { IPrintTemplateService } from "../../domain/services/IPrintTemplateService";
import type { ISalesOrderService } from "../../domain/services/ISalesOrderService";
import {
  PriceCurrency,
  PrintCompany,
  PrintTemplateType,
  printCompanyOf,
} from "../../domain/entities/PrintTemplate";
import type { ApiVenueSettingRepository } from "../../infrastructure/repositories/ApiVenueSettingRepository";
import container from "../../infrastructure/di/container";
import { getPrinterClient, resetPrinterClientCache } from "../../infrastructure/printing/getPrinterClient";
import type { IPrinterClient } from "../../infrastructure/printing/IPrinterClient";
import { isAgentPrinting, isBrowserPrinting } from "../../infrastructure/printing/PrinterClient";
import {
  printAgentProbe,
  probePrintAgent,
  type AgentCleanupReport,
  type AgentPrinter,
  type PrintAgentProbe,
  type PrintAgentStatus,
} from "@/lib/printing/printAgent";
import { identityForDevice, type PrinterIdentity } from "@/lib/printing/printerIdentity";
import {
  kdsTicketSlip,
  KitchenSlip,
  PrintPlace,
  SaleReceipt,
} from "@/lib/printing/formatKdsTicket";
import { applyKdsTicketModifiers } from "@/lib/printing/kdsTicketModifiers";
import { hasNativePrinterBridge } from "@/lib/printing/webPrinterTransports";
import {
  groupKitchenJobs,
  KitchenPrintPlan,
  KitchenRoutingOptions,
  NoKitchenPrinterError,
  PrinterJob,
  StationRoute,
} from "@/lib/printing/routeKitchenPrint";
import { printLogoFor } from "@/lib/printing/printLogo";
import {
  unboundStationPrinterIds,
  withStationPrinters,
} from "@/lib/printing/stationPrinterBindings";
import { checkoutCopies, copySlip } from "@/lib/printing/receiptCopies";
import { printPlaceToTemplateType, pickSavedPrintTemplate } from "@/lib/printing/selectPrintTemplate";
import {
  PRINTER_BINDINGS_CHANGED,
  PrinterArea,
  PrinterBinding,
  PrinterSector,
  PrinterTransport,
  listStoredPrinterBindings,
  readPrinterBindings,
  removePrinterBinding,
  resolveBindingsForPlace,
  savePrinterBinding,
  setDefaultPrinterBinding,
  takesArea,
} from "@/lib/pos/printerBindingStorage";

const COMPANY_FRESH_MS = 60_000;
const COMPANY_REFRESH_WAIT_MS = 1_500;

interface LoadedCompany {
  company: PrintCompany | null;
  loadedAt: number;
}

const companies = new Map<string, LoadedCompany>();
const companyLoads = new Map<string, Promise<PrintCompany | null>>();

const loadCompany = (tenantId: string) => {
  let load = companyLoads.get(tenantId);
  if (!load) {
    load = container
      .resolve<IPrintTemplateService>("printTemplateService")
      .company()
      .then((found) => {
        const company = found.name ? found : null;
        companies.set(tenantId, { company, loadedAt: Date.now() });
        return company;
      })
      .catch(() => companies.get(tenantId)?.company ?? null)
      .finally(() => companyLoads.delete(tenantId));
    companyLoads.set(tenantId, load);
  }
  return load;
};

/**
 * The company prints are headed with. Read again after a minute so a name changed
 * in admin reaches the next slip, without holding the slip up on a slow network.
 */
export const printCompanyFor = async (tenantId: string): Promise<PrintCompany | null> => {
  const known = companies.get(tenantId);
  if (!known) return loadCompany(tenantId);
  if (Date.now() - known.loadedAt < COMPANY_FRESH_MS) return known.company;
  return Promise.race([
    loadCompany(tenantId),
    new Promise<PrintCompany | null>((resolve) =>
      setTimeout(() => resolve(known.company), COMPANY_REFRESH_WAIT_MS)
    ),
  ]);
};

/** The money receipts print amounts in, loaded once per signed-in company. */
const currencies = new Map<string, Promise<PriceCurrency | undefined>>();

export const printCurrencyFor = (tenantId: string) => {
  let currency = currencies.get(tenantId);
  if (!currency) {
    currency = container
      .resolve<ApiVenueSettingRepository>("venueSettingRepository")
      .get()
      .then((setting): PriceCurrency | undefined => setting.currency)
      .catch(() => {
        currencies.delete(tenantId);
        return undefined;
      });
    currencies.set(tenantId, currency);
  }
  return currency;
};

type ScopedPrinterClient = IPrinterClient & {
  configureScope?: (tenantId: string, registerId: string) => void;
  cleanup?: () => Promise<AgentCleanupReport>;
  listPrinterDevices?: (transport?: PrinterTransport) => Promise<AgentPrinter[]>;
};

/** What Settings needs to know about the agent probe, including a failure. */
type PrintAgentState = {
  available: boolean;
  version: string;
  elevated: boolean;
  status: PrintAgentStatus | null;
  error: string | null;
};

const printAgentStateFrom = (probe: PrintAgentProbe | null): PrintAgentState => ({
  available: probe?.status === "ready",
  version: probe?.health?.agentVersion ?? "",
  elevated: Boolean(probe?.health?.elevated),
  status: probe?.status ?? null,
  error: probe?.error ?? null,
});

const configureClient = async (
  tenantId: string,
  registerId: string
): Promise<IPrinterClient> => {
  const client = await getPrinterClient();
  // Both native engines keep per-register state (mobile bridge, desktop agent).
  (client as ScopedPrinterClient).configureScope?.(tenantId, registerId);
  return client;
};

export function usePrinterConnection(
  tenantId: string,
  registerId: string,
  locationId?: string
) {
  const [, setRevision] = useState(0);
  const [deviceNames, setDeviceNames] = useState<string[]>([]);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(isBrowserPrinting());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener(PRINTER_BINDINGS_CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PRINTER_BINDINGS_CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  /**
   * Whether this computer runs the desktop print agent. The boot probe is shared
   * with getPrinterClient(), so the first print already uses the right engine;
   * this state keeps the Settings copy in step when the probe settles late, and
   * exposes *why* the agent is unavailable so a misconfiguration is not silently
   * mistaken for "not installed".
   */
  const [printAgent, setPrintAgent] = useState<PrintAgentState>(() =>
    printAgentStateFrom(printAgentProbe())
  );
  /** Device metadata from the last discovery, used to save the queue identity. */
  const [devicePrinters, setDevicePrinters] = useState<AgentPrinter[]>([]);

  useEffect(() => {
    // A phone cannot reach a loopback agent, and the runtime is BROWSER anyway:
    // do not send a pointless request from every tablet.
    if (isBrowserPrinting()) return;
    let active = true;
    void probePrintAgent().then((probe) => {
      if (!active) return;
      setPrintAgent(printAgentStateFrom(probe));
    });
    return () => {
      active = false;
    };
  }, []);

  const store = readPrinterBindings(tenantId, registerId);
  const bindings = Object.values(store.bindings);
  const defaultBinding = store.defaultBindingId
    ? store.bindings[store.defaultBindingId] || null
    : null;

  const connect = useCallback(async () => {
    setIsConnecting(true);
    setError(null);
    try {
      const client = await configureClient(tenantId, registerId);
      await client.connect();
      setIsConnected(client.isConnected());
    } catch (caught) {
      const engineFallback = isBrowserPrinting()
        ? "Unable to start mobile printing"
        : isAgentPrinting()
          ? "Unable to connect to the print agent"
          : "Unable to connect to QZ Tray";
      const message = caught instanceof Error ? caught.message : engineFallback;
      setError(message);
      setIsConnected(false);
      throw caught;
    } finally {
      setIsConnecting(false);
    }
  }, [registerId, tenantId]);

  useEffect(() => {
    void connect().catch(() => undefined);
  }, [connect]);

  const discover = useCallback(
    async (transport?: PrinterTransport) => {
      setIsConnecting(true);
      setError(null);
      try {
        if (!isBrowserPrinting()) {
          // An operator pressing Discover/Connect is the way back to the agent
          // after a fallback, without reloading the page.
          resetPrinterClientCache();
          setPrintAgent(printAgentStateFrom(await probePrintAgent(true)));
        }
        const client = await configureClient(tenantId, registerId);
        const names = await client.findPrinters(transport);
        setDeviceNames(names);
        // The agent also returns each queue's stable identity. Keep it so the
        // Save path can store hardwareId/portName before the first print.
        const scoped = client as ScopedPrinterClient;
        if (transport && scoped.listPrinterDevices) {
          try {
            setDevicePrinters(await scoped.listPrinterDevices(transport));
          } catch {
            setDevicePrinters([]);
          }
        } else {
          setDevicePrinters([]);
        }
        setIsConnected(client.isConnected());
        return names;
      } catch (caught) {
        const message =
          caught instanceof Error ? caught.message : "Unable to discover printers";
        setError(message);
        throw caught;
      } finally {
        setIsConnecting(false);
      }
    },
    [registerId, tenantId]
  );

  /** The agent identity for a discovered queue name (empty when unknown). */
  const printerIdentity = useCallback(
    (deviceName: string): PrinterIdentity => identityForDevice(devicePrinters, deviceName),
    [devicePrinters]
  );

  const verify = useCallback(
    async (binding: PrinterBinding) => {
      setIsConnecting(true);
      setError(null);
      try {
        const client = await configureClient(tenantId, registerId);
        await client.testPrint(binding);
        setIsConnected(client.isConnected());
        return { ...binding, lastVerifiedAt: new Date().toISOString(), lastError: null };
      } catch (caught) {
        const message =
          caught instanceof Error ? caught.message : "Printer test failed";
        setError(message);
        throw caught;
      } finally {
        setIsConnecting(false);
      }
    },
    [registerId, tenantId]
  );

  const saveBinding = useCallback(
    (binding: PrinterBinding, makeDefault = false) =>
      savePrinterBinding(tenantId, registerId, binding, makeDefault),
    [registerId, tenantId]
  );

  const removeBinding = useCallback(
    (id: string) => removePrinterBinding(tenantId, registerId, id),
    [registerId, tenantId]
  );

  const makeDefault = useCallback(
    (id: string) => setDefaultPrinterBinding(tenantId, registerId, id),
    [registerId, tenantId]
  );

  const currentBindings = useCallback(
    () => listStoredPrinterBindings(tenantId, registerId),
    [registerId, tenantId]
  );

  const printerService =
    container.resolve<IKitchenPrinterService>("kitchenPrinterService");

  /**
   * Last-resort print targets taken from the back-office printer list.
   *
   * A phone can end up with no local binding at all (fresh tablet, or a WebView
   * that drops localStorage). A network printer configured in the back office is
   * still reachable from the tablet, so derive a binding from the printer record
   * instead of failing with "No checkout printer is connected".
   *
   * Desktop always has its local binding, so this never runs there.
   */
  const backendTargets = useCallback(
    async (place: PrintPlace, area?: PrinterArea): Promise<PrinterBinding[]> => {
      if (!isBrowserPrinting()) return [];
      // A kitchen ticket is not printed for an area, only a slip is.
      const wanted = takesArea(place) ? area : undefined;
      try {
        const result = await printerService.list({
          page: 1,
          limit: 100,
          locationId: locationId || undefined,
          sector: place,
          ...(wanted ? { area: wanted } : {}),
        });
        const reachable = result.printers
          .filter((printer) => Boolean(printer.ipAddress))
          .filter(
            (printer) =>
              !printer.sectors?.length || printer.sectors.includes(place)
          )
          // A printer set up for other areas of the venue never prints this one.
          .filter(
            (printer) =>
              !wanted || !printer.printsFor?.length || printer.printsFor.includes(wanted)
          );
        // A printer set up for the area beats one that names no area at all, the
        // same way the local bindings rank them: an unticked bar counter must not
        // take the KTV's slip alongside the KTV's own.
        const declared = wanted
          ? reachable.filter((printer) => Boolean(printer.printsFor?.length))
          : [];
        return (declared.length ? declared : reachable).map((printer) => ({
          id: `backend:${printer.id}`,
          backendPrinterId: printer.id,
          transport: "NETWORK" as const,
          displayName: printer.name,
          host: printer.ipAddress,
          port: printer.port,
          sectors: printer.sectors,
          printsFor: printer.printsFor,
          lastVerifiedAt: "",
          lastError: null,
        }));
      } catch {
        return [];
      }
    },
    [locationId, printerService]
  );

  /**
   * The register's bindings, with the print sectors the back office now gives
   * their printers.
   *
   * A binding only stores the sectors its printer had the last time that printer
   * was saved on this device, and only when the save's test print succeeded. So a
   * binding can name no sectors at all (saved before sectors existed) or ones the
   * back office has since changed — and then a KDS printer prints the guest's
   * bill. The printer record is the source of truth, so it decides here.
   */
  const bindingsWithSectors = useCallback(async () => {
    const current = currentBindings();
    if (!current.bindings.length) return current;
    let printers: KitchenPrinter[];
    try {
      const result = await printerService.list({
        page: 1,
        limit: 100,
        locationId: locationId || undefined,
      });
      printers = result.printers;
    } catch {
      return current;
    }
    if (!printers.length) return current;

    const byAddress = new Map<string, string>();
    const sectorsOf = new Map<string, PrinterSector[]>();
    const areasOf = new Map<string, PrinterArea[]>();
    for (const printer of printers) {
      sectorsOf.set(printer.id, printer.sectors || []);
      areasOf.set(printer.id, printer.printsFor || []);
      if (printer.ipAddress) {
        byAddress.set(
          `${printer.ipAddress.trim().toLowerCase()}:${printer.port || 9100}`,
          printer.id
        );
      }
    }
    const recordFor = (binding: PrinterBinding): string | undefined =>
      (binding.backendPrinterId && sectorsOf.has(binding.backendPrinterId)
        ? binding.backendPrinterId
        : undefined) ||
      (binding.transport === "NETWORK" && binding.host
        ? byAddress.get(
            `${binding.host.trim().toLowerCase()}:${binding.port || 9100}`
          )
        : undefined);
    const sectorsFor = (binding: PrinterBinding): PrinterSector[] | undefined => {
      const id = recordFor(binding);
      const declared = id ? sectorsOf.get(id) : undefined;
      return declared?.length ? declared : undefined;
    };
    const areasFor = (binding: PrinterBinding): PrinterArea[] | undefined => {
      // The record is the authority even when the back office cleared its places:
      // an empty answer is a printer that names no area, not an answer to ignore.
      const id = recordFor(binding);
      return id ? areasOf.get(id) : undefined;
    };

    let changed = false;
    const bindings = current.bindings.map((binding) => {
      const sectors = sectorsFor(binding);
      const printsFor = areasFor(binding);
      const sectorsSame =
        !sectors ||
        (binding.sectors?.length === sectors.length &&
          sectors.every((sector) => binding.sectors?.includes(sector)));
      const areasSame =
        !printsFor ||
        (binding.printsFor?.length === printsFor.length &&
          printsFor.every((area) => binding.printsFor?.includes(area)));
      if (sectorsSame && areasSame) return binding;
      changed = true;
      return {
        ...binding,
        ...(sectors ? { sectors } : {}),
        ...(printsFor ? { printsFor } : {}),
      };
    });
    if (!changed) return current;
    return {
      bindings,
      defaultBinding:
        bindings.find((binding) => binding.id === current.defaultBinding?.id) ||
        current.defaultBinding,
    };
  }, [currentBindings, locationId, printerService]);

  /**
   * The template a slip prints with: what the server resolves, and when it
   * answers with its built-in layout — or does not answer at all — the template
   * this outlet saved on the Print Template screen. The built-in layout knows
   * nothing of the sizes the shop set (its kitchen items print at double
   * height), so a saved template has to win even when it is not the flagged
   * default, otherwise the text size on that screen never reaches the paper.
   */
  const templateFor = useCallback(
    async (place: PrintPlace, type: PrintTemplateType = printPlaceToTemplateType(place)) => {
      const service = container.resolve<IPrintTemplateService>("printTemplateService");
      const savedFor = async () => {
        try {
          const listed = await service.list({
            page: 1,
            limit: 100,
            ...(locationId ? { locationId } : {}),
          });
          const picked = pickSavedPrintTemplate(place, listed?.templates || [], locationId);
          return picked
            ? { settings: picked.settings, paperWidth: picked.paperWidth }
            : undefined;
        } catch {
          return undefined;
        }
      };
      try {
        const resolved = await service.resolve({
          type,
          ...(locationId ? { locationId } : {}),
        });
        const own = { settings: resolved.settings, paperWidth: resolved.paperWidth };
        return resolved.source === "BUILTIN" ? (await savedFor()) || own : own;
      } catch {
        return savedFor();
      }
    },
    [locationId]
  );

  /**
   * The outlet's KDS stations, for a kitchen print from a caller that has none to
   * hand - a room tablet's order, say. Without them a ticket can only go to the
   * till's default printer, which is how a room's drink came out at the kitchen.
   */
  const stationsFor = useCallback(async (): Promise<StationRoute[]> => {
    if (!locationId) return [];
    try {
      const service = container.resolve<IKdsStationService>("kdsStationService");
      const listed = await service.list({ page: 1, limit: 100, locationId });
      return (listed?.stations || []).map((station) => ({
        id: station.id,
        name: station.name,
        printerIds: station.printerIds || [],
        categoryIds: station.routingRules?.categoryIds || [],
      }));
    } catch {
      return [];
    }
  }, [locationId]);

  /**
   * The device's printers, plus any station printer it never saved, reached by
   * address. A KTV ticket goes to the KTV room location's stations, whose printer
   * records are not the ones a waiter tablet at another location saved.
   */
  const withStationPrintersFor = useCallback(
    async (bindings: PrinterBinding[], routes: StationRoute[]) => {
      const missing = unboundStationPrinterIds(routes, bindings);
      if (!missing.length) return bindings;
      try {
        const { printers } = await printerService.list({ page: 1, limit: 100 });
        return withStationPrinters(bindings, printers, missing);
      } catch {
        return bindings;
      }
    },
    [printerService]
  );

  const printKitchen = useCallback(
    async (
      slip: KitchenSlip,
      stations: StationRoute[] = [],
      options: KitchenRoutingOptions = {}
    ): Promise<KitchenPrintPlan> => {
      const client = await configureClient(tenantId, registerId);
      const current = currentBindings();
      // A caller with no station list (a room tablet's order) still has to reach
      // the station of each item's category, so the outlet's stations are read here.
      const routes = stations.length ? stations : await stationsFor();
      const resolved = slip.template ? undefined : await templateFor("KDS");
      const template = slip.template || resolved?.settings;
      const paperWidth = slip.paperWidth || resolved?.paperWidth;
      const plan = groupKitchenJobs(
        slip.lines || [],
        await withStationPrintersFor(current.bindings, routes),
        current.defaultBinding,
        slip.stationId,
        routes,
        options
      );
      const lines = slip.lines || [];
      // Station routing can leave every line unrouted (for example a category
      // with no station, or a station whose printer is not bound on this
      // device). Rather than silently printing nothing, fall back to the
      // KDS/default printer so the kitchen ticket still reaches the paper.
      //
      // This fallback must NOT run when the caller requires strict station
      // routing (`requireStationRouting`). Otherwise a category that is not
      // assigned to the matching station would be sprayed onto the default KDS
      // printer (for example "only salad" routed to the drink-station printer
      // would still receive every other category). In strict mode the plan is
      // returned untouched so the caller can surface the unrouted lines.
      // A station with no printer this device can reach is reported to the caller,
      // never printed on some other printer.
      let jobs: PrinterJob[] = plan.jobs;
      if (
        !options.requireStationRouting &&
        !plan.missingPrinterRoutes.length &&
        !jobs.length &&
        lines.length
      ) {
        const kds = await bindingsWithSectors();
        const localTargets = resolveBindingsForPlace(
          kds.bindings,
          kds.defaultBinding,
          "KDS"
        );
        const targets = localTargets.length
          ? localTargets
          : await backendTargets("KDS");
        // With stations set up, an item none of them takes prints once.
        jobs = (routes.length ? targets.slice(0, 1) : targets).map((binding) => ({
          binding,
          lines,
        }));
      }

      const failures: string[] = [];
      for (const job of jobs) {
        try {
          await client.printKitchen(job.binding, {
            ...slip,
            template,
            paperWidth,
            lines: job.lines,
            stationId: job.station?.id || slip.stationId,
            stationName: job.station?.name || slip.stationName,
          });
        } catch (caught) {
          const message =
            caught instanceof Error ? caught.message : "Printer communication failed";
          failures.push(`${job.binding.displayName}: ${message}`);
        }
      }
      if (failures.length) {
        throw new Error(failures.join(" "));
      }
      return plan;
    },
    [
      backendTargets,
      bindingsWithSectors,
      currentBindings,
      registerId,
      stationsFor,
      templateFor,
      tenantId,
      withStationPrintersFor,
    ]
  );

  const printReceipt = useCallback(
    async (receipt: SaleReceipt) => {
      const client = await configureClient(tenantId, registerId);
      const current = await bindingsWithSectors();
      const area = receipt.area;
      const targetsFor = async (place: PrintPlace) => {
        const local = resolveBindingsForPlace(
          current.bindings,
          current.defaultBinding,
          place,
          area
        );
        return local.length ? local : backendTargets(place, area);
      };

      const printOne = async (slip: SaleReceipt) => {
        const place = slip.place || "CHECKOUT";
        let targets = await targetsFor(place);
        // The office copy goes to the till's own printer when there is no finance one.
        if (!targets.length && slip.copy === "FINANCE") targets = await targetsFor("CHECKOUT");
        if (!targets.length) {
          throw new Error(
            place === "FINANCE"
              ? "No finance printer is connected"
              : place === "KDS"
                ? "No KDS printer is connected"
                : "No checkout printer is connected"
          );
        }
        const resolved = slip.template ? undefined : await templateFor(place, slip.templateType);
        const template = slip.template || resolved?.settings;
        const paperWidth = slip.paperWidth || resolved?.paperWidth;
        const company =
          slip.company === undefined && place !== "FINANCE"
            ? printCompanyOf(
                await printCompanyFor(tenantId),
                slip.wholeShop ? undefined : slip.area
              )
            : slip.company;
        const currency = slip.currency || (await printCurrencyFor(tenantId));
        const logoOn = template ? template.header.logo : place === "CHECKOUT";
        const logo =
          slip.logo !== undefined
            ? slip.logo
            : company?.logoUrl && logoOn && slip.showLogo !== false
              ? await printLogoFor(company.logoUrl, paperWidth)
              : null;
        const ready = { ...slip, place, template, paperWidth, company, currency, logo };
        const failures: string[] = [];
        for (const target of targets) {
          try {
            await client.printReceipt(target, ready);
          } catch (caught) {
            const message =
              caught instanceof Error ? caught.message : "Printer communication failed";
            failures.push(`${target.displayName}: ${message}`);
          }
        }
        if (failures.length) throw new Error(failures.join(" "));
        return ready;
      };

      if (!receipt.sale || (receipt.place || "CHECKOUT") !== "CHECKOUT") {
        await printOne(receipt);
        return;
      }
      // A paid bill: the guest's copy settles which template applies, then the rest follow it.
      const resolved = receipt.template ? undefined : await templateFor("CHECKOUT");
      const template = receipt.template || resolved?.settings;
      const sale = { ...receipt, template, paperWidth: receipt.paperWidth || resolved?.paperWidth };
      for (const copy of checkoutCopies(template)) {
        await printOne(copySlip(sale, copy));
      }
    },
    [backendTargets, bindingsWithSectors, registerId, templateFor, tenantId]
  );

  const ticketWithDetails = useCallback(
    async (ticket: KdsTicket, orderLines?: SalesOrderLine[]) => {
      if (!ticket.kdsTicketLines?.length && !ticket.lines?.length) return ticket;
      // The caller may already hold the order lines (a room ticket prints them
      // for its hostess); otherwise read them so the ticket prints its item's
      // variant and options even when the ticket payload carries neither.
      const known = orderLines ?? undefined;
      if (known) return applyKdsTicketModifiers(ticket, known);
      if (!ticket.salesOrderId) return ticket;
      try {
        const service = container.resolve<ISalesOrderService>("salesOrderService");
        const result = await service.getSalesOrderLines(ticket.salesOrderId, {
          page: 1,
          limit: 200,
        });
        return applyKdsTicketModifiers(ticket, result.lines);
      } catch {
        // A ticket still prints if its order lines cannot be reloaded.
        return ticket;
      }
    },
    []
  );

  const printTicket = useCallback(
    async (
      ticket: KdsTicket,
      stations: StationRoute[] = [],
      orderLines?: SalesOrderLine[]
    ) => {
      const enriched = await ticketWithDetails(ticket, orderLines);
      const stationId = enriched.stationId || enriched.station?.id;
      const listed = stationId
        ? stations.find((station) => station.id === stationId)
        : undefined;
      const station: StationRoute | undefined = listed
        ? {
            ...listed,
            printerIds: listed.printerIds.length
              ? listed.printerIds
              : enriched.station?.printerIds || [],
            name: enriched.station?.name || listed.name,
          }
        : enriched.station
          ? {
              id: enriched.station.id,
              name: enriched.station.name,
              printerIds: enriched.station.printerIds,
              categoryIds: [],
            }
          : undefined;
      // A KTV room is printed under the tenant's own name, loaded once per company.
      const company = printCompanyOf(await printCompanyFor(tenantId), "KTV");
      const plan = await printKitchen(
        {
          ...kdsTicketSlip(enriched, company?.name),
          stationId,
          stationName: station?.name,
        },
        station ? [station] : []
      );
      if (station && !plan.jobs.length && plan.unrouted.length) {
        throw new NoKitchenPrinterError(
          [station.name],
          plan.unrouted.map((line) => line.name)
        );
      }
      return plan;
    },
    [printKitchen, tenantId, ticketWithDetails]
  );

  /** Removes stale print queues through the desktop agent (service = elevated). */
  const cleanupPrinters = useCallback(
    async (transport: PrinterTransport = "USB"): Promise<AgentCleanupReport> => {
      const client = await configureClient(tenantId, registerId);
      const scoped = client as ScopedPrinterClient;
      const cleanup = scoped.cleanup;
      if (!cleanup) {
        throw new Error("Printer cleanup needs the desktop print agent.");
      }
      const report = await cleanup();
      setRevision((value) => value + 1);
      // The dropdown must not keep offering the queues that were just removed.
      // Refresh the transport the operator is actually looking at.
      try {
        setDeviceNames(await client.findPrinters(transport));
        if (scoped.listPrinterDevices) {
          setDevicePrinters(await scoped.listPrinterDevices(transport));
        }
      } catch {
        // Cleanup succeeded; a failed refresh is not worth replacing that notice.
      }
      return report;
    },
    [registerId, tenantId]
  );

  return {
    bindings,
    defaultBinding,
    deviceNames,
    isConnected,
    isConnecting,
    error,
    nativeBridge: hasNativePrinterBridge(),
    printAgent,
    printerIdentity,
    connect,
    discover,
    verify,
    cleanupPrinters,
    saveBinding,
    removeBinding,
    makeDefault,
    printKitchen,
    printReceipt,
    printTicket,
    clearError: () => setError(null),
  };
}
