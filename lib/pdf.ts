import { jsPDF } from "jspdf";
import type { Handoff, Trailer } from "./data/types";
import { checklistIssues, groupPhotos, tireRows } from "./compare";

/** Builds and downloads a multi-page handoff report. */
export function downloadHandoffPdf(opts: {
  handoff: Handoff; trailer?: Trailer; driverName: string; companyName: string; previous?: Handoff;
}) {
  const { handoff, trailer, driverName, companyName, previous } = opts;
  const pdf = new jsPDF();
  const W = 210, M = 14;
  let y = 0;
  const header = () => {
    pdf.setFillColor(16, 36, 62);
    pdf.rect(0, 0, W, 22, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(16);
    pdf.text("TrailerLog", M, 14);
    pdf.setFontSize(9);
    pdf.text(`${companyName} · ${handoff.id}`, W - M, 14, { align: "right" });
    pdf.setTextColor(16, 36, 62);
    y = 34;
  };
  const room = (h: number) => { if (y + h > 285) { pdf.addPage(); header(); } };
  const title = (t: string) => { room(14); pdf.setFontSize(12); pdf.setFont("helvetica", "bold"); pdf.text(t, M, y); pdf.setFont("helvetica", "normal"); y += 7; };
  const line = (t: string, color?: [number, number, number]) => {
    room(6);
    pdf.setFontSize(9);
    if (color) pdf.setTextColor(...color);
    pdf.text(t, M, y);
    pdf.setTextColor(16, 36, 62);
    y += 5.5;
  };

  header();
  pdf.setFontSize(17);
  pdf.text(`${handoff.type} report`, M, y); y += 8;
  line(`Trailer: ${trailer?.unit ?? handoff.trailerId}${trailer ? ` · ${trailer.make} ${trailer.model} · ${trailer.plate}` : ""}`);
  line(`Driver: ${driverName}`);
  line(`Date: ${new Date(handoff.date).toLocaleString("en-US")}`);
  line(`Odometer / hub: ${handoff.odometer ?? "—"}    Destination: ${handoff.destination || "—"}`);
  line(`Recorded by: ${handoff.createdBy ?? "—"}    Status: ${handoff.status}`);
  y += 4;

  title("Inspection checklist");
  Object.entries(handoff.checklist ?? {}).forEach(([k, v]) =>
    line(`${v.ok ? "OK    " : "ISSUE "} ${k}${v.note ? ` — ${v.note}` : ""}`, v.ok ? undefined : [190, 50, 50]));
  if (!Object.keys(handoff.checklist ?? {}).length) line("No checklist recorded");
  y += 3;

  title(previous ? "Tire readings (change since check-out)" : "Tire readings");
  tireRows(previous?.tires, handoff.tires).forEach((r) =>
    line(`${r.position}: ${r.after}/32${r.delta !== undefined ? `   (check-out ${r.before}/32, ${r.delta >= 0 ? "+" : ""}${r.delta})` : ""}`,
      r.delta !== undefined && r.delta < 0 ? [190, 50, 50] : undefined));
  y += 3;

  if (handoff.damageTags?.length) {
    title("Damage tags");
    handoff.damageTags.forEach((d) => line(`• ${d}`, [190, 50, 50]));
    y += 3;
  }
  const issues = checklistIssues(handoff.checklist);
  if (previous && issues.length) { line(`${issues.length} checklist issue(s) recorded at check-in.`); y += 2; }

  const groups = groupPhotos(handoff.photos);
  const angles = Object.keys(groups);
  if (angles.length) {
    title("Photos");
    const w = 56, h = 42;
    let col = 0;
    for (const angle of angles) {
      for (const src of groups[angle]) {
        if (col === 0) room(h + 10);
        const x = M + col * (w + 6);
        try { pdf.addImage(src, src.includes("image/png") ? "PNG" : "JPEG", x, y, w, h); } catch { /* skip unreadable image */ }
        pdf.setFontSize(8);
        pdf.text(angle, x, y + h + 4);
        col += 1;
        if (col === 3) { col = 0; y += h + 9; }
      }
    }
    if (col !== 0) y += h + 9;
  }

  room(40);
  title("Driver signature");
  if (handoff.signature) { try { pdf.addImage(handoff.signature, "PNG", M, y, 60, 22); } catch { /* ignore */ } y += 24; }
  else line("No signature recorded");
  pdf.save(`${handoff.type}-${trailer?.unit ?? "trailer"}-${handoff.id}.pdf`);
}
