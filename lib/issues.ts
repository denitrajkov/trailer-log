import { commitMovement, data, write } from "./data/storage";
import { audit } from "./data/actions";
import { getSession } from "./data/session";
import { newId } from "./data/ids";
import { groupPhotos } from "./compare";
import { canReview } from "./review";
import { TREAD } from "./tires";
import { brakeLevel, getSettings, treadLevel } from "./data/settings";
import type { YardInspection, Handoff, Issue, IssueEvent, KnownIssue, Responsibility, Severity, StatusEvent, Trailer } from "./data/types";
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
  if (!majors.length && t.status === "Damaged" && !t.currentDriverId && !data.handoffs().some(h => h.trailerId === trailerId && h.type === "Check-out" && h.state === "Open")) {
    if (setTrailerStatus(trailerId, "In Yard", { kind: "returned", text: FIXED_RETURN, issueId: issue?.id })) audit("Returned to yard", `${t.unit} · ${FIXED_RETURN}`, `/trailers/${trailerId}`);
    return "returned";
  }
  return null;
}

type Finding = Pick<Issue, "item" | "note" | "photos" | "severity" | "checklistKey" | "relatedIssueId" | "mechanical">;

export function mechanicalFindings(tires: YardInspection["tires"], brakes: YardInspection["brakes"], settings = getSettings()) {
  const findings: Finding[] = [];
  for (const t of tires) {
    if (t.tread < 0 || (t.tread >= TREAD.legalMin && treadLevel(t.tread, settings) !== "low")) continue;
    const item = t.tread < TREAD.legalMin ? "Tire below legal minimum" : "Low tire tread";
    findings.push({ item: item + " · " + t.position, note: t.position + " tire at " + t.tread + "/32", photos: t.gauge ? [t.gauge] : [], severity: "Major",
      mechanical: { kind: "Tire", position: t.position, reading: t.tread } });
  }
  for (const b of brakes) {
    if (b.lining < 0 || brakeLevel(b.lining, settings) !== "low") continue;
    findings.push({ item: "Low brake lining · " + b.position, note: b.position + " brake at " + b.lining + "/8", photos: b.photo ? [b.photo] : [], severity: "Major",
      mechanical: { kind: "Brake", position: b.position, reading: b.lining } });
  }
  return findings;
}

function collectDamage(source: Handoff | YardInspection, images: Record<string,string[]>, all: Issue[]) {
  const findings: Finding[] = [];
  const yard = !("type" in source);
  const released = new Set(yard ? [] : source.knownIssues?.map(i => i.id));
  for (const [key, a] of Object.entries(source.checklist ?? {})) {
    if (a.ok) continue;
    if (a.known) {
      if (!yard && a.issueId) released.add(a.issueId);
      continue;
    }
    const item = a.category ?? key;
    if (!a.note.trim()) throw new Error("Add a damage note for " + key + " before reporting.");
    const photos = images["Issue: " + key] ?? [];
    if (a.condition === "Existing" || a.condition === "Worsened") {
      const prior = all.find(i => i.id === a.issueId && i.item === item && i.trailerId === source.trailerId && i.status === "Open");
      if (!prior) throw new Error("The linked damage changed. Review " + key + " before saving.");
      if (a.condition === "Existing" || !yard) {
        if (a.condition === "Worsened" && a.severity === "Major") prior.severity = "Major";
        prior.history.push(ev("seen-again", a.condition + " · " + source.id + " · " + a.note, { photos, handoffId:yard ? undefined : source.id }));
        continue;
      }
    }
    findings.push({ item, checklistKey: key, note: a.note, photos, severity: a.severity ?? "Minor", relatedIssueId: a.condition === "Worsened" ? a.issueId : undefined });
  }
  for (const tag of source.damageTags ?? []) {
    const angle = Object.keys(images).find(name => tag.startsWith(name + ": "));
    findings.push({ item: "Damage tag", note: tag, photos: angle ? images[angle] : [], severity: "Minor" });
  }
  return { findings, released };
}

/** One issue per finding, one shared evidence snapshot, no custody or billing changes. */
export function reportBlockedCheckout(inspection: YardInspection) {
  return commitMovement(() => {
    const { trailerId, tires, brakes, photos } = inspection;
    const user = getSession();
    const trailer = data.trailers().find(t => t.id === trailerId);
    if (user.id !== inspection.by || user.company_id !== inspection.company_id ||
        !trailer || trailer.status !== "In Yard" || trailer.currentDriverId ||
        data.handoffs().some(h => h.trailerId === trailerId && h.type === "Check-out" && h.state === "Open"))
      throw new Error("Trailer or session changed. Check the current assignment before retrying.");

    const all = data.issues();
    const images: Record<string,string[]> = Object.create(null);
    for (const p of photos) (images[p.angle] ??= []).push(p.src);
    const { findings } = collectDamage(inspection, images, all);
    findings.push(...mechanicalFindings(tires, brakes));
    if (!findings.some(f => f.severity === "Major")) throw new Error("Review the condition requiring a stop.");
    const created: Issue[] = [];
    for (const finding of findings) {
      const id = nextIssueId([...created, ...all]);
      const detail = `Yard finding before release. ${finding.item}: ${finding.note}`;
      created.push({
        ...finding, id, company_id: trailer.company_id, trailerId, reportedBy: user.name, reportedAt: inspection.at,
        yardInspectionId: inspection.id, handoffId: "", handoffType: "Check-out", driverId: "", driverName: "Yard finding",
        status: "Open", history: [ev("reported", detail, { at: inspection.at })],
      });
      audit("Checkout blocked", `${trailer.unit} / ${id} / ${detail}`, `/damages/${id}`);
    }
    write("yardInspections", [inspection, ...data.yardInspections()]);
    write("issues", [...created, ...all]);
    syncTrailerStatus(trailerId, created[0]);
    return created;
  });
}

