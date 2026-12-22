"use client";
import { useState } from "react";
import { Field, InvalidSummary, MSG, useAttempt } from "@/components/field";
import { X } from "lucide-react";
import type { Trailer } from "@/lib/data/types";
import { openMajor } from "@/lib/issues";
import { getSession } from "@/lib/data/session";
import { newId } from "@/lib/data/ids";
import { compressImage } from "@/lib/image";
import { data } from "@/lib/data/storage";
import { toast } from "@/lib/data/actions";
import { ConfirmDialog } from "./confirm";
import { TreadWarning } from "./tread-warning";
import { TREAD, highKey, highTires, treadProblem } from "@/lib/tires";
import { BRAKE_POSITIONS, TIRE_POSITIONS } from "@/lib/data/defaults";
import { getSettings } from "@/lib/data/settings";
import { US_STATES } from "@/lib/states";
import { plusYear } from "@/lib/compliance";
import { DocField } from "./compliance-doc";

export function TrailerForm({
  trailer,
  onSave,
  onClose,
}: {
  trailer?: Trailer;
  onSave: (t: Trailer) => void;
  onClose: () => void;
}) {
  const defaults = getSettings();
  const [v, setV] = useState<Trailer>(() =>
    trailer ?? {
      id: "",
      company_id: getSession().company_id,
      unit: "",
      status: "In Yard" as const,
      type: "Dry Van" as const,
      make: "Utility",
      model: "",
      year: 2026,
      vin: "",
      plate: "",
      length: 53,
      registrationExpiry: "",
      inspectionDate: "",
      inspectionExpiry: "",
      notes: "",
      plateState: "ILLINOIS",
      brakes: BRAKE_POSITIONS.map((p) => ({ position: p, lining: defaults.defaultBrakeLining })),
      tires: TIRE_POSITIONS.map((p) => ({
        position: p,
        brand: defaults.defaultTireBrand,
        size: "275/80R22.5",
        tread: defaults.defaultTread,
        history: [defaults.defaultTread],
      })),
    },
  );
  const { attempted, attempt } = useAttempt();
  const [askHigh, setAskHigh] = useState(false);
  const [confirmedHigh, setConfirmedHigh] = useState<string[]>([]);
  const update = (k: string, val: unknown) =>
    setV({ ...v, [k]: val } as Trailer);
  /** Field errors derived from the values: shown only after the first Save attempt, and cleared as soon as a field is correct. */
  const E: Record<string, string> = {};
  if (!v.unit.trim()) E.unit = "Unit number is required";
  else if (data.trailers().some((t) => t.id !== v.id && t.unit.toLowerCase() === v.unit.trim().toLowerCase())) E.unit = "That unit number already exists";
  if (v.vin.length !== 17) E.vin = "Enter a 17-character VIN";
  if (!v.plate.trim()) E.plate = "Plate is required";
  if (v.inspectionDate && v.inspectionExpiry && v.inspectionExpiry < v.inspectionDate) E.inspectionExpiry = "Expiry is before the inspection date";
  v.tires.forEach((t) => {
    if (treadProblem(t.tread) === "range") E[`tread:${t.position}`] = `0 to ${TREAD.max}/32`;
    if (!t.brand.trim()) E[`brand:${t.position}`] = "Brand is required";
    if (!t.size.trim()) E[`size:${t.position}`] = "Size is required";
  });
  const err = (k: string) => (attempted ? E[k] : undefined);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    attempt(Object.keys(E).length > 0);
    if (Object.keys(E).length) return;
    if (highTires(v.tires).some((t) => !confirmedHigh.includes(highKey(t)))) return setAskHigh(true);
    finish();
  };
  const finish = () => {
    if (trailer && JSON.stringify(data.trailers().find(t => t.id === trailer.id)) !== JSON.stringify(trailer)) {
      return toast("Trailer changed. Reopen the record before editing.", "error");
    }
    if (v.id && openMajor(data.issues(),v.id).length && v.status !== "Damaged" && v.status !== trailer?.status) {
      return toast("Resolve the open safety holds in Damages first.", "error");
    }
    onSave(v.id ? v : { ...v, id: newId("tr"), company_id: getSession().company_id });
  };
  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const f of files) {
      try {
        const src = await compressImage(f);
        setV((cur) => ({ ...cur, photos: [...(cur.photos ?? []), src] }));
      } catch {
        toast("Could not read that image", "error");
      }
    }
  };
  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-navy/35 p-4 sm:p-8">
      <form
        onSubmit={save}
        className="mx-auto max-w-3xl rounded-xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b px-6 py-6">
          <div>
            <h2 className="text-lg font-semibold text-navy">
              {trailer ? "Edit trailer" : "Add trailer"}
            </h2>
            <p className="text-sm text-muted">
              Trailer specifications and tire data
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="grid gap-4 p-6 sm:grid-cols-2">
          {[
            ["unit", "Unit number"],
            ["make", "Make"],
            ["model", "Model"],
            ["year", "Year"],
            ["vin", "VIN (17 characters)"],
            ["plate", "Plate"],
            ["length", "Length (ft)"],
          ].map(([k, label]) => (
            <Field key={k} label={label} required={k === "unit" || k === "vin" || k === "plate"} error={err(k)}>
              <input
                type={k === "year" || k === "length" ? "number" : "text"}
                value={
                  (v as unknown as Record<string, string | number>)[k] ?? ""
                }
                onChange={(e) =>
                  update(
                    k,
                    k === "year" || k === "length"
                      ? Number(e.target.value)
                      : e.target.value,
                  )
                }
                className="mt-1 h-10 w-full rounded-lg border px-3 font-normal outline-none focus:border-info"
              />
            </Field>
          ))}
          <label className="text-sm font-medium">
            Plate state
            <select
              value={v.plateState ?? ""}
              onChange={(e) => update("plateState", e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border px-3"
            >
              {US_STATES.map((st) => (
                <option key={st}>{st}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Type
            <select
              value={v.type}
              onChange={(e) => update("type", e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border px-3"
            >
              <option>Dry Van</option>
              <option>Reefer</option>
            </select>
          </label>
          <label className="text-sm font-medium">
            Status
            <select
              disabled={trailer?.status === "Damaged" && !!openMajor(data.issues(),trailer.id).length}
              value={v.status}
              onChange={(e) => update("status", e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border px-3"
            >
              <option>In Yard</option>
              <option>Checked Out</option>
              {v.status === "Damaged" && <option>Damaged</option>}
            </select>
          </label>
        </div>
        <div className="border-t px-6 py-6" data-testid="compliance-section">
          <h3 className="mb-1 font-semibold">Compliance</h3>
          <p className="mb-3 text-xs text-muted">Annual DOT inspection and registration. The inspection expiry is filled in as the inspection date + 12 months, and can be edited.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Annual inspection date">
              <input
                type="date"
                aria-label="Annual inspection date"
                value={v.inspectionDate ?? ""}
                onChange={(e) => {
                  const d = e.target.value;
                  setV((cur) => ({ ...cur, inspectionDate: d, inspectionExpiry: d ? plusYear(d) : cur.inspectionExpiry }));
                }}
                className="mt-1 h-10 w-full rounded-lg border px-3 font-normal outline-none focus:border-info"
              />
            </Field>
            <Field label="Annual inspection expires" error={err("inspectionExpiry")}>
              <input type="date" aria-label="Annual inspection expires" value={v.inspectionExpiry ?? ""} onChange={(e) => update("inspectionExpiry", e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3 font-normal outline-none focus:border-info" />
            </Field>
            <Field label="Registration expiration date">
              <input type="date" aria-label="Registration expiration date" value={v.registrationExpiry ?? ""} onChange={(e) => update("registrationExpiry", e.target.value)} className="mt-1 h-10 w-full rounded-lg border px-3 font-normal outline-none focus:border-info" />
            </Field>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <DocField label="Inspection certificate" doc={v.inspectionDoc} onChange={(d) => setV((cur) => ({ ...cur, inspectionDoc: d }))} />
            <DocField label="Registration" doc={v.registrationDoc} onChange={(d) => setV((cur) => ({ ...cur, registrationDoc: d }))} />
          </div>
        </div>
        <div className="border-t px-6 py-6">
          <h3 className="mb-1 font-semibold">Tire readings</h3>
          <p className="mb-3 text-xs text-muted">Changing the brand or size is recorded as a replacement in the trailer history. Tread is in 32nds (0–{TREAD.max}).</p>
          <div className="space-y-2">
            {v.tires.map((t, i) => {
              const was = trailer?.tires.find((x) => x.position === t.position);
              const swapped = !!was && (was.brand !== t.brand || was.size !== t.size);
              return (
                <div key={t.position}>
                  <div className="grid grid-cols-[44px_1fr_1fr_64px] items-center gap-2">
                    <span className="text-xs font-semibold">{t.position}</span>
                    <input
                      aria-label={`${t.position} brand`}
                      value={t.brand}
                      onChange={(e) => {
                        const tires = [...v.tires];
                        tires[i] = { ...t, brand: e.target.value };
                        update("tires", tires);
                      }}
                      aria-invalid={err(`brand:${t.position}`) ? true : undefined}
                      className="h-9 rounded border px-2 text-xs"
                    />
                    <input
                      aria-label={`${t.position} size`}
                      value={t.size}
                      onChange={(e) => {
                        const tires = [...v.tires];
                        tires[i] = { ...t, size: e.target.value };
                        update("tires", tires);
                      }}
                      aria-invalid={err(`size:${t.position}`) ? true : undefined}
                      className="h-9 rounded border px-2 text-xs"
                    />
                    <input
                      aria-label={`${t.position} tread`}
                      type="number"
                      min="0"
                      max={TREAD.max}
                      value={t.tread}
                      onChange={(e) => {
                        const tires = [...v.tires];
                        tires[i] = { ...t, tread: Number(e.target.value) };
                        update("tires", tires);
                      }}
                      aria-invalid={err(`tread:${t.position}`) ? true : undefined}
                      className="h-9 rounded border px-2 text-xs"
                    />
                  </div>
                  {swapped && <p className="ml-[52px] mt-0.5 text-[11px] font-semibold text-rep-ink">Will be recorded as a tire replacement at {t.position}.</p>}
                  {(err(`brand:${t.position}`) || err(`size:${t.position}`) || err(`tread:${t.position}`)) && <p className={`${MSG} ml-[52px]`}>{err(`brand:${t.position}`) ?? err(`size:${t.position}`) ?? `Tread must be ${err(`tread:${t.position}`)}`}</p>}
                  {!err(`tread:${t.position}`) && <TreadWarning value={t.tread} className="ml-[52px]" />}
                </div>
              );
            })}
          </div>
        </div>
        <div className="border-t px-6 py-6">
          <h3 className="mb-3 font-semibold">Brake lining (8ths, 8 = new)</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(v.brakes ?? []).map((b, i) => (
              <label key={b.position} className="flex items-center gap-2 text-xs font-semibold">
                {b.position}
                <input
                  aria-label={`${b.position} brake lining`}
                  type="number"
                  min="0"
                  max="8"
                  value={b.lining}
                  onChange={(e) => {
                    const brakes = [...(v.brakes ?? [])];
                    brakes[i] = { ...b, lining: Math.min(8, Math.max(0, Number(e.target.value))) };
                    update("brakes", brakes);
                  }}
                  className="h-9 w-16 rounded border px-2 text-xs"
                />
              </label>
            ))}
          </div>
        </div>
        <div className="border-t px-6 py-6">
          <label className="text-sm font-medium">
            Photos
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              onChange={upload}
              className="mt-2 block w-full text-sm"
            />
          </label>
          {!!v.photos?.length && (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {v.photos.map((p, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p} alt="Trailer" className="h-20 w-full rounded object-cover" />
                  <button type="button" aria-label="Remove photo" onClick={() => update("photos", v.photos!.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5">
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-3 border-t px-6 py-4">
          {attempted && Object.keys(E).length > 0 && <span className="mr-auto"><InvalidSummary count={Object.keys(E).length} /></span>}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Cancel
          </button>
          <button className="rounded-lg bg-navy px-6 py-2 text-sm font-semibold text-white">
            Save trailer
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={askHigh}
        title="Unusually high tread"
        detail={`${highTires(v.tires).map((t) => `${t.position} (${t.tread}/32)`).join(", ")} is above ${TREAD.high}/32, which is unusual for a trailer tire (new tires are usually 10–12/32). Save anyway?`}
        confirmLabel="Yes, save"
        onCancel={() => setAskHigh(false)}
        onConfirm={() => {
          setConfirmedHigh((c) => [...c, ...highTires(v.tires).map(highKey)]);
          setAskHigh(false);
          finish();
        }}
      />
    </div>
  );
}
