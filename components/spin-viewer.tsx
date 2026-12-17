"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Pause, Maximize2, ZoomIn, RotateCw } from "lucide-react";
import { videoStore } from "@/lib/data/videos";

/** Loads the stored spin frames of a handoff as object URLs (null while loading, [] when there are none). */
export function useSpinFrames(handoffId: string | undefined, enabled = true): string[] | null {
  const [urls, setUrls] = useState<string[] | null>(null);
  useEffect(() => {
    if (!enabled || !handoffId) return;
    let alive = true;
    let made: string[] = [];
    videoStore.getFrames(handoffId).then((blobs) => {
      if (!alive) return;
      made = (blobs ?? []).map((b) => URL.createObjectURL(b));
      setUrls(made);
    });
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
      setUrls(null);
    };
  }, [handoffId, enabled]);
  return urls;
}

const wrap = (p: number) => ((p % 1) + 1) % 1;
const ZOOMS = [1, 2, 3];

/**
 * 360° viewer. `pos` (0..1, looping) can be controlled by the parent so two viewers rotate together:
 * every change the user makes is reported through `onPos`.
 */
export function SpinViewer({ frames, label, pos: posProp, onPos, autoPlay = false }: { frames: string[]; label: string; pos?: number; onPos?: (p: number) => void; autoPlay?: boolean }) {
  const n = frames.length;
  const [own, setOwn] = useState(0);
  const pos = posProp ?? own;
  const posRef = useRef(pos);
  useEffect(() => {
    posRef.current = pos;
  });
  const setPos = useCallback((p: number) => {
    const v = wrap(p);
    posRef.current = v;
    setOwn(v);
    onPos?.(v);
  }, [onPos]);

  const box = useRef<HTMLDivElement>(null);
  const [used, setUsed] = useState(false);
  const [playing, setPlaying] = useState(autoPlay);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scaleF, setScaleF] = useState(1); // pinch / wheel factor, 1..4
  const scale = Math.max(ZOOMS[zoomIdx], scaleF);
  const [dragging, setDragging] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const touch = () => {
    setUsed(true);
    setPlaying(false);
  };

  // pointer tracking (mouse + touch + pen): one pointer rotates (or pans when zoomed), two pointers pinch
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef({ x: 0, t: 0, v: 0 }); // v: rotation speed in turns per ms
  const pinch = useRef(0);
  const raf = useRef(0);
  const stopInertia = () => cancelAnimationFrame(raf.current);

  const onDown = (e: React.PointerEvent) => {
    stopInertia();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    last.current = { x: e.clientX, t: performance.now(), v: 0 };
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
    setDragging(true);
    touch();
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const w = box.current?.clientWidth || 300;
    if (pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) setScaleF((s) => Math.min(4, Math.max(1, s * (d / pinch.current))));
      pinch.current = d;
      return;
    }
    const dx = e.clientX - prev.x;
    if (scale > 1) {
      const lim = (w * (scale - 1)) / 2;
      setPan((p) => ({ x: Math.max(-lim, Math.min(lim, p.x + dx)), y: Math.max(-lim, Math.min(lim, p.y + (e.clientY - prev.y))) }));
      return;
    }
    // dragging across the full width = one full turn
    const dTurn = -dx / w;
    setPos(posRef.current + dTurn);
    const now = performance.now();
    const dt = Math.max(1, now - last.current.t);
    last.current = { x: e.clientX, t: now, v: 0.8 * last.current.v + 0.2 * (dTurn / dt) };
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size > 0) return;
    setDragging(false);
    pinch.current = 0;
    if (scale > 1 || performance.now() - last.current.t > 80) return; // held still before release: no fling
    let v = last.current.v * 16; // turns per frame at ~60fps
    const step = () => {
      v *= 0.95;
      if (Math.abs(v) < 0.00005) return;
      setPos(posRef.current + v);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  // wheel zoom (desktop). A non-passive listener is needed to stop the page from scrolling.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      setUsed(true);
      setScaleF((s) => {
        const next = Math.min(4, Math.max(1, s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        if (next === 1) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  // auto-rotate: one turn in about 12 seconds
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    let t0 = performance.now();
    const tick = (t: number) => {
      setPos(posRef.current + (t - t0) / 12000);
      t0 = t;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, setPos]);
  useEffect(() => stopInertia, []);

  const idx = Math.round(pos * n) % n;
  const cycleZoom = () => {
    setUsed(true);
    setScaleF(1);
    setPan({ x: 0, y: 0 });
    setZoomIdx((z) => (z + 1) % ZOOMS.length);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      stopInertia();
      touch();
      setPos(posRef.current + (e.key === "ArrowRight" ? 1 : -1) / n);
    } else if (e.key === " ") {
      e.preventDefault();
      setUsed(true);
      setPlaying((p) => !p);
    }
  };
  const fullscreen = () => {
    const el = box.current?.parentElement;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el?.requestFullscreen?.().catch(() => {});
  };
  const btn = "grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white hover:bg-black/70";

  return (
    <div data-testid="spin-viewer" data-frame={idx} className="overflow-hidden rounded-lg bg-black [&:fullscreen]:flex [&:fullscreen]:flex-col [&:fullscreen]:justify-center">
      <div
        ref={box}
        role="group"
        aria-label={`${label} 360 degree view, frame ${idx + 1} of ${n}. Use the arrow keys to rotate.`}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{ touchAction: "none" }}
        className={`relative aspect-video w-full select-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-accent ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <div className="absolute inset-0" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, willChange: "transform" }}>
          {/* every frame stays mounted so swapping is just a visibility flip: no loading flicker while dragging */}
          {frames.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" draggable={false} onLoad={i === 0 ? () => setLoaded(true) : undefined} className="pointer-events-none absolute inset-0 h-full w-full object-contain" style={{ visibility: i === idx ? "visible" : "hidden" }} />
          ))}
        </div>
        {!loaded && <p className="absolute inset-0 grid place-items-center text-xs text-white/70">Loading 360° view…</p>}
        <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white"><RotateCw size={12} /> 360°</span>
        {!used && loaded && pos === 0 && <span data-testid="spin-hint" className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white">Drag to rotate</span>}
        <div className="absolute right-2 top-2 flex gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" aria-label={playing ? "Pause auto-rotate" : "Play auto-rotate"} onClick={() => { setUsed(true); setPlaying((p) => !p); }} className={btn}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>
          <button type="button" aria-label={`Zoom (now ${scale.toFixed(0)}x)`} onClick={cycleZoom} className={btn}><ZoomIn size={16} /></button>
          <button type="button" aria-label="Fullscreen" onClick={fullscreen} className={btn}><Maximize2 size={16} /></button>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={n - 1}
        value={idx}
        aria-label={`${label} position`}
        onChange={(e) => { stopInertia(); touch(); setPos(Number(e.target.value) / n); }}
        className="block h-7 w-full cursor-pointer accent-[#f59e0b]"
      />
    </div>
  );
}

/** Spin viewer of one handoff: loads its stored frames; renders nothing while loading and a note when none exist. */
export function HandoffSpin({ handoffId, label, pos, onPos }: { handoffId: string; label: string; pos?: number; onPos?: (p: number) => void }) {
  const frames = useSpinFrames(handoffId);
  if (!frames) return <div className="grid aspect-video place-items-center rounded-lg border bg-panel text-xs text-muted">Loading 360° view…</div>;
  if (frames.length < 2) return <div className="grid aspect-video place-items-center rounded-lg border bg-panel px-3 text-center text-xs text-muted">360° view is not available on this device</div>;
  return (
    <figure>
      <SpinViewer frames={frames} label={label} pos={pos} onPos={onPos} />
      <figcaption className="mt-1 text-xs font-semibold text-navy">{label}</figcaption>
    </figure>
  );
}
