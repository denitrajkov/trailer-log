"use client";
import { Shell } from "@/components/shell";
import { useState } from "react";
import { data } from "@/lib/data/storage";
import type { Trailer } from "@/lib/data/types";
import { getSettings } from "@/lib/data/settings";
import { trailerQrValue } from "@/lib/data/qr";
import { audit } from "@/lib/data/actions";
import { QRCodeSVG } from "qrcode.react";
import { Printer, Search } from "lucide-react";

export default function QRPage() {
  const [trailers] = useState<Trailer[]>(() => data.trailers());
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [cols, setCols] = useState(3);
  const settings = getSettings();
  const filtered = trailers.filter((t) => `${t.unit} ${t.vin} ${t.plate}`.toLowerCase().includes(q.toLowerCase()));
  const chosen = trailers.filter((t) => selected.includes(t.id));
  const allFilteredSelected = filtered.length > 0 && filtered.every((t) => selected.includes(t.id));
  const print = () => {
    audit("QR labels printed", `${chosen.length} label${chosen.length === 1 ? "" : "s"}`);
    window.print();
  };
  return (
    <>
      <div className="print:hidden">
      <Shell>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Fleet assets</p>
            <h1 className="mt-1 text-[28px] font-bold text-navy">QR labels</h1>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-sm">
              Per row{" "}
              <select value={cols} onChange={(e) => setCols(Number(e.target.value))} className="h-10 rounded-lg border px-2">
                {[2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button onClick={print} disabled={!selected.length} className="flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
              <Printer size={16} />
              Print {selected.length || ""} label{selected.length === 1 ? "" : "s"}
            </button>
          </div>
        </div>
        <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_380px]">
          <div className="rounded-xl border bg-white">
            <div className="flex h-14 items-center gap-2 border-b px-4">
              <Search size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search trailers" className="w-full text-sm outline-none" />
              <button
                onClick={() => setSelected(allFilteredSelected ? selected.filter((id) => !filtered.some((t) => t.id === id)) : Array.from(new Set([...selected, ...filtered.map((t) => t.id)])))}
                className="whitespace-nowrap text-sm text-link underline"
              >
                {allFilteredSelected ? "Unselect" : "Select all"} ({filtered.length})
              </button>
            </div>
            <div className="max-h-[560px] overflow-y-auto">
              {filtered.map((t) => (
                <label key={t.id} className="flex cursor-pointer items-center gap-3 border-b px-4 py-3 last:border-0">
                  <input
                    type="checkbox"
                    checked={selected.includes(t.id)}
                    onChange={(e) => setSelected(e.target.checked ? [...selected, t.id] : selected.filter((id) => id !== t.id))}
                  />
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{t.unit}</p>
                    <p className="text-xs text-muted">
                      {t.make} · {t.plate}
                    </p>
                  </div>
                </label>
              ))}
              {!filtered.length && <p className="p-8 text-center text-sm text-muted">No trailers match</p>}
            </div>
          </div>
          <div className="rounded-xl border bg-white p-4">
            <p className="text-sm font-semibold">Preview</p>
            {chosen.length ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {chosen.slice(0, 4).map((t) => (
                  <div key={t.id} className="grid place-items-center rounded border p-3 text-center">
                    <QRCodeSVG title={`Trailer ${t.unit} QR code`} value={trailerQrValue(t.id)} size={80} />
                    <p className="mt-1 text-sm font-bold">{t.unit}</p>
                  </div>
                ))}
                {chosen.length > 4 && <p className="col-span-2 text-center text-xs text-muted">+ {chosen.length - 4} more in print</p>}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">Select trailers to preview their labels.</p>
            )}
          </div>
        </div>
      </Shell>
      </div>
      <div className="hidden gap-3 p-4 print:grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {chosen.map((t) => (
          <div key={t.id} className="grid break-inside-avoid place-items-center rounded border border-black p-3 text-center">
            <QRCodeSVG title={`Trailer ${t.unit} QR code`} value={trailerQrValue(t.id)} size={cols === 4 ? 100 : 140} />
            <p className="mt-1 text-lg font-bold">{t.unit}</p>
            <p className="text-[10px]">
              {t.plate} · {settings.companyName}
            </p>
          </div>
        ))}
      </div>
    </>
  );
}
