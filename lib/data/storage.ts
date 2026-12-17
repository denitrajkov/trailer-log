import type { YardInspection, Trailer, Issue, AuditEvent, DemoUser, Handoff, Driver, Customer } from "./types";
import { trailers, issues, auditEvents, users, handoffs, drivers, customers } from "./seed";
import { getSession } from "./session";
import { videoStore } from "./videos";
import { duplicateOpenRental, duplicateTrailer, openRentalOf } from "./rentals";

import { DATA_VERSION, PREFIX, NS } from "./version";
export { DATA_VERSION };

if (typeof window !== "undefined") {
  try {
    const stale = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX) && !k.startsWith(`${NS}:`));
    stale.forEach((k) => localStorage.removeItem(k));
    // the stored walk-around videos belonged to the deleted handoffs
    if (stale.length) void videoStore.clear();
  } catch {
    /* storage unavailable */
  }
}

/**
 * One-time migration to the Damaged flow: trailers that were In Maintenance / Out of Service become Damaged
 * (with a MAJOR damage so they can be fixed), and damages saved without a severity get one.
 */
function migrateDamaged() {
  if (typeof window === "undefined") return;
  try {
    const tk = `${NS}:trailers`;
    const ik = `${NS}:issues`;
    const trailersRaw = localStorage.getItem(tk);
    if (!trailersRaw) return;
    const ts = JSON.parse(trailersRaw) as { id: string; company_id: string; status: string; maintenance?: { reason?: string; since?: string; handoffId?: string; by?: string } }[];
    const is = JSON.parse(localStorage.getItem(ik) ?? "[]") as { id: string; trailerId: string; status: string; severity?: string; inMaintenance?: boolean; company_id: string }[];
    let changed = false;
    for (const i of is) if (!i.severity) { i.severity = i.inMaintenance ? "Major" : "Minor"; changed = true; }
    const legacy = ts.filter((t) => t.status === "In Maintenance" || t.status === "Out of Service");
    const base = Number([...is, ...(read<{ id: string }[]>("issues", []))].reduce((m, i) => Math.max(m, Number(i.id.replace(/D/g, "")) || 0), 1000));
    legacy.forEach((t, n) => {
      const was = t.status;
      t.status = "Damaged";
      changed = true;
      if (!is.some((i) => i.trailerId === t.id && i.status === "Open" && i.severity === "Major")) {
        const at = t.maintenance?.since ?? new Date().toISOString();
        const note = `Migrated from "${was}"${t.maintenance?.reason ? `: ${t.maintenance.reason}` : ""}`;
        is.push({
          company_id: t.company_id, id: `ISS-${base + n + 1}`, trailerId: t.id, item: "Other", note, photos: [], severity: "Major", status: "Open",
          reportedBy: t.maintenance?.by ?? "System", reportedAt: at, handoffId: t.maintenance?.handoffId ?? "", handoffType: "Check-in", driverId: "", driverName: "—",
          history: [{ id: `ise-mig-${base + n + 1}`, at, by: "System", kind: "reported", text: note }],
        } as never);
      }
    });
    if (changed) {
      localStorage.setItem(tk, JSON.stringify(ts));
      localStorage.setItem(ik, JSON.stringify(is));
    }
  } catch {
    /* storage unavailable */
  }
}

/** Collections whose records carry a company_id and are filtered per tenant. */
const collections: Record<string, unknown[]> = { yardInspections: [], trailers, issues, audit: auditEvents, users, handoffs, drivers, customers };

let pending: Map<string, string> | undefined;

/** Stage synchronous movement writes, including nested issue and audit updates.
 * Restore only the keys changed by this attempt if a browser write fails. */
export function commitMovement<T>(prepare: () => T): T {
  if (pending) throw new Error("A movement is already being saved.");
  const staged = new Map<string, string>();
  pending = staged;
  try {
    const result = prepare();
    if (result instanceof Promise) throw new Error("Movement preparation must be synchronous.");
    const applied: [string, string | null][] = [];
    try {
      for (const [key, value] of staged) {
        const before = localStorage.getItem(key);
        localStorage.setItem(key, value);
        applied.push([key, before]);
      }
    } catch {
      let restored = true;
      for (const [key, before] of applied.reverse()) {
        try {
          if (before === null) localStorage.removeItem(key);
          else localStorage.setItem(key, before);
        } catch { restored = false; }
      }
      throw new Error(restored ? "Save failed. Check device storage and retry." : "Incomplete save. Check trailer and rental records before retrying.");
    }
    return result;
  } finally {
    pending = undefined;
  }
}

