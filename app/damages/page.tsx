"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Camera, Search, TriangleAlert } from "lucide-react";
import { data } from "@/lib/data/storage";
import { nowMs } from "@/lib/data/ids";
import { daysOpen, fmtDay, sevOf, stageClass, stageOf, type Stage } from "@/lib/issues";
import { payerLabel } from "@/lib/agreement";
import { CanRentBadge } from "@/components/severity-pill";
import { FixDamageDialog } from "@/components/fix-damage-dialog";

type StageFilter = "New" | "Decided" | "Fixed" | "All";
const STAGES: StageFilter[] = ["New", "Decided", "Fixed", "All"];

export default function DamagesPage() {
  return (
    <Shell>
      <DamagesFromUrl />
    </Shell>
  );
}

/** Reads ?stage= (New / Decided / Fixed / All) and ?canRent= (Yes / No), e.g. from the dashboard counters. */
function DamagesFromUrl() {
  const sp = useSearchParams();
  const stage = STAGES.find((s) => s === sp.get("stage")) ?? "All";
  const canRent = sp.get("canRent") === "Yes" || sp.get("canRent") === "No" ? (sp.get("canRent") as "Yes" | "No") : "All";
  return <DamagesBody key={sp.toString()} initialStage={stage} initialCanRent={canRent} />;
}

/** Damage: the ONE place where the office decides charges and repairs. Stages: NEW → DECIDED → FIXED (or CLOSED). */
function DamagesBody({ initialStage, initialCanRent }: { initialStage: StageFilter; initialCanRent: "All" | "Yes" | "No" }) {
  const router = useRouter();
  const [issues, setIssues] = useState(() => data.issues());
  const [trailers, setTrailers] = useState(() => data.trailers());
  const [fix, setFix] = useState<string | null>(null);
  const [stage, setStage] = useState<StageFilter>(initialStage);
  const [canRent, setCanRent] = useState<"All" | "Yes" | "No">(initialCanRent);
  const [now] = useState(() => nowMs());
  const [q, setQ] = useState("");
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;
  const countOf = (s: Stage) => issues.filter((i) => stageOf(i) === s).length;
  const newCount = countOf("New");
  const list = issues
    .filter((i) => (stage === "All" || stageOf(i) === stage) && (canRent === "All" || (i.status === "Open" && (canRent === "No") === (sevOf(i) === "Major"))) && `${unit(i.trailerId)} ${i.item} ${i.note} ${i.id} ${i.driverName}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ["New", "Decided", "Fixed", "Closed"].indexOf(stageOf(a)) - ["New", "Decided", "Fixed", "Closed"].indexOf(stageOf(b)) || a.reportedAt.localeCompare(b.reportedAt));

  return (
    <>
      <div>
        <p className="text-sm text-muted">The yard records what is wrong. Here the office decides the charge and the repair for every damage. A damage with “Can rent: No” makes the trailer Damaged until it is fixed.</p>
        <h1 className="mt-1 flex items-center gap-3 text-[28px] font-bold text-navy">
          Damage
          <span data-testid="open-count" className={`rounded-full px-3 py-1 text-sm font-semibold ${newCount ? "bg-danger-soft text-danger-ink" : "bg-ok-soft text-ok-ink"}`}>{newCount} to review</span>
        </h1>
      </div>
      <section className="mt-6 overflow-hidden rounded-xl border bg-white">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div className="flex h-10 min-w-48 flex-1 items-center gap-2 rounded-lg border px-3">
            <Search size={16} className="text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search unit, item, driver or note" aria-label="Search damages" className="w-full text-sm outline-none" />
          </div>
          <div role="group" aria-label="Status" className="flex overflow-hidden rounded-lg border text-sm font-semibold">
            {STAGES.map((s) => (
              <button key={s} type="button" aria-pressed={stage === s} onClick={() => setStage(s)} className={`h-10 px-3 ${stage === s ? "bg-navy text-white" : "bg-white text-secondary hover:bg-accent-soft"}`}>
                {s}
                {s !== "All" && <span className="ml-1.5 text-xs opacity-80">{countOf(s)}</span>}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm font-medium">
            Can rent
            <select aria-label="Can rent" value={canRent} onChange={(e) => setCanRent(e.target.value as "All" | "Yes" | "No")} className="h-10 rounded-lg border px-3 text-sm">
              <option value="All">All</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </label>
        </div>
        <div tabIndex={0} className="record-list damages-list overflow-x-auto">
          <table className="w-full min-w-[1080px] text-left text-sm" aria-label="Damages">
            <thead className="border-b bg-panel text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Unit #</th>
                <th>Item</th>
                <th>Can rent</th>
                <th>Note</th>
                <th>Photo</th>
                <th>Reported</th>
                <th>Driver</th>
                <th>Days open</th>
                <th>Status</th>
                <th>Charge</th>
                <th className="pr-4"></th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => {
                const st = stageOf(i);
                const open = i.status === "Open";
                return (
                  <tr key={i.id} data-testid="issue-row" data-stage={st} onClick={() => router.push(`/damages/${i.id}`)} className="cursor-pointer border-b last:border-0 hover:bg-accent-soft">
                    <td data-field="Unit" className="px-4 py-3 font-semibold"><button type="button">{unit(i.trailerId)}</button></td>
                    <td data-field="Item" className="font-medium">{i.item}<span className="block text-xs text-muted">{i.id}{i.relatedIssueId ? " · Worsened from " + i.relatedIssueId : ""}</span></td>
                    <td data-field="Can rent">{open ? <CanRentBadge severity={sevOf(i)} /> : "Resolved"}</td>
                    <td data-field="Note" className="max-w-[240px] pr-3 text-secondary">{i.note}</td>
                    <td data-field="Photo">
                      {i.photos[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={i.photos[0]} alt={`${i.item} photo`} className="h-10 w-14 rounded object-cover" />
                      ) : (
                        <span className="grid h-10 w-14 place-items-center rounded border border-dashed text-muted"><Camera size={14} /></span>
                      )}
                    </td>
                    <td data-field="Reported" className="whitespace-nowrap">{fmtDay(i.reportedAt)}</td>
                    <td data-field="Driver" className="whitespace-nowrap">{i.driverName}</td>
                    <td data-field="Days open" className={open && daysOpen(i, now) >= 7 ? "font-semibold text-danger-ink" : ""}>{open ? daysOpen(i, now) : "—"}</td>
                    <td data-field="Status">
                      <span data-testid="stage-pill" className={`rounded-full px-2.5 py-1 text-xs font-semibold ${stageClass[st]}`}>{st.toUpperCase()}</span>
                    </td>
                    <td data-field="Charge" className="whitespace-nowrap text-xs text-secondary">{i.responsibility ? payerLabel(i.responsibility) : st === "Closed" ? "—" : "Not decided"}</td>
                    <td data-field="Actions" className="pr-4 text-right">
                      {open && sevOf(i) === "Major" && (
                        <button onClick={(e) => { e.stopPropagation(); setFix(i.trailerId); }} className="rounded-lg border border-danger-line bg-white px-3 py-1.5 text-xs font-semibold text-danger-ink hover:bg-danger-soft">Fix damage</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!list.length && (
          <div className="p-12 text-center text-sm text-muted">
            <TriangleAlert className="mx-auto mb-2" />
            No damages
          </div>
        )}
      </section>
      {fix && <FixDamageDialog trailerId={fix} onClose={() => setFix(null)} onChanged={() => { setIssues(data.issues()); setTrailers(data.trailers()); }} />}
    </>
  );
}
