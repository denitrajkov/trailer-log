"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, Camera, CheckCircle2, CircleDollarSign, History, TriangleAlert, Wrench, XCircle, X } from "lucide-react";
import { data } from "@/lib/data/storage";
import type { Issue } from "@/lib/data/types";
import { getSession } from "@/lib/data/session";
import { canReview } from "@/lib/review";
import { toast } from "@/lib/data/actions";
import { nowMs } from "@/lib/data/ids";
import { compressImage } from "@/lib/image";
import { money, fmtDateTime } from "@/lib/format";
import { WalkAroundPlayer } from "@/components/walkaround-video";
import { yardReviewDrivers, changeSeverity, daysOpen, decideCharge, fmtDay, NO_CHARGE_REASONS, resolveIssue, sevOf, stageClass, stageOf } from "@/lib/issues";
import { payerLabel } from "@/lib/agreement";
import { CanRentBadge } from "@/components/severity-pill";
import { findOpenStartInspection } from "@/lib/compare";
import { HandoffComparison } from "@/components/handoff-comparison";
import { Lightbox } from "@/components/lightbox";
import { SectionTitle } from "@/components/section-title";

export default function IssuePage() {
  return (
    <Shell>
      <IssueBody />
    </Shell>
  );
}

const kindIcon = { reported: TriangleAlert, "seen-again": TriangleAlert, released: ArrowLeftRight, severity: Wrench, decision: CheckCircle2, repaired: CheckCircle2, closed: XCircle } as const;
const kindTone = { reported: "text-danger-ink", "seen-again": "text-danger-ink", released: "text-info-ink", severity: "text-warn-ink", decision: "text-info-ink", repaired: "text-ok-ink", closed: "text-secondary" } as const;

