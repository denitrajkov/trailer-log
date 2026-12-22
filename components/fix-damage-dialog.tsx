"use client";
import { useState } from "react";
import { Camera, CheckCircle2, X, XCircle } from "lucide-react";
import { data } from "@/lib/data/storage";
import type { Issue } from "@/lib/data/types";
import { getSession } from "@/lib/data/session";
import { canReview } from "@/lib/review";
import { toast } from "@/lib/data/actions";
import { nowMs } from "@/lib/data/ids";
import { compressImage } from "@/lib/image";
import { fmtDay, openIssues, resolveIssue, sevOf } from "@/lib/issues";
import { CanRentBadge } from "./severity-pill";

/** "Fix damage": every open damage of one trailer, each with Mark as fixed / Not a damage – Close. */
export function FixDamageDialog({ trailerId, onClose, onChanged }: { trailerId: string; onClose: () => void; onChanged?: () => void }) {
  const [list, setList] = useState<Issue[]>(() => openIssues(data.issues(), trailerId));
  const unit = data.trailers().find((t) => t.id === trailerId)?.unit ?? trailerId;
  const allowed = canReview(getSession().role);
  const done = (res: { returned: boolean }) => {
    setList(openIssues(data.issues(), trailerId));
    onChanged?.();
    toast(res.returned ? `${unit} is back in the yard: damage fixed` : "Damage updated");
  };
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-navy/40 p-4" role="dialog" aria-label={`Fix damage ${unit}`}>
      <div className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-navy">Fix damage · {unit}</h2>
            <p className="text-sm text-muted">{list.length ? `${list.length} open damage${list.length === 1 ? "" : "s"}. When every damage with “Can rent: No” is fixed or closed, the trailer returns to the yard.` : "No open damages."}</p>
          </div>
          <button aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-tint"><X size={18} /></button>
        </div>
        {!allowed && list.length > 0 && <p className="mt-3 rounded-lg bg-panel px-3 py-2 text-xs text-muted">Only admins and dispatchers can fix or close damages.</p>}
        <div className="mt-4 space-y-4">
          {list.map((i) => (
            <DamageCard key={i.id} issue={i} allowed={allowed} onDone={done} />
          ))}
        </div>
        <div className="mt-5 flex justify-end">
          <button onClick={onClose} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Done</button>
        </div>
      </div>
    </div>
  );
}

function DamageCard({ issue, allowed, onDone }: { issue: Issue; allowed: boolean; onDone: (r: { returned: boolean }) => void }) {
  const [mode, setMode] = useState<"fix" | "close" | null>(null);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [date, setDate] = useState(() => new Date(nowMs()).toISOString().slice(0, 10));
  const [cost, setCost] = useState("");
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const me = getSession().name;

  const addPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setPending(n => n + 1);
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    try {
      const done = await Promise.all(files.map((f) => compressImage(f)));
      setPhotos((p) => [...p, ...done]);
    } catch {
      toast("Could not read that image", "error");
    } finally {
      setPending(n => n - 1);
    }
  };
  const submit = () => {
    if (mode === "fix") {
      if (!note.trim()) return setError("Enter the repair note (required).");
      if (!photos.length) return setError("Add at least one repair photo (required).");
      if (!date) return setError("Pick the fixed date.");
      const c = cost.trim() === "" ? undefined : Number(cost);
      if (c !== undefined && (!Number.isFinite(c) || c < 0)) return setError("The cost must be 0 or more.");
      const r = resolveIssue(issue, { kind: "repaired", note: note.trim(), photos, date, cost: c, repairedBy: me });
      if (r) onDone(r);
      else setError("Save failed. Check device storage or reopen the incident if it changed.");
    } else {
      if (!note.trim()) return setError("Enter the reason (required).");
      const r = resolveIssue(issue, { kind: "closed", note: note.trim() });
      if (r) onDone(r);
      else setError("Save failed. Check device storage or reopen the incident if it changed.");
    }
  };
  const open = (m: "fix" | "close") => {
    setMode(m);
    setNote("");
    setPhotos([]);
    setCost("");
    setError("");
  };

  return (
    <div data-testid="damage-card" data-item={issue.item} className={`rounded-xl border p-4 ${sevOf(issue) === "Major" ? "border-danger-line bg-danger-soft/40" : "border-warn-line bg-warn-soft/40"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <CanRentBadge severity={sevOf(issue)} />
        <b>{issue.item}</b>
        <span className="text-xs text-muted">{issue.id} · reported {fmtDay(issue.reportedAt)} by {issue.reportedBy}</span>
      </div>
      <p className="mt-1 text-sm">{issue.note}</p>
      {issue.photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {issue.photos.slice(0, 4).map((p, n) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={n} src={p} alt={`${issue.item} original photo ${n + 1}`} className="h-16 w-24 rounded object-cover" />
          ))}
        </div>
      )}
      {allowed && !mode && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => open("fix")} className="flex items-center gap-1.5 rounded-lg bg-ok-solid px-3 py-2 text-sm font-semibold text-white"><CheckCircle2 size={14} />Mark as fixed</button>
          <button onClick={() => open("close")} className="flex items-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-sm font-semibold"><XCircle size={14} />Not a damage / Close</button>
        </div>
      )}
      {mode && (
        <div className="mt-3 space-y-3 rounded-lg bg-white p-3">
          <label className="block text-sm font-medium">
            {mode === "fix" ? "Repair note *" : "Reason *"}
            <textarea aria-label={mode === "fix" ? "Repair note" : "Close reason"} value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
          </label>
          {mode === "fix" && (
            <>
              <div>
                <p className="text-sm font-medium">Repair photos *</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium">
                    <Camera size={15} />
                    Add photo
                    <input type="file" accept="image/*" multiple aria-label="Repair photo" onChange={addPhotos} className="hidden" />
                  </label>
                  {photos.map((p, n) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={n} src={p} alt={`Repair photo ${n + 1}`} className="h-10 w-14 rounded object-cover" />
                  ))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-sm font-medium">
                  Fixed date
                  <input type="date" aria-label="Fixed date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2" />
                </label>
                <label className="block text-sm font-medium">
                  Cost ($, optional)
                  <input type="number" min="0" step="0.01" aria-label="Repair cost" value={cost} onChange={(e) => setCost(e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-2" />
                </label>
                <label className="block text-sm font-medium">
                  Fixed by
                  <input aria-label="Fixed by" value={me} readOnly className="mt-1 h-10 w-full rounded-lg border bg-panel px-2" />
                </label>
              </div>
            </>
          )}
          {error && <p role="alert" data-testid="fix-error" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger-ink">{error}</p>}
          <div className="flex justify-end gap-2">
            {pending > 0 && <span role="status">Processing photos…</span>}
            <button disabled={!!pending} onClick={() => setMode(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel</button>
            <button disabled={!!pending} onClick={submit} className="rounded-lg bg-navy px-3 py-2 text-sm font-semibold text-white">{mode === "fix" ? "Mark as fixed" : "Close damage"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
