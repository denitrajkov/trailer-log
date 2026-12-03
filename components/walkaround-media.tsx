"use client";
import { useState } from "react";
import { Video, RotateCw } from "lucide-react";
import type { Handoff } from "@/lib/data/types";
import { write, data } from "@/lib/data/storage";
import { videoStore } from "@/lib/data/videos";
import { createSpinView } from "@/lib/media/spin";
import { WalkAroundPlayer } from "@/components/walkaround-video";
import { HandoffSpin } from "@/components/spin-viewer";

export type MediaTab = "video" | "spin";

export function MediaTabs({ tab, onTab }: { tab: MediaTab; onTab: (t: MediaTab) => void }) {
  const cls = (on: boolean) => `flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${on ? "bg-navy text-white" : "border text-secondary"}`;
  return (
    <div role="tablist" aria-label="Walk-around view" className="mt-3 flex gap-2">
      <button role="tab" aria-selected={tab === "video"} onClick={() => onTab("video")} className={cls(tab === "video")}><Video size={14} /> Video</button>
      <button role="tab" aria-selected={tab === "spin"} onClick={() => onTab("spin")} className={cls(tab === "spin")}><RotateCw size={14} /> 360° view</button>
    </div>
  );
}

/** Media section body for one handoff: the Video tab and the 360° view tab (hidden when there is no video). */
export function HandoffWalkAround({ handoff, onUpdate }: { handoff: Handoff; onUpdate: (h: Handoff) => void }) {
  const [tab, setTab] = useState<MediaTab>("video");
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [failed, setFailed] = useState(false);
  const v = handoff.video;
  if (!v) return <p className="mt-3 text-sm text-muted">No walk-around video recorded.</p>;

  // handoffs saved before the 360 view existed: build the frames from the stored video on demand
  const create = async () => {
    setFailed(false);
    setProgress([0, 24]);
    try {
      const blob = await videoStore.get(handoff.id);
      if (!blob) throw new Error("no video");
      const n = await createSpinView(handoff.id, blob, { durationSec: v.durationSec, onProgress: (d, t) => setProgress([d, t]) });
      const next = { ...handoff, video: { ...v, spinFrames: n } };
      write("handoffs", data.handoffs().map((h) => (h.id === next.id ? next : h)));
      onUpdate(next);
    } catch {
      setFailed(true);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="max-w-xl">
      <MediaTabs tab={tab} onTab={setTab} />
      <div className="mt-3">
        {tab === "video" ? (
          <>
            <WalkAroundPlayer handoffId={handoff.id} meta={v} />
            <p className="mt-1 text-xs text-muted">
              {v.source === "uploaded" ? "Uploaded" : "Recorded"} by {v.recordedBy}
              {v.geo ? ` · GPS ${v.geo.lat.toFixed(4)}, ${v.geo.lng.toFixed(4)}` : ""}
            </p>
          </>
        ) : v.spinFrames ? (
          <HandoffSpin handoffId={handoff.id} label="360° view" />
        ) : (
          <div className="grid aspect-video place-items-center rounded-lg border bg-panel p-4 text-center">
            {progress ? (
              <p role="status" className="text-sm font-semibold text-navy">Creating 360 view… {progress[0]}/{progress[1]}</p>
            ) : (
              <div>
                <p className="text-sm text-muted">{failed ? "Could not create the 360° view from this video." : "No 360° view has been created for this video yet."}</p>
                <button onClick={create} className="mt-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white">Create 360° view</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
