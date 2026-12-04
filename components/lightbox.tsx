"use client";
import { useEffect } from "react";
import { X } from "lucide-react";
import { Photo } from "@/components/photo";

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
      <div onClick={(e) => e.stopPropagation()}>
        <Photo src={src} alt={label ?? "Photo"} width={1600} height={1200} sizes="100vw" priority className="h-auto max-h-[90vh] w-auto max-w-full rounded-lg object-contain" />
      </div>
      {label && <p className="absolute bottom-4 rounded bg-white/90 px-3 py-1 text-sm">{label}</p>}
    </div>
  );
}
