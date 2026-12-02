"use client";
import { useCallback, useEffect, useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { BrakeReading, ChecklistAnswer, Customer, Handoff, RentalInfo, TireReading, Trailer } from "@/lib/data/types";
import { Camera, Check, ChevronLeft, ChevronRight, Download, QrCode, Search, TriangleAlert, Video, X } from "lucide-react";
import { getSession } from "@/lib/data/session";
import { useRouter, useSearchParams } from "next/navigation";
import { audit, toast } from "@/lib/data/actions";
import { brakeLevel, getSettings, levelColor, treadClasses, treadLevel } from "@/lib/data/settings";
import { BRAKE_POSITIONS } from "@/lib/data/defaults";
import { localDateTimeInput, newId, nowMs } from "@/lib/data/ids";
import { parseTrailerQr } from "@/lib/data/qr";
import { compressImage } from "@/lib/image";
import { checklistIssues, findOpenStartInspection, nextHandoffId } from "@/lib/compare";
import { computeCharges } from "@/lib/charges";
import { downloadHandoffPdf, downloadInvoicePdf } from "@/lib/pdf";
import { createDamageFromHandoff } from "@/lib/damage";
import { getPosition } from "@/lib/geo";
import { saveVideo, MAX_VIDEO_MB } from "@/lib/media";
import { fmtDuration, money } from "@/lib/format";
import { lpLabel } from "@/lib/states";
import { HandoffComparison } from "./handoff-comparison";
import { SignaturePad } from "./signature-pad";
import { TrailerDiagram } from "./trailer-diagram";
import { ChargesSummary } from "./charges-summary";

const damageTypes = ["Dent", "Puncture", "Scratch / scrape", "Crack", "Rust", "Missing part", "Door / latch damage", "Tire damage", "Other"];
const EXTRA_ANGLE = "Damage close-up";
const stepNames = ["Trailer", "Details", "Tires", "Brakes", "Checklist", "Media", "Review"];
type Photo = { angle: string; src: string };
type Clip = { blob: Blob; url: string; name: string };
type Mode = "Start inspection" | "Check-in";

export function HandoffWizard({ mode }: { mode: Mode }) {
  const presetId = useSearchParams().get("trailer");
  return <WizardInner key={`${mode}-${presetId}`} mode={mode} presetId={presetId} />;
}

function WizardInner({ mode, presetId }: { mode: Mode; presetId: string | null }) {
  const router = useRouter();
  const settings = getSettings();
  const requiredAngles = settings.photoAngles;
  const allAngles = [...requiredAngles, EXTRA_ANGLE];
  const session = getSession();

  const [trailers] = useState<Trailer[]>(() => data.trailers());
  const [drivers] = useState(() => data.drivers());
  const [customers, setCustomers] = useState<Customer[]>(() => data.customers());
  const eligible = useCallback((t: Trailer) => (mode === "Start inspection" ? t.status === "In Yard" : t.status === "Checked Out"), [mode]);
  const [startedAt] = useState(() => nowMs());

  const [preset] = useState(() => {
    const t = presetId ? trailers.find((x) => x.id === presetId) : undefined;
    return t && eligible(t) ? t : undefined;
  });
  const cloneTires = (t?: Trailer): TireReading[] => t?.tires.map((x) => ({ ...x, history: [...x.history], gauge: undefined })) ?? [];
  const cloneBrakes = (t?: Trailer): BrakeReading[] => BRAKE_POSITIONS.map((p) => ({ position: p, lining: t?.brakes?.find((b) => b.position === p)?.lining ?? 8 }));

  const [step, setStep] = useState(1);
  const [trailerId, setTrailerId] = useState(preset?.id ?? "");
  const [tires, setTires] = useState<TireReading[]>(() => cloneTires(preset));
  const [brakes, setBrakes] = useState<BrakeReading[]>(() => cloneBrakes(preset));
  const [driverId, setDriverId] = useState(mode === "Check-in" ? (preset?.currentDriverId ?? "") : "");
  const [when, setWhen] = useState(() => localDateTimeInput());
  const [odometer, setOdometer] = useState("");
  const [destination, setDestination] = useState("");
  const [department, setDepartment] = useState(settings.defaultDepartment);
  const [location, setLocation] = useState(settings.yards[0] ?? settings.location);
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  // rental (start inspection)
  const [customerId, setCustomerId] = useState("");
  const [newCustomer, setNewCustomer] = useState("");
  const [dateOfRent, setDateOfRent] = useState(() => localDateTimeInput().slice(0, 10));
  const [driverTruck, setDriverTruck] = useState("");
  const [weeklyRent, setWeeklyRent] = useState(String(settings.weeklyRent));
  const [tireRate, setTireRate] = useState(String(settings.tireRate));
  const [brakeRate, setBrakeRate] = useState(String(settings.brakeRate));
  // checklist, media, signatures
  const [checklist, setChecklist] = useState<Record<string, ChecklistAnswer>>({});
  const [agreed, setAgreed] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoAngle, setPhotoAngle] = useState(requiredAngles[0] ?? EXTRA_ANGLE);
  const [clips, setClips] = useState<Clip[]>([]);
  const [damageTags, setDamageTags] = useState<string[]>([]);
  const [tagAngle, setTagAngle] = useState(requiredAngles[0] ?? EXTRA_ANGLE);
  const [tagType, setTagType] = useState(damageTypes[0]);
  const [tagNote, setTagNote] = useState("");
  const [driverSig, setDriverSig] = useState("");
  const [staffSig, setStaffSig] = useState("");
  const [esign, setEsign] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Handoff | null>(null);
  const [damageId, setDamageId] = useState("");

  const trailer = trailers.find((t) => t.id === trailerId);
  const driverName = (id: string) => drivers.find((d) => d.id === id)?.name || id;
  const previous = trailer && mode === "Check-in" ? findOpenStartInspection(data.handoffs(), trailer.id) : undefined;

  const selectTrailer = useCallback(
    (t: Trailer) => {
      setTrailerId(t.id);
      setTires(t.tires.map((x) => ({ ...x, history: [...x.history], gauge: undefined })));
      setBrakes(BRAKE_POSITIONS.map((p) => ({ position: p, lining: t.brakes?.find((b) => b.position === p)?.lining ?? 8 })));
      setDriverId(mode === "Check-in" ? (t.currentDriverId ?? "") : "");
      setError("");
    },
    [mode, setError, setTires, setBrakes, setTrailerId, setDriverId],
  );

  // QR scanner (camera)
  useEffect(() => {
    if (!scanning) return;
    let cancelled = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (cancelled) return;
      scanner = new Html5Qrcode("qr-reader");
      scanner
        .start(
          { facingMode: "environment" },
          { fps: 10, qrbox: 220 },
          (text) => {
            const id = parseTrailerQr(text);
            const t = id ? data.trailers().find((x) => x.id === id) : undefined;
            if (!t) return toast("That QR code is not a TrailerLog trailer label", "error");
            selectTrailer(t);
            setScanning(false);
            toast(`Scanned ${t.unit}`);
          },
          () => {},
        )
        .catch(() => {
          toast("Camera unavailable. Allow camera access or search for the trailer instead.", "error");
          setScanning(false);
        });
    });
    return () => {
      cancelled = true;
      const s = scanner;
      if (s) s.stop().then(() => s.clear()).catch(() => {});
    };
  }, [scanning, selectTrailer]);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const f of files) {
      try {
        const src = await compressImage(f);
        setPhotos((p) => [...p, { angle: photoAngle, src }]);
      } catch {
        toast("Could not read that image", "error");
      }
    }
  };
  const uploadGauge = async (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const src = await compressImage(f, 480, 0.5);
      setTires((ts) => ts.map((x, j) => (j === i ? { ...x, gauge: src } : x)));
    } catch {
      toast("Could not read that image", "error");
    }
  };
  const addClip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return toast(`Video is too large (limit ${MAX_VIDEO_MB} MB)`, "error");
    if (clips.length >= 3) return toast("Up to 3 videos per inspection", "error");
    setClips((c) => [...c, { blob: f, url: URL.createObjectURL(f), name: f.name }]);
  };
  const addTag = () => {
    setDamageTags((t) => [...t, `${tagAngle}: ${tagType}${tagNote.trim() ? ` — ${tagNote.trim()}` : ""}`]);
    setTagNote("");
  };
  const answer = (label: string, value: string, ok: boolean) => setChecklist((c) => ({ ...c, [label]: { ok, value, note: c[label]?.note ?? "" } }));

  const missingAngles = requiredAngles.filter((a) => !photos.some((p) => p.angle === a));
  const issues = checklistIssues(checklist);
  const damageReported = damageTags.length > 0 || issues.length > 0;

  const validate = (s: number): string => {
    if (s === 1) {
      if (!trailer) return "Scan a QR label or pick a trailer.";
      if (!eligible(trailer)) return `${trailer.unit} is ${trailer.status}; ${mode === "Start inspection" ? "only trailers In Yard can be checked out" : "only Checked Out trailers can be checked in"}.`;
    }
    if (s === 2) {
      if (!driverId) return "Select the driver.";
      if (!when) return "Enter the date and time.";
      if (!odometer || Number(odometer) <= 0) return "Enter the odometer / hub reading.";
      if (!department || !location) return "Choose a department and a location.";
      if (mode === "Start inspection") {
        if (!customerId) return "Choose the customer (lessee company).";
        if (customerId === "__new" && !newCustomer.trim()) return "Enter the new customer name.";
        if (!dateOfRent) return "Enter the date of rent.";
        if (!driverTruck.trim()) return "Enter the driver's truck #.";
        if ([weeklyRent, tireRate, brakeRate].some((v) => v === "" || Number(v) < 0)) return "Rental rates must be 0 or more.";
      }
    }
    if (s === 3 && tires.some((t) => !Number.isFinite(t.tread) || t.tread < 0 || t.tread > 32)) return "Tread must be between 0 and 32.";
    if (s === 5) {
      const open = settings.checklist.filter((i) => !checklist[i.label]);
      if (open.length) return `Answer every checklist item (${open.length} left, e.g. ${open[0].label}).`;
      if (!agreed) return "The lessee must tick the agreement checkbox.";
    }
    if (s === 6 && missingAngles.length) return `Missing required photo: ${missingAngles.join(", ")}.`;
    if (s === 7) {
      if (!staffSig) return "Staff signature is required.";
      if (!driverSig && !esign) return "The driver must sign on screen, or choose eSign to send the report for remote signature.";
    }
    return "";
  };
  const next = () => {
    const err = validate(step);
    setError(err);
    if (!err) setStep(step + 1);
  };

  const rentalDraft = (): RentalInfo | undefined => {
    if (mode === "Check-in") return previous?.rental;
    if (!trailer) return undefined;
    const c = customers.find((x) => x.id === customerId);
    return {
      customerId, customerName: customerId === "__new" ? newCustomer.trim() : (c?.name ?? ""), dateOfRent, driverName: driverName(driverId), driverTruck: driverTruck.trim(),
      unit: trailer.unit, vin: trailer.vin, year: trailer.year, make: trailer.make, plate: trailer.plate, plateState: trailer.plateState ?? "",
      weeklyRent: Number(weeklyRent), tireRate: Number(tireRate), brakeRate: Number(brakeRate),
    };
  };
  const chargesPreview =
    mode === "Check-in" && previous?.rental
      ? computeCharges({ outDate: previous.date, inDate: new Date(when || nowMs()).toISOString(), rental: previous.rental, outTires: previous.tires, inTires: tires, outBrakes: previous.brakes, inBrakes: brakes, rounding: settings.rentRounding })
      : undefined;

  const save = async () => {
    const err = validate(7) || validate(1) || validate(2) || validate(5);
    if (err || !trailer) return setError(err || "Select a trailer.");
    setSaving(true);
    setError("");
    const geo = await getPosition();
    const videos: string[] = [];
    for (const c of clips) {
      try {
        videos.push(await saveVideo(c.blob));
      } catch {
        toast(`Could not store video ${c.name}`, "error");
      }
    }
    let rental = rentalDraft();
    // new customer
    if (mode === "Start inspection" && customerId === "__new" && rental) {
      const created: Customer = { company_id: session.company_id, id: newId("c"), name: newCustomer.trim(), contact: "", phone: "", email: "", address: "" };
      if (write("customers", [created, ...data.customers()])) {
        setCustomers((c) => [created, ...c]);
        rental = { ...rental, customerId: created.id };
        audit("Customer created", created.name, "/customers");
      }
    }
    const all = data.handoffs();
    const id = nextHandoffId(all);
    const tireChanges = tires.map((t, i) => {
      const old = previous?.tires?.find((x) => x.position === t.position)?.tread ?? trailer.tires[i]?.tread ?? t.tread;
      const d = t.tread - old;
      return `${t.position}: ${old}/32 → ${t.tread}/32 (${d >= 0 ? "+" : ""}${d}/32)`;
    });
    const handoff: Handoff = {
      company_id: session.company_id,
      id,
      trailerId: trailer.id,
      driverId,
      type: mode,
      date: new Date(when).toISOString(),
      status: damageReported ? "Pending review" : "Completed",
      state: mode === "Start inspection" ? "Open" : "Closed",
      linkedId: mode === "Check-in" ? previous?.id : undefined,
      department,
      location,
      durationSec: Math.max(1, Math.round((nowMs() - startedAt) / 1000)),
      damageReported,
      geo,
      rental,
      checklist,
      tires,
      brakes,
      photos: photos.map((p) => `${p.angle}|${p.src}`),
      videos,
      damageTags,
      agreed,
      agreementText: settings.agreementText,
      signature: driverSig || undefined,
      staffSignature: staffSig,
      odometer: Number(odometer),
      destination: destination.trim(),
      createdBy: session.name,
      esign: esign ? { token: newId("tok"), requestedAt: new Date().toISOString(), requestedBy: session.name } : undefined,
      comparison: mode === "Check-in" ? { tireChanges, newDamage: [...damageTags, ...issues.map((i) => i.item)] } : undefined,
      charges: chargesPreview,
    };
    const next = [handoff, ...all.map((h) => (previous && h.id === previous.id ? { ...h, state: "Closed" as const, linkedId: id } : h))];
    if (!write("handoffs", next)) return setSaving(false);
    const holder = trailer.currentDriverId;
    write(
      "trailers",
      data.trailers().map((t) =>
        t.id === trailer.id
          ? { ...t, status: (mode === "Start inspection" ? "Checked Out" : "In Yard") as Trailer["status"], currentDriverId: mode === "Start inspection" ? driverId : undefined, tires: tires.map((x) => ({ ...x, gauge: undefined, history: [...x.history, x.tread].slice(-12) })), brakes }
          : t,
      ),
    );
    write(
      "drivers",
      data.drivers().map((d) => {
        if (mode === "Start inspection") return d.id === driverId ? { ...d, currentTrailerId: trailer.id } : d;
        return d.id === driverId || d.id === holder ? { ...d, currentTrailerId: undefined } : d;
      }),
    );
    audit(`${mode} completed`, `${trailer.unit} · ${driverName(driverId)}${damageReported ? " · damage reported" : ""}${chargesPreview ? ` · charges ${money(chargesPreview.total)}` : ""}`, `/handoffs/${id}`);
    if (handoff.esign) audit("eSign requested", `${id} · ${trailer.unit}`, `/handoffs/${id}`);
    setSaving(false);
    setSaved(handoff);
    toast(`${mode} saved. ${trailer.unit} is now ${mode === "Start inspection" ? "Checked Out" : "In Yard"}.`);
  };
  const download = () => {
    if (!saved || !trailer) return;
    downloadHandoffPdf({ handoff: saved, trailer, driverName: driverName(saved.driverId), settings, previous });
    audit("PDF report downloaded", `${saved.id} · ${trailer.unit}`, `/handoffs/${saved.id}`);
  };
  const invoice = () => {
    if (!saved || !trailer) return;
    downloadInvoicePdf({ handoff: saved, trailer, customer: customers.find((c) => c.id === saved.rental?.customerId), settings, checkout: previous });
    audit("Invoice downloaded", `${saved.id} · ${trailer.unit}`, `/handoffs/${saved.id}`);
  };
  const makeDamage = () => {
    if (!saved) return;
    const r = createDamageFromHandoff(saved);
    if (r) {
      setDamageId(r.id);
      toast(`Damage report ${r.id} created`);
    }
  };

  const btn = "flex h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold";
  const input = "mt-1 h-12 w-full rounded-lg border px-3 font-normal sm:h-11";
  const readonly = "mt-1 flex h-11 w-full items-center rounded-lg border bg-[#f7f9fa] px-3 text-sm text-[#52616b]";
  const trailerList = trailers
    .filter((t) => `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(eligible(b)) - Number(eligible(a)) || a.unit.localeCompare(b.unit))
    .slice(0, 30);
  const chosenCustomer = customers.find((c) => c.id === customerId);

  return (
    <div className="mx-auto max-w-4xl pb-24">
      <div className="mb-6 flex items-center gap-2">
        {stepNames.map((l, i) => (
          <div key={l} className="flex flex-1 items-center">
            <div className="flex flex-col items-center gap-1">
              <div className={`grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${step >= i + 1 ? "bg-[#10243e] text-white" : "bg-[#e7eaed] text-[#87949d]"}`}>
                {step > i + 1 ? <Check size={14} /> : i + 1}
              </div>
              <span className="hidden text-[10px] text-[#87949d] sm:block">{l}</span>
            </div>
            {i < stepNames.length - 1 && <div className={`mx-1 h-px flex-1 ${step > i + 1 ? "bg-[#10243e]" : "bg-[#e7eaed]"}`} />}
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-white p-5 sm:p-7">
        {step === 1 && (
          <div>
            <h2 className="text-xl font-semibold">Select or scan trailer</h2>
            <p className="mt-1 text-sm text-[#87949d]">{mode === "Start inspection" ? "Only trailers that are In Yard can be rented out." : "Only trailers that are Checked Out can be checked in."}</p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button onClick={() => setScanning(!scanning)} className={`${btn} border sm:flex-1`}>
                <QrCode size={18} />
                {scanning ? "Stop scanning" : "Scan QR label"}
              </button>
              <div className="flex h-12 flex-1 items-center gap-2 rounded-lg border px-3">
                <Search size={16} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Unit, VIN or plate" className="w-full outline-none" />
              </div>
            </div>
            {scanning && <div id="qr-reader" className="mt-4 overflow-hidden rounded-lg border" />}
            <div className="mt-4 max-h-80 overflow-y-auto">
              {trailerList.map((t) => (
                <button
                  key={t.id}
                  onClick={() => selectTrailer(t)}
                  className={`mb-2 flex w-full items-center justify-between rounded-lg border p-3 text-left ${trailerId === t.id ? "border-[#769bb7] bg-[#f3f7fa]" : "hover:bg-[#fafbfc]"} ${eligible(t) ? "" : "opacity-50"}`}
                >
                  <div>
                    <p className="font-semibold">{t.unit}</p>
                    <p className="text-xs text-[#87949d]">{t.make} · {lpLabel(t.plate, t.plateState)}</p>
                  </div>
                  <span className="text-xs">{t.status}</span>
                </button>
              ))}
              {!trailerList.length && <p className="py-6 text-center text-sm text-[#87949d]">No trailers match.</p>}
            </div>
          </div>
        )}
        {step === 2 && trailer && (
          <div>
            <h2 className="text-xl font-semibold">General info · {trailer.unit}</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Department
                <select value={department} onChange={(e) => setDepartment(e.target.value)} className={input}>
                  {settings.departments.map((d) => <option key={d}>{d}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">
                Location (yard)
                <select value={location} onChange={(e) => setLocation(e.target.value)} className={input}>
                  {settings.yards.map((d) => <option key={d}>{d}</option>)}
                </select>
              </label>
              <div className="text-sm font-medium">
                Type · status
                <div className={readonly}>{mode === "Start inspection" ? "Start inspection · Open" : "Check-in · Closed"}</div>
              </div>
              <div className="text-sm font-medium">
                User
                <div className={readonly}>{session.name}</div>
              </div>
              <label className="text-sm font-medium">
                Driver name
                <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={input}>
                  <option value="">Select driver</option>
                  {drivers.filter((d) => d.status === "Active" || d.id === driverId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">
                Created at
                <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
              </label>
              <label className="text-sm font-medium">
                Odometer / hub reading
                <input type="number" inputMode="numeric" min="0" value={odometer} onChange={(e) => setOdometer(e.target.value)} className={input} />
              </label>
              <label className="text-sm font-medium">
                Destination
                <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Optional" className={input} />
              </label>
            </div>
            {mode === "Start inspection" ? (
              <>
                <h3 className="mt-7 font-semibold">Rental</h3>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    Date of rent
                    <input type="date" value={dateOfRent} onChange={(e) => setDateOfRent(e.target.value)} className={input} />
                  </label>
                  <label className="text-sm font-medium">
                    Customer name (lessee)
                    <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={input}>
                      <option value="">Select customer</option>
                      {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      <option value="__new">+ Add new customer…</option>
                    </select>
                  </label>
                  {customerId === "__new" && (
                    <label className="text-sm font-medium sm:col-span-2">
                      New customer name
                      <input value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} placeholder="Company name (add contact details later in Customers)" className={input} />
                    </label>
                  )}
                  {chosenCustomer && <p className="text-xs text-[#87949d] sm:col-span-2">{chosenCustomer.contact} · {chosenCustomer.phone}</p>}
                  <div className="text-sm font-medium">
                    Driver name
                    <div className={readonly}>{driverName(driverId) || "Select the driver above"}</div>
                  </div>
                  <label className="text-sm font-medium">
                    Driver truck #
                    <input value={driverTruck} onChange={(e) => setDriverTruck(e.target.value)} className={input} />
                  </label>
                  {(
                    [
                      ["Unit #", trailer.unit],
                      ["VIN", trailer.vin],
                      ["Year", String(trailer.year)],
                      ["Make", trailer.make],
                      ["LP # (plate – state)", lpLabel(trailer.plate, trailer.plateState)],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="text-sm font-medium">
                      {k}
                      <div className={readonly}>{v}</div>
                    </div>
                  ))}
                  <label className="text-sm font-medium">
                    Weekly rent ($)
                    <input type="number" min="0" step="0.01" value={weeklyRent} onChange={(e) => setWeeklyRent(e.target.value)} className={input} />
                  </label>
                  <label className="text-sm font-medium">
                    Charge per 1/32 of tire wear ($)
                    <input type="number" min="0" step="0.01" value={tireRate} onChange={(e) => setTireRate(e.target.value)} className={input} />
                  </label>
                  <label className="text-sm font-medium">
                    Charge per 1/8 of brake wear ($)
                    <input type="number" min="0" step="0.01" value={brakeRate} onChange={(e) => setBrakeRate(e.target.value)} className={input} />
                  </label>
                </div>
              </>
            ) : (
              <div className="mt-7 rounded-lg border p-4 text-sm">
                <h3 className="font-semibold">Open rental</h3>
                {previous?.rental ? (
                  <p className="mt-2 text-[#52616b]">
                    {previous.rental.customerName} · rented {previous.rental.dateOfRent} · truck {previous.rental.driverTruck || "—"} · {money(previous.rental.weeklyRent)}/week · {money(previous.rental.tireRate)} per 1/32 · {money(previous.rental.brakeRate)} per 1/8 (from {previous.id})
                  </p>
                ) : (
                  <p className="mt-2 text-amber-700">No open rental start inspection was found for this trailer, so no wear charges can be calculated.</p>
                )}
              </div>
            )}
          </div>
        )}
        {step === 3 && (
          <div>
            <h2 className="text-xl font-semibold">Tires · tread depth in 32nds</h2>
            <p className="mt-1 text-sm text-[#87949d]">Green ≥ {settings.greenThreshold}/32 · amber ≥ {settings.amberThreshold}/32 · red below. Add a gauge photo as proof (optional).</p>
            <div className="mt-4">
              <TrailerDiagram tires={tires} brakes={brakes} settings={settings} />
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {tires.map((t, i) => (
                <div key={t.position} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{t.position}</p>
                      <input value={t.brand} aria-label={`${t.position} brand`} onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, brand: e.target.value } : x)))} className="mt-1 h-9 w-32 rounded border px-2 text-xs" />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max="32"
                        aria-label={`${t.position} tread`}
                        value={t.tread}
                        onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, tread: Number(e.target.value) } : x)))}
                        className={`h-11 w-16 rounded border text-center font-semibold ${treadClasses[treadLevel(t.tread, settings)]}`}
                      />
                      <span className="text-xs">/32</span>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    {t.gauge ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={t.gauge} alt={`${t.position} gauge`} className="h-12 w-16 rounded object-cover" />
                        <button onClick={() => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, gauge: undefined } : x)))} className="text-xs text-red-600 underline">Remove photo</button>
                      </>
                    ) : (
                      <label className="flex cursor-pointer items-center gap-1 text-xs text-[#557087] underline">
                        <Camera size={13} /> Gauge photo
                        <input type="file" accept="image/*" capture="environment" aria-label={`${t.position} gauge photo`} onChange={(e) => uploadGauge(i, e)} className="hidden" />
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {step === 4 && (
          <div>
            <h2 className="text-xl font-semibold">Brakes · lining remaining in 8ths</h2>
            <p className="mt-1 text-sm text-[#87949d]">8/8 = new. Green ≥ {settings.brakeGreen}/8 · amber ≥ {settings.brakeAmber}/8 · red below.</p>
            <div className="mt-4">
              <TrailerDiagram tires={tires} brakes={brakes} settings={settings} />
            </div>
            <div className="mt-5 space-y-3">
              {brakes.map((b, i) => (
                <div key={b.position} className="rounded-lg border p-3">
                  <p className="font-semibold">
                    Brake {b.position} <span className="text-xs font-normal text-[#87949d]">(axle {b.position[0]}, {b.position[2] === "R" ? "right" : "left"})</span>
                  </p>
                  <div className="mt-2 grid grid-cols-9 gap-1.5">
                    {Array.from({ length: 9 }, (_, n) => {
                      const on = b.lining === n;
                      const c = levelColor[brakeLevel(n, settings)];
                      return (
                        <button
                          key={n}
                          aria-label={`${b.position} ${n} of 8`}
                          onClick={() => setBrakes((bs) => bs.map((x, j) => (j === i ? { ...x, lining: n } : x)))}
                          style={on ? { background: c, borderColor: c, color: "#fff" } : { borderColor: c, color: c }}
                          className="h-12 rounded-lg border-2 text-sm font-bold"
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {step === 5 && (
          <div>
            <h2 className="text-xl font-semibold">Equipment & condition checklist</h2>
            <div className="mt-5 space-y-3">
              {settings.checklist.map((item) => {
                const a = checklist[item.label];
                return (
                  <div key={item.id} className="rounded-lg border p-3">
                    <p className="font-medium">{item.label}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.options.map((o) => {
                        const on = a?.value === o.label;
                        return (
                          <button
                            key={o.label}
                            onClick={() => answer(item.label, o.label, !o.issue)}
                            className={`h-11 rounded-lg px-4 text-sm ${on ? (o.issue ? "bg-red-600 text-white" : "bg-green-600 text-white") : "border"}`}
                          >
                            {o.label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      aria-label={`${item.label} note`}
                      placeholder={a && !a.ok ? "Describe the issue" : "Note (optional)"}
                      value={a?.note ?? ""}
                      onChange={(e) => setChecklist((c) => ({ ...c, [item.label]: { ok: c[item.label]?.ok ?? true, value: c[item.label]?.value, note: e.target.value } }))}
                      className="mt-2 h-11 w-full rounded border px-2 text-sm"
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-6 rounded-lg border bg-[#fafbfc] p-4">
              <p className="text-xs font-semibold tracking-wide text-[#87949d]">AGREEMENT</p>
              <p className="mt-2 text-sm leading-6">{settings.agreementText}</p>
              <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="h-5 w-5" />
                Agree
              </label>
            </div>
          </div>
        )}
        {step === 6 && (
          <div>
            <h2 className="text-xl font-semibold">Photos & video</h2>
            <p className="mt-1 text-sm text-[#87949d]">One photo per required angle ({requiredAngles.length}). Add more any time.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {allAngles.map((a) => {
                const n = photos.filter((p) => p.angle === a).length;
                return (
                  <button key={a} onClick={() => setPhotoAngle(a)} className={`rounded-full px-3 py-2 text-xs ${photoAngle === a ? "bg-[#10243e] text-white" : n ? "border border-green-300 bg-green-50 text-green-800" : "border"}`}>
                    {n > 0 && "✓ "}{a}{n > 1 ? ` (${n})` : ""}
                  </button>
                );
              })}
            </div>
            <label className="mt-4 flex h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed bg-[#fafbfc]">
              <Camera size={22} className="text-[#87949d]" />
              <span className="mt-2 text-sm font-medium">Capture or upload · {photoAngle}</span>
              <input type="file" accept="image/*" capture="environment" multiple data-testid="photo-input" onChange={upload} className="hidden" />
            </label>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {photos.map((p, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.src} alt={`${p.angle} photo`} className="h-28 w-full rounded-lg object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-white/90 px-2 py-1 text-[10px]">{p.angle}</span>
                  <button aria-label="Remove photo" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full bg-white/90 p-1"><X size={12} /></button>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-lg border p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><Video size={16} /> Walk-around video <span className="font-normal text-[#87949d]">(optional · up to 3 clips · {MAX_VIDEO_MB} MB each)</span></p>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className={`${btn} cursor-pointer border`}>
                  <Video size={16} /> Record video
                  <input type="file" accept="video/*" capture="environment" onChange={addClip} className="hidden" />
                </label>
                <label className={`${btn} cursor-pointer border`}>
                  Upload video
                  <input type="file" accept="video/*" data-testid="video-input" onChange={addClip} className="hidden" />
                </label>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {clips.map((c, i) => (
                  <div key={c.url} className="relative">
                    <video src={c.url} controls className="h-40 w-full rounded-lg bg-black" />
                    <button aria-label="Remove video" onClick={() => setClips((cs) => cs.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full bg-white/90 p-1"><X size={12} /></button>
                    <p className="mt-1 truncate text-xs text-[#87949d]">{c.name}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-6 rounded-lg border p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><TriangleAlert size={16} className="text-red-600" /> Damage tags</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
                <select aria-label="Damage angle" value={tagAngle} onChange={(e) => setTagAngle(e.target.value)} className="h-11 rounded-lg border px-2 text-sm">
                  {allAngles.map((a) => <option key={a}>{a}</option>)}
                </select>
                <select aria-label="Damage type" value={tagType} onChange={(e) => setTagType(e.target.value)} className="h-11 rounded-lg border px-2 text-sm">
                  {damageTypes.map((a) => <option key={a}>{a}</option>)}
                </select>
                <input value={tagNote} onChange={(e) => setTagNote(e.target.value)} placeholder="Note (optional)" className="h-11 rounded-lg border px-2 text-sm" />
                <button onClick={addTag} className="h-11 rounded-lg bg-[#10243e] px-4 text-sm font-semibold text-white">Add tag</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {damageTags.map((t, i) => (
                  <span key={i} className="flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                    {t}
                    <button aria-label="Remove tag" onClick={() => setDamageTags((d) => d.filter((_, j) => j !== i))}><X size={12} /></button>
                  </span>
                ))}
                {!damageTags.length && <span className="text-xs text-[#87949d]">No damage tagged.</span>}
              </div>
            </div>
          </div>
        )}
        {step === 7 && trailer && (
          <div>
            <h2 className="text-xl font-semibold">Review & signatures</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-[#f7f9fa] p-4 text-sm">
                <p className="text-xs text-[#87949d]">Trailer · driver</p>
                <p className="mt-1 font-semibold">{trailer.unit} · {driverName(driverId)}</p>
                <p className="mt-3 text-xs text-[#87949d]">Department · location</p>
                <p className="mt-1 font-semibold">{department} · {location}</p>
                <p className="mt-3 text-xs text-[#87949d]">Odometer</p>
                <p className="mt-1 font-semibold">{Number(odometer).toLocaleString()}</p>
              </div>
              <div className="rounded-lg bg-[#f7f9fa] p-4 text-sm">
                <p className="text-xs text-[#87949d]">Handoff</p>
                <p className="mt-1 font-semibold">{mode} → {mode === "Start inspection" ? "Checked Out (Open)" : "In Yard (Closed)"}</p>
                <p className="mt-3 text-xs text-[#87949d]">Photos · videos · damage tags · checklist issues</p>
                <p className="mt-1 font-semibold">{photos.length} · {clips.length} · {damageTags.length} · {issues.length}</p>
                <p className="mt-3 text-xs text-[#87949d]">Damage</p>
                <p className={`mt-1 font-semibold ${damageReported ? "text-red-600" : "text-green-700"}`}>{damageReported ? "Damage Reported" : "No Damage"}</p>
              </div>
            </div>
            {mode === "Start inspection" && (
              <p className="mt-4 rounded-lg border p-3 text-sm">
                <b>Rental:</b> {customerId === "__new" ? newCustomer : chosenCustomer?.name} · {money(Number(weeklyRent))}/week · {money(Number(tireRate))} per 1/32 tire · {money(Number(brakeRate))} per 1/8 brake
              </p>
            )}
            {mode === "Check-in" && (
              <div className="mt-6">
                <h3 className="font-semibold">Comparison with start inspection</h3>
                <HandoffComparison current={{ tires, brakes, photos: photos.map((p) => `${p.angle}|${p.src}`), checklist, damageTags }} previous={previous} />
                {chargesPreview && (
                  <div className="mt-6">
                    <h3 className="mb-2 font-semibold">Charges summary (preview)</h3>
                    <ChargesSummary charges={chargesPreview} />
                    <p className="mt-2 text-xs text-[#87949d]">Staff can adjust or waive lines on the report page after saving.</p>
                  </div>
                )}
              </div>
            )}
            {!saved && (
              <div className="mt-6 space-y-5">
                <SignaturePad label="Driver signature" value={driverSig} onChange={setDriverSig} />
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={esign} onChange={(e) => setEsign(e.target.checked)} className="mt-0.5 h-5 w-5" />
                  <span>
                    <b>eSign:</b> let the driver review and sign remotely instead. A share link is created when you save{driverSig ? " (the on-screen signature above is kept too)" : ""}.
                  </span>
                </label>
                <SignaturePad label="Staff signature" value={staffSig} onChange={setStaffSig} />
              </div>
            )}
            {saved && (
              <div className="mt-6 space-y-2 rounded-lg border border-green-200 bg-green-50 p-4">
                <p className="font-semibold text-green-800">{saved.id} saved · {trailer.unit} is now {mode === "Start inspection" ? "Checked Out" : "In Yard"} · duration {fmtDuration(saved.durationSec)}</p>
                <p className="text-sm text-green-900">{saved.geo ? `GPS captured: ${saved.geo.lat.toFixed(4)}, ${saved.geo.lng.toFixed(4)}` : "Location unavailable (permission denied or not supported)."}</p>
                {saved.status === "Pending review" && <p className="text-sm text-amber-800">Damage was reported, so this handoff is marked Pending review.</p>}
                {saved.esign && <p className="text-sm">eSign requested. Open the report and use the <b>eSign</b> button to copy the signing link.</p>}
              </div>
            )}
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white/95 px-5 py-3 backdrop-blur lg:left-[248px]">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
          {step > 1 && !saved ? (
            <button onClick={() => { setError(""); setStep(step - 1); }} className={`${btn} border bg-white`}>
              <ChevronLeft size={16} />
              Back
            </button>
          ) : (
            <span />
          )}
          {step < 7 ? (
            <button onClick={next} className={`${btn} bg-[#10243e] text-white`}>
              Next
              <ChevronRight size={16} />
            </button>
          ) : saved ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => router.push(`/handoffs/${saved.id}`)} className={`${btn} border bg-white`}>View report</button>
              {mode === "Check-in" && (
                <>
                  <button onClick={invoice} className={`${btn} border bg-white`}>Rental invoice</button>
                  {damageId ? (
                    <button onClick={() => router.push("/damages")} className={`${btn} border bg-white`}>{damageId} created · open</button>
                  ) : (
                    <button onClick={makeDamage} className={`${btn} border border-red-200 bg-white text-red-700`}>Create damage report</button>
                  )}
                </>
              )}
              <button onClick={download} className={`${btn} bg-[#10243e] text-white`}>
                <Download size={16} />
                Download PDF
              </button>
            </div>
          ) : (
            <button onClick={save} disabled={saving} className={`${btn} bg-[#10243e] text-white disabled:opacity-60`}>{saving ? "Saving…" : mode === "Check-in" ? "Save Check-in" : "Save inspection"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
