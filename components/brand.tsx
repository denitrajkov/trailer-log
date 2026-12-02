import { Truck } from "lucide-react";

/** Logo. tone="dark" is for navy surfaces (white wordmark), "light" for white surfaces. The orange mark is the same on both. */
export function Brand({ compact = false, tone = "light" }: { compact?: boolean; tone?: "light" | "dark" }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-navy shadow-sm">
        <Truck size={21} strokeWidth={2.4} />
      </div>
      {!compact && (
        <span className={`text-[18px] font-bold tracking-tight ${tone === "dark" ? "text-white" : "text-navy"}`}>
          Trailer<span className={tone === "dark" ? "text-accent" : "text-link"}>Log</span>
        </span>
      )}
    </div>
  );
}
