import { videoStore } from "@/lib/data/videos";
import { extractSpinFrames } from "./video";

/** Extracts the 360 spin frames of a saved handoff video and stores them next to it. Returns the frame count. */
export async function createSpinView(handoffId: string, video: Blob, opts: { durationSec?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<number> {
  const frames = await extractSpinFrames(video, opts);
  if (frames.length < 2) throw new Error("Could not read frames from this video");
  await videoStore.putFrames(handoffId, frames);
  return frames.length;
}
