"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { DemoUser, UserRole } from "@/lib/data/types";
import { getSettings, saveSettings } from "@/lib/data/settings";
import { audit, toast } from "@/lib/data/actions";
import { getSession, setSession } from "@/lib/data/session";
import { initialsOf, newId } from "@/lib/data/ids";
import { ConfirmDialog } from "@/components/confirm";
import { Plus, Trash2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";

export default function SettingsPage() {
  const [users, setUsers] = useState<DemoUser[]>(() => data.users());
  const [settings, setSettings] = useState(() => getSettings());
  const [remove, setRemove] = useState<DemoUser | null>(null);
  const [form, setForm] = useState<DemoUser | null | false>(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("Dispatcher / Safety");
  const [newAngle, setNewAngle] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const me = getSession();
  const router = useRouter();

  const save = () => {
    if (!settings.companyName.trim()) return toast("Company name is required", "error");
    if (!(settings.greenThreshold > settings.amberThreshold && settings.amberThreshold >= 0)) return toast("Green threshold must be higher than amber, and amber 0 or more", "error");
    if (!settings.photoAngles.length) return toast("Keep at least one required photo angle", "error");
    if (saveSettings(settings)) {
      audit("Settings updated", "Company, tread thresholds or photo angles changed");
      toast("Settings saved");
    }
  };
  const addAngle = () => {
    const a = newAngle.trim();
    if (!a) return;
    if (settings.photoAngles.some((x) => x.toLowerCase() === a.toLowerCase())) return toast("That angle already exists", "error");
    setSettings({ ...settings, photoAngles: [...settings.photoAngles, a] });
    setNewAngle("");
  };
  const openForm = (u: DemoUser | null) => {
    setForm(u);
    setName(u?.name ?? "");
    setEmail(u?.email ?? "");
    setRole(u?.role ?? "Dispatcher / Safety");
  };
  const saveUser = () => {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email)) return toast("Enter a valid name and email", "error");
    if (users.some((x) => x.email.toLowerCase() === email.toLowerCase() && x.id !== (form || null)?.id)) return toast("That email is already in use", "error");
    if (form && form.role === "Admin" && role !== "Admin" && users.filter((x) => x.role === "Admin").length === 1) return toast("Keep at least one admin", "error");
    const u: DemoUser = form
      ? { ...form, name: name.trim(), email: email.trim(), role, initials: initialsOf(name) }
      : { id: newId("u"), company_id: me.company_id, name: name.trim(), email: email.trim(), role, initials: initialsOf(name) };
    const next = form ? users.map((x) => (x.id === u.id ? u : x)) : [...users, u];
    if (!write("users", next)) return;
    setUsers(next);
    setForm(false);
    if (u.id === me.id) setSession(u);
    audit(form ? "User updated" : "User created", `${u.email} (${u.role})`);
    toast(form ? "User updated" : "User added");
  };
  const del = () => {
    if (!remove) return;
    if (remove.id === me.id) {
      setRemove(null);
      return toast("You cannot delete the account you are signed in with", "error");
    }
    if (remove.role === "Admin" && users.filter((x) => x.role === "Admin").length === 1) {
      setRemove(null);
      return toast("Keep at least one admin", "error");
    }
    const next = users.filter((u) => u.id !== remove.id);
    if (!write("users", next)) return;
    setUsers(next);
    audit("User deleted", remove.email);
    toast("User deleted");
    setRemove(null);
  };
  const reset = () => {
    data.reset();
    router.replace("/login");
  };
  const field = "mt-1 h-10 w-full rounded-lg border px-3";

  return (
    <Shell>
      <h1 className="text-[28px] font-semibold text-[#10243e]">Settings</h1>
      <div className="mt-6 grid gap-5 xl:grid-cols-2">
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Company profile & tread thresholds</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Company name
              <input value={settings.companyName} onChange={(e) => setSettings({ ...settings, companyName: e.target.value })} className={field} />
            </label>
            <label className="text-sm font-medium">
              Location
              <input value={settings.location} onChange={(e) => setSettings({ ...settings, location: e.target.value })} className={field} />
            </label>
            <label className="text-sm font-medium">
              Green tread threshold (/32)
              <input type="number" min="0" max="32" value={settings.greenThreshold} onChange={(e) => setSettings({ ...settings, greenThreshold: Number(e.target.value) })} className={field} />
            </label>
            <label className="text-sm font-medium">
              Amber tread threshold (/32)
              <input type="number" min="0" max="32" value={settings.amberThreshold} onChange={(e) => setSettings({ ...settings, amberThreshold: Number(e.target.value) })} className={field} />
            </label>
          </div>
          <p className="mt-2 text-xs text-[#87949d]">
            Tread at or above green is good, at or above amber is a warning, below amber is a low-tread alert.
          </p>
        </section>
        <section className="rounded-xl border bg-white p-5">
          <div className="flex justify-between">
            <h2 className="font-semibold">Required photo angles</h2>
            <span className="text-xs text-[#87949d]">{settings.photoAngles.length} angles</span>
          </div>
          <div className="mt-4 space-y-2">
            {settings.photoAngles.map((a, i) => (
              <div key={a} className="flex h-10 items-center justify-between rounded-lg border px-3 text-sm">
                <span>{a}</span>
                <button aria-label={`Remove ${a}`} onClick={() => setSettings({ ...settings, photoAngles: settings.photoAngles.filter((_, j) => j !== i) })} className="text-red-500">
                  ×
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <input
              value={newAngle}
              onChange={(e) => setNewAngle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addAngle()}
              placeholder="Add an angle, e.g. Landing gear"
              className="h-10 flex-1 rounded-lg border px-3 text-sm"
            />
            <button onClick={addAngle} className="rounded-lg border px-3 text-sm">
              Add
            </button>
          </div>
        </section>
      </div>
      <button onClick={save} className="mt-5 rounded-lg bg-[#10243e] px-5 py-2.5 text-sm font-semibold text-white">
        Save settings
      </button>
      <section className="mt-5 rounded-xl border bg-white">
        <div className="flex items-center justify-between border-b p-5">
          <div>
            <h2 className="font-semibold">Users & roles</h2>
            <p className="mt-1 text-xs text-[#87949d]">Manage {settings.companyName} access</p>
          </div>
          <button onClick={() => openForm(null)} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <Plus size={15} />
            Add user
          </button>
        </div>
        {users.map((u) => (
          <div key={u.id} className="flex items-center gap-3 border-b px-5 py-4 last:border-0">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-[#dfe8ef] text-xs font-bold">{u.initials}</div>
            <div className="flex-1">
              <p className="text-sm font-semibold">
                {u.name}
                {u.id === me.id && <span className="ml-2 text-xs font-normal text-[#87949d]">(you)</span>}
              </p>
              <p className="text-xs text-[#87949d]">{u.email}</p>
            </div>
            <span className="rounded-full bg-[#edf3f8] px-2.5 py-1 text-xs">{u.role}</span>
            <button aria-label={`Edit ${u.name}`} onClick={() => openForm(u)} className="rounded p-2 hover:bg-[#edf3f8]">
              <Pencil size={15} />
            </button>
            <button aria-label={`Delete ${u.name}`} onClick={() => setRemove(u)} className="rounded p-2 text-red-600 hover:bg-red-50">
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </section>
      <section className="mt-5 rounded-xl border border-red-100 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-[#8b3f3f]">Reset demo data</h2>
            <p className="mt-1 text-sm text-[#87949d]">Restore all seeded trailers, drivers, reports, users and settings, and sign out.</p>
          </div>
          <button onClick={() => setResetOpen(true)} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700">
            Reset demo data
          </button>
        </div>
      </section>
      {form !== false && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-[#10243e]/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{form ? "Edit user" : "Add user"}</h2>
            <label className="mt-4 block text-sm">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </label>
            <label className="mt-3 block text-sm">
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            </label>
            <label className="mt-3 block text-sm">
              Role
              <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className={field}>
                <option>Admin</option>
                <option>Dispatcher / Safety</option>
                <option>Driver</option>
              </select>
            </label>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setForm(false)} className="rounded-lg border px-4 py-2 text-sm">
                Cancel
              </button>
              <button onClick={saveUser} className="rounded-lg bg-[#10243e] px-4 py-2 text-sm font-semibold text-white">
                Save user
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={!!remove} title={`Delete ${remove?.name}?`} detail="This removes the user from demo data." onCancel={() => setRemove(null)} onConfirm={del} />
      <ConfirmDialog open={resetOpen} title="Reset all demo data?" detail="All changes made in this browser will be lost and you will be signed out." confirmLabel="Reset" onCancel={() => setResetOpen(false)} onConfirm={reset} />
    </Shell>
  );
}
