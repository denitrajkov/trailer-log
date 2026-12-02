"use client";
import { treadMessage } from "@/lib/tires";

/** Inline warning under a tread input: red below the legal minimum / out of range, amber when unusually high. */
export function TreadWarning({ value, className = "" }: { value: number; className?: string }) {
  const m = treadMessage(value);
  if (!m) return null;
  return (
    <p role={m.tone === "error" ? "alert" : "status"} className={`mt-1 text-xs font-medium ${m.tone === "error" ? "text-danger-ink" : "text-warn-ink"} ${className}`}>
      {m.text}
    </p>
  );
}
