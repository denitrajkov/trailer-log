"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { DamageReport } from "@/lib/data/types";
import { audit, toast } from "@/lib/data/actions";
import { canManage, getSession } from "@/lib/data/session";
import { nextDamageId } from "@/lib/damage";
import { groupPhotos } from "@/lib/compare";
import { ConfirmDialog } from "@/components/confirm";
import { Camera, Plus, Search, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

const statusClass: Record<DamageReport["status"], string> = {
  Open: "bg-red-50 text-red-700",
  "Under review": "bg-amber-50 text-amber-700",
  Resolved: "bg-green-50 text-green-700",
};

export default function DamagesPage() {
  const router = useRouter();
  const [reports, setReports] = useState<DamageReport[]>(() => data.damages());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [create, setCreate] = useState(false);
  const [remove, setRemove] = useState<DamageReport | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [draft, setDraft] = useState({ title: "", trailerId: "", severity: "Medium" as DamageReport["severity"], cost: "", description: "", trailerQuery: "" });
  const [cost, setCost] = useState<string | null>(null);
  const trailers = data.trailers();
  const manager = canManage(getSession().role);
  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const unitOf = (id: string) => trailers.find((t) => t.id === id)?.unit || id;

  const persist = (next: DamageReport[]) => {
    if (!write("damages", next)) return false;
    setReports(next);
    return true;
  };
  const patch = (r: DamageReport, changes: Partial<DamageReport>, action: string, detail: string) => {
    if (persist(reports.map((x) => (x.id === r.id ? { ...x, ...changes } : x)))) {
      audit(action, detail, "/damages");
      toast("Damage report updated");
    }
  };
  const add = () => {
    if (!draft.title.trim() || !draft.trailerId) return toast("Enter a title and choose a trailer", "error");
    const r: DamageReport = {
      company_id: getSession().company_id,
      id: nextDamageId(),
      trailerId: draft.trailerId,
      title: draft.title.trim(),
      status: "Open",
      severity: draft.severity,
      cost: Number(draft.cost) || 0,
      reportedBy: getSession().name,
      date: new Date().toLocaleDateString("en-US"),
      description: draft.description.trim() || "Reported during yard inspection.",
    };
    if (!persist([r, ...reports])) return;
    setCreate(false);
    setSelectedId(r.id);
    setDraft({ title: "", trailerId: "", severity: "Medium", cost: "", description: "", trailerQuery: "" });
    audit("Damage report created", `${r.id} — ${r.title} (${unitOf(r.trailerId)})`, "/damages");
    toast("Damage report created");
  };
  const del = () => {
    if (!remove) return;
    if (persist(reports.filter((r) => r.id !== remove.id))) {
      audit("Damage report deleted", remove.id);
      toast("Damage report deleted");
      setSelectedId(null);
    }
    setRemove(null);
  };

  const list = reports.filter(
    (r) =>
      (statusFilter === "All" || r.status === statusFilter) &&
      `${r.id} ${r.title} ${unitOf(r.trailerId)} ${r.reportedBy}`.toLowerCase().includes(q.toLowerCase()),
  );
  const linked = selected?.handoffId ? data.handoffs().find((h) => h.id === selected.handoffId) : undefined;
  const linkedPhotos = linked ? Object.entries(groupPhotos(linked.photos)).flatMap(([a, srcs]) => srcs.map((src) => ({ a, src }))) : [];
  const trailerOptions = trailers.filter((t) => `${t.unit} ${t.plate}`.toLowerCase().includes(draft.trailerQuery.toLowerCase())).slice(0, 50);
  const field = "mt-1 h-10 w-full rounded-lg border px-3";

  return (
    <Shell>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-[#87949d]">Fleet incidents</p>
          <h1 className="mt-1 text-[28px] font-semibold text-[#10243e]">Damage reports</h1>
        </div>
        <button onClick={() => setCreate(true)} className="flex items-center gap-2 rounded-lg bg-[#10243e] px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} />
          New report
        </button>
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_380px]">
        <section className="overflow-hidden rounded-xl border bg-white">
          <div className="flex flex-wrap gap-3 border-b p-3">
            <div className="flex h-10 min-w-48 flex-1 items-center gap-2 rounded-lg border px-3">
              <Search size={16} className="text-[#9aa4aa]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search report, trailer or reporter" className="w-full text-sm outline-none" />
            </div>
            <select aria-label="Status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-lg border px-3 text-sm">
              <option value="All">Status: All</option>
              <option>Open</option>
              <option>Under review</option>
              <option>Resolved</option>
            </select>
          </div>
          {list.length ? (
            list.map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  setSelectedId(r.id);
                  setCost(null);
                }}
                className={`flex w-full items-center gap-4 border-b p-4 text-left last:border-0 ${selectedId === r.id ? "bg-[#f4f7fa]" : "hover:bg-[#fafbfc]"}`}
              >
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-[#edf3f8] text-[#557087]">
                  <Camera size={18} />
                </div>
                <div className="flex-1">
                  <p className="font-semibold">{r.title}</p>
                  <p className="mt-1 text-xs text-[#87949d]">
                    {unitOf(r.trailerId)} · {r.id} · {r.date}
                  </p>
                </div>
                <div className="text-right">
                  <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusClass[r.status]}`}>{r.status}</span>
                  <p className="mt-2 text-xs text-[#87949d]">${r.cost.toLocaleString()}</p>
                </div>
              </button>
            ))
          ) : (
            <div className="p-12 text-center text-sm text-[#87949d]">No damage reports</div>
          )}
        </section>
        <aside className="rounded-xl border bg-white p-5">
          {selected ? (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-[#87949d]">
                    {selected.id} · reported by {selected.reportedBy} · {selected.date}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold">{selected.title}</h2>
                </div>
                {manager && (
                  <button aria-label="Delete report" onClick={() => setRemove(selected)} className="text-red-600">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
              <p className="mt-4 text-sm text-[#667680]">{selected.description}</p>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <label className="rounded-lg bg-[#f7f9fa] p-3 text-xs text-[#87949d]">
                  Severity
                  <select
                    disabled={!manager}
                    value={selected.severity}
                    onChange={(e) => patch(selected, { severity: e.target.value as DamageReport["severity"] }, "Damage severity changed", `${selected.id} → ${e.target.value}`)}
                    className="mt-1 w-full bg-transparent text-base font-semibold text-[#172b3a]"
                  >
                    <option>Low</option>
                    <option>Medium</option>
                    <option>High</option>
                  </select>
                </label>
                <label className="rounded-lg bg-[#f7f9fa] p-3 text-xs text-[#87949d]">
                  Cost estimate ($)
                  <input
                    disabled={!manager}
                    type="number"
                    min="0"
                    value={cost ?? String(selected.cost)}
                    onChange={(e) => setCost(e.target.value)}
                    onBlur={() => {
                      if (cost !== null && Number(cost) !== selected.cost) patch(selected, { cost: Math.max(0, Number(cost) || 0) }, "Damage estimate changed", `${selected.id} → $${Number(cost) || 0}`);
                      setCost(null);
                    }}
                    className="mt-1 w-full bg-transparent text-base font-semibold text-[#172b3a]"
                  />
                </label>
              </div>
              <label className="mt-5 block text-sm font-medium">
                Status
                <select
                  disabled={!manager}
                  value={selected.status}
                  onChange={(e) => patch(selected, { status: e.target.value as DamageReport["status"] }, "Damage status changed", `${selected.id} → ${e.target.value}`)}
                  className={field}
                >
                  <option>Open</option>
                  <option>Under review</option>
                  <option>Resolved</option>
                </select>
              </label>
              {!manager && <p className="mt-2 text-xs text-[#87949d]">Only dispatchers and admins can change status or estimates.</p>}
              {linked && (
                <div className="mt-5">
                  <button onClick={() => router.push(`/handoffs/${linked.id}`)} className="text-sm font-semibold text-[#557087] underline">
                    From {linked.type} {linked.id}
                  </button>
                  {!!linkedPhotos.length && (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {linkedPhotos.slice(0, 6).map((p, i) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={p.src} alt={p.a} title={p.a} className="h-16 w-full rounded object-cover" />
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button onClick={() => router.push(`/trailers/${selected.trailerId}`)} className="mt-5 w-full rounded-lg border py-2 text-sm">
                Open trailer {unitOf(selected.trailerId)}
              </button>
            </>
          ) : (
            <div className="grid h-full min-h-60 place-items-center text-center text-sm text-[#87949d]">
              <div>
                <Camera className="mx-auto" />
                <p className="mt-2">Select a report to review</p>
              </div>
            </div>
          )}
        </aside>
      </div>
      {create && (
        <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-[#10243e]/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">New damage report</h2>
            <label className="mt-4 block text-sm font-medium">
              Title
              <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={field} />
            </label>
            <label className="mt-3 block text-sm font-medium">
              Trailer
              <input value={draft.trailerQuery} onChange={(e) => setDraft({ ...draft, trailerQuery: e.target.value })} placeholder="Search unit or plate" className={field} />
              <select value={draft.trailerId} onChange={(e) => setDraft({ ...draft, trailerId: e.target.value })} className={field}>
                <option value="">Select trailer</option>
                {trailerOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.unit} · {t.plate}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">
                Severity
                <select value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value as DamageReport["severity"] })} className={field}>
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                </select>
              </label>
              <label className="block text-sm font-medium">
                Cost estimate ($)
                <input type="number" min="0" value={draft.cost} onChange={(e) => setDraft({ ...draft, cost: e.target.value })} className={field} />
              </label>
            </div>
            <label className="mt-3 block text-sm font-medium">
              Description
              <textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className="mt-1 min-h-20 w-full rounded-lg border p-3" />
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setCreate(false)} className="rounded-lg border px-4 py-2 text-sm">
                Cancel
              </button>
              <button onClick={add} className="rounded-lg bg-[#10243e] px-4 py-2 text-sm font-semibold text-white">
                Create
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={!!remove} title={`Delete ${remove?.id}?`} detail="The damage report will be removed from this demo." onCancel={() => setRemove(null)} onConfirm={del} />
    </Shell>
  );
}
