import type { DiningTable, DiningZone, Product } from "@/core/domain/entities/Cashier";

/** Sold at this location: one of those chosen, or none chosen (sold everywhere). */
export const soldAtLocation = (
  product: Pick<Product, "locationIds">,
  locationId?: string
): boolean =>
  !locationId || !product.locationIds?.length || product.locationIds.includes(locationId);

/** The zones on this location's floor, with those shared by every location. */
export const zonesAtLocation = (zones: DiningZone[], locationId?: string): DiningZone[] =>
  zones.filter((zone) => !locationId || !zone.locationId || zone.locationId === locationId);

/** Leaves out only tables whose zone is known to be at another location. */
export const tablesAtLocation = (
  tables: DiningTable[],
  zones: DiningZone[],
  locationId?: string
): DiningTable[] => {
  const here = new Set(zonesAtLocation(zones, locationId).map((zone) => zone.id));
  const elsewhere = new Set(zones.filter((zone) => !here.has(zone.id)).map((zone) => zone.id));
  return elsewhere.size ? tables.filter((table) => !elsewhere.has(table.zoneId)) : tables;
};
