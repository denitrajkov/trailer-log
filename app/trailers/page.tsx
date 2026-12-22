"use client";
import { Shell } from "@/components/shell";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { data, write } from "@/lib/data/storage";
import type { Trailer } from "@/lib/data/types";
import { TrailerForm } from "@/components/trailer-form";
import { ConfirmDialog } from "@/components/confirm";
import { audit, toast } from "@/lib/data/actions";
import { getSession, canManage } from "@/lib/data/session";
import { getSettings } from "@/lib/data/settings";
import { lpLabel } from "@/lib/states";
import { TrailerCover } from "@/components/photo";
import { trailerStatusClass } from "@/lib/status";
import { openMinor } from "@/lib/issues";
import { MinorBadge } from "@/components/severity-pill";
import { withEditReplacements } from "@/lib/tires";
import { auditCompliance, hasState, stateClass, worstCompliance } from "@/lib/compliance";
import { nowMs } from "@/lib/data/ids";
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, Pencil, Trash2, ArrowUpDown } from "lucide-react";

const PAGE_SIZE = 15;
type SortKey = "unit" | "type" | "make" | "plate" | "status";

export default function TrailersPage() {
  return (
    <Shell>
      <TrailersFromUrl />
    </Shell>
  );
}

/** Reads ?status= / ?tire= (e.g. from dashboard cards); re-mounts the list when they change. */
function TrailersFromUrl() {
  const sp = useSearchParams();
  return <TrailersList key={sp.toString()} initialStatus={sp.get("status") || "All"} initialLow={sp.get("tire") === "low"} initialCompliance={sp.get("compliance") || "All"} />;
}

