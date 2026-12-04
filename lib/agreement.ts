import type { ChecklistAnswer, Severity } from "./data/types";
import { money } from "./format";

/** One damage found at a check-in / check-out (the office decides any charge later, on the Damage page). */
export interface DamageRow { item: string; severity: Severity; note: string; }

/** New damages (not known from the check-out) of a checklist. */
export function damageRows(checklist?: Record<string, ChecklistAnswer>): DamageRow[] {
  return Object.entries(checklist ?? {})
    .filter(([, a]) => !a.ok && !a.known)
    .map(([item, a]) => ({ item, severity: a.severity ?? "Minor", note: a.note }));
}

/** "Charged · $45.00" / "No charge (Road hazard)" */
export const payerLabel = (r: { payer?: "driver" | "company"; amount?: number; reason?: string }) =>
  r.payer === "driver" ? `Charged · ${money(r.amount ?? 0)}` : r.payer === "company" ? `No charge${r.reason ? ` (${r.reason})` : ""}` : "—";
