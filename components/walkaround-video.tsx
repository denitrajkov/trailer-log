"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Video, RotateCcw, Check, X, Upload, Trash2, CircleAlert } from "lucide-react";
import type { WalkAroundVideo } from "@/lib/data/types";
import type { VideoRule } from "@/lib/data/defaults";
import { videoStore } from "@/lib/data/videos";
import { getPosition } from "@/lib/geo";
import {
  UPLOAD_WARN_BYTES, VIDEO_BITRATE, canRecordInBrowser, formatBytes, formatDuration, openRearCamera, pickMimeType, posterFrame, readDuration,
} from "@/lib/media/video";

/** A video that is recorded but not saved yet: it is stored under the handoff id when the handoff is saved. */
export type VideoDraft = { blob: Blob; meta: WalkAroundVideo };

const toast = (message: string, tone: "success" | "error" | "info" = "info") => window.dispatchEvent(new CustomEvent("trailerlog-toast", { detail: { message, tone } }));
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/** Builds the draft (duration, poster frame) for a recorded or uploaded file. */
async function makeDraft(blob: Blob, source: WalkAroundVideo["source"], recordedBy: string, extra: { durationSec?: number; recordedAt?: string; geo?: WalkAroundVideo["geo"] }): Promise<VideoDraft> {
  const durationSec = await readDuration(blob, extra.durationSec);
  const poster = await posterFrame(blob, durationSec);
  return {
    blob,
    meta: { recordedAt: extra.recordedAt ?? new Date().toISOString(), durationSec: Math.round(durationSec), sizeBytes: blob.size, mimeType: blob.type || "video/webm", recordedBy, source, geo: extra.geo ?? null, poster },
  };
}

/** Plays a blob, or the video saved for a handoff, with its date/time and duration underneath. */
export function WalkAroundPlayer({ handoffId, blob, meta, label, className = "" }: { handoffId?: string; blob?: Blob; meta: WalkAroundVideo; label?: string; className?: string }) {
  const [state, setState] = useState<{ url: string | null; done: boolean }>({ url: null, done: false });
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    (async () => {
      const b = blob ?? (handoffId ? await videoStore.get(handoffId) : null);
      if (!alive) return;
      url = b ? URL.createObjectURL(b) : null;
      setState({ url, done: true });
    })();
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [handoffId, blob]);
  return (
    <figure className={className} data-testid="walkaround-player">
      {!state.done ? (
        <div className="grid aspect-video place-items-center rounded-lg border bg-panel text-xs text-muted">Loading video…</div>
      ) : state.url ? (
        <video src={state.url} poster={meta.poster || undefined} controls playsInline preload="metadata" className="aspect-video w-full rounded-lg bg-black" />
      ) : (
        <div className="grid aspect-video place-items-center rounded-lg border bg-panel px-3 text-center text-xs text-muted">Video is not available on this device</div>
      )}
      <figcaption className="mt-1 text-xs text-muted">
        {label && <b className="text-navy">{label} · </b>}
        {when(meta.recordedAt)} · {formatDuration(meta.durationSec)} · {formatBytes(meta.sizeBytes)}
      </figcaption>
    </figure>
  );
}

type Phase = "starting" | "ready" | "recording" | "review" | "error";

