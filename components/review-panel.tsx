"use client";
import { useState } from "react";
import { ClipboardCheck, Camera, TriangleAlert, CheckCircle2 } from "lucide-react";
import type { Handoff, Review, ReviewDecision } from "@/lib/data/types";
import { checklistIssues, groupPhotos } from "@/lib/compare";
import { DECISIONS, NOT_DRIVER_REASONS, decisionClass, decisionLabel } from "@/lib/review";
import { fmtDateTime, money } from "@/lib/format";
import { Lightbox } from "@/components/lightbox";

type Completed = Pick<Review, "decision" | "amount" | "reason" | "note">;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const ISSUE = "Issue: ";

/** Read-only result of a finished review (shown to everybody on the report). */
export function ReviewResult({ review }: { review: Review }) {
  return (
    <section className="mb-6 rounded-xl border border-info-line bg-info-soft/40 p-5" data-testid="review-result">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-info-soft text-info-solid">
          <CheckCircle2 size={17} />
        </span>
        <h2 className="text-lg font-semibold text-navy">Review completed</h2>
        <span data-testid="review-decision" className={`rounded-full px-3 py-1 text-xs font-semibold ${decisionClass[review.decision]}`}>
          {decisionLabel(review.decision)}
          {review.decision === "driver-charge" && review.amount !== undefined ? ` · ${money(review.amount)}` : ""}
        </span>
      </div>
      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        {review.reason && (
          <div>
            <p className="label">Reason</p>
            <p className="mt-1 font-semibold">{review.reason}</p>
          </div>
        )}
        {review.note && (
          <div>
            <p className="label">Review note</p>
            <p className="mt-1 font-semibold">{review.note}</p>
          </div>
        )}
        <div>
          <p className="label">Reviewed by</p>
          <p className="mt-1 font-semibold">
            {review.by} · {fmtDateTime(review.at)}
          </p>
        </div>
      </div>
    </section>
  );
}

