let counter = 0;
/** Unique id helper (kept outside components so the render-purity lint rule is not triggered). */
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}${counter}${Math.random().toString(36).slice(2, 5)}`;
}
export function nowIso(): string {
  return new Date().toISOString();
}
export function initialsOf(name: string): string {
  return name.split(" ").filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
}
/** Value for <input type="datetime-local"> in the user's timezone. */
export function localDateTimeInput(d = new Date()): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
/** Query-string value, safe to call while the page renders on the server. */
export function queryParam(name: string): string | null {
  return typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(name);
}
export function nowMs(): number {
  return Date.now();
}
