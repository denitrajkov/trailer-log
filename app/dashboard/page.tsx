"use client";
import { Shell } from "@/components/shell";
import { data } from "@/lib/data/storage";
import { useState } from "react";
import { Truck, LogOut, Wrench, TriangleAlert, Gauge, ArrowUpRight, Circle } from "lucide-react";
import { useRouter } from "next/navigation";
import { getSession } from "@/lib/data/session";
import { getSettings } from "@/lib/data/settings";

const DAY = 86_400_000;

export default function Dashboard() {
  return (
    <Shell>
      <DashboardBody />
    </Shell>
  );
}

/** Rendered only after the shell has mounted (client-only: it reads the clock and localStorage). */
function DashboardBody() {
  const router = useRouter();
  const session = getSession();
  const settings = getSettings();
  const [trailers] = useState(() => data.trailers());
  const [handoffs] = useState(() => data.handoffs());
  const [damages] = useState(() => data.damages());
  const [events] = useState(() => data.audit());
  const [now] = useState(() => Date.now());

  const count = (status: string) => trailers.filter((t) => t.status === status).length;
  const lowTires = trailers.flatMap((t) => t.tires.filter((x) => x.tread < settings.amberThreshold).map((x) => ({ t, x })));
  const openDamage = damages.filter((d) => d.status !== "Resolved");
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;

  // Check-outs per week, last 8 weeks (oldest → newest)
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = now - (8 - i) * 7 * DAY;
    return handoffs.filter((h) => h.type === "Check-out" && new Date(h.date).getTime() > start && new Date(h.date).getTime() <= start + 7 * DAY).length;
  });
  const weekLabel = (i: number) => {
    const end = new Date(now - (7 - i) * 7 * DAY);
    const start = new Date(end.getTime() - 6 * DAY);
    const f = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `${f(start)} – ${f(end)}`;
  };
  const maxWeek = Math.max(1, ...weeks);

  const kpis = [
    ["Total trailers", trailers.length, "All fleet units", Truck, "#173b57", "/trailers"],
    ["In yard", count("In Yard"), "Available now", Circle, "#2d8062", "/trailers?status=In%20Yard"],
    ["Checked out", count("Checked Out"), "With assigned drivers", LogOut, "#4a78a8", "/trailers?status=Checked%20Out"],
    ["In maintenance", count("In Maintenance"), "Service in progress", Wrench, "#c27b18", "/trailers?status=In%20Maintenance"],
    ["Open damage", openDamage.length, "Requires review", TriangleAlert, "#c94e4e", "/damages"],
    ["Tire alerts", lowTires.length, `Tread below ${settings.amberThreshold}/32`, Gauge, "#d58b17", "/trailers?tire=low"],
  ] as const;

  const statusRows = [
    ["In Yard", count("In Yard"), "#2d8062"],
    ["Checked Out", count("Checked Out"), "#4a78a8"],
    ["Maintenance", count("In Maintenance"), "#c27b18"],
    ["Out of Service", count("Out of Service"), "#c94e4e"],
  ] as const;
  let acc = 0;
  const total = Math.max(1, trailers.length);
  const gradient = statusRows
    .map(([, v, c]) => {
      const from = (acc / total) * 100;
      acc += v;
      return `${c} ${from}% ${(acc / total) * 100}%`;
    })
    .join(", ");

  const attention: { title: string; detail: string; badge: string; tone: "red" | "orange" | "blue"; href: string }[] = [
    ...openDamage
      .filter((d) => d.severity === "High")
      .slice(0, 2)
      .map((d) => ({ title: "Open damage", detail: `${unit(d.trailerId)} · ${d.title}`, badge: "High", tone: "red" as const, href: "/damages" })),
    ...lowTires.slice(0, 2).map(({ t, x }) => ({ title: "Low tire tread", detail: `${t.unit} · ${x.position} · ${x.tread}/32`, badge: "High", tone: "orange" as const, href: `/trailers/${t.id}` })),
    ...trailers
      .filter((t) => t.status === "Checked Out")
      .map((t) => ({ t, out: handoffs.find((h) => h.trailerId === t.id && h.type === "Check-out") }))
      .filter(({ out }) => out && now - new Date(out.date).getTime() > 14 * DAY)
      .slice(0, 2)
      .map(({ t, out }) => ({ title: "Long checkout", detail: `${t.unit} · out ${Math.floor((now - new Date(out!.date).getTime()) / DAY)} days`, badge: "Medium", tone: "blue" as const, href: `/trailers/${t.id}` })),
  ];
  const badgeColor = { orange: "bg-[#fff3d6] text-[#a8660b]", red: "bg-[#fdecec] text-[#b64a4a]", blue: "bg-[#edf3f8] text-[#4a6f8d]" };
  const dot = { orange: "bg-[#dda13b]", red: "bg-[#d95f5f]", blue: "bg-[#6290af]" };
  const hour = new Date(now).getHours();

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#87949d]">{new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-[#10243e]">
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {session.name.split(" ")[0]}
          </h1>
        </div>
        <button onClick={() => router.push("/check-out")} className="rounded-lg bg-[#10243e] px-4 py-2.5 text-sm font-semibold text-white shadow-sm">
          + New handoff
        </button>
      </div>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {kpis.map(([label, value, sub, Icon, color, href]) => {
          const I = Icon as typeof Truck;
          return (
            <button key={label} onClick={() => router.push(href)} className="rounded-xl border border-[#e7eaed] bg-white p-5 text-left shadow-[0_1px_2px_rgba(16,36,62,.03)] transition hover:border-[#cbd5dc] hover:shadow-md">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-medium text-[#74828b]">{label}</p>
                  <p className="mt-2 text-3xl font-semibold tracking-tight text-[#10243e]">{value}</p>
                </div>
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#f3f5f6]" style={{ color }}>
                  <I size={18} />
                </div>
              </div>
              <p className="mt-3 text-xs text-[#98a2a8]">{sub}</p>
            </button>
          );
        })}
      </section>
      <section className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
        <div className="rounded-xl border border-[#e7eaed] bg-white p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Fleet activity</h2>
              <p className="mt-1 text-xs text-[#929da4]">Check-outs per week, last 8 weeks</p>
            </div>
            {session.role !== "Driver" && (
              <button onClick={() => router.push("/reports")} className="text-sm font-medium text-[#557087]">
                View report
              </button>
            )}
          </div>
          <div className="mt-7 flex h-[220px] items-end gap-3 border-b border-[#edf0f2] px-2">
            {weeks.map((n, i) => (
              <div key={i} className="group relative flex h-full flex-1 items-end">
                <div className="w-full rounded-t-md bg-[#10243e] transition group-hover:bg-[#f59e0b]" style={{ height: `${Math.max(2, (n / maxWeek) * 100)}%` }} />
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded bg-[#10243e] px-2 py-1 text-xs font-semibold text-white opacity-0 shadow transition group-hover:opacity-100">
                  {n} check-out{n === 1 ? "" : "s"} · {weekLabel(i)}
                </span>
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-semibold text-[#10243e]">{n}</span>
                <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[10px] text-[#9aa3a9]">{i === 7 ? "Now" : `-${7 - i}w`}</span>
              </div>
            ))}
          </div>
          <div className="h-6" />
        </div>
        <div className="rounded-xl border border-[#e7eaed] bg-white p-5">
          <h2 className="font-semibold">Fleet status</h2>
          <p className="mt-1 text-xs text-[#929da4]">Current distribution</p>
          <div className="mt-5 flex items-center gap-7">
            <div className="relative grid h-36 w-36 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${gradient})` }}>
              <div className="grid h-20 w-20 place-items-center rounded-full bg-white">
                <div className="text-center">
                  <p className="text-2xl font-semibold">{trailers.length}</p>
                  <p className="text-[10px] text-[#949fa6]">TOTAL</p>
                </div>
              </div>
            </div>
            <div className="space-y-3 text-sm">
              {statusRows.map(([n, v, c]) => (
                <div key={n} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
                  <span className="w-24 text-[#75838b]">{n}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="mt-5 grid gap-5 xl:grid-cols-2">
        <div className="rounded-xl border border-[#e7eaed] bg-white">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <div>
              <h2 className="font-semibold">Needs attention</h2>
              <p className="mt-1 text-xs text-[#929da4]">Priority fleet items</p>
            </div>
            <ArrowUpRight size={18} className="text-[#9aa4aa]" />
          </div>
          {attention.map((a) => (
            <button key={`${a.title}-${a.detail}`} onClick={() => router.push(a.href)} className="flex w-full items-center border-b px-5 py-4 text-left last:border-0 hover:bg-[#fafbfc]">
              <div className={`mr-3 h-2 w-2 rounded-full ${dot[a.tone]}`} />
              <div className="flex-1">
                <p className="text-sm font-semibold">{a.title}</p>
                <p className="mt-1 text-xs text-[#8b969d]">{a.detail}</p>
              </div>
              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${badgeColor[a.tone]}`}>{a.badge}</span>
            </button>
          ))}
          {!attention.length && <p className="p-8 text-center text-sm text-[#87949d]">Nothing needs attention.</p>}
        </div>
        <div className="rounded-xl border border-[#e7eaed] bg-white">
          <div className="border-b px-5 py-4">
            <h2 className="font-semibold">Recent activity</h2>
            <p className="mt-1 text-xs text-[#929da4]">Latest actions from the audit log</p>
          </div>
          {events.slice(0, 6).map((e) => (
            <button key={e.id} onClick={() => e.href && router.push(e.href)} className="flex w-full items-start gap-3 border-b px-5 py-4 text-left last:border-0 hover:bg-[#fafbfc]">
              <span className={`mt-1 h-2.5 w-2.5 rounded-full ${/damage/i.test(e.action) ? "bg-[#d95f5f]" : /Check-/.test(e.action) ? "bg-[#4d9274]" : "bg-[#6290af]"}`} />
              <div className="flex-1">
                <p className="text-sm font-semibold">{e.action}</p>
                <p className="mt-1 text-xs text-[#8b969d]">
                  {e.detail} · {e.userName}
                </p>
              </div>
              <span className="whitespace-nowrap text-xs text-[#a1aab0]">{e.timestamp}</span>
            </button>
          ))}
          {!events.length && <p className="p-8 text-center text-sm text-[#87949d]">No activity yet.</p>}
        </div>
      </section>
    </>
  );
}
