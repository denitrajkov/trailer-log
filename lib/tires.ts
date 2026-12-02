import type { TireEvent, TireReading, TireSpec, Trailer } from "./data/types";
import { newId } from "./data/ids";
import { audit } from "./data/actions";
import { specLabel } from "./compare";

/** Tread depth limits, in 32nds. */
export const TREAD = { max: 20, high: 14, legalMin: 2 } as const;

export type TreadProblem = "range" | "high" | "low";
export function treadProblem(v: number): TreadProblem | null {
  if (!Number.isFinite(v) || v < 0 || v > TREAD.max) return "range";
  if (v > TREAD.high) return "high";
  if (v < TREAD.legalMin) return "low";
  return null;
}
export function treadMessage(v: number): { tone: "error" | "warn"; text: string } | null {
  const p = treadProblem(v);
  if (p === "range") return { tone: "error", text: `Tread must be between 0 and ${TREAD.max}/32.` };
  if (p === "high") return { tone: "warn", text: "Unusually high for a trailer tire (new tires are usually 10–12/32). Please double-check." };
  if (p === "low") return { tone: "error", text: `Below the legal minimum of ${TREAD.legalMin}/32.` };
  return null;
}
/** Tires over the "unusually high" line that need an explicit confirmation before saving. */
export const highTires = (tires: TireReading[]) => tires.filter((t) => treadProblem(t.tread) === "high");
export const highKey = (t: { position: string; tread: number }) => `${t.position}:${t.tread}`;

const spec = (t: TireReading): TireSpec => ({ brand: t.brand, size: t.size, tread: t.tread });

/**
 * Edit Trailer: a changed brand or size at a position counts as a replacement.
 * Returns the trailer with the new events appended to its tire history, and writes the audit entries.
 */
export function withEditReplacements(prev: Trailer | undefined, next: Trailer, by: string): Trailer {
  if (!prev) return next;
  const events: TireEvent[] = [];
  for (const t of next.tires) {
    const old = prev.tires.find((x) => x.position === t.position);
    if (old && (old.brand !== t.brand || old.size !== t.size)) {
      events.push({ id: newId("te"), at: new Date().toISOString(), position: t.position, source: "edit", by, from: spec(old), to: spec(t) });
    }
  }
  if (!events.length) return next;
  for (const e of events) audit(`Tire replaced at position ${e.position}`, `${next.unit} · ${specLabel(e.from)} → ${specLabel(e.to)} (edit)`, `/trailers/${next.id}`);
  return {
    ...next,
    tireEvents: [...(next.tireEvents ?? []), ...events],
    // a new tire starts a new tread history
    tires: next.tires.map((t) => (events.some((e) => e.position === t.position) ? { ...t, history: [t.tread] } : t)),
  };
}
