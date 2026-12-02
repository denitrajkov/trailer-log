import { jsPDF } from "jspdf";
import type { Customer, Handoff, Trailer } from "./data/types";
import type { DemoSettings } from "./data/defaults";
import { checklistIssues, compareBrakes, compareTires, fmtDelta, groupPhotos, tireCell } from "./compare";
import { fmtDuration, money } from "./format";
import { lpLabel } from "./states";
import { FEATURES } from "./features";

const W = 210, M = 14;

/** The built-in PDF fonts have no "→" or "−" glyph: write ASCII instead so nothing turns into garbage. */
const pdfText = (t: string) => t.replace(/\u2192/g, "->").replace(/\u2212/g, "-");

function builder(settings: DemoSettings, ref: string) {
  const pdf = new jsPDF();
  let y = 0;
  const header = () => {
    pdf.setFillColor(16, 36, 62);
    pdf.rect(0, 0, W, 22, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(16);
    pdf.text("TrailerLog", M, 14);
    pdf.setFontSize(9);
    pdf.text(`${settings.companyName} · ${ref}`, W - M, 14, { align: "right" });
    pdf.setTextColor(16, 36, 62);
    y = 34;
  };
  const room = (h: number) => { if (y + h > 285) { pdf.addPage(); header(); } };
  return {
    pdf,
    start: header,
    get y() { return y; },
    skip: (n: number) => { y += n; },
    room,
    big: (t: string) => { room(12); pdf.setFontSize(17); pdf.setFont("helvetica", "bold"); pdf.text(pdfText(t), M, y); pdf.setFont("helvetica", "normal"); y += 8; },
    title: (t: string) => { room(14); pdf.setFontSize(12); pdf.setFont("helvetica", "bold"); pdf.text(pdfText(t), M, y); pdf.setFont("helvetica", "normal"); y += 7; },
    line: (t: string, color?: [number, number, number], x = M) => {
      room(6);
      pdf.setFontSize(9);
      if (color) pdf.setTextColor(...color);
      pdf.text(pdfText(t), x, y);
      pdf.setTextColor(16, 36, 62);
      y += 5.5;
    },
    wrap: (t: string, size = 8) => {
      pdf.setFontSize(size);
      const lines = pdf.splitTextToSize(t, W - 2 * M) as string[];
      for (const l of lines) { room(5); pdf.text(pdfText(l), M, y); y += 4.2; }
      y += 2;
    },
    row: (cols: [string, number][], bold = false) => {
      room(6);
      pdf.setFontSize(9);
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      cols.forEach(([t, x], i) => pdf.text(pdfText(t), i === cols.length - 1 && x > 150 ? W - M : x, y, i === cols.length - 1 && x > 150 ? { align: "right" } : undefined));
      pdf.setFont("helvetica", "normal");
      y += 5.5;
    },
  };
}

type PdfOpts = { handoff: Handoff; trailer?: Trailer; driverName: string; settings: DemoSettings; previous?: Handoff };

function chargesTable(b: ReturnType<typeof builder>, h: Handoff) {
  if (!h.charges) return;
  b.title("Charges summary");
  b.row([["Item", M], ["Qty", 120], ["Rate", 140], ["Amount", 196]], true);
  for (const l of h.charges.lines) {
    const label = `${l.label}${l.flag ? ` [${l.flag}]` : ""}${l.waived ? " [WAIVED]" : ""}`;
    b.row([[label.length > 62 ? `${label.slice(0, 60)}…` : label, M], [`${l.qty} ${l.unit}`, 120], [money(l.rate), 140], [l.waived ? "$0.00" : money(l.amount), 196]]);
    if (l.reason) b.line(`   Reason: ${l.reason}`, [110, 110, 110]);
  }
  b.row([["GRAND TOTAL", M], ["", 120], ["", 140], [money(h.charges.total), 196]], true);
  b.skip(3);
}

/** Inspection report for a check-out or check-in (check-ins include the charges summary). */
export function downloadHandoffPdf({ handoff: h, trailer, driverName, settings, previous }: PdfOpts) {
  const b = builder(settings, h.id);
  const { pdf } = b;
  b.start();
  b.big(`${h.type} report`);
  b.line(`Department: ${h.department ?? "—"}    Status: ${h.type === "Check-out" ? "Check-out" : "Check-in"} / ${h.state ?? "—"}    Damage: ${h.damageReported ? "Damage Reported" : "No Damage"}`);
  b.line(`Location: ${h.location ?? "—"}    User: ${h.createdBy ?? "—"}    Created: ${new Date(h.date).toLocaleString("en-US")}`);
  b.line(`Duration: ${fmtDuration(h.durationSec)}    GPS: ${h.geo ? `${h.geo.lat.toFixed(5)}, ${h.geo.lng.toFixed(5)}` : "Location unavailable"}`);
  b.line(`Trailer: ${trailer?.unit ?? h.trailerId}${trailer ? ` · ${trailer.make} ${trailer.model}` : ""}    Driver: ${driverName}`);
  b.skip(3);

  if (h.rental) {
    const r = h.rental;
    b.title("Rental");
    b.line(`Customer: ${r.customerName}    Date of rent: ${r.dateOfRent}    Driver: ${r.driverName}    Driver truck #: ${r.driverTruck || "—"}`);
    b.line(`Unit #: ${r.unit}    VIN: ${r.vin}    Year: ${r.year}    Make: ${r.make}    LP #: ${lpLabel(r.plate, r.plateState)}`);
    b.line(`Weekly rent: ${money(r.weeklyRent)}${FEATURES.wearCharges ? `    Per 1/32 tire wear: ${money(r.tireRate)}    Per 1/8 brake wear: ${money(r.brakeRate)}` : ""}`);
    b.skip(3);
  }

  const BLUE: [number, number, number] = [20, 100, 170];
  if (previous) {
    const tc = compareTires(previous.tires, h.tires);
    b.title("Tires: check-out → check-in");
    b.line(tc.summary.label);
    tc.rows.forEach((r) => {
      const gauge = h.tires?.find((x) => x.position === r.position)?.gauge ? "  (gauge photo)" : "";
      const change = r.replaced ? "REPLACED" : r.delta === undefined ? "—" : r.delta === 0 ? "No change" : fmtDelta(r.delta, "32");
      b.line(`${r.position}   ${tireCell(r.out)}   →   ${tireCell(r.inn)}   [${change}]${gauge}`, r.replaced ? BLUE : r.delta !== undefined && r.delta < 0 ? [190, 50, 50] : undefined);
    });
    b.skip(2);
    if (h.brakes?.length) {
      const bc = compareBrakes(previous.brakes, h.brakes);
      b.title("Brakes: check-out → check-in");
      b.line(bc.summary.label);
      bc.rows.forEach((r) => {
        const change = r.replaced ? "REPLACED" : r.delta === undefined ? "—" : r.delta === 0 ? "No change" : fmtDelta(r.delta, "8");
        b.line(`${r.position}   ${r.out ?? "—"}/8   →   ${r.inn}/8   [${change}]`, r.replaced ? BLUE : r.delta !== undefined && r.delta < 0 ? [190, 50, 50] : undefined);
      });
      b.skip(2);
    }
  } else {
    b.title("Tires");
    (h.tires ?? []).forEach((t) => b.line(`${t.position}   ${tireCell(t)}${t.gauge ? "  (gauge photo)" : ""}`));
    b.skip(2);
    if (h.brakes?.length) {
      b.title("Brakes (lining remaining)");
      h.brakes.forEach((br) => b.line(`${br.position}   ${br.lining}/8`));
      b.skip(2);
    }
  }

  b.title("Checklist");
  Object.entries(h.checklist ?? {}).forEach(([k, v]) => b.line(`${v.ok ? "OK    " : "ISSUE "} ${k}: ${v.value ?? (v.ok ? "OK" : "Issue")}${v.note ? ` — ${v.note}` : ""}`, v.ok ? undefined : [190, 50, 50]));
  if (!Object.keys(h.checklist ?? {}).length) b.line("No checklist recorded");
  b.skip(2);
  if (h.damageTags?.length) {
    b.title("Damage tags");
    h.damageTags.forEach((d) => b.line(`• ${d}`, [190, 50, 50]));
    b.skip(2);
  }
  if (previous && checklistIssues(h.checklist).length) b.line(`${checklistIssues(h.checklist).length} checklist issue(s) recorded at check-in.`);

  if (h.type === "Check-in") chargesTable(b, h);

  b.title("Agreement");
  b.wrap(h.agreementText ?? settings.agreementText);
  b.line(`Agreed: ${h.agreed ? "Yes" : "No"}`);
  b.room(34);
  const sigY = b.y;
  b.line("Driver signature", undefined);
  if (h.signature) { try { pdf.addImage(h.signature, h.signature.includes("svg") ? "PNG" : "PNG", M, sigY + 2, 60, 22); } catch { /* skip unsupported image */ } }
  else b.line(h.esign && !h.esign.signedAt ? "Pending eSign" : "Not signed");
  if (h.staffSignature) { try { pdf.addImage(h.staffSignature, "PNG", 110, sigY + 2, 60, 22); } catch { /* skip */ } }
  pdf.setFontSize(9);
  pdf.text("Staff signature", 110, sigY);
  b.skip(28);

  const groups = groupPhotos(h.photos);
  const angles = Object.keys(groups);
  if (angles.length) {
    b.title("Photos");
    const w = 56, ph = 42;
    let col = 0;
    for (const angle of angles) {
      for (const src of groups[angle]) {
        if (col === 0) b.room(ph + 10);
        const x = M + col * (w + 6);
        try { pdf.addImage(src, src.includes("png") ? "PNG" : "JPEG", x, b.y, w, ph); } catch { /* skip unreadable image */ }
        pdf.setFontSize(8);
        pdf.text(angle, x, b.y + ph + 4);
        col += 1;
        if (col === 3) { col = 0; b.skip(ph + 9); }
      }
    }
    if (col !== 0) b.skip(ph + 9);
  }
  pdf.save(`${h.type}-${trailer?.unit ?? "trailer"}-${h.id}.pdf`);
}

/** Rental invoice for a returned rental (the check-in carries the charges). */
export function downloadInvoicePdf(opts: { handoff: Handoff; trailer?: Trailer; customer?: Customer; settings: DemoSettings; checkout?: Handoff }) {
  const { handoff: h, trailer, customer, settings, checkout } = opts;
  const b = builder(settings, `Invoice ${h.id}`);
  const { pdf } = b;
  b.start();
  b.big("Rental Invoice");
  b.line(`${settings.companyName}`);
  b.line(`${settings.address}`);
  b.line(`${settings.phone} · ${settings.email}`);
  b.skip(3);
  const r = h.rental ?? checkout?.rental;
  b.title("Bill to");
  b.line(r?.customerName ?? "—");
  if (customer) {
    b.line(`${customer.contact}${customer.phone ? ` · ${customer.phone}` : ""}`);
    b.line(customer.address);
  }
  b.skip(2);
  b.line(`Invoice date: ${new Date().toLocaleDateString("en-US")}    Reference: ${h.id}${checkout ? ` (check-out ${checkout.id})` : ""}`);
  b.line(`Trailer: ${trailer?.unit ?? h.trailerId}    LP #: ${r ? lpLabel(r.plate, r.plateState) : "—"}    VIN: ${r?.vin ?? trailer?.vin ?? "—"}`);
  b.line(`Rented: ${checkout ? new Date(checkout.date).toLocaleDateString("en-US") : r?.dateOfRent ?? "—"}    Returned: ${new Date(h.date).toLocaleDateString("en-US")}    Driver: ${r?.driverName ?? "—"}`);
  b.skip(3);
  if (h.charges) chargesTable(b, h);
  else b.line("No charges recorded for this handoff.");
  b.skip(2);
  b.wrap(settings.invoiceFooter, 9);
  pdf.save(`Invoice-${trailer?.unit ?? "trailer"}-${h.id}.pdf`);
}
