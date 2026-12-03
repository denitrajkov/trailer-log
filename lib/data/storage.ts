import type { Trailer, Issue, AuditEvent, DemoUser, Handoff, Driver, Customer } from "./types";
import { trailers, issues, auditEvents, users, handoffs, drivers, customers } from "./seed";
import { getSession } from "./session";
import { videoStore } from "./videos";

/** Bump this whenever the seed data or the stored shape changes: data from older versions is deleted on first load. */
export const DATA_VERSION = 9;
const PREFIX = "trailerlog-demo-";
const NS = `${PREFIX}v${DATA_VERSION}`;

if (typeof window !== "undefined") {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX) && !k.startsWith(`${NS}:`))
      .forEach((k) => localStorage.removeItem(k));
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
const collections: Record<string, unknown[]> = { trailers, issues, audit: auditEvents, users, handoffs, drivers, customers };

export function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const value = localStorage.getItem(`${NS}:${key}`);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Persists a value. For tenant collections only the current company's rows are replaced. Returns false when browser storage is full. */
export function write<T>(key: string, value: T): boolean {
  if (typeof window === "undefined") return false;
  let toStore: unknown = value;
  if (key in collections && Array.isArray(value)) {
    const cid = getSession().company_id;
    const others = read<{ company_id: string }[]>(key, collections[key] as { company_id: string }[]).filter((r) => r.company_id !== cid);
    toStore = [...(value as unknown[]), ...others];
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
  issues: () => scoped<Issue>("issues"),
  audit: () => scoped<AuditEvent>("audit"),
  users: () => scoped<DemoUser>("users"),
  /** Newest first. */
  handoffs: () => scoped<Handoff>("handoffs").sort((a, b) => b.date.localeCompare(a.date)),
  drivers: () => scoped<Driver>("drivers"),
  customers: () => scoped<Customer>("customers"),
  /** Clears the demo data and the stored walk-around videos. Await it before leaving the page. */
  reset: (): Promise<void> => {
    if (typeof window === "undefined") return Promise.resolve();
    Object.keys(localStorage).filter((k) => k.startsWith(NS)).forEach((k) => localStorage.removeItem(k));
    return videoStore.clear();
  },
};

migrateDamaged();
