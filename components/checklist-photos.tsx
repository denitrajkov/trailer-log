"use client";
import { useRef, useState } from "react";
import { Camera, Check, ChevronDown, ChevronRight, Plus, RefreshCw, Trash2, X } from "lucide-react";
import type { ChecklistAnswer, Issue, Severity } from "@/lib/data/types";
import type { ChecklistItem, ChecklistOption } from "@/lib/data/defaults";
import { compressImage } from "@/lib/image";
import { toast } from "@/lib/data/actions";
import { ConfirmDialog } from "@/components/confirm";
import { fmtDay, KNOWN_LABEL } from "@/lib/issues";
import { MSG, Req } from "@/components/field";

export type Photo = { angle: string; src: string };

const ISSUE_PREFIX = "Issue: ";
const EXTRA_PREFIX = "Extra";
const groupOf = (i: ChecklistItem) => i.group?.trim() || "Other";
/** short labels (OK / Issue / N/A) become a segmented control, longer ones a dropdown */
const isSegmented = (i: ChecklistItem) => i.options.every((o) => o.label.length <= 5);
const isIssuePhoto = (p: Photo) => p.angle.startsWith(ISSUE_PREFIX);
const isExtraPhoto = (p: Photo, required: string[]) => !required.includes(p.angle) && !isIssuePhoto(p);

/** Everything the step still needs, used by the step itself, the sticky bar and the Next button. */
/** The Reefer unit is only checked on Reefer trailers; every other type never sees it. */
export const visibleChecklist = (items: ChecklistItem[], trailerType?: string) => items.filter((i) => i.label !== "Reefer unit" || trailerType === "Reefer");

export function checklistStatus(items: ChecklistItem[], checklist: Record<string, ChecklistAnswer>, photos: Photo[], requiredAngles: string[]) {
  const unanswered = items.filter((i) => !checklist[i.label]).map((i) => i.label);
  const missingNotes = items.filter((i) => checklist[i.label] && !checklist[i.label].ok && !checklist[i.label].known && !checklist[i.label].note.trim()).map((i) => i.label);
  const missingPhotos = requiredAngles.filter((a) => !photos.some((p) => p.angle === a));
  const issues = items.filter((i) => checklist[i.label] && !checklist[i.label].ok && !checklist[i.label].known).length;
  const problems: string[] = [];
  if (unanswered.length) problems.push(`${unanswered.length} checklist item${unanswered.length === 1 ? "" : "s"} not answered (${unanswered.slice(0, 3).join(", ")}${unanswered.length > 3 ? "…" : ""})`);
  if (missingNotes.length) problems.push(`a note is required for ${missingNotes.join(", ")}`);
  if (missingPhotos.length) problems.push(`missing photo${missingPhotos.length === 1 ? "" : "s"}: ${missingPhotos.join(", ")}`);
  return {
    unanswered,
    missingNotes,
    missingPhotos,
    issues,
    photosDone: requiredAngles.length - missingPhotos.length,
    photosTotal: requiredAngles.length,
    /** number of separate things still missing (one per answer / note / photo) */
    fieldCount: unanswered.length + missingNotes.length + missingPhotos.length,
    complete: !problems.length,
    problems,
  };
}

const optionStyle = (o: ChecklistOption, on: boolean) =>
  on ? (o.issue ? "bg-danger-solid text-white" : o.label === "N/A" ? "bg-muted text-white" : "bg-ok-solid text-white") : "bg-white text-secondary hover:bg-accent-soft";

/**
 * Compact checklist + required-photo grid. The one component behind step 4 of both Check-out and Check-in.
 */
