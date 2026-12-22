"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { drafts, type InspectionDraft } from "@/lib/data/inspection-drafts";
import { returnProblem } from "@/lib/data/rentals";
import { commitMovement, data, write } from "@/lib/data/storage";
import type { BrakeReading, ChecklistAnswer, Customer, Handoff, Issue, RentalInfo, TireEvent, TireReading, Trailer } from "@/lib/data/types";
import { ClipboardCheck, PackageCheck, Camera, Check, ChevronLeft, ChevronRight, Download, QrCode, Search, TriangleAlert, X } from "lucide-react";
import { getSession } from "@/lib/data/session";
import { useRouter, useSearchParams } from "next/navigation";
import { audit, toast } from "@/lib/data/actions";
import { brakeLevel, getSettings, levelColor, levelInk, levelSolid, treadClasses, treadLevel } from "@/lib/data/settings";
import { BRAKE_POSITIONS } from "@/lib/data/defaults";
import { localDateTimeInput, newId, nowMs } from "@/lib/data/ids";
import { parseTrailerQr } from "@/lib/data/qr";
import { FEATURES } from "@/lib/features";
import { compressImage } from "@/lib/image";
import { checklistIssues, findOpenStartInspection, nextHandoffId, replacementText, specLabel } from "@/lib/compare";
import { computeCharges } from "@/lib/charges";
import { downloadHandoffPdf, downloadInvoicePdf } from "@/lib/pdf";
import { issueLine, KNOWN_LABEL, mechanicalFindings, openIssues, openMajor, openMinor, reportBlockedCheckout, syncIssuesFromHandoff, toKnown } from "@/lib/issues";
import { itemSeverity } from "@/lib/data/defaults";
import { damageRows } from "@/lib/agreement";
import { CanRentBadge, MinorBadge } from "./severity-pill";
import { checkoutBlock, checkoutNotices, stateClass, worstCompliance } from "@/lib/compliance";
import { trailerStatusClass } from "@/lib/status";
import { FixDamageDialog } from "./fix-damage-dialog";
import { getPosition } from "@/lib/geo";
import { WalkAroundVideoSection, type VideoDraft } from "@/components/walkaround-video";
import { videoStore, VideoStorageError, NO_SPACE_MESSAGE } from "@/lib/data/videos";
import { DEPARTMENT } from "@/lib/data/defaults";
import { createSpinView } from "@/lib/media/spin";
import { fmtDuration, money, daysOut as calDaysOut, fmtDaysOut, FLEET_TZ } from "@/lib/format";
import { lpLabel } from "@/lib/states";
import { HandoffComparison } from "./handoff-comparison";
import { Field, InvalidGroup, InvalidSummary, jumpToInvalid, MSG, Req } from "./field";
import { ChecklistPhotosStep, checklistStatus, visibleChecklist, type Photo } from "./checklist-photos";
import { TreadWarning } from "./tread-warning";
import { ConfirmDialog } from "./confirm";
import { highKey, highTires, treadProblem, TREAD } from "@/lib/tires";
import { SignaturePad } from "./signature-pad";
import { TrailerDiagram } from "./trailer-diagram";
import { ChargesSummary } from "./charges-summary";

const damageTypes = ["Dent", "Puncture", "Scratch / scrape", "Crack", "Rust", "Missing part", "Door / latch damage", "Tire damage", "Other"];
const DEFAULT_CUSTOMER = "Yopo Expedite Inc";
const EXTRA_ANGLE = "Damage close-up";
/** Marks a tire / brake that has not been measured yet. */
const UNSET = -1;
const TREAD_PICKS = Array.from({ length: 13 }, (_, i) => i + 2); // 2..14
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: FLEET_TZ });
/** Check-out: every open issue on the trailer is pre-marked in the checklist, so the new driver is not blamed for it. */
function knownChecklist(trailerId: string | undefined): Record<string, ChecklistAnswer> {
  if (!trailerId) return {};
  const out: Record<string, ChecklistAnswer> = {};
  const labels = getSettings().checklist.map((c) => c.label);
  for (const i of openMinor(data.issues(), trailerId)) if (labels.includes(i.item)) out[i.item] = { ok: false, known: true, issueId: i.id, value: KNOWN_LABEL, note: i.note, severity: "Minor" };
  return out;
}
const stepNames = ["Trailer", "Details", "Tires & brakes", "Checklist & photos", "Review & sign"];
type Mode = "Check-out" | "Check-in";

