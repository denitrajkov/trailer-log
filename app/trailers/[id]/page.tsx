"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { data, write } from "@/lib/data/storage";
import type { Trailer } from "@/lib/data/types";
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
import { FEATURES } from "@/lib/features";
import { trailerQrValue } from "@/lib/data/qr";
import { groupPhotos } from "@/lib/compare";
import { QRCodeSVG } from "qrcode.react";
import { Lightbox } from "@/components/lightbox";
import { ArrowLeft, Pencil, Trash2, Camera, Clock, Gauge, TriangleAlert, ClipboardCheck, PackageCheck, RefreshCw } from "lucide-react";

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
  const damages = data.damages().filter((d) => d.trailerId === trailer.id);
  const driver = data.drivers().find((d) => d.id === trailer.currentDriverId);
  const timeline = [
    ...handoffs.map((h) => ({ key: h.id, at: h.date, title: `${h.type} ${h.status === "Completed" ? "completed" : h.status === "Reviewed" ? "reviewed" : "pending review"}`, href: `/handoffs/${h.id}`, kind: "handoff" as const })),
    ...damages.map((d) => ({ key: d.id, at: new Date(d.date).toISOString(), title: `${d.id} · ${d.title}`, href: "/damages", kind: "damage" as const })),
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
          {FEATURES.damageReports && damages.length > 0 && (
            <section className="rounded-xl border bg-white p-6">
              <h2 className="flex items-center gap-2 font-semibold">
                <TriangleAlert size={16} className="text-danger-ink" />
                Damage reports
              </h2>
              <div className="mt-3 space-y-2">
                {damages.map((d) => (
                  <button key={d.id} onClick={() => router.push("/damages")} className="flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm hover:bg-accent-soft">
                    <span>
                      <b>{d.id}</b> · {d.title}
                    </span>
                    <span className="text-xs text-muted">{d.status}</span>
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
                  {e.kind === "damage" ? <TriangleAlert size={16} className="mt-0.5 text-danger-ink0" /> : e.kind === "tire" ? <RefreshCw size={16} className="mt-0.5 text-rep-ink" /> : <Clock size={16} className="mt-0.5 text-muted" />}
                  <div>
                    <p className="text-sm font-medium">{e.title}</p>
                    {"detail" in e && e.detail && <p className="text-xs text-rep-ink">{e.detail}</p>}
                    <p className="text-xs text-muted">{new Date(e.at).toLocaleString("en-US")}</p>
                  </div>
                </button>
              ))}
              {!timeline.length && <p className="text-sm text-muted">No history yet</p>}
            </div>
          </section>
        </aside>
      </div>
      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />
      {edit && <TrailerForm trailer={trailer} onClose={() => setEdit(false)} onSave={save} />}
      <ConfirmDialog open={remove} title={`Delete ${trailer.unit}?`} detail="This removes the trailer from demo data. Handoff history is kept." onCancel={() => setRemove(false)} onConfirm={deleteTrailer} />
    </>
  );
}
