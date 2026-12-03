"use client";
import { useState } from "react";
import { Scale } from "lucide-react";
import type { Handoff } from "@/lib/data/types";
import { COMPANY_REASONS } from "./checklist-photos";
import { SeverityPill } from "./severity-pill";
import { toast } from "@/lib/data/actions";
import { decideResponsibility, pendingItems } from "@/lib/issues";

/** Check-in with postponed decisions: only the undecided damages, each with "Who pays?" and Save decision. */
export function PayerPanel({ handoff, onSaved }: { handoff: Handoff; onSaved: (h: Handoff) => void }) {
  const items = pendingItems(handoff);
  if (!items.length) return null;
  return (
    <section data-testid="payer-panel" className="mb-6 rounded-xl border-2 border-warn-line bg-white shadow-sm print:hidden">
      <div className="flex items-center gap-3 border-b border-warn-line bg-warn-soft px-5 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-warn-solid"><Scale size={17} /></span>
        <div>
          <h2 className="text-lg font-semibold text-navy">Who pays? · decision pending</h2>
          <p className="text-xs text-warn-ink">{items.length} damage{items.length === 1 ? "" : "s"} waiting. The trailer status is not affected: a major damage keeps it Damaged.</p>
        </div>
      </div>
      <div className="divide-y">
        {items.map((item) => (
          <Row key={item} handoff={handoff} item={item} onSaved={onSaved} />
        ))}
      </div>
    </section>
  );
}

function Row({ handoff, item, onSaved }: { handoff: Handoff; item: string; onSaved: (h: Handoff) => void }) {
  const a = handoff.checklist?.[item];
  const [payer, setPayer] = useState<"driver" | "company" | "">("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  if (!a) return null;
  const save = () => {
    if (!payer) return setError("Choose who pays.");
    const n = Number(amount);
    if (payer === "driver" && !(n > 0)) return setError("Enter the driver charge ($, more than 0).");
    const next = decideResponsibility(handoff, item, { payer, amount: payer === "driver" ? Math.round(n * 100) / 100 : undefined, reason });
    if (!next) return;
    toast(next.status === "Completed" ? "Decision saved. Check-in completed." : "Decision saved");
    onSaved(next);
  };
  return (
    <div data-testid={`payer-${item}`} className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityPill severity={a.severity ?? "Minor"} />
        <b>{item}</b>
        <span className="text-sm text-muted">{a.note}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={`${item} who pays`}>
        <span className="text-xs font-semibold text-secondary">Who pays?</span>
        {(["driver", "company"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={payer === v} onClick={() => { setPayer(v); setError(""); }} className={`h-9 rounded-full border px-4 text-sm font-semibold ${payer === v ? "border-navy bg-navy text-white" : "bg-white text-secondary hover:bg-accent-soft"}`}>
            {v === "driver" ? "Driver" : "Company"}
          </button>
        ))}
        {payer === "driver" && <input type="number" min="0" step="0.01" inputMode="decimal" aria-label={`${item} charge amount`} placeholder="$ amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-9 w-32 rounded-lg border px-2 text-sm" />}
        {payer === "company" && (
          <select aria-label={`${item} company reason`} value={reason} onChange={(e) => setReason(e.target.value)} className="h-9 rounded-lg border px-2 text-sm">
            <option value="">Reason (optional)</option>
            {COMPANY_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        )}
        <button onClick={save} className="h-9 rounded-lg bg-navy px-4 text-sm font-semibold text-white">Save decision</button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger-ink">{error}</p>}
    </div>
  );
}
