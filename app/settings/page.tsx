"use client";
import { ErrorText, Field, InvalidSummary, useAttempt } from "@/components/field";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { DemoUser, UserRole } from "@/lib/data/types";
import { getSettings, saveSettings, type DemoSettings } from "@/lib/data/settings";
import { itemSeverity, type ChecklistItem } from "@/lib/data/defaults";
import { DEFAULT_AGREEMENT, DEFAULT_CHARGES_TEXT, DEFAULT_CHECKLIST, DEFAULT_PENDING_TEXT } from "@/lib/data/defaults";
import { audit, toast } from "@/lib/data/actions";
import { getSession, setSession } from "@/lib/data/session";
import { initialsOf, newId } from "@/lib/data/ids";
import { ConfirmDialog } from "@/components/confirm";
import { Plus, Trash2, Pencil, ArrowUp, ArrowDown, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { FEATURES } from "@/lib/features";

const field = "mt-1 h-10 w-full rounded-lg border px-3";
const TIME_ZONES = ["America/Chicago", "America/New_York", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "UTC"];
const card = "rounded-xl border bg-white p-6";

/** A list of strings with add / remove (departments, yards, photo angles). */
function StringList({ title, items, onChange, placeholder, min = 1 }: { title: string; items: string[]; onChange: (v: string[]) => void; placeholder: string; min?: number }) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (!v) return;
    if (items.some((x) => x.toLowerCase() === v.toLowerCase())) return toast("That entry already exists", "error");
    onChange([...items, v]);
    setText("");
  };
  return (
    <section className={card}>
      <div className="flex justify-between">
        <h2 className="text-lg font-semibold text-navy">{title}</h2>
        <span className="text-xs text-muted">{items.length}</span>
      </div>
      <div className="mt-4 space-y-2">
        {items.map((a, i) => (
          <div key={a} className="flex h-10 items-center justify-between rounded-lg border px-3 text-sm">
            <span>{a}</span>
            <button aria-label={`Remove ${a}`} disabled={items.length <= min} onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-danger-ink0 disabled:opacity-30">
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder={placeholder} aria-label={`New ${title}`} className="h-10 flex-1 rounded-lg border px-3 text-sm" />
        <button onClick={add} className="rounded-lg border px-3 text-sm">
          Add
        </button>
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const [users, setUsers] = useState<DemoUser[]>(() => data.users());
  const [settings, setSettings] = useState<DemoSettings>(() => getSettings());
  const [remove, setRemove] = useState<DemoUser | null>(null);
  const [form, setForm] = useState<DemoUser | null | false>(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("Dispatcher / Safety");
  const [resetOpen, setResetOpen] = useState(false);
  const [newItem, setNewItem] = useState("");
  const me = getSession();
  const router = useRouter();
  const set = <K extends keyof DemoSettings>(k: K, v: DemoSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const num = (k: keyof DemoSettings) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never);

  /** Field errors derived from the values: shown after the first Save click, cleared as soon as the value is right. */
  const { attempted, attempt } = useAttempt();
  const E: Record<string, string> = {};
  if (!settings.companyName.trim()) E.companyName = "Company name is required";
  if (!(settings.weeklyRent >= 0)) E.weeklyRent = "Enter the weekly rent (0 or more)";
  if (FEATURES.wearCharges && !(settings.tireRate >= 0)) E.tireRate = "Enter the tire rate (0 or more)";
  if (FEATURES.wearCharges && !(settings.brakeRate >= 0)) E.brakeRate = "Enter the brake rate (0 or more)";
  if (!(settings.greenThreshold >= 0 && settings.greenThreshold <= 20)) E.greenThreshold = "Enter 0 to 20";
  else if (!(settings.greenThreshold > settings.amberThreshold)) E.greenThreshold = "Must be higher than amber";
  if (!(settings.amberThreshold >= 0 && settings.amberThreshold <= 20)) E.amberThreshold = "Enter 0 to 20";
  if (!(settings.brakeGreen >= 0 && settings.brakeGreen <= 8)) E.brakeGreen = "Enter 0 to 8";
  else if (!(settings.brakeGreen > settings.brakeAmber)) E.brakeGreen = "Must be higher than amber";
  if (!(settings.brakeAmber >= 0 && settings.brakeAmber <= 8)) E.brakeAmber = "Enter 0 to 8";
  if (!settings.defaultTireBrand.trim()) E.defaultTireBrand = "Default tire brand is required";
  if (!(settings.defaultTread >= 0 && settings.defaultTread <= 32)) E.defaultTread = "Enter 0 to 32";
  if (!(settings.defaultBrakeLining >= 0 && settings.defaultBrakeLining <= 8)) E.defaultBrakeLining = "Enter 0 to 8";
  if (!settings.agreementText.trim()) E.agreementText = "The agreement text cannot be empty";
  if (!settings.agreementPendingText.trim()) E.agreementPendingText = "This text cannot be empty";
  if (!settings.agreementChargesText.trim()) E.agreementChargesText = "This text cannot be empty";
  const err = (k: string) => (attempted ? E[k] : undefined);
  const save = () => {
    attempt(Object.keys(E).length > 0);
    if (Object.keys(E).length) return;
    if (!settings.companyName.trim()) return toast("Company name is required", "error");
    if (!(settings.greenThreshold > settings.amberThreshold && settings.amberThreshold >= 0 && settings.greenThreshold <= 20)) return toast("Tire: green must be higher than amber, within 0 to 20", "error");
    if (!(settings.brakeGreen > settings.brakeAmber && settings.brakeAmber >= 0 && settings.brakeGreen <= 8)) return toast("Brake: green must be higher than amber (0 to 8)", "error");
    if (!settings.photoAngles.length) return toast("Keep at least one required photo angle", "error");
    if (!settings.defaultTireBrand.trim() || !(settings.defaultTread >= 0 && settings.defaultTread <= 32) || !(settings.defaultBrakeLining >= 0 && settings.defaultBrakeLining <= 8)) return toast("Default tire brand is required, tread is 0 to 32 and brake lining 0 to 8", "error");
    if ([settings.weeklyRent, ...(FEATURES.wearCharges ? [settings.tireRate, settings.brakeRate] : [])].some((n) => !(n >= 0))) return toast("Rental rates must be 0 or more", "error");
    if (settings.checklist.some((i) => !i.label.trim() || !i.options.length || i.options.some((o) => !o.label.trim()))) return toast("Every checklist item needs a name and at least one answer option", "error");
    if (!settings.agreementText.trim() || !settings.agreementPendingText.trim() || !settings.agreementChargesText.trim()) return toast("The agreement and signature texts cannot be empty", "error");
    if (saveSettings(settings)) {
      audit("Settings updated", "Company, rental rates, thresholds, checklist or agreement changed");
      toast("Settings saved");
    }
  };

  // checklist editor
  const items = settings.checklist;
  const setItems = (next: ChecklistItem[]) => set("checklist", next);
  const patchItem = (i: number, p: Partial<ChecklistItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
  };
  const addItem = () => {
    const label = newItem.trim();
    if (!label) return;
    if (items.some((x) => x.label.toLowerCase() === label.toLowerCase())) return toast("An item with that name exists", "error");
    setItems([...items, { id: newId("ci"), label, options: [{ label: "OK", issue: false }, { label: "Issue", issue: true }] }]);
    setNewItem("");
  };

  // users
  const openForm = (u: DemoUser | null) => {
    setForm(u);
    setName(u?.name ?? "");
    setEmail(u?.email ?? "");
    setRole(u?.role ?? "Dispatcher / Safety");
    ua.reset();
  };
  const ua = useAttempt();
  const UE: Record<string, string> = {};
  if (!name.trim()) UE.name = "Name is required";
  if (!email.trim()) UE.email = "Email is required";
  else if (!/^\S+@\S+\.\S+$/.test(email)) UE.email = "Enter a valid email address";
  else if (users.some((x) => x.email.toLowerCase() === email.toLowerCase() && x.id !== (form || null)?.id)) UE.email = "That email is already in use";
  const uerr = (k: string) => (ua.attempted ? UE[k] : undefined);
  const saveUser = () => {
    ua.attempt(Object.keys(UE).length > 0);
    if (Object.keys(UE).length) return;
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
  const reset = async () => {
    await data.reset();
    router.replace("/login");
  };

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-bold text-navy">Settings</h1>
        {attempted && Object.keys(E).length > 0 && <InvalidSummary count={Object.keys(E).length} className="mr-2" />}
        <button onClick={save} className="rounded-lg bg-navy px-6 py-2.5 text-sm font-semibold text-white">
          Save settings
        </button>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className={card}>
          <h2 className="text-lg font-semibold text-navy">Company profile (also used on invoices)</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Company name" required error={err("companyName")}>
              <input value={settings.companyName} onChange={(e) => set("companyName", e.target.value)} className={field} />
            </Field>
            <label className="text-sm font-medium">
              Location
              <input value={settings.location} onChange={(e) => set("location", e.target.value)} className={field} />
            </label>
            <label className="text-sm font-medium sm:col-span-2">
              Company time zone (used for the dashboard greeting)
              <select value={settings.timeZone} onChange={(e) => set("timeZone", e.target.value)} className={field} aria-label="Time zone">
                {TIME_ZONES.map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium sm:col-span-2">
              Address
              <input value={settings.address} onChange={(e) => set("address", e.target.value)} className={field} />
            </label>
            <label className="text-sm font-medium">
              Phone
              <input value={settings.phone} onChange={(e) => set("phone", e.target.value)} className={field} />
            </label>
            <label className="text-sm font-medium">
              Billing email
              <input value={settings.email} onChange={(e) => set("email", e.target.value)} className={field} />
            </label>
            <label className="text-sm font-medium sm:col-span-2">
              Invoice footer
              <textarea value={settings.invoiceFooter} onChange={(e) => set("invoiceFooter", e.target.value)} className="mt-1 min-h-16 w-full rounded-lg border p-3 font-normal" />
            </label>
          </div>
        </section>
        <section className={card}>
          <h2 className="text-lg font-semibold text-navy">Default rental rates</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Weekly rent ($)" required error={err("weeklyRent")}>
              <input type="number" min="0" step="0.01" value={settings.weeklyRent} onChange={num("weeklyRent")} className={field} />
            </Field>
            <label className="text-sm font-medium">
              Rent rounding
              <select value={settings.rentRounding} onChange={(e) => set("rentRounding", e.target.value as DemoSettings["rentRounding"])} className={field}>
                <option value="up">Round weeks up</option>
                <option value="nearest">Round to nearest week</option>
                <option value="exact">Prorate (exact weeks)</option>
              </select>
            </label>
            {FEATURES.wearCharges && (
              <>
                <Field label="Charge per 1/32 tire wear ($)" required error={err("tireRate")}>
                  <input type="number" min="0" step="0.01" value={settings.tireRate} onChange={num("tireRate")} className={field} />
                </Field>
                <Field label="Charge per 1/8 brake wear ($)" required error={err("brakeRate")}>
                  <input type="number" min="0" step="0.01" value={settings.brakeRate} onChange={num("brakeRate")} className={field} />
                </Field>
              </>
            )}
          </div>
          <p className="mt-2 text-xs text-muted">Used as the default on every new check-out; staff can edit it per rental.</p>
          <h2 className="mt-6 font-semibold">Wear thresholds</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Tire green ≥ (/32)" required error={err("greenThreshold")}>
              <input type="number" min="0" max="20" value={settings.greenThreshold} onChange={num("greenThreshold")} className={field} />
            </Field>
            <Field label="Tire amber ≥ (/32)" required error={err("amberThreshold")}>
              <input type="number" min="0" max="20" value={settings.amberThreshold} onChange={num("amberThreshold")} className={field} />
            </Field>
            <Field label="Brake green ≥ (/8)" required error={err("brakeGreen")}>
              <input type="number" min="0" max="8" value={settings.brakeGreen} onChange={num("brakeGreen")} className={field} />
            </Field>
            <Field label="Brake amber ≥ (/8)" required error={err("brakeAmber")}>
              <input type="number" min="0" max="8" value={settings.brakeAmber} onChange={num("brakeAmber")} className={field} />
            </Field>
          </div>
        </section>
        <section className={card}>
          <div className="mt-6">
            <StringList title="Yards (locations)" items={settings.yards} onChange={(v) => set("yards", v)} placeholder="Add a yard" />
          </div>
        </section>
        <section className={card}>
          <h2 className="text-lg font-semibold text-navy">Walk-around video</h2>
          <p className="mt-1 text-sm text-muted">A short video of the whole trailer, recorded in the &quot;Checklist &amp; photos&quot; step. If Required, Next stays disabled until a video exists.</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            {([["walkAroundOut", "Check-out"], ["walkAroundIn", "Check-in"]] as const).map(([k, label]) => (
              <label key={k} className="text-sm font-medium">
                {label}
                <select value={settings[k]} onChange={(e) => set(k, e.target.value as DemoSettings["walkAroundOut"])} className={field} aria-label={`Walk-around video at ${label}`}>
                  <option value="off">Off</option>
                  <option value="optional">Optional</option>
                  <option value="required">Required</option>
                </select>
              </label>
            ))}
            <label className="text-sm font-medium">
              Max length (seconds)
              <input type="number" min={10} max={600} value={settings.maxVideoSec} onChange={(e) => set("maxVideoSec", Math.min(600, Math.max(10, Number(e.target.value) || 120)))} className={field} aria-label="Maximum video length in seconds" />
            </label>
          </div>
        </section>
        <section className={card}>
          <h2 className="text-lg font-semibold text-navy">Default tires &amp; brakes for new trailers</h2>
          <p className="mt-1 text-sm text-muted">Pre-filled in the Add trailer form (all 8 tires and all 4 brakes). Each value can still be changed per trailer.</p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Field label="Default tire brand" required error={err("defaultTireBrand")}><input value={settings.defaultTireBrand} onChange={(e) => set("defaultTireBrand", e.target.value)} className={field} /></Field>
            <Field label="Default tread (/32)" required error={err("defaultTread")}><input type="number" min={0} max={32} value={settings.defaultTread} onChange={num("defaultTread")} className={field} /></Field>
            <Field label="Default brake lining (/8)" required error={err("defaultBrakeLining")}><input type="number" min={0} max={8} value={settings.defaultBrakeLining} onChange={num("defaultBrakeLining")} className={field} /></Field>
          </div>
        </section>
        <StringList title="Required photo angles" items={settings.photoAngles} onChange={(v) => set("photoAngles", v)} placeholder="Add an angle, e.g. Landing gear" />
        <section className={card}>
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-navy">Rental agreement text</h2>
            <button onClick={() => set("agreementText", DEFAULT_AGREEMENT)} className="text-xs text-link underline">
              Restore default
            </button>
          </div>
          <textarea value={settings.agreementText} onChange={(e) => set("agreementText", e.target.value)} aria-label="Agreement text" aria-invalid={err("agreementText") ? true : undefined} aria-describedby={err("agreementText") ? "agreementText-msg" : undefined} className="mt-3 min-h-40 w-full rounded-lg border p-3 text-sm" />
          <ErrorText id="agreementText-msg">{err("agreementText")}</ErrorText>
          <p className="mt-1 text-xs text-muted">Signed when the check-in has no damages (or only company-paid ones).</p>
          <div className="mt-6 flex items-center justify-between">
            <h3 className="font-semibold text-navy">Signature text: damages, decide later</h3>
            <button onClick={() => set("agreementPendingText", DEFAULT_PENDING_TEXT)} className="text-xs text-link underline">Restore default</button>
          </div>
          <textarea value={settings.agreementPendingText} onChange={(e) => set("agreementPendingText", e.target.value)} aria-label="Pending damages text" aria-invalid={err("agreementPendingText") ? true : undefined} aria-describedby={err("agreementPendingText") ? "pending-msg" : undefined} className="mt-2 min-h-24 w-full rounded-lg border p-3 text-sm" />
          <ErrorText id="pending-msg">{err("agreementPendingText")}</ErrorText>
          <div className="mt-6 flex items-center justify-between">
            <h3 className="font-semibold text-navy">Signature text: driver charges</h3>
            <button onClick={() => set("agreementChargesText", DEFAULT_CHARGES_TEXT)} className="text-xs text-link underline">Restore default</button>
          </div>
          <textarea value={settings.agreementChargesText} onChange={(e) => set("agreementChargesText", e.target.value)} aria-label="Driver charges text" aria-invalid={err("agreementChargesText") ? true : undefined} aria-describedby={err("agreementChargesText") ? "charges-msg" : undefined} className="mt-2 min-h-24 w-full rounded-lg border p-3 text-sm" />
          <ErrorText id="charges-msg">{err("agreementChargesText")}</ErrorText>
          <p className="mt-1 text-xs text-muted">Use {"{total}"} where the total charge should appear. If both apply, both texts are shown with the damages named.</p>
        </section>
      </div>

      <datalist id="checklist-groups">
        {Array.from(new Set(settings.checklist.map((c) => c.group).filter(Boolean))).map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <section className={`${card} mt-6`}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-navy">Inspection checklist</h2>
            <p className="mt-1 text-xs text-muted">Reorder, rename, add or remove items and their answer options. Tick “issue” on answers that count as a problem.</p>
          </div>
          <button onClick={() => setItems(DEFAULT_CHECKLIST)} className="text-xs text-link underline">
            Restore default
          </button>
        </div>
        <div className="mt-4 space-y-3">
          {items.map((it, i) => (
            <div key={it.id} className="rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <input value={it.label} aria-label={`Item ${i + 1} name`} onChange={(e) => patchItem(i, { label: e.target.value })} className="h-9 flex-1 rounded border px-2 text-sm font-medium" />
                <input value={it.group ?? ""} list="checklist-groups" placeholder="Section" aria-label={`${it.label} section`} onChange={(e) => patchItem(i, { group: e.target.value })} className="h-9 w-32 rounded border px-2 text-xs" />
                <select aria-label={`${it.label} default severity`} title="Default damage severity when marked Issue" value={itemSeverity(items, it.label)} onChange={(e) => patchItem(i, { severity: e.target.value as "Major" | "Minor" })} className={`h-9 rounded border px-2 text-xs font-semibold ${itemSeverity(items, it.label) === "Major" ? "border-danger-line text-danger-ink" : "border-warn-line text-warn-ink"}`}>
                  <option value="Major">MAJOR</option>
                  <option value="Minor">MINOR</option>
                </select>
                <button aria-label={`Move ${it.label} up`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1.5 hover:bg-tint disabled:opacity-30"><ArrowUp size={15} /></button>
                <button aria-label={`Move ${it.label} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)} className="rounded p-1.5 hover:bg-tint disabled:opacity-30"><ArrowDown size={15} /></button>
                <button aria-label={`Remove ${it.label}`} onClick={() => setItems(items.filter((_, j) => j !== i))} className="rounded p-1.5 text-danger-ink hover:bg-danger-soft"><Trash2 size={15} /></button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {it.options.map((o, k) => (
                  <span key={k} className="flex items-center gap-1 rounded-full border bg-panel py-1 pl-3 pr-2 text-xs">
                    <input
                      value={o.label}
                      aria-label={`${it.label} option ${k + 1}`}
                      onChange={(e) => patchItem(i, { options: it.options.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) })}
                      className="w-32 bg-transparent outline-none"
                    />
                    <label className="flex items-center gap-1 text-danger-ink">
                      <input type="checkbox" checked={o.issue} onChange={(e) => patchItem(i, { options: it.options.map((x, j) => (j === k ? { ...x, issue: e.target.checked } : x)) })} />
                      issue
                    </label>
                    <button aria-label={`Remove option ${o.label}`} disabled={it.options.length <= 1} onClick={() => patchItem(i, { options: it.options.filter((_, j) => j !== k) })} className="disabled:opacity-30">
                      <X size={12} />
                    </button>
                  </span>
                ))}
                <button onClick={() => patchItem(i, { options: [...it.options, { label: "New answer", issue: false }] })} className="rounded-full border border-dashed px-3 py-1 text-xs text-link">
                  + answer
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addItem()} placeholder="New checklist item" aria-label="New checklist item" className="h-10 flex-1 rounded-lg border px-3 text-sm" />
          <button onClick={addItem} className="rounded-lg border px-4 text-sm">
            Add item
          </button>
        </div>
      </section>

      <section className="mt-6 rounded-xl border bg-white">
        <div className="flex items-center justify-between border-b p-6">
          <div>
            <h2 className="text-lg font-semibold text-navy">Users & roles</h2>
            <p className="mt-1 text-xs text-muted">Manage {settings.companyName} access</p>
          </div>
          <button onClick={() => openForm(null)} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <Plus size={15} />
            Add user
          </button>
        </div>
        {users.map((u) => (
          <div key={u.id} className="flex items-center gap-3 border-b px-6 py-4 last:border-0">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-tint text-xs font-bold">{u.initials}</div>
            <div className="flex-1">
              <p className="text-sm font-semibold">
                {u.name}
                {u.id === me.id && <span className="ml-2 text-xs font-normal text-muted">(you)</span>}
              </p>
              <p className="text-xs text-muted">{u.email}</p>
            </div>
            <span className="rounded-full bg-tint px-2.5 py-1 text-xs">{u.role}</span>
            <button aria-label={`Edit ${u.name}`} onClick={() => openForm(u)} className="rounded p-2 hover:bg-tint">
              <Pencil size={15} />
            </button>
            <button aria-label={`Delete ${u.name}`} onClick={() => setRemove(u)} className="rounded p-2 text-danger-ink hover:bg-danger-soft">
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </section>
      <section className="mt-6 rounded-xl border border-danger-line bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-danger-ink">Reset demo data</h2>
            <p className="mt-1 text-sm text-muted">Restore all seeded trailers, rentals, customers, reports, users and settings, and sign out.</p>
          </div>
          <button onClick={() => setResetOpen(true)} className="rounded-lg border border-danger-line px-4 py-2 text-sm font-semibold text-danger-ink">
            Reset demo data
          </button>
        </div>
      </section>
      {form !== false && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-navy/30 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6">
            <h2 className="text-lg font-semibold">{form ? "Edit user" : "Add user"}</h2>
            <Field label="Name" required error={uerr("name")} className="mt-4">
              <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </Field>
            <Field label="Email" required error={uerr("email")} className="mt-3">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            </Field>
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
              <button onClick={saveUser} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">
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
