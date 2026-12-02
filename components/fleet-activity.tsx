"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3 } from "lucide-react";
import type { Handoff } from "@/lib/data/types";

type Period = "Weekly" | "Monthly";
type Bucket = { label: string; title: string; from: Date; to: Date; out: number; inn: number };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Buckets are calculated from the stored handoffs: [from, to) with `to` exclusive. */
export function activityBuckets(handoffs: Handoff[], period: Period, now: number): Bucket[] {
  const today = new Date(now);
  const raw: { label: string; title: string; from: Date; to: Date }[] = [];
  if (period === "Monthly") {
    for (let i = 5; i >= 0; i--) {
      const from = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
      raw.push({
        label: from.toLocaleDateString("en-US", { month: "short" }),
        title: from.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        from,
        to,
      });
    }
  } else {
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
    for (let i = 7; i >= 0; i--) {
      const from = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - i * 7);
      const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
      const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
      raw.push({ label: md(from), title: `Week of ${md(from)} – ${md(last)}`, from, to });
    }
  }
  return raw.map((b) => {
    const inRange = (h: Handoff) => {
      const t = new Date(h.date).getTime();
      return t >= b.from.getTime() && t < b.to.getTime();
    };
    return {
      ...b,
      out: handoffs.filter((h) => h.type === "Check-out" && inRange(h)).length,
      inn: handoffs.filter((h) => h.type === "Check-in" && inRange(h)).length,
    };
  });
}

/** Whole-number axis: at most 4 steps, always a whole step size. */
function axis(max: number) {
  const step = Math.max(1, Math.ceil(max / 4));
  const steps = Math.max(1, Math.ceil(max / step));
  return { step, top: step * steps, ticks: Array.from({ length: steps + 1 }, (_, i) => i * step) };
}

export function FleetActivity({ handoffs, now, canOpenReport, card }: { handoffs: Handoff[]; now: number; canOpenReport: boolean; card: string }) {
  const router = useRouter();
  const [period, setPeriod] = useState<Period>("Monthly");
  const [selected, setSelected] = useState<number | null>(null);
  const buckets = activityBuckets(handoffs, period, now);
  const { top, ticks } = axis(Math.max(0, ...buckets.map((b) => Math.max(b.out, b.inn))));

  const sel = selected !== null ? buckets[selected] : null;
  const range = sel ? { from: sel.from, to: sel.to } : { from: buckets[0].from, to: buckets[buckets.length - 1].to };
  const reportHref = `/reports?from=${ymd(range.from)}&to=${ymd(new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate() - 1))}`;
  const pick = (p: Period) => {
    setPeriod(p);
    setSelected(null);
  };

  return (
    <div className={`${card} p-6`} data-testid="fleet-activity">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-info-soft text-info-solid">
            <BarChart3 size={17} />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-navy">Fleet activity</h2>
            <p className="text-xs text-muted">Check-outs and check-ins</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div role="group" aria-label="Period" className="inline-flex rounded-lg border bg-white p-0.5">
            {(["Weekly", "Monthly"] as const).map((p) => (
              <button key={p} type="button" aria-pressed={period === p} onClick={() => pick(p)} className={`rounded-md px-3 py-1 text-xs font-semibold ${period === p ? "bg-navy text-white" : "text-secondary hover:bg-tint"}`}>
                {p}
              </button>
            ))}
          </div>
          {canOpenReport && (
            <button onClick={() => router.push(reportHref)} className="text-sm font-semibold text-link hover:underline">
              View report
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex justify-end gap-4 text-xs font-medium text-secondary" data-testid="activity-legend">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-info" />
          Check-outs
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-ok" />
          Check-ins
        </span>
      </div>

      <div className="mt-6 flex gap-2">
        <div className="relative h-[220px] w-6 shrink-0 text-right text-[10px] text-muted" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[220px]">
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / top) * 100}%` }} />
            ))}
          </div>
          <div className="relative flex h-[220px] items-stretch gap-2" role="img" aria-label="Check-outs and check-ins per period">
            {buckets.map((b, i) => (
              <button
                key={b.title}
                type="button"
                data-testid="activity-col"
                data-out={b.out}
                data-in={b.inn}
                aria-pressed={selected === i}
                aria-label={`${b.title}: ${plural(b.out, "check-out")}, ${plural(b.inn, "check-in")}`}
                onClick={() => setSelected(selected === i ? null : i)}
                className={`group relative flex flex-1 items-end justify-center gap-1 rounded-t-md px-1 ${selected === i ? "bg-tint" : "hover:bg-tint/60"}`}
              >
                {[
                  { n: b.out, bar: "bg-info", txt: "text-info-ink", k: "out" },
                  { n: b.inn, bar: "bg-ok", txt: "text-ok-ink", k: "in" },
                ].map((s) => (
                  <div key={s.k} className="relative flex h-full w-full max-w-[28px] items-end">
                    {s.n > 0 && (
                      <>
                        <div data-bar={s.k} className={`w-full rounded-t-md ${s.bar}`} style={{ height: `${(s.n / top) * 100}%` }} />
                        <span className={`absolute left-1/2 -translate-x-1/2 pb-0.5 text-[10px] font-bold ${s.txt}`} style={{ bottom: `${(s.n / top) * 100}%` }}>
                          {s.n}
                        </span>
                      </>
                    )}
                  </div>
                ))}
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 ${i >= buckets.length - 2 ? "right-0" : i <= 1 ? "left-0" : "left-1/2 -translate-x-1/2"} whitespace-nowrap rounded bg-navy px-2 py-1 text-xs font-semibold text-white opacity-0 shadow transition group-hover:opacity-100 group-focus-visible:opacity-100`}
                >
                  {b.title} — {plural(b.out, "check-out")} · {plural(b.inn, "check-in")}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            {buckets.map((b) => (
              <span key={b.title} className="flex-1 text-center text-[11px] text-muted">
                {b.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
