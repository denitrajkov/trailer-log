"use client";
import { useCallback, useEffect, useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { BrakeReading, ChecklistAnswer, Customer, Handoff, RentalInfo, TireEvent, TireReading, Trailer } from "@/lib/data/types";
import { Camera, Check, ChevronLeft, ChevronRight, Download, QrCode, Search, TriangleAlert, Video, X } from "lucide-react";
import { getSession } from "@/lib/data/session";
import { useRouter, useSearchParams } from "next/navigation";
import { audit, toast } from "@/lib/data/actions";
import { brakeLevel, getSettings, levelColor, treadClasses, treadLevel } from "@/lib/data/settings";
import { BRAKE_POSITIONS } from "@/lib/data/defaults";
import { localDateTimeInput, newId, nowMs } from "@/lib/data/ids";
import { parseTrailerQr } from "@/lib/data/qr";
import { FEATURES } from "@/lib/features";
import { compressImage } from "@/lib/image";
import { checklistIssues, findOpenStartInspection, nextHandoffId, replacementText, specLabel } from "@/lib/compare";
import { computeCharges, rentalDays } from "@/lib/charges";
import { downloadHandoffPdf, downloadInvoicePdf } from "@/lib/pdf";
import { createDamageFromHandoff } from "@/lib/damage";
import { getPosition } from "@/lib/geo";
import { saveVideo, MAX_VIDEO_MB } from "@/lib/media";
import { fmtDuration, money } from "@/lib/format";
import { lpLabel } from "@/lib/states";
import { HandoffComparison } from "./handoff-comparison";
import { TreadWarning } from "./tread-warning";
import { ConfirmDialog } from "./confirm";
import { highKey, highTires, treadProblem, TREAD } from "@/lib/tires";
import { SignaturePad } from "./signature-pad";
import { TrailerDiagram } from "./trailer-diagram";
import { ChargesSummary } from "./charges-summary";

const damageTypes = ["Dent", "Puncture", "Scratch / scrape", "Crack", "Rust", "Missing part", "Door / latch damage", "Tire damage", "Other"];
const EXTRA_ANGLE = "Damage close-up";
const stepNames = ["Trailer", "Details", "Tires & brakes", "Checklist & photos", "Review & sign"];
/** A required photo angle is shown next to the checklist item it documents; all other angles go in "Other photos". */
const ANGLE_ITEM: Record<string, string> = { "Rear / doors": "Doors", Interior: "Floor", "Left side": "Walls", "Right side": "Walls" };
type Photo = { angle: string; src: string };
type Clip = { blob: Blob; url: string; name: string };
type Mode = "Check-out" | "Check-in";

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
  const isIn = mode === "Check-in";

  const [trailers] = useState<Trailer[]>(() => data.trailers());
  const [drivers] = useState(() => data.drivers());
  const [customers, setCustomers] = useState<Customer[]>(() => data.customers());
  // the picker only offers trailers that can take this action
  const eligible = useCallback((t: Trailer) => (isIn ? t.status === "Checked Out" : t.status === "In Yard"), [isIn]);
  const [startedAt] = useState(() => nowMs());

  const [preset] = useState(() => {
    const t = presetId ? trailers.find((x) => x.id === presetId) : undefined;
    return t && eligible(t) ? t : undefined;
  });
  const cloneTires = (t?: Trailer): TireReading[] => t?.tires.map((x) => ({ ...x, history: [...x.history], gauge: undefined })) ?? [];
  const cloneBrakes = (t?: Trailer): BrakeReading[] => BRAKE_POSITIONS.map((p) => ({ position: p, lining: t?.brakes?.find((b) => b.position === p)?.lining ?? 8 }));

  // started from the "Currently out" list or a trailer page: skip the picker
  const [step, setStep] = useState(preset ? 2 : 1);
  const [trailerId, setTrailerId] = useState(preset?.id ?? "");
  const [tires, setTires] = useState<TireReading[]>(() => cloneTires(preset));
  const [brakes, setBrakes] = useState<BrakeReading[]>(() => cloneBrakes(preset));
  const [driverId, setDriverId] = useState("");
  const [when, setWhen] = useState(() => localDateTimeInput());
  const [department, setDepartment] = useState(settings.defaultDepartment);
  const [location, setLocation] = useState(settings.yards[0] ?? settings.location);
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  // rental (check-out)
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
  // tires: positions where the user said "No, not replaced", and high values already confirmed
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [confirmedHigh, setConfirmedHigh] = useState<string[]>([]);
  const [askHigh, setAskHigh] = useState(false);

  const trailer = trailers.find((t) => t.id === trailerId);
  const previous = trailer && isIn ? findOpenStartInspection(data.handoffs(), trailer.id) : undefined;
  // Check-in: everything known from the open Check-out is read-only
  const locked = isIn && !!previous;
  const effDriverId = locked ? previous.driverId : driverId;
  const effDepartment = locked ? (previous.department ?? department) : department;
  const effLocation = locked ? (previous.location ?? location) : location;
  const driverName = (id: string) => drivers.find((d) => d.id === id)?.name || id;

  const selectTrailer = useCallback(
    (t: Trailer) => {
      setTrailerId(t.id);
      setTires(t.tires.map((x) => ({ ...x, history: [...x.history], gauge: undefined })));
      setBrakes(BRAKE_POSITIONS.map((p) => ({ position: p, lining: t.brakes?.find((b) => b.position === p)?.lining ?? 8 })));
      setDriverId(isIn ? (t.currentDriverId ?? "") : "");
      setError("");
    },
    [isIn, setError, setTires, setBrakes, setTrailerId, setDriverId],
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
            if (!eligible(t)) return toast(`${t.unit} is ${t.status}; it cannot be used here.`, "error");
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
  }, [scanning, selectTrailer, eligible]);

  const addPhotos = async (angle: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const f of files) {
      try {
        const src = await compressImage(f);
        setPhotos((p) => [...p, { angle, src }]);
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
  const outTire = (pos: string) => previous?.tires?.find((t) => t.position === pos)?.tread;
  /** the tire that left the yard at this position (the check-out reading, else the trailer record) */
  const baseTire = (pos: string) => previous?.tires?.find((t) => t.position === pos) ?? trailer?.tires.find((t) => t.position === pos);
  const setReplaced = (pos: string, on: boolean) =>
    setTires((ts) =>
      ts.map((x) => {
        if (x.position !== pos) return x;
        const b = baseTire(pos);
        if (on) return { ...x, replaced: true, replacedFrom: b ? { brand: b.brand, size: b.size, tread: b.tread } : x.replacedFrom };
        return { ...x, replaced: false, replacedFrom: undefined, brand: b?.brand ?? x.brand, size: b?.size ?? x.size, tread: b?.tread ?? x.tread };
      }),
    );
  /** Check-in: a tread higher than at check-out, or a changed brand/size, means the tire may have been swapped. */
  // same rule as save(): replaced = toggle on OR brand/size differs from check-out
  const previewTires = tires.map((t) => {
    const b = isIn ? baseTire(t.position) : undefined;
    return t.replaced || (b && (b.brand !== t.brand || b.size !== t.size)) ? { ...t, replaced: true } : t;
  });
  const baseBrake = (pos: string) => previous?.brakes?.find((b) => b.position === pos) ?? trailer?.brakes?.find((b) => b.position === pos);
  const setBrakeReplaced = (pos: string, on: boolean) =>
    setBrakes((bs) => bs.map((x) => (x.position !== pos ? x : on ? { ...x, replaced: true } : { ...x, replaced: false, lining: baseBrake(pos)?.lining ?? x.lining })));
  const brakeNeedsAsk = (b: BrakeReading) => {
    const o = isIn ? baseBrake(b.position) : undefined;
    return !!o && !b.replaced && !dismissed.includes(`brake:${b.position}`) && b.lining > o.lining;
  };
  const needsAsk = (t: TireReading) => {
    const b = isIn ? baseTire(t.position) : undefined;
    return !!b && !t.replaced && !dismissed.includes(t.position) && (t.brand !== b.brand || t.size !== b.size || t.tread > b.tread);
  };
  const answerNo = (pos: string) => {
    const b = baseTire(pos);
    setDismissed((d) => [...d, pos]);
    // keep the old tire: undo brand/size edits; the tread is left for the user to correct
    if (b) setTires((ts) => ts.map((x) => (x.position === pos ? { ...x, brand: b.brand, size: b.size } : x)));
  };
  const outBrake = (pos: string) => previous?.brakes?.find((b) => b.position === pos)?.lining;

  const validate = (s: number): string => {
    if (s === 1) {
      if (!trailer) return "Scan a QR label or pick a trailer.";
      if (!eligible(trailer)) return `${trailer.unit} is ${trailer.status}; ${isIn ? "only trailers that are Checked Out can be checked in" : "only trailers that are In Yard can be rented out"}.`;
    }
    if (s === 2) {
      if (!effDriverId) return "Select the driver.";
      if (!when) return isIn ? "Enter the return date and time." : "Enter the date and time.";
      if (!effDepartment || !effLocation) return "Choose a department and a location.";
      if (!isIn) {
        if (!customerId) return "Choose the customer (lessee company).";
        if (customerId === "__new" && !newCustomer.trim()) return "Enter the new customer name.";
        if (!dateOfRent) return "Enter the date of rent.";
        if (!driverTruck.trim()) return "Enter the driver's truck #.";
        if ([weeklyRent, ...(FEATURES.wearCharges ? [tireRate, brakeRate] : [])].some((v) => v === "" || Number(v) < 0)) return "Rental rates must be 0 or more.";
      }
    }
    if (s === 3) {
      const bad = tires.find((t) => treadProblem(t.tread) === "range");
      if (bad) return `Tread at ${bad.position} must be between 0 and ${TREAD.max}/32.`;
      const blank = tires.find((t) => t.replaced && (!t.brand.trim() || !t.size.trim()));
      if (blank) return `Enter the brand and size of the new tire at ${blank.position}.`;
      const ask = tires.filter(needsAsk);
      if (ask.length) return `Answer "Was this tire replaced?" for ${ask.map((t) => t.position).join(", ")}.`;
      const askB = brakes.filter(brakeNeedsAsk);
      if (askB.length) return `Answer "Was this brake replaced?" for ${askB.map((b) => b.position).join(", ")}.`;
    }
    if (s === 4) {
      const open = settings.checklist.filter((i) => !checklist[i.label]);
      if (open.length) return `Answer every checklist item (${open.length} left, e.g. ${open[0].label}).`;
      if (missingAngles.length) return `Missing required photo: ${missingAngles.join(", ")}.`;
      if (!agreed) return "The lessee must tick the agreement checkbox.";
    }
    if (s === 5) {
      if (!staffSig) return "Staff signature is required.";
      if (!driverSig && !esign) return "The driver must sign on screen, or choose eSign to send the report for remote signature.";
    }
    return "";
  };
  const next = () => {
    const err = validate(step);
    setError(err);
    if (err) return;
    if (step === 3 && highTires(tires).some((t) => !confirmedHigh.includes(highKey(t)))) return setAskHigh(true);
    setStep(step + 1);
  };

  const rentalDraft = (): RentalInfo | undefined => {
    if (isIn) return previous?.rental;
    if (!trailer) return undefined;
    const c = customers.find((x) => x.id === customerId);
    return {
      customerId, customerName: customerId === "__new" ? newCustomer.trim() : (c?.name ?? ""), dateOfRent, driverName: driverName(effDriverId), driverTruck: driverTruck.trim(),
      unit: trailer.unit, vin: trailer.vin, year: trailer.year, make: trailer.make, plate: trailer.plate, plateState: trailer.plateState ?? "",
      weeklyRent: Number(weeklyRent), tireRate: Number(tireRate), brakeRate: Number(brakeRate),
    };
  };
  const chargesPreview =
    isIn && previous?.rental
      ? computeCharges({ outDate: previous.date, inDate: new Date(when || nowMs()).toISOString(), rental: previous.rental, outTires: previous.tires, inTires: tires, outBrakes: previous.brakes, inBrakes: brakes, rounding: settings.rentRounding })
      : undefined;

  const save = async () => {
    const err = validate(5) || validate(1) || validate(2) || validate(4);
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
    if (!isIn && customerId === "__new" && rental) {
      const created: Customer = { company_id: session.company_id, id: newId("c"), name: newCustomer.trim(), contact: "", phone: "", email: "", address: "" };
      if (write("customers", [created, ...data.customers()])) {
        setCustomers((c) => [created, ...c]);
        rental = { ...rental, customerId: created.id };
        audit("Customer created", created.name, "/customers");
      }
    }
    const all = data.handoffs();
    const id = nextHandoffId(all);
    // A tire counts as replaced when the toggle is on OR the brand/size differs from check-out; the flag is stored on the record.
    const finalTires: TireReading[] = tires.map((t) => {
      const b = isIn ? baseTire(t.position) : undefined;
      const differs = !!b && (b.brand !== t.brand || b.size !== t.size);
      if (!(t.replaced || differs)) return { ...t, replaced: undefined, replacedFrom: undefined };
      return { ...t, replaced: true, replacedFrom: t.replacedFrom ?? (b ? { brand: b.brand, size: b.size, tread: b.tread } : undefined) };
    });
    const finalBrakes: BrakeReading[] = brakes.map((b) => ({ ...b, replaced: isIn && b.replaced ? true : undefined }));
    const tireChanges = finalTires.map((t, i) => {
      if (t.replaced && t.replacedFrom) return `${t.position}: ${replacementText(t.replacedFrom, t)}`;
      const old = outTire(t.position) ?? trailer.tires[i]?.tread ?? t.tread;
      const d = t.tread - old;
      return `${t.position}: ${old}/32 → ${t.tread}/32 (${d >= 0 ? "+" : ""}${d}/32)`;
    });
    const handoff: Handoff = {
      company_id: session.company_id,
      id,
      trailerId: trailer.id,
      driverId: effDriverId,
      type: mode,
      date: new Date(when).toISOString(),
      status: damageReported ? "Pending review" : "Completed",
      state: isIn ? "Closed" : "Open",
      linkedId: isIn ? previous?.id : undefined,
      department: effDepartment,
      location: effLocation,
      durationSec: Math.max(1, Math.round((nowMs() - startedAt) / 1000)),
      damageReported,
      geo,
      rental,
      checklist,
      tires: finalTires,
      brakes: finalBrakes,
      photos: photos.map((p) => `${p.angle}|${p.src}`),
      videos,
      damageTags,
      agreed,
      agreementText: settings.agreementText,
      signature: driverSig || undefined,
      staffSignature: staffSig,
      createdBy: session.name,
      esign: esign ? { token: newId("tok"), requestedAt: new Date().toISOString(), requestedBy: session.name } : undefined,
      comparison: isIn ? { tireChanges, newDamage: [...damageTags, ...issues.map((i) => i.item)] } : undefined,
      charges: chargesPreview,
    };
    const next = [handoff, ...all.map((h) => (previous && h.id === previous.id ? { ...h, state: "Closed" as const, linkedId: id } : h))];
    if (!write("handoffs", next)) return setSaving(false);
    const holder = trailer.currentDriverId;
    // Check-in: every replaced tire becomes a timeline event and updates the trailer record
    const swaps: TireEvent[] = isIn
      ? finalTires.filter((t) => t.replaced && t.replacedFrom).map((t) => ({ id: newId("te"), at: new Date(when).toISOString(), position: t.position, source: "check-in" as const, by: session.name, handoffId: id, from: t.replacedFrom!, to: { brand: t.brand, size: t.size, tread: t.tread } }))
      : [];
    write(
      "trailers",
      data.trailers().map((t) =>
        t.id === trailer.id
          ? {
              ...t,
              status: (isIn ? "In Yard" : "Checked Out") as Trailer["status"],
              currentDriverId: isIn ? undefined : effDriverId,
              tires: finalTires.map((x) => ({ ...x, gauge: undefined, replaced: undefined, replacedFrom: undefined, history: x.replaced ? [x.tread] : [...x.history, x.tread].slice(-12) })),
              tireEvents: [...(t.tireEvents ?? []), ...swaps],
              brakes: brakes.map((b) => ({ ...b, replaced: undefined })),
            }
          : t,
      ),
    );
    for (const b of finalBrakes.filter((x) => x.replaced)) audit(`Brake replaced at position ${b.position}`, `${trailer.unit} · lining now ${b.lining}/8`, `/trailers/${trailer.id}`);
    for (const e of swaps) audit(`Tire replaced at position ${e.position}`, `${trailer.unit} · ${specLabel(e.from)} (${e.from.tread}/32) → ${specLabel(e.to)} (${e.to.tread}/32)`, `/trailers/${trailer.id}`);
    write(
      "drivers",
      data.drivers().map((d) => {
        if (!isIn) return d.id === effDriverId ? { ...d, currentTrailerId: trailer.id } : d;
        return d.id === effDriverId || d.id === holder ? { ...d, currentTrailerId: undefined } : d;
      }),
    );
    audit(`${mode} completed`, `${trailer.unit} · ${driverName(effDriverId)}${damageReported ? " · damage reported" : ""}${chargesPreview ? ` · charges ${money(chargesPreview.total)}` : ""}`, `/handoffs/${id}`);
    if (handoff.esign) audit("eSign requested", `${id} · ${trailer.unit}`, `/handoffs/${id}`);
    setSaving(false);
    setSaved(handoff);
    toast(`${mode} saved. ${trailer.unit} is now ${isIn ? "In Yard" : "Checked Out"}.`);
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

  const helper: Record<number, string> = {
    1: isIn ? "Pick the returning trailer; only trailers that are currently out are listed." : "Scan the trailer's QR label or search for it; only trailers that are in the yard are listed.",
    2: isIn ? "Check the rental summary, then confirm the return date and time." : "Enter who is renting the trailer and the rental rates; trailer details are filled in for you.",
    3: "Measure the tread of each tire (in 32nds) and the lining of each brake (in 8ths); a gauge photo is optional proof.",
    4: "Answer every checklist item, take the required photos, and tick the agreement.",
    5: "Review the summary, then collect the driver's and staff signatures and save.",
  };
  const btn = "flex h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold";
  const input = "mt-1 h-12 w-full rounded-lg border px-3 font-normal sm:h-11";
  const readonly = "mt-1 flex min-h-11 w-full items-center rounded-lg border bg-[#f7f9fa] px-3 py-2 text-sm text-[#52616b]";
  const trailerList = trailers
    .filter((t) => eligible(t) && `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.unit.localeCompare(b.unit))
    .slice(0, 30);
  const chosenCustomer = customers.find((c) => c.id === customerId);
  const outDateLabel = previous ? new Date(previous.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  const daysOut = previous ? rentalDays(previous.date, new Date(when || nowMs()).toISOString()) : 0;

  /** Photo buttons + thumbnails for one angle. */
  const photoSlot = (angle: string) => {
    const mine = photos.map((p, i) => ({ p, i })).filter(({ p }) => p.angle === angle);
    const required = requiredAngles.includes(angle);
    return (
      <div key={angle} className="mt-2 flex flex-wrap items-center gap-2">
        <label className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${mine.length ? "border-green-300 bg-green-50 text-green-800" : required ? "border-[#10243e]/40" : ""}`}>
          <Camera size={14} />
          {mine.length ? "✓ " : ""}Photo: {angle}{required ? "" : " (optional)"}
          <input type="file" accept="image/*" capture="environment" multiple aria-label={`Photo ${angle}`} onChange={(e) => addPhotos(angle, e)} className="hidden" />
        </label>
        {mine.map(({ p, i }) => (
          <span key={i} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} alt={`${angle} photo`} className="h-10 w-14 rounded object-cover" />
            <button aria-label={`Remove ${angle} photo`} onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} className="absolute -right-1 -top-1 rounded-full bg-white p-0.5 shadow">
              <X size={10} />
            </button>
          </span>
        ))}
      </div>
    );
  };
  const inlineAngles = (label: string) => requiredAngles.filter((a) => ANGLE_ITEM[a] === label);
  const otherAngles = allAngles.filter((a) => !ANGLE_ITEM[a] || !settings.checklist.some((c) => c.label === ANGLE_ITEM[a]));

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
      <p className="mb-3 rounded-lg bg-[#edf3f8] px-4 py-2.5 text-sm text-[#27465f]" data-testid="helper">
        <b>Step {step} of 5:</b> {helper[step]}
      </p>
      <div className="rounded-xl border bg-white p-5 sm:p-7">
        {step === 1 && (
          <div>
            <h2 className="text-xl font-semibold">Select or scan trailer</h2>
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
                  className={`mb-2 flex w-full items-center justify-between rounded-lg border p-3 text-left ${trailerId === t.id ? "border-[#769bb7] bg-[#f3f7fa]" : "hover:bg-[#fafbfc]"}`}
                >
                  <div>
                    <p className="font-semibold">{t.unit}</p>
                    <p className="text-xs text-[#87949d]">{t.make} · {lpLabel(t.plate, t.plateState)}</p>
                  </div>
                  <span className="text-xs">{t.status}</span>
                </button>
              ))}
              {!trailerList.length && (
                <p className="py-6 text-center text-sm text-[#87949d]">{isIn ? "No trailers are currently checked out." : "No trailers in the yard match."}</p>
              )}
            </div>
          </div>
        )}
        {step === 2 && trailer && (
          <div>
            <h2 className="text-xl font-semibold">{isIn ? "Return details" : "General info"} · {trailer.unit}</h2>
            {isIn && previous ? (
              <>
                <div className="mt-4 rounded-lg border border-[#c9dcea] bg-[#f3f7fa] p-4 text-sm" data-testid="rental-summary">
                  <p className="font-semibold text-[#10243e]">
                    Rented to {previous.rental?.driverName ?? driverName(previous.driverId)} ({previous.rental?.customerName ?? "—"}) since {outDateLabel} — {daysOut} day{daysOut === 1 ? "" : "s"}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        ["Department", previous.department ?? "—"],
                        ["Customer", previous.rental?.customerName ?? "—"],
                        ["Driver", previous.rental?.driverName ?? driverName(previous.driverId)],
                        ["Driver truck #", previous.rental?.driverTruck || "—"],
                        ["Date out", new Date(previous.date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k}>
                        <p className="text-xs text-[#6b7f8f]">{k}</p>
                        <p className="font-medium">{v}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-[#6b7f8f]">
                    {money(previous.rental?.weeklyRent ?? 0)}/week{FEATURES.wearCharges ? ` · ${money(previous.rental?.tireRate ?? 0)} per 1/32 tire · ${money(previous.rental?.brakeRate ?? 0)} per 1/8 brake` : ""} (from {previous.id})
                  </p>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    Return date & time
                    <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
                  </label>
                </div>
              </>
            ) : (
              <>
                {isIn && <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">No open Check-out was found for this trailer, so no wear charges can be calculated. Enter the details below.</p>}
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
                    <div className={readonly}>{isIn ? "Check-in · Closed" : "Check-out · Open"}</div>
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
                </div>
                {!isIn && (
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
                      {FEATURES.wearCharges && (
                        <>
                          <label className="text-sm font-medium">
                            Charge per 1/32 of tire wear ($)
                            <input type="number" min="0" step="0.01" value={tireRate} onChange={(e) => setTireRate(e.target.value)} className={input} />
                          </label>
                          <label className="text-sm font-medium">
                            Charge per 1/8 of brake wear ($)
                            <input type="number" min="0" step="0.01" value={brakeRate} onChange={(e) => setBrakeRate(e.target.value)} className={input} />
                          </label>
                        </>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
        {step === 3 && (
          <div>
            <h2 className="text-xl font-semibold">Tires & brakes</h2>
            <p className="mt-1 text-sm text-[#87949d]">
              Tires: green ≥ {settings.greenThreshold}/32 · amber ≥ {settings.amberThreshold}/32. Brakes (8/8 = new): green ≥ {settings.brakeGreen}/8 · amber ≥ {settings.brakeAmber}/8.
            </p>
            <div className="mt-4">
              <TrailerDiagram tires={tires} brakes={brakes} settings={settings} />
            </div>
            <h3 className="mt-6 font-semibold">Tires · tread in 32nds</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {tires.map((t, i) => {
                const base = isIn ? baseTire(t.position) : undefined;
                const swapped = !!t.replaced;
                return (
                  <div key={t.position} className={`rounded-lg border p-3 ${swapped ? "border-sky-300 bg-sky-50/50" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-semibold">
                          {t.position}
                          {swapped && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">Replaced</span>}
                        </p>
                        {base && (
                          <p className="text-xs font-medium text-[#557087]">
                            Out: {base.tread}/32 · {specLabel(base)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max={TREAD.max}
                          aria-label={`${t.position} tread`}
                          value={t.tread}
                          onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, tread: Number(e.target.value) } : x)))}
                          className={`h-11 w-16 rounded border text-center font-semibold ${treadClasses[treadLevel(t.tread, settings)]}`}
                        />
                        <span className="text-xs">/32</span>
                      </div>
                    </div>
                    <TreadWarning value={t.tread} />
                    {isIn ? (
                      <>
                        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium">
                          <input type="checkbox" checked={swapped} aria-label={`${t.position} tire replaced`} onChange={(e) => setReplaced(t.position, e.target.checked)} className="h-4 w-4" />
                          Tire replaced
                        </label>
                        {swapped ? (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <input value={t.brand} aria-label={`${t.position} new brand`} placeholder="New brand" onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, brand: e.target.value } : x)))} className="h-9 rounded border px-2 text-xs" />
                            <input value={t.size} aria-label={`${t.position} new size`} placeholder="Size, e.g. 295/75R22.5" onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))} className="h-9 rounded border px-2 text-xs" />
                          </div>
                        ) : (
                          <p className="mt-1 text-xs text-[#6b7f8f]">{specLabel(t)}</p>
                        )}
                        {needsAsk(t) && (
                          <div role="group" aria-label={`${t.position} replaced?`} className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                            <p className="font-semibold">Was this tire replaced?</p>
                            <p className="mt-0.5">
                              {base && t.tread > base.tread ? `The tread is higher than at check-out (${base.tread}/32 → ${t.tread}/32).` : "The brand or size differs from check-out."}
                            </p>
                            <div className="mt-2 flex gap-2">
                              <button onClick={() => setReplaced(t.position, true)} className="rounded-md bg-[#10243e] px-3 py-1.5 font-semibold text-white">Yes, replaced</button>
                              <button onClick={() => answerNo(t.position)} className="rounded-md border bg-white px-3 py-1.5 font-semibold">No, keep it</button>
                            </div>
                          </div>
                        )}
                        {!swapped && dismissed.includes(t.position) && base && t.tread > base.tread && (
                          <p className="mt-1 text-xs text-amber-700">Tread is higher than at check-out ({base.tread}/32). Please correct the value if it was a mistake.</p>
                        )}
                      </>
                    ) : (
                      <input value={t.brand} aria-label={`${t.position} brand`} onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, brand: e.target.value } : x)))} className="mt-2 h-9 w-40 rounded border px-2 text-xs" />
                    )}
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
                );
              })}
            </div>
            <h3 className="mt-7 font-semibold">Brakes · lining in 8ths</h3>
            <div className="mt-3 space-y-3">
              {brakes.map((b, i) => (
                <div key={b.position} className="rounded-lg border p-3">
                  <p className="font-semibold">
                    Brake {b.position} <span className="text-xs font-normal text-[#87949d]">(axle {b.position[0]}, {b.position[2] === "R" ? "right" : "left"})</span>
                    {outBrake(b.position) !== undefined && <span className="ml-2 text-xs font-medium text-[#557087]">Out: {outBrake(b.position)}/8</span>}
                    {b.replaced && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">Replaced</span>}
                  </p>
                  {isIn && (
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input type="checkbox" checked={!!b.replaced} aria-label={`${b.position} brake replaced`} onChange={(e) => setBrakeReplaced(b.position, e.target.checked)} className="h-4 w-4" />
                      Brake replaced
                    </label>
                  )}
                  {isIn && brakeNeedsAsk(b) && (
                    <div role="group" aria-label={`${b.position} brake replaced?`} className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                      <p className="font-semibold">Was this brake replaced?</p>
                      <p className="mt-0.5">The lining is higher than at check-out ({baseBrake(b.position)?.lining}/8 → {b.lining}/8).</p>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => setBrakeReplaced(b.position, true)} className="rounded-md bg-[#10243e] px-3 py-1.5 font-semibold text-white">Yes, replaced</button>
                        <button onClick={() => setDismissed((d) => [...d, `brake:${b.position}`])} className="rounded-md border bg-white px-3 py-1.5 font-semibold">No, keep it</button>
                      </div>
                    </div>
                  )}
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
        {step === 4 && (
          <div>
            <h2 className="text-xl font-semibold">Checklist & photos</h2>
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
                    {inlineAngles(item.label).map(photoSlot)}
                  </div>
                );
              })}
            </div>

            <div className="mt-6 rounded-lg border p-4">
              <p className="text-sm font-semibold">Other photos</p>
              {otherAngles.map(photoSlot)}
            </div>

            <div className="mt-4 rounded-lg border p-4">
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

            <div className="mt-4 rounded-lg border p-4">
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

            {isIn && (
              <div className="mt-6" data-testid="comparison">
                <h3 className="font-semibold">Comparison with check-out</h3>
                <HandoffComparison current={{ tires: previewTires, brakes, photos: photos.map((p) => `${p.angle}|${p.src}`), checklist, damageTags }} previous={previous} />
              </div>
            )}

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
        {step === 5 && trailer && (
          <div>
            <h2 className="text-xl font-semibold">Review & sign</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-[#f7f9fa] p-4 text-sm">
                <p className="text-xs text-[#87949d]">Trailer · driver</p>
                <p className="mt-1 font-semibold">{trailer.unit} · {driverName(effDriverId)}</p>
                <p className="mt-3 text-xs text-[#87949d]">Department · location</p>
                <p className="mt-1 font-semibold">{effDepartment} · {effLocation}</p>
                <p className="mt-3 text-xs text-[#87949d]">{isIn ? "Return time" : "Date & time"}</p>
                <p className="mt-1 font-semibold">{new Date(when).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</p>
              </div>
              <div className="rounded-lg bg-[#f7f9fa] p-4 text-sm">
                <p className="text-xs text-[#87949d]">Handoff</p>
                <p className="mt-1 font-semibold">{mode} → {isIn ? "In Yard (Closed)" : "Checked Out (Open)"}</p>
                <p className="mt-3 text-xs text-[#87949d]">Photos · videos · damage tags · checklist issues</p>
                <p className="mt-1 font-semibold">{photos.length} · {clips.length} · {damageTags.length} · {issues.length}</p>
                <p className="mt-3 text-xs text-[#87949d]">Damage</p>
                <p className={`mt-1 font-semibold ${damageReported ? "text-red-600" : "text-green-700"}`}>{damageReported ? "Damage Reported" : "No Damage"}</p>
              </div>
            </div>
            {!isIn && (
              <p className="mt-4 rounded-lg border p-3 text-sm">
                <b>Rental:</b> {customerId === "__new" ? newCustomer : chosenCustomer?.name} · {money(Number(weeklyRent))}/week{FEATURES.wearCharges ? ` · ${money(Number(tireRate))} per 1/32 tire · ${money(Number(brakeRate))} per 1/8 brake` : ""}
              </p>
            )}
            {isIn && chargesPreview && (
              <div className="mt-6">
                <h3 className="mb-2 font-semibold">Charges summary (preview)</h3>
                <ChargesSummary charges={chargesPreview} />
                <p className="mt-2 text-xs text-[#87949d]">Staff can adjust or waive lines on the report page after saving.</p>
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
                <p className="font-semibold text-green-800">{saved.id} saved · {trailer.unit} is now {isIn ? "In Yard" : "Checked Out"} · duration {fmtDuration(saved.durationSec)}</p>
                <p className="text-sm text-green-900">{saved.geo ? `GPS captured: ${saved.geo.lat.toFixed(4)}, ${saved.geo.lng.toFixed(4)}` : "Location unavailable (permission denied or not supported)."}</p>
                {saved.status === "Pending review" && <p className="text-sm text-amber-800">Issues were reported, so this handoff is marked Pending review.</p>}
                {saved.esign && <p className="text-sm">eSign requested. Open the report and use the <b>eSign</b> button to copy the signing link.</p>}
              </div>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={askHigh}
        title="Unusually high tread"
        detail={`${highTires(tires).map((t) => `${t.position} (${t.tread}/32)`).join(", ")} is above ${TREAD.high}/32, which is unusual for a trailer tire (new tires are usually 10–12/32). Are the values correct?`}
        confirmLabel="Yes, values are correct"
        onCancel={() => setAskHigh(false)}
        onConfirm={() => {
          setConfirmedHigh((c) => [...c, ...highTires(tires).map(highKey)]);
          setAskHigh(false);
          setStep(4);
        }}
      />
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
          {step < 5 ? (
            <button onClick={next} className={`${btn} bg-[#10243e] text-white`}>
              Next
              <ChevronRight size={16} />
            </button>
          ) : saved ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => router.push(`/handoffs/${saved.id}`)} className={`${btn} border bg-white`}>View report</button>
              {isIn && (
                <>
                  <button onClick={invoice} className={`${btn} border bg-white`}>Rental invoice</button>
                  {FEATURES.damageReports &&
                    (damageId ? (
                      <button onClick={() => router.push("/damages")} className={`${btn} border bg-white`}>{damageId} created · open</button>
                    ) : (
                      <button onClick={makeDamage} className={`${btn} border border-red-200 bg-white text-red-700`}>Create damage report</button>
                    ))}
                </>
              )}
              <button onClick={download} className={`${btn} bg-[#10243e] text-white`}>
                <Download size={16} />
                Download PDF
              </button>
            </div>
          ) : (
            <button onClick={save} disabled={saving} className={`${btn} bg-[#10243e] text-white disabled:opacity-60`}>{saving ? "Saving…" : isIn ? "Save Check-in" : "Save Check-out"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
