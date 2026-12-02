import type { Handoff, TireReading, TireSpec } from "./data/types";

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

export function tireRows(before: TireReading[] | undefined, after: TireReading[] | undefined) {
  return (after ?? []).map((t, i) => {
    const out = before?.find((b) => b.position === t.position) ?? before?.[i];
    const prev = out?.tread;
    const from = replacedTire(out, t);
    // a replaced tire has no wear: delta is left undefined so no "-13" is ever shown
    return { position: t.position, before: prev, after: t.tread, delta: prev === undefined || from ? undefined : t.tread - prev, replaced: from ? { from, to: { brand: t.brand, size: t.size, tread: t.tread } } : undefined };
  });
}

export function checklistIssues(checklist?: Handoff["checklist"]) {
  return Object.entries(checklist ?? {}).filter(([, v]) => !v.ok).map(([item, v]) => ({ item, note: v.note }));
}

export function nextHandoffId(all: Handoff[]) {
  const max = all.reduce((m, h) => Math.max(m, Number(h.id.replace(/\D/g, "")) || 0), 2000);
  return `HO-${max + 1}`;
}

/** The Check-out that is still Open for a trailer (falls back to the latest Check-out). */
export function findOpenStartInspection(all: Handoff[], trailerId: string) {
  return all.find((h) => h.trailerId === trailerId && h.type === "Check-out" && h.state === "Open") ?? findMatchingStartInspection(all, trailerId);
}
