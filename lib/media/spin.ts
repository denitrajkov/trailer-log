import { videoStore } from "@/lib/data/videos";
import { extractSpinFrames } from "./video";

// A retry of the same draft should reuse the decoded frames. Release with the blob.
const prepared = new WeakMap<Blob, Promise<Blob[]>>();

/** Extracts the 360 spin frames of a saved handoff video and stores them next to it. Returns the frame count. */
export async function createSpinView(handoffId: string, video: Blob, opts: { durationSec?: number; onProgress?: (done: number, total: number) => void } = {}): Promise<number> {
  let job = prepared.get(video);
  if (!job) {
    job = extractSpinFrames(video, opts).then(frames => {
      if (frames.length < 2) throw new Error("Could not read frames from this video");
      return frames;
    }).catch(error => { prepared.delete(video); throw error; });
    prepared.set(video, job);
  }
  const frames = await job;
  await videoStore.putFrames(handoffId, frames);
  return frames.length;
}
