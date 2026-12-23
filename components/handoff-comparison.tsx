"use client";
import type { Handoff, WalkAroundVideo } from "@/lib/data/types";
import { CompareLightbox, type ComparePair } from "./compare-lightbox";
import { Photo } from "@/components/photo";
import { useState } from "react";
import { WalkAroundPlayer } from "@/components/walkaround-video";
import { HandoffSpin } from "@/components/spin-viewer";
import { MediaTabs, type MediaTab } from "@/components/walkaround-media";
import { Columns2, Disc3, Gauge } from "lucide-react";
import { checklistIssues, compareBrakes, compareTires, fmtDelta, groupPhotos, specLabel } from "@/lib/compare";
import { getSettings, treadLevel, treadClasses, brakeLevel } from "@/lib/data/settings";

type Side = Pick<Handoff, "tires" | "brakes" | "photos" | "checklist" | "damageTags"> & { id?: string; video?: WalkAroundVideo; /** not saved yet (wizard) */ videoBlob?: Blob };

const REPLACED_BADGE = "rounded-full bg-rep-soft px-2.5 py-0.5 text-xs font-semibold text-rep-ink";

/**
 * Check-out vs Check-in comparison. The ONE component behind the wizard compare step and the report page;
 * the PDF uses the same compareTires / compareBrakes rows, so all three always show the same information.
 */
