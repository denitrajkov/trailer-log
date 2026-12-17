import { data, write } from "./data/storage";
import { audit } from "./data/actions";
import { getSession } from "./data/session";
import { newId } from "./data/ids";
import { groupPhotos } from "./compare";
import type { Handoff, Issue, IssueEvent, KnownIssue, Responsibility, Severity, StatusEvent, Trailer } from "./data/types";
import { payerLabel } from "./agreement";

const DAY = 86_400_000;
/** Label of the pre-marked checklist answer for an item that is already a known open MINOR damage. */
export const KNOWN_LABEL = "Known damage (can rent)";
export const FIXED_RETURN = "Damage fixed — returned to yard";

export const SEVERITY_HELP: Record<Severity, { title: string; examples: string }> = {
  Major: { title: "MAJOR — safety related", examples: "lights not working, brakes / air lines, tires below legal minimum or damaged, doors or locking bars not closing, landing gear, suspension, reefer unit not working" },
  Minor: { title: "MINOR — cosmetic / non-safety", examples: "scratches, small dents, torn mud flap, dirty interior, missing piece of reflective tape" },
};

export const openIssues = (all: Issue[], trailerId?: string) => all.filter((i) => i.status === "Open" && (!trailerId || i.trailerId === trailerId));
export const sevOf = (i: Pick<Issue, "severity">): Severity => i.severity ?? "Minor";
export const openMajor = (all: Issue[], trailerId: string) => openIssues(all, trailerId).filter((i) => sevOf(i) === "Major");
export const openMinor = (all: Issue[], trailerId: string) => openIssues(all, trailerId).filter((i) => sevOf(i) === "Minor");
export const daysOpen = (i: Issue, now: number) => Math.max(0, Math.floor((now - new Date(i.reportedAt).getTime()) / DAY));
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export const issueStatusClass: Record<Issue["status"], string> = {
  Open: "bg-danger-soft text-danger-ink",
  Repaired: "bg-ok-soft text-ok-ink",
  Closed: "bg-tint text-secondary",
};
export const statusLabel = (s: Issue["status"]) => (s === "Repaired" ? "Fixed" : s);

export function nextIssueId(all: Issue[]) {
  const max = all.reduce((m, d) => Math.max(m, Number(d.id.replace(/\D/g, "")) || 0), 1000);
  return `ISS-${max + 1}`;
}
const ev = (kind: IssueEvent["kind"], text: string, extra?: Partial<IssueEvent>): IssueEvent => ({ id: newId("ise"), at: new Date().toISOString(), by: getSession().name, kind, text, ...extra });

/** "Lights – left rear tail light broken (reported Dec 2)" */
export const issueLine = (i: Pick<KnownIssue, "item" | "note" | "reportedAt">) => `${i.item} – ${i.note} (reported ${shortDate(i.reportedAt)})`;
export const toKnown = (i: Issue): KnownIssue => ({ id: i.id, severity: sevOf(i), item: i.item, note: i.note, reportedAt: i.reportedAt });

/** Writes a trailer status change plus a timeline entry. */
function setTrailerStatus(trailerId: string, status: Trailer["status"], event: Omit<StatusEvent, "id" | "at" | "by">) {
  const at = new Date().toISOString();
  const by = getSession().name;
  return write("trailers", data.trailers().map((t) => (t.id === trailerId ? { ...t, status, statusLog: [...(t.statusLog ?? []), { id: newId("st"), at, by, ...event }] } : t)));
}

/**
 * Keeps the trailer status in line with its open damages (never touches a Checked Out trailer):
 * an open MAJOR damage makes an In Yard trailer Damaged; when no MAJOR is left a Damaged trailer returns to In Yard.
 * Returns what changed.
 */
