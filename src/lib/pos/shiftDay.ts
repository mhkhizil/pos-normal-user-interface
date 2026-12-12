import type { CurrentShift } from "@/core/domain/entities/Shift";

const HOUR = 3_600_000;

/** Where a room board's day stands: fine, ending within the hour, or over. */
export function dayStatus(dueAt: string | null, now: number): "none" | "ok" | "ending" | "over" {
  if (!dueAt) return "none";
  const left = new Date(dueAt).getTime() - now;
  if (left <= 0) return "over";
  return left <= HOUR ? "ending" : "ok";
}

/** Signing in this soon after a shift closed does not open a new one by itself. */
export const RECENT_CLOSE_HOURS = 4;

/** The device's last shift closed so recently that a sign-in is likely not the start of selling. */
export function closedRecently(lastClosedAt: string | null | undefined, now: number): boolean {
  if (!lastClosedAt) return false;
  const closed = new Date(lastClosedAt).getTime();
  return Number.isFinite(closed) && now - closed < RECENT_CLOSE_HOURS * HOUR;
}

/**
 * The shift this cashier may sell on: on a per-login device only their own, on a
 * daily one whoever's is open. Empty when there is none.
 */
export function usableShiftId(
  current: Pick<CurrentShift, "shiftRule" | "shift"> | null,
  cashierId: string
): string {
  if (!current?.shift) return "";
  const { shift, shiftRule } = current;
  return shiftRule === "DAILY" || shift.cashierId === cashierId ? shift.id : "";
}