export function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const value = pending?.get(`${NS}:${key}`) ?? localStorage.getItem(`${NS}:${key}`);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch (error) {
    if (pending) throw error;
    return fallback;
  }
}

function rejectRental(driverId: string, trailerId: string): false {
  if (pending) throw new Error("Driver already has an open rental.");
  const name = read<Driver[]>("drivers", drivers).find((d) => d.id === driverId)?.name ?? "This driver";
  const unit = read<Trailer[]>("trailers", trailers).find((t) => t.id === trailerId)?.unit ?? trailerId;
  window.dispatchEvent(new CustomEvent("trailerlog-toast", { detail: { message: `${name} already has ${unit}. Check it in first.`, tone: "error" } }));
  return false;
}

/** Persists a value. For tenant collections only the current company's rows are replaced. Returns false when browser storage is full. */
export function write<T>(key: string, value: T): boolean {
  if (typeof window === "undefined") return false;
  let toStore: unknown = value;
  // Rule enforced here, not only in the UI: one driver can have only ONE open Check-out
  if (key === "handoffs" && Array.isArray(value)) {
    if (duplicateTrailer(value)) {
      const message = "A trailer cannot have two open check-outs.";
      if (pending) throw new Error(message);
      window.dispatchEvent(new CustomEvent("trailerlog-toast", { detail: { message, tone: "error" } }));
      return false;
    }
    const dup = duplicateOpenRental(value as Handoff[]);
    if (dup) return rejectRental(dup.driverId, dup.first.trailerId);
  }
  if (key === "trailers" && Array.isArray(value)) {
    const out = (value as Trailer[]).filter((t) => t.status === "Checked Out" && t.currentDriverId);
    const twice = out.find((t, i) => out.findIndex((o) => o.currentDriverId === t.currentDriverId) !== i);
    if (twice) return rejectRental(twice.currentDriverId as string, out.find((o) => o.currentDriverId === twice.currentDriverId)!.id);
  }
  if (key in collections && Array.isArray(value)) {
    const cid = getSession().company_id;
    const others = read<{ company_id: string }[]>(key, collections[key] as { company_id: string }[]).filter((r) => r.company_id !== cid);
    toStore = [...(value as unknown[]), ...others];
  }
  if (pending) {
    pending.set(`${NS}:${key}`, JSON.stringify(toStore));
    return true;
  }
  try {
    localStorage.setItem(`${NS}:${key}`, JSON.stringify(toStore));
    return true;
  } catch {
    window.dispatchEvent(new CustomEvent("trailerlog-toast", { detail: { message: "Browser storage is full. Use fewer photos or reset the demo data in Settings.", tone: "error" } }));
    return false;
  }
}

function scoped<T extends { company_id: string }>(key: string): T[] {
  const cid = getSession().company_id;
  return read<T[]>(key, collections[key] as T[]).filter((r) => r.company_id === cid);
}

export const data = {
  trailers: () => scoped<Trailer>("trailers"),
  yardInspections: () => scoped<YardInspection>("yardInspections"),
  issues: () => scoped<Issue>("issues"),
  audit: () => scoped<AuditEvent>("audit"),
  users: () => scoped<DemoUser>("users"),
  /** Newest first. */
  handoffs: () => scoped<Handoff>("handoffs").sort((a, b) => b.date.localeCompare(a.date)),
  drivers: () => scoped<Driver>("drivers"),
  /** The driver's open rental (one at most): the Check-out record and its trailer. */
  openRental: (driverId: string, exceptTrailerId?: string) => {
    const handoff = openRentalOf(scoped<Handoff>("handoffs"), driverId, exceptTrailerId);
    const trailer = handoff ? scoped<Trailer>("trailers").find((t) => t.id === handoff.trailerId) : undefined;
    return handoff ? { handoff, trailer } : undefined;
  },
  customers: () => scoped<Customer>("customers"),
  /** Clears the demo data and the stored walk-around videos. Await it before leaving the page. */
  reset: (): Promise<void> => {
    if (typeof window === "undefined") return Promise.resolve();
    Object.keys(localStorage).filter((k) => k.startsWith(NS)).forEach((k) => localStorage.removeItem(k));
    return videoStore.clear();
  },
};

migrateDamaged();