export function ChecklistPhotosStep({
  items,
  checklist,
  onChecklist,
  photos,
  onPhotos,
  onProcessing,
  requiredAngles,
  trailerType,
  incidents = [],
  known = {},
  defaultSeverity = () => "Minor",
  knownAtCheckout = [],
  showErrors = false,
}: {
  /** the user tried to continue: show what is still missing in red */
  showErrors?: boolean;
  items: ChecklistItem[];
  checklist: Record<string, ChecklistAnswer>;
  onChecklist: (next: Record<string, ChecklistAnswer>) => void;
  photos: Photo[];
  onPhotos: React.Dispatch<React.SetStateAction<Photo[]>>;
  onProcessing: (delta: number) => void;
  requiredAngles: string[];
  trailerType?: string;
  /** Check-out: open issues of the trailer by checklist item (shown locked as "Issue – known (open)"). */
  incidents?: Issue[];
  known?: Record<string, Issue>;
  /** default severity of an item when it is marked Issue (Settings) */
  defaultSeverity?: (label: string) => Severity;
  /** Check-in: items that were already recorded as known damages at check-out */
  knownAtCheckout?: string[];
}) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const pendingAngles = useRef(new Set<string>());
  const [removePhoto, setRemovePhoto] = useState<Photo | null>(null);
  const [view, setView] = useState<number | null>(null);
  const [caption, setCaption] = useState("");
  const [confirmClear, setConfirmClear] = useState<ChecklistItem[] | null>(null);
  const status = checklistStatus(items, checklist, photos, requiredAngles);

  const groups: { name: string; items: ChecklistItem[] }[] = [];
  for (const it of items) {
    const g = groups.find((x) => x.name === groupOf(it));
    if (g) g.items.push(it);
    else groups.push({ name: groupOf(it), items: [it] });
  }
  const groupSummary = (g: { items: ChecklistItem[] }) => {
    const answered = g.items.filter((i) => checklist[i.label]);
    const issues = answered.filter((i) => !checklist[i.label].ok && !checklist[i.label].known).length;
    const knownN = answered.filter((i) => checklist[i.label].known).length;
    if (issues) return { text: `${issues} issue${issues === 1 ? "" : "s"}`, tone: "text-danger-ink" };
    if (answered.length === g.items.length && knownN) return { text: `${g.items.length - knownN}/${g.items.length} OK · ${knownN} known`, tone: "text-warn-ink" };
    if (answered.length === g.items.length) return { text: `${g.items.length}/${g.items.length} OK`, tone: "text-ok-ink" };
    return { text: `${answered.length}/${g.items.length} answered`, tone: "text-muted" };
  };

  const choose = (item: ChecklistItem, o: ChecklistOption) =>
    onChecklist({ ...checklist, [item.label]: { category: checklist[item.label]?.category, condition: o.issue ? checklist[item.label]?.condition ?? "New" : undefined, issueId: o.issue ? checklist[item.label]?.issueId : undefined, ok: !o.issue, value: o.label, note: checklist[item.label]?.note ?? "", severity: o.issue ? (checklist[item.label]?.severity ?? defaultSeverity(item.label)) : undefined } });
  const addIncident = (category: string) => {
    let n = 2;
    while (items.some(i => i.label === category + " #" + n) || checklist[category + " #" + n]) n++;
    onChecklist({ ...checklist, [category + " #" + n]: { category, ok: false, condition: "New", value: "Issue", severity: defaultSeverity(category), note: "" } });
  };
  const setSeverity = (item: ChecklistItem, severity: Severity) => {
    const a = checklist[item.label];
    if (a) onChecklist({ ...checklist, [item.label]: { ...a, severity } });
  };
  const setNote = (item: ChecklistItem, note: string) => {
    const a = checklist[item.label];
    if (a) onChecklist({ ...checklist, [item.label]: { ...a, note } });
  };
  /** The OK answer used by "Mark all OK" for an item (Dry Vans use N/A where the item offers it). */
  const okOption = (it: ChecklistItem) => {
    const okOpts = it.options.filter((o) => !o.issue);
    return (trailerType === "Dry Van" ? okOpts.find((o) => o.label === "N/A") : undefined) ?? okOpts[0];
  };
  /** Items a bulk action can touch: known issues from check-out are locked and never change. */
  const bulkItems = (list: ChecklistItem[]) => list.filter((it) => !checklist[it.label]?.known);
  /** True when every touchable item is answered OK (at least one item). */
  const allOk = (list: ChecklistItem[]) => {
    const t = bulkItems(list);
    return t.length > 0 && t.every((it) => checklist[it.label]?.ok);
  };
  const hasDetail = (it: ChecklistItem) => !!checklist[it.label]?.note?.trim() || photos.some((p) => p.angle === `${ISSUE_PREFIX}${it.label}`);

  /** Mark OK: every item to its OK answer, except items already marked as an issue; folds the sections that are all OK. */
  const markOk = (list: ChecklistItem[]) => {
    const next = { ...checklist };
    for (const it of bulkItems(list)) {
      if (next[it.label] && !next[it.label].ok) continue;
      const pick = okOption(it);
      if (pick) next[it.label] = { ok: true, value: pick.label, note: next[it.label]?.note ?? "" };
    }
    onChecklist(next);
    setClosed((c) => ({ ...c, ...Object.fromEntries(groups.map((g) => [g.name, g.items.every((i) => next[i.label]?.ok)])) }));
  };
  /** Clear: every touchable item back to unanswered; the sections open again. */
  const clear = (list: ChecklistItem[]) => {
    const next = { ...checklist };
    const gone = bulkItems(list);
    for (const it of gone) delete next[it.label];
    onChecklist(next);
    onPhotos(photos.filter((p) => !gone.some((it) => p.angle === `${ISSUE_PREFIX}${it.label}`)));
    setClosed((c) => ({ ...c, ...Object.fromEntries(groups.filter((g) => g.items.some((i) => list.includes(i))).map((g) => [g.name, false])) }));
  };
  /** One click toggles; clearing asks first only when a note or photo would be lost. */
  const toggle = (list: ChecklistItem[]) => {
    if (!allOk(list)) return markOk(list);
    if (bulkItems(list).some(hasDetail)) return setConfirmClear(list);
    clear(list);
  };

  const addPhoto = async (angle: string, e: React.ChangeEvent<HTMLInputElement>, replaceIndex?: number) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const original = replaceIndex === undefined ? undefined : photos[replaceIndex];
    const exclusive = requiredAngles.includes(angle) || !!original;
    if (exclusive && pendingAngles.current.has(angle)) return toast("That photo is still processing.", "info");
    if (exclusive) pendingAngles.current.add(angle);
    onProcessing(1);
    try {
      const src = await compressImage(file);
      if (original) onPhotos(current => current.map(p => (p === original ? { angle: p.angle, src } : p)));
      else onPhotos(current => [...current.filter((p) => !requiredAngles.includes(angle) || p.angle !== angle), { angle, src }]);
    } catch {
      toast("Could not read that image", "error");
    } finally { pendingAngles.current.delete(angle); onProcessing(-1); }
  };
  const addExtra = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const angle = caption.trim() ? `${EXTRA_PREFIX}: ${caption.trim()}` : EXTRA_PREFIX;
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    onProcessing(1);
    try {
      const src = await compressImage(file);
      onPhotos(current => [...current, { angle, src }]);
      setCaption("");
    } catch {
      toast("Could not read that image", "error");
    } finally { onProcessing(-1); }
  };

  const viewed = view !== null ? photos[view] : undefined;
  const extras = photos.map((p, i) => ({ p, i })).filter(({ p }) => isExtraPhoto(p, requiredAngles));

  return (
    <div data-testid="checklist-step" className="lg:grid lg:grid-cols-[3fr_2fr] lg:items-start lg:gap-6">
      <ConfirmDialog open={!!removePhoto} title="Remove inspection photo?" detail="This photo will be removed from the draft." confirmLabel="Remove photo" onCancel={() => setRemovePhoto(null)}
        onConfirm={() => { onPhotos(current => current.filter(p => p !== removePhoto)); setRemovePhoto(null); setView(null); }} />
      <ConfirmDialog
        open={!!confirmClear}
        title="Clear these answers?"
        detail="Some items have a note or an issue photo. Clearing resets their answers and removes those notes and issue photos."
        confirmLabel="Clear"
        onCancel={() => setConfirmClear(null)}
        onConfirm={() => {
          if (confirmClear) clear(confirmClear);
          setConfirmClear(null);
        }}
      />
      <div className="min-w-0">
      {/* ---------- checklist ---------- */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Checklist<Req /></h2>
        <button
          onClick={() => toggle(items)}
          data-testid="mark-all-toggle"
          className={`h-9 rounded-lg px-3 text-sm font-semibold ${allOk(items) ? "border bg-white text-secondary" : "bg-ok-solid text-white"}`}
          title={allOk(items) ? "Resets every item to unanswered" : "Sets every item to OK; items already marked Issue stay as they are"}
        >
          {allOk(items) ? <X size={14} className="mr-1 inline" /> : <Check size={14} className="mr-1 inline" />}
          {allOk(items) ? "Clear all" : "Mark all OK"}
        </button>
      </div>
      <div className="mt-3 overflow-hidden rounded-lg border">
        {groups.map((g) => {
          const sum = groupSummary(g);
          const isClosed = !!closed[g.name];
          return (
            <section key={g.name} aria-label={g.name} className="border-b last:border-0">
              <div className="flex h-10 items-center bg-tint pr-2">
              <button onClick={() => setClosed({ ...closed, [g.name]: !isClosed })} aria-expanded={!isClosed} className="flex h-10 min-w-0 flex-1 items-center justify-between px-3 text-left text-sm font-semibold">
                <span className="flex items-center gap-1.5" data-testid={`group-${g.name}`}>
                  {isClosed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                  <span>
                    {g.name}{" "}
                    <span className={`text-xs font-semibold ${sum.tone}`}>· {sum.text}</span>
                  </span>
                </span>
              </button>
              <button onClick={() => toggle(g.items)} data-testid={`group-toggle-${g.name}`} aria-label={`${allOk(g.items) ? "Clear" : "All OK"}: ${g.name}`} className="h-7 shrink-0 rounded-md border bg-white px-2 text-xs font-semibold text-secondary">
                {allOk(g.items) ? "Clear" : "All OK"}
              </button>
              </div>
              {!isClosed &&
                g.items.map((it) => {
                  const a = checklist[it.label];
                  const category = a?.category ?? it.label;
                  const matches = incidents.filter(i => i.item === category);
                  const kn = a?.known ? matches.find(i => i.id === a.issueId) ?? known[it.label] : undefined;
                  const issue = !!a && !a.ok && !a.known;
                  const own = photos.map((p, i) => ({ p, i })).filter(({ p }) => p.angle === `${ISSUE_PREFIX}${it.label}`);
                  return (
                    <div key={it.id} data-item={it.label} className="border-t px-3">
                      <div className="flex min-h-12 items-center justify-between gap-3 py-1">
                        <span className="text-sm font-medium">{it.label}</span>
                        {kn ? (
                          <span data-testid={`known-${it.label}`} className="shrink-0 rounded-full border border-warn-line bg-warn-soft px-3 py-1 text-xs font-semibold text-warn-ink">{KNOWN_LABEL}</span>
                        ) : isSegmented(it) ? (
                          <div role="group" aria-label={it.label} data-invalid={showErrors && !a ? "true" : undefined} aria-describedby={showErrors && !a ? `ans-${it.id}` : undefined} className="inline-flex shrink-0 overflow-hidden rounded-lg border">
                            {it.options.map((o) => (
                              <button
                                key={o.label}
                                aria-pressed={a?.value === o.label}
                                onClick={() => choose(it, o)}
                                className={`h-9 border-r px-3 text-xs font-semibold last:border-r-0 ${optionStyle(o, a?.value === o.label)}`}
                              >
                                {o.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <select
                            aria-label={it.label}
                            aria-invalid={showErrors && !a ? true : undefined}
                            aria-describedby={showErrors && !a ? `ans-${it.id}` : undefined}
                            value={a?.value ?? ""}
                            onChange={(e) => {
                              const o = it.options.find((x) => x.label === e.target.value);
                              if (o) choose(it, o);
                            }}
                            className={`h-9 max-w-[55%] shrink-0 rounded-lg border px-2 text-xs font-semibold ${issue ? "border-danger-line bg-danger-soft text-danger-ink" : a ? "border-ok-line bg-ok-soft text-ok-ink" : "bg-white text-secondary"}`}
                          >
                            <option value="">Select…</option>
                            {it.options.map((o) => (
                              <option key={o.label}>{o.label}</option>
                            ))}
                          </select>
                        )}
                      </div>
                      {showErrors && !a && <p id={`ans-${it.id}`} className={`${MSG} -mt-1 mb-2 text-right`}>Select an answer for {it.label}</p>}
                      {(kn || issue) && <button type="button" className="mb-2 min-h-10 text-sm font-semibold text-link underline" onClick={() => addIncident(category)}>+ Separate damage · {category}</button>}
                      {kn && (
                        <div className="mb-2 rounded-lg border border-warn-line bg-warn-soft/60 p-2.5 text-sm">
                          <p className="font-medium text-warn-ink">{kn.note}</p>
                          <p className="mt-0.5 text-xs text-secondary"><span className="mr-1 rounded-full border border-warn-line bg-warn-soft px-1.5 py-0.5 text-[10px] font-bold text-warn-ink">Can rent</span>{kn.id}, reported {fmtDay(kn.reportedAt)} by {kn.reportedBy}. Not charged to this driver; the driver&apos;s signature acknowledges it.</p>
                          {kn.photos.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {kn.photos.slice(0, 4).map((src, n) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img key={n} src={src} alt={`${it.label} original issue photo`} className="h-12 w-16 rounded object-cover" />
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      {issue && (
                        <div className="mb-2 rounded-lg bg-danger-soft/70 p-2.5" data-testid={`issue-${it.label}`}>
                          {!!matches.length && <label className="mb-2 block text-sm font-semibold">
                            Damage identification
                            <select className="mt-1 block h-11 w-full min-w-0 rounded border bg-white px-2 text-sm" aria-label={it.label + " damage identification"}
                              value={a.issueId ? a.condition + ":" + a.issueId : "New"}
                              onChange={e => {
                                const [kind, id] = e.target.value.split(":");
                                const condition = kind as ChecklistAnswer["condition"];
                                onChecklist({...checklist, [it.label]: {...a, condition, issueId:id, severity:condition === "Existing" ? matches.find(i => i.id === id)?.severity : a.severity}});
                              }}>
                              <option value="New">New · separate damage</option>
                              {matches.map(i => <optgroup key={i.id} label={i.id + " · " + i.note}>
                                <option value={"Existing:" + i.id}>Existing · {i.id} · {i.note}</option>
                                <option value={"Worsened:" + i.id}>Worsened · {i.id} · {i.note}</option>
                              </optgroup>)}
                            </select>
                          </label>}
                          {a.condition !== "Existing" && <div role="group" aria-label={`${it.label} can rent`} className="mb-2">
                            <p className="text-xs font-semibold text-secondary">Can this trailer be rented out like this?</p>
                            <div className="mt-1.5 flex flex-wrap gap-2">
                              {(
                                [
                                  ["Minor", "Yes, it's cosmetic"],
                                  ["Major", "No, must be fixed first"],
                                ] as [Severity, string][]
                              ).map(([sv, label]) => {
                                const on = (a.severity ?? defaultSeverity(it.label)) === sv;
                                return (
                                  <button
                                    key={sv}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => setSeverity(it, sv)}
                                    className={`h-9 rounded-full border px-3 text-xs font-semibold ${on ? (sv === "Major" ? "border-danger-solid bg-danger-solid text-white" : "border-ok-solid bg-ok-solid text-white") : "bg-white text-secondary hover:bg-accent-soft"}`}
                                  >
                                    {sv === "Major" ? "✗ " : "✓ "}
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>}
                          <input
                            aria-label={`${it.label} note`}
                            placeholder="What is wrong? (required)"
                            value={a.note}
                            onChange={(e) => setNote(it, e.target.value)}
                            aria-invalid={showErrors && !a.note.trim() ? true : undefined}
                            aria-describedby={showErrors && !a.note.trim() ? `note-${it.id}` : undefined}
                            className="h-10 w-full rounded border bg-white px-2 text-sm"
                          />
                          {showErrors && !a.note.trim() && <p id={`note-${it.id}`} className={MSG}>Describe what is wrong</p>}
                          {knownAtCheckout.includes(category) && <p className="mt-2 text-[11px] font-semibold text-info-ink">Prior damage in this category at check-out. Compare the incident and photos.</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border bg-white px-3 text-xs font-medium">
                              <Camera size={14} />
                              Add photo
                              <input type="file" accept="image/*" capture="environment" aria-label={`Issue photo ${it.label}`} onChange={(e) => addPhoto(`${ISSUE_PREFIX}${it.label}`, e).then(() => undefined)} className="hidden" />
                            </label>
                            {own.map(({ p, i }) => (
                              <span key={i} className="relative">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={p.src} alt={`${it.label} issue photo`} className="h-9 w-12 rounded object-cover" />
                                <button aria-label={`Remove ${it.label} photo`} onClick={() => setRemovePhoto(photos[i])} className="absolute -right-1 -top-1 rounded-full bg-white p-0.5 shadow">
                                  <X size={10} />
                                </button>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </section>
          );
        })}
      </div>

      </div>

      {/* ---------- required photos ---------- */}
      <aside aria-label="Photos" className="mt-5 min-w-0 lg:sticky lg:top-36 lg:mt-0">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Photos<Req /></h2>
        <span data-testid="photo-progress" className={`text-sm font-semibold ${status.missingPhotos.length ? "text-secondary" : "text-ok-ink"}`}>
          {status.photosDone} of {status.photosTotal} required photos
        </span>
      </div>
      <progress aria-label="Required photo progress" className="mt-3 block h-2 w-full accent-ok-solid" max={status.photosTotal || 1} value={status.photosDone} />
      {status.missingPhotos.length ? (
        <label className="mt-3 flex min-h-14 cursor-pointer items-center gap-3 rounded-lg bg-navy px-4 text-sm font-semibold text-white focus-within:ring-4 focus-within:ring-info">
          <Camera size={22} /><span aria-live="polite">Next photo · {status.missingPhotos[0]}</span>
          <input aria-label="Capture next required photo" type="file" capture="environment" accept="image/*" className="sr-only" onChange={e => addPhoto(status.missingPhotos[0],e)}/>
        </label>
      ) : <p role="status" className="mt-3 rounded-lg bg-ok-soft p-3 text-sm font-semibold text-ok-ink">All required angles captured</p>}
      <p className="mt-2 text-xs text-secondary">Select any captured photo to enlarge or retake it.</p>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4">
        {requiredAngles.map((a) => {
          const idx = photos.findIndex((p) => p.angle === a);
          const p = idx >= 0 ? photos[idx] : undefined;
          return p ? (
            <button key={a} onClick={() => setView(idx)} aria-label={`View ${a} photo`} className="relative aspect-square overflow-hidden rounded-lg border border-ok-line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} alt={`${a} photo`} className="h-full w-full object-cover" />
              <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-ok-solid text-white">
                <Check size={12} />
              </span>
              <span className="absolute inset-x-0 bottom-0 truncate bg-white/90 px-1 py-0.5 text-center text-[10px] font-medium">{a}</span>
            </button>
          ) : (
            <label key={a} data-next={status.missingPhotos[0] === a} data-tile data-invalid={showErrors ? "true" : undefined} tabIndex={showErrors ? -1 : undefined} className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed bg-panel p-1 text-center text-muted hover:bg-accent-soft">
              <Camera size={20} />
              <span className="text-[11px] font-medium leading-tight">{a}</span>
              <input type="file" accept="image/*" capture="environment" aria-label={`Photo ${a}`} onChange={(e) => addPhoto(a, e)} className="hidden" />
            </label>
          );
        })}
        {extras.map(({ p, i }) => (
          <button key={i} onClick={() => setView(i)} aria-label={`View extra photo ${p.angle}`} className="relative aspect-square overflow-hidden rounded-lg border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.src} alt={p.angle} className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 truncate bg-white/90 px-1 py-0.5 text-center text-[10px] font-medium">{p.angle.replace(/^Extra:?\s*/, "") || "Extra"}</span>
          </button>
        ))}
        <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-info-line bg-panel p-1 text-center text-navy hover:bg-info-soft">
          <Plus size={20} />
          <span className="text-[11px] font-semibold leading-tight">Extra photo</span>
          <input type="file" accept="image/*" capture="environment" aria-label="Extra photo" onChange={addExtra} className="hidden" />
        </label>
      </div>
      {showErrors && status.missingPhotos.length > 0 && <p className={MSG} data-testid="photos-missing">{status.missingPhotos.length} required photo{status.missingPhotos.length === 1 ? "" : "s"} missing: {status.missingPhotos.join(", ")}</p>}
      <input value={caption} onChange={(e) => setCaption(e.target.value)} aria-label="Extra photo caption" placeholder="Caption for the next extra photo (optional), e.g. dent on left rear corner" className="mt-2 h-10 w-full rounded-lg border px-3 text-sm" />
      </aside>

      {viewed && view !== null && (
        <div role="dialog" aria-label={`${viewed.angle} photo`} onClick={() => setView(null)} className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-3xl rounded-xl bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewed.src} alt={viewed.angle} className="max-h-[68vh] w-full rounded-lg object-contain" />
            <p className="mt-2 text-center text-sm font-semibold">{viewed.angle}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <label className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-4 text-sm font-semibold">
                <RefreshCw size={14} />
                Retake
                <input type="file" accept="image/*" capture="environment" aria-label="Retake photo" onChange={(e) => addPhoto(viewed.angle, e, view).then(() => setView(null))} className="hidden" />
              </label>
              <button
                onClick={() => {
                  setRemovePhoto(viewed);
                  setView(null);
                }}
                className="flex h-10 items-center gap-1.5 rounded-lg border border-danger-line px-4 text-sm font-semibold text-danger-ink"
              >
                <Trash2 size={14} />
                Delete
              </button>
              <button onClick={() => setView(null)} className="h-10 rounded-lg bg-navy px-4 text-sm font-semibold text-white">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
