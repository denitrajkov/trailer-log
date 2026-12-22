"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { data, write } from "@/lib/data/storage";
import type { Trailer } from "@/lib/data/types";
import { SECTION_TITLE, TrailerSectionDialog, type TrailerSection } from "@/components/trailer-section-edit";
import { ConfirmDialog } from "@/components/confirm";
import { audit, toast } from "@/lib/data/actions";
import { canManage, getSession, isAdmin } from "@/lib/data/session";
import { brakeLevel, getSettings, treadClasses, treadLevel } from "@/lib/data/settings";
import { TrailerVerticalDiagram } from "@/components/trailer-vertical-diagram";
import { trailerStatusClass } from "@/lib/status";
import { specLabel } from "@/lib/compare";
import { complianceEntries, fmtDate, stateClass } from "@/lib/compliance";
import { nowMs } from "@/lib/data/ids";
import { issueStatusClass, fmtDay, openMajor, openMinor, sevOf, statusLabel } from "@/lib/issues";
import { CanRentBadge, MinorBadge, SeverityPill } from "@/components/severity-pill";
import { FixDamageDialog } from "@/components/fix-damage-dialog";
import { trailerQrValue } from "@/lib/data/qr";
import { groupPhotos } from "@/lib/compare";
import { Photo, TrailerCover } from "@/components/photo";
import { QRCodeSVG } from "qrcode.react";
import { Lightbox } from "@/components/lightbox";
import type { LucideIcon } from "lucide-react";
import { Truck, Factory, ShieldCheck, Tag, User, QrCode, Wrench, ArrowLeft, Pencil, Trash2, Camera, Clock, Gauge, TriangleAlert, ClipboardCheck, MoreHorizontal, PackageCheck, RefreshCw, History, X } from "lucide-react";

export default function TrailerDetail() {
  return (
    <Shell>
      <TrailerDetailBody />
    </Shell>
  );
}

/** Card colour themes: 3px left border, tinted header strip and icon colour. */
const TONES = {
  blue: { border: "border-l-blue-500", strip: "bg-blue-50", icon: "text-blue-600" },
  indigo: { border: "border-l-indigo-500", strip: "bg-indigo-50", icon: "text-indigo-600" },
  green: { border: "border-l-emerald-500", strip: "bg-emerald-50", icon: "text-emerald-600" },
  amber: { border: "border-l-amber-500", strip: "bg-amber-50", icon: "text-amber-600" },
  red: { border: "border-l-red-500", strip: "bg-red-50", icon: "text-red-600" },
  teal: { border: "border-l-teal-500", strip: "bg-teal-50", icon: "text-teal-600" },
  gray: { border: "border-l-slate-400", strip: "bg-slate-50", icon: "text-slate-500" },
} as const;
type Tone = keyof typeof TONES;
/** Card shell: the header strip is the first child, every other child gets the horizontal padding. */
const cardCls = (tone: Tone, extra = "") => `overflow-hidden rounded-xl border border-l-[3px] ${TONES[tone].border} bg-white pb-4 [&>:not(:first-child)]:mx-5 ${extra}`;

/** Alert colours: red for an expired date, amber for expiring soon, otherwise the normal blue. */
const alertTone = (state: string): Tone => (state === "expired" ? "red" : state === "soon" ? "amber" : "blue");

function Head({ title, icon: Icon, tone, right }: { title: string; icon: LucideIcon; tone: Tone; right?: React.ReactNode }) {
  return (
    <div className={`flex items-center justify-between gap-2 border-b px-5 py-2.5 ${TONES[tone].strip}`}>
      <h2 className="flex items-center gap-2 text-base font-bold text-navy">
        <Icon size={17} className={TONES[tone].icon} />
        {title}
      </h2>
      {right}
    </div>
  );
}

function KV({ k, v, mono }: { k: string; v: React.ReactNode; mono?: boolean }) {
return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-slate-500">{k}</p>
      <p className={`mt-0.5 break-words text-[15px] font-bold text-ink ${mono ? "font-mono text-[13px]" : ""}`}>{v === "" || v == null ? "—" : v}</p>
    </div>
  );
}

