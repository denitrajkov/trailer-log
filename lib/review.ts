import type { Handoff, ReviewDecision, UserRole } from "./data/types";

/** Only Admin and Dispatcher / Safety can review a check-in. */
export const canReview = (role: UserRole) => role === "Admin" || role === "Dispatcher / Safety";

export const DECISIONS: { id: ReviewDecision; label: string; short: string; hint: string }[] = [
  { id: "no-damage", label: "No damage – normal wear", short: "No damage", hint: "No charge to the driver." },
  { id: "driver-charge", label: "Driver responsible – charge", short: "Driver charged", hint: "Enter the amount to charge and the reason." },
  { id: "not-driver", label: "Not driver's fault", short: "Not driver's fault", hint: "No charge. Say why." },
  { id: "maintenance", label: "Send to maintenance", short: "Maintenance", hint: "Sets the trailer status to In Maintenance." },
];
export const NOT_DRIVER_REASONS = ["Pre-existing", "Road hazard", "Other"] as const;

export const decisionLabel = (d: ReviewDecision) => DECISIONS.find((x) => x.id === d)?.short ?? d;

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
