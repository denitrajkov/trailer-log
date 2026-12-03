import { data, write } from "./data/storage";
import { audit } from "./data/actions";
import { getSession } from "./data/session";
import { newId } from "./data/ids";
import { groupPhotos } from "./compare";
import type { Handoff, Issue, IssueEvent, KnownIssue, Payer, Responsibility, Severity, StatusEvent, Trailer } from "./data/types";
import { damageRows, payerLabel, withDamageCharges } from "./agreement";
import { money } from "./format";

const DAY = 86_400_000;
/** Label of the pre-marked checklist answer for an item that is already a known open MINOR damage. */
export const KNOWN_LABEL = "Known minor damage";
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
    if (setTrailerStatus(trailerId, "Damaged", { kind: "damaged", text: `Damaged — major damage: ${first.item}`, issueId: first.id })) audit("Trailer marked Damaged", `${t.unit} · major damage: ${first.item}`, `/trailers/${trailerId}`);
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
    history: [ev("reported", `MAJOR damage created automatically at check-out: ${note}`, { at, by })],
  };
  write("issues", [issue, ...all]);
  const unit = data.trailers().find((t) => t.id === trailerId)?.unit ?? trailerId;
  audit("Damage reported", `${issue.id} · ${unit} · MAJOR · ${LEGAL_MIN_ITEM}: ${note}`, `/damages/${issue.id}`);
  syncTrailerStatus(trailerId, issue);
  return issue;
}

/** The "who pays" decision recorded on a check-in checklist answer. */
function respOf(h: Handoff, a: { payer?: Payer; payAmount?: number; payReason?: string }): Responsibility | undefined {
  if (h.type !== "Check-in" || !a.payer) return undefined;
  return { payer: a.payer, amount: a.payer === "driver" ? a.payAmount : undefined, reason: a.payer === "company" ? a.payReason || undefined : undefined, by: getSession().name, at: new Date().toISOString(), driverId: h.driverId, handoffId: h.id };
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
      next = next.map((i) => (i.id === a.issueId ? { ...i, history: [...i.history, ev("released", `Trailer released at check-out ${h.id} to ${driverName} with this known minor damage (acknowledged by the driver)`, { handoffId: h.id, by })] } : i));
      continue;
    }
    const severity: Severity = a.severity ?? "Minor";
    const existing = next.find((i) => i.trailerId === h.trailerId && i.item === item && i.status === "Open");
    if (existing) {
      const raise = severity === "Major" && sevOf(existing) === "Minor";
      const resp = respOf(h, a);
      next = next.map((i) =>
        i.id === existing.id
          ? { ...i, severity: raise ? "Major" : sevOf(i), responsibility: resp ?? i.responsibility, history: [...i.history, ev("seen-again", `Reported again at ${h.type.toLowerCase()} ${h.id}${a.note ? `: ${a.note}` : ""}${raise ? " — raised to MAJOR" : ""}`, { handoffId: h.id, by }), ...(resp ? [ev("decision", `Who pays: ${payerLabel({ payer: resp.payer, amount: resp.amount, reason: resp.reason })}`, { handoffId: h.id, by })] : [])] }
          : i,
      );
      if (resp) audit(resp.payer === "later" ? "Damage decision postponed" : "Damage responsibility decided", `${existing.id} · ${item} · ${payerLabel(resp)}`, `/damages/${existing.id}`);
      continue;
    }
    const issue: Issue = {
      company_id: getSession().company_id, id: nextIssueId(next), trailerId: h.trailerId, item, note: a.note, severity, photos: photosByItem[`Issue: ${item}`] ?? [],
      reportedBy: by, reportedAt: atIso, handoffId: h.id, handoffType: h.type, driverId: h.driverId, driverName, status: "Open",
      responsibility: respOf(h, a),
      history: [ev("reported", `${severity.toUpperCase()} damage found at ${h.type.toLowerCase()} ${h.id}: ${a.note}`, { at: atIso, handoffId: h.id, by }), ...(respOf(h, a) ? [ev("decision", `Who pays: ${payerLabel({ payer: respOf(h, a)!.payer, amount: respOf(h, a)!.amount, reason: respOf(h, a)!.reason })}`, { at: atIso, handoffId: h.id, by })] : [])],
    };
    next = [issue, ...next];
    created.push(issue);
  }
  write("issues", next);
  const unit = data.trailers().find((t) => t.id === h.trailerId)?.unit ?? h.trailerId;
  for (const i of created) {
    audit("Damage reported", `${i.id} · ${unit} · ${i.severity.toUpperCase()} · ${i.item}: ${i.note}`, `/damages/${i.id}`);
    if (i.responsibility) audit(i.responsibility.payer === "later" ? "Damage decision postponed" : "Damage responsibility decided", `${i.id} · ${i.item} · ${payerLabel(i.responsibility)}`, `/damages/${i.id}`);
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

/** Check-in items still waiting for the "who pays" decision (also old Pending review check-ins without one). */
export function pendingItems(h: Handoff): string[] {
  return Object.entries(h.checklist ?? {}).filter(([, a]) => !a.ok && !a.known && (a.payer === "later" || (!a.payer && h.status === "Pending review"))).map(([k]) => k);
}

/**
 * Decide "who pays" for a postponed damage of a check-in: saved on the damage, the check-in (checklist + charge line), the audit log;
 * when nothing is pending any more the check-in becomes Completed.
 */
export function decideResponsibility(h: Handoff, item: string, d: { payer: "driver" | "company"; amount?: number; reason?: string }): Handoff | null {
  const by = getSession().name;
  const at = new Date().toISOString();
  const a = h.checklist?.[item];
  if (!a) return null;
  const resp: Responsibility = { payer: d.payer, amount: d.payer === "driver" ? d.amount : undefined, reason: d.payer === "company" ? d.reason || undefined : undefined, by, at, driverId: h.driverId, handoffId: h.id };
  const checklist = { ...h.checklist, [item]: { ...a, payer: d.payer, payAmount: resp.amount, payReason: resp.reason } };
  let next: Handoff = { ...h, checklist };
  next = { ...next, charges: withDamageCharges(next.charges, damageRows(checklist)) };
  if (!pendingItems(next).length) next = { ...next, status: "Completed" };
  if (!write("handoffs", data.handoffs().map((x) => (x.id === h.id ? next : x)))) return null;
  const issue = data.issues().find((i) => i.trailerId === h.trailerId && i.item === item && (i.handoffId === h.id || i.status === "Open"));
  if (issue) write("issues", data.issues().map((i) => (i.id === issue.id ? { ...i, responsibility: resp, history: [...i.history, ev("decision", `Who pays decided: ${payerLabel(resp)}`, { handoffId: h.id })] } : i)));
  const unit = data.trailers().find((t) => t.id === h.trailerId)?.unit ?? h.trailerId;
  audit("Damage responsibility decided", `${h.id} · ${unit} · ${item} · ${payerLabel(resp)}${resp.amount ? ` (charge ${money(resp.amount)})` : ""}`, `/handoffs/${h.id}`);
  if (next.status === "Completed" && h.status === "Pending review") audit("Check-in completed after decision", `${h.id} · ${unit} · all damages decided`, `/handoffs/${h.id}`);
  return next;
}
