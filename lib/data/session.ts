import type { DemoUser, UserRole } from "./types";
import { users } from "./seed";
import { FEATURES } from "../features";

import { NS } from "./version";

export const SESSION_KEY = `${NS}:session`;

export function getSessionOrNull(): DemoUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as DemoUser) : null;
  } catch {
    return null;
  }
}
/** Always returns a user (falls back to the seeded admin) so data-layer calls never crash. */
export function getSession(): DemoUser {
  return getSessionOrNull() ?? users[0];
}
export function setSession(user: DemoUser) { localStorage.setItem(SESSION_KEY, JSON.stringify(user)); }
export function clearSession() { localStorage.removeItem(SESSION_KEY); }

/** Role-based permissions. */
export function canManage(role: UserRole) { return role !== "Driver"; }
export function isAdmin(role: UserRole) { return role === "Admin"; }

const routeRoles: [string, UserRole[]][] = [
  ["/settings", ["Admin"]],
  ["/audit", ["Admin", "Dispatcher / Safety"]],
  ["/reports", ["Admin", "Dispatcher / Safety"]],
  ["/drivers", ["Admin", "Dispatcher / Safety"]],
  ["/qr-labels", ["Admin", "Dispatcher / Safety"]],
  ["/customers", ["Admin", "Dispatcher / Safety"]],
];
export function canAccess(role: UserRole, path: string) {
  if (!FEATURES.damageReports && (path === "/damages" || path.startsWith("/damages/"))) return false;
  const rule = routeRoles.find(([p]) => path === p || path.startsWith(`${p}/`));
  return !rule || rule[1].includes(role);
}
