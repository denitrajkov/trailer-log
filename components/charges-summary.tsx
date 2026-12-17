"use client";
import type { Charges, ChargeLine } from "@/lib/data/types";
import { money } from "@/lib/format";

/** Charges table. With `onEdit`, staff can adjust or waive a line (a reason is collected by the caller). */
export function ChargesSummary({ charges, onEdit, rounding }: { rounding?: "up" | "nearest" | "exact"; charges: Charges; onEdit?: (line: ChargeLine, mode: "adjust" | "waive" | "restore") => void }) {
  const rent = charges.lines.find(l => l.kind === "rent");
  return (
    <div className="overflow-hidden rounded-xl border">
      {rent && <div className="bg-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="label">Rental duration</p><b>{charges.days} {charges.days === 1 ? "day" : "days"}</b></div>
          <div><p className="label">Billed weeks × weekly rate</p><b>{charges.weeks} × {money(rent.rate)}</b></div>
          <div><p className="label">Total due</p><strong className="text-xl text-navy">{money(charges.total)}</strong></div>
        </div>
        <p className="mt-2 text-xs text-secondary">{rounding ? {up:"Weeks rounded up",nearest:"Rounded to the nearest week",exact:"Prorated by day"}[rounding] : "Recorded charge breakdown"}</p>
      </div>}
      <div tabIndex={0} className="overflow-x-auto">
      <table className="charge-lines w-full text-left text-sm">
        <thead className="border-b bg-panel text-xs text-muted">
          <tr>
            <th className="px-4 py-2">Item</th>
            <th className="px-2">Qty</th>
            <th>Rate</th>
            <th className="text-right">Amount</th>
            {onEdit && <th className="px-4 text-right">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {charges.lines.map((l) => (
            <tr key={l.id} className={`border-b align-top last:border-0 ${l.waived ? "text-muted" : ""}`}>
              <td className="px-4 py-2">
                <span className={l.waived ? "line-through" : ""}>{l.label}</span>
                {l.flag && <span className="ml-2 rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-semibold text-info-ink">{l.flag}</span>}
                {l.waived && <span className="ml-2 rounded-full bg-tint px-2 py-0.5 text-[10px] font-semibold">Waived</span>}
                {l.reason && <p className="text-xs text-muted">Reason: {l.reason}</p>}
                {l.adjustedFrom !== undefined && !l.waived && <p className="text-xs text-muted">Adjusted from {money(l.adjustedFrom)}</p>}
              </td>
              <td data-field="Qty">
                {l.qty} {l.unit !== "report" && l.unit !== "each" ? l.unit : ""}
              </td>
              <td data-field="Rate" className="px-2">{money(l.rate)}</td>
              <td data-field="Amount" className={`text-right font-medium ${l.waived ? "line-through" : ""}`}>{money(l.amount)}</td>
              {onEdit && (
                <td className="whitespace-nowrap px-4 text-right text-xs">
                  {l.waived ? (
                    <button onClick={() => onEdit(l, "restore")} className="text-link underline">
                      Restore
                    </button>
                  ) : (
                    <>
                      <button onClick={() => onEdit(l, "adjust")} className="mr-3 text-link underline">
                        Adjust
                      </button>
                      <button onClick={() => onEdit(l, "waive")} className="text-danger-ink underline">
                        Waive
                      </button>
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t bg-panel font-semibold">
            <td className="px-4 py-3" colSpan={3}>
              Grand total ({charges.days} day{charges.days === 1 ? "" : "s"} · {charges.weeks} week{charges.weeks === 1 ? "" : "s"} billed)
            </td>
            <td className="text-right text-base">{money(charges.total)}</td>
            {onEdit && <td />}
          </tr>
        </tfoot>
      </table>
      </div>
    </div>
  );
}
