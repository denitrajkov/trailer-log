"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { data, write } from "@/lib/data/storage";
import type { Trailer } from "@/lib/data/types";
import { newId, nowMs } from "@/lib/data/ids";
import { canReview } from "@/lib/review";
import { money } from "@/lib/format";
import { TrailerForm } from "@/components/trailer-form";
import { ConfirmDialog } from "@/components/confirm";
import { audit, toast } from "@/lib/data/actions";
import { canManage, getSession } from "@/lib/data/session";
import { brakeLevel, getSettings, treadClasses, treadLevel } from "@/lib/data/settings";
import { TrailerDiagram } from "@/components/trailer-diagram";
import { lpLabel } from "@/lib/states";
import { trailerStatusClass } from "@/lib/status";
import { specLabel } from "@/lib/compare";
import { withEditReplacements } from "@/lib/tires";
import { issueStatusClass, fmtDay, ALL_RESOLVED } from "@/lib/issues";
import { trailerQrValue } from "@/lib/data/qr";
import { groupPhotos } from "@/lib/compare";
import { QRCodeSVG } from "qrcode.react";
import { Lightbox } from "@/components/lightbox";
import { Wrench, ArrowLeft, Pencil, Trash2, Camera, Clock, Gauge, TriangleAlert, ClipboardCheck, PackageCheck, RefreshCw } from "lucide-react";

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
  const [edit, setEdit] = useState(false);
  const [remove, setRemove] = useState(false);
  const [returning, setReturning] = useState(false);
  const [repairNote, setRepairNote] = useState("");
  const [repairDate, setRepairDate] = useState("");
  const [repairCost, setRepairCost] = useState("");
  const [returnError, setReturnError] = useState("");
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const settings = getSettings();
  const canEdit = canManage(getSession().role);
  const canReturn = canReview(getSession().role);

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
  const openList = issues.filter((i) => i.status === "Open");
  const resolved = issues.filter((i) => i.status !== "Open").sort((a, b) => (b.resolution?.at ?? "").localeCompare(a.resolution?.at ?? ""));
  const driver = data.drivers().find((d) => d.id === trailer.currentDriverId);
  const timeline = [
    ...handoffs.map((h) => ({ key: h.id, at: h.date, title: `${h.type} ${h.status === "Completed" ? "completed" : h.status === "Reviewed" ? "reviewed" : "pending review"}`, href: `/handoffs/${h.id}`, kind: "handoff" as const })),
    ...issues.flatMap((i) => i.history.filter((e) => e.kind === "reported" || e.kind === "repaired" || e.kind === "closed").map((e) => ({ key: `${i.id}-${e.id}`, at: e.at, title: `${i.id} · ${i.item} ${e.kind === "reported" ? "issue reported" : e.kind === "repaired" ? "repaired" : "closed"}`, detail: e.text, href: `/damages/${i.id}`, kind: (e.kind === "reported" ? "damage" : "returned") as "damage" | "returned" }))),
    ...(trailer.maintenanceLog ?? []).map((e) => ({
      key: e.id,
      at: e.at,
      title: e.auto ? ALL_RESOLVED : e.kind === "returned" ? "Returned from maintenance" : "Sent to maintenance",
      detail: `${e.note}${e.cost !== undefined ? ` · cost ${money(e.cost)}` : ""} · ${e.by}`,
      href: e.handoffId ? `/handoffs/${e.handoffId}` : "",
      kind: e.kind === "returned" ? ("returned" as const) : ("maintenance" as const),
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

  // why / since when: the stay recorded by the review; older data falls back to the latest "maintenance" review
  const sentBy = handoffs.find((h) => h.review?.decision === "maintenance" && h.id === trailer.maintenance?.handoffId) ?? handoffs.find((h) => h.review?.decision === "maintenance");
  const stay =
    trailer.status === "In Maintenance"
      ? {
          since: trailer.maintenance?.since ?? sentBy?.review?.at,
          reason: trailer.maintenance?.reason ?? ([sentBy?.review?.note, sentBy?.review?.reason].filter(Boolean).join(" · ") || "Send to maintenance decision"),
          handoffId: trailer.maintenance?.handoffId ?? sentBy?.id,
        }
      : null;
  const openReturn = () => {
    setRepairNote("");
    setRepairCost("");
    setRepairDate(new Date(nowMs()).toISOString().slice(0, 10));
    setReturnError("");
    setReturning(true);
  };
  const confirmReturn = () => {
    if (!canReturn || trailer.status !== "In Maintenance") return;
    if (!repairNote.trim()) return setReturnError("Describe the repair (required).");
    if (!repairDate) return setReturnError("Pick the repair date.");
    const cost = repairCost.trim() === "" ? undefined : Number(repairCost);
    if (cost !== undefined && (!Number.isFinite(cost) || cost < 0)) return setReturnError("The cost must be 0 or more.");
    const at = new Date(`${repairDate}T12:00:00`).toISOString();
    const by = getSession().name;
    const next: Trailer = {
      ...trailer,
      status: "In Yard",
      maintenance: undefined,
      maintenanceLog: [...(trailer.maintenanceLog ?? []), { id: newId("mnt"), at, kind: "returned", note: repairNote.trim(), cost, by, handoffId: stay?.handoffId }],
    };
    if (!write("trailers", data.trailers().map((x) => (x.id === next.id ? next : x)))) return;
    setTrailer(next);
    setReturning(false);
    audit("Returned from maintenance", `${trailer.unit} · ${repairNote.trim()}${cost !== undefined ? ` · cost ${money(cost)}` : ""}`, `/trailers/${trailer.id}`);
    toast(`${trailer.unit} is back in the yard`);
  };
  const save = (t: Trailer) => {
    t = withEditReplacements(trailer ?? undefined, t, getSession().name);
    if (!write("trailers", data.trailers().map((x) => (x.id === t.id ? t : x)))) return;
    setTrailer(t);
    setEdit(false);
    audit("Trailer updated", t.unit, `/trailers/${t.id}`);
    toast(`${t.unit} updated`);
  };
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
      {openList.length > 0 && (
        <section data-testid="open-issues" className="mb-6 rounded-xl border border-danger-line bg-danger-soft p-5 text-danger-ink">
          <h2 className="flex items-center gap-2 font-bold">
            <TriangleAlert size={18} />
            Open issues ({openList.length})
          </h2>
          <ul className="mt-3 space-y-2">
            {openList.map((i) => (
              <li key={i.id}>
                <button onClick={() => router.push(`/damages/${i.id}`)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-4 py-2.5 text-left text-sm text-ink hover:bg-accent-soft">
                  <span>
                    <b>{i.item}</b> – {i.note} <span className="text-xs text-muted">(reported {fmtDay(i.reportedAt)})</span>
                  </span>
                  <span className="text-xs font-semibold text-link underline">{i.id}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {stay && (
        <div data-testid="maintenance-banner" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn-line bg-warn-soft px-5 py-4 text-warn-ink">
          <div className="flex items-start gap-3">
            <Wrench size={20} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">
                In maintenance since {stay.since ? new Date(stay.since).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "an unknown date"} — reason: {stay.reason}
              </p>
              {stay.handoffId && (
                <button onClick={() => router.push(`/handoffs/${stay.handoffId}`)} className="mt-1 text-sm font-semibold underline">
                  View the check-in review ({stay.handoffId})
                </button>
              )}
            </div>
          </div>
          {canReturn && (
            <button onClick={openReturn} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">
              Return to yard
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[28px] font-bold text-navy">{trailer.unit}</h1>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${trailerStatusClass[trailer.status]}`}>{trailer.status}</span>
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
          {canEdit && (
            <>
              <button onClick={() => setEdit(true)} className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
                <Pencil size={15} />
                Edit
              </button>
              <button onClick={() => setRemove(true)} className="flex items-center gap-2 rounded-lg border border-danger-line bg-white px-3 py-2 text-sm text-danger-ink">
                <Trash2 size={15} />
                Delete
              </button>
            </>
          )}
        </div>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <section className="rounded-xl border bg-white p-6">
            <h2 className="text-lg font-semibold text-navy">Specifications</h2>
            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Make", trailer.make],
                ["Model", trailer.model],
                ["Year", trailer.year],
                ["Type", trailer.type],
                ["VIN", trailer.vin],
                ["LP # (plate – state)", lpLabel(trailer.plate, trailer.plateState)],
                ["Length", `${trailer.length} ft`],
                ["Registration", trailer.registrationExpiry || "—"],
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
          <section className="rounded-xl border bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-navy">Tire readings</h2>
              <Gauge size={18} className="text-muted" />
            </div>
            <div className="mt-4">
              <TrailerDiagram tires={trailer.tires} brakes={trailer.brakes} settings={settings} />
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {trailer.tires.map((t) => {
                const prev = t.history.length > 1 ? t.history[t.history.length - 2] : undefined;
                return (
                  <div key={t.position} className={`rounded-lg border p-3 text-center ${treadClasses[treadLevel(t.tread, settings)]}`}>
                    <p className="text-[10px] font-semibold">{t.position}</p>
                    <p className="mt-2 text-xl font-bold">{t.tread}</p>
                    <p className="text-[9px]">/32 in</p>
                    {prev !== undefined && prev !== t.tread && <p className="mt-1 text-[10px]">{t.tread - prev > 0 ? "+" : ""}{t.tread - prev} vs prev</p>}
                  </div>
                );
              })}
            </div>
            {!!trailer.brakes?.length && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {trailer.brakes.map((b) => (
                  <div key={b.position} className={`rounded-lg border p-3 text-center ${treadClasses[brakeLevel(b.lining, settings)]}`}>
                    <p className="text-[10px] font-semibold">Brake {b.position}</p>
                    <p className="mt-1 text-xl font-bold">{b.lining}<span className="text-[10px] font-normal">/8</span></p>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-muted">
              Green ≥ {settings.greenThreshold}/32 · amber ≥ {settings.amberThreshold}/32 · red below. Brand {trailer.tires[0]?.brand}, size {trailer.tires[0]?.size}.
            </p>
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
              <h2 className="text-lg font-semibold text-navy">Resolved issues</h2>
              <div className="mt-3 space-y-2">
                {resolved.map((i) => (
                  <button key={i.id} onClick={() => router.push(`/damages/${i.id}`)} className="flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm hover:bg-accent-soft">
                    <span className="min-w-0">
                      <b>{i.item}</b> – {i.note}
                      <span className="block text-xs text-muted">{i.status} {i.resolution ? fmtDay(i.resolution.at) : ""}{i.resolution?.note ? ` · ${i.resolution.note}` : ""}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {i.resolution?.photos?.[0] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={i.resolution.photos[0]} alt={`${i.item} repair photo`} className="h-10 w-14 rounded object-cover" />
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${issueStatusClass[i.status]}`}>{i.status}</span>
                    </span>
                  </button>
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
                  {e.kind === "damage" ? <TriangleAlert size={16} className="mt-0.5 text-danger-ink0" /> : e.kind === "maintenance" || e.kind === "returned" ? <Wrench size={16} className={`mt-0.5 ${e.kind === "returned" ? "text-ok-ink" : "text-warn-ink"}`} /> : e.kind === "tire" ? <RefreshCw size={16} className="mt-0.5 text-rep-ink" /> : <Clock size={16} className="mt-0.5 text-muted" />}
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
      {returning && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-navy/30 p-4" role="dialog" aria-label="Return to yard">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">Return {trailer.unit} to yard</h2>
            <p className="mt-1 text-sm text-muted">The trailer becomes In Yard and can be checked out again.</p>
            <label className="mt-4 block text-sm font-medium">
              Repair note *
              <textarea aria-label="Repair note" value={repairNote} onChange={(e) => setRepairNote(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder="What was repaired?" />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Repair date
                <input type="date" aria-label="Repair date" value={repairDate} onChange={(e) => setRepairDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
              </label>
              <label className="block text-sm font-medium">
                Cost ($, optional)
                <input type="number" min="0" step="0.01" inputMode="decimal" aria-label="Repair cost" value={repairCost} onChange={(e) => setRepairCost(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
              </label>
            </div>
            {returnError && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-ink">{returnError}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button onClick={() => setReturning(false)} className="rounded-lg border px-4 py-2 text-sm">
                Cancel
              </button>
              <button onClick={confirmReturn} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">
                Return to yard
              </button>
            </div>
          </div>
        </div>
      )}
      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />
      {edit && <TrailerForm trailer={trailer} onClose={() => setEdit(false)} onSave={save} />}
      <ConfirmDialog open={remove} title={`Delete ${trailer.unit}?`} detail="This removes the trailer from demo data. Handoff history is kept." onCancel={() => setRemove(false)} onConfirm={deleteTrailer} />
    </>
  );
}
