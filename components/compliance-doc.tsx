"use client";
import { useState } from "react";
import { FileText } from "lucide-react";
import type { ComplianceDoc } from "@/lib/data/types";
import { compressImage } from "@/lib/image";
import { toast } from "@/lib/data/actions";

const MAX_PDF = 1_200_000; // bytes: demo data lives in localStorage

/** Reads a photo (compressed) or a PDF into a ComplianceDoc. */
export function readDoc(f: File): Promise<ComplianceDoc> {
  if (f.type === "application/pdf") {
    if (f.size > MAX_PDF) return Promise.reject(new Error("That PDF is too large (max 1.2 MB). Use a photo or a smaller PDF."));
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error("Could not read that file"));
      r.onload = () => resolve({ src: String(r.result), name: f.name, type: f.type });
      r.readAsDataURL(f);
    });
  }
  return compressImage(f, 1200, 0.6).then((src) => ({ src, name: f.name, type: "image/jpeg" }));
}

/** Opens the document in a new tab (a blob URL, so PDFs and photos both display). */
export function openDoc(doc: ComplianceDoc) {
  try {
    const [head, b64] = doc.src.split(",");
    const mime = /data:([^;]+)/.exec(head)?.[1] ?? doc.type;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    window.open(URL.createObjectURL(new Blob([bytes], { type: mime })), "_blank");
  } catch {
    toast("Could not open that document", "error");
  }
}

export function DocThumb({ doc, label, small = false }: { doc: ComplianceDoc; label: string; small?: boolean }) {
  const size = small ? "h-10 w-10" : "h-14 w-14";
  return doc.type === "application/pdf" ? (
    <span className={`grid ${size} shrink-0 place-items-center rounded-lg border bg-panel text-danger-ink`} aria-label={`${label} (PDF)`}>
      <FileText size={small ? 18 : 22} />
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={doc.src} alt={label} className={`${size} shrink-0 rounded-lg border object-cover`} />
  );
}

/** Thumbnail + View for a stored document (read-only). */
export function DocView({ doc, label, compact = false }: { doc?: ComplianceDoc; label: string; compact?: boolean }) {
  if (!doc) return <p className={compact ? "text-sm font-semibold text-muted" : "text-xs text-muted"}>{compact ? "None uploaded" : `No ${label.toLowerCase()} uploaded`}</p>;
  return (
    <div className="flex items-center gap-2">
      <DocThumb doc={doc} label={label} small={compact} />
      <div className="min-w-0 text-sm">
        {!compact && <p className="truncate text-xs text-muted">{doc.name}</p>}
        <button type="button" onClick={() => openDoc(doc)} className="font-semibold text-link underline">View</button>
      </div>
    </div>
  );
}

/** Upload control for the trailer form: thumbnail, View, Replace, Remove. */
export function DocField({ label, doc, onChange }: { label: string; doc?: ComplianceDoc; onChange: (d: ComplianceDoc | undefined) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setBusy(true);
    try {
      onChange(await readDoc(f));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not read that file", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-lg border p-3">
      <p className="text-sm font-medium">{label} <span className="font-normal text-muted">(photo or PDF, optional)</span></p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {doc && <DocThumb doc={doc} label={label} />}
        {doc && <span className="max-w-[10rem] truncate text-xs text-muted">{doc.name}</span>}
        {doc && <button type="button" onClick={() => openDoc(doc)} className="text-sm font-semibold text-link underline">View</button>}
        <label className="cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-semibold hover:bg-accent-soft">
          {busy ? "Reading…" : doc ? "Replace" : "Upload"}
          <input type="file" accept="image/*,application/pdf" aria-label={`${doc ? "Replace" : "Upload"} ${label}`} onChange={pick} className="hidden" />
        </label>
        {doc && <button type="button" onClick={() => onChange(undefined)} className="text-sm text-danger-ink underline">Remove</button>}
      </div>
    </div>
  );
}
