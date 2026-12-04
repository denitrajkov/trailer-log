"use client";
import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import type { BrakeReading, ComplianceDoc, TireEvent, TireReading, Trailer, TrailerType } from "@/lib/data/types";
import { Field, InvalidSummary, MSG, useAttempt } from "@/components/field";
import { DocField } from "@/components/compliance-doc";
import { TreadWarning } from "@/components/tread-warning";
import { data } from "@/lib/data/storage";
import { audit } from "@/lib/data/actions";
import { getSession } from "@/lib/data/session";
import { newId } from "@/lib/data/ids";
import { fmtDate, plusYear } from "@/lib/compliance";
import { specLabel } from "@/lib/compare";
import { withEditReplacements, TREAD } from "@/lib/tires";
import { US_STATES } from "@/lib/states";

export type TrailerSection = "basic" | "manufacturer" | "inspection" | "registration" | "tires" | "brakes";
export const SECTION_TITLE: Record<TrailerSection, string> = { basic: "Basic info", manufacturer: "Manufacturer", inspection: "Annual DOT inspection", registration: "Tag (registration)", tires: "Tires", brakes: "Brakes" };

const input = "mt-1 h-10 w-full rounded-lg border px-3 font-normal outline-none focus:border-info";
const cell = "h-9 rounded border px-2 text-xs";

/** Result of a section save: the updated trailer and a plain-language list of what changed (for the audit log). */
export type SectionSave = (next: Trailer, changes: string[]) => void;

type SectionBuilder = () => { next: Trailer; changes: string[] };
type Props = { trailer: Trailer; onSave: SectionSave; onClose: () => void };

/** One small dialog per trailer section. Only that section's fields; Save / Cancel; red-border validation like the rest of the app. */
export function TrailerSectionDialog({ trailer, section, onSave, onClose }: Props & { section: TrailerSection }) {
  const props = { trailer, onSave, onClose };
  if (section === "basic" || section === "manufacturer") return <SpecsForm {...props} part={section} />;
  if (section === "inspection") return <InspectionForm {...props} />;
  if (section === "registration") return <RegistrationForm {...props} />;
  if (section === "tires") return <TiresForm {...props} />;
  return <BrakesForm {...props} />;
}

/** Errors are derived from the values on every render and shown after the first Save click (see components/field.tsx). */
function useSectionForm(validate: () => Record<string, string>, build: SectionBuilder, onSave: SectionSave) {
  const { attempted, attempt } = useAttempt();
  const E = validate();
  const count = Object.keys(E).length;
  return {
    err: (k: string) => (attempted ? E[k] : undefined),
    attempted,
    count,
    submit: (e: React.FormEvent) => {
      e.preventDefault();
      attempt(count > 0);
      if (count) return;
      const r = build();
      onSave(r.next, r.changes);
    },
  };
}

function Shell({ title, unit, form, onClose, children }: { title: string; unit: string; form: { submit: (e: React.FormEvent) => void; attempted: boolean; count: number }; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-navy/35 p-4 sm:p-8" role="dialog" aria-label={`Edit ${title}`}>
      <form onSubmit={form.submit} className="mx-auto max-w-2xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-6 py-5">
          <div>
            <h2 className="text-lg font-semibold text-navy">Edit {title}</h2>
            <p className="text-sm text-muted">{unit}</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose}><X size={20} /></button>
        </div>
        <div className="p-6">{children}</div>
        <div className="flex items-center justify-end gap-3 border-t px-6 py-4">
          {form.attempted && <InvalidSummary count={form.count} className="mr-auto" />}
          <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
          <button type="submit" className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Save</button>
        </div>
      </form>
    </div>
  );
}

const diff = (label: string, a: string, b: string, out: string[]) => {
  if (a !== b) out.push(`${label}: ${a || "—"} → ${b || "—"}`);
};
const docChange = (label: string, a: ComplianceDoc | undefined, b: ComplianceDoc | undefined, out: string[]) => {
  if (a?.src === b?.src) return;
  out.push(b ? (a ? `${label} replaced (${b.name})` : `${label} added (${b.name})`) : `${label} removed`);
};

