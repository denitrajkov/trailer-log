import type { Trailer, DamageReport, AuditEvent, DemoUser, Handoff, Driver, Customer } from "./types";
import { trailers, damages, auditEvents, users, handoffs, drivers, customers } from "./seed";
import { getSession } from "./session";

/** Bump this whenever the seed data or the stored shape changes: data from older versions is deleted on first load. */
export const DATA_VERSION = 8;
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

/** Collections whose records carry a company_id and are filtered per tenant. */
const collections: Record<string, unknown[]> = { trailers, damages, audit: auditEvents, users, handoffs, drivers, customers };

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
  damages: () => scoped<DamageReport>("damages"),
  audit: () => scoped<AuditEvent>("audit"),
  users: () => scoped<DemoUser>("users"),
  /** Newest first. */
  handoffs: () => scoped<Handoff>("handoffs").sort((a, b) => b.date.localeCompare(a.date)),
  drivers: () => scoped<Driver>("drivers"),
  customers: () => scoped<Customer>("customers"),
  reset: () => {
    if (typeof window !== "undefined") Object.keys(localStorage).filter((k) => k.startsWith(NS)).forEach((k) => localStorage.removeItem(k));
  },
};
