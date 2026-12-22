import type { BrakeReading, Handoff, TireReading, TireSpec } from "./data/types";

/** Most recent Check-out for a trailer (handoffs must be newest-first). */
export function findMatchingStartInspection(all: Handoff[], trailerId: string, before?: string, excludeId?: string) {
  return all.find((h) => h.trailerId === trailerId && h.type === "Check-out" && h.id !== excludeId && (!before || h.date <= before));
}

export function groupPhotos(photos?: string[]): Record<string, string[]> {
  const groups: Record<string, string[]> = {};
  for (const entry of photos ?? []) {
    const i = entry.indexOf("|");
    const angle = i < 0 ? "Photo" : entry.slice(0, i);
    (groups[angle] ??= []).push(i < 0 ? entry : entry.slice(i + 1));
  }
  return groups;
}

/** Was the tire at this position swapped between check-out and check-in? Returns the old tire, or null. */
export function replacedTire(out: TireReading | undefined, inn: TireReading): TireSpec | null {
  if (inn.replaced) return inn.replacedFrom ?? (out ? { brand: out.brand, size: out.size, tread: out.tread } : { brand: "—", size: "", tread: 0 });
  if (out && (out.brand !== inn.brand || out.size !== inn.size)) return { brand: out.brand, size: out.size, tread: out.tread };
  return null;
}
export const specLabel = (s: { brand: string; size: string }) => `${s.brand} ${s.size}`.trim();
/** "Replaced: Michelin 295/75R22.5 (18/32 out) → Bridgestone 295/75R22.5 (11/32 in)" */
export function replacementText(from: TireSpec, to: TireSpec) {
  return `Replaced: ${specLabel(from)} (${from.tread}/32 out) → ${specLabel(to)} (${to.tread}/32 in)`;
}

const MINUS = "\u2212";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** "−1/32", "+2/32", "0/32" (true minus sign, same everywhere) */
export const fmtDelta = (d: number, unit: "32" | "8") => `${d < 0 ? MINUS : d > 0 ? "+" : ""}${Math.abs(d)}/${unit}`;
/** "Michelin 295/75R22.5 · 10/32" */
export const tireCell = (t?: { brand: string; size: string; tread: number }) => (t ? `${specLabel(t)} · ${t.tread}/32` : "—");

export interface TireCompareRow {
  position: string;
  out?: TireSpec;
  inn: TireSpec;
  /** Tire replaced toggle was on, OR the brand/size differs from check-out. */
  replaced: boolean;
  /** check-in minus check-out in 32nds; undefined for replaced or unmatched tires (a swap has no wear) */
  delta?: number;
}
/**
 * THE tire comparison. Used by the wizard compare step, the report page and the PDF so they always agree.
 */
export function compareTires(out: TireReading[] | undefined, inn: TireReading[] | undefined) {
  const rows: TireCompareRow[] = (inn ?? []).map((t) => {
    const o = out?.find((x) => x.position === t.position);
    const from = replacedTire(o, t);
    const outSpec: TireSpec | undefined = o ? { brand: o.brand, size: o.size, tread: o.tread } : from ?? undefined;
    return {
      position: t.position,
      out: outSpec,
      inn: { brand: t.brand, size: t.size, tread: t.tread },
      replaced: !!from,
      delta: !from && o ? t.tread - o.tread : undefined,
    };
  });
  const replaced = rows.filter((r) => r.replaced).length;
  const wornRows = rows.filter((r) => !r.replaced && r.delta !== undefined && r.delta < 0);
  const total = rows.reduce((sum, r) => sum + (r.replaced ? 0 : (r.delta ?? 0)), 0);
  const label = `${plural(replaced, "tire")} replaced · ${plural(wornRows.length, "tire")} worn, total ${fmtDelta(total, "32")}`;
  return { rows, summary: { replaced, worn: wornRows.length, total, label } };
}

export interface BrakeCompareRow { position: string; out?: number; inn: number; replaced: boolean; delta?: number; }
/** Same logic for brakes: a replaced brake shows "Replaced" instead of a change. */
export function compareBrakes(out: BrakeReading[] | undefined, inn: BrakeReading[] | undefined) {
  const rows: BrakeCompareRow[] = (inn ?? []).map((b) => {
    const o = out?.find((x) => x.position === b.position);
    return { position: b.position, out: o?.lining, inn: b.lining, replaced: !!b.replaced, delta: !b.replaced && o ? b.lining - o.lining : undefined };
  });
  const replaced = rows.filter((r) => r.replaced).length;
  const wornRows = rows.filter((r) => !r.replaced && r.delta !== undefined && r.delta < 0);
  const total = rows.reduce((sum, r) => sum + (r.replaced ? 0 : (r.delta ?? 0)), 0);
  const label = `${plural(replaced, "brake")} replaced · ${plural(wornRows.length, "brake")} worn, total ${fmtDelta(total, "8")}`;
  return { rows, summary: { replaced, worn: wornRows.length, total, label } };
}

/** NEW issues found in this inspection (items already tracked as an open issue are "known", not new). */
export function checklistIssues(checklist?: Handoff["checklist"]) {
  return Object.entries(checklist ?? {}).filter(([, v]) => !v.ok && !v.known).map(([item, v]) => ({ item, note: v.note, severity: v.severity, condition: v.condition ?? "New", issueId: v.issueId }));
}

export function nextHandoffId(all: Handoff[]) {
  const max = all.reduce((m, h) => Math.max(m, Number(h.id.replace(/\D/g, "")) || 0), 2000);
  return `HO-${max + 1}`;
}

/** Historical comparisons use findMatchingStartInspection separately. */
export function findOpenStartInspection(all: Handoff[], trailerId: string) {
  const open = all.filter((h) => h.trailerId === trailerId && h.type === "Check-out" && h.state === "Open");
  return open.length === 1 ? open[0] : undefined;
}
