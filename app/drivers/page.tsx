"use client";
import { Field, InvalidSummary, useAttempt } from "@/components/field";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { Driver } from "@/lib/data/types";
import { audit, toast } from "@/lib/data/actions";
import { getSession } from "@/lib/data/session";
import { initialsOf, newId } from "@/lib/data/ids";
import { ConfirmDialog } from "@/components/confirm";
import { driverCharges } from "@/lib/review";
import { driverIssueCharges } from "@/lib/issues";
import { money } from "@/lib/format";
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
  /** One open rental per driver: the trailer comes from the open Check-out, not from a copied field. */
  const rental = (id: string) => data.openRental(id);
  const rentStatus = (d: Driver) => (rental(d.id) ? "On rent" : d.status === "Off duty" ? "Off duty" : "Available");

  const att = useAttempt();
  const DE: Record<string, string> = {};
  if (!name.trim()) DE.name = "Full name is required";
  if (!phone.trim()) DE.phone = "Phone number is required";
  const derr = (k: string) => (att.attempted ? DE[k] : undefined);
  const openForm = (d: Driver | null) => {
    att.reset();
    setForm(d);
    setName(d?.name ?? "");
    setPhone(d?.phone ?? "");
    setStatus(d?.status ?? "Active");
  };
  const save = () => {
    att.attempt(Object.keys(DE).length > 0);
    if (Object.keys(DE).length) return;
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
    const open = rental(remove.id);
    if (open) {
      setRemove(null);
      return toast(`${remove.name} still has ${unitOf(open.handoff.trailerId) ?? "a trailer"} checked out.`, "error");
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
  const charged = selected ? driverCharges(data.handoffs(), selected.id) : null;
  const dmgCharged = selected ? driverIssueCharges(data.issues(), selected.id) : null;
  const chargeTotal = (charged?.total ?? 0) + (dmgCharged?.total ?? 0);
  const chargeCount = (charged?.list.length ?? 0) + (dmgCharged?.list.length ?? 0);
  const history = selected ? data.handoffs().filter((h) => h.driverId === selected.id) : [];
  const field = "mt-1 h-10 w-full rounded-lg border px-3";

  return (
    <Shell>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">People</p>
          <h1 className="mt-1 text-[28px] font-bold text-navy">
            Drivers <span className="text-base font-normal text-muted">({drivers.length})</span>
          </h1>
        </div>
        <button onClick={() => openForm(null)} className="flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} />
          Add driver
        </button>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="overflow-hidden rounded-xl border bg-white">
          <div className="flex h-14 items-center gap-2 border-b px-4">
            <Search size={16} className="text-muted" />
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
                  className={`flex w-full items-center gap-3 border-b p-4 text-left last:border-0 ${selectedId === d.id ? "bg-panel" : "hover:bg-accent-soft"}`}
                >
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-tint text-xs font-bold">{d.initials}</div>
                  <div className="flex-1">
                    <p className="font-semibold">{d.name}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                      <Phone size={12} />
                      {d.phone}
                      {rental(d.id) && <span className="ml-2">· {unitOf(rental(d.id)!.handoff.trailerId)}</span>}
                    </p>
                  </div>
                  <span data-testid="driver-status" className={`rounded-full px-2 py-1 text-xs font-semibold ${rentStatus(d) === "On rent" ? "bg-info-soft text-info-ink" : rentStatus(d) === "Available" ? "bg-ok-soft text-ok-ink" : "bg-tint text-secondary"}`}>{rentStatus(d)}</span>
                </button>
              ))
            ) : (
              <div className="p-12 text-center text-sm text-muted">No drivers found</div>
            )}
          </div>
        </section>
        <aside className="rounded-xl border bg-white p-6">
          {selected ? (
            <>
              <div className="flex items-start justify-between">
                <div className="flex gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-full bg-tint font-bold">{selected.initials}</div>
                  <div>
                    <h2 className="text-lg font-semibold">{selected.name}</h2>
                    <p className="text-xs text-muted">{rentStatus(selected)}</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button aria-label="Edit driver" onClick={() => openForm(selected)} className="rounded p-2 hover:bg-tint">
                    <Pencil size={15} />
                  </button>
                  <button aria-label="Delete driver" onClick={() => setRemove(selected)} className="rounded p-2 text-danger-ink hover:bg-danger-soft">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <div className="mt-6 rounded-lg bg-panel p-4">
                <p className="text-xs text-muted">Current trailer</p>
                {rental(selected.id) ? (
                  <button data-testid="driver-trailer" onClick={() => router.push(`/trailers/${rental(selected.id)!.handoff.trailerId}`)} className="mt-1 flex items-center gap-2 font-semibold underline">
                    <Truck size={16} />
                    {unitOf(rental(selected.id)!.handoff.trailerId) ?? "Assigned"}
                  </button>
                ) : (
                  <p className="mt-1 flex items-center gap-2 font-semibold">
                    <Truck size={16} />
                    No trailer assigned
                  </p>
                )}
              </div>
              <p className="mt-6 text-sm">
                <b>Phone:</b> {selected.phone}
              </p>
              <div data-testid="driver-charges" className="mt-6 rounded-lg border border-danger-line bg-danger-soft/40 p-4">
                <p className="text-xs font-semibold text-danger-ink">Driver charges</p>
                <p className="mt-1 text-2xl font-bold text-navy">{money(chargeTotal)}</p>
                <p className="text-xs text-muted">{chargeCount ? `${chargeCount} charge${chargeCount === 1 ? "" : "s"}` : "No driver charges"}</p>
                {dmgCharged?.list.map((i) => (
                  <button key={i.id} data-testid="driver-charge-row" onClick={() => router.push(`/handoffs/${i.responsibility?.handoffId ?? i.handoffId}`)} className="mt-2 flex w-full justify-between rounded-md bg-white px-3 py-2 text-left text-sm hover:bg-accent-soft">
                    <span>
                      <b>{unitOf(i.trailerId) || i.trailerId}</b> · {i.item} ({i.severity.toUpperCase()}) · {new Date(i.responsibility?.at ?? i.reportedAt).toLocaleDateString("en-US")}
                      <span className="block text-xs text-muted">{i.id}</span>
                    </span>
                    <span className="font-semibold">{money(i.responsibility?.amount ?? 0)}</span>
                  </button>
                ))}
                {charged?.list.map((h) => (
                  <button key={h.id} onClick={() => router.push(`/handoffs/${h.id}`)} className="mt-2 flex w-full justify-between rounded-md bg-white px-3 py-2 text-left text-sm hover:bg-accent-soft">
                    <span>
                      <b>{unitOf(h.trailerId) || h.trailerId}</b> · {new Date(h.date).toLocaleDateString("en-US")}
                      <span className="block text-xs text-muted">{h.review?.reason}</span>
                    </span>
                    <span className="font-semibold">{money(h.review?.amount ?? 0)}</span>
                  </button>
                ))}
              </div>
              <div className="mt-6">
                <p className="text-xs font-semibold text-muted">Handoff history ({history.length})</p>
                <div className="mt-2 space-y-2">
                  {(showAll ? history : history.slice(0, 8)).map((h) => (
                    <button key={h.id} onClick={() => router.push(`/handoffs/${h.id}`)} className="flex w-full justify-between rounded-lg border p-3 text-left text-sm hover:bg-accent-soft">
                      <span>
                        <b>{h.type}</b> · {unitOf(h.trailerId) || h.trailerId}
                      </span>
                      <span className="text-xs text-muted">{new Date(h.date).toLocaleDateString("en-US")}</span>
                    </button>
                  ))}
                  {!history.length && <p className="text-sm text-muted">No handoffs yet</p>}
                  {history.length > 8 && (
                    <button onClick={() => setShowAll(!showAll)} className="text-sm text-link underline">
                      {showAll ? "Show fewer" : `Show all ${history.length}`}
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="grid h-64 place-items-center text-sm text-muted">Select a driver</div>
          )}
        </aside>
      </div>
      {form !== false && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-navy/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{form ? "Edit driver" : "Add driver"}</h2>
            <Field label="Full name" required error={derr("name")} className="mt-4">
              <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </Field>
            <Field label="Phone" required error={derr("phone")} className="mt-3">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
            </Field>
            <label className="mt-3 block text-sm font-medium">
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as Driver["status"])} className={field}>
                <option>Active</option>
                <option>Off duty</option>
              </select>
            </label>
            <div className="mt-6 flex items-center justify-end gap-3">
              {att.attempted && Object.keys(DE).length > 0 && <span className="mr-auto"><InvalidSummary count={Object.keys(DE).length} /></span>}
              <button onClick={() => setForm(false)} className="rounded-lg border px-4 py-2 text-sm">
                Cancel
              </button>
              <button onClick={save} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">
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