export function HandoffComparison({ current, previous }: { current: Side; previous?: Handoff }) {
  const settings = getSettings();
  const [zoom, setZoom] = useState<{ set: "photos" | "tires" | "brakes"; i: number } | null>(null);
  const [vtab, setVtab] = useState<MediaTab>("video");
  const [spinPos, setSpinPos] = useState(0);
  if (!previous) {
    return <p className="mt-3 text-sm text-muted">No matching check-out found for this trailer, so there is nothing to compare against.</p>;
  }
  const tires = compareTires(previous.tires, current.tires);
  const brakes = compareBrakes(previous.brakes, current.brakes);
  const before = groupPhotos(previous.photos);
  const after = groupPhotos(current.photos);
  const angles = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  // one before/after pair per angle and photo number, in display order; pairStart[a] = index of the angle's first pair
  const pairs: ComparePair[] = [];
  const pairStart: Record<string, number> = {};
  for (const a of angles) {
    const n = Math.max(before[a]?.length ?? 0, after[a]?.length ?? 0);
    pairStart[a] = pairs.length;
    for (let k = 0; k < n; k++) pairs.push({ angle: n > 1 ? `${a} · ${k + 1} of ${n}` : a, before: before[a]?.[k], after: after[a]?.[k] });
  }
  const issues = checklistIssues(current.checklist);
  // tread-gauge and brake proof photos, check-out vs check-in, one pair per position that has at least one photo
  const tirePairs: ComparePair[] = tires.rows
    .map((r) => ({ angle: `Tire ${r.position} · ${r.out ? `${r.out.tread}/32` : "—"} → ${r.inn.tread}/32`, before: previous.tires?.find((t) => t.position === r.position)?.gauge, after: current.tires?.find((t) => t.position === r.position)?.gauge }))
    .filter((p) => p.before || p.after);
  const brakePairs: ComparePair[] = brakes.rows
    .map((r) => ({ angle: `Brake ${r.position} · ${r.out ?? "—"}/8 → ${r.inn}/8`, before: previous.brakes?.find((b) => b.position === r.position)?.photo, after: current.brakes?.find((b) => b.position === r.position)?.photo }))
    .filter((p) => p.before || p.after);
  const pairSets = { photos: pairs, tires: tirePairs, brakes: brakePairs };
  const photoButton = (set: "tires" | "brakes", label: string) => {
    const i = pairSets[set].findIndex((p) => p.angle.startsWith(`${label} `));
    return i < 0 ? <span className="text-muted">—</span> : (
      <button type="button" onClick={() => setZoom({ set, i })} aria-label={`${label}: check-out vs check-in photo`} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold text-navy hover:bg-panel">
        <Columns2 size={13} aria-hidden /> Before / after
      </button>
    );
  };

  return (
    <div className="mt-3 space-y-4">
      <p className="text-sm text-muted">
        Compared with check-out <b>{previous.id}</b> · {new Date(previous.date).toLocaleString("en-US")}
      </p>

      {(previous.video || current.video) && (
        <div data-testid="video-comparison">
          <p className="text-sm font-semibold text-navy">Walk-around video</p>
          {(previous.video?.spinFrames || current.video?.spinFrames) && current.id && <MediaTabs tab={vtab} onTab={setVtab} />}
          {vtab === "spin" && current.id ? (
            <>
              <p className="mt-2 text-xs text-muted">Rotating one view rotates the other to the same position.</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2" data-testid="spin-comparison">
                {previous.video?.spinFrames ? <HandoffSpin handoffId={previous.id} label="Check-out" pos={spinPos} onPos={setSpinPos} /> : <p className="grid aspect-video place-items-center rounded-lg border bg-panel text-xs text-muted">No 360° view at check-out</p>}
                {current.video?.spinFrames ? <HandoffSpin handoffId={current.id} label="Check-in" pos={spinPos} onPos={setSpinPos} /> : <p className="grid aspect-video place-items-center rounded-lg border bg-panel text-xs text-muted">No 360° view at check-in</p>}
              </div>
            </>
          ) : (
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {previous.video ? <WalkAroundPlayer handoffId={previous.id} meta={previous.video} label="Check-out" /> : <p className="grid aspect-video place-items-center rounded-lg border bg-panel text-xs text-muted">No video at check-out</p>}
            {current.video ? <WalkAroundPlayer handoffId={current.id} blob={current.videoBlob} meta={current.video} label="Check-in" /> : <p className="grid aspect-video place-items-center rounded-lg border bg-panel text-xs text-muted">No video at check-in</p>}
          </div>
          )}
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="min-w-0">
        <p data-testid="tire-summary" className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-ok-soft text-ok-solid" aria-hidden>
            <Gauge size={13} />
          </span>
          {tires.summary.label}
        </p>
        <div tabIndex={0} className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[680px] text-left text-sm" aria-label="Tire comparison">
            <thead className="border-b bg-panel text-xs text-muted">
              <tr>
                <th className="px-4 py-2">Tire</th>
                <th>Check-out</th>
                <th>Check-in</th>
                <th className="px-4">Change</th>
                <th className="pr-4">Photo</th>
              </tr>
            </thead>
            <tbody>
              {tires.rows.map((r) => (
                <tr key={r.position} data-replaced={r.replaced} className={`border-b last:border-0 ${r.replaced ? "bg-rep-soft" : ""}`}>
                  <td className="px-4 py-2 font-medium">{r.position}</td>
                  <td className="py-2 pr-3">{r.out ? `${specLabel(r.out)} · ${r.out.tread}/32` : "—"}</td>
                  <td className="py-2 pr-3">
                    <span className={r.replaced ? "font-bold text-rep-ink" : ""}>
                      {specLabel(r.inn)} ·{" "}
                      <span className={`rounded border px-1.5 py-0.5 text-xs font-semibold ${treadClasses[treadLevel(r.inn.tread, settings)]}`}>{r.inn.tread}/32</span>
                    </span>
                  </td>
                  <td className={`px-4 font-semibold ${r.delta !== undefined && r.delta < 0 ? "text-danger-ink" : "text-muted"}`}>
                    {r.replaced ? <span className={REPLACED_BADGE}>Replaced</span> : r.delta === undefined ? "—" : r.delta === 0 ? "No change" : fmtDelta(r.delta, "32")}
                  </td>
                  <td className="py-1 pr-4">{photoButton("tires", `Tire ${r.position}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {brakes.rows.length > 0 && (
        <div className="min-w-0">
          <p data-testid="brake-summary" className="mb-2 flex items-center gap-2 text-sm font-semibold text-navy">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-warn-soft text-warn-solid" aria-hidden>
              <Disc3 size={13} />
            </span>
            {brakes.summary.label}
          </p>
          <div tabIndex={0} className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[540px] text-left text-sm" aria-label="Brake comparison">
              <thead className="border-b bg-panel text-xs text-muted">
                <tr>
                  <th className="px-4 py-2">Brake</th>
                  <th>Check-out</th>
                  <th>Check-in</th>
                  <th className="px-4">Change</th>
                <th className="pr-4">Photo</th>
                </tr>
              </thead>
              <tbody>
                {brakes.rows.map((r) => (
                  <tr key={r.position} data-replaced={r.replaced} className={`border-b last:border-0 ${r.replaced ? "bg-rep-soft" : ""}`}>
                    <td className="px-4 py-2 font-medium">{r.position}</td>
                    <td>{r.out !== undefined ? `${r.out}/8` : "—"}</td>
                    <td>
                      <span className={`rounded border px-1.5 py-0.5 text-xs font-semibold ${treadClasses[brakeLevel(r.inn, settings)]} ${r.replaced ? "font-bold" : ""}`}>{r.inn}/8</span>
                    </td>
                    <td className={`px-4 font-semibold ${r.delta !== undefined && r.delta < 0 ? "text-danger-ink" : "text-muted"}`}>
                      {r.replaced ? <span className={REPLACED_BADGE}>Replaced</span> : r.delta === undefined ? "—" : r.delta === 0 ? "No change" : fmtDelta(r.delta, "8")}
                    </td>
                    <td className="py-1 pr-4">{photoButton("brakes", `Brake ${r.position}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

      <CompareLightbox pairs={zoom ? pairSets[zoom.set] : []} index={zoom?.i ?? null} onIndex={(i) => zoom && setZoom({ ...zoom, i })} onClose={() => setZoom(null)} />
      {angles.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">Photos: check-out vs check-in</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {angles.map((a) => (
              <div key={a}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-muted">{a}</p>
                  <button type="button" onClick={() => setZoom({ set: "photos", i: pairStart[a] })} className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold text-navy hover:bg-panel">
                    <Columns2 size={13} aria-hidden /> Before / after
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[before[a], after[a]].map((list, i) => (
                    <div key={i} className="space-y-2">
                      {list?.length ? list.map((src,n) => {
                        const label = `${a} · ${i ? "Check-in" : "Check-out"} ${n+1} of ${list.length}`;
                        return <button key={n} type="button" aria-label={`Compare ${label}`} className="block w-full" onClick={() => setZoom({ set: "photos", i: pairStart[a] + n })}>
                          <Photo src={src} alt={label} className="h-28 w-full rounded-lg border bg-panel object-contain" />
                        </button>;
                      }) : <div className="grid h-28 place-items-center rounded-lg border border-dashed bg-panel text-xs text-muted">No {i ? "check-in" : "check-out"} photo</div>}
                    </div>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-2 gap-3 text-center text-[10px] text-muted">
                  <span>Check-out</span>
                  <span>Check-in</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <p className="mb-2 text-sm font-semibold">Checklist issues at check-in</p>
          {issues.length ? (
            issues.map((i) => (
              <p key={i.item} className="text-sm">
                <span className={i.condition === "Existing" ? "text-warn-ink" : "font-semibold text-danger-ink"}>
                  {current.checklist?.[i.item]?.condition ?? (current.id && previous.checklist?.[i.item]?.ok === false ? "Prior report · match unverified" : "New")} {i.issueId}
                </span>{" "}
                · {i.item}
                {i.note ? ` — ${i.note}` : ""}
              </p>
            ))
          ) : (
            <p className="text-sm text-ok-ink">No issues</p>
          )}
        </div>
        <div className="rounded-lg border p-4">
          <p className="mb-2 text-sm font-semibold">Damage tags</p>
          {current.damageTags?.length ? (
            <div className="flex flex-wrap gap-2">
              {current.damageTags.map((t) => (
                <span key={t} className="rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-danger-ink">
                  {t}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-ok-ink">No damage tagged</p>
          )}
        </div>
      </div>
    </div>
  );
}
