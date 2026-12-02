"use client";
import { useState } from "react";
import { X } from "lucide-react";
import type { Trailer } from "@/lib/data/types";
import { getSession } from "@/lib/data/session";
import { newId } from "@/lib/data/ids";
import { compressImage } from "@/lib/image";
import { data } from "@/lib/data/storage";
import { toast } from "@/lib/data/actions";
import { BRAKE_POSITIONS, TIRE_POSITIONS } from "@/lib/data/defaults";
import { US_STATES } from "@/lib/states";

export function TrailerForm({
  trailer,
  onSave,
  onClose,
}: {
  trailer?: Trailer;
  onSave: (t: Trailer) => void;
  onClose: () => void;
}) {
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
      notes: "",
      plateState: "ILLINOIS",
      brakes: BRAKE_POSITIONS.map((p) => ({ position: p, lining: 8 })),
      tires: TIRE_POSITIONS.map((p) => ({
        position: p,
        brand: "Michelin",
        size: "275/80R22.5",
        tread: 8,
        history: [8],
      })),
    },
  );
  const [error, setError] = useState("");
  const update = (k: string, val: unknown) =>
    setV({ ...v, [k]: val } as Trailer);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.unit.trim()) return setError("Unit number is required.");
    if (v.vin.length !== 17)
      return setError("VIN must be exactly 17 characters.");
    if (!v.plate.trim()) return setError("Plate is required.");
    const dup = data.trailers().find((t) => t.id !== v.id && t.unit.toLowerCase() === v.unit.trim().toLowerCase());
    if (dup) return setError("That unit number already exists.");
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
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#10243e]/35 p-4 sm:p-8">
      <form
        onSubmit={save}
        className="mx-auto max-w-3xl rounded-xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b px-6 py-5">
          <div>
            <h2 className="text-lg font-semibold text-[#10243e]">
              {trailer ? "Edit trailer" : "Add trailer"}
            </h2>
            <p className="text-sm text-[#87949d]">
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
            ["registrationExpiry", "Registration expiry"],
          ].map(([k, label]) => (
            <label key={k} className="text-sm font-medium">
              {label}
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
                className="mt-1 h-10 w-full rounded-lg border px-3 font-normal outline-none focus:border-[#769bb7]"
              />
            </label>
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
              value={v.status}
              onChange={(e) => update("status", e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border px-3"
            >
              <option>In Yard</option>
              <option>Checked Out</option>
              <option>In Maintenance</option>
              <option>Out of Service</option>
            </select>
          </label>
          <label className="sm:col-span-2 text-sm font-medium">
            Notes
            <textarea
              value={v.notes}
              onChange={(e) => update("notes", e.target.value)}
              className="mt-1 min-h-20 w-full rounded-lg border p-3 font-normal"
            />
          </label>
        </div>
        <div className="border-t px-6 py-5">
          <h3 className="mb-3 font-semibold">Tire readings</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {v.tires.map((t, i) => (
              <div
                key={t.position}
                className="grid grid-cols-[1fr_1fr_70px] gap-2"
              >
                <span className="flex items-center text-xs font-semibold">
                  {t.position}
                </span>
                <input
                  aria-label={`${t.position} brand`}
                  value={t.brand}
                  onChange={(e) => {
                    const tires = [...v.tires];
                    tires[i] = { ...t, brand: e.target.value };
                    update("tires", tires);
                  }}
                  className="h-9 rounded border px-2 text-xs"
                />
                <input
                  aria-label={`${t.position} tread`}
                  type="number"
                  min="0"
                  max="32"
                  value={t.tread}
                  onChange={(e) => {
                    const tires = [...v.tires];
                    tires[i] = { ...t, tread: Number(e.target.value) };
                    update("tires", tires);
                  }}
                  className="h-9 rounded border px-2 text-xs"
                />
              </div>
            ))}
          </div>
        </div>
        <div className="border-t px-6 py-5">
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
        <div className="border-t px-6 py-5">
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
        {error && (
          <p className="mx-6 mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3 border-t px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Cancel
          </button>
          <button className="rounded-lg bg-[#10243e] px-5 py-2 text-sm font-semibold text-white">
            Save trailer
          </button>
        </div>
      </form>
    </div>
  );
}
