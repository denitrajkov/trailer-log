export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** 1329 -> "22m 09s", 3725 -> "1h 02m 05s" */
export function fmtDuration(sec?: number) {
  if (sec === undefined) return "—";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}h ${pad(m)}m ${pad(s)}s` : `${m}m ${pad(s)}s`;
}

export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/** All "days out" figures count calendar days in the fleet's time zone, not 24-hour blocks. */
export const FLEET_TZ = "America/Chicago";
export const calendarDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: FLEET_TZ }); // yyyy-mm-dd
/** Calendar days from the day a trailer went out to today (0 = went out today). */
export function daysOut(outIso: string, nowMs: number): number {
  const a = Date.parse(`${calendarDay(new Date(outIso).getTime())}T00:00:00Z`);
  const b = Date.parse(`${calendarDay(nowMs)}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}
/** "Today", "1 day", "2 days" ... */
export const fmtDaysOut = (n: number) => (n === 0 ? "Today" : `${n} day${n === 1 ? "" : "s"}`);
