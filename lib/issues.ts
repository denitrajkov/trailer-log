import { data, write } from "./data/storage";
import { audit } from "./data/actions";
import { getSession } from "./data/session";
import { newId } from "./data/ids";
import { groupPhotos } from "./compare";
import type { Handoff, Issue, IssueEvent, KnownIssue, Trailer } from "./data/types";

const DAY = 86_400_000;
/** Label of the pre-marked checklist answer for an item that is already an open issue. */
export const KNOWN_LABEL = "Issue – known (open)";
export const ALL_RESOLVED = "Returned to yard — all issues resolved";

export const openIssues = (all: Issue[], trailerId?: string) => all.filter((i) => i.status === "Open" && (!trailerId || i.trailerId === trailerId));
export const daysOpen = (i: Issue, now: number) => Math.max(0, Math.floor((now - new Date(i.reportedAt).getTime()) / DAY));
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export const issueStatusClass: Record<Issue["status"], string> = {
  Open: "bg-danger-soft text-danger-ink",
  Repaired: "bg-ok-soft text-ok-ink",
  Closed: "bg-tint text-secondary",
};

export function nextIssueId(all: Issue[]) {
  const max = all.reduce((m, d) => Math.max(m, Number(d.id.replace(/\D/g, "")) || 0), 1000);
  return `ISS-${max + 1}`;
}
const ev = (kind: IssueEvent["kind"], text: string, extra?: Partial<IssueEvent>): IssueEvent => ({ id: newId("ise"), at: new Date().toISOString(), by: getSession().name, kind, text, ...extra });

/** "Lights – left rear tail light broken (reported Dec 2)" */
export const issueLine = (i: Pick<KnownIssue, "item" | "note" | "reportedAt">) => `${i.item} – ${i.note} (reported ${shortDate(i.reportedAt)})`;
export const toKnown = (i: Issue): KnownIssue => ({ id: i.id, item: i.item, note: i.note, reportedAt: i.reportedAt });

/**
 * Called after a Check-out / Check-in is saved: every checklist item marked Issue (and not already a known open issue)
 * becomes an Open issue on the trailer. An item that is already open gets a "seen again" history entry instead of a duplicate.
 * Known issues carried on a check-out get a "released" history entry.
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
      next = next.map((i) => (i.id === a.issueId ? { ...i, history: [...i.history, ev("released", `Trailer released at check-out ${h.id} to ${driverName} with this issue still open (acknowledged by the driver)`, { handoffId: h.id, by })] } : i));
      continue;
    }
    const existing = next.find((i) => i.trailerId === h.trailerId && i.item === item && i.status === "Open");
    if (existing) {
      next = next.map((i) => (i.id === existing.id ? { ...i, history: [...i.history, ev("seen-again", `Marked as an issue again at ${h.type.toLowerCase()} ${h.id}${a.note ? `: ${a.note}` : ""}`, { handoffId: h.id, by })] } : i));
      continue;
    }
    const issue: Issue = {
      company_id: getSession().company_id, id: nextIssueId(next), trailerId: h.trailerId, item, note: a.note, photos: photosByItem[`Issue: ${item}`] ?? [],
      reportedBy: by, reportedAt: atIso, handoffId: h.id, handoffType: h.type, driverId: h.driverId, driverName, status: "Open",
      history: [ev("reported", `Found at ${h.type.toLowerCase()} ${h.id}: ${a.note}`, { at: atIso, handoffId: h.id, by })],
    };
    next = [issue, ...next];
    created.push(issue);
  }
  write("issues", next);
  const unit = data.trailers().find((t) => t.id === h.trailerId)?.unit ?? h.trailerId;
  for (const i of created) audit("Issue reported", `${i.id} · ${unit} · ${i.item}: ${i.note}`, `/damages/${i.id}`);
  return created;
}

/** The review sent the trailer to maintenance: the open issues found in that check-in go with it. */
export function markIssuesInMaintenance(handoffId: string, unit: string) {
  const all = data.issues();
  const hit = all.filter((i) => i.handoffId === handoffId && i.status === "Open");
  if (!hit.length) return;
  write("issues", all.map((i) => (hit.includes(i) ? { ...i, inMaintenance: true, history: [...i.history, ev("maintenance", "Trailer sent to maintenance after the check-in review", { handoffId })] } : i)));
  for (const i of hit) audit("Issue sent to maintenance", `${i.id} · ${unit} · ${i.item}`, `/damages/${i.id}`);
}

export type Resolve =
  | { kind: "repaired"; note: string; photos: string[]; date: string; cost?: number; repairedBy: string }
  | { kind: "closed"; note: string };

/** Marks an issue repaired or closed, logs it, and returns an In Maintenance trailer to the yard when nothing else is open. */
export function resolveIssue(issue: Issue, r: Resolve): { issue: Issue; returned: boolean } | null {
  const by = getSession().name;
  const at = r.kind === "repaired" ? new Date(`${r.date}T12:00:00`).toISOString() : new Date().toISOString();
  const text = r.kind === "repaired" ? `Repaired by ${r.repairedBy}: ${r.note}${r.cost !== undefined ? ` · cost $${r.cost.toFixed(2)}` : ""}` : `Closed as not an issue: ${r.note}`;
  const next: Issue = {
    ...issue,
    status: r.kind === "repaired" ? "Repaired" : "Closed",
    resolution: { kind: r.kind, at, by, note: r.note, photos: r.kind === "repaired" ? r.photos : undefined, cost: r.kind === "repaired" ? r.cost : undefined, repairedBy: r.kind === "repaired" ? r.repairedBy : undefined },
    history: [...issue.history, ev(r.kind, text, { at, photos: r.kind === "repaired" ? r.photos : undefined })],
  };
  const all = data.issues().map((i) => (i.id === issue.id ? next : i));
  if (!write("issues", all)) return null;
  const trailer = data.trailers().find((t) => t.id === issue.trailerId);
  audit(r.kind === "repaired" ? "Issue marked repaired" : "Issue closed", `${issue.id} · ${trailer?.unit ?? issue.trailerId} · ${issue.item} — ${r.note}`, `/damages/${issue.id}`);
  let returned = false;
  if (trailer && trailer.status === "In Maintenance" && !openIssues(all, trailer.id).length) returned = returnTrailerToYard(trailer, issue);
  return { issue: next, returned };
}

function returnTrailerToYard(trailer: Trailer, last: Issue): boolean {
  const at = new Date().toISOString();
  const by = getSession().name;
  const ok = write(
    "trailers",
    data.trailers().map((t) =>
      t.id === trailer.id ? { ...t, status: "In Yard" as const, maintenance: undefined, maintenanceLog: [...(t.maintenanceLog ?? []), { id: newId("mnt"), at, kind: "returned" as const, note: ALL_RESOLVED, by, handoffId: last.handoffId, auto: true }] } : t,
    ),
  );
  if (ok) audit("Returned from maintenance", `${trailer.unit} · ${ALL_RESOLVED}`, `/trailers/${trailer.id}`);
  return ok;
}
