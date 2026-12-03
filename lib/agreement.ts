import type { ChargeLine, Charges, ChecklistAnswer, Payer, Severity } from "./data/types";
import type { DemoSettings } from "./data/defaults";
import { sumCharges } from "./charges";
import { money } from "./format";

/** One damage found at a check-in, with its "who pays" decision. */
export interface DamageRow { item: string; severity: Severity; note: string; payer?: Payer; amount?: number; reason?: string; }

/** New damages (not known from the check-out) of a checklist. */
export function damageRows(checklist?: Record<string, ChecklistAnswer>): DamageRow[] {
  return Object.entries(checklist ?? {})
    .filter(([, a]) => !a.ok && !a.known)
    .map(([item, a]) => ({ item, severity: a.severity ?? "Minor", note: a.note, payer: a.payer, amount: a.payAmount, reason: a.payReason }));
}
export const charged = (rows: DamageRow[]) => rows.filter((r) => r.payer === "driver" && (r.amount ?? 0) > 0);
export const pending = (rows: DamageRow[]) => rows.filter((r) => r.payer === "later");
export const driverTotal = (rows: DamageRow[]) => Math.round(charged(rows).reduce((s, r) => s + (r.amount ?? 0), 0) * 100) / 100;
export const payerLabel = (r: Pick<DamageRow, "payer" | "amount" | "reason">) =>
  r.payer === "driver" ? `Driver · ${money(r.amount ?? 0)}` : r.payer === "company" ? `Company${r.reason ? ` (${r.reason})` : ""}` : r.payer === "later" ? "Decide later" : "—";

/**
 * The text the driver signs. No damages (or only company-paid ones): the agreement text. Pending decisions: the "decide later"
 * text. Driver charges: the charges text with the total. Mixed: both, naming which damages are charged and which are pending.
 */
export function signatureText(s: Pick<DemoSettings, "agreementText" | "agreementPendingText" | "agreementChargesText">, rows: DamageRow[]): string {
  const c = charged(rows);
  const p = pending(rows);
  if (!c.length && !p.length) return s.agreementText;
  const both = c.length > 0 && p.length > 0;
  const parts: string[] = [];
  if (c.length) parts.push(s.agreementChargesText.replace("{total}", money(driverTotal(rows))) + (both ? ` Charged: ${c.map((r) => `${r.item} (${money(r.amount ?? 0)})`).join(", ")}.` : ""));
  if (p.length) parts.push(s.agreementPendingText + (both ? ` Pending: ${p.map((r) => r.item).join(", ")}.` : ""));
  return parts.join(" ");
}

/** Adds one "damage" charge line per driver-charged damage (replacing lines of the same item). */
export function withDamageCharges(charges: Charges | undefined, rows: DamageRow[]): Charges | undefined {
  if (!charges) return charges;
  const lines: ChargeLine[] = [
    ...charges.lines.filter((l) => !l.id.startsWith("dmg-")),
    ...charged(rows).map((r): ChargeLine => ({ id: `dmg-${r.item}`, kind: "damage", label: `Damage charge: ${r.item} (${r.severity.toUpperCase()})`, qty: 1, unit: "each", rate: r.amount ?? 0, amount: r.amount ?? 0 })),
  ];
  return { ...charges, lines, total: sumCharges(lines) };
}
