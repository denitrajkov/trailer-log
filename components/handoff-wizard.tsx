"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { data, write } from "@/lib/data/storage";
import type { Handoff, Trailer, TireReading } from "@/lib/data/types";
import { Camera, Check, ChevronLeft, ChevronRight, Download, QrCode, Search, X, TriangleAlert } from "lucide-react";
import { getSession } from "@/lib/data/session";
import { useRouter, useSearchParams } from "next/navigation";
import { audit, toast } from "@/lib/data/actions";
import { getSettings, treadClasses, treadLevel } from "@/lib/data/settings";
import { localDateTimeInput } from "@/lib/data/ids";
import { parseTrailerQr } from "@/lib/data/qr";
import { compressImage } from "@/lib/image";
import { checklistIssues, findMatchingCheckout, nextHandoffId } from "@/lib/compare";
import { downloadHandoffPdf } from "@/lib/pdf";
import { createDamageFromHandoff } from "@/lib/damage";
import { HandoffComparison } from "./handoff-comparison";

const checklistItems = ["Lights", "Doors", "Seals / locks", "Floor", "Roof", "Walls", "Landing gear", "Brakes / air lines", "Mud flaps", "Reflective tape"];
const damageTypes = ["Dent", "Puncture", "Scratch / scrape", "Crack", "Rust", "Missing part", "Door / latch damage", "Tire damage", "Other"];
const EXTRA_ANGLE = "Damage close-up";
const stepNames = ["Trailer", "Handoff", "Inspection", "Tires", "Photos", "Review"];

type Photo = { angle: string; src: string };

export function HandoffWizard({ mode }: { mode: "Check-out" | "Check-in" }) {
  const presetId = useSearchParams().get("trailer");
  return <WizardInner key={`${mode}-${presetId}`} mode={mode} presetId={presetId} />;
}

