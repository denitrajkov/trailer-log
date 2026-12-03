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

/** Amber "2 minor" badge for trailers that are still available but carry minor damage. */
export function MinorBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span data-testid="minor-badge" className="rounded-full border border-warn-line bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn-ink">
      {count} minor
    </span>
  );
}
