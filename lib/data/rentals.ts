import type { Handoff } from "./types";

/**
 * Rule: one driver can have only ONE trailer checked out at a time.
 * Pure helpers over the handoff list. The data layer (storage.ts) calls them on every write, so the rule holds
 * no matter which screen saves the record. The Supabase version replaces this with a partial unique index:
 *   create unique index one_open_rental_per_driver on handoffs (driver_id) where type = 'Check-out' and state = 'Open';
 */
export const isOpenRental = (h: Handoff) => h.type === "Check-out" && h.state === "Open";

export function duplicateTrailer(all: Handoff[]) {
  const seen = new Set<string>();
  for (const h of all) {
    if (!isOpenRental(h)) continue;
    if (seen.has(h.trailerId)) return h.trailerId;
    seen.add(h.trailerId);
  }
}

export function returnProblem(checkout: Handoff | undefined, when: string) {
  if (!checkout || !isOpenRental(checkout) || checkout.linkedId)
    return "A single unlinked open check-out is required. Check the trailer history.";
  const start = Date.parse(checkout.date);
  const end = Date.parse(when);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "Check the departure and return dates.";
  return end < start ? "Return cannot be before check-out." : "";
}

/** The open Check-out of this driver, if any. */
export const openRentalOf = (handoffs: Handoff[], driverId: string, exceptTrailerId?: string): Handoff | undefined =>
  handoffs.find((h) => isOpenRental(h) && h.driverId === driverId && h.trailerId !== exceptTrailerId);

/** The first driver that has more than one open Check-out in this list (undefined when the rule holds). */
export function duplicateOpenRental(handoffs: Handoff[]): { driverId: string; first: Handoff; second: Handoff } | undefined {
  const seen = new Map<string, Handoff>();
  for (const h of handoffs) {
    if (!isOpenRental(h)) continue;
    const prev = seen.get(h.driverId);
    if (prev) return { driverId: h.driverId, first: prev, second: h };
    seen.set(h.driverId, h);
  }
  return undefined;
}
