import { groupPhotos } from "./compare";
import { videoStore } from "./data/videos";
import type { Handoff } from "./data/types";

function parseDataUrl(src: string): { bytes: string | Uint8Array; ext: string } | null {
  const m = src.match(/^data:([^;,]+)([^,]*),([\s\S]*)$/);
  if (!m) return null;
  const mime = m[1], isB64 = m[2].includes("base64");
  const ext = mime.includes("svg") ? "svg" : mime.includes("png") ? "png" : "jpg";
  if (isB64) {
    const bin = atob(m[3]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return { bytes: arr, ext };
  }
  return { bytes: decodeURIComponent(m[3]), ext };
}

/** A photo as bytes: a data: URL is decoded, a file under /images is fetched. */
async function loadImage(src: string) {
  if (!src.startsWith("/")) return parseDataUrl(src);
  try {
    const r = await fetch(src);
    return r.ok ? { bytes: new Uint8Array(await r.arrayBuffer()), ext: src.split(".").pop() ?? "jpg" } : null;
  } catch {
    return null;
  }
}

/** Bundles the photos, tire gauge photos and videos of a handoff into one ZIP and downloads it. Returns the file count. */
export async function downloadMediaZip(h: Handoff): Promise<number> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  let n = 0;
  const safe = (s: string) => s.replace(/[^\w-]+/g, "_");
  for (const [angle, srcs] of Object.entries(groupPhotos(h.photos))) {
    for (const [i, src] of srcs.entries()) {
      const p = await loadImage(src);
      if (p) { zip.file(`photos/${safe(angle)}-${i + 1}.${p.ext}`, p.bytes); n++; }
    }
  }
  for (const t of h.tires ?? []) {
    const p = t.gauge ? await loadImage(t.gauge) : null;
    if (p) { zip.file(`tire-gauges/${t.position}-${t.tread}of32.${p.ext}`, p.bytes); n++; }
  }
  for (const b of h.brakes ?? []) {
    const p = b.photo ? await loadImage(b.photo) : null;
    if (p) { zip.file(`brakes/${b.position}-${b.lining}of8.${p.ext}`, p.bytes); n++; }
  }
  if (h.video) {
    const blob = await videoStore.get(h.id);
    if (blob) { zip.file(`videos/walk-around.${blob.type.includes("mp4") ? "mp4" : blob.type.includes("quicktime") ? "mov" : "webm"}`, blob); n++; }
  }
  if (!n) return 0;
  const url = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${h.id}-media.zip`;
  a.click();
  URL.revokeObjectURL(url);
  return n;
}
