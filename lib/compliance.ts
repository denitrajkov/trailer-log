import type { Trailer } from "./data/types";
import type { DemoSettings } from "./data/defaults";
import { audit } from "./data/actions";
import { calendarDay } from "./format";

/** The two compliance dates managed on the trailer itself (never in Check-out / Check-in). */
export type ComplianceKey = "inspection" | "registration";
export type ComplianceState = "valid" | "soon" | "expired" | "missing";

export const COMPLIANCE_ITEMS: { key: ComplianceKey; label: string; short: string; field: "inspectionExpiry" | "registrationExpiry"; doc: "inspectionDoc" | "registrationDoc"; docLabel: string }[] = [
  { key: "inspection", label: "Annual inspection", short: "Inspection", field: "inspectionExpiry", doc: "inspectionDoc", docLabel: "Inspection certificate" },
  { key: "registration", label: "Registration", short: "Registration", field: "registrationExpiry", doc: "registrationDoc", docLabel: "Registration" },
];

const DAY = 86_400_000;
/** yyyy-mm-dd of "today" in the fleet time zone, as a UTC midnight. */
const todayUtc = (now: number) => Date.parse(`${calendarDay(now)}T00:00:00Z`);
const isIso = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const fmtDate = (iso?: string) => (isIso(iso) ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—");
/** inspection date + 12 months (Feb 29 becomes Feb 28 / Mar 1 safely via UTC month math). */
export function plusYear(iso: string): string {
  if (!isIso(iso)) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // Feb 29 → Feb 28
  return d.toISOString().slice(0, 10);
}

export interface ComplianceStatus { state: ComplianceState; days: number | null; /** "Expires in 12 days" / "Expired 5 days ago" / "Valid" / "Missing" */ text: string; }
export function dateStatus(iso: string | undefined, warnDays: number, now: number): ComplianceStatus {
  if (!isIso(iso)) return { state: "missing", days: null, text: "Missing" };
  const days = Math.round((Date.parse(`${iso}T00:00:00Z`) - todayUtc(now)) / DAY);
  if (days < 0) return { state: "expired", days, text: `Expired ${-days} day${days === -1 ? "" : "s"} ago` };
  if (days <= warnDays) return { state: "soon", days, text: days === 0 ? "Expires today" : `Expires in ${days} day${days === 1 ? "" : "s"}` };
  return { state: "valid", days, text: "Valid" };
}

export const stateClass: Record<ComplianceState, string> = {
  valid: "border-ok-line bg-ok-soft text-ok-ink",
  soon: "border-warn-line bg-warn-soft text-warn-ink",
  expired: "border-danger-line bg-danger-soft text-danger-ink",
  missing: "border-line bg-tint text-secondary",
};
const RANK: Record<ComplianceState, number> = { expired: 3, soon: 2, missing: 1, valid: 0 };

export interface ComplianceEntry extends ComplianceStatus { item: (typeof COMPLIANCE_ITEMS)[number]; date?: string; }
export const complianceEntries = (t: Trailer, s: Pick<DemoSettings, "complianceWarnDays">, now: number): ComplianceEntry[] =>
  COMPLIANCE_ITEMS.map((item) => ({ item, date: t[item.field], ...dateStatus(t[item.field], s.complianceWarnDays, now) }));

/** The worst item of a trailer, with the short text used in the list: "Inspection expired", "Registration in 12 d", "Inspection missing". */
export function worstCompliance(t: Trailer, s: Pick<DemoSettings, "complianceWarnDays">, now: number): { state: ComplianceState; text: string } {
  const worst = complianceEntries(t, s, now).reduce((a, b) => (RANK[b.state] > RANK[a.state] ? b : a));
  if (worst.state === "valid") return { state: "valid", text: "Valid" };
  const name = worst.item.short;
  return { state: worst.state, text: worst.state === "expired" ? `${name} expired` : worst.state === "soon" ? `${name} in ${worst.days} d` : `${name} missing` };
}
export const hasState = (t: Trailer, state: ComplianceState, s: Pick<DemoSettings, "complianceWarnDays">, now: number) => complianceEntries(t, s, now).some((e) => e.state === state);

/** Check-out lock: the reason shown in the picker ("Annual inspection expired"), or null. Missing dates never block. */
export function checkoutBlock(t: Trailer, s: Pick<DemoSettings, "complianceWarnDays" | "blockExpiredCheckout">, now: number): string | null {
  if (!s.blockExpiredCheckout) return null;
  const e = complianceEntries(t, s, now).find((x) => x.state === "expired");
  return e ? `${e.item.label} expired` : null;
}
/** Amber banner lines at Check-out: "Registration expires in 12 days". */
export const checkoutNotices = (t: Trailer, s: Pick<DemoSettings, "complianceWarnDays">, now: number) =>
  complianceEntries(t, s, now).filter((e) => e.state === "soon").map((e) => `${e.item.label} ${e.text.charAt(0).toLowerCase()}${e.text.slice(1)}`);

/** Audit entries for every compliance date / document that changed between two versions of a trailer. */
export function auditCompliance(prev: Trailer | undefined, next: Trailer) {
  const href = `/trailers/${next.id}`;
  const dateOf = (t: Trailer | undefined, f: "inspectionDate" | "inspectionExpiry" | "registrationExpiry") => (t?.[f] as string | undefined) ?? "";
  const dates: ["inspectionDate" | "inspectionExpiry" | "registrationExpiry", string][] = [
    ["inspectionDate", "Annual inspection date"],
    ["inspectionExpiry", "Annual inspection expires"],
    ["registrationExpiry", "Registration expires"],
  ];
  for (const [f, label] of dates) if (dateOf(prev, f) !== dateOf(next, f)) audit("Compliance date changed", `${next.unit} · ${label}: ${fmtDate(dateOf(prev, f))} → ${fmtDate(dateOf(next, f))}`, href);
  for (const item of COMPLIANCE_ITEMS) {
    const a = prev?.[item.doc]?.src;
    const b = next[item.doc]?.src;
    if (a !== b) audit(b ? (a ? "Compliance document replaced" : "Compliance document added") : "Compliance document removed", `${next.unit} · ${item.docLabel}${b ? ` (${next[item.doc]?.name})` : ""}`, href);
  }
}
