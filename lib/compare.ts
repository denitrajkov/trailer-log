import type { Handoff, TireReading } from "./data/types";

/** Most recent Start inspection for a trailer (handoffs must be newest-first). */
export function findMatchingStartInspection(all: Handoff[], trailerId: string, before?: string, excludeId?: string) {
  return all.find((h) => h.trailerId === trailerId && h.type === "Start inspection" && h.id !== excludeId && (!before || h.date <= before));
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

export function tireRows(before: TireReading[] | undefined, after: TireReading[] | undefined) {
  return (after ?? []).map((t, i) => {
    const prev = before?.find((b) => b.position === t.position)?.tread ?? before?.[i]?.tread;
    return { position: t.position, before: prev, after: t.tread, delta: prev === undefined ? undefined : t.tread - prev };
  });
}

export function checklistIssues(checklist?: Handoff["checklist"]) {
  return Object.entries(checklist ?? {}).filter(([, v]) => !v.ok).map(([item, v]) => ({ item, note: v.note }));
}

export function nextHandoffId(all: Handoff[]) {
  const max = all.reduce((m, h) => Math.max(m, Number(h.id.replace(/\D/g, "")) || 0), 2000);
  return `HO-${max + 1}`;
}

/** The Start inspection that is still Open for a trailer (falls back to the latest Start inspection). */
export function findOpenStartInspection(all: Handoff[], trailerId: string) {
  return all.find((h) => h.trailerId === trailerId && h.type === "Start inspection" && h.state === "Open") ?? findMatchingStartInspection(all, trailerId);
}
