"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { Driver } from "@/lib/data/types";
import { audit, toast } from "@/lib/data/actions";
import { getSession } from "@/lib/data/session";
import { initialsOf, newId } from "@/lib/data/ids";
import { ConfirmDialog } from "@/components/confirm";
import { Plus, Pencil, Trash2, Phone, Truck, Search } from "lucide-react";
import { useRouter } from "next/navigation";

export default function DriversPage() {
  const router = useRouter();
  const [drivers, setDrivers] = useState<Driver[]>(() => data.drivers());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<Driver | null | false>(false);
  const [remove, setRemove] = useState<Driver | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<Driver["status"]>("Active");
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const trailers = data.trailers();
  const selected = drivers.find((d) => d.id === selectedId) ?? null;
  const unitOf = (id?: string) => trailers.find((t) => t.id === id)?.unit;

  const openForm = (d: Driver | null) => {
    setForm(d);
    setName(d?.name ?? "");
    setPhone(d?.phone ?? "");
    setStatus(d?.status ?? "Active");
  };
  const save = () => {
    if (!name.trim() || !phone.trim()) return toast("Name and phone number are required", "error");
    const d: Driver = form
      ? { ...form, name: name.trim(), phone: phone.trim(), status, initials: initialsOf(name) }
      : { company_id: getSession().company_id, id: newId("d"), name: name.trim(), phone: phone.trim(), status, initials: initialsOf(name) };
    const next = form ? drivers.map((x) => (x.id === d.id ? d : x)) : [d, ...drivers];
    if (!write("drivers", next)) return;
    setDrivers(next);
    setSelectedId(d.id);
    setForm(false);
    audit(form ? "Driver updated" : "Driver created", d.name);
    toast(form ? "Driver updated" : "Driver added");
  };
  const del = () => {
    if (!remove) return;
    if (remove.currentTrailerId) {
      setRemove(null);
      return toast(`${remove.name} still has ${unitOf(remove.currentTrailerId) ?? "a trailer"} checked out.`, "error");
    }
    const next = drivers.filter((d) => d.id !== remove.id);
    if (!write("drivers", next)) return;
    setDrivers(next);
    audit("Driver deleted", remove.name);
    toast("Driver deleted");
    setRemove(null);
    setSelectedId(null);
  };

  const list = drivers.filter((d) => `${d.name} ${d.phone}`.toLowerCase().includes(q.toLowerCase()));
  const history = selected ? data.handoffs().filter((h) => h.driverId === selected.id) : [];
  const field = "mt-1 h-10 w-full rounded-lg border px-3";

  return (
    <Shell>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-[#87949d]">People</p>
          <h1 className="mt-1 text-[28px] font-semibold text-[#10243e]">
            Drivers <span className="text-base font-normal text-[#96a1a8]">({drivers.length})</span>
          </h1>
        </div>
        <button onClick={() => openForm(null)} className="flex items-center gap-2 rounded-lg bg-[#10243e] px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} />
          Add driver
        </button>
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
        <section className="overflow-hidden rounded-xl border bg-white">
          <div className="flex h-14 items-center gap-2 border-b px-4">
            <Search size={16} className="text-[#9aa4aa]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or phone" className="w-full text-sm outline-none" />
          </div>
          <div className="max-h-[640px] overflow-y-auto">
            {list.length ? (
              list.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    setSelectedId(d.id);
                    setShowAll(false);
                  }}
                  className={`flex w-full items-center gap-3 border-b p-4 text-left last:border-0 ${selectedId === d.id ? "bg-[#f4f7fa]" : "hover:bg-[#fafbfc]"}`}
                >
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-[#dfe8ef] text-xs font-bold">{d.initials}</div>
                  <div className="flex-1">
                    <p className="font-semibold">{d.name}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-[#87949d]">
                      <Phone size={12} />
                      {d.phone}
                      {d.currentTrailerId && <span className="ml-2">· {unitOf(d.currentTrailerId)}</span>}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-xs ${d.status === "Active" ? "bg-green-50 text-green-700" : "bg-[#edf0f2] text-[#6f7b82]"}`}>{d.status}</span>
                </button>
              ))
            ) : (
              <div className="p-12 text-center text-sm text-[#87949d]">No drivers found</div>
            )}
          </div>
        </section>
        <aside className="rounded-xl border bg-white p-5">
          {selected ? (
            <>
              <div className="flex items-start justify-between">
                <div className="flex gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-full bg-[#dfe8ef] font-bold">{selected.initials}</div>
                  <div>
                    <h2 className="text-lg font-semibold">{selected.name}</h2>
                    <p className="text-xs text-[#87949d]">{selected.status}</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button aria-label="Edit driver" onClick={() => openForm(selected)} className="rounded p-2 hover:bg-[#edf3f8]">
                    <Pencil size={15} />
                  </button>
                  <button aria-label="Delete driver" onClick={() => setRemove(selected)} className="rounded p-2 text-red-600 hover:bg-red-50">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <div className="mt-5 rounded-lg bg-[#f7f9fa] p-4">
                <p className="text-xs text-[#87949d]">Current trailer</p>
                {selected.currentTrailerId ? (
                  <button onClick={() => router.push(`/trailers/${selected.currentTrailerId}`)} className="mt-1 flex items-center gap-2 font-semibold underline">
                    <Truck size={16} />
                    {unitOf(selected.currentTrailerId) ?? "Assigned"}
                  </button>
                ) : (
                  <p className="mt-1 flex items-center gap-2 font-semibold">
                    <Truck size={16} />
                    No trailer assigned
                  </p>
                )}
              </div>
              <p className="mt-5 text-sm">
                <b>Phone:</b> {selected.phone}
              </p>
              <div className="mt-5">
                <p className="text-xs font-semibold text-[#87949d]">Handoff history ({history.length})</p>
                <div className="mt-2 space-y-2">
                  {(showAll ? history : history.slice(0, 8)).map((h) => (
                    <button key={h.id} onClick={() => router.push(`/handoffs/${h.id}`)} className="flex w-full justify-between rounded-lg border p-3 text-left text-sm hover:bg-[#f7f9fa]">
                      <span>
                        <b>{h.type}</b> · {unitOf(h.trailerId) || h.trailerId}
                      </span>
                      <span className="text-xs text-[#87949d]">{new Date(h.date).toLocaleDateString("en-US")}</span>
                    </button>
                  ))}
                  {!history.length && <p className="text-sm text-[#87949d]">No handoffs yet</p>}
                  {history.length > 8 && (
                    <button onClick={() => setShowAll(!showAll)} className="text-sm text-[#557087] underline">
                      {showAll ? "Show fewer" : `Show all ${history.length}`}
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="grid h-64 place-items-center text-sm text-[#87949d]">Select a driver</div>
          )}
        </aside>
      </div>
      {form !== false && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-[#10243e]/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{form ? "Edit driver" : "Add driver"}</h2>
            <label className="mt-4 block text-sm font-medium">
              Full name
              <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </label>
            <label className="mt-3 block text-sm font-medium">
              Phone
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
            </label>
            <label className="mt-3 block text-sm font-medium">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as Driver["status"])} className={field}>
                <option>Active</option>
                <option>Off duty</option>
              </select>
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setForm(false)} className="rounded-lg border px-4 py-2 text-sm">
                Cancel
              </button>
              <button onClick={save} className="rounded-lg bg-[#10243e] px-4 py-2 text-sm font-semibold text-white">
                Save driver
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={!!remove} title={`Delete ${remove?.name}?`} detail="This removes the driver from demo data. Handoff history is kept." onCancel={() => setRemove(null)} onConfirm={del} />
    </Shell>
  );
}
