import { groupPhotos } from "./compare";
import { getVideoBlob } from "./media";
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

/** Bundles the photos, tire gauge photos and videos of a handoff into one ZIP and downloads it. Returns the file count. */
export async function downloadMediaZip(h: Handoff): Promise<number> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  let n = 0;
  const safe = (s: string) => s.replace(/[^\w-]+/g, "_");
  for (const [angle, srcs] of Object.entries(groupPhotos(h.photos))) {
    srcs.forEach((src, i) => {
      const p = parseDataUrl(src);
      if (p) { zip.file(`photos/${safe(angle)}-${i + 1}.${p.ext}`, p.bytes); n++; }
    });
  }
  for (const t of h.tires ?? []) {
    const p = t.gauge ? parseDataUrl(t.gauge) : null;
    if (p) { zip.file(`tire-gauges/${t.position}-${t.tread}of32.${p.ext}`, p.bytes); n++; }
  }
  for (const [i, v] of (h.videos ?? []).entries()) {
    const blob = await getVideoBlob(v).catch(() => null);
    if (blob) { zip.file(`videos/video-${i + 1}.${blob.type.includes("quicktime") ? "mov" : "mp4"}`, blob); n++; }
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
