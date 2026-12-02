import type { LucideIcon } from "lucide-react";

const TONES = {
  navy: "bg-tint text-navy",
  ok: "bg-ok-soft text-ok-solid",
  info: "bg-info-soft text-info-solid",
  warn: "bg-warn-soft text-warn-solid",
  danger: "bg-danger-soft text-danger-solid",
  rep: "bg-rep-soft text-rep-solid",
} as const;

/** Section header (18px semibold) with a small round coloured icon. */
export function SectionTitle({ icon: Icon, tone = "navy", children }: { icon: LucideIcon; tone?: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2.5 text-lg font-semibold text-navy">
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${TONES[tone]}`} aria-hidden>
        <Icon size={15} />
      </span>
      {children}
    </h2>
  );
}
