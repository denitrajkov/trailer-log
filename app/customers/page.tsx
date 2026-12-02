"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { Customer } from "@/lib/data/types";
import { audit, toast } from "@/lib/data/actions";
import { getSession } from "@/lib/data/session";
import { newId } from "@/lib/data/ids";
import { money } from "@/lib/format";
import { ConfirmDialog } from "@/components/confirm";
import { Plus, Pencil, Trash2, Search } from "lucide-react";

const blank = { name: "", contact: "", phone: "", email: "", address: "" };

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>(() => data.customers());
  const [handoffs] = useState(() => data.handoffs());
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Customer | null | false>(false);
  const [draft, setDraft] = useState(blank);
  const [remove, setRemove] = useState<Customer | null>(null);

  const stats = (id: string) => {
    const mine = handoffs.filter((h) => h.rental?.customerId === id);
    return {
      open: mine.filter((h) => h.type === "Start inspection" && h.state === "Open").length,
      billed: mine.reduce((s, h) => s + (h.charges?.total ?? 0), 0),
    };
  };
  const openForm = (c: Customer | null) => {
    setForm(c);
    setDraft(c ? { name: c.name, contact: c.contact, phone: c.phone, email: c.email, address: c.address } : blank);
  };
  const save = () => {
    if (!draft.name.trim()) return toast("Customer name is required", "error");
    if (draft.email && !/^\S+@\S+\.\S+$/.test(draft.email)) return toast("Enter a valid email", "error");
    if (customers.some((c) => c.name.toLowerCase() === draft.name.trim().toLowerCase() && c.id !== (form || null)?.id)) return toast("A customer with that name already exists", "error");
    const c: Customer = form ? { ...form, ...draft, name: draft.name.trim() } : { company_id: getSession().company_id, id: newId("c"), ...draft, name: draft.name.trim() };
    const next = form ? customers.map((x) => (x.id === c.id ? c : x)) : [c, ...customers];
    if (!write("customers", next)) return;
    setCustomers(next);
    setForm(false);
    audit(form ? "Customer updated" : "Customer created", c.name, "/customers");
    toast(form ? "Customer updated" : "Customer added");
  };
  const del = () => {
    if (!remove) return;
    if (stats(remove.id).open) {
      setRemove(null);
      return toast(`${remove.name} has open rentals and cannot be deleted.`, "error");
    }
    const next = customers.filter((c) => c.id !== remove.id);
    if (write("customers", next)) {
      setCustomers(next);
      audit("Customer deleted", remove.name);
      toast("Customer deleted");
    }
    setRemove(null);
  };
  const list = customers.filter((c) => `${c.name} ${c.contact} ${c.email} ${c.phone}`.toLowerCase().includes(q.toLowerCase()));
  const field = "mt-1 h-10 w-full rounded-lg border px-3";

  return (
    <Shell>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-[#87949d]">Rentals</p>
          <h1 className="mt-1 text-[28px] font-semibold text-[#10243e]">
            Customers <span className="text-base font-normal text-[#96a1a8]">({customers.length})</span>
          </h1>
        </div>
        <button onClick={() => openForm(null)} className="flex items-center gap-2 rounded-lg bg-[#10243e] px-4 py-2.5 text-sm font-semibold text-white">
          <Plus size={16} />
          Add customer
        </button>
      </div>
      <div className="mt-6 overflow-hidden rounded-xl border bg-white">
        <div className="flex h-14 items-center gap-2 border-b px-4">
          <Search size={16} className="text-[#9aa4aa]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, contact or email" className="w-full text-sm outline-none" />
        </div>
        {list.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-[#fafbfc] text-xs text-[#87949d]">
                <tr>
                  <th className="px-5 py-3">Customer</th>
                  <th>Contact</th>
                  <th>Phone / email</th>
                  <th>Open rentals</th>
                  <th>Billed</th>
                  <th className="px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => {
                  const s = stats(c.id);
                  return (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="px-5 py-4">
                        <p className="font-semibold">{c.name}</p>
                        <p className="text-xs text-[#87949d]">{c.address}</p>
                      </td>
                      <td>{c.contact}</td>
                      <td>
                        {c.phone}
                        <span className="block text-xs text-[#87949d]">{c.email}</span>
                      </td>
                      <td>{s.open}</td>
                      <td>{money(s.billed)}</td>
                      <td className="px-5 text-right">
                        <button aria-label={`Edit ${c.name}`} onClick={() => openForm(c)} className="mr-2 rounded p-2 hover:bg-[#edf3f8]">
                          <Pencil size={15} />
                        </button>
                        <button aria-label={`Delete ${c.name}`} onClick={() => setRemove(c)} className="rounded p-2 text-red-600 hover:bg-red-50">
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center text-sm text-[#87949d]">No customers found</div>
        )}
      </div>
      {form !== false && (
        <div className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-[#10243e]/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{form ? "Edit customer" : "Add customer"}</h2>
            {(
              [
                ["name", "Company name"],
                ["contact", "Contact person"],
                ["phone", "Phone"],
                ["email", "Email"],
                ["address", "Address"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="mt-3 block text-sm font-medium">
                {label}
                <input value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className={field} />
              </label>
            ))}
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setForm(false)} className="rounded-lg border px-4 py-2 text-sm">
                Cancel
              </button>
              <button onClick={save} className="rounded-lg bg-[#10243e] px-4 py-2 text-sm font-semibold text-white">
                Save customer
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={!!remove} title={`Delete ${remove?.name}?`} detail="Past rentals keep the customer name." onCancel={() => setRemove(null)} onConfirm={del} />
    </Shell>
  );
}
