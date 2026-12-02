"use client";
import { Shell } from "@/components/shell";
import { data } from "@/lib/data/storage";
import { useState } from "react";
import { Truck, LogOut, ArrowUpRight, Circle } from "lucide-react";
import { useRouter } from "next/navigation";
import { getSession } from "@/lib/data/session";
import { getSettings } from "@/lib/data/settings";
import { FEATURES } from "@/lib/features";
import { rentalDays } from "@/lib/charges";
import { fmtDateTime } from "@/lib/format";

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
  const [drivers] = useState(() => data.drivers());
  const [now] = useState(() => Date.now());

  const count = (status: string) => trailers.filter((t) => t.status === status).length;
  const lowTires = trailers.flatMap((t) => t.tires.filter((x) => x.tread < settings.amberThreshold).map((x) => ({ t, x })));
  const openDamage = FEATURES.damageReports ? damages.filter((d) => d.status !== "Resolved") : [];
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;

  // Start inspections per week, last 8 weeks (oldest → newest)
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = now - (8 - i) * 7 * DAY;
    return handoffs.filter((h) => h.type === "Start inspection" && new Date(h.date).getTime() > start && new Date(h.date).getTime() <= start + 7 * DAY).length;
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
  ] as const;

  const statusRows = [
    ["In Yard", count("In Yard"), "#2d8062"],
    ["Checked Out", count("Checked Out"), "#4a78a8"],
  ] as const;
  let acc = 0;
  const total = Math.max(1, trailers.length);
  const gradient = statusRows
    .map(([, v, c]) => {
      const from = (acc / total) * 100;
      acc += v;
      return `${c} ${from}% ${(acc / total) * 100}%`;
    })
    .concat(`#e7eaed ${(acc / total) * 100}% 100%`)
    .join(", ");

  // trailers that are out right now, with their open Start inspection
  const outRows = trailers
    .filter((t) => t.status === "Checked Out")
    .map((t) => {
      const out = handoffs.find((h) => h.trailerId === t.id && h.type === "Start inspection" && h.state === "Open") ?? handoffs.find((h) => h.trailerId === t.id && h.type === "Start inspection");
      return {
        t,
        out,
        driver: out?.rental?.driverName ?? drivers.find((d) => d.id === (out?.driverId ?? t.currentDriverId))?.name ?? "—",
        customer: out?.rental?.customerName ?? "—",
        days: out ? rentalDays(out.date, new Date(now).toISOString()) : undefined,
      };
    })
    .sort((a, b) => (a.out?.date ?? "").localeCompare(b.out?.date ?? ""));

  const attention: { title: string; detail: string; badge: string; tone: "red" | "orange" | "blue"; href: string }[] = [
    ...openDamage
      .filter((d) => d.severity === "High")
      .slice(0, 2)
      .map((d) => ({ title: "Open damage", detail: `${unit(d.trailerId)} · ${d.title}`, badge: "High", tone: "red" as const, href: "/damages" })),
    ...lowTires.slice(0, 2).map(({ t, x }) => ({ title: "Low tire tread", detail: `${t.unit} · ${x.position} · ${x.tread}/32`, badge: "High", tone: "orange" as const, href: `/trailers/${t.id}` })),
    ...trailers
      .filter((t) => t.status === "Checked Out")
      .map((t) => ({ t, out: handoffs.find((h) => h.trailerId === t.id && h.type === "Start inspection") }))
      .filter(({ out }) => out && now - new Date(out.date).getTime() > 14 * DAY)
      .slice(0, 2)
      .map(({ t, out }) => ({ title: "Long checkout", detail: `${t.unit} · out ${Math.floor((now - new Date(out!.date).getTime()) / DAY)} days`, badge: "Medium", tone: "blue" as const, href: `/trailers/${t.id}` })),
  ];
  const badgeColor = { orange: "bg-[#fff3d6] text-[#a8660b]", red: "bg-[#fdecec] text-[#b64a4a]", blue: "bg-[#edf3f8] text-[#4a6f8d]" };
  const dot = { orange: "bg-[#dda13b]", red: "bg-[#d95f5f]", blue: "bg-[#6290af]" };
  // greeting and date use the company time zone from Settings, not the browser time zone
  let tz = settings.timeZone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "America/Chicago";
  }
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date(now)));

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#87949d]">{new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: tz })}</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-tight text-[#10243e]">
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {session.name.split(" ")[0]}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => router.push("/start-inspection")} className="rounded-lg bg-[#10243e] px-4 py-2.5 text-sm font-semibold text-white shadow-sm">
            + Start inspection
          </button>
          <button onClick={() => router.push("/check-in")} className="rounded-lg bg-[#10243e] px-4 py-2.5 text-sm font-semibold text-white shadow-sm">
            Check-in (return)
          </button>
        </div>
      </div>
      <section className="grid gap-4 sm:grid-cols-3">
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
      <section className="mt-5 rounded-xl border border-[#e7eaed] bg-white" aria-label="Currently out">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div>
            <h2 className="font-semibold">Currently out</h2>
            <p className="mt-1 text-xs text-[#929da4]">Rented trailers waiting to come back</p>
          </div>
          <span className="rounded-full bg-[#edf3f8] px-3 py-1 text-xs font-semibold text-[#27465f]">{outRows.length}</span>
        </div>
        {outRows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-[#fafbfc] text-xs text-[#87949d]">
                <tr>
                  <th className="px-5 py-3">Unit #</th>
                  <th>Driver</th>
                  <th>Customer</th>
                  <th>Date out</th>
                  <th>Days out</th>
                  <th className="px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {outRows.map(({ t, out, driver, customer, days }) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="px-5 py-3 font-semibold">
                      <button onClick={() => router.push(`/trailers/${t.id}`)} className="underline-offset-2 hover:underline">{t.unit}</button>
                    </td>
                    <td>{driver}</td>
                    <td>{customer}</td>
                    <td>{out ? fmtDateTime(out.date) : "—"}</td>
                    <td>{days ?? "—"}</td>
                    <td className="px-5 py-2 text-right">
                      <button onClick={() => router.push(`/check-in?trailer=${t.id}`)} aria-label={`Check-in ${t.unit}`} className="rounded-lg bg-[#10243e] px-3 py-1.5 text-xs font-semibold text-white">
                        Check-in
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-[#87949d]">No trailers are out right now.</p>
        )}
      </section>
      <section className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
        <div className="rounded-xl border border-[#e7eaed] bg-white p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold">Fleet activity</h2>
              <p className="mt-1 text-xs text-[#929da4]">Start inspections per week, last 8 weeks</p>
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
                <span className={`pointer-events-none absolute bottom-full z-10 mb-1 ${i >= 6 ? "right-0" : i <= 1 ? "left-0" : "left-1/2 -translate-x-1/2"} whitespace-nowrap rounded bg-[#10243e] px-2 py-1 text-xs font-semibold text-white opacity-0 shadow transition group-hover:opacity-100`}>
                  {n} start inspection{n === 1 ? "" : "s"} · {weekLabel(i)}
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
