"use client";
import { Shell } from "@/components/shell";
import { data } from "@/lib/data/storage";
import { useState } from "react";
import { Truck, LogOut, Circle, ArrowRightLeft, PieChart, TriangleAlert, History } from "lucide-react";
import { daysOpen, openIssues, sevOf, stageOf } from "@/lib/issues";
import { useRouter } from "next/navigation";
import { getSession } from "@/lib/data/session";
import { canReview } from "@/lib/review";
import { getSettings } from "@/lib/data/settings";
import { FEATURES } from "@/lib/features";
import { FleetActivity } from "@/components/fleet-activity";
import { fmtDateTime, daysOut, fmtDaysOut } from "@/lib/format";
import { complianceEntries, fmtDate } from "@/lib/compliance";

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
  const [search, setSearch] = useState("");
  const [queue, setQueue] = useState("All");
  const [trailers] = useState(() => data.trailers());
  const [handoffs] = useState(() => data.handoffs());
  const [issues] = useState(() => data.issues());
  // "Logged in" events stay in the Audit log only
  const [events] = useState(() => data.audit().filter((e) => e.action !== "Logged in"));
  const [drivers] = useState(() => data.drivers());
  const [now] = useState(() => Date.now());

  const count = (status: string) => trailers.filter((t) => t.status === status).length;
  const lowTires = trailers.flatMap((t) => t.tires.filter((x) => x.tread < settings.amberThreshold).map((x) => ({ t, x })));
  const openIssueList = FEATURES.damageReports ? openIssues(issues) : [];
  // Damaged = trailers with an open MAJOR damage; trailers with only minor damage are still available
  const damagedTrailers = Array.from(new Set(openIssueList.filter((i) => sevOf(i) === "Major").map((i) => i.trailerId)));
  const minorOnly = Array.from(new Set(openIssueList.map((i) => i.trailerId))).filter((id) => !damagedTrailers.includes(id)).length;
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;
  const pct = (n: number) => (trailers.length ? Math.round((n / trailers.length) * 100) : 0);

  const toReview = issues.filter((i) => stageOf(i) === "New").length;
  const blocked = trailers.filter((t) => t.status === "Damaged").length;
  const kpis = [
    { label: "Total trailers", value: trailers.length, sub: "All fleet units", Icon: Truck, tone: "navy", href: "/trailers", top: "border-t-navy", accent: "text-navy" },
    { label: "In yard", value: count("In Yard"), sub: `${pct(count("In Yard"))}% of fleet · check eligibility`, Icon: Circle, tone: "ok", href: "/trailers?status=In%20Yard", top: "border-t-ok", accent: "text-ok-ink" },
    { label: "Checked out", value: count("Checked Out"), sub: `${pct(count("Checked Out"))}% of the fleet · on rent`, Icon: LogOut, tone: "info", href: "/trailers?status=Checked%20Out", top: "border-t-info", accent: "text-info-ink" },
    ...(FEATURES.damageReports
      ? [{ label: "Damaged", value: damagedTrailers.length, sub: `+ ${minorOnly} with minor damage`, Icon: TriangleAlert, tone: "danger", href: "/damages", top: "border-t-danger", accent: "text-danger-ink" } as const]
      : []),
  ] as const;

  const statusRows = [
    { name: "In Yard", n: count("In Yard"), color: "var(--color-ok)", dot: "bg-ok" },
    { name: "Checked Out", n: count("Checked Out"), color: "var(--color-info)", dot: "bg-info" },
    ...(count("Damaged") > 0 ? [{ name: "Damaged", n: count("Damaged"), color: "var(--color-danger)", dot: "bg-danger" }] : []),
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
        days: out ? daysOut(out.date, now) : undefined,
      };
    })
    .sort((a, b) => (a.out?.date ?? "").localeCompare(b.out?.date ?? ""));

  const attention: { title: string; detail: string; badge: string; tone: "red" | "orange" | "blue"; href: string }[] = [
    ...[...openIssueList]
      .filter((i) => sevOf(i) === "Major")
      .sort((x, y) => x.reportedAt.localeCompare(y.reportedAt))

      .map((i) => ({ title: "Major damage", detail: `${unit(i.trailerId)} · ${i.item} · ${daysOpen(i, now)} day${daysOpen(i, now) === 1 ? "" : "s"} open`, badge: "High", tone: "red" as const, href: `/damages/${i.id}` })),
    ...lowTires.map(({ t, x }) => ({ title: "Low tire tread", detail: `${t.unit} · ${x.position} · ${x.tread}/32`, badge: "High", tone: "orange" as const, href: `/trailers/${t.id}` })),
    ...trailers
      .filter((t) => t.status === "Checked Out")
      .map((t) => ({ t, out: handoffs.find((h) => h.trailerId === t.id && h.type === "Check-out") }))
      .filter(({ out }) => out && daysOut(out.date, now) > 14)

      .map(({ t, out }) => ({ title: "Long checkout", detail: `${t.unit} · out ${fmtDaysOut(daysOut(out!.date, now))}`, badge: "Medium", tone: "blue" as const, href: `/trailers/${t.id}` })),
    // expired or expiring annual inspection / registration, soonest date first
    ...trailers
      .flatMap((t) => complianceEntries(t, settings, now).filter((e) => e.state === "expired" || e.state === "soon").map((e) => ({ t, e })))
      .sort((a, b) => (a.e.date ?? "").localeCompare(b.e.date ?? ""))
      .map(({ t, e }) => ({ title: `${e.item.label} ${e.state === "expired" ? "expired" : "expiring"}`, detail: `${t.unit} · ${e.text} (${fmtDate(e.date)})`, badge: e.state === "expired" ? "Expired" : "Soon", tone: (e.state === "expired" ? "red" : "orange") as "red" | "orange", href: `/trailers/${t.id}` })),
  ];
  const tasks = attention.sort((a,b) => ["red","orange","blue"].indexOf(a.tone) - ["red","orange","blue"].indexOf(b.tone));
  const visibleTasks = tasks.filter(a => queue === "All" || (queue === "Urgent" ? a.tone === "red" : a.title === queue));
  const rentals = outRows.filter(({ t, driver, customer }) => [t.unit, driver, customer].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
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
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label">{new Date(now).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: tz })}</p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight text-navy">
            Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {session.name.split(" ")[0]}
          </h1>
        </div>
        <div className="dashboard-tools flex flex-wrap items-center gap-2">
          {canReview(session.role) &&
            (
              [
                ["damages-to-review-counter", "Damages to review", toReview, "/damages?stage=New", "warn"],
                ["trailers-blocked-counter", "Trailers blocked", blocked, "/damages?canRent=No", "danger"],
              ] as const
            ).map(([testid, label, n, href, tone]) => (
              <button
                key={testid}
                data-testid={testid}
                onClick={() => router.push(href)}
                className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${n ? (tone === "warn" ? "border-warn-line bg-warn-soft text-warn-ink" : "border-danger-line bg-danger-soft text-danger-ink") + " hover:brightness-95" : "border-line bg-white text-secondary hover:bg-tint"}`}
              >
                <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold ${n ? (tone === "warn" ? "bg-warn-solid" : "bg-danger-solid") + " text-white" : "bg-tint text-secondary"}`}>{n}</span>
                {label}
              </button>
            ))}
          <button onClick={() => router.push("/check-out")} className="rounded-lg bg-accent px-5 py-2.5 text-sm font-bold text-navy shadow-sm ring-accent-strong/0 transition hover:shadow-md hover:ring-2 hover:ring-accent-strong">
            + Check-out
          </button>
          <button onClick={() => router.push("/check-in")} className="rounded-lg border-2 border-navy bg-white px-5 py-2.5 text-sm font-bold text-navy transition hover:bg-navy hover:text-white">
            Check-in
          </button>
        </div>
      </div>

      <section className={`grid grid-cols-2 gap-3 ${FEATURES.damageReports ? "md:grid-cols-4" : "sm:grid-cols-3"}`} aria-label="Fleet totals">
        {kpis.map(({ label, value, sub, Icon, tone, href, top, accent }) => (
          <button key={label} data-testid={label === "Damaged" ? "kpi-damaged" : undefined} onClick={() => router.push(href)} className={`${card} border-t-[3px] ${top} p-4 sm:p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-secondary">{label}</p>
                <p className={`mt-1 text-3xl font-bold tracking-tight ${accent}`}>{value}</p>
              </div>
              <span className={`grid h-9 w-9 place-items-center rounded-lg ${tone === "navy" ? "bg-tint text-navy" : tone === "ok" ? "bg-ok-soft text-ok-solid" : tone === "danger" ? "bg-danger-soft text-danger-solid" : "bg-info-soft text-info-solid"}`}>
                <Icon size={20} />
              </span>
            </div>
            <p className="mt-2 text-xs text-muted">{sub}</p>
          </button>
        ))}
      </section>

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
      <section className={`${card} min-w-0`} aria-label="Currently out">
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
        <div className="p-4"><input type="search" value={search} onChange={e => setSearch(e.target.value)} aria-label="Filter current rentals" placeholder="Find unit, driver or customer" className="h-10 w-full rounded-lg border bg-panel px-3 text-sm" /></div>
        {rentals.length ? (
          <div className="overflow-x-auto">
            <table className="rental-list w-full text-left text-sm">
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
                {rentals.map(({ t, out, driver, customer, days }) => (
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
                          {fmtDaysOut(days)}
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
          <p className="p-8 text-center text-sm text-muted">{search ? "No matching rentals. Try a different name or unit." : "No trailers are out right now."}</p>
        )}
      </section>

        <div className={card}>
          <div className="flex items-center gap-3 border-b px-6 py-4">
            <IconCircle tone="warn">
              <TriangleAlert size={17} />
            </IconCircle>
            <div>
              <h2 className="text-lg font-semibold text-navy">Action queue</h2>
              <p className="text-xs text-muted">{visibleTasks.length} flagged items</p>
            </div>
            <select className="ml-auto h-10 max-w-32 rounded-lg border px-2 text-sm" aria-label="Filter action queue" value={queue} onChange={e => setQueue(e.target.value)}>
              {["All","Urgent",...new Set(tasks.map(a => a.title))].map(q => <option key={q}>{q}</option>)}
            </select>
          </div>
          <div className="max-h-60 overflow-auto">
          {visibleTasks.map((a,i) => (
            <button key={a.href+i} onClick={() => router.push(a.href)} className="flex w-full items-center border-b px-6 py-4 text-left last:border-0 hover:bg-accent-soft">
              <div className={`mr-3 h-2.5 w-2.5 rounded-full ${dot[a.tone]}`} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-navy">{a.title}</p>
                <p className="mt-1 text-xs text-muted">{a.detail}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${badgeColor[a.tone]}`}>{a.badge}</span>
            </button>
          ))}
          {!visibleTasks.length && <p className="p-5 text-center text-sm text-muted">No tasks in this view.</p>}</div>
        </div>
      </div>
      <section className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_.75fr]">
        <FleetActivity handoffs={handoffs} now={now} canOpenReport={session.role !== "Driver"} card={card} />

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
          <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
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
                  <span className="w-28 text-secondary">{r.name}</span>
                  <b className="text-navy">{r.n}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5">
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
                  {e.detail}{e.detail.includes(e.userName) ? "" : ` · ${e.userName}`}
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
