"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Search, TriangleAlert } from "lucide-react";
import { data } from "@/lib/data/storage";
import { nowMs } from "@/lib/data/ids";
import { daysOpen, fmtDay, issueStatusClass, sevOf, statusLabel } from "@/lib/issues";
import { SeverityPill } from "@/components/severity-pill";
import { FixDamageDialog } from "@/components/fix-damage-dialog";

export default function DamagesPage() {
  return (
    <Shell>
      <DamagesBody />
    </Shell>
  );
}

/** Damage / Open issues: every trailer issue found at a check-out or check-in, open ones first. */
function DamagesBody() {
  const router = useRouter();
  const [issues, setIssues] = useState(() => data.issues());
  const [trailers, setTrailers] = useState(() => data.trailers());
  const [fix, setFix] = useState<string | null>(null);
  const [sev, setSev] = useState<"All" | "Major" | "Minor">("All");
  const [now] = useState(() => nowMs());
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"Open" | "All">("Open");
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;
  const openCount = issues.filter((i) => i.status === "Open").length;
  const list = issues
    .filter((i) => (show === "All" || i.status === "Open") && (sev === "All" || sevOf(i) === sev) && `${unit(i.trailerId)} ${i.item} ${i.note} ${i.id}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.status === "Open" ? 0 : 1) - (b.status === "Open" ? 0 : 1) || a.reportedAt.localeCompare(b.reportedAt));

  return (
    <>
      <div>
        <p className="text-sm text-muted">Problems found at check-out or check-in. A MAJOR damage makes the trailer Damaged; MINOR ones do not.</p>
        <h1 className="mt-1 flex items-center gap-3 text-[28px] font-bold text-navy">
          Damage
          <span data-testid="open-count" className={`rounded-full px-3 py-1 text-sm font-semibold ${openCount ? "bg-danger-soft text-danger-ink" : "bg-ok-soft text-ok-ink"}`}>{openCount} open</span>
        </h1>
      </div>
      <section className="mt-6 overflow-hidden rounded-xl border bg-white">
        <div className="flex flex-wrap gap-3 border-b p-3">
          <div className="flex h-10 min-w-48 flex-1 items-center gap-2 rounded-lg border px-3">
            <Search size={16} className="text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search unit, item or note" aria-label="Search issues" className="w-full text-sm outline-none" />
          </div>
          <select aria-label="Severity" value={sev} onChange={(e) => setSev(e.target.value as "All" | "Major" | "Minor")} className="h-10 rounded-lg border px-3 text-sm">
            <option value="All">All</option>
            <option value="Major">Major</option>
            <option value="Minor">Minor</option>
          </select>
          <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as "Open" | "All")} className="h-10 rounded-lg border px-3 text-sm">
            <option value="Open">Open issues</option>
            <option value="All">All (including repaired / closed)</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm" aria-label="Open issues">
            <thead className="border-b bg-panel text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Unit #</th>
                <th>Item</th>
                <th>Severity</th>
                <th>Note</th>
                <th>Photo</th>
                <th>Reported</th>
                <th>Days open</th>
                <th>Status</th>
                <th className="pr-4"></th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id} data-testid="issue-row" onClick={() => router.push(`/damages/${i.id}`)} className="cursor-pointer border-b last:border-0 hover:bg-accent-soft">
                  <td className="px-4 py-3 font-semibold">{unit(i.trailerId)}</td>
                  <td className="font-medium">{i.item}</td>
                  <td><SeverityPill severity={sevOf(i)} /></td>
                  <td className="max-w-[280px] pr-3 text-secondary">{i.note}</td>
                  <td>
                    {i.photos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.photos[0]} alt={`${i.item} photo`} className="h-10 w-14 rounded object-cover" />
                    ) : (
                      <span className="grid h-10 w-14 place-items-center rounded border border-dashed text-muted"><Camera size={14} /></span>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{fmtDay(i.reportedAt)}</td>
                  <td className={i.status === "Open" && daysOpen(i, now) >= 7 ? "font-semibold text-danger-ink" : ""}>{i.status === "Open" ? daysOpen(i, now) : "—"}</td>
                  <td>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${issueStatusClass[i.status]}`}>{statusLabel(i.status)}</span>
                  </td>
                  <td className="pr-4 text-right">
                    {i.status === "Open" && (
                      <button onClick={(e) => { e.stopPropagation(); setFix(i.trailerId); }} className="rounded-lg border border-danger-line bg-white px-3 py-1.5 text-xs font-semibold text-danger-ink hover:bg-danger-soft">Fix damage</button>
                    )}
                  </td>
                </tr>
              ))}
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
