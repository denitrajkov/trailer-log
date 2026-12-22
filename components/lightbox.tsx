"use client";
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Photo } from "@/components/photo";

/** Full-screen photo viewer. Close with the button, a click on the backdrop, or Esc. */
export function Lightbox({ src, label, onClose, navigation }: {
  src: string | null;
  label?: string;
  onClose: () => void;
  navigation?: { index: number; count: number; move: (step: number) => void };
}) {
  const start = useRef<React.Touch | null>(null);
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") navigation?.move(-1);
      if (e.key === "ArrowRight") navigation?.move(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose, navigation]);
  if (!src) return null;
  return (
    <div role="dialog" aria-label={label ?? "Photo"} onClick={onClose} className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 print:hidden">
      <button aria-label="Close photo" className="absolute right-4 top-4 z-10 rounded-full bg-white/90 p-2 text-black">
        <X size={20} />
      </button>
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => { start.current = e.touches.length === 1 ? e.touches[0] : null; }}
        onTouchEnd={(e) => {
          const origin = start.current;
          start.current = null;
          if (!origin || !navigation) return;
          const end = e.changedTouches[0];
          const dx = end.clientX - origin.clientX;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(end.clientY - origin.clientY)) {
            navigation.move(dx < 0 ? 1 : -1);
          }
        }}
      >
        <Photo src={src} alt={label ?? "Photo"} width={1600} height={1200} sizes="100vw" priority className="h-auto max-h-[90vh] w-auto max-w-full rounded-lg object-contain" />
      </div>
      {navigation && (
        <div className="pointer-events-none absolute inset-x-2 top-1/2 flex -translate-y-1/2 justify-between text-black sm:inset-x-6" onClick={(e) => e.stopPropagation()}>
          <button aria-label="Previous photo" className="pointer-events-auto rounded-full bg-white/90 p-3" onClick={() => navigation.move(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="Next photo" className="pointer-events-auto rounded-full bg-white/90 p-3" onClick={() => navigation.move(1)}>
            <ChevronRight />
          </button>
        </div>
      )}
      {(label || navigation) && (
        <p aria-live="polite" className="absolute bottom-4 rounded bg-white/90 px-3 py-1 text-sm text-black">
          {navigation && <span className="mr-2 font-semibold">{navigation.index + 1} / {navigation.count}</span>}
          {label}
        </p>
      )}
    </div>
  );
}
