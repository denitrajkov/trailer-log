"use client";
import { Shell } from "@/components/shell";
import { data } from "@/lib/data/storage";
import { useState } from "react";
import { Truck, LogOut, Circle, ArrowRightLeft, BarChart3, PieChart, TriangleAlert, History } from "lucide-react";
import { useRouter } from "next/navigation";
import { getSession } from "@/lib/data/session";
import { getSettings } from "@/lib/data/settings";
import { FEATURES } from "@/lib/features";
import { rentalDays } from "@/lib/charges";
import { fmtDateTime } from "@/lib/format";

const DAY = 86_400_000;
/** Check-outs older than this many days get an amber "days out" pill. */
const LONG_OUT_DAYS = 7;

export default function Dashboard() {
  return (
    <Shell>
      <DashboardBody />
    </Shell>
  );
}

/** Round icon with a soft tinted background and a solid icon, in the colour of what it describes. */
function IconCircle({ tone, children }: { tone: "navy" | "ok" | "info" | "warn" | "danger" | "muted"; children: React.ReactNode }) {
  const cls = {
    navy: "bg-tint text-navy",
    ok: "bg-ok-soft text-ok-solid",
    info: "bg-info-soft text-info-solid",
    warn: "bg-warn-soft text-warn-solid",
    danger: "bg-danger-soft text-danger-solid",
    muted: "bg-tint text-secondary",
  }[tone];
  return <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${cls}`}>{children}</span>;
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
  const pct = (n: number) => (trailers.length ? Math.round((n / trailers.length) * 100) : 0);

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
    { label: "Total trailers", value: trailers.length, sub: "All fleet units", Icon: Truck, tone: "navy", href: "/trailers", top: "border-t-navy", accent: "text-navy" },
    { label: "In yard", value: count("In Yard"), sub: `${pct(count("In Yard"))}% of the fleet · available now`, Icon: Circle, tone: "ok", href: "/trailers?status=In%20Yard", top: "border-t-ok", accent: "text-ok-ink" },
    { label: "Checked out", value: count("Checked Out"), sub: `${pct(count("Checked Out"))}% of the fleet · on rent`, Icon: LogOut, tone: "info", href: "/trailers?status=Checked%20Out", top: "border-t-info", accent: "text-info-ink" },
  ] as const;

  const statusRows = [
    { name: "In Yard", n: count("In Yard"), color: "var(--color-ok)", dot: "bg-ok" },
    { name: "Checked Out", n: count("Checked Out"), color: "var(--color-info)", dot: "bg-info" },
  ];
  let acc = 0;
  const total = Math.max(1, trailers.length);
  const gradient = statusRows
    .map((r) => {
      const from = (acc / total) * 100;
      acc += r.n;
      return `${r.color} ${from}% ${(acc / total) * 100}%`;
    })
    .concat(`var(--color-line) ${(acc / total) * 100}% 100%`)
    .join(", ");

  // trailers that are out right now, with their open Check-out
  const outRows = trailers
    .filter((t) => t.status === "Checked Out")
    .map((t) => {
      const out = handoffs.find((h) => h.trailerId === t.id && h.type === "Check-out" && h.state === "Open") ?? handoffs.find((h) => h.trailerId === t.id && h.type === "Check-out");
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
      .map((t) => ({ t, out: handoffs.find((h) => h.trailerId === t.id && h.type === "Check-out") }))
      .filter(({ out }) => out && now - new Date(out.date).getTime() > 14 * DAY)
      .slice(0, 2)
      .map(({ t, out }) => ({ title: "Long checkout", detail: `${t.unit} · out ${Math.floor((now - new Date(out!.date).getTime()) / DAY)} days`, badge: "Medium", tone: "blue" as const, href: `/trailers/${t.id}` })),
  ];
  const badgeColor = { orange: "bg-warn-soft text-warn-ink", red: "bg-danger-soft text-danger-ink", blue: "bg-info-soft text-info-ink" };
  const dot = { orange: "bg-warn", red: "bg-danger", blue: "bg-info" };
  // greeting and date use the company time zone from Settings, not the browser time zone
  let tz = settings.timeZone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "America/Chicago";
  }
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date(now)));
  const card = "rounded-xl border border-line bg-white shadow-sm";

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">{new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: tz })}</p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight text-navy">
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {session.name.split(" ")[0]}
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={() => router.push("/check-out")} className="rounded-lg bg-accent px-5 py-2.5 text-sm font-bold text-navy shadow-sm ring-accent-strong/0 transition hover:shadow-md hover:ring-2 hover:ring-accent-strong">
            + Check-out
          </button>
          <button onClick={() => router.push("/check-in")} className="rounded-lg border-2 border-navy bg-white px-5 py-2.5 text-sm font-bold text-navy transition hover:bg-navy hover:text-white">
            Check-in
          </button>
        </div>
      </div>

      <section className="grid gap-6 sm:grid-cols-3" aria-label="Fleet totals">
        {kpis.map(({ label, value, sub, Icon, tone, href, top, accent }) => (
          <button key={label} onClick={() => router.push(href)} className={`${card} border-t-4 ${top} p-6 text-left transition hover:-translate-y-0.5 hover:shadow-md`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-secondary">{label}</p>
                <p className={`mt-2 text-4xl font-bold tracking-tight ${accent}`}>{value}</p>
              </div>
              <span className={`grid h-11 w-11 place-items-center rounded-full ${tone === "navy" ? "bg-tint text-navy" : tone === "ok" ? "bg-ok-soft text-ok-solid" : "bg-info-soft text-info-solid"}`}>
                <Icon size={20} />
              </span>
            </div>
            <p className="mt-3 text-xs text-muted">{sub}</p>
          </button>
        ))}
      </section>

      <section className={`${card} mt-6`} aria-label="Currently out">
        <div className="flex items-center justify-between gap-3 border-b px-6 py-4">
          <div className="flex items-center gap-3">
            <IconCircle tone="info">
              <ArrowRightLeft size={17} />
            </IconCircle>
            <div>
              <h2 className="text-lg font-semibold text-navy">Currently out</h2>
              <p className="text-xs text-muted">Rented trailers waiting to come back</p>
            </div>
          </div>
          <span className="rounded-full bg-info-soft px-3 py-1 text-xs font-bold text-info-ink">{outRows.length}</span>
        </div>
        {outRows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b">
                <tr>
                  <th className="px-6 py-3">Unit #</th>
                  <th>Status</th>
                  <th>Driver</th>
                  <th>Customer</th>
                  <th>Date out</th>
                  <th>Days out</th>
                  <th className="px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {outRows.map(({ t, out, driver, customer, days }) => (
                  <tr key={t.id} className="border-b last:border-0">
                    <td className="px-6 py-3 font-bold text-navy">
                      <button onClick={() => router.push(`/trailers/${t.id}`)} className="underline-offset-2 hover:underline">
                        {t.unit}
                      </button>
                    </td>
                    <td>
                      <span className="rounded-full bg-info-soft px-2.5 py-1 text-xs font-semibold text-info-ink">Checked Out</span>
                    </td>
                    <td>{driver}</td>
                    <td>{customer}</td>
                    <td>{out ? fmtDateTime(out.date) : "—"}</td>
                    <td>
                      {days === undefined ? (
                        "—"
                      ) : (
                        <span data-testid="days-out" data-long={days > LONG_OUT_DAYS} className={`rounded-full px-2.5 py-1 text-xs font-bold ${days > LONG_OUT_DAYS ? "bg-warn-soft text-warn-ink" : "bg-tint text-secondary"}`}>
                          {days} day{days === 1 ? "" : "s"}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-2 text-right">
                      <button onClick={() => router.push(`/check-in?trailer=${t.id}`)} aria-label={`Check-in ${t.unit}`} className="rounded-lg border-2 border-navy bg-white px-3 py-1 text-xs font-bold text-navy transition hover:bg-navy hover:text-white">
                        Check-in
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-muted">No trailers are out right now.</p>
        )}
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_.75fr]">
        <div className={`${card} p-6`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconCircle tone="info">
                <BarChart3 size={17} />
              </IconCircle>
              <div>
                <h2 className="text-lg font-semibold text-navy">Fleet activity</h2>
                <p className="text-xs text-muted">Check-outs per week, last 8 weeks</p>
              </div>
            </div>
            {session.role !== "Driver" && (
              <button onClick={() => router.push("/reports")} className="text-sm font-semibold text-link hover:underline">
                View report
              </button>
            )}
          </div>
          <div className="mt-10 flex h-[220px] items-end gap-3 border-b border-line bg-[linear-gradient(to_top,transparent_calc(25%-1px),var(--color-line)_25%,transparent_calc(25%+1px),transparent_calc(50%-1px),var(--color-line)_50%,transparent_calc(50%+1px),transparent_calc(75%-1px),var(--color-line)_75%,transparent_calc(75%+1px))] px-2">
            {weeks.map((n, i) => (
              <div key={i} className="group relative flex h-full flex-1 items-end">
                <div className="w-full rounded-t-md bg-info transition group-hover:bg-info-ink" style={{ height: `${Math.max(2, (n / maxWeek) * 100)}%` }} />
                <span className={`pointer-events-none absolute bottom-full z-10 mb-1 ${i >= 6 ? "right-0" : i <= 1 ? "left-0" : "left-1/2 -translate-x-1/2"} whitespace-nowrap rounded bg-navy px-2 py-1 text-xs font-semibold text-white opacity-0 shadow transition group-hover:opacity-100`}>
                  {n} check-out{n === 1 ? "" : "s"} · {weekLabel(i)}
                </span>
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-bold text-info-ink">{n}</span>
                <span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[10px] text-muted">{i === 7 ? "Now" : `-${7 - i}w`}</span>
              </div>
            ))}
          </div>
          <div className="h-6" />
        </div>

        <div className={`${card} p-6`}>
          <div className="flex items-center gap-3">
            <IconCircle tone="ok">
              <PieChart size={17} />
            </IconCircle>
            <div>
              <h2 className="text-lg font-semibold text-navy">Fleet status</h2>
              <p className="text-xs text-muted">Current distribution</p>
            </div>
          </div>
          <div className="mt-6 flex items-center gap-8">
            <div className="relative grid h-36 w-36 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${gradient})` }}>
              <div className="grid h-20 w-20 place-items-center rounded-full bg-white">
                <div className="text-center">
                  <p className="text-2xl font-bold text-navy">{trailers.length}</p>
                  <p className="label">Total</p>
                </div>
              </div>
            </div>
            <div className="space-y-3 text-sm" aria-label="Legend">
              {statusRows.map((r) => (
                <div key={r.name} className="flex items-center gap-2">
                  <span className={`h-3 w-3 rounded-full ${r.dot}`} />
                  <span className="w-24 text-secondary">{r.name}</span>
                  <b className="text-navy">{r.n}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-6 grid gap-6 xl:grid-cols-2">
        <div className={card}>
          <div className="flex items-center gap-3 border-b px-6 py-4">
            <IconCircle tone="warn">
              <TriangleAlert size={17} />
            </IconCircle>
            <div>
              <h2 className="text-lg font-semibold text-navy">Needs attention</h2>
              <p className="text-xs text-muted">Priority fleet items</p>
            </div>
          </div>
          {attention.map((a) => (
            <button key={`${a.title}-${a.detail}`} onClick={() => router.push(a.href)} className="flex w-full items-center border-b px-6 py-4 text-left last:border-0 hover:bg-accent-soft">
              <div className={`mr-3 h-2.5 w-2.5 rounded-full ${dot[a.tone]}`} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-navy">{a.title}</p>
                <p className="mt-1 text-xs text-muted">{a.detail}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${badgeColor[a.tone]}`}>{a.badge}</span>
            </button>
          ))}
          {!attention.length && <p className="p-8 text-center text-sm text-muted">Nothing needs attention.</p>}
        </div>
        <div className={card}>
          <div className="flex items-center gap-3 border-b px-6 py-4">
            <IconCircle tone="muted">
              <History size={17} />
            </IconCircle>
            <div>
              <h2 className="text-lg font-semibold text-navy">Recent activity</h2>
              <p className="text-xs text-muted">Latest actions from the audit log</p>
            </div>
          </div>
          {events.slice(0, 6).map((e) => (
            <button key={e.id} onClick={() => e.href && router.push(e.href)} className="flex w-full items-start gap-3 border-b px-6 py-4 text-left last:border-0 hover:bg-accent-soft">
              <span className={`mt-1.5 h-2.5 w-2.5 rounded-full ${/damage/i.test(e.action) ? "bg-danger" : /Check-in/.test(e.action) ? "bg-ok" : /Check-out/.test(e.action) ? "bg-info" : /replaced/i.test(e.action) ? "bg-rep" : "bg-muted"}`} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-navy">{e.action}</p>
                <p className="mt-1 text-xs text-muted">
                  {e.detail} · {e.userName}
                </p>
              </div>
              <span className="whitespace-nowrap text-xs text-muted">{e.timestamp}</span>
            </button>
          ))}
          {!events.length && <p className="p-8 text-center text-sm text-muted">No activity yet.</p>}
        </div>
      </section>
    </>
  );
}
