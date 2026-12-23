import type { Customer, Handoff, Trailer } from "./data/types";
import type { DemoSettings } from "./data/defaults";
import { groupPhotos } from "./compare";

import { videoStore } from "./data/videos";

type PdfOpts = { handoff: Handoff; trailer?: Trailer; driverName: string; settings: DemoSettings; previous?: Handoff };

/** react-pdf only draws PNG/JPEG: the demo seed uses SVG placeholders, so convert anything else on a canvas. */
async function rasterize(src: string | undefined, fallbackW = 480, fallbackH = 320): Promise<string | undefined> {
  if (!src) return undefined;
  if (/^data:image\/(png|jpe?g);/i.test(src)) return src;
  try {
    const img = new window.Image();
    img.src = src;
    await img.decode();
    const w = img.naturalWidth || fallbackW;
    const h = img.naturalHeight || fallbackH;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } catch {
    return undefined;
  }
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fmtTz = (settings: DemoSettings) => (iso: string) => {
  try {
    return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: settings.timeZone });
  } catch {
    return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  }
};

/** Builds the report (Check-out or Check-in, with the comparison) as a PDF Blob. */
export async function buildHandoffPdf({ handoff: h, trailer, driverName, settings, previous }: PdfOpts): Promise<Blob> {
  const [{ pdf }, { ReportDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./pdf-doc")]);
  const tz = fmtTz(settings);
  const when = tz(h.date);

  const photos: { src: string; caption: string; damage?: boolean }[] = [];
  const groups = groupPhotos(h.photos);

  // Check-in: every walk-around angle as a check-out | check-in pair (those photos then leave the plain grid)
  const comparePhotos: { angle: string; before?: string; after?: string }[] = [];
  const paired = new Set<string>();
  if (h.type === "Check-in" && previous) {
    const before = groupPhotos(previous.photos);
    const angles = Array.from(new Set([...Object.keys(before), ...Object.keys(groups)])).filter((a) => !a.startsWith("Issue: "));
    for (const a of angles) {
      const n = Math.max(before[a]?.length ?? 0, groups[a]?.length ?? 0);
      for (let k = 0; k < n; k++) {
        const [b, f] = await Promise.all([rasterize(before[a]?.[k]), rasterize(groups[a]?.[k])]);
        if (b || f) comparePhotos.push({ angle: n > 1 ? `${a} ${k + 1} of ${n}` : a, before: b, after: f });
      }
      paired.add(a);
    }
    // tread-gauge and brake proof photos, same position at check-out and check-in
    for (const t of h.tires ?? []) {
      const o = previous.tires?.find((x) => x.position === t.position);
      if (!o?.gauge && !t.gauge) continue;
      const [b, f] = await Promise.all([rasterize(o?.gauge), rasterize(t.gauge)]);
      if (b || f) comparePhotos.push({ angle: `Tire ${t.position} tread gauge · ${o ? `${o.tread}/32` : "-"} -> ${t.tread}/32`, before: b, after: f });
    }
    for (const br of h.brakes ?? []) {
      const o = previous.brakes?.find((x) => x.position === br.position);
      if (!o?.photo && !br.photo) continue;
      const [b, f] = await Promise.all([rasterize(o?.photo), rasterize(br.photo)]);
      if (b || f) comparePhotos.push({ angle: `Brake ${br.position} · ${o ? `${o.lining}/8` : "-"} -> ${br.lining}/8`, before: b, after: f });
    }
  }

  for (const [angle, list] of Object.entries(groups)) {
    if (paired.has(angle)) continue;
    for (const raw of list) {
      const src = await rasterize(raw);
      if (!src) continue;
      const issue = angle.startsWith("Issue: ");
      photos.push({ src, damage: issue, caption: issue ? `DAMAGE - ${angle.slice(7)} · ${when}` : `${angle} · ${when}` });
    }
  }
  for (const tire of h.tires ?? []) {
    if (comparePhotos.some((p) => p.angle.startsWith(`Tire ${tire.position} `))) continue;
    const src = await rasterize(tire.gauge);
    if (src) photos.push({ src, caption: `${tire.position} tread gauge · ${when}` });
  }

  // walk-around snapshots: 4 of the stored 360 frames (start, 25%, 50%, 75%)
  const videoFrames: string[] = [];
  if (h.video?.spinFrames) {
    const frames = (await videoStore.getFrames(h.id)) ?? [];
    for (const i of [0, 0.25, 0.5, 0.75]) {
      const f = frames[Math.floor(i * frames.length)];
      if (f) videoFrames.push(await blobToDataUrl(f));
    }
  }

  const blob = await pdf(
    <ReportDocument
      d={{ handoff: h, trailer, driverName, settings, previous, photos, comparePhotos, videoPoster: await rasterize(h.video?.poster), videoFrames, signature: await rasterize(h.signature), staffSignature: await rasterize(h.staffSignature), tz }}
    />,
  ).toBlob();
  return blob;
}

/** Inspection report for a check-out or check-in (check-ins include the comparison and charges summary). */
export async function downloadHandoffPdf(opts: PdfOpts) {
  const blob = await buildHandoffPdf(opts);
  save(blob, `${opts.handoff.type}-${opts.trailer?.unit ?? "trailer"}-${opts.handoff.id}.pdf`);
}

export async function buildInvoicePdf(opts: { handoff: Handoff; trailer?: Trailer; customer?: Customer; settings: DemoSettings; checkout?: Handoff }): Promise<Blob> {
  const [{ pdf }, { InvoiceDocument }] = await Promise.all([import("@react-pdf/renderer"), import("./pdf-doc")]);
  return pdf(<InvoiceDocument d={opts} />).toBlob();
}

/** Rental invoice for a returned rental (the check-in carries the charges). */
export async function downloadInvoicePdf(opts: { handoff: Handoff; trailer?: Trailer; customer?: Customer; settings: DemoSettings; checkout?: Handoff }) {
  save(await buildInvoicePdf(opts), `Invoice-${opts.trailer?.unit ?? "trailer"}-${opts.handoff.id}.pdf`);
}
