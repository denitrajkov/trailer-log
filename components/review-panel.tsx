"use client";
import { CheckCircle2 } from "lucide-react";
import type { Review } from "@/lib/data/types";
import { decisionClass, decisionLabel } from "@/lib/review";
import { fmtDateTime, money } from "@/lib/format";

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