/** Only explicit incident IDs may link observations. A label alone is never an identity. */
export function syncIssuesFromHandoff(h: Handoff, driverName: string, atIso: string): Issue[] {
  const all = data.issues();
  const { findings, released } = collectDamage(h, groupPhotos(h.photos), all);
  const by = h.createdBy ?? getSession().name;
  if (h.type === "Check-out") for (const id of released) {
    const prior = all.find(i => i.id === id && i.trailerId === h.trailerId && i.status === "Open");
    if (!prior) throw new Error("Known damage changed. Review the trailer before release.");
    prior.history.push(ev("released", "Released at " + h.id + " to " + driverName + " with acknowledged damage", { handoffId:h.id, by }));
  }
  const created: Issue[] = [];
  for (const finding of findings) {
    const { item, severity, note } = finding;
    const issue: Issue = {
      ...finding, company_id: h.company_id, id: nextIssueId([...all, ...created]), trailerId: h.trailerId,
      reportedBy: by, reportedAt: atIso, handoffId:h.id, handoffType:h.type, driverId:h.driverId, driverName, status:"Open",
      history: [ev("reported", `${item} at ${h.id} (${severity}): ${note}`, { at:atIso, handoffId:h.id, by })],
    };
    created.push(issue);
  }
  write("issues", [...created,...all]);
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
function updateOpenIssue<T>(issue: Issue, apply: () => T): T | null {
  if (!canReview(getSession().role)) return null;
  try {
    return commitMovement(() => {
      const current = data.issues().find(i => i.id === issue.id);
      if (!current || current.status !== "Open" || JSON.stringify(current) !== JSON.stringify(issue)
        || !data.trailers().some(t => t.id === current.trailerId)) return null;
      return apply();
    });
  } catch {
    return null;
  }
}

export function resolveIssue(issue: Issue, r: Resolve) {
  if (!r.note.trim()) return null;
  if (r.kind === "repaired") {
    const day = new Date(r.date + "T12:00:00Z");
    if (!r.photos.some(p => p.trim()) || !r.repairedBy.trim() || !Number.isFinite(day.getTime()) ||
        day.toISOString().slice(0, 10) !== r.date) return null;
  }
  return updateOpenIssue(issue, () => saveResolution(issue, r));
}

function saveResolution(issue: Issue, r: Resolve) {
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
  return updateOpenIssue(issue, () => saveSeverity(issue, severity));
}

function saveSeverity(issue: Issue, severity: Severity) {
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
export function yardReviewDrivers(inspection: YardInspection) {
  return data.drivers().filter(d => d.id !== inspection.proposedDriverId);
}

export function decideCharge(issue: Issue, d: { payer: "driver" | "company"; amount?: number; reason: string; reviewedDriverId?: string }): Issue | null {
  if (issue.yardInspectionId && !canReview(getSession().role)) return null;
  const inspection = issue.yardInspectionId && data.yardInspections().find(y => y.id === issue.yardInspectionId);
  const reviewed = inspection && d.payer === "driver" ? yardReviewDrivers(inspection).find(driver => driver.id === d.reviewedDriverId) : undefined;
  if (issue.yardInspectionId && d.payer === "driver" && !reviewed) return null;
  const resp: Responsibility = { payer: d.payer, amount: d.payer === "driver" ? d.amount : undefined, reason: d.reason.trim(), by: getSession().name, at: new Date().toISOString(), driverId: reviewed?.id ?? (issue.driverId || undefined), handoffId: issue.handoffId || undefined };
  const next: Issue = { ...issue, responsibility: resp, history: [...issue.history, ev("decision", `Decision: ${reviewed ? reviewed.name + " · " : ""}${payerLabel(resp)}${resp.reason ? ` — ${resp.reason}` : ""}`)] };
  if (!write("issues", data.issues().map((i) => (i.id === issue.id ? next : i)))) return null;
  const unit = data.trailers().find((t) => t.id === issue.trailerId)?.unit ?? issue.trailerId;
  audit(d.payer === "driver" ? "Damage charge decided" : "Damage: no charge decided", `${issue.id} · ${unit} · ${issue.item} · ${payerLabel(resp)} (${resp.reason}) · ${reviewed?.name ?? issue.driverName}`, `/damages/${issue.id}`);
  return next;
}
