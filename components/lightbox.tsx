"use client";
import { useEffect } from "react";
import { X } from "lucide-react";

/** Full-screen photo viewer. Close with the button, a click on the backdrop, or Esc. */
export function Lightbox({ src, label, onClose }: { src: string | null; label?: string; onClose: () => void }) {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose]);
  if (!src) return null;
  return (
    <div role="dialog" aria-label={label ?? "Photo"} onClick={onClose} className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 print:hidden">
      <button aria-label="Close photo" onClick={onClose} className="absolute right-4 top-4 rounded-full bg-white/90 p-2">
        <X size={20} />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={label ?? "Photo"} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] max-w-full rounded-lg object-contain" />
      {label && <p className="absolute bottom-4 rounded bg-white/90 px-3 py-1 text-sm">{label}</p>}
    </div>
  );
}