function SpecsForm({ trailer, onSave, onClose, part }: Props & { part: "basic" | "manufacturer" }) {
  const basic = part === "basic";
  const [v, setV] = useState({ unit: trailer.unit, vin: trailer.vin, make: trailer.make, model: trailer.model, year: trailer.year, type: trailer.type, length: trailer.length, notes: trailer.notes });
  const set = (k: keyof typeof v, val: string | number) => setV((cur) => ({ ...cur, [k]: val }));
  const validate = () => {
    const E: Record<string, string> = {};
    if (basic) {
      if (!v.unit.trim()) E.unit = "Unit number is required";
      else if (data.trailers().some((t) => t.id !== trailer.id && t.unit.toLowerCase() === v.unit.trim().toLowerCase())) E.unit = "That unit number already exists";
      if (!(v.length > 0)) E.length = "Enter the length in feet";
    } else {
      if (v.vin.length !== 17) E.vin = "Enter a 17-character VIN";
      if (!v.make.trim()) E.make = "Make is required";
      if (!(v.year >= 1980 && v.year <= 2100)) E.year = "Enter a year (1980 or later)";
    }
    return E;
  };
  const build: SectionBuilder = () => {
    const changes: string[] = [];
    if (basic) {
      diff("Unit #", trailer.unit, v.unit.trim(), changes);
      diff("Type", trailer.type, v.type, changes);
      diff("Length", `${trailer.length} ft`, `${v.length} ft`, changes);
      if (trailer.notes !== v.notes) changes.push("Notes changed");
    } else {
      diff("VIN", trailer.vin, v.vin, changes);
      diff("Make", trailer.make, v.make.trim(), changes);
      diff("Model", trailer.model, v.model.trim(), changes);
      diff("Year", String(trailer.year), String(v.year), changes);
    }
    const next: Trailer = basic ? { ...trailer, unit: v.unit.trim(), type: v.type as TrailerType, length: v.length, notes: v.notes } : { ...trailer, vin: v.vin, make: v.make.trim(), model: v.model.trim(), year: v.year };
    return { next, changes };
  };
  const form = useSectionForm(validate, build, onSave);
  const err = form.err;
  const body = basic ? (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Unit number" required error={err("unit")}><input value={v.unit} onChange={(e) => set("unit", e.target.value)} className={input} /></Field>
      <Field label="Type"><select value={v.type} onChange={(e) => set("type", e.target.value)} className={input}><option>Dry Van</option><option>Reefer</option></select></Field>
      <Field label="Length (ft)" required error={err("length")}><input type="number" value={v.length} onChange={(e) => set("length", Number(e.target.value))} className={input} /></Field>
      <p className="self-end pb-2 text-xs text-muted">Tire size is changed in Tire readings.</p>
      <Field label="Notes" className="sm:col-span-2"><textarea value={v.notes} onChange={(e) => set("notes", e.target.value)} className="mt-1 min-h-20 w-full rounded-lg border p-3 font-normal" /></Field>
    </div>
  ) : (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="VIN (17 characters)" required error={err("vin")}><input value={v.vin} onChange={(e) => set("vin", e.target.value)} className={input} /></Field>
      <Field label="Make" required error={err("make")}><input value={v.make} onChange={(e) => set("make", e.target.value)} className={input} /></Field>
      <Field label="Model"><input value={v.model} onChange={(e) => set("model", e.target.value)} className={input} /></Field>
      <Field label="Year" required error={err("year")}><input type="number" value={v.year} onChange={(e) => set("year", Number(e.target.value))} className={input} /></Field>
    </div>
  );
  return <Shell title={SECTION_TITLE[part]} unit={trailer.unit} form={form} onClose={onClose}>{body}</Shell>;
}

