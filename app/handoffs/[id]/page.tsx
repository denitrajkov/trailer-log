"use client";
import { useState } from "react";
import { Shell } from "@/components/shell";
import { HandoffComparison } from "@/components/handoff-comparison";
import { Lightbox } from "@/components/lightbox";
import { GeoMap } from "@/components/geo-map";
import { VideoPlayer } from "@/components/video-player";
import { TrailerDiagram } from "@/components/trailer-diagram";
import { ChargesSummary } from "@/components/charges-summary";
import { useParams, useRouter } from "next/navigation";
import { data, write } from "@/lib/data/storage";
import type { ChargeLine, Handoff, Review } from "@/lib/data/types";
import { ReviewPanel, ReviewResult } from "@/components/review-panel";
import { canReview, decisionClass, decisionLabel, reviewStatusClass, reviewSummary } from "@/lib/review";
import { audit, toast } from "@/lib/data/actions";
import { brakeLevel, getSettings, treadClasses, treadLevel } from "@/lib/data/settings";
import { canManage, getSession } from "@/lib/data/session";
import { newId } from "@/lib/data/ids";
import { checklistIssues, findMatchingStartInspection, groupPhotos, replacementText } from "@/lib/compare";
import { downloadHandoffPdf, downloadInvoicePdf } from "@/lib/pdf";
import { downloadMediaZip } from "@/lib/zip";
import { fmtDay, issueLine, issueStatusClass, markIssuesInMaintenance } from "@/lib/issues";
import { sumCharges } from "@/lib/charges";
import { fmtDateTime, fmtDuration, money } from "@/lib/format";
import { lpLabel } from "@/lib/states";
import { FEATURES } from "@/lib/features";
import { SectionTitle } from "@/components/section-title";
import { Info, Building2, Receipt, Gauge, ClipboardCheck, ArrowLeftRight, Video, ArrowLeft, Download, Printer, Camera, CheckCircle2, TriangleAlert, Share2, PenLine, MessageSquare, History, FileText, FileArchive, X } from "lucide-react";

export default function HandoffDetailPage() {
  return (
    <Shell>
      <HandoffDetailPageBody />
    </Shell>
  );
}

type Panel = "comments" | "activity" | null;
type Edit = { line: ChargeLine; mode: "adjust" | "waive" } | { add: true } | null;

