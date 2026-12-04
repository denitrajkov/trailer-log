import type { Severity } from "@/lib/data/types";

/** Red MAJOR / amber MINOR pill, used everywhere a damage is listed. */
export function SeverityPill({ severity }: { severity: Severity }) {
  return (
    <span
      data-severity={severity}
      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${severity === "Major" ? "bg-danger-solid text-white" : "border border-warn-line bg-warn-soft text-warn-ink"}`}
    >
      {severity.toUpperCase()}
    </span>
  );
}

/** "Can rent: Yes / No" badge: the plain-language form of severity (Minor = Yes, Major = No). */
export function CanRentBadge({ severity }: { severity: Severity }) {
  const yes = severity !== "Major";
  return (
    <span data-severity={severity} className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wide ${yes ? "border-ok-line bg-ok-soft text-ok-ink" : "border-danger-line bg-danger-soft text-danger-ink"}`}>
      Can rent: {yes ? "Yes" : "No"}
    </span>
  );
}

/** Amber "2 minor" badge for trailers that are still available but carry minor damage ("plain": "2 damages", no severity wording). */
export function MinorBadge({ count, plain = false }: { count: number; plain?: boolean }) {
  if (!count) return null;
  return (
    <span data-testid="minor-badge" className="rounded-full border border-warn-line bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn-ink">
      {count} {plain ? `damage${count === 1 ? "" : "s"}` : "minor"}
    </span>
  );
}