function TrailersList({ initialStatus, initialLow, initialCompliance }: { initialStatus: string; initialLow: boolean; initialCompliance: string }) {
  const router = useRouter();
  const [trailers, setTrailers] = useState<Trailer[]>(() => data.trailers());
  const [allIssues] = useState(() => data.issues());
  const [query, setQuery] = useState(useSearchParams().get("q") ?? "");
  const [status, setStatus] = useState(initialStatus);
  const [lowOnly, setLowOnly] = useState(initialLow);
  const [type, setType] = useState("All");
  const [compliance, setCompliance] = useState(initialCompliance);
  const [now] = useState(() => nowMs());
  const [make, setMake] = useState("All");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "unit", dir: 1 });
  const [form, setForm] = useState<Trailer | null | false>(false);
  const [remove, setRemove] = useState<Trailer | null>(null);
  const settings = getSettings();
  const canEdit = canManage(getSession().role);
  const makes = Array.from(new Set(trailers.map((t) => t.make))).sort();
  const isLow = (t: Trailer) => t.tires.some((x) => x.tread < settings.amberThreshold);

  const filtered = useMemo(
    () =>
      trailers
        .filter(
          (t) =>
            (status === "All" || t.status === status) &&
            (type === "All" || t.type === type) &&
            (compliance === "All" || hasState(t, compliance === "Expiring soon" ? "soon" : compliance === "Expired" ? "expired" : "missing", settings, now)) &&
            (make === "All" || t.make === make) &&
            (!lowOnly || t.tires.some((x) => x.tread < settings.amberThreshold)) &&
            (!query || `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(query.toLowerCase())),
        )
        .sort((a, b) => sort.dir * String(a[sort.key]).localeCompare(String(b[sort.key]), undefined, { numeric: true })),
    [trailers, status, type, make, query, sort, lowOnly, settings, compliance, now],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const save = (t: Trailer) => {
    const current = data.trailers();
    const exists = current.some((x) => x.id === t.id);
    const before = current.find((x) => x.id === t.id);
    t = withEditReplacements(before, t, getSession().name);
    const next = exists ? current.map((x) => (x.id === t.id ? t : x)) : [t, ...current];
    if (!write("trailers", next)) return;
    setTrailers(next);
    setForm(false);
    audit(exists ? "Trailer updated" : "Trailer created", t.unit, `/trailers/${t.id}`);
    auditCompliance(before, t);
    toast(exists ? `${t.unit} updated` : `${t.unit} added to the fleet`);
  };
  const removeTrailer = () => {
    if (!remove) return;
    if (remove.status === "Checked Out") {
      setRemove(null);
      return toast(`${remove.unit} is checked out. Check it in before deleting.`, "error");
    }
    const next = trailers.filter((t) => t.id !== remove.id);
    if (!write("trailers", next)) return;
    setTrailers(next);
    audit("Trailer deleted", remove.unit);
    toast(`${remove.unit} deleted`);
    setRemove(null);
  };
  const filterSelect = (value: string, set: (v: string) => void, options: string[], label: string) => (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => {
        set(e.target.value);
        setPage(1);
      }}
      className="h-10 rounded-lg border px-3 text-sm"
    >
      <option value="All">{label}: All</option>
      {options.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
  const columns: [SortKey, string, string][] = [
    ["unit", "Unit", "px-6 py-3"],
    ["type", "Type", ""],
    ["make", "Make / model", ""],
    ["plate", "Plate", ""],
    ["status", "Status", ""],
  ];

  return (
    <>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">Fleet</p>
          <h1 className="mt-1 text-[28px] font-bold text-navy">
            Trailers <span className="text-base font-normal text-muted">({filtered.length})</span>
          </h1>
        </div>
        {canEdit && (
          <button onClick={() => setForm(null)} className="rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white">
            + Add trailer
          </button>
        )}
      </div>
      <div className="mt-6 rounded-xl border border-line bg-white">
        <div className="grid grid-cols-2 gap-2 border-b p-4 sm:grid-cols-4 xl:grid-cols-[minmax(180px,1fr)_repeat(4,minmax(120px,auto))]">
          <div className="col-span-full flex h-11 min-w-0 items-center gap-2 rounded-lg border px-3 xl:col-span-1">
            <Search size={16} className="text-muted" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search unit, VIN or plate"
              className="w-full text-sm outline-none"
            />
          </div>
          {filterSelect(status, setStatus, ["In Yard", "Checked Out", "Damaged"], "Status")}
          {filterSelect(type, setType, ["Dry Van", "Reefer"], "Type")}
          {filterSelect(make, setMake, makes, "Make")}
          {filterSelect(compliance, setCompliance, ["Expiring soon", "Expired", "Missing"], "Compliance")}
        </div>
        {lowOnly && (
          <div className="flex items-center justify-between border-b bg-warn-soft px-6 py-2 text-sm text-warn-ink">
            Showing trailers with a tire below {settings.amberThreshold}/32
            <button onClick={() => setLowOnly(false)} className="font-semibold underline">
              Clear
            </button>
          </div>
        )}
        {rows.length ? (
          <div tabIndex={0} className="record-list trailers-list overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b bg-panel text-xs uppercase text-muted">
                <tr>
                  {columns.map(([k, label, cls]) => (
                    <th key={k} className={cls}>
                      <button
                        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : 1 }))}
                        className="inline-flex items-center gap-1 uppercase"
                      >
                        {label}
                        <ArrowUpDown size={12} className={sort.key === k ? "text-navy" : "opacity-40"} />
                      </button>
                    </th>
                  ))}
                  <th>Compliance</th>
                  <th>VIN</th>
                  <th>Tire alert</th>
                  {canEdit && <th className="px-6 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} onClick={() => router.push(`/trailers/${t.id}`)} className="cursor-pointer border-b text-sm last:border-0 hover:bg-accent-soft">
                    <td data-field="Unit" className="px-6 py-3 font-bold text-navy">
                      <button className="flex items-center gap-3" type="button">
                        <TrailerCover src={t.cover} alt={t.unit} className="h-9 w-12" />
                        {t.unit}
                      </button>
                    </td>
                    <td data-field="Type">{t.type}</td>
                    <td data-field="Make / model">
                      {t.make}
                      <span className="block text-xs text-muted">
                        {t.model} · {t.year}
                      </span>
                    </td>
                    <td data-field="Plate">{lpLabel(t.plate, t.plateState)}</td>
                    <td data-field="Status">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${trailerStatusClass[t.status]}`}>{t.status}</span>
                      <span className="ml-2"><MinorBadge count={openMinor(allIssues, t.id).length} /></span>
                    </td>
                    <td data-field="Compliance">
                      {(() => {
                        const w = worstCompliance(t, settings, now);
                        return <span data-testid="compliance-pill" data-state={w.state} className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${stateClass[w.state]}`}>{w.text}</span>;
                      })()}
                    </td>
                    <td data-field="VIN" className="font-mono text-xs text-secondary">{t.vin}</td>
                    <td data-field="Tires">{isLow(t) ? <span className="text-xs font-semibold text-danger-ink">Low tread</span> : <span className="text-xs text-muted">Clear</span>}</td>
                    {canEdit && (
                      <td data-field="Actions" className="px-6 text-right">
                        <button
                          aria-label={`Edit ${t.unit}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setForm(t);
                          }}
                          className="mr-2 rounded p-2 hover:bg-tint"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          aria-label={`Delete ${t.unit}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRemove(t);
                          }}
                          className="rounded p-2 text-danger-ink hover:bg-danger-soft"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center">
            <SlidersHorizontal className="mx-auto text-muted" />
            <p className="mt-3 font-semibold">No trailers found</p>
            <p className="mt-1 text-sm text-muted">Try clearing filters{canEdit ? " or add a trailer" : ""}.</p>
          </div>
        )}
        <div className="flex items-center justify-between border-t px-6 py-3 text-sm text-muted">
          <span>{filtered.length ? `${(current - 1) * PAGE_SIZE + 1}–${Math.min(current * PAGE_SIZE, filtered.length)} of ${filtered.length}` : "0 trailers"}</span>
          <div className="flex items-center gap-1">
            <span className="mr-2">
              Page {current} / {pages}
            </span>
            <button aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)} className="rounded border p-2 disabled:opacity-40">
              <ChevronLeft size={16} />
            </button>
            <button aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)} className="rounded border p-2 disabled:opacity-40">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
      {form !== false && <TrailerForm trailer={form || undefined} onClose={() => setForm(false)} onSave={save} />}
      <ConfirmDialog
        open={!!remove}
        title={`Delete ${remove?.unit}?`}
        detail="This removes the trailer and its QR detail record. Handoff history is kept."
        onCancel={() => setRemove(null)}
        onConfirm={removeTrailer}
      />
    </>
  );
}