/** Rendered only once the shell has mounted (reads the URL param and localStorage). */
function HandoffDetailPageBody() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [handoff, setHandoff] = useState<Handoff | null>(() => data.handoffs().find((h) => h.id === id) || null);
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [esignOpen, setEsignOpen] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [comment, setComment] = useState("");
  const [zipping, setZipping] = useState(false);
  const settings = getSettings();
  const session = getSession();
  const manager = canManage(session.role);

  if (!handoff)
    return (
      <div className="rounded-xl border bg-white p-12 text-center">
        <p className="font-semibold">Handoff not found</p>
        <button onClick={() => router.push("/reports")} className="mt-4 text-sm text-link">
          Back to Reports
        </button>
      </div>
    );

  const trailer = data.trailers().find((t) => t.id === handoff.trailerId);
  const driver = data.drivers().find((d) => d.id === handoff.driverId);
  const customer = data.customers().find((c) => c.id === handoff.rental?.customerId);
  const href = `/handoffs/${handoff.id}`;
  const issues = checklistIssues(handoff.checklist).length;
  const groups = groupPhotos(handoff.photos);
  const photoCount = Object.values(groups).flat().length;
  const gauges = (handoff.tires ?? []).filter((t) => t.gauge);
  // the check-out this check-in closed (linkedId); fall back to the latest earlier one
  const previous =
    handoff.type === "Check-in"
      ? (data.handoffs().find((h) => h.id === handoff.linkedId) ??
        findMatchingStartInspection(data.handoffs(), handoff.trailerId, handoff.date, handoff.id) ??
        findMatchingStartInspection(data.handoffs(), handoff.trailerId, undefined, handoff.id))
      : undefined;
  const checkout = handoff.type === "Check-in" ? previous : handoff;
  const handoffIssues = data.issues().filter((i) => i.handoffId === handoff.id);
  const comments = handoff.comments ?? [];
  const activity = [
    ...data.audit().filter((e) => e.href === href),
    { id: "created", userName: handoff.createdBy ?? "—", action: `${handoff.type} created`, detail: `${trailer?.unit ?? handoff.trailerId} · ${fmtDuration(handoff.durationSec)}`, timestamp: fmtDateTime(handoff.date) },
  ];
  const signLink = typeof window !== "undefined" && handoff.esign ? `${window.location.origin}/sign/${handoff.id}?t=${handoff.esign.token}` : "";

  const save = (next: Handoff) => {
    if (!write("handoffs", data.handoffs().map((h) => (h.id === next.id ? next : h)))) return false;
    setHandoff(next);
    return true;
  };
  const download = () => {
    downloadHandoffPdf({ handoff, trailer, driverName: driver?.name || handoff.driverId, settings, previous }).catch(() => toast("Could not create the PDF", "error"));
    audit("PDF report downloaded", `${handoff.id} · ${trailer?.unit ?? handoff.trailerId}`, href);
  };
  const invoice = () => {
    downloadInvoicePdf({ handoff, trailer, customer, settings, checkout }).catch(() => toast("Could not create the PDF", "error"));
    audit("Invoice downloaded", `${handoff.id} · ${trailer?.unit ?? handoff.trailerId}`, href);
  };
  const share = async () => {
    const link = `${window.location.origin}${href}`;
    try {
      await navigator.clipboard.writeText(link);
      toast("Report link copied");
    } catch {
      toast(link, "info");
    }
  };
  const completeReview = (r: Pick<Review, "decision" | "amount" | "reason" | "note">) => {
    if (!canReview(session.role) || handoff.status !== "Pending review") return;
    const review: Review = { ...r, by: session.name, at: new Date().toISOString() };
    let charges = handoff.charges;
    if (r.decision === "driver-charge" && r.amount && charges) {
      const line: ChargeLine = { id: `review-${handoff.id}`, kind: "damage", label: `Driver damage charge (review)`, qty: 1, unit: "each", rate: r.amount, amount: r.amount, reason: r.reason };
      const lines = [...charges.lines.filter((l) => l.id !== line.id), line];
      charges = { ...charges, lines, total: sumCharges(lines) };
    }
    const next: Handoff = { ...handoff, status: "Reviewed", review, charges };
    if (!save(next)) return;
    if (r.decision === "maintenance" && trailer && trailer.status !== "In Maintenance") {
      const reason = [r.note, r.reason].filter(Boolean).join(" · ") || "Sent to maintenance after review";
      const at = new Date().toISOString();
      write(
        "trailers",
        data.trailers().map((t) =>
          t.id === trailer.id
            ? {
                ...t,
                status: "In Maintenance" as const,
                maintenance: { since: at, reason, handoffId: handoff.id, by: session.name },
                maintenanceLog: [...(t.maintenanceLog ?? []), { id: newId("mnt"), at, kind: "sent" as const, note: reason, by: session.name, handoffId: handoff.id }],
              }
            : t,
        ),
      );
      audit("Trailer sent to maintenance", `${trailer.unit} · from review of ${handoff.id}`, `/trailers/${trailer.id}`);
      markIssuesInMaintenance(handoff.id, trailer.unit);
    }
    audit("Review completed", `${handoff.id} · ${trailer?.unit ?? handoff.trailerId} · ${reviewSummary(next, money)}${r.reason ? ` — ${r.reason}` : ""}${r.note ? ` (note: ${r.note.slice(0, 80)})` : ""}`, href);
    toast(`Review completed: ${decisionLabel(r.decision)}`);
  };
  const requestEsign = () => {
    if (!handoff.esign) {
      const next = { ...handoff, esign: { token: newId("tok"), requestedAt: new Date().toISOString(), requestedBy: session.name } };
      if (!save(next)) return;
      audit("eSign requested", `${handoff.id}`, href);
    }
    setEsignOpen(true);
  };
  const addComment = () => {
    if (!comment.trim()) return;
    if (save({ ...handoff, comments: [...comments, { id: newId("cm"), author: session.name, at: new Date().toISOString(), text: comment.trim() }] })) {
      audit("Comment added", `${handoff.id}: ${comment.trim().slice(0, 60)}`, href);
      setComment("");
    }
  };
  const media = async () => {
    setZipping(true);
    const n = await downloadMediaZip(handoff).catch(() => 0);
    setZipping(false);
    if (n) {
      audit("Media downloaded", `${handoff.id} · ${n} files`, href);
      toast(`Downloaded ${n} media files`);
    } else toast("No media to download", "error");
  };

  // charges editing
  const withCharges = (lines: ChargeLine[], action: string, detail: string) => {
    if (!handoff.charges) return;
    if (save({ ...handoff, charges: { ...handoff.charges, lines, total: sumCharges(lines) } })) {
      audit(action, `${handoff.id} · ${detail}`, href);
      toast("Charges updated");
    }
  };
  const startEdit = (line: ChargeLine, mode: "adjust" | "waive" | "restore") => {
    if (mode === "restore") return withCharges(handoff.charges!.lines.map((l) => (l.id === line.id ? { ...l, waived: false } : l)), "Charge restored", line.label);
    setEdit({ line, mode });
    setEditAmount(String(line.amount));
    setEditReason("");
  };
  const applyEdit = () => {
    if (!edit || !handoff.charges) return;
    if ("add" in edit) {
      const amount = Number(editAmount);
      if (!editLabel.trim() || !Number.isFinite(amount) || amount < 0) return toast("Enter a description and an amount of 0 or more", "error");
      if (!editReason.trim()) return toast("A reason is required", "error");
      const line: ChargeLine = { id: newId("other"), kind: "other", label: editLabel.trim(), qty: 1, unit: "each", rate: amount, amount, reason: editReason.trim() };
      withCharges([...handoff.charges.lines, line], "Charge added", `${line.label} ${money(amount)} — ${line.reason}`);
    } else {
      if (!editReason.trim()) return toast("A reason is required", "error");
      const { line, mode } = edit;
      if (mode === "waive") withCharges(handoff.charges.lines.map((l) => (l.id === line.id ? { ...l, waived: true, reason: editReason.trim() } : l)), "Charge waived", `${line.label} — ${editReason.trim()}`);
      else {
        const amount = Number(editAmount);
        if (!Number.isFinite(amount) || amount < 0) return toast("Enter an amount of 0 or more", "error");
        withCharges(handoff.charges.lines.map((l) => (l.id === line.id ? { ...l, amount, adjustedFrom: l.adjustedFrom ?? l.amount, reason: editReason.trim() } : l)), "Charge adjusted", `${line.label} ${money(line.amount)} → ${money(amount)} — ${editReason.trim()}`);
      }
    }
    setEdit(null);
    setEditLabel("");
  };
  const card = "rounded-xl border bg-white p-6";
  const kv = (k: string, v: React.ReactNode) => (
    <div key={k}>
      <p className="label">{k}</p>
      <div className="mt-1 break-words text-sm font-semibold text-ink">{v}</div>
    </div>
  );
  const barBtn = "flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm hover:bg-accent-soft";

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <button onClick={() => router.back()} className="flex items-center gap-2 text-sm text-muted">
          <ArrowLeft size={16} />
          Back
        </button>
        <div className="flex flex-wrap gap-2">
          <button onClick={share} className={barBtn}><Share2 size={15} />Share</button>
          <button onClick={download} className="flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white"><Download size={15} />Download PDF</button>
          {handoff.type === "Check-in" && <button onClick={invoice} className={barBtn}><FileText size={15} />Invoice</button>}
          {manager && <button onClick={requestEsign} className={barBtn}><PenLine size={15} />eSign{handoff.esign && !handoff.esign.signedAt ? " (pending)" : handoff.esign?.signedAt ? " (signed)" : ""}</button>}
          <button onClick={() => setPanel(panel === "comments" ? null : "comments")} className={`${barBtn} ${panel === "comments" ? "border-navy" : ""}`}><MessageSquare size={15} />Comments ({comments.length})</button>
          <button onClick={() => setPanel(panel === "activity" ? null : "activity")} className={`${barBtn} ${panel === "activity" ? "border-navy" : ""}`}><History size={15} />Activity log</button>
          <button onClick={() => window.print()} className={barBtn}><Printer size={15} />Print</button>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted">INSPECTION · {handoff.id}</p>
          <h1 className="mt-1 text-[28px] font-bold text-navy">{handoff.type} report · {trailer?.unit ?? handoff.trailerId}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${handoff.state === "Open" ? "bg-info-soft text-info-ink" : "bg-tint text-secondary"}`}>{handoff.state ?? "—"}</span>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${handoff.damageReported ? "bg-danger-soft text-danger-ink" : "bg-ok-soft text-ok-ink"}`}>{handoff.damageReported ? "Damage Reported" : "No Damage"}</span>
          <span data-testid="review-status" className={`rounded-full px-3 py-1 text-xs font-semibold ${reviewStatusClass[handoff.status]}`}>{handoff.status}</span>
          {handoff.review && (
            <span data-testid="decision-badge" className={`rounded-full px-3 py-1 text-xs font-semibold ${decisionClass[handoff.review.decision]}`}>
              {decisionLabel(handoff.review.decision)}
              {handoff.review.decision === "driver-charge" && handoff.review.amount !== undefined ? ` · ${money(handoff.review.amount)}` : ""}
            </span>
          )}
        </div>
      </div>

      {handoff.type === "Check-in" && handoff.status === "Pending review" && canReview(session.role) && <ReviewPanel handoff={handoff} previous={previous} onComplete={completeReview} />}
      {handoff.type === "Check-in" && handoff.status === "Pending review" && !canReview(session.role) && (
        <p className="mb-6 rounded-lg border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn-ink print:hidden">This check-in is waiting for a review by an admin or dispatcher.</p>
      )}
      {handoff.review && <ReviewResult review={handoff.review} />}

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <div className="min-w-0 space-y-6">
          <section className={card}>
            <SectionTitle icon={Info} tone="info">General info</SectionTitle>
            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {kv("Department", handoff.department ?? "—")}
              {kv("Type · status", `${handoff.type === "Check-out" ? "Check-out" : "Check-in"} · ${handoff.state ?? "—"}`)}
              {kv("Location", handoff.location ?? "—")}
              {kv("User", handoff.createdBy ?? "—")}
              {kv("Created at", fmtDateTime(handoff.date))}
              {kv("Duration", fmtDuration(handoff.durationSec))}
              {kv("Damage", handoff.damageReported ? "Damage Reported" : "No Damage")}
              {kv("Trailer", <button onClick={() => router.push(`/trailers/${handoff.trailerId}`)} className="underline">{trailer?.unit ?? handoff.trailerId}</button>)}
              {kv("Driver", driver?.name || handoff.driverId)}
              {kv("Linked", handoff.linkedId ? <button onClick={() => router.push(`/handoffs/${handoff.linkedId}`)} className="underline">{handoff.linkedId}</button> : "—")}
            </div>
            <div className="mt-6">
              <p className="text-xs text-muted">Geographic location</p>
              {handoff.geo ? (
                <>
                  <p className="mb-2 mt-1 text-sm font-semibold">{handoff.geo.lat.toFixed(5)}, {handoff.geo.lng.toFixed(5)}{handoff.geo.accuracy ? ` (±${Math.round(handoff.geo.accuracy)} m)` : ""}</p>
                  <GeoMap lat={handoff.geo.lat} lng={handoff.geo.lng} />
                </>
              ) : (
                <p className="mt-1 text-sm font-semibold text-muted">Location unavailable</p>
              )}
            </div>
          </section>

          {handoff.rental && (
            <section className={card}>
              <SectionTitle icon={Building2} tone="navy">Rental</SectionTitle>
              <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {kv("Date of rent", handoff.rental.dateOfRent)}
                {kv("Customer", handoff.rental.customerName)}
                {kv("Driver name", handoff.rental.driverName)}
                {kv("Driver truck #", handoff.rental.driverTruck || "—")}
                {kv("Unit #", handoff.rental.unit)}
                {kv("VIN", <span className="font-mono text-[13px]">{handoff.rental.vin}</span>)}
                {kv("Year", handoff.rental.year)}
                {kv("Make", handoff.rental.make)}
                {kv("LP #", lpLabel(handoff.rental.plate, handoff.rental.plateState))}
                {kv("Weekly rent", money(handoff.rental.weeklyRent))}
                {FEATURES.wearCharges && kv("Per 1/32 tire wear", money(handoff.rental.tireRate))}
                {FEATURES.wearCharges && kv("Per 1/8 brake wear", money(handoff.rental.brakeRate))}
              </div>
            </section>
          )}

          {handoff.type === "Check-in" && (
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionTitle icon={Receipt} tone="warn">Charges summary</SectionTitle>
                {manager && handoff.charges && (
                  <div className="flex gap-2 text-sm print:hidden">
                    <button onClick={() => { setEdit({ add: true }); setEditAmount(""); setEditReason(""); setEditLabel(""); }} className="rounded-lg border px-3 py-1.5">Add line</button>
                  </div>
                )}
              </div>
              {handoff.charges ? (
                <div className="mt-3">
                  <ChargesSummary charges={handoff.charges} onEdit={manager ? startEdit : undefined} />
                  {!manager && <p className="mt-2 text-xs text-muted">Only dispatchers and admins can adjust or waive charges.</p>}
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted">No charges were calculated because no open rental check-out was found.</p>
              )}
            </section>
          )}

          <section className={card}>
            <SectionTitle icon={Gauge} tone="ok">Tires & brakes</SectionTitle>
            <div className="mt-3">
              <TrailerDiagram tires={handoff.tires ?? []} brakes={handoff.brakes} settings={settings} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(handoff.tires ?? []).map((t) => (
                <div key={t.position} className={`rounded-lg border p-3 text-center ${t.replaced ? "border-rep-line bg-rep-soft text-rep-ink" : treadClasses[treadLevel(t.tread, settings)]}`}>
                  <p className="text-[10px] font-semibold">{t.position} · {t.brand}</p>
                  {t.replaced && <span className="mt-0.5 inline-block rounded-full bg-rep-soft px-2 py-0.5 text-[9px] font-bold uppercase text-rep-ink">Replaced</span>}
                  {t.replaced && t.replacedFrom && <p className="mt-1 text-[10px] leading-tight">{replacementText(t.replacedFrom, t)}</p>}
                  <p className="mt-1 text-xl font-bold">{t.tread}<span className="text-[10px] font-normal">/32</span></p>
                  {t.gauge && (
                    <button onClick={() => setZoom({ src: t.gauge!, label: `${t.position} gauge photo · ${t.tread}/32` })} aria-label={`${t.position} gauge photo`} className="mt-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.gauge} alt={`${t.position} gauge`} className="mx-auto h-10 w-14 rounded object-cover" />
                    </button>
                  )}
                </div>
              ))}
              {!handoff.tires?.length && <p className="text-sm text-muted">No tire readings recorded</p>}
            </div>
            {!!handoff.brakes?.length && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {handoff.brakes.map((b) => (
                  <div key={b.position} className={`rounded-lg border p-3 text-center ${b.replaced ? "border-rep-line bg-rep-soft text-rep-ink" : treadClasses[brakeLevel(b.lining, settings)]}`}>
                    <p className="text-[10px] font-semibold">Brake {b.position}</p>
                    {b.replaced && <span className="mt-0.5 inline-block rounded-full bg-rep-soft px-2 py-0.5 text-[9px] font-bold uppercase text-rep-ink">Replaced</span>}
                    <p className="mt-1 text-xl font-bold">{b.lining}<span className="text-[10px] font-normal">/8</span></p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={card}>
            <div className="flex items-center justify-between">
              <SectionTitle icon={ClipboardCheck} tone="navy">Checklist</SectionTitle>
              <span className={`text-xs font-semibold ${issues ? "text-danger-ink" : "text-ok-ink"}`}>{handoff.type === "Check-out" && handoff.knownIssues?.length ? `${handoff.knownIssues.length} known · ` : ""}{issues} new issue{issues === 1 ? "" : "s"}</span>
            </div>
            <div className="mt-3 overflow-hidden rounded-lg border">
              {Object.entries(handoff.checklist || {}).map(([item, v]) => (
                <div key={item} className={`grid gap-2 border-b px-4 py-3 last:border-0 sm:grid-cols-[170px_190px_1fr] ${v.ok ? "" : v.known ? "bg-warn-soft/60" : "bg-danger-soft/60"}`}>
                  <span className="font-medium">{item}</span>
                  <span className={`flex items-center gap-1 text-sm font-semibold ${v.ok ? "text-ok-ink" : v.known ? "text-warn-ink" : "text-danger-ink"}`}>
                    {v.ok ? <CheckCircle2 size={14} /> : <TriangleAlert size={14} />}
                    {v.value ?? (v.ok ? "OK" : "Issue")}
                  </span>
                  <span className="text-sm text-muted">{v.note || "No note"}</span>
                </div>
              ))}
              {!Object.keys(handoff.checklist || {}).length && <p className="p-6 text-sm text-muted">No checklist items recorded</p>}
            </div>
            {!!handoff.damageTags?.length && (
              <div className="mt-4 flex flex-wrap gap-2">
                {handoff.damageTags.map((tag, i) => (
                  <span key={i} className="rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-danger-ink">{tag}</span>
                ))}
              </div>
            )}
          </section>

          {handoff.type === "Check-out" && !!handoff.knownIssues?.length && (
            <section className={`${card} border-danger-line`} data-testid="known-issues">
              <SectionTitle icon={TriangleAlert} tone="danger">Known issues at release</SectionTitle>
              <p className="mt-1 text-xs text-muted">Open when the trailer left the yard{handoff.issueAck ? "; acknowledged by the driver" : ""}. The driver is not charged for these.</p>
              <ul className="mt-3 space-y-2">
                {handoff.knownIssues.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-soft/60 px-3 py-2 text-sm">
                    <span>{issueLine(k)}</span>
                    <button onClick={() => router.push(`/damages/${k.id}`)} className="text-xs font-semibold text-link underline">{k.id}</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!handoffIssues.length && (
            <section className={`${card} border-danger-line`} data-testid="new-issues">
              <SectionTitle icon={TriangleAlert} tone="danger">New issues found</SectionTitle>
              <ul className="mt-3 space-y-2">
                {handoffIssues.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-danger-soft/60 px-3 py-2 text-sm">
                    <span><b>{i.item}</b> – {i.note} <span className="text-xs text-muted">(reported {fmtDay(i.reportedAt)})</span></span>
                    <span className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${issueStatusClass[i.status]}`}>{i.status}</span>
                      <button onClick={() => router.push(`/damages/${i.id}`)} className="text-xs font-semibold text-link underline">{i.id}</button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}


          <section className={card}>
            <SectionTitle icon={PenLine} tone="rep">Agreement & signatures</SectionTitle>
            <p className="mt-3 rounded-lg bg-panel p-3 text-xs leading-5">{handoff.agreementText ?? settings.agreementText}</p>
            <p className="mt-2 text-sm">Agreed: <b>{handoff.agreed ? "Yes" : "No"}</b></p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["Driver signature", handoff.signature],
                  ["Staff signature", handoff.staffSignature],
                ] as const
              ).map(([label, src]) => (
                <div key={label} className="rounded-lg border p-3">
                  <p className="text-xs text-muted">{label}</p>
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt={label} className="mt-1 h-24 w-full object-contain" />
                  ) : (
                    <p className="mt-3 text-sm text-muted">{label === "Driver signature" && handoff.esign && !handoff.esign.signedAt ? "Pending eSign" : "Not signed"}</p>
                  )}
                </div>
              ))}
            </div>
            {handoff.esign && (
              <p className="mt-3 text-xs text-muted">
                eSign requested by {handoff.esign.requestedBy} on {fmtDateTime(handoff.esign.requestedAt)} · {handoff.esign.signedAt ? `signed ${fmtDateTime(handoff.esign.signedAt)}` : "waiting for the driver"}
              </p>
            )}
          </section>

          {handoff.type === "Check-in" && (
            <section className={card}>
              <SectionTitle icon={ArrowLeftRight} tone="info">Check-in comparison</SectionTitle>
              <HandoffComparison current={handoff} previous={previous} />
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          {panel === "comments" && (
            <section className={card} aria-label="Comments">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-navy">Comments ({comments.length})</h2>
                <button aria-label="Close comments" onClick={() => setPanel(null)}><X size={16} /></button>
              </div>
              <div className="mt-3 space-y-3">
                {comments.map((c) => (
                  <div key={c.id} className="rounded-lg bg-panel p-3">
                    <p className="text-xs text-muted"><b className="text-ink">{c.author}</b> · {fmtDateTime(c.at)}</p>
                    <p className="mt-1 text-sm">{c.text}</p>
                  </div>
                ))}
                {!comments.length && <p className="text-sm text-muted">No comments yet.</p>}
              </div>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment…" aria-label="New comment" className="mt-3 min-h-20 w-full rounded-lg border p-3 text-sm" />
              <button onClick={addComment} className="mt-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Add comment</button>
            </section>
          )}
          {panel === "activity" && (
            <section className={card} aria-label="Activity log">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-navy">Activity log</h2>
                <button aria-label="Close activity log" onClick={() => setPanel(null)}><X size={16} /></button>
              </div>
              <div className="mt-3 space-y-2">
                {activity.map((e) => (
                  <div key={e.id} className="border-b pb-2 text-sm last:border-0">
                    <p className="font-semibold">{e.action}</p>
                    <p className="text-xs text-muted">{e.userName} · {e.timestamp}</p>
                    <p className="text-xs text-muted">{e.detail}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className={card} id="photos-section">
            <div className="flex items-center justify-between">
              <SectionTitle icon={Camera} tone="info">Media ({photoCount + gauges.length})</SectionTitle>
              <button onClick={media} disabled={zipping || (!photoCount && !gauges.length && !handoff.videos?.length)} className="flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40 print:hidden">
                <FileArchive size={14} />
                {zipping ? "Preparing…" : "Download media (ZIP)"}
              </button>
            </div>
            {photoCount ? (
              <div className="mt-3 space-y-4">
                {Object.entries(groups).map(([angle, srcs]) => (
                  <div key={angle}>
                    <p className="mb-1 text-xs font-semibold text-muted">{angle}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {srcs.map((src, i) => (
                        <button key={i} onClick={() => setZoom({ src, label: angle })} aria-label={`Enlarge ${angle} photo`} className="overflow-hidden rounded-lg border">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt={`${angle} photo`} className="h-24 w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 grid h-28 place-items-center rounded-lg border border-dashed bg-panel text-muted">
                <div className="text-center">
                  <Camera className="mx-auto" />
                  <p className="mt-2 text-sm">No photos recorded</p>
                </div>
              </div>
            )}
            {!!gauges.length && (
              <div className="mt-4">
                <p className="mb-1 text-xs font-semibold text-muted">Tire gauge photos</p>
                <div className="grid grid-cols-3 gap-2">
                  {gauges.map((t) => (
                    <button key={t.position} onClick={() => setZoom({ src: t.gauge!, label: `${t.position} gauge · ${t.tread}/32` })} className="relative overflow-hidden rounded-lg border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.gauge} alt={`${t.position} gauge`} className="h-20 w-full object-cover" />
                      <span className="absolute bottom-0 left-0 bg-white/90 px-1.5 text-[10px] font-semibold">{t.position} · {t.tread}/32</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className={card}>
            <SectionTitle icon={Video} tone="rep">Videos ({handoff.videos?.length ?? 0})</SectionTitle>
            {handoff.videos?.length ? (
              <div className="mt-3 space-y-3">
                {handoff.videos.map((v, i) => (
                  <VideoPlayer key={v} srcRef={v} label={`Walk-around video ${i + 1}`} />
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">No videos recorded.</p>
            )}
          </section>
        </div>
      </div>

      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />

      {esignOpen && handoff.esign && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-navy/30 p-4 print:hidden">
          <div role="dialog" aria-label="eSign link" className="w-full max-w-lg rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">eSign link for the driver</h2>
            <p className="mt-1 text-sm text-muted">Send this link to the driver. It opens a mobile page where they review the report and sign. In this demo the link works in this browser.</p>
            <input readOnly value={signLink} aria-label="Signing link" className="mt-4 h-11 w-full rounded-lg border bg-panel px-3 text-xs" />
            <p className="mt-2 text-xs text-muted">Status: {handoff.esign.signedAt ? `signed ${fmtDateTime(handoff.esign.signedAt)}` : "waiting for the driver"}</p>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setEsignOpen(false)} className="rounded-lg border px-4 py-2 text-sm">Close</button>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(signLink);
                    toast("Signing link copied");
                  } catch {
                    toast(signLink, "info");
                  }
                }}
                className="rounded-lg border px-4 py-2 text-sm"
              >
                Copy link
              </button>
              <a href={signLink} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Open signing page</a>
            </div>
          </div>
        </div>
      )}

      {edit && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-navy/30 p-4 print:hidden">
          <div role="dialog" aria-label="Edit charge" className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{"add" in edit ? "Add charge line" : edit.mode === "waive" ? "Waive charge" : "Adjust charge"}</h2>
            {"add" in edit ? (
              <label className="mt-4 block text-sm font-medium">
                Description
                <input value={editLabel} onChange={(e) => setEditLabel(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
              </label>
            ) : (
              <p className="mt-1 text-sm text-muted">{edit.line.label}</p>
            )}
            {(("add" in edit) || edit.mode === "adjust") && (
              <label className="mt-3 block text-sm font-medium">
                Amount ($)
                <input type="number" min="0" step="0.01" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
              </label>
            )}
            <label className="mt-3 block text-sm font-medium">
              Reason (required, saved in the audit log)
              <textarea value={editReason} onChange={(e) => setEditReason(e.target.value)} className="mt-1 min-h-20 w-full rounded-lg border p-3" />
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setEdit(null)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
              <button onClick={applyEdit} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Save</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
