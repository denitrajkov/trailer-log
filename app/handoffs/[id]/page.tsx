"use client";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { HandoffComparison } from "@/components/handoff-comparison";
import { useParams, useRouter } from "next/navigation";
import { data } from "@/lib/data/storage";
import type { Handoff } from "@/lib/data/types";
import { audit, toast } from "@/lib/data/actions";
import { getSettings, treadClasses, treadLevel } from "@/lib/data/settings";
import { canManage, getSession } from "@/lib/data/session";
import { checklistIssues, findMatchingCheckout, groupPhotos } from "@/lib/compare";
import { downloadHandoffPdf } from "@/lib/pdf";
import { createDamageFromHandoff } from "@/lib/damage";
import { Lightbox } from "@/components/lightbox";
import { ArrowLeft, Download, Printer, Camera, CheckCircle2, TriangleAlert } from "lucide-react";

export default function HandoffDetailPage() {
  return (
    <Shell>
      <HandoffDetailPageBody />
    </Shell>
  );
}

/** Rendered only once the shell has mounted (reads the URL param and localStorage). */
function HandoffDetailPageBody() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [handoff, setHandoff] = useState<Handoff | null>(() => data.handoffs().find((h) => h.id === id) || null);
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const settings = getSettings();
  if (!handoff)
    return (
      <>
        <div className="rounded-xl border bg-white p-12 text-center">
          <p className="font-semibold">Handoff not found</p>
          <button onClick={() => router.push("/reports")} className="mt-4 text-sm text-[#557087]">
            Back to Reports
          </button>
        </div>
      </>
    );
  const trailer = data.trailers().find((t) => t.id === handoff.trailerId);
  const driver = data.drivers().find((d) => d.id === handoff.driverId);
  const issues = checklistIssues(handoff.checklist).length;
  const groups = groupPhotos(handoff.photos);
  const previous = handoff.type === "Check-in" ? findMatchingCheckout(data.handoffs(), handoff.trailerId, handoff.date, handoff.id) : undefined;
  const canReport = canManage(getSession().role) || handoff.createdBy === getSession().name;

  const download = () => {
    downloadHandoffPdf({ handoff, trailer, driverName: driver?.name || handoff.driverId, companyName: settings.companyName, previous });
    audit("PDF report downloaded", `${handoff.id} · ${trailer?.unit ?? handoff.trailerId}`, `/handoffs/${handoff.id}`);
  };
  const makeDamage = () => {
    const r = createDamageFromHandoff(handoff);
    if (!r) return;
    setHandoff({ ...handoff, damageReportId: r.id });
    toast(`Damage report ${r.id} created`);
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <button onClick={() => router.back()} className="flex items-center gap-2 text-sm text-[#6e7d87]">
          <ArrowLeft size={16} />
          Back
        </button>
        <div className="flex flex-wrap gap-2">
          {handoff.type === "Check-in" && canReport && (
            handoff.damageReportId ? (
              <button onClick={() => router.push("/damages")} className="rounded-lg border bg-white px-3 py-2 text-sm">
                {handoff.damageReportId} · open damage report
              </button>
            ) : (
              <button onClick={makeDamage} className="flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm text-red-700">
                <TriangleAlert size={15} />
                Create damage report
              </button>
            )
          )}
          <button onClick={() => window.print()} className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
            <Printer size={15} />
            Print
          </button>
          <button onClick={download} className="flex items-center gap-2 rounded-lg bg-[#10243e] px-4 py-2 text-sm font-semibold text-white">
            <Download size={15} />
            Download PDF
          </button>
        </div>
      </div>
      <div className="rounded-xl border bg-white p-5 sm:p-7 print:border-0">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#87949d]">HANDOFF · {handoff.id}</p>
            <h1 className="mt-1 text-[28px] font-semibold text-[#10243e]">{handoff.type} report</h1>
            <p className="mt-1 text-sm text-[#87949d]">{new Date(handoff.date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${handoff.status === "Completed" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{handoff.status}</span>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button onClick={() => router.push(`/trailers/${handoff.trailerId}`)} className="rounded-lg bg-[#f7f9fa] p-4 text-left">
            <p className="text-xs text-[#87949d]">Trailer</p>
            <p className="mt-1 font-semibold">{trailer?.unit || handoff.trailerId}</p>
          </button>
          <div className="rounded-lg bg-[#f7f9fa] p-4">
            <p className="text-xs text-[#87949d]">Driver</p>
            <p className="mt-1 font-semibold">{driver?.name || handoff.driverId}</p>
          </div>
          <div className="rounded-lg bg-[#f7f9fa] p-4">
            <p className="text-xs text-[#87949d]">Odometer / hub</p>
            <p className="mt-1 font-semibold">{handoff.odometer?.toLocaleString() || "—"}</p>
          </div>
          <div className="rounded-lg bg-[#f7f9fa] p-4">
            <p className="text-xs text-[#87949d]">Recorded by</p>
            <p className="mt-1 font-semibold">{handoff.createdBy || "—"}</p>
          </div>
        </div>
        {handoff.destination && (
          <p className="mt-4 rounded-lg border px-4 py-3 text-sm">
            <b>Destination:</b> {handoff.destination}
          </p>
        )}
        <section className="mt-7">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Inspection checklist</h2>
            <span className={`text-xs font-semibold ${issues ? "text-red-600" : "text-green-700"}`}>
              {issues} issue{issues === 1 ? "" : "s"}
            </span>
          </div>
          <div className="mt-3 overflow-hidden rounded-lg border">
            {Object.entries(handoff.checklist || {}).map(([item, v]) => (
              <div key={item} className={`grid gap-2 border-b px-4 py-3 last:border-0 sm:grid-cols-[180px_90px_1fr] ${v.ok ? "" : "bg-red-50/60"}`}>
                <span className="font-medium">{item}</span>
                <span className={`flex items-center gap-1 text-xs font-semibold ${v.ok ? "text-green-700" : "text-red-700"}`}>
                  {v.ok ? (
                    <>
                      <CheckCircle2 size={14} /> OK
                    </>
                  ) : (
                    <>
                      <TriangleAlert size={14} /> ISSUE
                    </>
                  )}
                </span>
                <span className="text-sm text-[#74828b]">{v.note || "No note"}</span>
              </div>
            ))}
            {!Object.keys(handoff.checklist || {}).length && <p className="p-5 text-sm text-[#87949d]">No checklist items recorded</p>}
          </div>
        </section>
        <section className="mt-7">
          <h2 className="font-semibold">Tire readings</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {handoff.tires?.length ? (
              handoff.tires.map((t) => (
                <div key={t.position} className={`rounded-lg border p-3 text-center ${treadClasses[treadLevel(t.tread, settings)]}`}>
                  <p className="text-[10px] font-semibold">{t.position}</p>
                  <p className="mt-2 text-xl font-bold">{t.tread}</p>
                  <p className="text-[9px]">/32 in</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-[#87949d]">No tire readings recorded</p>
            )}
          </div>
        </section>
        <section className="mt-7">
          <h2 className="font-semibold">Photos</h2>
          {Object.keys(groups).length ? (
            <div className="mt-3 space-y-5">
              {Object.entries(groups).map(([angle, photos]) => (
                <div key={angle}>
                  <p className="mb-2 text-sm font-semibold">{angle}</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {photos.map((src, i) => (
                      <button key={i} onClick={() => setZoom({ src, label: angle })} aria-label={`Enlarge ${angle} photo`} className="overflow-hidden rounded-lg border">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={`${angle} photo`} className="h-36 w-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 grid h-36 place-items-center rounded-lg border border-dashed bg-[#fafbfc] text-[#87949d]">
              <div className="text-center">
                <Camera className="mx-auto" />
                <p className="mt-2 text-sm">No photos recorded</p>
              </div>
            </div>
          )}
        </section>
        {!!handoff.damageTags?.length && (
          <section className="mt-7">
            <h2 className="font-semibold">Damage tags</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {handoff.damageTags.map((tag, i) => (
                <span key={i} className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                  {tag}
                </span>
              ))}
            </div>
          </section>
        )}
        <section className="mt-7">
          <h2 className="font-semibold">Driver signature</h2>
          {handoff.signature ? (
            <div className="mt-3 w-full max-w-md rounded-lg border p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={handoff.signature} alt="Driver signature" className="h-32 w-full object-contain" />
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#87949d]">No signature recorded</p>
          )}
        </section>
        {handoff.type === "Check-in" && (
          <section className="mt-7">
            <h2 className="font-semibold">Check-in comparison</h2>
            <HandoffComparison current={handoff} previous={previous} />
          </section>
        )}
      </div>
      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />
    </>
  );
}