function IssueBody() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [issue, setIssue] = useState<Issue | null>(() => data.issues().find((i) => i.id === id) ?? null);
  const [now] = useState(() => nowMs());
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);
  const [dialog, setDialog] = useState<"repair" | "close" | "decide" | null>(null);
  const [payer, setPayer] = useState<"driver" | "company" | "">("");
  const [reviewedDriverId, setReviewedDriverId] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [reasonOther, setReasonOther] = useState("");
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [cost, setCost] = useState("");
  const [uploading, setUploading] = useState(0);
  const [repairedBy, setRepairedBy] = useState("");
  const [error, setError] = useState("");
  const allowed = canReview(getSession().role);

  if (!issue)
    return (
      <div className="rounded-xl border bg-white p-12 text-center">
        <p className="font-semibold">Issue not found</p>
        <button onClick={() => router.push("/damages")} className="mt-4 text-sm text-link">Back to Damage</button>
      </div>
    );

  const trailer = data.trailers().find((t) => t.id === issue.trailerId);
  const handoffs = data.handoffs();
  const yard = issue.yardInspectionId ? data.yardInspections().find(y => y.id === issue.yardInspectionId) : undefined;
  const candidates = yard ? yardReviewDrivers(yard) : [];
  const reviewed = candidates.find(d => d.id === reviewedDriverId);
  const origin = handoffs.find((h) => h.id === issue.handoffId);
  // "before": the inspection that preceded the one the issue was found in
  const previous = origin
    ? origin.type === "Check-in"
      ? (handoffs.find((h) => h.id === origin.linkedId) ?? findOpenStartInspection(handoffs, origin.trailerId))
      : handoffs.find((h) => h.trailerId === origin.trailerId && h.date < origin.date)
    : undefined;
  const beforeAnswer = previous?.checklist?.[issue.item];
  const afterAnswer = origin?.checklist?.[issue.checklistKey ?? issue.item];
  const related = data.issues().filter(i => i.trailerId === issue.trailerId && (i.id === issue.relatedIssueId || i.relatedIssueId === issue.id));
  const remaining = data.issues().filter(i => i.trailerId === issue.trailerId && i.id !== issue.id && i.status === "Open" && sevOf(i) === "Major");
  const history = [...issue.history].sort((a, b) => a.at.localeCompare(b.at));

  const open = (kind: "repair" | "close" | "decide") => {
    setReviewedDriverId("");
    setPayer("");
    setAmount("");
    setReason("");
    setReasonOther("");
    setNote("");
    setPhotos([]);
    setCost("");
    setRepairedBy(getSession().name);
    setDate(new Date(nowMs()).toISOString().slice(0, 10));
    setError("");
    setDialog(kind);
  };
  const addPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploading(n => n + 1);
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    try {
      const done = await Promise.all(files.map((f) => compressImage(f)));
      setPhotos((p) => [...p, ...done]);
    } catch {
      toast("Could not read that image", "error");
    } finally {
      setUploading(n => n - 1);
    }
  };
  const submit = () => {
    if (!allowed) return;
    if (dialog === "decide") {
      if (issue.status === "Closed" || issue.responsibility) return;
      if (!payer) return setError("Choose Charge driver or No charge.");
      let amt: number | undefined;
      if (payer === "driver") {
        if (issue.yardInspectionId && !reviewed) return setError("Select the responsible driver after reviewing the evidence.");
        amt = Math.round(Number(amount) * 100) / 100;
        if (!(amt > 0)) return setError("Enter the charge amount ($, more than 0).");
        if (!reason.trim()) return setError("Enter the reason for the charge (required).");
      } else {
        if (!reason) return setError("Choose the reason for no charge (required).");
        if (reason === "Other" && !reasonOther.trim()) return setError("Describe the reason (required).");
      }
      const full = payer === "driver" ? reason.trim() : reason === "Other" ? `Other: ${reasonOther.trim()}` : reason;
      const next = decideCharge(issue, { payer, amount: amt, reason: full, reviewedDriverId });
      if (!next) return;
      setIssue(next);
      setDialog(null);
      toast(payer === "driver" ? `Charge of ${money(amt ?? 0)} saved to ${reviewed?.name ?? issue.driverName}` : "No charge recorded");
      return;
    }
    if (issue.status !== "Open") return;
    let res;
    if (dialog === "repair") {
      if (!note.trim()) return setError("Enter the repair note (required).");
      if (!photos.length) return setError("Add at least one repair photo (required).");
      if (!date) return setError("Pick the repair date.");
      const c = cost.trim() === "" ? undefined : Number(cost);
      if (c !== undefined && (!Number.isFinite(c) || c < 0)) return setError("The cost must be 0 or more.");
      res = resolveIssue(issue, { kind: "repaired", note: note.trim(), photos, date, cost: c, repairedBy: repairedBy.trim() || getSession().name });
    } else {
      if (!note.trim()) return setError("Enter the reason (required).");
      res = resolveIssue(issue, { kind: "closed", note: note.trim() });
    }
    if (!res) return setError("Could not save. Check storage and retry. If the incident changed, reopen it before continuing.");
    setIssue(res.issue);
    setDialog(null);
    toast(res.returned ? `${trailer?.unit} is back in the yard: damage fixed` : dialog === "repair" ? "Damage marked as fixed" : "Damage closed");
  };

  const card = "rounded-xl border bg-white p-6";
  const thumb = (src: string, label: string) => (
    <button key={src.slice(-24) + label} onClick={() => setZoom({ src, label })} aria-label={`Enlarge ${label}`} className="overflow-hidden rounded-lg border">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} className="h-28 w-full object-cover" />
    </button>
  );

  return (
    <>
      <button onClick={() => router.push("/damages")} className="mb-6 flex items-center gap-2 text-sm text-muted">
        <ArrowLeft size={16} />
        Damage
      </button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-muted">DAMAGE · {issue.id}</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 text-[28px] font-bold text-navy">
            {issue.item}
            <span data-testid="issue-status" className={`rounded-full px-3 py-1 text-xs font-semibold ${stageClass[stageOf(issue)]}`}>{stageOf(issue).toUpperCase()}</span>
            <CanRentBadge severity={sevOf(issue)} />
          </h1>
          <p className="mt-1 text-sm text-muted">
            <button onClick={() => router.push(`/trailers/${issue.trailerId}`)} className="font-semibold text-link underline">{trailer?.unit ?? issue.trailerId}</button>
            {issue.status === "Open" ? ` · open for ${daysOpen(issue, now)} day${daysOpen(issue, now) === 1 ? "" : "s"}` : ""}
          </p>
        </div>
        {allowed && issue.status !== "Closed" && (
          <div className="flex flex-wrap gap-2">
            {!issue.responsibility && <button onClick={() => open("decide")} className="flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white"><CircleDollarSign size={15} />Decide charge</button>}
            {issue.status === "Open" && <button onClick={() => open("repair")} className="flex items-center gap-2 rounded-lg bg-ok-solid px-4 py-2 text-sm font-semibold text-white"><Wrench size={15} />Fix</button>}
            {issue.status === "Open" && <button onClick={() => open("close")} className="flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-semibold"><XCircle size={15} />Close – not a damage</button>}
          </div>
        )}
      </div>
      {!allowed && issue.status !== "Closed" && <p className="mt-3 text-xs text-muted">Only admins and dispatchers can decide charges, fix or close damages.</p>}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="min-w-0 space-y-6">
          <section className={card}>
            <SectionTitle icon={TriangleAlert} tone="danger">Description</SectionTitle>
            <p className="mt-3 text-sm">{issue.note}</p>
            {related.map(i => <button key={i.id} className="mt-2 block text-left text-sm text-link underline" onClick={() => router.push("/damages/" + i.id)}>
              {i.id === issue.relatedIssueId ? "Original incident" : "Worsening reported"} · {i.id} · {i.note}
            </button>)}
            {remaining.length > 0 && <div className="mt-3 rounded-lg bg-warn-soft p-3 text-sm text-warn-ink">
              Other open safety holds
              {remaining.map(i => <button key={i.id} className="block py-1 text-left underline" onClick={() => router.push("/damages/" + i.id)}>{i.id} · {i.item}</button>)}
            </div>}
            {allowed && issue.status === "Open" && (
              <label className="mt-3 flex items-center gap-2 text-sm font-medium">
                Can rent
                <select
                  aria-label="Change can rent"
                  value={sevOf(issue)}
                  onChange={(e) => {
                    const r = changeSeverity(issue, e.target.value as "Major" | "Minor");
                    if (!r) return toast("Update failed. Check storage or reopen the incident.", "error");
                    if (r) {
                      setIssue(r.issue);
                      toast(r.status === "damaged" ? `${trailer?.unit} is now Damaged` : r.status === "returned" ? `${trailer?.unit} is back in the yard` : "Severity changed");
                    }
                  }}
                  className="h-9 rounded-lg border px-2 text-sm font-semibold"
                >
                  <option value="Major">No, must be fixed first</option>
                  <option value="Minor">Yes, it&apos;s cosmetic</option>
                </select>
              </label>
            )}
            <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  ["Reported by", issue.reportedBy],
                  ["Reported at", fmtDateTime(issue.reportedAt)],
                  ["Driver at the time", yard ? "No custody transfer" : issue.driverName],
                  ["Can rent", issue.status !== "Open" ? "Resolved" : sevOf(issue) === "Major" ? "No" : "Yes"],
                  ["Days open", issue.status === "Open" ? String(daysOpen(issue, now)) : "—"],
                  ["Charge decision", issue.responsibility ? `${payerLabel(issue.responsibility)}${issue.responsibility.reason ? ` — ${issue.responsibility.reason}` : ""}` : "Not decided yet"],
                  ["Found at", yard ? "Yard · checkout stopped" : origin ? `${issue.handoffType} ${issue.handoffId}` : issue.handoffId],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <p className="label">{k}</p>
                  <p className="mt-1 font-semibold">{k === "Found at" && origin ? <button onClick={() => router.push(`/handoffs/${origin.id}`)} className="text-link underline">{v}</button> : v}</p>
                </div>
              ))}
            </div>
            <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold"><Camera size={15} />{yard ? "Yard finding photos" : `Photos from the ${issue.handoffType.toLowerCase()} (after)`}</h3>
            {issue.photos.length ? (
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{issue.photos.map((p, n) => thumb(p, `${issue.item} original photo ${n + 1}`))}</div>
            ) : (
              <p className="mt-2 text-sm text-muted">No photos were taken for this item.</p>
            )}
          </section>

          {issue.resolution && (
            <section className={card} data-testid="resolution">
              <SectionTitle icon={issue.resolution.kind === "repaired" ? CheckCircle2 : XCircle} tone={issue.resolution.kind === "repaired" ? "ok" : "navy"}>
                {issue.resolution.kind === "repaired" ? "Fixed" : "Closed as not a damage"}
              </SectionTitle>
              <p className="mt-3 text-sm">{issue.resolution.note}</p>
              <p className="mt-2 text-xs text-muted">
                {fmtDay(issue.resolution.at)} · recorded by {issue.resolution.by}
                {issue.resolution.repairedBy ? ` · fixed by ${issue.resolution.repairedBy}` : ""}
                {issue.resolution.cost !== undefined ? ` · cost ${money(issue.resolution.cost)}` : ""}
              </p>
              {!!issue.resolution.photos?.length && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="before-after">
                  <div><p className="mb-1 text-xs font-semibold text-danger-ink">BEFORE (damage)</p><div className="grid grid-cols-2 gap-2">{issue.photos.length ? issue.photos.map((p, n) => thumb(p, `Damage photo ${n + 1}`)) : <p className="text-xs text-muted">No photo</p>}</div></div>
                  <div><p className="mb-1 text-xs font-semibold text-ok-ink">AFTER (repair)</p><div className="grid grid-cols-2 gap-2">{issue.resolution.photos.map((p, n) => thumb(p, `Repair photo ${n + 1}`))}</div></div>
                </div>
              )}
            </section>
          )}

          <section className={card}>
            <SectionTitle icon={ArrowLeftRight} tone="info">{yard ? "Stopped checkout · yard inspection" : "Before / after"}</SectionTitle>
            {yard ? (
              <div className="mt-3 space-y-3 text-sm">
                <p>{yard.location} · {new Date(yard.at).toLocaleString()} · {issue.reportedBy}</p>
                <p>No trailer was released. Responsibility requires a separate review.</p>
                <div className="grid grid-cols-2 gap-2">
                  {yard.tires.filter(t => t.tread >= 0).map(t => <div key={t.position}>{t.position} tire · {t.tread}/32 {t.gauge && thumb(t.gauge, t.position + " gauge")}</div>)}
                  {yard.brakes.filter(b => b.lining >= 0).map(b => <div key={b.position}>{b.position} brake · {b.lining}/8 {b.photo && thumb(b.photo, b.position + " brake")}</div>)}
                </div>
                {Object.entries(yard.checklist).filter(([, a]) => !a.ok).map(([item, a]) =>
                  <p key={item}><b>{item}{a.known ? " (known)" : ""}</b> · {a.note}</p>)}
                {yard.damageTags.map((tag, i) => <p key={i}>{tag}</p>)}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{yard.photos.map((p, i) => thumb(p.src, `${p.angle} ${i + 1}`))}</div>
                {yard.video && <WalkAroundPlayer handoffId={yard.id} meta={yard.video} />}
              </div>
            ) : origin ? (
              <>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-panel p-3 text-sm">
                    <p className="text-xs font-semibold text-muted">BEFORE · {previous ? `${previous.type} ${previous.id}` : "no earlier inspection"}</p>
                    <p className="mt-1 font-semibold">{beforeAnswer ? (beforeAnswer.value ?? (beforeAnswer.ok ? "OK" : "Issue")) : "—"}</p>
                    {beforeAnswer?.note && <p className="text-xs text-muted">{beforeAnswer.note}</p>}
                  </div>
                  <div className="rounded-lg bg-danger-soft/60 p-3 text-sm">
                    <p className="text-xs font-semibold text-muted">AFTER · {origin.type} {origin.id}</p>
                    <p className="mt-1 font-semibold text-danger-ink">{afterAnswer?.value ?? "Issue"}</p>
                    {afterAnswer?.note && <p className="text-xs text-secondary">{afterAnswer.note}</p>}
                  </div>
                </div>
                {origin.type === "Check-in" && (
                  <details className="mt-4 rounded-lg border" open>
                    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Full check-in comparison with the check-out</summary>
                    <div className="px-4 pb-4">
                      <HandoffComparison current={origin} previous={previous} />
                    </div>
                  </details>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-muted">The original inspection is no longer available.</p>
            )}
          </section>
        </div>

        <aside className={`${card} h-fit`}>
          <SectionTitle icon={History} tone="navy">History</SectionTitle>
          <ol className="mt-4 space-y-4" data-testid="issue-history">
            {history.map((e) => {
              const Icon = kindIcon[e.kind];
              return (
                <li key={e.id} className="flex gap-3">
                  <Icon size={16} className={`mt-0.5 shrink-0 ${kindTone[e.kind]}`} />
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">{e.text}</p>
                    <p className="text-xs text-muted">{fmtDateTime(e.at)} · {e.by}</p>
                    {!!e.photos?.length && (
                      <div className="mt-1 grid grid-cols-3 gap-1">
                        {e.photos.map((p,n) => thumb(p, e.kind === "repaired" ? "Repair photo " + (n+1) : "Inspection photo " + (n+1)))}
                      </div>
                    )}
                    {e.handoffId && <button onClick={() => router.push(`/handoffs/${e.handoffId}`)} className="text-xs text-link underline">{e.handoffId}</button>}
                  </div>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>

      {dialog && (
        <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-navy/30 p-4" role="dialog" aria-label={dialog === "repair" ? "Fix damage" : dialog === "decide" ? "Decide charge" : "Close damage"}>
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{dialog === "repair" ? `Fix: ${issue.item}` : dialog === "decide" ? `Decide charge: ${issue.item}` : "Close – not a damage"}</h2>
            {dialog === "decide" && (
              <div className="mt-4 space-y-3">
                <div role="group" aria-label="Decision" className="flex gap-2">
                  {(
                    [
                      ["driver", "Charge driver"],
                      ["company", "No charge"],
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} type="button" aria-pressed={payer === v} onClick={() => { setPayer(v); setReason(""); setError(""); }} className={`h-10 flex-1 rounded-lg border text-sm font-semibold ${payer === v ? "border-navy bg-navy text-white" : "bg-white text-secondary hover:bg-accent-soft"}`}>
                      {label}
                    </button>
                  ))}
                </div>
                {payer === "driver" && (
                  <>
                    {yard && (
                      <label className="block text-sm font-medium">Responsible driver after investigation *
                        <select value={reviewedDriverId} onChange={e => setReviewedDriverId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3">
                          <option value="">Select responsible driver</option>
                          {candidates.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="block text-sm font-medium">
                      Amount ($) *
                      <input type="number" min="0" step="0.01" inputMode="decimal" aria-label="Charge amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
                    </label>
                    <label className="block text-sm font-medium">
                      Reason *
                      <input aria-label="Charge reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is the driver charged?" className="mt-1 h-10 w-full rounded-lg border px-3" />
                    </label>
                    <p className="text-xs text-muted">{yard && !reviewed ? "Review the evidence before assigning responsibility." : `Saved to ${reviewed?.name ?? issue.driverName}'s charges and the audit log.`}</p>
                  </>
                )}
                {payer === "company" && (
                  <>
                    <label className="block text-sm font-medium">
                      Reason *
                      <select aria-label="No charge reason" value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3">
                        <option value="">Choose a reason…</option>
                        {NO_CHARGE_REASONS.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                    {reason === "Other" && <input aria-label="Other reason" value={reasonOther} onChange={(e) => setReasonOther(e.target.value)} placeholder="Describe the reason" className="h-10 w-full rounded-lg border px-3 text-sm" />}
                  </>
                )}
              </div>
            )}
            {dialog !== "decide" && <label className="mt-4 block text-sm font-medium">
              {dialog === "repair" ? "Repair note *" : "Reason *"}
              <textarea aria-label={dialog === "repair" ? "Repair note" : "Close reason"} value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" placeholder={dialog === "repair" ? "What was repaired?" : "Why is this not an issue?"} />
            </label>}
            {dialog === "repair" && (
              <>
                <div className="mt-3">
                  <p className="text-sm font-medium">Repair photos *</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <label className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium">
                      <Camera size={15} />
                      Add photo
                      <input type="file" accept="image/*" multiple aria-label="Repair photo" onChange={addPhotos} className="hidden" />
                    </label>
                    {photos.map((p, n) => (
                      <span key={n} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p} alt={`Repair photo ${n + 1}`} className="h-10 w-14 rounded object-cover" />
                        <button aria-label="Remove repair photo" onClick={() => setPhotos((x) => x.filter((_, j) => j !== n))} className="absolute -right-1 -top-1 rounded-full bg-white p-0.5 shadow"><X size={10} /></button>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="block text-sm font-medium">
                    Fixed date
                    <input type="date" aria-label="Fixed date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
                  </label>
                  <label className="block text-sm font-medium">
                    Cost ($, optional)
                    <input type="number" min="0" step="0.01" inputMode="decimal" aria-label="Repair cost" value={cost} onChange={(e) => setCost(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
                  </label>
                </div>
                <label className="mt-3 block text-sm font-medium">
                  Fixed by
                  <input aria-label="Fixed by" value={repairedBy} onChange={(e) => setRepairedBy(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3" />
                </label>
              </>
            )}
            {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-ink">{error}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button disabled={!!uploading} onClick={() => setDialog(null)} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
              {uploading > 0 && <span role="status">Processing photos…</span>}
              <button disabled={!!uploading} onClick={submit} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">{dialog === "repair" ? "Fix" : dialog === "decide" ? "Save decision" : "Close damage"}</button>
            </div>
          </div>
        </div>
      )}
      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />
    </>
  );
}
