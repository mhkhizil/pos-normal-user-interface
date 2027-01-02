import { describe, expect, it } from "vitest";
import { DiningTable, DiningZone } from "@/core/domain/entities/Cashier";
import { soldAtLocation, tablesAtLocation, zonesAtLocation } from "../locationScope";

const zones = [
  new DiningZone({ id: "shared", locationId: null }),
  new DiningZone({ id: "restaurant", locationId: "loc-r" }),
  new DiningZone({ id: "bar", locationId: "loc-b" }),
];
const tables = ["shared", "restaurant", "bar", "unknown"].map(
  (zoneId) => new DiningTable({ id: `t-${zoneId}`, zoneId })
);

describe("location scope", () => {
  it("sells an item with no location chosen everywhere", () => {
    expect(soldAtLocation({}, "loc-r")).toBe(true);
    expect(soldAtLocation({ locationIds: [] }, "loc-r")).toBe(true);
  });

  it("sells an item only at its chosen locations", () => {
    expect(soldAtLocation({ locationIds: ["loc-r"] }, "loc-r")).toBe(true);
    expect(soldAtLocation({ locationIds: ["loc-r"] }, "loc-b")).toBe(false);
  });

  it("shows this location's zones and the shared ones", () => {
    expect(zonesAtLocation(zones, "loc-r").map((z) => z.id)).toEqual(["shared", "restaurant"]);
  });

  it("hides only tables known to be at another location", () => {
    expect(tablesAtLocation(tables, zones, "loc-r").map((t) => t.zoneId)).toEqual([
      "shared",
      "restaurant",
      "unknown",
    ]);
  });

  it("hides nothing before the location or the zones are known", () => {
    expect(zonesAtLocation(zones, "")).toHaveLength(3);
    expect(tablesAtLocation(tables, [], "loc-r")).toHaveLength(4);
    expect(soldAtLocation({ locationIds: ["loc-b"] }, "")).toBe(true);
  });
});