export function syncTrailerStatus(trailerId: string, issue?: Issue): "damaged" | "returned" | null {
  const t = data.trailers().find((x) => x.id === trailerId);
  if (!t || t.status === "Checked Out") return null;
  const majors = openMajor(data.issues(), trailerId);
  if (majors.length && t.status === "In Yard") {
    const first = majors[0];
    if (setTrailerStatus(trailerId, "Damaged", { kind: "damaged", text: `Damaged — must be fixed first: ${first.item}`, issueId: first.id })) audit("Trailer marked Damaged", `${t.unit} · must be fixed first: ${first.item}`, `/trailers/${trailerId}`);
    return "damaged";
  }
  if (!majors.length && t.status === "Damaged") {
    if (setTrailerStatus(trailerId, "In Yard", { kind: "returned", text: FIXED_RETURN, issueId: issue?.id })) audit("Returned to yard", `${t.unit} · ${FIXED_RETURN}`, `/trailers/${trailerId}`);
    return "returned";
  }
  return null;
}

/** Item name of the damage created automatically when a tire is below the legal minimum. */
export const LEGAL_MIN_ITEM = "Tire below legal minimum";

/**
 * Check-out found a tire below the legal tread minimum: the trailer must be fixed first. Creates (or re-uses) an Open
 * MAJOR damage on the trailer, which also makes it Damaged. Returns the damage.
 */
export function reportTireBelowLegal(trailerId: string, positions: string, driver: { id: string; name: string }, handoffId = ""): Issue {
  const all = data.issues();
  const note = `Tire ${positions} below the legal minimum tread, found at check-out`;
  const existing = all.find((i) => i.trailerId === trailerId && i.item === LEGAL_MIN_ITEM && i.status === "Open");
  if (existing) return existing;
  const at = new Date().toISOString();
  const by = getSession().name;
  const issue: Issue = {
    company_id: getSession().company_id, id: nextIssueId(all), trailerId, item: LEGAL_MIN_ITEM, note, photos: [], severity: "Major",
    reportedBy: by, reportedAt: at, handoffId, handoffType: "Check-out", driverId: driver.id, driverName: driver.name, status: "Open",
    history: [ev("reported", `Damage created automatically at check-out (cannot be rented): ${note}`, { at, by })],
  };
  write("issues", [issue, ...all]);
  const unit = data.trailers().find((t) => t.id === trailerId)?.unit ?? trailerId;
  audit("Damage reported", `${issue.id} · ${unit} · can rent: No · ${LEGAL_MIN_ITEM}: ${note}`, `/damages/${issue.id}`);
  syncTrailerStatus(trailerId, issue);
  return issue;
}

/** Pre-release finding. No movement, rental, charge or driver assignment is created. */
export function reportBlockedCheckout(trailerId: string, findings: { item: string; note: string; photos: string[] }[], driver: { id: string; name: string }) {
  const trailer = data.trailers().find(t => t.id === trailerId);
  if (!trailer || trailer.status !== "In Yard" || data.handoffs().some(h => h.trailerId === trailerId && h.type === "Check-out" && h.state === "Open"))
    throw new Error("Trailer status changed. Check the current assignment.");
  if (!findings.length || findings.some(f => !f.note.trim())) throw new Error("Add a note for each major issue.");
  const all = data.issues();
  const created: Issue[] = [];
  const user = getSession();
  const at = new Date().toISOString();
  for (const finding of findings) {
    const id = nextIssueId([...created, ...all]);
    const detail = `Checkout stopped before release. ${finding.item}: ${finding.note}`;
    created.push({
      ...finding, id, company_id: trailer.company_id, trailerId, reportedBy: user.name, reportedAt: at,
      handoffId: "", handoffType: "Check-out", driverId: driver.id, driverName: driver.name,
      severity: "Major", status: "Open", history: [ev("reported", detail, { at })],
    });
    audit("Checkout blocked", `${trailer.unit} / ${id} / ${detail}`, `/damages/${id}`);
  }
  write("issues", [...created, ...all]);
  syncTrailerStatus(trailerId, created[0]);
  return created;
}