/** Full-screen recorder, laid out for one hand: the big button sits at the bottom, within thumb reach. */
function Recorder({ unit, maxSec, recordedBy, onDone, onClose, onFallbackFile }: { unit: string; maxSec: number; recordedBy: string; onDone: (d: VideoDraft) => void; onClose: () => void; onFallbackFile: (f: File) => void }) {
  const liveRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const geoRef = useRef<Promise<WalkAroundVideo["geo"]>>(Promise.resolve(null));
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<{ blob: Blob; url: string; durationSec: number; recordedAt: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    setPhase("starting");
    setError("");
    try {
      const stream = await openRearCamera();
      streamRef.current = stream;
      setPhase("ready");
      // the preview element mounts with the "ready" phase
      requestAnimationFrame(() => {
        if (liveRef.current) {
          liveRef.current.srcObject = stream;
          void liveRef.current.play().catch(() => {});
        }
      });
    } catch (e) {
      const name = (e as DOMException)?.name;
      setError(name === "NotAllowedError" ? "Camera permission was denied. Allow camera access in the browser, or upload a video instead." : "No camera could be opened on this device. You can upload a video instead.");
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening the camera is an external-system sync
    void startCamera();
    return stopStream;
  }, [startCamera, stopStream]);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);

  const stop = useCallback(() => {
    if (recRef.current && recRef.current.state !== "inactive") recRef.current.stop();
  }, []);

  const start = () => {
    const stream = streamRef.current;
    if (!stream) return;
    chunks.current = [];
    const mimeType = pickMimeType();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: VIDEO_BITRATE });
    } catch {
      setError("This browser cannot record video. You can upload a video instead.");
      setPhase("error");
      return;
    }
    rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    rec.onstop = () => {
      const seconds = (performance.now() - startedAt.current) / 1000;
      const blob = new Blob(chunks.current, { type: rec.mimeType || mimeType || "video/webm" });
      stopStream();
      setTake({ blob, url: URL.createObjectURL(blob), durationSec: seconds, recordedAt: new Date(Date.now() - seconds * 1000).toISOString() });
      setPhase("review");
    };
    geoRef.current = getPosition(4000);
    startedAt.current = performance.now();
    setElapsed(0);
    rec.start(1000);
    recRef.current = rec;
    setPhase("recording");
  };

  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => {
      const s = (performance.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (s >= maxSec) stop(); // auto-stop at the limit
    }, 250);
    return () => clearInterval(t);
  }, [phase, maxSec, stop]);

  const retake = () => {
    setTake(null);
    void startCamera();
  };
  const use = async () => {
    if (!take) return;
    setBusy(true);
    const geo = await geoRef.current;
    onDone(await makeDraft(take.blob, "recorded", recordedBy, { durationSec: take.durationSec, recordedAt: take.recordedAt, geo }));
  };
  const close = () => {
    if (recRef.current && recRef.current.state !== "inactive") {
      recRef.current.onstop = null;
      recRef.current.stop();
    }
    stopStream();
    onClose();
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Record walk-around video" data-testid="video-recorder" className="fixed inset-0 z-[90] flex flex-col bg-black text-white">
      <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">Unit {unit}</p>
          <p className="text-xs text-white/70">Walk-around video</p>
        </div>
        {phase === "recording" && (
          <span data-testid="rec-indicator" className="flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold tracking-wider">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" /> REC
          </span>
        )}
        <button onClick={close} aria-label="Close recorder" className="grid h-11 w-11 place-items-center rounded-full bg-white/15"><X size={20} /></button>
      </div>

      <div className="relative min-h-0 flex-1 bg-black">
        {(phase === "ready" || phase === "recording" || phase === "starting") && (
          <video ref={liveRef} muted playsInline autoPlay className="absolute inset-0 h-full w-full object-cover" />
        )}
        {phase === "review" && take && <video src={take.url} controls playsInline autoPlay muted loop className="absolute inset-0 h-full w-full bg-black object-contain" />}
        {phase === "starting" && <p className="absolute inset-0 grid place-items-center text-sm text-white/80">Opening camera…</p>}
        {phase === "error" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="max-w-sm">
              <CircleAlert className="mx-auto mb-2" />
              <p className="text-sm">{error}</p>
              <label className="mt-4 inline-flex h-12 cursor-pointer items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-navy">
                <Upload size={16} /> Upload a video
                <input type="file" accept="video/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFallbackFile(f); }} />
              </label>
            </div>
          </div>
        )}
        {(phase === "ready" || phase === "recording") && (
          <>
            <p data-testid="video-timer" className="absolute left-1/2 top-4 -translate-x-1/2 rounded-xl bg-black/50 px-4 py-1 font-mono text-5xl font-bold tabular-nums">
              {formatDuration(elapsed)}
              <span className="ml-2 text-base font-normal text-white/70">/ {formatDuration(maxSec)}</span>
            </p>
            <p className="absolute inset-x-4 bottom-4 rounded-xl bg-black/55 px-3 py-2 text-center text-sm font-medium">Walk slowly around the whole trailer, keep the trailer in the frame</p>
          </>
        )}
      </div>

      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {phase === "review" && take ? (
          <div className="space-y-3">
            <p className="text-center text-sm text-white/80" data-testid="video-take-info">{formatDuration(take.durationSec)} · {formatBytes(take.blob.size)}</p>
            <div className="grid grid-cols-2 gap-3">
              <button onClick={retake} disabled={busy} className="flex h-14 items-center justify-center gap-2 rounded-xl border border-white/40 text-base font-semibold"><RotateCcw size={18} /> Retake</button>
              <button onClick={use} disabled={busy} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-accent text-base font-bold text-navy disabled:opacity-60"><Check size={18} /> {busy ? "Saving…" : "Use video"}</button>
            </div>
          </div>
        ) : phase === "ready" || phase === "recording" ? (
          <div className="flex justify-center">
            <button
              onClick={phase === "ready" ? start : stop}
              aria-label={phase === "ready" ? "Start recording" : "Stop recording"}
              data-testid={phase === "ready" ? "rec-start" : "rec-stop"}
              className="grid h-20 w-20 place-items-center rounded-full border-4 border-white"
            >
              {phase === "ready" ? <span className="h-14 w-14 rounded-full bg-red-600" /> : <span className="h-8 w-8 rounded-md bg-red-600" />}
            </button>
          </div>
        ) : (
          <div className="h-20" />
        )}
      </div>
    </div>
  );
}

