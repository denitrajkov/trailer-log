"use client";
import type { Handoff, TireReading } from "@/lib/data/types";
import { Fragment } from "react";
import { checklistIssues, groupPhotos, replacementText, tireRows } from "@/lib/compare";
import { getSettings, treadLevel, treadClasses, brakeLevel } from "@/lib/data/settings";

type Side = Pick<Handoff, "tires" | "brakes" | "photos" | "checklist" | "damageTags">;

/** Side-by-side Check-out vs Check-in comparison. */
export function HandoffComparison({ current, previous }: { current: Side; previous?: Handoff }) {
  const settings = getSettings();
  if (!previous) {
    return <p className="mt-3 text-sm text-[#87949d]">No matching check-out found for this trailer, so there is nothing to compare against.</p>;
  }
  const rows = tireRows(previous.tires as TireReading[] | undefined, current.tires);
  const brakeRows = (current.brakes ?? []).map((b) => {
    const prev = previous.brakes?.find((x) => x.position === b.position)?.lining;
    return { position: b.position, before: prev, after: b.lining, delta: prev === undefined ? undefined : b.lining - prev };
  });
  const before = groupPhotos(previous.photos);
  const after = groupPhotos(current.photos);
  const angles = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));
  const issues = checklistIssues(current.checklist);
  const oldIssues = new Set(checklistIssues(previous.checklist).map((i) => i.item));
  return (
    <div className="mt-4 space-y-5">
      <p className="text-sm text-[#87949d]">
        Compared with check-out <b>{previous.id}</b> · {new Date(previous.date).toLocaleString("en-US")}
      </p>
      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-[#fafbfc] text-xs text-[#87949d]">
            <tr>
              <th className="px-4 py-2">Tire</th>
              <th>Check-out</th>
              <th>Check-in</th>
              <th className="px-4">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Fragment key={r.position}>
                <tr className={r.replaced ? "bg-violet-50/60" : "border-b last:border-0"}>
                  <td className="px-4 py-2 font-medium">{r.position}</td>
                  <td>{r.before ?? "—"}/32</td>
                  <td>
                    <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${treadClasses[treadLevel(r.after, settings)]}`}>{r.after}/32</span>
                  </td>
                  <td className={`px-4 font-semibold ${r.delta !== undefined && r.delta < 0 ? "text-red-600" : "text-[#74828b]"}`}>
                    {r.replaced ? (
                      <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">Replaced</span>
                    ) : r.delta === undefined ? "—" : r.delta === 0 ? "No change" : `${r.delta > 0 ? "+" : ""}${r.delta}/32`}
                  </td>
                </tr>
                {r.replaced && (
                  <tr className="border-b bg-violet-50/60 last:border-0">
                    <td colSpan={4} className="px-4 pb-2 text-xs text-violet-900">{replacementText(r.replaced.from, r.replaced.to)}</td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {brakeRows.length > 0 && (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-[#fafbfc] text-xs text-[#87949d]">
              <tr>
                <th className="px-4 py-2">Brake</th>
                <th>Check-out</th>
                <th>Check-in</th>
                <th className="px-4">Change</th>
              </tr>
            </thead>
            <tbody>
              {brakeRows.map((r) => (
                <tr key={r.position} className="border-b last:border-0">
                  <td className="px-4 py-2 font-medium">{r.position}</td>
                  <td>{r.before ?? "—"}/8</td>
                  <td>
                    <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${treadClasses[brakeLevel(r.after, settings)]}`}>{r.after}/8</span>
                  </td>
                  <td className={`px-4 font-semibold ${r.delta !== undefined && r.delta < 0 ? "text-red-600" : "text-[#74828b]"}`}>
                    {r.delta === undefined ? "—" : r.delta === 0 ? "No change" : `${r.delta > 0 ? "+" : ""}${r.delta}/8`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {angles.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">Photos: check-out vs check-in</p>
          <div className="space-y-3">
            {angles.map((a) => (
              <div key={a}>
                <p className="mb-1 text-xs font-semibold text-[#74828b]">{a}</p>
                <div className="grid grid-cols-2 gap-3">
                  {[before[a]?.[0], after[a]?.[0]].map((src, i) =>
                    src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={i} src={src} alt={`${a} ${i ? "check-in" : "check-out"}`} className="h-36 w-full rounded-lg border object-cover" />
                    ) : (
                      <div key={i} className="grid h-36 place-items-center rounded-lg border border-dashed bg-[#fafbfc] text-xs text-[#98a3aa]">
                        No {i ? "check-in" : "check-out"} photo
                      </div>
                    ),
                  )}
                </div>
                <div className="mt-1 grid grid-cols-2 gap-3 text-center text-[10px] text-[#98a3aa]">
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
                <span className={oldIssues.has(i.item) ? "text-amber-700" : "font-semibold text-red-600"}>
                  {oldIssues.has(i.item) ? "Existing" : "New"}
                </span>{" "}
                · {i.item}
                {i.note ? ` — ${i.note}` : ""}
              </p>
            ))
          ) : (
            <p className="text-sm text-green-700">No issues</p>
          )}
        </div>
        <div className="rounded-lg border p-4">
          <p className="mb-2 text-sm font-semibold">Damage tags</p>
          {current.damageTags?.length ? (
            <div className="flex flex-wrap gap-2">
              {current.damageTags.map((t) => (
                <span key={t} className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                  {t}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-green-700">No damage tagged</p>
          )}
        </div>
      </div>
    </div>
  );
}