export function HandoffWizard({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const presetId = params.get("trailer");
  const presetDriver = params.get("driver");
  return <WizardRun key={JSON.stringify([mode, presetId, presetDriver])} mode={mode} presetId={presetId} presetDriver={presetDriver} />;
}

type WizardProps = { mode: Mode; presetId: string | null; presetDriver: string | null };

function WizardRun(props: WizardProps) {
  const [draft, setDraft] = useState({ run: 0, id: props.presetId });
  const restart = useCallback((id: string | null) => setDraft((d) => ({ run: d.run + 1, id })), []);
  return <WizardInner key={draft.run} {...props} presetId={draft.id} onReset={() => restart(props.presetId)} onSwitch={restart} />;
}

function WizardInner({ mode, presetId, presetDriver, onReset, onSwitch }: WizardProps & { onReset: () => void; onSwitch: (id: string) => void }) {
  const router = useRouter();
  const settings = getSettings();
  const requiredAngles = settings.photoAngles;
  const allAngles = [...requiredAngles, EXTRA_ANGLE];
  const session = getSession();
  const isIn = mode === "Check-in";

  const [trailers, setTrailers] = useState<Trailer[]>(() => data.trailers());
  const [fixFor, setFixFor] = useState<string | null>(null);
  const [drivers] = useState(() => data.drivers());
  const [customers, setCustomers] = useState<Customer[]>(() => data.customers());
  // the picker only offers trailers that can take this action
  const eligible = useCallback((t: Trailer) => (isIn ? t.status === "Checked Out" : t.status === "In Yard"), [isIn]);
  const [startedAt] = useState(() => nowMs());
  /** Check-out only: an expired annual inspection / registration locks the trailer (Settings: Block check-out when expired). */
  const complianceLock = (t: Trailer) => (isIn ? null : checkoutBlock(t, settings, startedAt));

  const [preset] = useState(() => {
    const t = presetId ? trailers.find((x) => x.id === presetId) : undefined;
    return t && eligible(t) ? t : undefined;
  });
  // readings start EMPTY (UNSET): the technician must measure every tire and brake
  const cloneTires = (t?: Trailer): TireReading[] => t?.tires.map((x) => ({ ...x, history: [...x.history], gauge: undefined, tread: UNSET })) ?? [];
  const cloneBrakes = (): BrakeReading[] => BRAKE_POSITIONS.map((p) => ({ position: p, lining: UNSET }));

  // started from the "Currently out" list or a trailer page: skip the picker
  const [step, setStep] = useState(preset ? 2 : 1);
  const [trailerId, setTrailerId] = useState(preset?.id ?? "");
  const [tires, setTires] = useState<TireReading[]>(() => cloneTires(preset));
  const [brakes, setBrakes] = useState<BrakeReading[]>(() => cloneBrakes());
  // Check-out can start with a driver already chosen (?driver=, e.g. from the Check-in success screen)
  const startDriver = !isIn && presetDriver && data.drivers().some((d) => d.id === presetDriver && d.status === "Active") ? presetDriver : "";
  const [driverId, setDriverId] = useState(startDriver);
  const [when, setWhen] = useState(() => localDateTimeInput());
  const [location, setLocation] = useState(settings.yards[0] ?? settings.location);
  const [query, setQuery] = useState("");
  const [scanned, setScanned] = useState<Trailer | null>(null);
  const [scanning, setScanning] = useState(false);
  // rental (check-out)
  const [customerId, setCustomerId] = useState(() => (isIn ? "" : (data.customers().find((c) => c.name === DEFAULT_CUSTOMER)?.id ?? "")));
  const [newCustomer, setNewCustomer] = useState("");
  const [dateOfRent, setDateOfRent] = useState(() => localDateTimeInput().slice(0, 10));
  const [driverTruck, setDriverTruck] = useState("");
  const [weeklyRent, setWeeklyRent] = useState(String(settings.weeklyRent));
  const [tireRate, setTireRate] = useState(String(settings.tireRate));
  const [brakeRate, setBrakeRate] = useState(String(settings.brakeRate));
  // checklist, media, signatures
  const [checklist, setChecklist] = useState<Record<string, ChecklistAnswer>>(() => (isIn ? {} : knownChecklist(preset?.id)));
  const [agreed, setAgreed] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [video, setVideo] = useState<VideoDraft | null>(null);
  const [damageTags, setDamageTags] = useState<string[]>([]);
  const [tagAngle, setTagAngle] = useState(requiredAngles[0] ?? EXTRA_ANGLE);
  const [tagType, setTagType] = useState(damageTypes[0]);
  const [tagNote, setTagNote] = useState("");
  const [driverSig, setDriverSig] = useState("");
  const [staffSig, setStaffSig] = useState("");
  const [esign, setEsign] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // the step the user last tried to leave: errors are only shown for it (nothing is red on load)
  const [attemptStep, setAttemptStep] = useState(0);
  const [spinProgress, setSpinProgress] = useState<[number, number] | null>(null);
  const [stopped, setStopped] = useState<Issue[]>([]);
  const [saved, setSaved] = useState<Handoff | null>(null);
  const [created, setCreated] = useState<Issue[]>([]);
  // Check-out of a trailer with open issues: release confirmation + driver acknowledgement
  const [afterStatus, setAfterStatus] = useState<Trailer["status"]>("In Yard");
  // tires: positions where the user said "No, not replaced", and high values already confirmed
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [confirmedHigh, setConfirmedHigh] = useState<string[]>([]);
  const [askHigh, setAskHigh] = useState(false);

  // Draft: Next keeps this page's state alive (hidden) when the user navigates away. Coming back must not silently
  // reopen the last step: ask whether to continue, or start over. A saved wizard is cleared on return.
  const [touched, setTouched] = useState(false);
  const [askResume, setAskResume] = useState(false);
  const flushDraft = useRef<(() => void) | null>(null);
  const loadedKey = useRef("");
  const wasHidden = useRef(false);
  const latest = useRef({ touched, saved: false });
  useEffect(() => {
    latest.current = { touched, saved: !!saved || stopped.length > 0 };
  });
  useEffect(() => {
    if (wasHidden.current) {
      wasHidden.current = false;
      if (latest.current.saved) onReset();
      else if (latest.current.touched) setAskResume(true);
    }
    return () => {
      flushDraft.current?.();
      wasHidden.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trailer = trailers.find((t) => t.id === trailerId);
  const knownOpen = !isIn && trailer ? openMinor(data.issues(), trailer.id) : [];
  // a MAJOR damage found now means the trailer cannot leave the yard
  const newMajor = Object.entries(checklist).filter(([, a]) => !a.ok && !a.known && (a.severity ?? "Minor") === "Major").map(([k]) => k);
  const videoRule = isIn ? settings.walkAroundIn : settings.walkAroundOut;
  const [previous, setPrevious] = useState(() => preset && isIn ? findOpenStartInspection(data.handoffs(), preset.id) : undefined);
  const [switchTo, setSwitchTo] = useState<Trailer | null>(null);
  // Check-in: everything known from the open Check-out is read-only
  const locked = isIn && !!previous;
  const effDriverId = locked ? previous.driverId : driverId;
  const effDepartment = DEPARTMENT;
  const effLocation = locked ? (previous.location ?? location) : location;
  const driverName = (id: string) => drivers.find((d) => d.id === id)?.name || id;
  // Rule: one driver can have only ONE trailer out. Drivers with an open rental cannot be selected (the data layer enforces it too).
  const driverBusy = !isIn && effDriverId ? data.openRental(effDriverId, trailerId) : undefined;
  const busyText = driverBusy ? `${driverName(effDriverId)} already has ${driverBusy.trailer?.unit ?? "a trailer"}. Check it in first.` : "";
  // Check-out safety: a tire / brake in the red is only released with a reason; a tire below the legal minimum is never released
  const prefix = JSON.stringify([session.company_id, session.id, mode]) + ":";
  const key = prefix + trailerId;
  const [available, setAvailable] = useState<string[]>([]);
  const [ready, setReady] = useState("");
  const [recover, setRecover] = useState<InspectionDraft | null>(null);
  const [draftState, setDraftState] = useState("");
  const [discard, setDiscard] = useState(false);
  const completed = !!saved || stopped.length > 0;
  useEffect(() => {
    let active = true;
    if (!trailerId) {
      drafts.list(prefix).then(ids => { if (active) setAvailable(ids); }).catch(() => {});
    } else if (loadedKey.current !== key) {
      drafts.read(key).then(d => {
        if (!active) return;
        if (d && d.trailerId === trailerId && d.checkoutId === previous?.id) setRecover(d);
        loadedKey.current = key;
        setReady(key);
      }).catch(() => { if (active) setDraftState("Draft storage unavailable"); });
    }
    return () => { active = false; };
  }, [prefix, key, trailerId, previous?.id]);
  useEffect(() => {
    if (!trailerId || completed || recover || ready !== key || !touched) return;
    let active = true;
    const snapshot = { trailerId, checkoutId: previous?.id, step, updated: Date.now(), driverId, when, location, customerId, newCustomer,
      dateOfRent, driverTruck, weeklyRent, tireRate, brakeRate, checklist, tires, brakes, photos, video, damageTags, tagNote, tagAngle, tagType };
    const writeDraft = () => drafts.save(key, snapshot).then(() => { if (active) setDraftState("Draft saved"); })
      .catch(() => { if (active) setDraftState("Draft not saved · check device storage"); });
    queueMicrotask(() => { if (active) setDraftState("Saving draft…"); });
    const flush = () => {
      if (flushDraft.current !== flush) return;
      clearTimeout(timer);
      flushDraft.current = null;
      void writeDraft();
    };
    const timer = setTimeout(flush, 350);
    flushDraft.current = flush;
    window.addEventListener("pagehide", flush);
    return () => { active = false; clearTimeout(timer); window.removeEventListener("pagehide", flush); };
  }, [key, ready, touched, recover, completed, step, trailerId, previous?.id, driverId, when, location, customerId, newCustomer,
    dateOfRent, driverTruck, weeklyRent, tireRate, brakeRate, checklist, tires, brakes, photos, video, damageTags, tagNote, tagAngle, tagType]);
  const finishDraft = () => {
    flushDraft.current = null;
    if (ready === key) void drafts.finish(key).catch(() => toast("Could not remove the saved draft.", "error"));
  };
  const restore = (d: InspectionDraft) => {
    setDriverId(d.driverId); setWhen(d.when); setLocation(d.location); setCustomerId(d.customerId); setNewCustomer(d.newCustomer);
    setDateOfRent(d.dateOfRent); setDriverTruck(d.driverTruck); setWeeklyRent(d.weeklyRent); setTireRate(d.tireRate); setBrakeRate(d.brakeRate);
    setChecklist(d.checklist); setTires(d.tires); setBrakes(d.brakes); setPhotos(d.photos); setVideo(d.video);
    setDamageTags(d.damageTags); setTagNote(d.tagNote); setTagAngle(d.tagAngle); setTagType(d.tagType);
    setStep(Math.min(4, Math.max(2, d.step))); setRecover(null); setTouched(true); setError("");
  };
  const [releaseReason, setReleaseReason] = useState("");
  const [releaseAck, setReleaseAck] = useState("");
  const [askRelease, setAskRelease] = useState(false);
  const [processing, setProcessing] = useState(0);
  const mediaWork = (delta: number) => setProcessing(n => n + delta);
  const illegalTires = !isIn ? tires.filter((t) => t.tread >= 0 && t.tread < TREAD.legalMin) : [];
  const lowItems = !isIn
    ? [
        ...tires.filter((t) => t.tread >= TREAD.legalMin && treadLevel(t.tread, settings) === "low").map((t) => `${t.position} tire at ${t.tread}/32`),
        ...brakes.filter((b) => b.lining >= 0 && brakeLevel(b.lining, settings) === "low").map((b) => `${b.position} brake at ${b.lining}/8`),
      ]
    : [];
  const lowKey = lowItems.join("|");
  const released = lowItems.length > 0 && releaseAck === lowKey;

  const selectTrailer = useCallback(
    (t: Trailer) => {
      if (trailerId) {
        if (t.id !== trailerId) setSwitchTo(t);
        return;
      }
      if (isIn) setPrevious(findOpenStartInspection(data.handoffs(), t.id));
      setTouched(true);
      setChecklist(isIn ? {} : knownChecklist(t.id));
      setTrailerId(t.id);
      setTires(t.tires.map((x) => ({ ...x, history: [...x.history], gauge: undefined, tread: UNSET })));
      setBrakes(BRAKE_POSITIONS.map((p) => ({ position: p, lining: UNSET })));
      setDriverId(isIn ? (t.currentDriverId ?? "") : startDriver);
      setError("");
    },
    [isIn, startDriver, trailerId, setSwitchTo, setPrevious, setTouched, setChecklist, setError, setTires, setBrakes, setTrailerId, setDriverId],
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
            setScanned(t);
            setScanning(false);
            if (!eligible(t)) return toast(`${t.unit} is ${t.status}; it cannot be used here.`, "error");
            const lock = isIn ? null : checkoutBlock(t, getSettings(), nowMs());
            if (lock) return toast(`${t.unit}: ${lock}. Update the date on the trailer first.`, "error");
            selectTrailer(t);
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
  }, [scanning, selectTrailer, eligible, isIn]);

  const pendingProof = useRef(new Set<string>());
  const uploadGauge = async (i: number, e: React.ChangeEvent<HTMLInputElement>, brake = false) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    const position = brake ? brakes[i].position : tires[i].position;
    if (!f || pendingProof.current.has(position)) return;
    pendingProof.current.add(position);
    try {
      mediaWork(1);
      const src = await compressImage(f, 480, 0.5);
      if (brake) setBrakes(bs => bs.map(b => b.position === position ? { ...b, photo: src } : b));
      else setTires(ts => ts.map(t => t.position === position ? { ...t, gauge: src } : t));
    } catch {
      toast("Could not read that image", "error");
    } finally { pendingProof.current.delete(position); mediaWork(-1); }
  };
  const addTag = () => {
    setDamageTags((t) => [...t, `${tagAngle}: ${tagType}${tagNote.trim() ? ` — ${tagNote.trim()}` : ""}`]);
    setTagNote("");
  };

  const categories = visibleChecklist(settings.checklist, trailer?.type);
  const checklistItems = categories.flatMap(item => [
    item, ...Object.entries(checklist).filter(([,a]) => a.category === item.label)
      .map(([label]) => ({ ...item, label, id: item.id + "-" + label.replace(/\W/g, "") }))
  ]);
  const ck = checklistStatus(checklistItems, checklist, photos, requiredAngles);
  const blocked4 = !ck.complete || !agreed || (videoRule === "required" && !video);
  // damages found at this check-in (the office decides charges later, on the Damage page); one acknowledgement text for every signature
  const rows = isIn ? damageRows(checklist) : [];
  const signText = settings.agreementText;
  // Compare immutable state references so large photos and videos never need serialization.
  const terms = [trailerId, effDriverId, when, effLocation, customerId, newCustomer, dateOfRent, driverTruck,
    weeklyRent, tireRate, brakeRate, tires, brakes, checklist, photos, video, damageTags, signText,
    session.id, session.company_id, settings.rentRounding, JSON.stringify(knownOpen.map(toKnown))];
  const [review, setReview] = useState({ terms, agreed, releaseReason, releaseAck, revision: 0 });
  const changed = terms.some((value, i) => value !== review.terms[i]);
  if (!saved && (changed || review.agreed !== agreed || review.releaseReason !== releaseReason || review.releaseAck !== releaseAck)) {
    setReview({ terms, agreed: changed ? false : agreed, releaseReason, releaseAck, revision: review.revision + 1 });
    if (changed) setAgreed(false);
    setDriverSig("");
    setStaffSig("");
    setEsign(false);
  }
  const issues = checklistIssues(checklist);
  const returnReadings = isIn ? mechanicalFindings(tires, brakes, settings) : [];
  const willHold = isIn && (newMajor.length > 0 || openMajor(data.issues(), trailerId).length > 0);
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
  /** The most recent reading of this trailer (any Check-out / Check-in), else the value on the trailer record. */
  const lastHandoff = trailer ? data.handoffs().find((h) => h.trailerId === trailer.id && h.tires?.length) : undefined;
  const lastTire = (pos: string) => {
    const latestTire = trailer?.tires.find(x => x.position === pos);
    if (!isIn && latestTire && latestTire.tread >= 0) return { value: latestTire.tread };
    const r = lastHandoff?.tires?.find((t) => t.position === pos);
    if (r) return { value: r.tread, at: lastHandoff!.date };
    const t = trailer?.tires.find((x) => x.position === pos);
    return t ? { value: t.tread } : undefined;
  };
  const lastBrake = (pos: string) => {
    const latestBrake = trailer?.brakes?.find(x => x.position === pos);
    if (!isIn && latestBrake && latestBrake.lining >= 0) return { value: latestBrake.lining };
    const r = lastHandoff?.brakes?.find((b) => b.position === pos);
    if (r) return { value: r.lining, at: lastHandoff!.date };
    const b = trailer?.brakes?.find((x) => x.position === pos);
    return b ? { value: b.lining } : undefined;
  };
  const lastLabel = (l: { value: number; at?: string } | undefined, unit: string) => (l ? `Last: ${l.value}/${unit}${l.at ? ` on ${shortDay(l.at)}` : ""}` : "No previous reading");
  const sameTire = (pos: string) => { const l = lastTire(pos); if (l) setTires((ts) => ts.map((x) => (x.position === pos ? { ...x, tread: l.value } : x))); };
  const sameBrake = (pos: string) => { const l = lastBrake(pos); if (l) setBrakes((bs) => bs.map((x) => (x.position === pos ? { ...x, lining: l.value } : x))); };
  const sameAll = () => { tires.forEach((t) => sameTire(t.position)); brakes.forEach((b) => sameBrake(b.position)); };
  const readingsDone = tires.filter((t) => t.tread >= 0).length + brakes.filter((b) => b.lining >= 0).length;
  const readingsTotal = tires.length + brakes.length;
  const positions = [...brakes.map(b => ({ id:b.position, value:b.lining, type:"Brake" })), ...tires.map(t => ({ id:t.position, value:t.tread, type:"Tire" }))];
  const [focusPosition, setFocusPosition] = useState("");
  const [overview, setOverview] = useState(false);
  const active = positions.find(p => p.id === focusPosition) ?? positions.find(p => p.value < 0) ?? positions[0];
  const advance = (id: string, pause: boolean) => {
    const index = positions.findIndex(p => p.id === id);
    const next = [...positions.slice(index+1), ...positions.slice(0,index)].find(p => p.value < 0);
    setFocusPosition(!overview && !pause && positions[index].value < 0 && next ? next.id : id);
  };
  useEffect(() => { window.scrollTo(0,0); }, [step]);
  const outBrake = (pos: string) => previous?.brakes?.find((b) => b.position === pos)?.lining;

  const showErr = attemptStep === step;
  /** Per-field errors of the CURRENT step, derived from the values: a field turns normal as soon as it is correct. */
  const E: Record<string, string> = {};
  if (step === 1 && !trailer) E.trailer = "Select a trailer or scan its QR label";
  if (step === 2) {
    if (isIn && returnProblem(previous, when)) E.when = returnProblem(previous, when);
    if (!effDriverId) E.driver = "Driver is required";
    else if (driverBusy) E.driverBusy = busyText;
    if (!when) E.when = isIn ? "Return date and time are required" : "Date and time are required";
    if (!effLocation) E.location = "Location is required";
    if (!isIn) {
      if (!customerId) E.customer = "Customer is required";
      if (customerId === "__new" && !newCustomer.trim()) E.newCustomer = "Enter the new customer name";
      if (!dateOfRent) E.dateOfRent = "Date of rent is required";
      if (!driverTruck.trim()) E.truck = "Driver truck # is required";
      const rate = (v: string) => v === "" || !(Number(v) >= 0);
      if (rate(weeklyRent)) E.weeklyRent = "Enter the weekly rent (0 or more)";
      if (FEATURES.wearCharges && rate(tireRate)) E.tireRate = "Enter the tire rate (0 or more)";
      if (FEATURES.wearCharges && rate(brakeRate)) E.brakeRate = "Enter the brake rate (0 or more)";
    }
  }
  if (step === 3) {
    for (const t of tires) {
      if (t.tread < 0) E[`tread:${t.position}`] = "Enter the tread";
      else if (treadProblem(t.tread) === "range") E[`tread:${t.position}`] = `Tread must be 0 to ${TREAD.max}/32`;
      else if (!isIn && t.tread < TREAD.legalMin) E[`tread:${t.position}`] = `Below the legal minimum of ${TREAD.legalMin}/32`;
      if (t.replaced && (!t.brand.trim() || !t.size.trim())) E[`new:${t.position}`] = "Enter the brand and size of the new tire";
      if (needsAsk(t)) E[`ask:${t.position}`] = "Answer: was this tire replaced?";
    }
    for (const b of brakes) {
      if (!Number.isFinite(b.lining) || b.lining > 8 || b.lining < 0) E[`brake:${b.position}`] = "Select the lining";
      else if (brakeNeedsAsk(b)) E[`bask:${b.position}`] = "Answer: was this brake replaced?";
    }
  }
  if (step === 4) {
    if (videoRule === "required" && !video) E.video = "Record the walk-around video";
    if (!agreed) E.agree = "Tick Agree to continue";
  }
  if (step === 5 && !saved) {
    if (lowItems.length && !released) E.release = "Choose Release anyway (with a reason) or go back and change";
    if (!driverSig && !esign) E.driverSig = "Driver signature is required, or choose eSign";
    if (!staffSig) E.staffSig = "Staff signature is required";
  }
  const err = (k: string) => (showErr ? E[k] : undefined);
  const fieldCount = Object.keys(E).length + (step === 4 ? ck.fieldCount : 0);
  const liveError = showErr ? validate(step) : "";

  function validate(s: number): string {
    if (s === 1) {
      if (!trailer) return "Scan a QR label or pick a trailer.";
      if (complianceLock(trailer)) return `${trailer.unit}: ${complianceLock(trailer)}. Update the date on the trailer first.`;
      if (!eligible(trailer)) return `${trailer.unit} is ${trailer.status}; ${isIn ? "only trailers that are Checked Out can be checked in" : "only trailers that are In Yard can be rented out"}.`;
    }
    if (s === 2) {
      if (isIn && returnProblem(previous, when)) return returnProblem(previous, when);
      if (!effDriverId) return "Select the driver.";
      if (driverBusy) return busyText;
      if (!when || !Number.isFinite(Date.parse(when))) return isIn ? "Enter the return date and time." : "Enter the date and time.";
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
      if (illegalTires.length) return `${illegalTires.map((t) => `${t.position} tire at ${t.tread}/32`).join(", ")}: below the legal minimum of ${TREAD.legalMin}/32. The trailer cannot be released until it is fixed.`;
      if (readingsDone < readingsTotal) return `Enter every reading: ${tires.filter((t) => t.tread < 0).length} tire(s) and ${brakes.filter((b) => b.lining < 0).length} brake(s) still empty.`;
      const badBrake = brakes.find(b => !Number.isFinite(b.lining) || b.lining > 8 || b.lining < 0);
      if (badBrake) return `Brake lining at ${badBrake.position} must be between 0 and 8/8.`;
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
      if (videoRule === "required" && !video) return "Record the walk-around video before continuing.";
      if (!isIn && newMajor.length) return `${newMajor.join(", ")} answered "No, must be fixed first": the trailer cannot be checked out. Report the damage to stop checkout.`;
      if (!ck.complete) return `Still missing: ${ck.problems.join("; ")}.`;
      if (!agreed) return "The lessee must tick the agreement checkbox.";
    }
    if (s === 5) {
      if (illegalTires.length) return "A tire is below the legal minimum: the trailer cannot be released.";
      if (lowItems.length && !released) return "Low tread / brake warning: go back and change the readings, or choose Release anyway and enter a reason.";
      if (!staffSig) return "Staff signature is required.";
      if (!driverSig && !esign) return "The driver must sign on screen, or choose eSign to send the report for remote signature.";
    }
    return "";
  };
  const mustStop = !isIn && ((step === 3 && illegalTires.length > 0) || (step === 4 && newMajor.length > 0));
  const canStop = !isIn && step >= 3 && !saved && (mustStop || lowItems.length > 0 || newMajor.length > 0);
  const inFlight = useRef(false);
  const stopCheckout = async () => {
    if (!canStop || !trailer || inFlight.current || stopped.length || processing) return;
    if (ck.missingNotes.length) {
      setStep(4);
      setAttemptStep(4);
      setError(`Add a note for ${ck.missingNotes.join(", ")} before reporting.`);
      return jumpToInvalid();
    }
    inFlight.current = true;
    setSaving(true);
    setError("");
    const id = newId("yard");
    const persist = async () => {
      if (video) await videoStore.put(id, video.blob);
      try {
        return reportBlockedCheckout({
          id, trailerId: trailer.id, company_id: session.company_id, by: session.id, at: new Date().toISOString(),
          location: effLocation, proposedDriverId: effDriverId, tires, brakes, checklist, photos, damageTags, video: video?.meta,
        });
      } catch (e) {
        if (video) await videoStore.remove(id);
        throw e;
      }
    };
    try {
      const result = navigator.locks ? await navigator.locks.request("trailerlog-movement", persist) : await persist();
      finishDraft();
      setStopped(result);
      toast(`${trailer.unit} marked Damaged. Checkout stopped.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not save damage. Retry this inspection.";
      setError(message);
      toast(message, "error");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };
  const next = () => {
    if (processing) return;
    setAttemptStep(step);
    const problem = validate(step);
    if (problem) { if (step === 3) setOverview(true); return jumpToInvalid(); }
    setError("");
    if (step === 3 && highTires(tires).some((t) => !confirmedHigh.includes(highKey(t)))) return setAskHigh(true);
    setTouched(true);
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
    isIn && previous?.rental && !returnProblem(previous, when)
      ? computeCharges({ outDate: previous.date, inDate: new Date(when || nowMs()).toISOString(), rental: previous.rental, outTires: previous.tires, inTires: tires, outBrakes: previous.brakes, inBrakes: brakes, rounding: settings.rentRounding })
      : undefined;

  const save = async () => {
    if (saved || stopped.length || processing || inFlight.current) return;
    setAttemptStep(5);
    const invalid = [1, 2, 3, 4, 5].find((n) => validate(n) || (n === 3 && highTires(tires).some((t) => !confirmedHigh.includes(highKey(t)))));
    const problem = invalid ? validate(invalid) || "Confirm unusually high tread readings." : "";
    if (invalid) { setStep(invalid); setAttemptStep(invalid); }
    if (problem || !trailer) {
      jumpToInvalid();
      return setError(problem || "Select a trailer.");
    }
    inFlight.current = true;
    setSaving(true);
    setError("");
    const persist = async () => {
      const geo = await getPosition();
      let rental = rentalDraft();
      const customer: Customer | undefined = !isIn && customerId === "__new" && rental
        ? { company_id: session.company_id, id: newId("c"), name: newCustomer.trim(), contact: "", phone: "", email: "", address: "" }
        : undefined;
      if (customer && rental) rental = { ...rental, customerId: customer.id };
      const id = nextHandoffId(data.handoffs());
      if (video) await videoStore.put(id, video.blob);
      try {
        // A tire counts as replaced when the toggle is on OR the brand/size differs from check-out; the flag is stored on the record.
        const finalTires: TireReading[] = tires.map((t) => {
          const b = isIn ? baseTire(t.position) : undefined;
          const differs = !!b && (b.brand !== t.brand || b.size !== t.size);
          if (!(t.replaced || differs)) return { ...t, replaced: undefined, replacedFrom: undefined };
          return { ...t, replaced: true, replacedFrom: t.replacedFrom ?? (b ? { brand: b.brand, size: b.size, tread: b.tread } : undefined) };
        });
        const finalBrakes: BrakeReading[] = brakes.map((b) => ({ ...b, replaced: isIn && b.replaced ? true : undefined }));
        const tireChanges = finalTires.map((t) => {
          if (t.replaced && t.replacedFrom) return `${t.position}: ${replacementText(t.replacedFrom, t)}`;
          const old = outTire(t.position) ?? trailer.tires.find(x => x.position === t.position)?.tread ?? t.tread;
          const d = t.tread - old;
          return `${t.position}: ${old}/32 → ${t.tread}/32 (${d >= 0 ? "+" : ""}${d}/32)`;
        });
        // 360 spin view: 24 frames from the video, stored next to it. A failure here never blocks the save.
        let spinFrames = 0;
        if (video) {
          setSpinProgress([0, 24]);
          try {
            spinFrames = await createSpinView(id, video.blob, { durationSec: video.meta.durationSec, onProgress: (d, t) => setSpinProgress([d, t]) });
          } catch {
            toast("The video was saved, but the 360 view could not be created", "error");
          }
          setSpinProgress(null);
        }
        const handoff: Handoff = {
          company_id: session.company_id,
          id,
          trailerId: trailer.id,
          driverId: effDriverId,
          type: mode,
          date: new Date(when).toISOString(),
          status: "Completed",
          state: isIn ? "Closed" : "Open",
          linkedId: isIn ? previous?.id : undefined,
          department: effDepartment,
          location: effLocation,
          durationSec: Math.max(1, Math.round((nowMs() - startedAt) / 1000)),
          damageReported,
          geo,
          rental,
          checklist,
          knownIssues: knownOpen.length ? knownOpen.map(toKnown) : undefined,
          issueAck: knownOpen.length ? true : undefined,
          tires: finalTires,
          brakes: finalBrakes,
          photos: photos.map((p) => `${p.angle}|${p.src}`),
          video: video ? { ...video.meta, spinFrames: spinFrames || undefined } : undefined,
          release: !isIn && lowItems.length ? { reason: releaseReason.trim(), items: lowItems, by: session.name, at: new Date().toISOString() } : undefined,
          damageTags,
          agreed,
          agreementText: signText,
          signature: driverSig || undefined,
          staffSignature: staffSig,
          createdBy: session.name,
          esign: esign ? { token: newId("tok"), requestedAt: new Date().toISOString(), requestedBy: session.name } : undefined,
          comparison: isIn ? { tireChanges, newDamage: [...damageTags, ...issues.filter(i => i.condition === "New").map(i => i.item)] } : undefined,
          charges: chargesPreview,
        };
        const { newIssues, finalStatus } = commitMovement(() => {
          // Re-read after GPS/video processing. Never replace a newer checkout or close a different one.
          const all = data.handoffs();
          const current = data.trailers().find((t) => t.id === trailer.id);
          const open = findOpenStartInspection(all, trailer.id);
          const active = getSession();
          if (active.id !== session.id || active.company_id !== session.company_id)
            throw new Error("Session changed. Review the inspection before saving.");
          const validTrailer = current && eligible(current) && current.currentDriverId === trailer.currentDriverId;
          const validMovement = isIn
            ? open && open.id === previous?.id && open.driverId === effDriverId && !returnProblem(open, when)
            : !open && current && !openMajor(data.issues(), trailer.id).length && !checkoutBlock(current, getSettings(), nowMs());
          if (!validTrailer || !validMovement || all.some((h) => h.id === id)) {
            throw new Error("Trailer or rental changed. Check the current record before retrying.");
          }
          if (!data.drivers().some((d) => d.id === effDriverId && (isIn || d.status === "Active")))
            throw new Error("Driver unavailable. Check the current assignment.");
          if (customer) {
            write("customers", [customer, ...data.customers()]);
            audit("Customer created", customer.name, "/customers");
          }
          const next = [handoff, ...all.map((h) => (previous && h.id === previous.id ? { ...h, state: "Closed" as const, linkedId: id } : h))];
          write("handoffs", next);
          const newIssues = syncIssuesFromHandoff(handoff, driverName(effDriverId), handoff.date);
          if (newIssues.length) {
            const ids = newIssues.map((i) => i.id);
            write("handoffs", data.handoffs().map((h) => (h.id === id ? { ...h, issueIds: ids } : h)));
            handoff.issueIds = ids;
          }
          const holder = current.currentDriverId;
          const goesDamaged = isIn && openMajor(data.issues(), trailer.id).length > 0;
          const finalStatus: Trailer["status"] = isIn ? (goesDamaged ? "Damaged" : "In Yard") : "Checked Out";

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
                    status: finalStatus,
                    statusLog: goesDamaged ? [...(t.statusLog ?? []), { id: newId("st"), at: new Date().toISOString(), by: session.name, kind: "damaged" as const, text: `Damaged — must be fixed first: ${openMajor(data.issues(), trailer.id)[0].item}`, issueId: openMajor(data.issues(), trailer.id)[0].id }] : t.statusLog,
                    currentDriverId: isIn ? undefined : effDriverId,
                    tires: finalTires.map((x) => ({ ...x, gauge: undefined, replaced: undefined, replacedFrom: undefined, history: x.replaced ? [x.tread] : [...x.history, x.tread].slice(-12) })),
                    tireEvents: [...(t.tireEvents ?? []), ...swaps],
                    brakes: brakes.map((b) => ({ ...b, photo: undefined, replaced: undefined })),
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
          if (handoff.release) audit("Released with low tread / brakes", `${trailer.unit} · ${handoff.release.items.join(", ")} · reason: ${handoff.release.reason}`, `/handoffs/${id}`);
          if (handoff.esign) audit("eSign requested", `${id} · ${trailer.unit}`, `/handoffs/${id}`);
          return { newIssues, finalStatus };
        });
        if (customer) setCustomers((c) => [customer, ...c]);
        setCreated(newIssues);
        setAfterStatus(finalStatus);
        finishDraft();
        setSaved(handoff);
        toast(`${mode} saved. ${trailer.unit} is now ${finalStatus}.`);
      } catch (error) {
        // Only this attempt's newly inserted media can be rolled back.
        if (video) await videoStore.remove(id);
        throw error;
      }
    };
    try {
      if (navigator.locks) await navigator.locks.request("trailerlog-movement", persist);
      else await persist();
    } catch (error) {
      const message = error instanceof VideoStorageError ? error.message : error instanceof Error ? error.message : NO_SPACE_MESSAGE;
      setError(message);
      toast(message, "error");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  };
  const download = () => {
    if (!saved || !trailer) return;
    downloadHandoffPdf({ handoff: saved, trailer, driverName: driverName(saved.driverId), settings, previous }).catch(() => toast("Could not create the PDF", "error"));
    audit("PDF report downloaded", `${saved.id} · ${trailer.unit}`, `/handoffs/${saved.id}`);
  };
  const invoice = () => {
    if (!saved || !trailer) return;
    downloadInvoicePdf({ handoff: saved, trailer, customer: customers.find((c) => c.id === saved.rental?.customerId), settings, checkout: previous }).catch(() => toast("Could not create the PDF", "error"));
    audit("Invoice downloaded", `${saved.id} · ${trailer.unit}`, `/handoffs/${saved.id}`);
  };
  const helper: Record<number, string> = {
    1: isIn ? "Pick the returning trailer; only trailers that are currently out are listed." : "Scan the trailer's QR label or search for it; only trailers that are in the yard can be selected (damaged trailers are shown locked).",
    2: isIn ? "Check the rental summary, then confirm the return date and time." : "Enter who is renting the trailer and the rental rates; trailer details are filled in for you.",
    3: "Measure the tread of each tire (in 32nds) and the lining of each brake (in 8ths); a gauge photo is optional proof.",
    4: "Mark anything that is not OK and take the required photos.",
    5: "Review the summary, then collect the driver's and staff signatures and save.",
  };
  const btn = "flex h-12 items-center justify-center gap-2 rounded-lg px-6 text-sm font-semibold";
  const input = "mt-1 h-12 w-full rounded-lg border px-3 font-normal sm:h-11 lg:h-10";
  const trailerList = trailers
    .filter((t) => (eligible(t) || (!isIn && t.status === "Damaged")) && `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.unit.localeCompare(b.unit))
    .slice(0, 30);
  const pickerIssues = data.issues();
  const pickerHandoffs = data.handoffs();
  const pickerDrivers = data.drivers();
  const pickerCols = isIn ? "md:grid-cols-[80px_90px_1.4fr_1.4fr_1fr_70px_1.1fr_92px_24px]" : "md:grid-cols-[90px_100px_1.5fr_1.5fr_1.2fr_92px_96px]";
  const chosenCustomer = customers.find((c) => c.id === customerId);
  const daysOut = previous ? calDaysOut(previous.date, new Date(when || nowMs()).getTime()) : 0;


  if (stopped.length) return (
    <div className="mx-auto max-w-xl space-y-4 rounded-xl border bg-white p-5" data-testid="checkout-stopped">
      <h1 className="text-xl font-bold">{trailer?.unit} · Checkout stopped</h1>
      <p className="font-semibold text-danger-ink">Damaged · Unavailable for checkout</p>
      <p className="text-sm">Yard findings saved for review. No driver assignment, rental or charge was created.</p>
      {stopped.map(i => <button key={i.id} className="block text-left font-semibold text-link underline" onClick={() => router.push(`/damages/${i.id}`)}>{i.id} · {i.item}</button>)}
      <button className={`${btn} bg-navy text-white`} onClick={onReset}>Start new checkout</button>
    </div>
  );

  return (
    <div onChangeCapture={() => { if (trailerId && !completed && ready === key) setTouched(true); }} inert={saving} className={`mx-auto max-w-[1400px] ${canStop ? "pb-48 sm:pb-32" : "pb-24"}`}>
      <div className="sticky top-16 z-20 bg-canvas py-1">
      <div data-testid="flow-strip" data-flow={isIn ? "check-in" : "check-out"} className={`flex items-center justify-between gap-3 rounded-xl border-l-4 bg-navy px-4 py-2 text-white shadow-sm ${isIn ? "border-ok" : "border-info"}`}>
        <div className="flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-white/20">{isIn ? <PackageCheck size={17} /> : <ClipboardCheck size={17} />}</span>
          <div>
            <p className="text-sm font-bold tracking-wide">{isIn ? "CHECK-IN" : "CHECK-OUT"}</p>
            <p className="text-xs text-on-navy">{effDriverId ? `${driverName(effDriverId)} · ${previous?.rental?.driverTruck || driverTruck || effLocation}` : isIn ? "Receive a trailer" : "Release a trailer"}</p>
          </div>
        </div>
        <div className="ml-auto hidden text-right text-xs text-on-navy md:block">{chosenCustomer?.name ?? previous?.rental?.customerName} {trailer && step > 1 ? ` · ${money(previous?.rental?.weeklyRent ?? Number(weeklyRent))}/week` : ""}</div>
        {trailer && <span className={`rounded-full bg-white px-3 py-1 text-sm font-bold ${isIn ? "text-ok-ink" : "text-info-ink"}`}>{trailer.unit}</span>}
      </div>
      </div>
      {!isIn && trailer && checkoutNotices(trailer, settings, startedAt).length > 0 && (
        <div data-testid="compliance-banner" className="mb-3 flex items-start gap-3 rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-warn-ink">
          <TriangleAlert size={20} className="mt-0.5 shrink-0" />
          <div className="text-sm">
            {checkoutNotices(trailer, settings, startedAt).map((n) => (
              <p key={n} className="font-bold">{n}</p>
            ))}
            <p className="mt-0.5 text-xs">You can still check this trailer out. Update the date on the trailer page once it is renewed.</p>
          </div>
        </div>
      )}
      {knownOpen.length > 0 && (
        <div data-testid="open-issues-banner" className="mb-3 flex items-start gap-3 rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-warn-ink">
          <TriangleAlert size={20} className="mt-0.5 shrink-0" />
          <div className="text-sm">
            <p className="font-bold">This trailer has {knownOpen.length} known damage{knownOpen.length === 1 ? "" : "s"} (can still be rented){knownOpen.length === 1 ? ": " + issueLine(knownOpen[0]) : ""}</p>
            {knownOpen.length > 1 && (
              <ul className="mt-1 list-disc pl-5">
                {knownOpen.map((i) => (
                  <li key={i.id}>{issueLine(i)}</li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-xs">They are pre-marked as known in the checklist so the new driver is not blamed. The driver&apos;s signature acknowledges them.</p>
          </div>
        </div>
      )}
      <ol className="my-3 grid grid-cols-5 gap-1 rounded-xl border bg-white p-1.5" aria-label="Progress">
        {stepNames.map((name,i) => {
          const done = step > i+1;
          const current = step === i+1;
          return <li key={name} aria-current={current ? "step" : undefined}>
            <button type="button" title={done && !saved ? "Edit " + name : name} disabled={!done || !!saved || !!processing}
              onClick={() => { setError(""); setStep(i+1); }}
              className={`flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-lg text-xs font-semibold sm:flex-row sm:gap-2 ${current ? "bg-navy text-white" : done ? "bg-ok-soft text-ok-ink hover:underline" : "text-muted"}`}>
              <span className="font-bold">{done ? <Check size={16} /> : i+1}</span>
              <span className="hidden md:inline">{name}</span><span className="md:hidden">{["Unit","Details","Readings","Photos","Review"][i]}</span>
              {done && !saved && <span className="hidden text-xs underline xl:inline">Edit</span>}
            </button>
          </li>;
        })}
      </ol>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-secondary">
        <span data-testid="helper">{helper[step]}</span>
        {trailerId && !completed && <span className="flex items-center gap-3 text-xs">
          <span role="status">{processing ? "Processing media…" : draftState}</span>
          <button className="font-semibold text-link underline" onClick={() => setDiscard(true)} disabled={!!processing}>Discard draft</button>
        </span>}
      </div>
      {isIn && previous && trailer && (step === 2 || step === 5) && (
        <div className="mb-3 rounded-xl border border-ok-line bg-ok-soft/50 px-4 py-2.5 text-sm" data-testid="rental-summary">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
            {(
              [
                ["Trailer", trailer.unit],
                ["Driver", previous.rental?.driverName ?? driverName(previous.driverId)],
                ["Customer", previous.rental?.customerName ?? "—"],
                ["Date out", new Date(previous.date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })],
                ["Days out", fmtDaysOut(daysOut)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k}</p>
                <p className="truncate font-semibold text-navy">{v}</p>
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-secondary">
            {DEPARTMENT} · truck {previous.rental?.driverTruck || "—"} · {money(previous.rental?.weeklyRent ?? 0)}/week{FEATURES.wearCharges ? ` · ${money(previous.rental?.tireRate ?? 0)} per 1/32 tire · ${money(previous.rental?.brakeRate ?? 0)} per 1/8 brake` : ""} (from {previous.id})
          </p>
        </div>
      )}
      <div className="rounded-xl border bg-white p-4 sm:p-6">
        {step === 1 && (
          <div>
            <h2 className="text-lg font-semibold">Select or scan trailer</h2>
            {!trailerId && trailers.filter(t => available.includes(t.id) && eligible(t)).map(t =>
              <button key={t.id} className="mt-2 mr-2 rounded-lg bg-info-soft p-3 text-sm font-semibold text-info-ink" onClick={() => onSwitch(t.id)}>Resume {t.unit}</button>)}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button onClick={() => setScanning(!scanning)} className={`${btn} border sm:flex-1`}>
                <QrCode size={18} />
                {scanning ? "Stop scanning" : "Scan QR label"}
              </button>
              <div className="flex h-12 flex-1 items-center gap-2 rounded-lg border px-3">
                <Search size={16} />
                <input aria-label="Find trailer" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Unit, VIN or plate" className="w-full outline-none" />
              </div>
            </div>
            {scanned && <div role="status" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border bg-panel p-4 text-sm">
              <div className="mr-auto"><b>{scanned.unit} · {scanned.status}</b>
                <p>{scanned.type} · {scanned.plate} · {scanned.currentDriverId ? driverName(scanned.currentDriverId) : "Unassigned"}</p>
                <p className="text-secondary">{scanned.status === "Damaged" ? "Repair required" : scanned.status === "Checked Out" ? "Check-in required" : checkoutBlock(scanned,settings,startedAt) || "In yard · select to inspect"}</p>
              </div>
              <button className="rounded-lg border bg-white px-3 py-2" onClick={() => router.push(`/trailers/${scanned.id}`)}>Trailer details</button>
              {eligible(scanned) && !complianceLock(scanned) && trailerId === scanned.id && <button className="rounded-lg bg-navy px-3 py-2 text-white" onClick={next}>Continue {mode}</button>}
              {!eligible(scanned) && scanned.status !== "Damaged" && (!isIn || !checkoutBlock(scanned,settings,startedAt)) && <button className="rounded-lg bg-navy px-3 py-2 text-white" onClick={() => router.push(`/${isIn ? "check-out" : "check-in"}?trailer=${scanned.id}`)}>{isIn ? "Check-out" : "Check-in"}</button>}
            </div>}
            {scanning && <div id="qr-reader" className="mt-4 overflow-hidden rounded-lg border" />}
            <InvalidGroup error={err("trailer")} className="mt-3 rounded-lg">
            <div role="list" aria-label="Trailers" className="max-h-[55vh] overflow-y-auto rounded-xl border bg-white">
              {trailerList.length > 0 && (
                <div className={`hidden gap-3 border-b bg-panel px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted md:grid ${pickerCols}`}>
                  <span>Unit #</span>
                  <span>Type</span>
                  <span>Make · Year</span>
                  <span>Plate – State</span>
                  {isIn && <span>Driver</span>}
                  {isIn && <span>Days out</span>}
                  <span>Flags</span>
                  <span className="justify-self-end">Status</span>
                  <span />
                </div>
              )}
              {trailerList.map((t) => {
                const lock = isIn ? null : checkoutBlock(t, getSettings(), nowMs());
                const ok = eligible(t) && !lock;
                const reason = [t.status === "Damaged" ? "Must be fixed first" : "", lock ?? ""].filter(Boolean).join(" · ");
                const soon = !isIn ? worstCompliance(t, settings, startedAt) : undefined;
                const lockAction = (cls: string) =>
                  t.status === "Damaged" ? (
                    <button onClick={() => setFixFor(t.id)} className={cls}>Fix damage</button>
                  ) : (
                    <button onClick={() => router.push(`/trailers/${t.id}`)} className={cls}>Update dates</button>
                  );
                const minors = openMinor(pickerIssues, t.id).length;
                const lowTread = t.tires.some((x) => x.tread >= TREAD.legalMin && treadLevel(x.tread, settings) === "low") || !!t.brakes?.some((b) => b.lining >= 0 && brakeLevel(b.lining, settings) === "low");
                const drv = pickerDrivers.find((d) => d.id === t.currentDriverId);
                const out = isIn ? findOpenStartInspection(pickerHandoffs, t.id) : undefined;
                const days = out ? fmtDaysOut(calDaysOut(out.date, startedAt)) : "—";
                const selected = trailerId === t.id;
                const pill = <span className={`inline-block justify-self-end whitespace-nowrap rounded-full border border-transparent px-2 py-0.5 text-xs font-semibold ${trailerStatusClass[t.status]}`}>{t.status}</span>;
                const badges = (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <MinorBadge count={minors} plain />
                    {lowTread && <span className="rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-ink">Low tread</span>}
                    {soon?.state === "soon" && <span data-testid="compliance-soon" className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${stateClass.soon}`}>{soon.text}</span>}
                  </span>
                );
                const plate = lpLabel(t.plate, t.plateState);
                if (!ok)
                  return (
                    <div key={t.id} role="listitem" data-testid="trailer-disabled" title={`${t.unit}: ${reason || "cannot be checked out"}`} className="border-b border-l-4 border-l-transparent bg-tint px-4 py-2 text-muted last:border-b-0">
                      <div className={`hidden min-h-14 items-center gap-3 md:grid ${pickerCols}`}>
                        <span className="font-bold text-secondary">{t.unit}</span>
                        <span className="truncate text-secondary">{t.type}</span>
                        <span className="truncate text-secondary">{t.make} · {t.year}</span>
                        <span className="truncate text-secondary">{plate}</span>
                        <span className={`text-xs font-medium text-danger-ink ${isIn ? "col-span-3" : "col-span-1"}`}>{reason}</span>
                        {pill}
                        {lockAction("justify-self-end rounded-lg border border-danger-line bg-white px-2.5 py-1 text-xs font-semibold text-danger-ink hover:bg-danger-soft")}
                      </div>
                      <div className="flex flex-col gap-1 md:hidden">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-secondary">{t.unit}</span>
                          {pill}
                        </div>
                        <p className="text-xs text-secondary">{t.make} · {plate}</p>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-danger-ink">{reason}: cannot be checked out</span>
                          {lockAction("rounded-lg border border-danger-line bg-white px-2.5 py-1 text-xs font-semibold text-danger-ink hover:bg-danger-soft")}
                        </div>
                      </div>
                    </div>
                  );
                return (
                  <button
                    key={t.id}
                    role="listitem"
                    onClick={() => selectTrailer(t)}
                    aria-current={selected || undefined}
                    className={`block w-full border-b border-l-4 px-4 py-2 text-left last:border-b-0 ${selected ? "border-l-info bg-info-soft" : "border-l-transparent hover:bg-accent-soft"}`}
                  >
                    <span className={`hidden min-h-14 items-center gap-3 md:grid ${pickerCols}`}>
                      <span className="font-bold">{t.unit}</span>
                      <span className="truncate">{t.type}</span>
                      <span className="truncate">{t.make} · {t.year}</span>
                      <span className="truncate">{plate}</span>
                      {isIn && <span className="truncate">{drv?.name ?? "—"}</span>}
                      {isIn && <span>{days}</span>}
                      {badges}
                      {pill}
                      <span className="flex justify-end">{selected && <Check size={18} className="text-info" aria-label="Selected" />}</span>
                    </span>
                    <span className="flex flex-col gap-1 md:hidden">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-bold">{t.unit}</span>
                        <span className="flex items-center gap-2">
                          {pill}
                          {selected && <Check size={18} className="text-info" aria-label="Selected" />}
                        </span>
                      </span>
                      <span className="text-xs text-muted">{t.make} · {plate}{isIn ? ` · ${drv?.name ?? "—"} · ${days}` : ""}</span>
                      {(minors > 0 || lowTread) && badges}
                    </span>
                  </button>
                );
              })}
              {!trailerList.some((t) => eligible(t)) && (
                <p className="py-6 text-center text-sm text-muted">{isIn ? "No trailers are currently checked out." : "No trailers in the yard match."}</p>
              )}
            </div>
            </InvalidGroup>
          </div>
        )}
        {step === 2 && trailer && (
          <div>
            <h2 className="text-lg font-semibold">{isIn ? "Return details" : "General info"} · {trailer.unit}</h2>
            {isIn && !previous && <p className="mt-3 rounded-lg border border-warn-line bg-warn-soft p-3 text-sm text-warn-ink">A single open check-out is required. Check the trailer history before continuing.</p>}
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {isIn && previous ? (
                <Field label="Return date & time" required error={err("when")}>
                  <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
                </Field>
              ) : (
                <>
                  <Field label="Department">
                    <select value={DEPARTMENT} disabled aria-readonly="true" title="Department is fixed" className={`${input} cursor-not-allowed bg-panel text-muted`}>
                      <option>{DEPARTMENT}</option>
                    </select>
                  </Field>
                  <Field label="Location (yard)" required error={err("location")}>
                    <select value={location} onChange={(e) => setLocation(e.target.value)} className={input}>
                      {settings.yards.map((d) => <option key={d}>{d}</option>)}
                    </select>
                  </Field>
                  <Field label="Created at" required error={err("when")}>
                    <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
                  </Field>
                  <Field label="Driver name" required error={err("driver")}>
                    <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={input}>
                      <option value="">Select driver</option>
                      {drivers.filter((d) => d.status === "Active" || d.id === driverId).map((d) => {
                        const out = data.openRental(d.id, trailerId);
                        return <option key={d.id} value={d.id} disabled={!!out}>{out ? `${d.name} — has ${out.trailer?.unit ?? "a trailer"} out` : d.name}</option>;
                      })}
                    </select>
                  </Field>
                  {driverBusy && (
                    <div role="alert" data-testid="driver-busy" data-invalid={showErr ? "true" : undefined} className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-ink sm:col-span-2 lg:col-span-3">
                      <p className="font-semibold">{busyText}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" data-testid="busy-checkin" onClick={() => router.push(`/check-in?trailer=${driverBusy.handoff.trailerId}`)} className="rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white">Check-in {driverBusy.trailer?.unit ?? "trailer"}</button>
                        <button type="button" onClick={() => setDriverId("")} className="rounded-md border bg-white px-3 py-1.5 text-xs font-semibold">Choose another driver</button>
                      </div>
                    </div>
                  )}
                  {!isIn && (
                    <>
                      <Field label="Driver truck #" required error={err("truck")}>
                        <input value={driverTruck} onChange={(e) => setDriverTruck(e.target.value)} className={input} />
                      </Field>
                      <Field label="Customer name (lessee)" required error={err("customer")}>
                        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={input}>
                          <option value="">Select customer</option>
                          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          <option value="__new">+ Add new customer…</option>
                        </select>
                      </Field>
                      {customerId === "__new" && (
                        <Field label="New customer name" required error={err("newCustomer")} className="sm:col-span-2 lg:col-span-3">
                          <input value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} placeholder="Company name (add contact details later in Customers)" className={input} />
                        </Field>
                      )}
                      {chosenCustomer && <p className="text-xs text-muted sm:col-span-2 lg:col-span-3">{chosenCustomer.contact} · {chosenCustomer.phone}</p>}
                      <Field label="Date of rent" required error={err("dateOfRent")}>
                        <input type="date" value={dateOfRent} onChange={(e) => setDateOfRent(e.target.value)} className={input} />
                      </Field>
                      <Field label="Weekly rent ($)" required error={err("weeklyRent")}>
                        <input type="number" min="0" step="0.01" value={weeklyRent} onChange={(e) => setWeeklyRent(e.target.value)} className={input} />
                      </Field>
                      {FEATURES.wearCharges && (
                        <>
                          <Field label="Charge per 1/32 of tire wear ($)" required error={err("tireRate")}>
                            <input type="number" min="0" step="0.01" value={tireRate} onChange={(e) => setTireRate(e.target.value)} className={input} />
                          </Field>
                          <Field label="Charge per 1/8 of brake wear ($)" required error={err("brakeRate")}>
                            <input type="number" min="0" step="0.01" value={brakeRate} onChange={(e) => setBrakeRate(e.target.value)} className={input} />
                          </Field>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
            {!(isIn && previous) && (
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-panel px-4 py-3 text-sm sm:grid-cols-3 lg:grid-cols-4" aria-label="Trailer details">
                {(
                  [
                    ["Unit #", trailer.unit],
                    ["VIN", trailer.vin],
                    ["Year · make", `${trailer.year} · ${trailer.make}`],
                    ["LP # (plate – state)", lpLabel(trailer.plate, trailer.plateState)],
                    ["Type · status", isIn ? "Check-in · Closed" : "Check-out · Open"],
                    ["User", session.name],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k}</dt>
                    <dd className="truncate font-medium text-navy">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
        {step === 3 && (
          <div className="measurement-layout">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">Tires &amp; brakes</h2>
              <span aria-live="polite" className="rounded-full bg-info-soft px-3 py-1 text-sm font-semibold text-info-ink">{readingsTotal-readingsDone} remaining</span>
              <button className="rounded-lg border px-3 py-2 text-sm font-semibold" onClick={() => setOverview(!overview)}>{overview ? "Guided entry" : "Show all positions"}</button>
            </div>
            <div className="mb-4 grid grid-cols-4 gap-2 md:grid-cols-6 2xl:grid-cols-12">
              {positions.map(p => <button key={p.id} title={`Edit ${p.type} ${p.id}`} aria-pressed={active?.id === p.id}
                onClick={() => { setFocusPosition(p.id); setOverview(false); }}
                className={`rounded-lg border py-2 text-sm font-bold ${active?.id === p.id ? "border-navy bg-navy text-white" : p.value >= 0 && (p.type === "Brake" ? brakeLevel(p.value, settings) === "low" : p.value < TREAD.legalMin || treadLevel(p.value, settings) === "low") ? "border-danger-line bg-danger-soft text-danger-ink" : p.value >= 0 ? "border-ok-line bg-ok-soft text-ok-ink" : "bg-panel"}`}>
                {p.id}<span className="block text-xs font-normal">{p.value < 0 ? p.type : p.value + (p.type === "Brake" ? "/8" : "/32")}</span>
              </button>)}
            </div>
            <div className={overview ? "grid gap-5" : "reading-layout grid items-start gap-5 lg:grid-cols-[minmax(260px,2fr)_minmax(340px,3fr)]"}>
            <div className="min-w-0">
            <p className="mb-2 font-semibold text-navy" aria-live="polite">{overview ? "Inspection overview" : `Measuring ${active?.type.toLowerCase()} ${active?.id}`}</p>
            {returnReadings.length > 0 && <div role="alert" className="my-3 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-ink">
              <b>Review low readings before return</b>
              {returnReadings.map(r => <p key={r.item}>{r.note}</p>)}
            </div>}
            {illegalTires.length > 0 && (
              <div role="alert" data-testid="legal-min-block" className="mt-3 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-ink">
                <p className="font-bold">{illegalTires.map(t => `${t.position} tire at ${t.tread}/32`).join(", ")} — below the legal minimum of {TREAD.legalMin}/32. This trailer cannot be released.</p>
              </div>
            )}
            {lowItems.length > 0 && !illegalTires.length && (
              <div role="alert" data-testid="low-tread-step" className="mt-3 rounded-lg border-2 border-danger bg-danger-soft p-3 text-sm text-danger-ink">
                {lowItems.map((x) => <p key={x} className="font-semibold">{x} — below the safe threshold.</p>)}
                <p className="mt-1 text-xs">Replace before releasing? You can change the readings here, or decide at Review & sign.</p>
              </div>
            )}
            <p className="mt-1 text-sm text-muted">
              Tires: green ≥ {settings.greenThreshold}/32 · amber ≥ {settings.amberThreshold}/32. Brakes (8/8 = new): green ≥ {settings.brakeGreen}/8 · amber ≥ {settings.brakeAmber}/8.
            </p>
            <div className="mt-3">
              <TrailerDiagram tires={tires.filter((t) => t.tread >= 0)} brakes={brakes.filter((b) => b.lining >= 0)} settings={settings} />
            </div>
            <button type="button" onClick={sameAll} data-testid="all-same-as-last" className="mt-3 h-10 rounded-lg border bg-white px-3 text-sm font-semibold text-navy">All same as last</button>
            </div>
            <div className="min-w-0">
            {(overview || active?.type === "Brake") && <h3 className="font-semibold">Brakes · lining in 8ths</h3>}
            <div className={overview ? "mt-2 grid gap-3 md:grid-cols-2" : "mt-2"}>
              {brakes.map((b, i) => (
                <div key={b.position} hidden={!overview && active?.id !== b.position} data-active={active?.id === b.position} className="reading-card rounded-xl border p-4">
                  <p className="font-semibold">
                    Brake {b.position} <span className="text-xs font-normal text-muted">(axle {b.position[0]}, {b.position[2] === "R" ? "right" : "left"})</span>
                    {outBrake(b.position) !== undefined && <span className="ml-2 text-xs font-medium text-info-ink">Out: {outBrake(b.position)}/8</span>}
                    {b.replaced && <span className="ml-2 rounded-full bg-rep-soft px-2 py-0.5 text-[10px] font-semibold text-rep-ink">Replaced</span>}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                    <span data-testid={`last-${b.position}`}>{lastLabel(lastBrake(b.position), "8")}</span>
                    <button type="button" onClick={() => sameBrake(b.position)} disabled={!lastBrake(b.position)} aria-label={`${b.position} same as last`} className="rounded border px-2 py-0.5 font-semibold text-navy disabled:opacity-40">Same as last</button>
                  </p>
                  {isIn && (
                    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium">
                      <input type="checkbox" checked={!!b.replaced} aria-label={`${b.position} brake replaced`} onChange={(e) => setBrakeReplaced(b.position, e.target.checked)} className="h-4 w-4" />
                      Brake replaced
                    </label>
                  )}
                  {isIn && brakeNeedsAsk(b) && (
                    <div role="group" aria-label={`${b.position} brake replaced?`} data-invalid={err(`bask:${b.position}`) ? "true" : undefined} className="mt-2 rounded-lg border border-warn-line bg-warn-soft p-2.5 text-xs text-warn-ink">
                      <p className="font-semibold">Was this brake replaced?</p>
                      <p className="mt-0.5">The lining is higher than at check-out ({baseBrake(b.position)?.lining}/8 → {b.lining}/8).</p>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => setBrakeReplaced(b.position, true)} className="rounded-md bg-navy px-3 py-1.5 font-semibold text-white">Yes, replaced</button>
                        <button onClick={() => setDismissed((d) => [...d, `brake:${b.position}`])} className="rounded-md border bg-white px-3 py-1.5 font-semibold">No, keep it</button>
                      </div>
                    </div>
                  )}
                  <div role="group" aria-label={`${b.position} lining`} data-invalid={err(`brake:${b.position}`) ? "true" : undefined} aria-describedby={err(`brake:${b.position}`) ? `brake-${b.position}-msg` : undefined} className="mt-2 grid grid-cols-5 gap-2">
                    {Array.from({ length: 9 }, (_, n) => {
                      const on = b.lining === n;
                      const lv = brakeLevel(n, settings);
                      const c = levelColor[lv];
                      return (
                        <button
                          key={n}
                          aria-label={`${b.position} ${n} of 8`}
                          aria-pressed={on}
                          onClick={() => { setBrakes(bs => bs.map((x,j) => j === i ? {...x, lining:n} : x)); advance(b.position, lv === "low" || brakeNeedsAsk({...b, lining:n})); }}
                          style={on ? { background: levelSolid[lv], borderColor: levelSolid[lv], color: "#fff" } : { borderColor: c, color: levelInk[lv] }}
                          className="h-11 rounded-lg border-2 text-sm font-bold lg:h-9"
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs">
                    {b.photo ? <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={b.photo} alt={b.position + " brake lining"} className="h-12 w-16 rounded object-cover" />
                      <button className="text-danger-ink underline" onClick={() => setBrakes(bs => bs.map(x => x.position === b.position ? {...x, photo:undefined} : x))}>Remove photo</button>
                    </> : <label className="cursor-pointer rounded border px-3 py-2 font-semibold">Add brake photo
                      <input type="file" accept="image/*" capture="environment" aria-label={b.position + " brake photo"} onChange={e => uploadGauge(i,e,true)} className="sr-only" />
                    </label>}
                  </div>
                  {err(`brake:${b.position}`) && <p id={`brake-${b.position}-msg`} className={MSG}>{err(`brake:${b.position}`)}</p>}
                </div>
              ))}
            </div>
            {(overview || active?.type === "Tire") && <h3 className="font-semibold">Tires · tread in 32nds</h3>}
            <div className={overview ? "mt-2 grid gap-3 md:grid-cols-2" : "mt-2"}>
              {tires.map((t, i) => {
                const base = isIn ? baseTire(t.position) : undefined;
                const swapped = !!t.replaced;
                return (
                  <div key={t.position} hidden={!overview && active?.id !== t.position} data-active={active?.id === t.position} className={`reading-card rounded-xl border p-4 ${swapped ? "border-rep-line bg-rep-soft/50" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-semibold">
                          {t.position}
                          {swapped && <span className="rounded-full bg-rep-soft px-2 py-0.5 text-[10px] font-semibold text-rep-ink">Replaced</span>}
                        </p>
                        {base && (
                          <p className="text-xs font-medium text-info-ink">
                            Out: {base.tread}/32 · {specLabel(base)}
                          </p>
                        )}
                        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                          <span data-testid={`last-${t.position}`}>{lastLabel(lastTire(t.position), "32")}</span>
                          <button type="button" onClick={() => sameTire(t.position)} disabled={!lastTire(t.position)} aria-label={`${t.position} same as last`} className="rounded border px-2 py-0.5 font-semibold text-navy disabled:opacity-40">Same as last</button>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max={TREAD.max}
                          aria-label={`${t.position} tread`}
                          aria-invalid={err(`tread:${t.position}`) ? true : undefined}
                          aria-describedby={err(`tread:${t.position}`) ? `tread-${t.position}-msg` : undefined}
                          value={t.tread < 0 ? "" : t.tread}
                          placeholder="—"
                          onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, tread: e.target.value === "" ? UNSET : Number(e.target.value) } : x)))}
                          className={`h-10 w-16 rounded border text-center font-semibold ${t.tread < 0 ? "bg-white" : treadClasses[treadLevel(t.tread, settings)]}`}
                        />
                        <span className="text-xs">/32</span>
                      </div>
                    </div>
                    <div role="group" aria-label={`${t.position} quick tread`} data-invalid={err(`tread:${t.position}`) ? "true" : undefined} className="mt-2 grid grid-cols-5 gap-2 sm:grid-cols-7">
                      {TREAD_PICKS.map((n) => {
                        const on = t.tread === n;
                        const lv = treadLevel(n, settings);
                        return (
                          <button key={n} type="button" aria-label={`${t.position} ${n} of 32`} aria-pressed={on} onClick={() => { setTires(ts => ts.map((x,j) => j === i ? {...x, tread:n} : x)); advance(t.position, lv === "low" || needsAsk({...t, tread:n})); }} style={on ? { background: levelSolid[lv], borderColor: levelSolid[lv], color: "#fff" } : { borderColor: levelColor[lv], color: levelInk[lv] }} className="h-9 rounded-md border-2 text-xs font-bold">
                            {n}
                          </button>
                        );
                      })}
                    </div>
                    {err(`tread:${t.position}`) && <p id={`tread-${t.position}-msg`} className={MSG}>{err(`tread:${t.position}`)}</p>}
                    {t.tread >= 0 && !err(`tread:${t.position}`) && <TreadWarning value={t.tread} />}
                    {isIn ? (
                      <>
                        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium">
                          <input type="checkbox" checked={swapped} aria-label={`${t.position} tire replaced`} onChange={(e) => setReplaced(t.position, e.target.checked)} className="h-4 w-4" />
                          Tire replaced
                        </label>
                        {swapped ? (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <input value={t.brand} aria-label={`${t.position} new brand`} aria-invalid={err(`new:${t.position}`) && !t.brand.trim() ? true : undefined} placeholder="New brand" onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, brand: e.target.value } : x)))} className="h-9 rounded border px-2 text-xs" />
                            <input value={t.size} aria-label={`${t.position} new size`} aria-invalid={err(`new:${t.position}`) && !t.size.trim() ? true : undefined} placeholder="Size, e.g. 295/75R22.5" onChange={(e) => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))} className="h-9 rounded border px-2 text-xs" />
                          </div>
                        ) : (
                          <p className="mt-1 text-xs text-muted">{specLabel(t)}</p>
                        )}
                        {needsAsk(t) && (
                          <div role="group" aria-label={`${t.position} replaced?`} data-invalid={err(`ask:${t.position}`) ? "true" : undefined} className="mt-2 rounded-lg border border-warn-line bg-warn-soft p-2.5 text-xs text-warn-ink">
                            <p className="font-semibold">Was this tire replaced?</p>
                            <p className="mt-0.5">
                              {base && t.tread > base.tread ? `The tread is higher than at check-out (${base.tread}/32 → ${t.tread}/32).` : "The brand or size differs from check-out."}
                            </p>
                            <div className="mt-2 flex gap-2">
                              <button onClick={() => setReplaced(t.position, true)} className="rounded-md bg-navy px-3 py-1.5 font-semibold text-white">Yes, replaced</button>
                              <button onClick={() => answerNo(t.position)} className="rounded-md border bg-white px-3 py-1.5 font-semibold">No, keep it</button>
                            </div>
                          </div>
                        )}
                        {!swapped && dismissed.includes(t.position) && base && t.tread > base.tread && (
                          <p className="mt-1 text-xs text-warn-ink">Tread is higher than at check-out ({base.tread}/32). Please correct the value if it was a mistake.</p>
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
                          <button onClick={() => setTires((ts) => ts.map((x, j) => (j === i ? { ...x, gauge: undefined } : x)))} className="text-xs text-danger-ink underline">Remove photo</button>
                        </>
                      ) : (
                        <label className="flex cursor-pointer items-center gap-1 text-xs text-link underline">
                          <Camera size={13} /> Gauge photo
                          <input type="file" accept="image/*" capture="environment" aria-label={`${t.position} gauge photo`} onChange={(e) => uploadGauge(i, e)} className="hidden" />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            </div>
          </div>
          </div>
        )}
        {step === 4 && (
          <div>
            {!isIn && newMajor.length > 0 && (
              <p role="alert" className="mb-3 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-ink">
                <b>Checkout blocked · {newMajor.join(", ")}</b> Report the findings to mark this trailer Damaged. No custody or charges will transfer to the driver.
              </p>
            )}
            <ChecklistPhotosStep incidents={trailerId ? openIssues(data.issues(),trailerId) : []} onProcessing={mediaWork} showErrors={showErr} items={checklistItems} checklist={checklist} onChecklist={setChecklist} photos={photos} onPhotos={setPhotos} requiredAngles={requiredAngles} trailerType={trailer?.type} knownAtCheckout={previous?.knownIssues?.map((k) => k.item) ?? []} known={Object.fromEntries(knownOpen.map((i) => [i.item, i]))} defaultSeverity={(label) => itemSeverity(settings.checklist, label)} />

            <div className="mt-4">
              <InvalidGroup error={err("video")} className="rounded-lg">
                <WalkAroundVideoSection onProcessing={mediaWork} rule={videoRule} unit={trailer?.unit ?? ""} maxSec={settings.maxVideoSec} recordedBy={session.name} draft={video} onChange={setVideo} />
              </InvalidGroup>
            </div>

            {isIn && (
              <div className="mt-4" data-testid="comparison">
                <h3 className="font-semibold">Comparison with check-out</h3>
                <HandoffComparison current={{ tires: previewTires, brakes, photos: photos.map((p) => `${p.angle}|${p.src}`), checklist, damageTags, video: video?.meta, videoBlob: video?.blob }} previous={previous} />
              </div>
            )}

            <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
            <details className="rounded-lg border">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Damage tags (optional)</summary>
              <div className="space-y-4 px-4 pb-4">
            <div className="rounded-lg border p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><TriangleAlert size={16} className="text-danger-ink" /> Damage tags</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
                <select aria-label="Damage angle" value={tagAngle} onChange={(e) => setTagAngle(e.target.value)} className="h-11 rounded-lg border px-2 text-sm">
                  {allAngles.map((a) => <option key={a}>{a}</option>)}
                </select>
                <select aria-label="Damage type" value={tagType} onChange={(e) => setTagType(e.target.value)} className="h-11 rounded-lg border px-2 text-sm">
                  {damageTypes.map((a) => <option key={a}>{a}</option>)}
                </select>
                <input value={tagNote} onChange={(e) => setTagNote(e.target.value)} placeholder="Note (optional)" className="h-11 rounded-lg border px-2 text-sm" />
                <button onClick={addTag} className="h-11 rounded-lg bg-navy px-4 text-sm font-semibold text-white">Add tag</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {damageTags.map((t, i) => (
                  <span key={i} className="flex items-center gap-1 rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-danger-ink">
                    {t}
                    <button aria-label="Remove tag" onClick={() => setDamageTags((d) => d.filter((_, j) => j !== i))}><X size={12} /></button>
                  </span>
                ))}
                {!damageTags.length && <span className="text-xs text-muted">No damage tagged.</span>}
              </div>
            </div>

              </div>
            </details>
            <div data-invalid={err("agree") ? "true" : undefined} className="rounded-lg border bg-panel p-4">
              <p className="text-xs font-semibold tracking-wide text-muted">AGREEMENT<Req /></p>
              <p data-testid="agreement-text" className="mt-2 text-sm leading-6">{signText}</p>
              <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm font-semibold">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} aria-invalid={err("agree") ? true : undefined} aria-describedby={err("agree") ? "agree-msg" : undefined} className="h-5 w-5" />
                Agree
              </label>
              {err("agree") && <p id="agree-msg" className={MSG}>{err("agree")}</p>}
            </div>
            </div>
          </div>
        )}
        {step === 5 && trailer && (
          <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
            <div className="min-w-0">
            <h2 className="text-lg font-semibold">Review & sign</h2>
            {lowItems.length > 0 && !saved && err("release") && <span className="sr-only">{err("release")}</span>}
            {lowItems.length > 0 && !saved && (
              <div role="alert" data-testid="low-tread-warning" data-invalid={err("release") ? "true" : undefined} className="mt-3 rounded-lg border-2 border-danger bg-danger-soft p-3 text-sm text-danger-ink">
                {lowItems.length === 1 ? (
                  <p className="font-bold">{lowItems[0]} — below the safe threshold. Replace before releasing?</p>
                ) : (
                  <>
                    {lowItems.map((x) => <p key={x} className="font-bold">{x} — below the safe threshold.</p>)}
                    <p className="mt-1 font-bold">Replace before releasing?</p>
                  </>
                )}
                {released ? (
                  <p className="mt-2 text-xs font-semibold" data-testid="release-confirmed">
                    Release anyway confirmed. Reason: {releaseReason.trim()}{" "}
                    <button type="button" onClick={() => { setReleaseAck(""); setAskRelease(false); }} className="underline">Change</button>
                  </p>
                ) : (
                  <>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" data-testid="go-back-change" onClick={() => { setAskRelease(false); setError(""); setStep(3); }} className="rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white">Go back and change</button>
                      <button type="button" data-testid="release-anyway" onClick={() => setAskRelease(true)} className="rounded-md border border-danger-line bg-white px-3 py-1.5 text-xs font-semibold text-danger-ink">Release anyway</button>
                    </div>
                    {askRelease && (
                      <div className="mt-2">
                        <label className="block text-xs font-semibold">
                          Reason for releasing anyway (saved in the report, PDF and Audit log)
                          <input data-testid="release-reason" value={releaseReason} onChange={(e) => setReleaseReason(e.target.value)} maxLength={140} placeholder="e.g. Short local trip, tire replaced next week" className="mt-1 h-10 w-full rounded-lg border bg-white px-3 font-normal text-navy" />
                        </label>
                        <button type="button" data-testid="release-confirm" disabled={releaseReason.trim().length < 3} onClick={() => { setReleaseAck(lowKey); setError(""); }} className="mt-2 rounded-md bg-danger-solid px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Confirm release</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-panel p-4 text-sm">
                <p className="text-xs text-muted">Trailer · driver</p>
                <p className="mt-1 font-semibold">{trailer.unit} · {driverName(effDriverId)}</p>
                <p className="mt-3 text-xs text-muted">Department · location</p>
                <p className="mt-1 font-semibold">{effDepartment} · {effLocation}</p>
                <p className="mt-3 text-xs text-muted">{isIn ? "Return time" : "Date & time"}</p>
                <p className="mt-1 font-semibold">{new Date(when).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</p>
              </div>
              <div className="rounded-lg bg-panel p-4 text-sm">
                <p className="text-xs text-muted">Handoff</p>
                <p className="mt-1 font-semibold">{mode} → {isIn ? (willHold ? "Damaged (Closed)" : "In Yard (Closed)") : "Checked Out (Open)"}</p>
                <p className="mt-3 text-xs text-muted">Photos · video · damage tags · checklist issues</p>
                <p className="mt-1 font-semibold">{photos.length} · {video ? 1 : 0} · {damageTags.length} · {issues.length}</p>
                {returnReadings.map(r => <p key={r.item} className="mt-1 text-sm font-semibold text-danger-ink">Low · {r.note}</p>)}
                <p className="mt-3 text-xs text-muted">Damage</p>
                <p className={`mt-1 font-semibold ${damageReported ? "text-danger-ink" : "text-ok-ink"}`}>{damageReported ? "Damage Reported" : "No Damage"}</p>
              </div>
            </div>
            {!isIn && (
              <p className="mt-3 rounded-lg border p-3 text-sm">
                <b>Rental:</b> {customerId === "__new" ? newCustomer : chosenCustomer?.name} · {money(Number(weeklyRent))}/week{FEATURES.wearCharges ? ` · ${money(Number(tireRate))} per 1/32 tire · ${money(Number(brakeRate))} per 1/8 brake` : ""}
              </p>
            )}
            {isIn && rows.length > 0 && (
              <div data-testid="damage-summary" className="mt-4 rounded-lg border border-danger-line bg-danger-soft/40 p-4 text-sm">
                <h3 className="font-semibold text-danger-ink">Damages recorded</h3>
                <p className="mt-1 text-xs text-secondary">The office decides any charges later, on the Damage page.</p>
                <ul className="mt-2 space-y-1.5">
                  {rows.map((r) => (
                    <li key={r.item} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <CanRentBadge severity={r.severity} />
                        <b>{r.item}</b>
                        <span className="text-muted">{r.note}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {isIn && chargesPreview && (
              <div className="mt-4">
                <h3 className="mb-2 font-semibold">Charges summary (preview)</h3>
                <ChargesSummary rounding={settings.rentRounding} charges={chargesPreview} />
                <p className="mt-2 text-xs text-muted">Staff can adjust or waive lines on the report page after saving.</p>
              </div>
            )}
            </div>
            <div className="mt-4 min-w-0 lg:mt-0">
            {photos.length > 0 && (
              <div className="mb-4" data-testid="review-photos">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Photos ({photos.length})</p>
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8 lg:grid-cols-6 xl:grid-cols-8">
                  {photos.map((p, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={p.src} alt={p.angle} title={p.angle} className="aspect-square w-full rounded-md border object-cover" />
                  ))}
                </div>
              </div>
            )}
            {!saved && (
              <div className="space-y-4">
                {knownOpen.length > 0 && (
                  <div data-testid="issue-ack" className="rounded-lg border border-warn-line bg-warn-soft p-3 text-sm text-warn-ink">
                    <p className="font-semibold">Known damages at release</p>
                    <ul className="mt-1 list-disc pl-5">
                      {knownOpen.map((i) => (
                        <li key={i.id}>{issueLine(i)}</li>
                      ))}
                    </ul>
                    <p className="mt-2 font-medium">By signing, the driver acknowledges the known damage{knownOpen.length === 1 ? "" : "s"} above and is not responsible for {knownOpen.length === 1 ? "it" : "them"}.</p>
                  </div>
                )}
                <div className="rounded-lg border bg-panel p-3" data-testid="sign-text">
                  <p className="text-xs font-semibold tracking-wide text-muted">DRIVER ACKNOWLEDGEMENT</p>
                  <p className="mt-1 text-xs leading-5">{signText}</p>
                </div>
                <InvalidGroup error={err("driverSig")} className="rounded-lg">
                  <SignaturePad key={`driver-${review.revision}`} required label="Driver signature" value={driverSig} onChange={setDriverSig} />
                </InvalidGroup>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={esign} onChange={(e) => setEsign(e.target.checked)} className="mt-0.5 h-5 w-5" />
                  <span>
                    <b>eSign:</b> let the driver review and sign remotely instead. A share link is created when you save{driverSig ? " (the on-screen signature above is kept too)" : ""}.
                  </span>
                </label>
                <InvalidGroup error={err("staffSig")} className="rounded-lg">
                  <SignaturePad key={`staff-${review.revision}`} required label="Staff signature" value={staffSig} onChange={setStaffSig} />
                </InvalidGroup>
              </div>
            )}
            {saved && (
              <div className="mt-6 space-y-2 rounded-lg border border-ok-line bg-ok-soft p-4">
                <p className="font-semibold text-ok-ink">{saved.id} saved · {trailer.unit} is now {afterStatus} · duration {fmtDuration(saved.durationSec)}</p>
                <p className="text-sm text-ok-ink">{saved.geo ? `GPS captured: ${saved.geo.lat.toFixed(4)}, ${saved.geo.lng.toFixed(4)}` : "Location unavailable (permission denied or not supported)."}</p>
                {created.length > 0 && (
                  <p className="text-sm text-danger-ink" data-testid="issues-created">
                    {created.length} open issue{created.length === 1 ? "" : "s"} logged on {trailer.unit}:{" "}
                    {created.map((i, n) => (
                      <span key={i.id}>
                        {n > 0 && ", "}
                        <button onClick={() => router.push(`/damages/${i.id}`)} className="font-semibold underline">{i.item} ({i.id})</button>
                      </span>
                    ))}
                  </p>
                )}
                {saved.esign && <p className="text-sm">eSign requested. Open the report and use the <b>eSign</b> button to copy the signing link.</p>}
              </div>
            )}
            </div>
          </div>
        )}
      </div>
      <ConfirmDialog open={!!switchTo} title="Change trailer?" detail={`Switching to ${switchTo?.unit} discards the current draft, including readings, photos, video and signatures.`}
        confirmLabel="Change trailer" onCancel={() => setSwitchTo(null)} onConfirm={() => { if (switchTo) { finishDraft(); onSwitch(switchTo.id); } }} />
      {fixFor && <FixDamageDialog trailerId={fixFor} onClose={() => setFixFor(null)} onChanged={() => setTrailers(data.trailers())} />}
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
      <ConfirmDialog open={discard} title="Discard this inspection?" detail="The unfinished readings, photos and video for this inspection will be lost." confirmLabel="Discard draft" onCancel={() => setDiscard(false)} onConfirm={() => { finishDraft(); onReset(); }} />
      {recover && !discard && !completed && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-navy/40 p-4">
          <div role="dialog" aria-modal="true" aria-label="Resume inspection" className="max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold">Resume {mode} · {trailer?.unit}?</h2>
            <p className="mt-2 text-sm">{new Date(recover.updated).toLocaleString()} · {recover.photos.length} photos · Step {recover.step} of 5</p>
            <p className="mt-2 text-sm text-muted">Review the readings and sign again before completing the inspection.</p>
            <div className="mt-5 flex justify-end gap-3"><button className="rounded-lg border p-3" onClick={() => setDiscard(true)}>Discard</button>
              <button className="rounded-lg bg-navy p-3 text-white" onClick={() => restore(recover)}>Resume inspection</button></div>
          </div>
        </div>
      )}
      {askResume && !recover && !discard && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-navy/30 p-4">
          <div role="alertdialog" aria-label={`Unfinished ${mode}`} className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-navy">Unfinished {mode}</h3>
            <p className="mt-2 text-sm text-muted">
              You have an unfinished {mode}{trailer ? ` for ${trailer.unit}` : ""} (step {step} of 5, started {new Date(startedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}).
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setDiscard(true)} className="rounded-lg border px-4 py-2 text-sm">Start new</button>
              <button onClick={() => setAskResume(false)} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Continue</button>
            </div>
          </div>
        </div>
      )}
      {(liveError || error) && <p role="alert" data-testid="form-error" className="mt-3 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger-ink">{error || liveError}</p>}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-white/95 px-4 py-2.5 backdrop-blur sm:px-6 lg:left-[248px] lg:px-8">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2">
          {step > 1 && !saved ? (
            <button disabled={processing > 0} onClick={() => { setError(""); setStep(step - 1); }} className={`${btn} border bg-white`}>
              <ChevronLeft size={16} />
              Back
            </button>
          ) : (
            <span />
          )}
          {showErr && fieldCount > 0 ? (
            <span className="min-w-0 flex-1 text-center"><InvalidSummary count={fieldCount} /></span>
          ) : null}
          {!(showErr && fieldCount > 0) && step === 3 && (
            <span data-testid="step-summary" className="min-w-0 flex-1 text-center text-xs font-semibold text-secondary">{readingsDone} of {readingsTotal} readings entered{illegalTires.length + lowItems.length > 0 ? ` · ${illegalTires.length + lowItems.length} below safe threshold` : ""}</span>
          )}
          {!(showErr && fieldCount > 0) && step === 4 && (
            <span data-testid="step-summary" className="min-w-0 flex-1 text-center text-xs font-semibold text-secondary">
              {ck.issues} issue{ck.issues === 1 ? "" : "s"} · {ck.photosDone}/{ck.photosTotal} photos{videoRule !== "off" ? ` · video ${video ? "✓" : videoRule === "required" ? "needed" : "—"}` : ""}
            </span>
          )}
          {canStop && (
            <button type="button" data-testid="stop-checkout" disabled={saving || processing > 0} onClick={stopCheckout}
              className={`${btn} bg-danger-solid text-white disabled:opacity-60`}>
              {processing ? "Processing media…" : saving ? "Saving…" : "Report Damage & Stop Checkout"}
            </button>
          )}
          {mustStop ? null : step < 5 ? (
            <button onClick={next} disabled={processing > 0} aria-disabled={(step === 3 && readingsDone < readingsTotal) || (step === 4 && blocked4) || undefined} className={`${btn} bg-navy text-white aria-disabled:opacity-60`}>
              Next
              <ChevronRight size={16} />
            </button>
          ) : saved ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => router.push(`/handoffs/${saved.id}`)} className={`${btn} border bg-white`}>View report</button>
              {isIn && drivers.some((d) => d.id === saved.driverId && d.status === "Active") && (
                <button data-testid="checkout-another" onClick={() => router.push(`/check-out?driver=${saved.driverId}`)} className={`${btn} border border-info bg-info-soft text-info-ink`}>Check out another trailer to {driverName(saved.driverId)}</button>
              )}
              {isIn && (
                <>
                  <button onClick={invoice} className={`${btn} border bg-white`}>Rental invoice</button>
                </>
              )}
              <button onClick={download} className={`${btn} bg-navy text-white`}>
                <Download size={16} />
                Download PDF
              </button>
            </div>
          ) : (
            <button onClick={save} disabled={saving} className={`${btn} bg-navy text-white disabled:opacity-60`}>{spinProgress ? `Creating 360 view… ${spinProgress[0]}/${spinProgress[1]}` : saving ? "Saving…" : isIn ? "Save Check-in" : "Save Check-out"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
