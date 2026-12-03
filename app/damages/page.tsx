"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Search, TriangleAlert } from "lucide-react";
import { data } from "@/lib/data/storage";
import { nowMs } from "@/lib/data/ids";
import { daysOpen, fmtDay, issueStatusClass } from "@/lib/issues";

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
  const [issues] = useState(() => data.issues());
  const [trailers] = useState(() => data.trailers());
  const [now] = useState(() => nowMs());
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"Open" | "All">("Open");
  const unit = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;
  const openCount = issues.filter((i) => i.status === "Open").length;
  const list = issues
    .filter((i) => (show === "All" || i.status === "Open") && `${unit(i.trailerId)} ${i.item} ${i.note} ${i.id}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.status === "Open" ? 0 : 1) - (b.status === "Open" ? 0 : 1) || a.reportedAt.localeCompare(b.reportedAt));

  return (
    <>
      <div>
        <p className="text-sm text-muted">Trailers with problems found at check-out or check-in</p>
        <h1 className="mt-1 flex items-center gap-3 text-[28px] font-bold text-navy">
          Damage / Open issues
          <span data-testid="open-count" className={`rounded-full px-3 py-1 text-sm font-semibold ${openCount ? "bg-danger-soft text-danger-ink" : "bg-ok-soft text-ok-ink"}`}>{openCount} open</span>
        </h1>
      </div>
      <section className="mt-6 overflow-hidden rounded-xl border bg-white">
        <div className="flex flex-wrap gap-3 border-b p-3">
          <div className="flex h-10 min-w-48 flex-1 items-center gap-2 rounded-lg border px-3">
            <Search size={16} className="text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search unit, item or note" aria-label="Search issues" className="w-full text-sm outline-none" />
          </div>
          <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as "Open" | "All")} className="h-10 rounded-lg border px-3 text-sm">
            <option value="Open">Open issues</option>
            <option value="All">All (including repaired / closed)</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm" aria-label="Open issues">
            <thead className="border-b bg-panel text-xs text-muted">
              <tr>
                <th className="px-4 py-3">Unit #</th>
                <th>Item</th>
                <th>Note</th>
                <th>Photo</th>
                <th>Reported</th>
                <th>Days open</th>
                <th className="pr-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id} data-testid="issue-row" onClick={() => router.push(`/damages/${i.id}`)} className="cursor-pointer border-b last:border-0 hover:bg-accent-soft">
                  <td className="px-4 py-3 font-semibold">{unit(i.trailerId)}</td>
                  <td className="font-medium">{i.item}</td>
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
                  <td className="pr-4">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${issueStatusClass[i.status]}`}>{i.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.length && (
          <div className="p-12 text-center text-sm text-muted">
            <TriangleAlert className="mx-auto mb-2" />
            No open issues
          </div>
        )}
      </section>
    </>
  );
}
