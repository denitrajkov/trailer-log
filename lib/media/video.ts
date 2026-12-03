/**
 * Walk-around video helpers (browser only): capability checks, formatting, metadata and frame extraction.
 * Kept free of React and of any storage code so a future "360 spin" feature can reuse it as-is.
 */

export const VIDEO_BITRATE = 1_500_000; // ~1.5 Mbps -> about 11 MB per minute
export const VIDEO_MAX_WIDTH = 1280;
export const VIDEO_MAX_HEIGHT = 720;
export const UPLOAD_WARN_BYTES = 50 * 1024 * 1024;

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** True when the device can capture a camera stream and encode it in the page. */
export function canRecordInBrowser(): boolean {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** First container/codec the browser can encode (WebM on Chrome/Firefox, MP4 on Safari). */
export function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4;codecs=avc1", "video/mp4"];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

export function openRearCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: "environment", width: { ideal: VIDEO_MAX_WIDTH, max: VIDEO_MAX_WIDTH }, height: { ideal: VIDEO_MAX_HEIGHT, max: VIDEO_MAX_HEIGHT } },
  });
}

/** Loads a blob into a detached <video>. MediaRecorder WebM files report an infinite duration until seeked to the end. */
function loadVideo(blob: Blob, knownDurationSec?: number): Promise<{ video: HTMLVideoElement; url: string; duration: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const fail = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the video"));
    };
    video.onerror = fail;
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) return resolve({ video, url, duration: video.duration });
      video.onseeked = () => {
        video.onseeked = null;
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : (knownDurationSec ?? 0);
        video.currentTime = 0;
        resolve({ video, url, duration });
      };
      video.currentTime = 1e101;
    };
    video.src = url;
  });
}
function seekTo(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      video.removeEventListener("seeked", done);
      resolve();
    };
    video.addEventListener("seeked", done);
    video.currentTime = t;
    setTimeout(done, 3000); // never hang on a codec that does not fire "seeked"
  });
}

/** Duration in seconds of a video file (0 when it cannot be read). */
export async function readDuration(blob: Blob, knownDurationSec?: number): Promise<number> {
  try {
    const { url, duration } = await loadVideo(blob, knownDurationSec);
    URL.revokeObjectURL(url);
    return duration;
  } catch {
    return knownDurationSec ?? 0;
  }
}

type FrameOpts = { maxWidth?: number; quality?: number; durationSec?: number; onProgress?: (done: number, total: number) => void };

/** Draws the frame at each time (seconds, computed from the duration) of a hidden <video> onto a <canvas>. */
async function sampleFrames<T>(blob: Blob, times: (duration: number) => number[], opts: FrameOpts, out: (canvas: HTMLCanvasElement) => Promise<T>): Promise<T[]> {
  const { maxWidth = 640 } = opts;
  const { video, url, duration } = await loadVideo(blob, opts.durationSec);
  try {
    const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((video.videoWidth || maxWidth) * scale));
    canvas.height = Math.max(1, Math.round((video.videoHeight || (maxWidth * 9) / 16) * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    const ts = times(duration);
    const frames: T[] = [];
    for (const [i, t] of ts.entries()) {
      await seekTo(video, t);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(await out(canvas));
      opts.onProgress?.(i + 1, ts.length);
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `count` frames as JPEG data URLs, each taken in the middle of one of `count` equal slices of the video. */
export function extractFrames(blob: Blob, count: number, opts: FrameOpts = {}): Promise<string[]> {
  const q = opts.quality ?? 0.7;
  return sampleFrames(blob, (d) => Array.from({ length: count }, (_, i) => (d > 0 ? (d * (i + 0.5)) / count : 0)), opts, async (c) => c.toDataURL("image/jpeg", q));
}

export const SPIN_FRAMES = 24;
/**
 * Frames for the 360 spin view: `count` JPEG blobs evenly spaced from `from` to `to` (fractions of the video;
 * the default skips the first and last 5%, where the camera is being started or stopped).
 */
export function extractSpinFrames(blob: Blob, opts: FrameOpts & { count?: number; from?: number; to?: number } = {}): Promise<Blob[]> {
  const { count = SPIN_FRAMES, from = 0.05, to = 0.95, quality = 0.75, maxWidth = 1280 } = opts;
  return sampleFrames(
    blob,
    (d) => Array.from({ length: count }, (_, i) => (d > 0 ? d * (from + ((to - from) * i) / Math.max(1, count - 1)) : 0)),
    { ...opts, maxWidth },
    (c) => new Promise<Blob>((resolve, reject) => c.toBlob((x) => (x ? resolve(x) : reject(new Error("encode failed"))), "image/jpeg", quality)),
  );
}

/** One small JPEG used as a poster / PDF thumbnail ("" when no frame can be drawn). */
export async function posterFrame(blob: Blob, durationSec?: number): Promise<string> {
  try {
    return (await extractFrames(blob, 1, { maxWidth: 480, quality: 0.6, durationSec }))[0] ?? "";
  } catch {
    return "";
  }
}