function WizardInner({ mode, presetId }: { mode: "Check-out" | "Check-in"; presetId: string | null }) {
  const router = useRouter();
  const settings = getSettings();
  const requiredAngles = settings.photoAngles;
  const allAngles = [...requiredAngles, EXTRA_ANGLE];

  const [trailers] = useState<Trailer[]>(() => data.trailers());
  const [drivers] = useState(() => data.drivers());
  const eligible = useCallback((t: Trailer) => (mode === "Check-out" ? t.status === "In Yard" : t.status === "Checked Out"), [mode]);

  const [step, setStep] = useState(1);
  // Deep link: /check-out?trailer=tr-5 (from a trailer page)
  const [preset] = useState(() => {
    const id = presetId;
    const t = id ? trailers.find((x) => x.id === id) : undefined;
    return t && eligible(t) ? t : undefined;
  });
  const [trailerId, setTrailerId] = useState(preset?.id ?? "");
  const [tires, setTires] = useState<TireReading[]>(() => preset?.tires.map((x) => ({ ...x, history: [...x.history] })) ?? []);
  const [driverId, setDriverId] = useState(mode === "Check-in" ? (preset?.currentDriverId ?? "") : "");
  const [when, setWhen] = useState(() => localDateTimeInput());
  const [odometer, setOdometer] = useState("");
  const [destination, setDestination] = useState("");
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  const [checklist, setChecklist] = useState<Record<string, { ok: boolean; note: string }>>({});
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoAngle, setPhotoAngle] = useState(requiredAngles[0] ?? EXTRA_ANGLE);
  const [damageTags, setDamageTags] = useState<string[]>([]);
  const [tagAngle, setTagAngle] = useState(requiredAngles[0] ?? EXTRA_ANGLE);
  const [tagType, setTagType] = useState(damageTypes[0]);
  const [tagNote, setTagNote] = useState("");
  const [signatureUrl, setSignatureUrl] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Handoff | null>(null);
  const [damageId, setDamageId] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const trailer = trailers.find((t) => t.id === trailerId);
  const driverName = (id: string) => drivers.find((d) => d.id === id)?.name || id;

  const selectTrailer = useCallback(
    (t: Trailer) => {
      setTrailerId(t.id);
      setTires(t.tires.map((x) => ({ ...x, history: [...x.history] })));
      setDriverId(mode === "Check-in" ? (t.currentDriverId ?? "") : "");
      setError("");
    },
    [mode, setError],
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

  // Signature canvas
  useEffect(() => {
    if (step !== 6 || !signatureUrl) return;
    const c = canvasRef.current;
    if (!c) return;
    const img = new Image();
    img.onload = () => c.getContext("2d")?.drawImage(img, 0, 0);
    img.src = signatureUrl;
    // only redraw when the step opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  };
  const penDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = pos(e);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#10243e";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
  };
  const penMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = e.currentTarget.getContext("2d");
    const { x, y } = pos(e);
    ctx?.lineTo(x, y);
    ctx?.stroke();
  };
  const penUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setSignatureUrl(e.currentTarget.toDataURL("image/png"));
  };
  const clearCanvas = () => {
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setSignatureUrl("");
  };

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
  const addTag = () => {
    const tag = `${tagAngle}: ${tagType}${tagNote.trim() ? ` — ${tagNote.trim()}` : ""}`;
    setDamageTags((t) => [...t, tag]);
    setTagNote("");
  };

  const missingAngles = requiredAngles.filter((a) => !photos.some((p) => p.angle === a));
  const validate = (s: number): string => {
    if (s === 1) {
      if (!trailer) return "Scan a QR label or pick a trailer.";
      if (!eligible(trailer)) return `${trailer.unit} is ${trailer.status}; ${mode === "Check-out" ? "only trailers In Yard can be checked out" : "only Checked Out trailers can be checked in"}.`;
    }
    if (s === 2) {
      if (!driverId) return "Select the driver.";
      if (!when) return "Enter the date and time.";
      if (!odometer || Number(odometer) <= 0) return "Enter the odometer / hub reading.";
    }
    if (s === 3) {
      const open = checklistItems.filter((i) => !checklist[i]);
      if (open.length) return `Mark every item OK or Issue (${open.length} left).`;
    }
    if (s === 4 && tires.some((t) => !Number.isFinite(t.tread) || t.tread < 0 || t.tread > 32)) return "Tread must be between 0 and 32.";
    if (s === 5 && missingAngles.length) return `Missing required photo: ${missingAngles.join(", ")}.`;
    if (s === 6 && !signatureUrl) return "The driver must sign before saving.";
    return "";
  };
  const next = () => {
    const err = validate(step);
    setError(err);
    if (!err) setStep(step + 1);
  };

  const previous = trailer && mode === "Check-in" ? findMatchingCheckout(data.handoffs(), trailer.id) : undefined;
  const draftPhotos = photos.map((p) => `${p.angle}|${p.src}`);
  const issues = checklistIssues(checklist);

  const save = () => {
    const err = validate(6) || validate(1) || validate(2);
    if (err || !trailer) return setError(err || "Select a trailer.");
    const session = getSession();
    const all = data.handoffs();
    const tireChanges = tires.map((t, i) => {
      const old = previous?.tires?.[i]?.tread ?? trailer.tires[i]?.tread ?? t.tread;
      const d = t.tread - old;
      return `${t.position}: ${old}/32 → ${t.tread}/32 (${d >= 0 ? "+" : ""}${d}/32)`;
    });
    const hasProblems = damageTags.length > 0 || issues.length > 0;
    const handoff: Handoff = {
      company_id: session.company_id,
      id: nextHandoffId(all),
      trailerId: trailer.id,
      driverId,
      type: mode,
      date: new Date(when).toISOString(),
      status: hasProblems ? "Pending review" : "Completed",
      checklist,
      tires,
      photos: draftPhotos,
      damageTags,
      signature: signatureUrl,
      odometer: Number(odometer),
      destination: destination.trim(),
      createdBy: session.name,
      comparison: mode === "Check-in" ? { tireChanges, newDamage: [...damageTags, ...issues.map((i) => i.item)] } : undefined,
    };
    if (!write("handoffs", [handoff, ...all])) return;
    const holder = trailer.currentDriverId;
    const nextTires = tires.map((t) => ({ ...t, history: [...t.history, t.tread].slice(-12) }));
    write(
      "trailers",
      data.trailers().map((t) =>
        t.id === trailer.id
          ? { ...t, status: (mode === "Check-out" ? "Checked Out" : "In Yard") as Trailer["status"], currentDriverId: mode === "Check-out" ? driverId : undefined, tires: nextTires }
          : t,
      ),
    );
    write(
      "drivers",
      data.drivers().map((d) => {
        if (mode === "Check-out") return d.id === driverId ? { ...d, currentTrailerId: trailer.id } : d;
        return d.id === driverId || d.id === holder ? { ...d, currentTrailerId: undefined } : d;
      }),
    );
    audit(`${mode} completed`, `${trailer.unit} · ${driverName(driverId)}${hasProblems ? " · issues flagged" : ""}`, `/handoffs/${handoff.id}`);
    setSaved(handoff);
    setError("");
    toast(`${mode} saved. ${trailer.unit} is now ${mode === "Check-out" ? "Checked Out" : "In Yard"}.`);
  };
  const download = () => {
    if (!saved || !trailer) return;
    downloadHandoffPdf({ handoff: saved, trailer, driverName: driverName(saved.driverId), companyName: settings.companyName, previous });
    audit("PDF report downloaded", `${saved.id} · ${trailer.unit}`, `/handoffs/${saved.id}`);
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

  const trailerList = trailers
    .filter((t) => `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(eligible(b)) - Number(eligible(a)) || a.unit.localeCompare(b.unit))
    .slice(0, 30);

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
            {i < 5 && <div className={`mx-1 h-px flex-1 ${step > i + 1 ? "bg-[#10243e]" : "bg-[#e7eaed]"}`} />}
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-white p-5 sm:p-7">
        {step === 1 && (
          <div>
            <h2 className="text-xl font-semibold">Select or scan trailer</h2>
            <p className="mt-1 text-sm text-[#87949d]">
              {mode === "Check-out" ? "Only trailers that are In Yard can be checked out." : "Only trailers that are Checked Out can be checked in."}
            </p>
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
                    <p className="text-xs text-[#87949d]">{t.make} · {t.plate}</p>
                  </div>
                  <span className="text-xs">{t.status}</span>
                </button>
              ))}
              {!trailerList.length && <p className="py-6 text-center text-sm text-[#87949d]">No trailers match.</p>}
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <h2 className="text-xl font-semibold sm:col-span-2">Handoff details · {trailer?.unit}</h2>
            <label className="text-sm font-medium">
              Driver
              <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={input}>
                <option value="">Select driver</option>
                {drivers.filter((d) => d.status === "Active" || d.id === driverId).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Date & time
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
        )}
        {step === 3 && (
          <div>
            <h2 className="text-xl font-semibold">Inspection checklist</h2>
            <div className="mt-5 space-y-2">
              {checklistItems.map((item) => (
                <div key={item} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[180px_160px_1fr] sm:items-center">
                  <span className="font-medium">{item}</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setChecklist((c) => ({ ...c, [item]: { ok: true, note: c[item]?.note || "" } }))}
                      className={`h-11 flex-1 rounded-lg text-sm ${checklist[item]?.ok ? "bg-green-600 text-white" : "border"}`}
                    >
                      OK
                    </button>
                    <button
                      onClick={() => setChecklist((c) => ({ ...c, [item]: { ok: false, note: c[item]?.note || "" } }))}
                      className={`h-11 flex-1 rounded-lg text-sm ${checklist[item] && !checklist[item].ok ? "bg-red-600 text-white" : "border"}`}
                    >
                      Issue
                    </button>
                  </div>
                  <input
                    placeholder={checklist[item] && !checklist[item].ok ? "Describe the issue" : "Note (optional)"}
                    value={checklist[item]?.note || ""}
                    onChange={(e) => setChecklist((c) => ({ ...c, [item]: { ok: c[item]?.ok ?? true, note: e.target.value } }))}
                    className="h-11 rounded border px-2 text-sm"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        {step === 4 && (
          <div>
            <h2 className="text-xl font-semibold">Tread depth · 8 tires</h2>
            <p className="mt-1 text-sm text-[#87949d]">
              Green ≥ {settings.greenThreshold}/32 · amber ≥ {settings.amberThreshold}/32 · red below.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {tires.map((t, i) => (
                <label key={t.position} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="font-semibold">{t.position}</p>
                    <p className="text-xs text-[#87949d]">{t.brand} · {t.size}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="32"
                      value={t.tread}
                      onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, tread: Number(e.target.value) } : x)))}
                      className={`h-11 w-16 rounded border text-center font-semibold ${treadClasses[treadLevel(t.tread, settings)]}`}
                    />
                    <span className="text-xs">/32</span>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}
        {step === 5 && (
          <div>
            <h2 className="text-xl font-semibold">Condition photos</h2>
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
              <input type="file" accept="image/*" capture="environment" multiple onChange={upload} className="hidden" />
            </label>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {photos.map((p, i) => (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.src} alt={`${p.angle} photo`} className="h-28 w-full rounded-lg object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-white/90 px-2 py-1 text-[10px]">{p.angle}</span>
                  <button aria-label="Remove photo" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} className="absolute right-1 top-1 rounded-full bg-white/90 p-1">
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-6 rounded-lg border p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><TriangleAlert size={16} className="text-red-600" /> Damage tags</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
                <select value={tagAngle} onChange={(e) => setTagAngle(e.target.value)} className="h-11 rounded-lg border px-2 text-sm">
                  {allAngles.map((a) => <option key={a}>{a}</option>)}
                </select>
                <select value={tagType} onChange={(e) => setTagType(e.target.value)} className="h-11 rounded-lg border px-2 text-sm">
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
        {step === 6 && (
          <div>
            <h2 className="text-xl font-semibold">Review & signature</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg bg-[#f7f9fa] p-4">
                <p className="text-xs text-[#87949d]">Trailer</p>
                <p className="mt-1 font-semibold">{trailer?.unit}</p>
                <p className="mt-3 text-xs text-[#87949d]">Driver</p>
                <p className="mt-1 font-semibold">{driverName(driverId)}</p>
                <p className="mt-3 text-xs text-[#87949d]">Odometer</p>
                <p className="mt-1 font-semibold">{Number(odometer).toLocaleString()}</p>
              </div>
              <div className="rounded-lg bg-[#f7f9fa] p-4">
                <p className="text-xs text-[#87949d]">Handoff</p>
                <p className="mt-1 font-semibold">{mode} → {mode === "Check-out" ? "Checked Out" : "In Yard"}</p>
                <p className="mt-3 text-xs text-[#87949d]">Photos · damage tags · checklist issues</p>
                <p className="mt-1 font-semibold">{photos.length} · {damageTags.length} · {issues.length}</p>
              </div>
            </div>
            {mode === "Check-in" && (
              <div className="mt-6">
                <h3 className="font-semibold">Comparison with check-out</h3>
                <HandoffComparison current={{ tires, photos: draftPhotos, checklist, damageTags }} previous={previous} />
              </div>
            )}
            {!saved && (
              <div className="mt-6">
                <div className="mb-2 flex justify-between">
                  <p className="text-sm font-semibold">Driver signature</p>
                  <button onClick={clearCanvas} className="text-xs text-[#557087]">Clear</button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={600}
                  height={180}
                  onPointerDown={penDown}
                  onPointerMove={penMove}
                  onPointerUp={penUp}
                  onPointerCancel={penUp}
                  className="h-40 w-full touch-none rounded-lg border bg-white"
                />
              </div>
            )}
            {saved && (
              <div className="mt-6 rounded-lg border border-green-200 bg-green-50 p-4">
                <p className="font-semibold text-green-800">{saved.id} saved · {trailer?.unit} is now {mode === "Check-out" ? "Checked Out" : "In Yard"}</p>
                {saved.status === "Pending review" && <p className="mt-1 text-sm text-amber-800">Issues were flagged, so this handoff is marked Pending review.</p>}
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
          {step < 6 ? (
            <button onClick={next} className={`${btn} bg-[#10243e] text-white`}>
              Next
              <ChevronRight size={16} />
            </button>
          ) : saved ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => router.push(`/handoffs/${saved.id}`)} className={`${btn} border bg-white`}>View report</button>
              {mode === "Check-in" && (
                damageId ? (
                  <button onClick={() => router.push("/damages")} className={`${btn} border bg-white`}>{damageId} created · open</button>
                ) : (
                  <button onClick={makeDamage} className={`${btn} border border-red-200 bg-white text-red-700`}>Create damage report</button>
                )
              )}
              <button onClick={download} className={`${btn} bg-[#10243e] text-white`}>
                <Download size={16} />
                Download PDF
              </button>
            </div>
          ) : (
            <button onClick={save} className={`${btn} bg-[#10243e] text-white`}>Save {mode}</button>
          )}
        </div>
      </div>
    </div>
  );
}