/**
 * Called after a Check-out / Check-in is saved: every checklist item marked Issue (and not already a known damage)
 * becomes an Open damage on the trailer. An item that is already open gets a "seen again" history entry instead of a
 * duplicate (and is raised to MAJOR if it is now reported as major). Known damages carried on a check-out get a "released" entry.
 */
export function syncIssuesFromHandoff(h: Handoff, driverName: string, atIso: string): Issue[] {
  const all = data.issues();
  const photosByItem = groupPhotos(h.photos);
  const created: Issue[] = [];
  let next = [...all];
  const by = h.createdBy ?? getSession().name;
  for (const [item, a] of Object.entries(h.checklist ?? {})) {
    if (a.ok) continue;
    if (a.known) {
      next = next.map((i) => (i.id === a.issueId ? { ...i, history: [...i.history, ev("released", `Trailer released at check-out ${h.id} to ${driverName} with this known damage (acknowledged by the driver)`, { handoffId: h.id, by })] } : i));
      continue;
    }
    const severity: Severity = a.severity ?? "Minor";
    const existing = next.find((i) => i.trailerId === h.trailerId && i.item === item && i.status === "Open");
    if (existing) {
      const raise = severity === "Major" && sevOf(existing) === "Minor";
      next = next.map((i) =>
        i.id === existing.id
          ? { ...i, severity: raise ? "Major" : sevOf(i), history: [...i.history, ev("seen-again", `Reported again at ${h.type.toLowerCase()} ${h.id}${a.note ? `: ${a.note}` : ""}${raise ? " — now: cannot be rented" : ""}`, { handoffId: h.id, by })] }
          : i,
      );
      continue;
    }
    const issue: Issue = {
      company_id: getSession().company_id, id: nextIssueId(next), trailerId: h.trailerId, item, note: a.note, severity, photos: photosByItem[`Issue: ${item}`] ?? [],
      reportedBy: by, reportedAt: atIso, handoffId: h.id, handoffType: h.type, driverId: h.driverId, driverName, status: "Open",
      history: [ev("reported", `Damage found at ${h.type.toLowerCase()} ${h.id} (${severity === "Major" ? "cannot be rented" : "can be rented"}): ${a.note}`, { at: atIso, handoffId: h.id, by })],
    };
    next = [issue, ...next];
    created.push(issue);
  }
  write("issues", next);
  const unit = data.trailers().find((t) => t.id === h.trailerId)?.unit ?? h.trailerId;
  for (const i of created) {
    audit("Damage reported", `${i.id} · ${unit} · can rent: ${i.severity === "Major" ? "No" : "Yes"} · ${i.item}: ${i.note}`, `/damages/${i.id}`);
  }
  return created;
}

export type Resolve =
  | { kind: "repaired"; note: string; photos: string[]; date: string; cost?: number; repairedBy: string }
  | { kind: "closed"; note: string };

/** Marks a damage fixed or closed, logs it, and returns a Damaged trailer to the yard when no MAJOR damage is left. */
export function resolveIssue(issue: Issue, r: Resolve): { issue: Issue; returned: boolean } | null {
  const by = getSession().name;
  const at = r.kind === "repaired" ? new Date(`${r.date}T12:00:00`).toISOString() : new Date().toISOString();
  const text = r.kind === "repaired" ? `Fixed by ${r.repairedBy}: ${r.note}${r.cost !== undefined ? ` · cost $${r.cost.toFixed(2)}` : ""}` : `Closed as not a damage: ${r.note}`;
  const next: Issue = {
    ...issue,
    status: r.kind === "repaired" ? "Repaired" : "Closed",
    resolution: { kind: r.kind, at, by, note: r.note, photos: r.kind === "repaired" ? r.photos : undefined, cost: r.kind === "repaired" ? r.cost : undefined, repairedBy: r.kind === "repaired" ? r.repairedBy : undefined },
    history: [...issue.history, ev(r.kind, text, { at, photos: r.kind === "repaired" ? r.photos : undefined })],
  };
  if (!write("issues", data.issues().map((i) => (i.id === issue.id ? next : i)))) return null;
  const unit = data.trailers().find((t) => t.id === issue.trailerId)?.unit ?? issue.trailerId;
  audit(r.kind === "repaired" ? "Damage fixed" : "Damage closed", `${issue.id} · ${unit} · ${issue.item} — ${r.note}`, `/damages/${issue.id}`);
  return { issue: next, returned: syncTrailerStatus(issue.trailerId, next) === "returned" };
}