/** Rendered only once the shell has mounted (reads the URL param and localStorage). */
function TrailerDetailBody() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [trailer, setTrailer] = useState<Trailer | null>(() => data.trailers().find((t) => t.id === id) || null);
  const [section, setSection] = useState<TrailerSection | null>(null);
  const [menu, setMenu] = useState(false);
  const [log, setLog] = useState(false);
  const [remove, setRemove] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [now] = useState(() => nowMs());
  const [hoverPos, setHoverPos] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ group: "gallery" | "proof"; index: number } | null>(null);
  const settings = getSettings();
  const canEdit = canManage(getSession().role);

  if (!trailer)
    return (
      <>
        <div className="rounded-xl border bg-white p-12 text-center">
          <p className="font-semibold">Trailer not found</p>
          <button onClick={() => router.push("/trailers")} className="mt-4 text-sm text-link">
            Back to trailers
          </button>
        </div>
      </>
    );

  const handoffs = data.handoffs().filter((h) => h.trailerId === trailer.id);
  const issues = data.issues().filter((d) => d.trailerId === trailer.id);
  const openList = issues.filter((i) => i.status === "Open").sort((a, b) => (sevOf(a) === "Major" ? 0 : 1) - (sevOf(b) === "Major" ? 0 : 1));
  const majorList = openMajor(issues, trailer.id);
  const minorCount = openMinor(issues, trailer.id).length;
  const resolved = issues.filter((i) => i.status !== "Open").sort((a, b) => (b.resolution?.at ?? "").localeCompare(a.resolution?.at ?? ""));
  const lastMeasured = [...handoffs].filter((h) => h.tires?.length).sort((x, y) => y.date.localeCompare(x.date))[0];
  const proofPhotos = [
    ...(lastMeasured?.tires ?? []).filter((t) => t.gauge).map((t) => ({ pos: t.position, src: t.gauge as string, label: `Tire ${t.position} gauge photo · ${t.tread}/32` })),
    ...(lastMeasured?.brakes ?? []).filter((b) => b.photo).map((b) => ({ pos: b.position, src: b.photo as string, label: `Brake ${b.position} photo · ${b.lining}/8` })),
  ];
  const driver = data.drivers().find((d) => d.id === trailer.currentDriverId);
  type TimelineRow = { key: string; at: string; title: string; truck?: string; detail?: string; href: string; kind: "out" | "in" | "damage" | "returned" | "tire" };
  const timeline: TimelineRow[] = [
    ...handoffs.map((h): TimelineRow => {
      const r = h.rental ?? handoffs.find((x) => x.id === h.linkedId || x.linkedId === h.id)?.rental;
      return { key: h.id, at: h.date, title: `${h.type} completed`, truck: r?.driverTruck?.trim() || undefined, detail: r?.driverName ? `Driver: ${r.driverName}` : "", href: `/handoffs/${h.id}`, kind: h.type === "Check-in" ? "in" : "out" };
    }),
    ...issues.flatMap((i) => i.history.filter((e) => e.kind === "reported" || e.kind === "repaired" || e.kind === "closed").map((e): TimelineRow => ({ key: `${i.id}-${e.id}`, at: e.at, title: `${i.id} · ${i.item} ${e.kind === "reported" ? `${sevOf(i).toUpperCase()} damage reported` : e.kind === "repaired" ? "fixed" : "closed"}`, detail: e.text, href: `/damages/${i.id}`, kind: e.kind === "reported" ? "damage" : "returned" }))),
    ...(trailer.statusLog ?? []).map((e): TimelineRow => ({
      key: e.id,
      at: e.at,
      title: e.text,
      detail: e.by,
      href: e.issueId ? `/damages/${e.issueId}` : "",
      kind: e.kind === "damaged" ? "damage" : "returned",
    })),
    ...(trailer.tireEvents ?? []).map((e): TimelineRow => ({
      key: e.id,
      at: e.at,
      title: `Tire replaced at position ${e.position}`,
      detail: `${specLabel(e.from)} (${e.from.tread}/32) → ${specLabel(e.to)} (${e.to.tread}/32) · ${e.source === "edit" ? "edited by" : "check-in by"} ${e.by}`,
      href: e.handoffId ? `/handoffs/${e.handoffId}` : "",
      kind: "tire",
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const gallery = [
    ...(trailer.photos ?? []).map((src) => ({ src, label: "Trailer photo" })),
    ...(handoffs.find((h) => h.photos?.length)
      ? Object.entries(groupPhotos(handoffs.find((h) => h.photos?.length)!.photos)).flatMap(([a, srcs]) => srcs.map((src) => ({ src, label: `${a} · last handoff` })))
      : []),
  ];

  const photos = zoom?.group === "proof" ? proofPhotos : gallery;
  const currentPhoto = zoom && photos[zoom.index];

  /** Saves one section: toast, the card updates at once, and ONE audit entry says exactly what changed. */
  const saveSection = (next: Trailer, changes: string[]) => {
    const key = section as TrailerSection;
    if (!changes.length) {
      setSection(null);
      return toast("No changes to save");
    }
    const fleet = data.trailers();
    if (JSON.stringify(fleet.find(t => t.id === next.id)) !== JSON.stringify(trailer)) return toast("Trailer changed. Reopen it before editing.", "error");
    if (!write("trailers", fleet.map((x) => (x.id === next.id ? next : x)))) return;
    setTrailer(next);
    setSection(null);
    audit(`${SECTION_TITLE[key]} updated`, `${next.unit} · ${changes.join("; ")}`, `/trailers/${next.id}`);
    toast(`${SECTION_TITLE[key]} updated`);
  };
  const editBtn = (k: TrailerSection) =>
    canEdit && (
      <button type="button" aria-label={`Edit ${SECTION_TITLE[k]}`} title={`Edit ${SECTION_TITLE[k].toLowerCase()}`} onClick={() => setSection(k)} className="rounded-lg border bg-white p-1.5 text-muted hover:bg-tint hover:text-navy">
        <Pencil size={14} />
      </button>
    );
  const deleteTrailer = () => {
    if (trailer.status === "Checked Out") {
      setRemove(false);
      return toast(`${trailer.unit} is checked out. Check it in before deleting.`, "error");
    }
    write("trailers", data.trailers().filter((t) => t.id !== trailer.id));
    audit("Trailer deleted", trailer.unit);
    toast(`${trailer.unit} deleted`);
    router.push("/trailers");
  };

  const comp = Object.fromEntries(complianceEntries(trailer, settings, now).map((e) => [e.item.key, e]));
  const pill = (e: (typeof comp)[string]) => (
    <span data-state={e.state} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stateClass[e.state]}`}>{e.text}</span>
  );
  const checkout = handoffs.filter((h) => h.type === "Check-out" && h.state === "Open").sort((a, b) => b.date.localeCompare(a.date))[0];
  const daysOut = checkout ? Math.max(0, Math.floor((now - new Date(checkout.date).getTime()) / 86400000)) : 0;
  const damageTone: Tone = majorList.length ? "red" : "blue"; // red only while an open damage blocks renting (Can rent: No)
  const assigned = !!(driver || checkout) && trailer.status === "Checked Out";
  const createdAt = [...(data.audit().filter((a) => a.detail.startsWith(trailer.unit) && /added|created/i.test(a.action)).map((a) => a.timestamp)), ...handoffs.map((h) => h.date)].sort()[0];
  const logEvents = data.audit().filter((a) => a.href === `/trailers/${trailer.id}` || a.detail.startsWith(`${trailer.unit} `) || a.detail === trailer.unit).sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return (
    <>
      <button onClick={() => router.push("/trailers")} className="mb-6 flex items-center gap-2 text-sm text-muted">
        <ArrowLeft size={16} />
        Trailers
      </button>
      {trailer.status === "Damaged" && (
        <div data-testid="damaged-banner" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-5 py-4 text-danger-ink">
          <div className="flex items-start gap-3">
            <TriangleAlert size={20} className="mt-0.5 shrink-0" />
            <p className="font-semibold">Damaged — {majorList.length} damage{majorList.length === 1 ? "" : "s"} must be fixed first. This trailer cannot be checked out until {majorList.length === 1 ? "it is" : "they are"} fixed.</p>
          </div>
          <button onClick={() => setFixing(true)} className="rounded-lg bg-danger-solid px-4 py-2 text-sm font-semibold text-white">Fix damage</button>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <TrailerCover src={trailer.cover} alt={trailer.unit} className="h-14 w-20" priority />
            <h1 className="text-[28px] font-bold text-navy">{trailer.unit}</h1>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${trailerStatusClass[trailer.status]}`}>{trailer.status}</span>
            <MinorBadge count={minorCount} />
          </div>
          {createdAt && <p className="mt-1 text-sm text-muted">Created on {fmtDay(createdAt)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {trailer.status === "In Yard" && (
            <button onClick={() => router.push(`/check-out?trailer=${trailer.id}`)} className="flex items-center gap-2 rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white">
              <ClipboardCheck size={15} />
              Check-out
            </button>
          )}
          {trailer.status === "Checked Out" && (
            <button onClick={() => router.push(`/check-in?trailer=${trailer.id}`)} className="flex items-center gap-2 rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white">
              <PackageCheck size={15} />
              Check in
            </button>
          )}
          <button type="button" onClick={() => setLog(true)} className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold text-secondary hover:bg-tint">
            <History size={15} />
            Change log
          </button>
          {isAdmin(getSession().role) && (
            <div className="relative">
              <button type="button" aria-label="More actions" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="rounded-lg border bg-white p-2 text-secondary hover:bg-tint">
                <MoreHorizontal size={16} />
              </button>
              {menu && (
                <>
                  <button type="button" aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
                  <div role="menu" className="absolute right-0 z-20 mt-1 w-48 rounded-lg border bg-white py-1 shadow-lg">
                    <button role="menuitem" onClick={() => { setMenu(false); setRemove(true); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger-ink hover:bg-danger-soft">
                      <Trash2 size={15} />
                      Delete trailer
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* One column on mobile (order 5, 1, 2, 6, 3, 4, 7, 8); two columns from lg. The wrappers use display:contents on mobile so the order-* classes interleave the cards. */}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <section data-testid="card-basic" className={cardCls("blue", "order-2")}>
            <Head title="Basic info" icon={Truck} tone="blue" right={editBtn("basic")} />
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
              <KV k="Type" v={trailer.type} />
              <KV k="Length" v={`${trailer.length} ft`} />
              <KV k="Tire size" v={trailer.tires[0]?.size} />
            </div>
          </section>
          <section data-testid="card-manufacturer" className={cardCls("blue", "order-3")}>
            <Head title="Manufacturer" icon={Factory} tone="blue" right={editBtn("manufacturer")} />
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-[minmax(0,2.2fr)_1fr_1fr_0.7fr]">
              <KV k="VIN" v={trailer.vin} mono />
              <KV k="Make" v={trailer.make} />
              <KV k="Model" v={trailer.model} />
              <KV k="Year" v={trailer.year} />
            </div>
          </section>
          <section data-testid="compliance-inspection" className={cardCls(alertTone(comp.inspection.state), "order-5")}>
            <Head title="Annual DOT inspection" icon={ShieldCheck} tone={alertTone(comp.inspection.state)} right={editBtn("inspection")} />
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
              <KV k="Inspection date" v={fmtDate(trailer.inspectionDate)} />
              <KV k="Expires" v={fmtDate(comp.inspection.date)} />
              <div>
                <p className="mb-0.5 text-xs font-medium text-slate-500">Status</p>
                {pill(comp.inspection)}
              </div>
            </div>
          </section>
          <section data-testid="card-tires" className={cardCls("blue", "order-6 @container")}>
            <Head title="Tire readings" icon={Gauge} tone="blue" />
            <div className="mt-3 grid gap-5 @lg:grid-cols-[35fr_65fr]">
              <TrailerVerticalDiagram tires={trailer.tires} brakes={trailer.brakes} settings={settings} hover={hoverPos} onHover={setHoverPos} />
              <div className="space-y-6">
                <div>
                  <p className="label flex items-center gap-2 font-bold text-slate-700">Tires {editBtn("tires")}</p>
                  <div className="mt-2 space-y-2.5">
                    {([1, 2] as const).map((axle) => (
                      <div key={axle} className="flex flex-wrap items-center gap-1.5">
                        <span className="w-14 text-xs font-bold text-slate-700">Axle {axle}:</span>
                        {["LO", "LI", "RI", "RO"].map((io) => {
                          const t = trailer.tires.find((x) => x.position === `${axle}${io}`);
                          if (!t) return null;
                          return (
                            <span
                              key={t.position}
                              onMouseEnter={() => setHoverPos(t.position)}
                              onMouseLeave={() => setHoverPos(null)}
                              className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${t.replaced ? "border-rep-line bg-rep-soft text-rep-ink" : treadClasses[treadLevel(t.tread, settings)]} ${hoverPos === t.position ? "ring-2 ring-navy" : ""}`}
                            >
                              {t.position} {t.tread}/32
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
                {!!trailer.brakes?.length && (
                  <div>
                    <p className="label flex items-center gap-2 font-bold text-slate-700">Brakes {editBtn("brakes")}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {["1AL", "1AR", "2AL", "2AR"].map((pos) => {
                        const b = trailer.brakes?.find((x) => x.position === pos);
                        if (!b) return null;
                        return (
                          <span
                            key={pos}
                            onMouseEnter={() => setHoverPos(pos)}
                            onMouseLeave={() => setHoverPos(null)}
                            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${b.replaced ? "border-rep-line bg-rep-soft text-rep-ink" : treadClasses[brakeLevel(b.lining, settings)]} ${hoverPos === pos ? "ring-2 ring-navy" : ""}`}
                          >
                            {pos} {b.lining}/8
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="space-y-1 text-xs text-muted">
                  <p>
                    Green ≥ {settings.greenThreshold}/32 · amber ≥ {settings.amberThreshold}/32 · red below. Brand {trailer.tires[0]?.brand}, size {trailer.tires[0]?.size}.
                  </p>
                  {lastMeasured && (
                    <p>
                      Last measured: {fmtDay(lastMeasured.date)} ({lastMeasured.id})
                    </p>
                  )}
                </div>
              </div>
            </div>
            {proofPhotos.length > 0 && (
              <div data-testid="proof-photos" className="mt-4 border-t pt-3">
                <p className="mb-2 text-xs font-medium text-slate-500">Tire gauge and brake photos · from {lastMeasured?.id}</p>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {proofPhotos.map((p, index) => (
                    <button key={p.label} type="button" onClick={() => setZoom({ group: "proof", index })} aria-label={p.label} onMouseEnter={() => setHoverPos(p.pos)} onMouseLeave={() => setHoverPos(null)} className={`relative overflow-hidden rounded-lg border ${hoverPos === p.pos ? "ring-2 ring-navy" : ""}`}>
                      <Photo src={p.src} alt={p.label} sizes="(min-width: 640px) 8vw, 22vw" className="h-16 w-full object-cover" />
                      <span className="absolute bottom-0 left-0 bg-white/90 px-1 text-[10px] font-semibold">{p.pos}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <section data-testid="card-assignment" className={cardCls("blue", "order-1")}>
            <Head
              title="Current assignment"
              icon={User}
              tone="blue"
              right={
                <button type="button" onClick={() => document.getElementById("timeline")?.scrollIntoView({ behavior: "smooth" })} className="text-sm font-semibold text-link underline">
                  History
                </button>
              }
            />
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
              <div>
                <p className="text-xs font-medium text-muted">Status</p>
                <span className={`mt-1 inline-block rounded-full px-3 py-1 text-xs font-semibold ${trailerStatusClass[trailer.status]}`}>{trailer.status}</span>
              </div>
              {assigned ? (
                <>
                  <KV k="Assigned driver" v={driver?.name ?? checkout?.rental?.driverName} />
                  <KV k="Driver truck #" v={checkout?.rental?.driverTruck} />
                  <KV k="Customer" v={checkout?.rental?.customerName} />
                  <KV k="Date out" v={checkout ? fmtDay(checkout.date) : "—"} />
                  <KV k="Days out" v={checkout ? daysOut : "—"} />
                </>
              ) : (
                <p className="col-span-2 rounded-lg bg-panel px-3 py-2 text-sm text-muted">In yard — not assigned</p>
              )}
            </div>
          </section>
          <section data-testid="compliance-registration" className={cardCls(alertTone(comp.registration.state), "order-4")}>
            <Head title="Tag (registration)" icon={Tag} tone={alertTone(comp.registration.state)} right={editBtn("registration")} />
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4">
              <KV k="Plate number" v={trailer.plate} />
              <KV k="State" v={trailer.plateState} />
              <KV k="Registration expires" v={fmtDate(comp.registration.date)} />
              <div>
                <p className="mb-0.5 text-xs font-medium text-slate-500">Status</p>
                {pill(comp.registration)}
              </div>
            </div>
          </section>
          <section data-testid="open-issues" className={cardCls(damageTone, "order-7")}>
            <Head
              icon={TriangleAlert}
              tone={damageTone}
              title={`Open damages${openList.length ? ` (${openList.length})` : ""}`}
              right={openList.length > 0 && <button onClick={() => setFixing(true)} className="rounded-lg border border-danger-line bg-white px-3 py-1.5 text-sm font-semibold text-danger-ink hover:bg-danger-soft">Fix damage</button>}
            />
            {openList.length ? (
              <ul className="mt-3 space-y-2">
                {openList.map((i) => (
                  <li key={i.id}>
                    <button onClick={() => router.push(`/damages/${i.id}`)} className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-2.5 text-left text-sm hover:brightness-95 ${sevOf(i) === "Major" ? "bg-danger-soft" : "bg-warn-soft"}`}>
                      <span className="flex flex-wrap items-center gap-2">
                        <CanRentBadge severity={sevOf(i)} />
                        <b>{i.item}</b> – {i.note} <span className="text-xs text-muted">(reported {fmtDay(i.reportedAt)})</span>
                      </span>
                      <span className="text-xs font-semibold text-link underline">{i.id}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 rounded-lg bg-panel px-3 py-2 text-sm text-muted">No open damages</p>
            )}
          </section>
        </div>
      </div>

      <section id="timeline" className={cardCls("blue", "mt-6 scroll-mt-4")}>
        <Head title="Timeline" icon={Clock} tone="blue" />
        <div tabIndex={0} className="mt-4 max-h-96 overflow-auto rounded-lg border">
          {timeline.length ? (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 border-b bg-panel text-xs text-muted">
                <tr>
                  <th className="w-8 px-3 py-2"></th>
                  <th className="px-3 py-2 whitespace-nowrap">Date / time</th>
                  <th className="px-3 py-2">Event</th>
                  <th className="px-3 py-2">Truck</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {timeline.map((e) => (
                  <tr key={e.key} onClick={() => e.href && router.push(e.href)} className={`border-b last:border-0 ${e.href ? "cursor-pointer hover:bg-accent-soft" : ""}`}>
                    <td className="px-3 py-2 align-top">
                      {e.kind === "damage" ? <TriangleAlert size={16} className="text-danger-ink0" /> : e.kind === "returned" ? <Wrench size={16} className="text-ok-ink" /> : e.kind === "tire" ? <RefreshCw size={16} className="text-rep-ink" /> : <Clock size={16} className={e.kind === "out" ? "text-link" : "text-info-ink"} />}
                    </td>
                    <td className="px-3 py-2 align-top text-xs whitespace-nowrap text-muted">{new Date(e.at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                    <td className={`px-3 py-2 align-top font-medium ${e.kind === "out" ? "text-link" : e.kind === "in" ? "text-info-ink" : ""}`}>{e.title}</td>
                    <td className="px-3 py-2 align-top whitespace-nowrap">{e.truck ?? <span className="text-muted">—</span>}</td>
                    <td className={`px-3 py-2 align-top text-xs ${e.kind === "tire" ? "text-rep-ink" : "text-secondary"}`}>{e.detail || <span className="text-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="p-3 text-sm text-muted">No history yet</p>
          )}
        </div>
      </section>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <section className={cardCls("blue")}>
          <Head title="Photo gallery" icon={Camera} tone="blue" />
          {gallery.length ? (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {gallery.map((p, i) => (
                <button key={i} onClick={() => setZoom({ group: "gallery", index: i })} aria-label={`Enlarge ${p.label}`} className="relative">
                  <Photo src={p.src} alt={p.label} sizes="(min-width: 1024px) 15vw, 45vw" className="h-32 w-full rounded-lg object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-white/90 px-2 py-0.5 text-[10px]">{p.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-4 grid h-36 place-items-center rounded-lg border border-dashed bg-panel text-muted">
              <div className="text-center">
                <Camera className="mx-auto" />
                <p className="mt-2 text-sm">No photos yet. They appear after a check-out or check-in.</p>
              </div>
            </div>
          )}
        </section>
        <section className={cardCls("blue")}>
          <Head title="Trailer QR" icon={QrCode} tone="blue" />
          <div className="text-center">
          <div className="mx-auto mt-4 w-fit rounded-lg border p-3">
            <QRCodeSVG title={`Trailer ${trailer.unit} QR code`} value={trailerQrValue(trailer.id)} size={150} />
          </div>
          <p className="mt-3 text-sm font-semibold">{trailer.unit}</p>
          <p className="text-xs text-muted">Scan at check-out / check-in</p>
          {canEdit && (
            <button onClick={() => router.push("/qr-labels")} className="mt-3 text-sm text-link underline">
              Print labels
            </button>
          )}
          </div>
        </section>
        {resolved.length > 0 && (
          <section className={cardCls("blue", "lg:col-span-2")} data-testid="resolved-issues">
            <Head title="Damage history (fixed / closed)" icon={Wrench} tone="blue" />
            <div className="mt-3 space-y-3">
              {resolved.map((i) => (
                <div key={i.id} className="rounded-lg border p-3 text-sm">
                  <button onClick={() => router.push(`/damages/${i.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
                    <span className="flex flex-wrap items-center gap-2">
                      <SeverityPill severity={sevOf(i)} />
                      <b>{i.item}</b> – {i.note}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${issueStatusClass[i.status]}`}>{statusLabel(i.status)} {i.resolution ? fmtDay(i.resolution.at) : ""}</span>
                  </button>
                  {i.resolution?.note && <p className="mt-1 text-xs text-muted">{i.resolution.note}</p>}
                  {(i.photos.length > 0 || !!i.resolution?.photos?.length) && (
                    <div className="mt-2 grid grid-cols-2 gap-3" data-testid="before-after">
                      <div>
                        <p className="mb-1 text-[11px] font-semibold text-danger-ink">BEFORE (damage)</p>
                        <div className="flex flex-wrap gap-1">
                          {i.photos.slice(0, 3).map((p, n) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={n} src={p} alt={`${i.item} damage photo`} className="h-20 w-28 rounded object-cover" />
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="mb-1 text-[11px] font-semibold text-ok-ink">AFTER (repair)</p>
                        <div className="flex flex-wrap gap-1">
                          {(i.resolution?.photos ?? []).slice(0, 3).map((p, n) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={n} src={p} alt={`${i.item} repair photo`} className="h-20 w-28 rounded object-cover" />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      {log && (
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-navy/35 p-4 sm:p-8" role="dialog" aria-label="Change log">
          <div className="mx-auto max-w-2xl rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-6 py-5">
              <div>
                <h2 className="text-lg font-semibold text-navy">Change log</h2>
                <p className="text-sm text-muted">{trailer.unit}</p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setLog(false)}><X size={20} /></button>
            </div>
            <ul className="max-h-[60vh] divide-y overflow-y-auto px-6">
              {logEvents.map((a) => (
                <li key={a.id} className="py-3 text-sm">
                  <p className="font-semibold">{a.action}</p>
                  <p className="text-secondary">{a.detail}</p>
                  <p className="text-xs text-muted">{a.userName} · {new Date(a.timestamp).toLocaleString("en-US")}</p>
                </li>
              ))}
              {!logEvents.length && <li className="py-8 text-center text-sm text-muted">No changes recorded for this trailer yet</li>}
            </ul>
            <div className="flex justify-end border-t px-6 py-4">
              <button type="button" onClick={() => setLog(false)} className="rounded-lg border px-4 py-2 text-sm">Close</button>
            </div>
          </div>
        </div>
      )}
      {fixing && <FixDamageDialog trailerId={trailer.id} onClose={() => setFixing(false)} onChanged={() => setTrailer(data.trailers().find((x) => x.id === trailer.id) ?? trailer)} />}
      <Lightbox
        src={currentPhoto?.src ?? null}
        label={currentPhoto?.label}
        onClose={() => setZoom(null)}
        navigation={zoom && photos.length > 1 ? {
          index: zoom.index,
          count: photos.length,
          move: (step) => setZoom((prev) => prev && ({
            ...prev,
            index: (prev.index + step + photos.length) % photos.length,
          })),
        } : undefined}
      />
      {section && canEdit && <TrailerSectionDialog trailer={trailer} section={section} onSave={saveSection} onClose={() => setSection(null)} />}
      <ConfirmDialog open={remove} title={`Delete ${trailer.unit}?`} detail="This removes the trailer from demo data. Handoff history is kept." onCancel={() => setRemove(false)} onConfirm={deleteTrailer} />
    </>
  );
}