/** The "Walk-around video" block of the Checklist & photos step. */
export function WalkAroundVideoSection({ rule, unit, maxSec, recordedBy, draft, onChange, onProcessing }: { onProcessing: (delta: number) => void; rule: VideoRule; unit: string; maxSec: number; recordedBy: string; draft: VideoDraft | null; onChange: (d: VideoDraft | null) => void }) {
  const [recording, setRecording] = useState(false);
  const [working, setWorking] = useState(false);
  const [sizeWarn, setSizeWarn] = useState("");
  const [canRecord, setCanRecord] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection must run in the browser only
    setCanRecord(canRecordInBrowser());
  }, []);
  if (rule === "off") return null;

  const fromFile = async (f: File) => {
    setRecording(false);
    if (!f.type.startsWith("video/")) return toast("That file is not a video", "error");
    onProcessing(1);
    setWorking(true);
    try {
      setSizeWarn(f.size > UPLOAD_WARN_BYTES ? `This video is ${formatBytes(f.size)}. Large files can fill up this device and are slow to upload.` : "");
      const [geo, d] = await Promise.all([getPosition(3000), makeDraft(f, "uploaded", recordedBy, { recordedAt: f.lastModified ? new Date(f.lastModified).toISOString() : undefined })]);
      d.meta.geo = geo;
      onChange(d);
    } catch {
      toast("Could not read that video", "error");
    } finally {
      onProcessing(-1);
      setWorking(false);
    }
  };
  const label = "flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-navy text-base font-semibold text-white sm:w-auto sm:px-6";

  return (
    <div className="rounded-lg border p-4" data-testid="walkaround-section">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Video size={16} /> Walk-around video
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${rule === "required" ? "bg-danger-soft text-danger-ink" : "bg-panel text-muted"}`}>{rule === "required" ? "Required" : "Optional"}</span>
      </p>
      <p className="mt-1 text-xs text-muted">Walk slowly around the whole trailer and keep it in the frame. Up to {formatDuration(maxSec)}.</p>

      {draft ? (
        <div className="mt-3">
          <WalkAroundPlayer blob={draft.blob} meta={draft.meta} className="max-w-md" />
          {draft.meta.geo && <p className="mt-1 text-xs text-muted">GPS {draft.meta.geo.lat.toFixed(4)}, {draft.meta.geo.lng.toFixed(4)} · by {draft.meta.recordedBy}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
            {canRecord ? (
              <button onClick={() => setRecording(true)} className="flex h-12 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold"><RotateCcw size={16} /> Retake</button>
            ) : (
              <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold">
                <RotateCcw size={16} /> Retake
                <input type="file" accept="video/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile(f); }} />
              </label>
            )}
            <button onClick={() => { onChange(null); setSizeWarn(""); }} className="flex h-12 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold text-danger-ink"><Trash2 size={16} /> Remove</button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          {canRecord ? (
            <button onClick={() => setRecording(true)} data-testid="record-video" className={label}><span className="h-3 w-3 rounded-full bg-red-500" /> Record</button>
          ) : (
            <label className={label}>
              <Video size={18} /> {working ? "Reading video…" : "Record video"}
              <input type="file" accept="video/*" capture="environment" data-testid="video-input" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile(f); }} />
            </label>
          )}
          {canRecord && (
            <label className="mt-2 inline-flex cursor-pointer items-center gap-1 text-xs text-link underline">
              <Upload size={13} /> or upload an existing video
              <input type="file" accept="video/*" data-testid="video-input" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile(f); }} />
            </label>
          )}
        </div>
      )}
      {sizeWarn && <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn-ink"><CircleAlert size={14} className="mt-0.5 shrink-0" />{sizeWarn}</p>}

      {recording && (
        <Recorder
          unit={unit}
          maxSec={maxSec}
          recordedBy={recordedBy}
          onClose={() => setRecording(false)}
          onFallbackFile={(f) => void fromFile(f)}
          onDone={(d) => {
            setSizeWarn("");
            setRecording(false);
            onChange(d);
          }}
        />
      )}
    </div>
  );
}