/** Admin / Safety: change the severity of an open damage (logged); the trailer status follows. */
export function changeSeverity(issue: Issue, severity: Severity): { issue: Issue; status: "damaged" | "returned" | null } | null {
  if (sevOf(issue) === severity) return null;
  const next: Issue = { ...issue, severity, history: [...issue.history, ev("severity", `Severity changed from ${sevOf(issue).toUpperCase()} to ${severity.toUpperCase()}`)] };
  if (!write("issues", data.issues().map((i) => (i.id === issue.id ? next : i)))) return null;
  const unit = data.trailers().find((t) => t.id === issue.trailerId)?.unit ?? issue.trailerId;
  audit("Damage severity changed", `${issue.id} · ${unit} · ${sevOf(issue).toUpperCase()} → ${severity.toUpperCase()}`, `/damages/${issue.id}`);
  return { issue: next, status: syncTrailerStatus(issue.trailerId, next) };
}

/** Damage charges saved on drivers: every damage where the driver pays. */
export function driverIssueCharges(all: Issue[], driverId: string) {
  const list = all.filter((i) => i.responsibility?.payer === "driver" && (i.responsibility.amount ?? 0) > 0 && (i.responsibility.driverId ?? i.driverId) === driverId);
  return { list, total: Math.round(list.reduce((t, i) => t + (i.responsibility?.amount ?? 0), 0) * 100) / 100 };
}

/** Where a damage is in the office flow: NEW (nothing decided) → DECIDED (charge or no charge) → FIXED, or CLOSED (not a damage). */
export type Stage = "New" | "Decided" | "Fixed" | "Closed";
export const stageOf = (i: Issue): Stage => (i.status === "Closed" ? "Closed" : i.status === "Repaired" ? "Fixed" : i.responsibility ? "Decided" : "New");
export const stageClass: Record<Stage, string> = {
  New: "bg-danger-soft text-danger-ink",
  Decided: "bg-info-soft text-info-ink",
  Fixed: "bg-ok-soft text-ok-ink",
  Closed: "bg-tint text-secondary",
};
/** Reasons offered for "No charge". */
export const NO_CHARGE_REASONS = ["Pre-existing", "Road hazard", "Normal wear", "Other"] as const;
/** Damages to review: NEW ones, and fixed ones whose charge was never decided. */
export const needsDecision = (i: Issue) => i.status !== "Closed" && !i.responsibility;

/** Office decision on a damage: charge the driver (amount + reason) or no charge (reason). Saved on the damage (so on the driver's charges) and in the audit log. */
export function decideCharge(issue: Issue, d: { payer: "driver" | "company"; amount?: number; reason: string }): Issue | null {
  const resp: Responsibility = { payer: d.payer, amount: d.payer === "driver" ? d.amount : undefined, reason: d.reason.trim(), by: getSession().name, at: new Date().toISOString(), driverId: issue.driverId, handoffId: issue.handoffId };
  const next: Issue = { ...issue, responsibility: resp, history: [...issue.history, ev("decision", `Decision: ${payerLabel(resp)}${resp.reason ? ` — ${resp.reason}` : ""}`)] };
  if (!write("issues", data.issues().map((i) => (i.id === issue.id ? next : i)))) return null;
  const unit = data.trailers().find((t) => t.id === issue.trailerId)?.unit ?? issue.trailerId;
  audit(d.payer === "driver" ? "Damage charge decided" : "Damage: no charge decided", `${issue.id} · ${unit} · ${issue.item} · ${payerLabel(resp)} (${resp.reason}) · driver ${issue.driverName}`, `/damages/${issue.id}`);
  return next;
}
