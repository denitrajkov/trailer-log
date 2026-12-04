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
import { lpLabel } from "@/lib/states";
import { trailerStatusClass } from "@/lib/status";
import { specLabel } from "@/lib/compare";
import { complianceEntries, fmtDate, stateClass } from "@/lib/compliance";
import { DocView } from "@/components/compliance-doc";
import { nowMs } from "@/lib/data/ids";
import { issueStatusClass, fmtDay, openMajor, openMinor, sevOf, statusLabel } from "@/lib/issues";
import { MinorBadge, SeverityPill } from "@/components/severity-pill";
import { FixDamageDialog } from "@/components/fix-damage-dialog";
import { trailerQrValue } from "@/lib/data/qr";
import { groupPhotos } from "@/lib/compare";
import { QRCodeSVG } from "qrcode.react";
import { Lightbox } from "@/components/lightbox";
import { Wrench, ArrowLeft, Pencil, Trash2, Camera, Clock, Gauge, TriangleAlert, ClipboardCheck, MoreHorizontal, PackageCheck, RefreshCw } from "lucide-react";

export default function TrailerDetail() {
  return (
    <Shell>
      <TrailerDetailBody />
    </Shell>
  );
}

/** Rendered only once the shell has mounted (reads the URL param and localStorage). */
function TrailerDetailBody() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [trailer, setTrailer] = useState<Trailer | null>(() => data.trailers().find((t) => t.id === id) || null);
  const [section, setSection] = useState<TrailerSection | null>(null);
  const [menu, setMenu] = useState(false);
  const [remove, setRemove] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [now] = useState(() => nowMs());
  const [hoverPos, setHoverPos] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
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
  const driver = data.drivers().find((d) => d.id === trailer.currentDriverId);
  const timeline = [
    ...handoffs.map((h) => ({ key: h.id, at: h.date, title: `${h.type} completed`, href: `/handoffs/${h.id}`, kind: "handoff" as const })),
    ...issues.flatMap((i) => i.history.filter((e) => e.kind === "reported" || e.kind === "repaired" || e.kind === "closed").map((e) => ({ key: `${i.id}-${e.id}`, at: e.at, title: `${i.id} · ${i.item} ${e.kind === "reported" ? `${sevOf(i).toUpperCase()} damage reported` : e.kind === "repaired" ? "fixed" : "closed"}`, detail: e.text, href: `/damages/${i.id}`, kind: (e.kind === "reported" ? "damage" : "returned") as "damage" | "returned" }))),
    ...(trailer.statusLog ?? []).map((e) => ({
      key: e.id,
      at: e.at,
      title: e.text,
      detail: e.by,
      href: e.issueId ? `/damages/${e.issueId}` : "",
      kind: e.kind === "damaged" ? ("damage" as const) : ("returned" as const),
    })),
    ...(trailer.tireEvents ?? []).map((e) => ({
      key: e.id,
      at: e.at,
      title: `Tire replaced at position ${e.position}`,
      detail: `${specLabel(e.from)} (${e.from.tread}/32) → ${specLabel(e.to)} (${e.to.tread}/32) · ${e.source === "edit" ? "edited by" : "check-in by"} ${e.by}`,
      href: e.handoffId ? `/handoffs/${e.handoffId}` : "",
      kind: "tire" as const,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const gallery = [
    ...(trailer.photos ?? []).map((src) => ({ src, label: "Trailer photo" })),
    ...(handoffs.find((h) => h.photos?.length)
      ? Object.entries(groupPhotos(handoffs.find((h) => h.photos?.length)!.photos)).flatMap(([a, srcs]) => srcs.map((src) => ({ src, label: `${a} · last handoff` })))
      : []),
  ];

  /** Saves one section: toast, the card updates at once, and ONE audit entry says exactly what changed. */
  const saveSection = (next: Trailer, changes: string[]) => {
    const key = section as TrailerSection;
    if (!changes.length) {
      setSection(null);
      return toast("No changes to save");
    }
    if (!write("trailers", data.trailers().map((x) => (x.id === next.id ? next : x)))) return;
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
      <section data-testid="compliance-card" className="mb-6 rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-navy">
            <ClipboardCheck size={18} />
            Compliance
          </h2>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {complianceEntries(trailer, settings, now).map((e) => (
            <div key={e.item.key} data-testid={`compliance-${e.item.key}`} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{e.item.label}</p>
                <span className="flex items-center gap-2">
                  <span data-state={e.state} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${stateClass[e.state]}`}>{e.text}</span>
                  {editBtn(e.item.key)}
                </span>
              </div>
              <p className="mt-2 text-sm text-secondary">
                {e.item.key === "inspection" && <>Last inspected: <b>{fmtDate(trailer.inspectionDate)}</b> · </>}
                Expires: <b>{fmtDate(e.date)}</b>
              </p>
              <div className="mt-3">
                <DocView doc={trailer[e.item.doc]} label={e.item.docLabel} />
              </div>
            </div>
          ))}
        </div>
      </section>
      {openList.length > 0 && (
        <section data-testid="open-issues" className="mb-6 rounded-xl border border-danger-line bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-bold text-danger-ink">
              <TriangleAlert size={18} />
              Open damages ({openList.length})
            </h2>
            <button onClick={() => setFixing(true)} className="rounded-lg border border-danger-line bg-white px-3 py-1.5 text-sm font-semibold text-danger-ink hover:bg-danger-soft">Fix damage</button>
          </div>
          <ul className="mt-3 space-y-2">
            {openList.map((i) => (
              <li key={i.id}>
                <button onClick={() => router.push(`/damages/${i.id}`)} className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-2.5 text-left text-sm hover:brightness-95 ${sevOf(i) === "Major" ? "bg-danger-soft" : "bg-warn-soft"}`}>
                  <span className="flex flex-wrap items-center gap-2">
                    <SeverityPill severity={sevOf(i)} />
                    <b>{i.item}</b> – {i.note} <span className="text-xs text-muted">(reported {fmtDay(i.reportedAt)})</span>
                  </span>
                  <span className="text-xs font-semibold text-link underline">{i.id}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[28px] font-bold text-navy">{trailer.unit}</h1>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${trailerStatusClass[trailer.status]}`}>{trailer.status}</span>
            <MinorBadge count={minorCount} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {trailer.make} {trailer.model} · {trailer.year}
            {driver && ` · with ${driver.name}`}
          </p>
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
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <section className="rounded-xl border bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-navy">Specifications</h2>
              {editBtn("specs")}
            </div>
            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Make", trailer.make],
                ["Model", trailer.model],
                ["Year", trailer.year],
                ["Type", trailer.type],
                ["VIN", trailer.vin],
                ["LP # (plate – state)", lpLabel(trailer.plate, trailer.plateState)],
                ["Length", `${trailer.length} ft`],
                              ].map(([k, v]) => (
                <div key={String(k)}>
                  <p className="label">{k}</p>
                  <p className={`mt-1 break-all text-sm font-semibold ${k === "VIN" ? "font-mono text-[13px]" : ""}`}>{v}</p>
                </div>
              ))}
            </div>
            <p className="mt-6 border-t pt-4 text-sm text-muted">
              <b className="text-ink">Notes:</b> {trailer.notes || "No special notes"}
            </p>
          </section>
          <section className="rounded-xl border bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-navy">Tire readings</h2>
              <Gauge size={18} className="text-muted" />
            </div>
            <div className="mt-3 grid gap-5 md:grid-cols-[35fr_65fr]">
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
          </section>
          <section className="rounded-xl border bg-white p-6">
            <h2 className="text-lg font-semibold text-navy">Photo gallery</h2>
            {gallery.length ? (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {gallery.map((p, i) => (
                  <button key={i} onClick={() => setZoom(p)} aria-label={`Enlarge ${p.label}`} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.src} alt={p.label} className="h-32 w-full rounded-lg object-cover" />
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
          {resolved.length > 0 && (
            <section className="rounded-xl border bg-white p-6" data-testid="resolved-issues">
              <h2 className="text-lg font-semibold text-navy">Damage history (fixed / closed)</h2>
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
        <aside className="space-y-6">
          <section className="rounded-xl border bg-white p-6 text-center">
            <h2 className="text-left font-semibold">Trailer QR</h2>
            <div className="mx-auto mt-4 w-fit rounded-lg border p-3">
              <QRCodeSVG value={trailerQrValue(trailer.id)} size={150} />
            </div>
            <p className="mt-3 text-sm font-semibold">{trailer.unit}</p>
            <p className="text-xs text-muted">Scan at check-out / check-in</p>
            {canEdit && (
              <button onClick={() => router.push("/qr-labels")} className="mt-3 text-sm text-link underline">
                Print labels
              </button>
            )}
          </section>
          <section className="rounded-xl border bg-white p-6">
            <h2 className="text-lg font-semibold text-navy">Timeline</h2>
            <div className="mt-4 max-h-96 space-y-2 overflow-y-auto">
              {timeline.map((e) => (
                <button key={e.key} onClick={() => e.href && router.push(e.href)} className="flex w-full gap-3 rounded-lg p-2 text-left hover:bg-accent-soft">
                  {e.kind === "damage" ? <TriangleAlert size={16} className="mt-0.5 text-danger-ink0" /> : e.kind === "returned" ? <Wrench size={16} className={`mt-0.5 ${e.kind === "returned" ? "text-ok-ink" : "text-warn-ink"}`} /> : e.kind === "tire" ? <RefreshCw size={16} className="mt-0.5 text-rep-ink" /> : <Clock size={16} className="mt-0.5 text-muted" />}
                  <div>
                    <p className="text-sm font-medium">{e.title}</p>
                    {"detail" in e && e.detail && <p className={`text-xs ${e.kind === "tire" ? "text-rep-ink" : "text-secondary"}`}>{e.detail}</p>}
                    <p className="text-xs text-muted">{new Date(e.at).toLocaleString("en-US")}</p>
                  </div>
                </button>
              ))}
              {!timeline.length && <p className="text-sm text-muted">No history yet</p>}
            </div>
          </section>
        </aside>
      </div>
      {fixing && <FixDamageDialog trailerId={trailer.id} onClose={() => setFixing(false)} onChanged={() => setTrailer(data.trailers().find((x) => x.id === trailer.id) ?? trailer)} />}
      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />
      {section && canEdit && <TrailerSectionDialog trailer={trailer} section={section} onSave={saveSection} onClose={() => setSection(null)} />}
      <ConfirmDialog open={remove} title={`Delete ${trailer.unit}?`} detail="This removes the trailer from demo data. Handoff history is kept." onCancel={() => setRemove(false)} onConfirm={deleteTrailer} />
    </>
  );
}
