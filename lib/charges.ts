import type { BrakeReading, ChargeLine, Charges, DamageReport, RentalInfo, TireReading } from "./data/types";
import type { DemoSettings } from "./data/defaults";
import { FEATURES } from "./features";

const DAY = 86_400_000;

export function rentalDays(outDate: string, inDate: string) {
  return Math.max(1, Math.ceil((new Date(inDate).getTime() - new Date(outDate).getTime()) / DAY));
}
export function rentalWeeks(days: number, rounding: DemoSettings["rentRounding"]) {
  if (rounding === "exact") return Math.round((days / 7) * 100) / 100;
  if (rounding === "nearest") return Math.max(1, Math.round(days / 7));
  return Math.max(1, Math.ceil(days / 7));
}
export const sumCharges = (lines: ChargeLine[]) => Math.round(lines.filter((l) => !l.waived).reduce((s, l) => s + l.amount, 0) * 100) / 100;

/**
 * Wear charges for a returned rental.
 * Tire: (out - in) 32nds x rate, never negative (a better tire than at check-out is flagged "Tire replaced", $0).
 * Brake: (out - in) 8ths x rate, never negative.
 */
export function computeCharges(opts: {
  outDate: string; inDate: string; rental: RentalInfo; outTires?: TireReading[]; inTires?: TireReading[];
  outBrakes?: BrakeReading[]; inBrakes?: BrakeReading[]; damages?: DamageReport[]; rounding: DemoSettings["rentRounding"];
  /** Include tire and brake wear lines. Defaults to FEATURES.wearCharges. */
  wear?: boolean;
}): Charges {
  const { rental } = opts;
  const days = rentalDays(opts.outDate, opts.inDate);
  const weeks = rentalWeeks(days, opts.rounding);
  const wear = opts.wear ?? FEATURES.wearCharges;
  const lines: ChargeLine[] = [
    { id: "rent", kind: "rent", label: `Rent: ${days} day${days === 1 ? "" : "s"} billed as ${weeks} week${weeks === 1 ? "" : "s"}`, qty: weeks, unit: "week", rate: rental.weeklyRent, amount: Math.round(weeks * rental.weeklyRent * 100) / 100 },
  ];
  for (const t of wear ? (opts.inTires ?? []) : []) {
    const before = opts.outTires?.find((x) => x.position === t.position);
    if (!before) continue;
    const worn = before.tread - t.tread;
    const label = `Tire ${t.position} wear (${before.tread}/32 → ${t.tread}/32)`;
    // a swapped tire (flagged, or different brand/size) is never charged for wear
    if (t.replaced || before.brand !== t.brand || before.size !== t.size || worn < 0) lines.push({ id: `tire-${t.position}`, kind: "tire", label, qty: 0, unit: "1/32", rate: rental.tireRate, amount: 0, flag: "Tire replaced" });
    else if (worn > 0) lines.push({ id: `tire-${t.position}`, kind: "tire", label, qty: worn, unit: "1/32", rate: rental.tireRate, amount: Math.round(worn * rental.tireRate * 100) / 100 });
  }
  for (const b of wear ? (opts.inBrakes ?? []) : []) {
    const before = opts.outBrakes?.find((x) => x.position === b.position);
    if (!before) continue;
    const worn = b.replaced ? 0 : Math.max(0, before.lining - b.lining);
    if (worn > 0) lines.push({ id: `brake-${b.position}`, kind: "brake", label: `Brake ${b.position} wear (${before.lining}/8 → ${b.lining}/8)`, qty: worn, unit: "1/8", rate: rental.brakeRate, amount: Math.round(worn * rental.brakeRate * 100) / 100 });
  }
  for (const d of opts.damages ?? []) {
    lines.push({ id: `damage-${d.id}`, kind: "damage", label: `Damage ${d.id}: ${d.title}`, qty: 1, unit: "report", rate: d.cost, amount: d.cost });
  }
  return { lines, days, weeks, total: sumCharges(lines), computedAt: new Date().toISOString() };
}
