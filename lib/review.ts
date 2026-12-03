import type { Handoff, ReviewDecision, UserRole } from "./data/types";

/** Only Admin and Dispatcher / Safety can review a check-in. */
export const canReview = (role: UserRole) => role === "Admin" || role === "Dispatcher / Safety";

/** Labels of the old review decisions (kept so earlier reviews still display; no longer offered). */
const OLD_LABELS: Record<ReviewDecision, string> = { "no-damage": "No damage", "driver-charge": "Driver charged", "not-driver": "Not driver's fault", maintenance: "Maintenance (old)" };
export const decisionLabel = (d: ReviewDecision) => OLD_LABELS[d] ?? d;

/** Soft pill colours (text is the dark variant, so they pass AA). */
export const decisionClass: Record<ReviewDecision, string> = {
  "no-damage": "bg-ok-soft text-ok-ink",
  "driver-charge": "bg-danger-soft text-danger-ink",
  "not-driver": "bg-info-soft text-info-ink",
  maintenance: "bg-warn-soft text-warn-ink",
};

export const reviewStatusClass: Record<Handoff["status"], string> = {
  Completed: "bg-ok-soft text-ok-ink",
  "Pending review": "bg-warn-soft text-warn-ink",
  Reviewed: "bg-info-soft text-info-ink",
};

/** "Driver responsible – $150.00" style one-liner for logs and the PDF. */
export function reviewSummary(h: Handoff, money: (n: number) => string) {
  const r = h.review;
  if (!r) return "";
  return `${decisionLabel(r.decision)}${r.decision === "driver-charge" && r.amount !== undefined ? ` · ${money(r.amount)}` : ""}`;
}

/** Total charged to a driver through reviews (decision "Driver responsible"). */
export function driverCharges(handoffs: Handoff[], driverId: string) {
  const list = handoffs.filter((h) => h.driverId === driverId && h.review?.decision === "driver-charge" && (h.review.amount ?? 0) > 0);
  return { list, total: Math.round(list.reduce((s, h) => s + (h.review?.amount ?? 0), 0) * 100) / 100 };
}