/** Review workflow for a Pending review check-in: issues, before/after photos, decision. */
export function ReviewPanel({ handoff, previous, onComplete }: { handoff: Handoff; previous?: Handoff; onComplete: (r: Completed) => void }) {
  const [decision, setDecision] = useState<ReviewDecision | "">("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState<(typeof NOT_DRIVER_REASONS)[number] | "">("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null);

  const issues = checklistIssues(handoff.checklist);
  const after = groupPhotos(handoff.photos);
  const before = groupPhotos(previous?.photos);
  // areas touched by damage tags ("Left side: Other — torn mud flap") get a before/after pair
  const tagAreas = Array.from(new Set((handoff.damageTags ?? []).map((t) => t.split(":")[0].trim()).filter((a) => after[a]?.length || before[a]?.length)));
  const own = (item: string) => after[`${ISSUE}${item}`] ?? [];

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    else document.getElementById("photos-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submit = () => {
    if (!decision) return setError("Choose a decision first.");
    if (decision === "driver-charge") {
      const n = Number(amount);
      if (!Number.isFinite(n) || n <= 0) return setError("Enter the amount to charge ($, more than 0).");
      if (!reason.trim()) return setError("Enter the reason for the charge.");
    }
    if (decision === "not-driver") {
      if (!kind) return setError("Choose why it is not the driver's fault.");
      if (kind === "Other" && !reason.trim()) return setError("Describe the reason.");
    }
    setError("");
    onComplete({
      decision,
      amount: decision === "driver-charge" ? Math.round(Number(amount) * 100) / 100 : undefined,
      reason: decision === "driver-charge" ? reason.trim() : decision === "not-driver" ? [kind, reason.trim()].filter(Boolean).join(" – ") : reason.trim() || undefined,
      note: note.trim() || undefined,
    });
  };

  const photo = (src: string, label: string) => (
    <button type="button" onClick={() => setZoom({ src, label })} aria-label={`View ${label}`} className="block w-full overflow-hidden rounded-lg border">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label} className="h-24 w-full object-cover" />
    </button>
  );
  const empty = (t: string) => <div className="grid h-24 place-items-center rounded-lg border border-dashed bg-panel text-xs text-muted">{t}</div>;

  const field = "mt-1 h-10 w-full rounded-lg border px-3 text-sm";

  return (
    <section id="review-panel" data-testid="review-panel" className="mb-6 rounded-xl border-2 border-warn-line bg-white shadow-sm print:hidden lg:sticky lg:top-[88px] lg:z-20 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto">
      <div className="flex flex-wrap items-center gap-3 border-b border-warn-line bg-warn-soft px-5 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-warn-solid">
          <ClipboardCheck size={17} />
        </span>
        <div>
          <h2 className="text-lg font-semibold text-navy">Review required</h2>
          <p className="text-xs text-warn-ink">
            {issues.length} checklist issue{issues.length === 1 ? "" : "s"}
            {handoff.damageTags?.length ? ` · ${handoff.damageTags.length} damage tag${handoff.damageTags.length === 1 ? "" : "s"}` : ""}. Decide who is responsible, then complete the review.
          </p>
        </div>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-secondary">Issues found</h3>
          <ul className="mt-2 space-y-2" data-testid="review-issues">
            {issues.map((i) => (
              <li key={i.item}>
                <button
                  type="button"
                  data-testid="review-issue"
                  onClick={() => jump(own(i.item).length ? `review-photos-${slug(i.item)}` : tagAreas.length ? `review-area-${slug(tagAreas[0])}` : "photos-section")}
                  className="flex w-full items-start gap-3 rounded-lg border border-danger-line bg-danger-soft/50 p-3 text-left hover:bg-danger-soft"
                >
                  <TriangleAlert size={16} className="mt-0.5 shrink-0 text-danger-ink" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-danger-ink">{i.item}</span>
                    <span className="block text-sm text-ink">{i.note || "No note"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-secondary">
                    <Camera size={13} />
                    {own(i.item).length}
                  </span>
                </button>
              </li>
            ))}
            {!issues.length && <li className="text-sm text-muted">No checklist issues; damage was tagged instead.</li>}
            {(handoff.damageTags ?? []).map((t) => (
              <li key={t} className="rounded-lg border border-danger-line bg-danger-soft/50 p-3 text-sm">
                <span className="font-semibold text-danger-ink">Damage tag</span> · {t}
              </li>
            ))}
          </ul>

          {issues.some((i) => own(i.item).length) && (
            <div className="mt-4 space-y-3">
              {issues
                .filter((i) => own(i.item).length)
                .map((i) => (
                  <div key={i.item} id={`review-photos-${slug(i.item)}`} className="scroll-mt-4">
                    <p className="text-xs font-semibold text-secondary">{i.item} · photos at check-in</p>
                    <div className="mt-1 grid grid-cols-3 gap-2">{own(i.item).map((src, n) => <div key={n}>{photo(src, `${i.item} issue photo`)}</div>)}</div>
                  </div>
                ))}
            </div>
          )}

          {tagAreas.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-secondary">Before / after</h3>
              <div className="mt-2 space-y-3">
                {tagAreas.map((a) => (
                  <div key={a} id={`review-area-${slug(a)}`} className="scroll-mt-4" data-testid="review-area">
                    <p className="text-xs font-semibold text-secondary">{a}</p>
                    <div className="mt-1 grid grid-cols-2 gap-3">
                      <div>
                        {before[a]?.[0] ? photo(before[a][0], `${a} at check-out`) : empty("No check-out photo")}
                        <p className="mt-1 text-center text-[11px] font-medium text-info-ink">Before · check-out</p>
                      </div>
                      <div>
                        {after[a]?.[0] ? photo(after[a][0], `${a} at check-in`) : empty("No check-in photo")}
                        <p className="mt-1 text-center text-[11px] font-medium text-ok-ink">After · check-in</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-secondary">
            Decision <span className="text-danger-ink">*</span>
          </h3>
          <div role="radiogroup" aria-label="Decision" className="mt-2 space-y-2">
            {DECISIONS.map((d) => (
              <label key={d.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${decision === d.id ? "border-navy bg-tint" : "hover:bg-accent-soft"}`}>
                <input type="radio" name="decision" checked={decision === d.id} onChange={() => { setDecision(d.id); setError(""); }} className="mt-1 h-4 w-4" />
                <span>
                  <span className="block text-sm font-semibold">{d.label}</span>
                  <span className="block text-xs text-muted">{d.hint}</span>
                </span>
              </label>
            ))}
          </div>

          {decision === "driver-charge" && (
            <div className="mt-3 grid gap-3 sm:grid-cols-[140px_1fr]">
              <label className="text-sm font-medium">
                Amount ($) *
                <input type="number" min="0" step="0.01" inputMode="decimal" aria-label="Charge amount" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
              </label>
              <label className="text-sm font-medium">
                Reason *
                <input aria-label="Charge reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Left mud flap torn off" className={field} />
              </label>
            </div>
          )}
          {decision === "not-driver" && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Reason *
                <select aria-label="Not driver's fault reason" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={field}>
                  <option value="">Select…</option>
                  {NOT_DRIVER_REASONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">
                Details {kind === "Other" ? "*" : "(optional)"}
                <input aria-label="Reason details" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
              </label>
            </div>
          )}

          <label className="mt-3 block text-sm font-medium">
            Review note (optional)
            <textarea aria-label="Review note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </label>
          {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-ink">{error}</p>}
          <button onClick={submit} className="mt-3 h-11 w-full rounded-lg bg-navy px-4 text-sm font-semibold text-white">
            Complete review
          </button>
        </div>
      </div>
      <Lightbox src={zoom?.src ?? null} label={zoom?.label} onClose={() => setZoom(null)} />
    </section>
  );
}
