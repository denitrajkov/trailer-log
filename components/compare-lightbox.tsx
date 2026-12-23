"use client";
import { useEffect } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Photo } from "@/components/photo";

export type ComparePair = { angle: string; before?: string; after?: string };

/**
 * Full-screen check-out vs check-in viewer: the same angle side by side (stacked on a phone held upright).
 * Arrows / ← → move to the next angle; Esc or a click on the backdrop closes it.
 */
export function CompareLightbox({ pairs, index, onIndex, onClose }: { pairs: ComparePair[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  const open = index !== null && !!pairs[index];
  const move = (step: number) => index !== null && onIndex((index + step + pairs.length) % pairs.length);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowRight") move(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!open) return null;
  const p = pairs[index];
  const side = (src: string | undefined, label: string) => (
    <figure className="flex min-h-0 min-w-0 flex-1 flex-col items-center">
      <figcaption className="mb-2 rounded bg-white/90 px-3 py-1 text-sm font-semibold text-black">{label}</figcaption>
      {src ? (
        <Photo src={src} alt={`${p.angle} · ${label}`} width={1600} height={1200} sizes="50vw" priority className="h-auto max-h-[38vh] w-auto max-w-full rounded-lg object-contain sm:max-h-[78vh]" />
      ) : (
        <div className="grid aspect-[4/3] w-full max-w-md place-items-center rounded-lg border border-dashed border-white/50 text-sm text-white/80">No {label.toLowerCase()} photo</div>
      )}
    </figure>
  );
  return (
    <div role="dialog" aria-label={`${p.angle}: check-out vs check-in`} onClick={onClose} className="fixed inset-0 z-[90] flex flex-col bg-black/85 p-4 print:hidden">
      <div className="flex items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
        <p aria-live="polite" className="rounded bg-white/90 px-3 py-1 text-sm text-black">
          {pairs.length > 1 && <span className="mr-2 font-semibold">{index + 1} / {pairs.length}</span>}
          {p.angle}
        </p>
        <button aria-label="Close comparison" onClick={onClose} className="rounded-full bg-white/90 p-2 text-black">
          <X size={20} />
        </button>
      </div>
      <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center gap-4 sm:flex-row" onClick={(e) => e.stopPropagation()}>
        {side(p.before, "Check-out")}
        {side(p.after, "Check-in")}
      </div>
      {pairs.length > 1 && (
        <div className="mt-3 flex justify-center gap-4 text-black" onClick={(e) => e.stopPropagation()}>
          <button aria-label="Previous angle" className="rounded-full bg-white/90 p-3" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="Next angle" className="rounded-full bg-white/90 p-3" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