function InspectionForm({ trailer, onSave, onClose }: Props) {
  const [date, setDate] = useState(trailer.inspectionDate ?? "");
  const [expiry, setExpiry] = useState(trailer.inspectionExpiry ?? "");
  const [doc, setDoc] = useState<ComplianceDoc | undefined>(trailer.inspectionDoc);
  const validate = () => {
    const E: Record<string, string> = {};
    if (date && expiry && expiry < date) E.expiry = "Expiry is before the inspection date";
    return E;
  };
  const build: SectionBuilder = () => {
    const changes: string[] = [];
    diff("Inspection date", fmtDate(trailer.inspectionDate), fmtDate(date), changes);
    diff("Inspection expiry", fmtDate(trailer.inspectionExpiry), fmtDate(expiry), changes);
    docChange("Certificate", trailer.inspectionDoc, doc, changes);
    return { next: { ...trailer, inspectionDate: date, inspectionExpiry: expiry, inspectionDoc: doc }, changes };
  };
  const form = useSectionForm(validate, build, onSave);
  const err = form.err;
  const body = (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Annual inspection date" hint="The date the last annual DOT inspection was done.">
          <input type="date" aria-label="Annual inspection date" value={date} onChange={(e) => { setDate(e.target.value); if (e.target.value) setExpiry(plusYear(e.target.value)); }} className={input} />
        </Field>
        <Field label="Annual inspection expires" error={err("expiry")} hint="Filled in as the date + 12 months; you can change it.">
          <input type="date" aria-label="Annual inspection expires" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
        </Field>
      </div>
      <DocField label="Inspection certificate" doc={doc} onChange={setDoc} />
    </div>
  );
  return <Shell title="Annual DOT inspection" unit={trailer.unit} form={form} onClose={onClose}>{body}</Shell>;
}

function RegistrationForm({ trailer, onSave, onClose }: Props) {
  const [expiry, setExpiry] = useState(trailer.registrationExpiry ?? "");
  const [plate, setPlate] = useState(trailer.plate);
  const [plateState, setPlateState] = useState(trailer.plateState ?? "");
  const [doc, setDoc] = useState<ComplianceDoc | undefined>(trailer.registrationDoc);
  const build: SectionBuilder = () => {
    const changes: string[] = [];
    diff("Plate", trailer.plate, plate.trim(), changes);
    diff("Plate state", trailer.plateState ?? "", plateState, changes);
    diff("Registration expiry", fmtDate(trailer.registrationExpiry), fmtDate(expiry), changes);
    docChange("Registration document", trailer.registrationDoc, doc, changes);
    return { next: { ...trailer, plate: plate.trim(), plateState, registrationExpiry: expiry, registrationDoc: doc }, changes };
  };
  const validate = () => {
    const E: Record<string, string> = {};
    if (!plate.trim()) E.plate = "Plate is required";
    return E;
  };
  const form = useSectionForm(validate, build, onSave);
  const err = form.err;
  const body = (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plate number" required error={err("plate")}><input value={plate} onChange={(e) => setPlate(e.target.value)} className={input} /></Field>
        <Field label="State"><select value={plateState} onChange={(e) => setPlateState(e.target.value)} className={input}>{US_STATES.map((st) => <option key={st}>{st}</option>)}</select></Field>
      </div>
      <Field label="Registration expiration date" error={err("expiry")}>
        <input type="date" aria-label="Registration expiration date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={input} />
      </Field>
      <DocField label="Registration" doc={doc} onChange={setDoc} />
    </div>
  );
  return <Shell title="Tag (registration)" unit={trailer.unit} form={form} onClose={onClose}>{body}</Shell>;
}

