"use client";
import { useEffect, useState } from "react";
import { getVideoBlob } from "@/lib/media";

/** Plays a video stored in IndexedDB ("idb:<id>"). */
export function VideoPlayer({ srcRef, label }: { srcRef: string; label: string }) {
  const [state, setState] = useState<{ url: string | null; done: boolean }>({ url: null, done: false });
  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    getVideoBlob(srcRef)
      .then((b) => {
        if (!alive) return;
        url = b ? URL.createObjectURL(b) : null;
        setState({ url, done: true });
      })
      .catch(() => alive && setState({ url: null, done: true }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [srcRef]);
  if (!state.done) return <div className="grid h-40 place-items-center rounded-lg border bg-[#fafbfc] text-xs text-[#87949d]">Loading video…</div>;
  if (!state.url) return <div className="grid h-40 place-items-center rounded-lg border bg-[#fafbfc] text-xs text-[#87949d]">Video not available on this device</div>;
  return (
    <figure>
      <video src={state.url} controls className="h-48 w-full rounded-lg bg-black" />
      <figcaption className="mt-1 text-xs text-[#87949d]">{label}</figcaption>
    </figure>
  );
}