function TiresForm({ trailer, onSave, onClose }: Props) {
  const [tires, setTires] = useState<TireReading[]>(() => trailer.tires.map((t) => ({ ...t })));
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const was = (pos: string) => trailer.tires.find((x) => x.position === pos);
  const treadChanged = tires.some((t) => was(t.position) && was(t.position)!.tread !== t.tread);
  const patch = (i: number, p: Partial<TireReading>) => setTires((cur) => cur.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const validate = () => {
    const E: Record<string, string> = {};
    tires.forEach((t) => {
      if (!t.brand.trim()) E[`brand:${t.position}`] = `${t.position}: brand is required`;
      if (!t.size.trim()) E[`size:${t.position}`] = `${t.position}: size is required`;
      if (!Number.isFinite(t.tread) || t.tread < 0 || t.tread > TREAD.max) E[`tread:${t.position}`] = `${t.position}: tread must be 0 to ${TREAD.max}/32`;
    });
    if (treadChanged && !reason.trim()) E.reason = "Enter the reason for the tread correction";
    return E;
  };
  const build: SectionBuilder = () => {
    const by = getSession().name;
    const changes: string[] = [];
    // manual tread corrections replace the latest reading in the tread history
    const draft = tires.map((t) => {
      const o = was(t.position)!;
      const specChanged = o.brand !== t.brand.trim() || o.size !== t.size.trim();
      const next = { ...t, brand: t.brand.trim(), size: t.size.trim() };
      if (o.tread !== t.tread && !specChanged && !marked[t.position]) next.history = [...o.history.slice(0, -1), t.tread];
      return next;
    });
    for (const t of draft) {
      const o = was(t.position)!;
      diff(`${t.position} brand`, o.brand, t.brand, changes);
      diff(`${t.position} size`, o.size, t.size, changes);
      diff(`${t.position} tread`, `${o.tread}/32`, `${t.tread}/32`, changes);
    }
    let next: Trailer = withEditReplacements(trailer, { ...trailer, tires: draft }, by);
    // tires marked as replaced with the same brand and size: a replacement event of their own
    const events: TireEvent[] = [];
    for (const t of draft) {
      const o = was(t.position)!;
      if (marked[t.position] && o.brand === t.brand && o.size === t.size) {
        events.push({ id: newId("te"), at: new Date().toISOString(), position: t.position, source: "edit", by, from: { brand: o.brand, size: o.size, tread: o.tread }, to: { brand: t.brand, size: t.size, tread: t.tread } });
        audit(`Tire replaced at position ${t.position}`, `${trailer.unit} · ${specLabel({ brand: o.brand, size: o.size })} → ${specLabel({ brand: t.brand, size: t.size })} (marked as replaced)`, `/trailers/${trailer.id}`);
      }
    }
    if (events.length) next = { ...next, tireEvents: [...(next.tireEvents ?? []), ...events], tires: next.tires.map((t) => (events.some((e) => e.position === t.position) ? { ...t, history: [t.tread] } : t)) };
    for (const p of Object.keys(marked).filter((k) => marked[k])) changes.push(`${p} marked as replaced`);
    if (treadChanged && changes.length) changes.push(`reason: ${reason.trim()}`);
    return { next, changes };
  };
  const copyFirst = () => setTires((cur) => cur.map((t) => ({ ...t, brand: cur[0].brand, size: cur[0].size })));
  const form = useSectionForm(validate, build, onSave);
  const err = form.err;
  const body = (
    <div>
      <p className="text-xs text-muted">Brand and size per position. A changed brand or size, or a tire marked as replaced, is recorded in the trailer history. Tread values normally come from Check-out / Check-in: change them here only to correct a mistake (reason required). Tread is in 32nds (0–{TREAD.max}).</p>
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={copyFirst} className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-accent-soft">Copy {tires[0]?.position} brand &amp; size to all</button>
      </div>
      <div className="mt-2 space-y-2">
        {tires.map((t, i) => {
          const o = was(t.position);
          const swapped = !!o && (o.brand !== t.brand.trim() || o.size !== t.size.trim());
          return (
            <div key={t.position}>
              <div className="grid grid-cols-[44px_1fr_1fr_64px] items-center gap-2 sm:grid-cols-[44px_1fr_1fr_64px_96px]">
                <span className="text-xs font-semibold">{t.position}</span>
                <input aria-label={`${t.position} brand`} value={t.brand} onChange={(e) => patch(i, { brand: e.target.value })} aria-invalid={err(`brand:${t.position}`) ? true : undefined} className={cell} />
                <input aria-label={`${t.position} size`} value={t.size} onChange={(e) => patch(i, { size: e.target.value })} aria-invalid={err(`size:${t.position}`) ? true : undefined} className={cell} />
                <input aria-label={`${t.position} tread`} type="number" min="0" max={TREAD.max} value={Number.isFinite(t.tread) ? t.tread : ""} onChange={(e) => patch(i, { tread: e.target.value === "" ? NaN : Number(e.target.value) })} aria-invalid={err(`tread:${t.position}`) ? true : undefined} className={cell} />
                <label className="col-span-4 ml-[52px] flex items-center gap-1.5 text-[11px] font-semibold sm:col-span-1 sm:ml-0">
                  <input type="checkbox" aria-label={`${t.position} replaced`} checked={!!marked[t.position] || swapped} disabled={swapped} onChange={(e) => setMarked((m) => ({ ...m, [t.position]: e.target.checked }))} />
                  Replaced
                </label>
              </div>
              {(err(`brand:${t.position}`) || err(`size:${t.position}`) || err(`tread:${t.position}`)) && <p className={`${MSG} ml-[52px]`}>{err(`brand:${t.position}`) ?? err(`size:${t.position}`) ?? err(`tread:${t.position}`)}</p>}
              {!err(`tread:${t.position}`) && Number.isFinite(t.tread) && <TreadWarning value={t.tread} className="ml-[52px]" />}
            </div>
          );
        })}
      </div>
      {treadChanged && (
        <Field label="Reason for the tread correction" required error={err("reason")} className="mt-4">
          <input aria-label="Reason for the tread correction" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong value entered at check-in" className={input} />
        </Field>
      )}
    </div>
  );
  return <Shell title="Tires" unit={trailer.unit} form={form} onClose={onClose}>{body}</Shell>;
}

function BrakesForm({ trailer, onSave, onClose }: Props) {
  const [brakes, setBrakes] = useState<BrakeReading[]>(() => (trailer.brakes ?? []).map((b) => ({ ...b })));
  const [reason, setReason] = useState("");
  const was = (pos: string) => trailer.brakes?.find((x) => x.position === pos);
  const changed = brakes.some((b) => was(b.position)?.lining !== b.lining);
  const validate = () => {
    const E: Record<string, string> = {};
    brakes.forEach((b) => {
      if (!Number.isInteger(b.lining) || b.lining < 0 || b.lining > 8) E[`lining:${b.position}`] = `${b.position}: enter 0 to 8`;
    });
    if (changed && !reason.trim()) E.reason = "Enter the reason for the correction";
    return E;
  };
  const build: SectionBuilder = () => {
    const changes: string[] = [];
    for (const b of brakes) diff(`${b.position} lining`, `${was(b.position)?.lining}/8`, `${b.lining}/8`, changes);
    if (changes.length) changes.push(`reason: ${reason.trim()}`);
    return { next: { ...trailer, brakes }, changes };
  };
  const form = useSectionForm(validate, build, onSave);
  const err = form.err;
  const body = (
    <div>
      <p className="text-xs text-muted">Brake lining in 8ths (8 = new). Values normally come from Check-out / Check-in: change them here only to correct a mistake (reason required).</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {brakes.map((b, i) => (
          <div key={b.position}>
            <label className="flex items-center gap-2 text-xs font-semibold">
              {b.position}
              <input aria-label={`${b.position} brake lining`} type="number" min="0" max="8" value={Number.isFinite(b.lining) ? b.lining : ""} onChange={(e) => setBrakes((cur) => cur.map((x, j) => (j === i ? { ...x, lining: e.target.value === "" ? NaN : Number(e.target.value) } : x)))} aria-invalid={err(`lining:${b.position}`) ? true : undefined} className="h-9 w-16 rounded border px-2 text-xs" />
            </label>
            {err(`lining:${b.position}`) && <p className={MSG}>{err(`lining:${b.position}`)}</p>}
          </div>
        ))}
      </div>
      {changed && (
        <Field label="Reason for the correction" required error={err("reason")} className="mt-4">
          <input aria-label="Reason for the correction" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong value entered at check-in" className={input} />
        </Field>
      )}
    </div>
  );
  return <Shell title="Brakes" unit={trailer.unit} form={form} onClose={onClose}>{body}</Shell>;
}
