/* eslint-disable jsx-a11y/alt-text -- react-pdf Image is a PDF primitive, not an HTML img */
/* PDF documents (react-pdf). Loaded on demand from lib/pdf.ts, never during server rendering. */
import React from "react";
import { Document, Page, View, Text, Image, Svg, Rect, Path, StyleSheet, Font } from "@react-pdf/renderer";
import type { Charges, Handoff, Trailer, Customer } from "./data/types";
import { DEPARTMENT, type DemoSettings } from "./data/defaults";
import { brakeLevel, treadLevel, type Level } from "./data/settings";
import { checklistIssues, compareBrakes, compareTires, fmtDelta, groupPhotos, specLabel } from "./compare";
import { fmtDuration, money } from "./format";
import { lpLabel } from "./states";
import { FEATURES } from "./features";
import { decisionLabel } from "./review";
import { damageRows, driverTotal, payerLabel } from "./agreement";

Font.registerHyphenationCallback((w) => [w]);

/** Built-in PDF fonts are WinAnsi only: map the few characters that are not in it. */
export const t = (s: string | number | undefined | null) =>
  String(s ?? "")
    .replace(/−/g, "-")
    .replace(/→/g, "->")
    .replace(/…/g, "...")
    .replace(/[✓✔]/g, "x");

const C = {
  navy: "#0f1e3d",
  ink: "#111827",
  label: "#64748b",
  body: "#334155",
  line: "#94a3b8",
  hair: "#cbd5e1",
  box: "#f1f5f9",
  head: "#e2e8f0",
  blue: "#2563eb",
  green: "#16a34a",
  red: "#b91c1c",
  redSoft: "#fee2e2",
  amberInk: "#92400e",
  amberSoft: "#fef3c7",
  greenInk: "#166534",
  greenSoft: "#dcfce7",
  violet: "#6d28d9",
  violetSoft: "#ede9fe",
  accent: "#f59e0b",
};

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingHorizontal: 36, paddingBottom: 56, fontFamily: "Helvetica", fontSize: 9, color: C.ink },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandRow: { flexDirection: "row", alignItems: "center" },
  brandName: { fontSize: 15, fontFamily: "Helvetica-Bold", color: C.navy },
  company: { fontSize: 8, color: C.body, marginTop: 1 },
  docTitle: { fontSize: 13, fontFamily: "Helvetica-Bold", color: C.navy, textAlign: "right" },
  docMeta: { fontSize: 8.5, color: C.body, textAlign: "right", marginTop: 1.5 },
  band: { height: 6, marginTop: 8, marginBottom: 12 },
  footer: { position: "absolute", left: 36, right: 36, bottom: 24, borderTopWidth: 0.75, borderTopColor: C.line, paddingTop: 5, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: C.label },
  summary: { backgroundColor: C.box, borderWidth: 0.75, borderColor: C.line, borderRadius: 3, paddingTop: 8, paddingHorizontal: 10, paddingBottom: 4, marginBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "33.33%", paddingRight: 8, marginBottom: 7 },
  lbl: { fontSize: 6.5, color: C.label, textTransform: "uppercase", letterSpacing: 0.6 },
  val: { fontSize: 9.5, fontFamily: "Helvetica-Bold", color: C.ink, marginTop: 1 },
  section: { marginBottom: 12 },
  sTitle: { flexDirection: "row", alignItems: "center", backgroundColor: C.navy, borderRadius: 2, paddingVertical: 4, paddingHorizontal: 6, marginBottom: 5 },
  sMark: { width: 13, height: 13, borderRadius: 2, alignItems: "center", justifyContent: "center", marginRight: 6 },
  sMarkTxt: { color: "#ffffff", fontSize: 8, fontFamily: "Helvetica-Bold" },
  sTxt: { color: "#ffffff", fontSize: 9.5, fontFamily: "Helvetica-Bold", textTransform: "uppercase", letterSpacing: 0.8 },
  sSub: { color: "#cbd5e1", fontSize: 8, marginLeft: "auto" },
  table: { borderWidth: 0.75, borderColor: C.line },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.hair },
  th: { backgroundColor: C.head, borderBottomWidth: 1, borderBottomColor: C.line },
  td: { paddingVertical: 3.5, paddingHorizontal: 6, justifyContent: "center" },
  thTxt: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: C.body, textTransform: "uppercase", letterSpacing: 0.4 },
  tag: { marginLeft: 5, paddingVertical: 1, paddingHorizontal: 4, borderWidth: 0.75, borderColor: C.violet, backgroundColor: C.violetSoft, borderRadius: 2 },
  tagTxt: { fontSize: 6.5, fontFamily: "Helvetica-Bold", color: C.violet, letterSpacing: 0.4 },
  note: { fontSize: 8, fontFamily: "Helvetica-Oblique", color: C.red, marginTop: 1 },
  line: { marginBottom: 3 },
});

// ---------------------------------------------------------------- building blocks

function Logo() {
  return (
    <Svg width={26} height={26} viewBox="0 0 26 26">
      <Rect x={0} y={0} width={26} height={26} rx={6} fill={C.accent} />
      <Path d="M4 8 H16 V17 H4 Z" fill={C.navy} />
      <Path d="M16 11 H20.5 L23 14 V17 H16 Z" fill={C.navy} />
      <Rect x={7} y={16} width={4} height={4} rx={2} fill={C.accent} stroke={C.navy} strokeWidth={1.2} />
      <Rect x={17} y={16} width={4} height={4} rx={2} fill={C.accent} stroke={C.navy} strokeWidth={1.2} />
    </Svg>
  );
}

function Header({ settings, title, number, date, color }: { settings: DemoSettings; title: string; number: string; date: string; color: string }) {
  return (
    <View fixed>
      <View style={s.header}>
        <View style={s.brandRow}>
          <Logo />
          <View style={{ marginLeft: 8 }}>
            <Text style={s.brandName}>
              Trailer<Text style={{ color: "#c2410c" }}>Log</Text>
            </Text>
          </View>
          <View style={{ marginLeft: 14, paddingLeft: 12, borderLeftWidth: 0.75, borderLeftColor: C.line }}>
            <Text style={{ fontSize: 9.5, fontFamily: "Helvetica-Bold", color: C.ink }}>{t(settings.companyName)}</Text>
            <Text style={s.company}>{t(settings.address)}</Text>
            <Text style={s.company}>{t([settings.phone, settings.email].filter(Boolean).join(" · "))}</Text>
          </View>
        </View>
        <View>
          <Text style={s.docTitle}>{t(title)}</Text>
          <Text style={s.docMeta}>Report No. {t(number)}</Text>
          <Text style={s.docMeta}>{t(date)}</Text>
        </View>
      </View>
      <View style={[s.band, { backgroundColor: color }]} />
    </View>
  );
}

function Footer() {
  return (
    <View style={s.footer} fixed>
      <Text>Generated by TrailerLog · trailerlog.com</Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

function SectionTitle({ mark, color, children, sub }: { mark: string; color: string; children: string; sub?: string }) {
  return (
    <View style={s.sTitle} minPresenceAhead={60}>
      <View style={[s.sMark, { backgroundColor: color }]}>
        <Text style={s.sMarkTxt}>{mark}</Text>
      </View>
      <Text style={s.sTxt}>{t(children)}</Text>
      {sub ? <Text style={s.sSub}>{t(sub)}</Text> : null}
    </View>
  );
}

type CellObj = { text: string; bg?: string; color?: string; bold?: boolean; tag?: string; note?: string; align?: "left" | "right" | "center" };
type Cell = string | CellObj;
type Col = { label: string; flex?: number; width?: number; align?: "left" | "right" | "center" };
type Row = { cells: Cell[]; bg?: string };

function Table({ cols, rows, wrap = false }: { cols: Col[]; rows: Row[]; wrap?: boolean }) {
  const cw = (c: Col) => (c.width ? { width: c.width } : { flex: c.flex ?? 1 });
  return (
    <View style={s.table} wrap={wrap}>
      <View style={[s.tr, s.th]} wrap={false}>
        {cols.map((c) => (
          <View key={c.label} style={[s.td, cw(c)]}>
            <Text style={[s.thTxt, { textAlign: c.align ?? "left" }]}>{t(c.label)}</Text>
          </View>
        ))}
      </View>
      {rows.map((r, i) => (
        <View key={i} style={[s.tr, r.bg ? { backgroundColor: r.bg } : {}, i === rows.length - 1 ? { borderBottomWidth: 0 } : {}]} wrap={false}>
          {r.cells.map((raw, j) => {
            const c: CellObj = typeof raw === "string" ? { text: raw } : raw;
            const align = c.align ?? cols[j].align ?? "left";
            return (
              <View key={j} style={[s.td, cw(cols[j]), c.bg ? { backgroundColor: c.bg } : {}]}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start" }}>
                  <Text style={{ fontFamily: c.bold ? "Helvetica-Bold" : "Helvetica", color: c.color ?? C.ink, fontSize: 9 }}>{t(c.text)}</Text>
                  {c.tag ? (
                    <View style={s.tag}>
                      <Text style={s.tagTxt}>{t(c.tag)}</Text>
                    </View>
                  ) : null}
                </View>
                {c.note ? <Text style={s.note}>{t(c.note)}</Text> : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const LEVEL: Record<Level, { bg: string; ink: string; word: string }> = {
  good: { bg: C.greenSoft, ink: C.greenInk, word: "OK" },
  warn: { bg: C.amberSoft, ink: C.amberInk, word: "WATCH" },
  low: { bg: C.redSoft, ink: C.red, word: "LOW" },
};

// ---------------------------------------------------------------- report

const fmtVideoDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, "0")}`;
export type PhotoItem = { src: string; caption: string; damage?: boolean };
export type ReportData = {
  handoff: Handoff;
  trailer?: Trailer;
  driverName: string;
  settings: DemoSettings;
  previous?: Handoff;
  /** every image already converted to PNG/JPEG data URLs */
  photos: PhotoItem[];
  /** walk-around video thumbnail frame, converted to PNG/JPEG */ videoPoster?: string;
  /** 4 frames of the 360 view (start, 25%, 50%, 75%) as JPEG data URLs */ videoFrames?: string[];
  signature?: string;
  staffSignature?: string;
  tz: (iso: string) => string;
};

const isEquipment = (settings: DemoSettings, label: string) => {
  const it = settings.checklist.find((c) => c.label === label);
  return it?.group ? it.group === "Equipment" : /inflation|skirt|gps|box condition|reefer/i.test(label);
};

function resultCell(v: { ok: boolean; value?: string; note?: string; known?: boolean; severity?: string }): CellObj {
  const label = v.value ?? (v.ok ? "OK" : "Issue");
  if (v.known) return { text: "KNOWN MINOR DAMAGE", bold: true, color: C.amberInk, note: v.note ? `"${v.note}"` : undefined };
  if (!v.ok) return { text: `${(v.severity ?? "Minor").toUpperCase()} - ${/^issue$/i.test(label) ? "ISSUE" : label}`, bold: true, color: C.red, note: v.note ? `"${v.note}"` : undefined };
  if (/^n\/?a$/i.test(label)) return { text: "N/A", color: "#64748b" };
  return { text: label, bold: true, color: C.greenInk };
}

function Summary({ d }: { d: ReportData }) {
  const { handoff: h, trailer, settings } = d;
  const r = h.rental;
  const pairs: [string, string][] = [
    ["Unit #", r?.unit ?? trailer?.unit ?? h.trailerId],
    ["VIN", r?.vin ?? trailer?.vin ?? "—"],
    ["Year / Make", `${r?.year ?? trailer?.year ?? "—"} / ${r?.make ?? trailer?.make ?? "—"}`],
    ["LP # / State", r ? lpLabel(r.plate, r.plateState) : trailer ? lpLabel(trailer.plate, trailer.plateState) : "—"],
    ["Customer", r?.customerName ?? "—"],
    ["Driver", r?.driverName ?? d.driverName],
    ["Driver truck #", r?.driverTruck || "—"],
    ["Department", DEPARTMENT],
    ["Location", h.location ?? settings.location],
    ["Performed by", h.createdBy ?? "—"],
    ["Duration", fmtDuration(h.durationSec)],
    ["Status", `${h.state ?? (h.type === "Check-out" ? "Open" : "Closed")} · ${h.status}`],
  ];
  const extra = [
    r ? `Date of rent ${r.dateOfRent} · Weekly rent ${money(r.weeklyRent)}${FEATURES.wearCharges ? ` · ${money(r.tireRate)} per 1/32 tire · ${money(r.brakeRate)} per 1/8 brake` : ""}` : "",
    `GPS ${h.geo ? `${h.geo.lat.toFixed(5)}, ${h.geo.lng.toFixed(5)}` : "unavailable"}`,
    h.damageReported ? "DAMAGE REPORTED" : "No damage reported",
  ].filter(Boolean);
  return (
    <View style={s.summary} wrap={false}>
      <View style={s.grid}>
        {pairs.map(([k, v]) => (
          <View key={k} style={s.cell}>
            <Text style={s.lbl}>{t(k)}</Text>
            <Text style={s.val}>{t(v)}</Text>
          </View>
        ))}
      </View>
      <Text style={{ fontSize: 8, color: C.body, marginBottom: 5, paddingTop: 4, borderTopWidth: 0.5, borderTopColor: C.hair }}>{t(extra.join("   |   "))}</Text>
    </View>
  );
}

export function ReportDocument({ d }: { d: ReportData }) {
  const { handoff: h, settings, previous } = d;
  const isIn = h.type === "Check-in";
  const color = isIn ? C.green : C.blue;
  const tc = previous ? compareTires(previous.tires, h.tires) : null;
  const bc = previous ? compareBrakes(previous.brakes, h.brakes) : null;
  const replacedTires = new Set(tc?.rows.filter((x) => x.replaced).map((x) => x.position));
  const replacedBrakes = new Set(bc?.rows.filter((x) => x.replaced).map((x) => x.position));

  const tireRows: Row[] = (h.tires ?? []).map((x) => {
    const lv = LEVEL[treadLevel(x.tread, settings)];
    const rep = replacedTires.has(x.position) || x.replaced;
    return {
      cells: [
        { text: x.position, bold: true },
        { text: x.brand || "—", tag: rep ? "REPLACED" : undefined },
        x.size || "—",
        { text: `${x.tread}/32  ${lv.word}`, bold: true, bg: lv.bg, color: lv.ink, align: "center" },
      ],
    };
  });
  const brakeRows: Row[] = (h.brakes ?? []).map((x) => {
    const lv = LEVEL[brakeLevel(x.lining, settings)];
    const rep = replacedBrakes.has(x.position) || x.replaced;
    return {
      cells: [
        { text: `${x.position}  (axle ${x.position[0]}, ${x.position[2] === "R" ? "right" : "left"})`, bold: true, tag: rep ? "REPLACED" : undefined },
        { text: `${x.lining}/8  ${lv.word}`, bold: true, bg: lv.bg, color: lv.ink, align: "center" },
      ],
    };
  });

  const entries = Object.entries(h.checklist ?? {});
  const equip = entries.filter(([k]) => isEquipment(settings, k));
  const rest = entries.filter(([k]) => !isEquipment(settings, k));
  const toRows = (list: typeof entries): Row[] => list.map(([k, v]) => ({ cells: [k, resultCell(v)], bg: v.ok ? undefined : v.known ? C.amberSoft : C.redSoft }));
  const issues = checklistIssues(h.checklist).length;

  const photoChunks: PhotoItem[][] = [];
  for (let i = 0; i < d.photos.length; i += 9) photoChunks.push(d.photos.slice(i, i + 9));

  const change = (delta: number | undefined, replaced: boolean, unit: "32" | "8"): CellObj =>
    replaced ? { text: "", tag: "REPLACED" } : delta === undefined ? { text: "-", color: C.label } : delta === 0 ? { text: "No change", color: C.label } : { text: fmtDelta(delta, unit), bold: true, color: delta < 0 ? C.red : C.greenInk };

  const printedDriver = h.rental?.driverName ?? d.driverName;
  const signedAt = h.esign?.signedAt ?? h.date;

  return (
    <Document title={`${h.type} report ${h.id}`} author="TrailerLog" creator="TrailerLog">
      <Page size="LETTER" style={s.page}>
        <Header settings={settings} title={isIn ? "TRAILER CHECK-IN REPORT" : "TRAILER CHECK-OUT REPORT"} number={h.id} date={d.tz(h.date)} color={color} />
        <Footer />

        <Summary d={d} />

        <View style={s.section} wrap={false}>
          <SectionTitle mark="T" color="#0ea5e9" sub={isIn ? "at check-in" : "at check-out"}>
            Tires
          </SectionTitle>
          <Table cols={[{ label: "Position", width: 120 }, { label: "Brand", flex: 2 }, { label: "Size", flex: 2 }, { label: "Tread", width: 110, align: "center" }]} rows={tireRows} />
        </View>

        {brakeRows.length > 0 && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="B" color="#f97316">
              Brakes
            </SectionTitle>
            <Table cols={[{ label: "Position", flex: 2 }, { label: "Lining in 8ths", width: 160, align: "center" }]} rows={brakeRows} />
          </View>
        )}

        {tc && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="=" color={C.violet}>
              Comparison with check-out
            </SectionTitle>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9.5, marginBottom: 4, color: C.navy }}>{t(`Tires: ${tc.summary.label}`)}</Text>
            <Table
              cols={[{ label: "Position", width: 60 }, { label: "Out", flex: 2 }, { label: "In", flex: 2 }, { label: "Change", width: 90, align: "right" }]}
              rows={tc.rows.map((r) => ({
                bg: r.replaced ? C.violetSoft : undefined,
                cells: [{ text: r.position, bold: true }, r.out ? `${specLabel(r.out)} · ${r.out.tread}/32` : "-", { text: `${specLabel(r.inn)} · ${r.inn.tread}/32`, bold: r.replaced }, change(r.delta, r.replaced, "32")],
              }))}
            />
            {bc && bc.rows.length > 0 && (
              <View style={{ marginTop: 8 }} wrap={false} break={false}>
                <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9.5, marginBottom: 4, color: C.navy }}>{t(`Brakes: ${bc.summary.label}`)}</Text>
                <Table
                  cols={[{ label: "Position", width: 60 }, { label: "Out", flex: 2 }, { label: "In", flex: 2 }, { label: "Change", width: 90, align: "right" }]}
                  rows={bc.rows.map((r) => ({
                    bg: r.replaced ? C.violetSoft : undefined,
                    cells: [{ text: r.position, bold: true }, r.out !== undefined ? `${r.out}/8` : "-", { text: `${r.inn}/8`, bold: r.replaced }, change(r.delta, r.replaced, "8")],
                  }))}
                />
              </View>
            )}
          </View>
        )}

        <View style={s.section}>
          <SectionTitle mark="C" color={C.green} sub={issues ? `${issues} new damage${issues === 1 ? "" : "s"}` : "no new damages"}>
            Checklist
          </SectionTitle>
          {rest.length ? <Table wrap cols={[{ label: "Item", flex: 2 }, { label: "Result", flex: 3 }]} rows={toRows(rest)} /> : <Text style={{ color: C.label }}>No checklist recorded.</Text>}
        </View>

        {h.release && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="!" color="#dc2626" sub="below the safe threshold">
              Released with low tread / brakes
            </SectionTitle>
            <Text style={{ fontWeight: 700, color: "#b91c1c" }}>{t(h.release.items.join(" · "))}</Text>
            <Text style={{ marginTop: 2 }}>{t(`Reason: ${h.release.reason}`)}</Text>
            <Text style={{ marginTop: 2, color: C.label, fontSize: 8 }}>{t(`Released anyway by ${h.release.by} on ${new Date(h.release.at).toLocaleString("en-US")}`)}</Text>
          </View>
        )}

        {!isIn && (h.knownIssues?.length ?? 0) > 0 && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="!" color="#d97706" sub={h.issueAck ? "acknowledged by the driver" : undefined}>
              Known damages at release
            </SectionTitle>
            <Table
              cols={[{ label: "Item", flex: 1 }, { label: "Severity", width: 60 }, { label: "Description", flex: 3 }, { label: "Reported", width: 80 }]}
              rows={h.knownIssues!.map((k) => ({ bg: C.amberSoft, cells: [{ text: k.item, bold: true }, { text: "MINOR", bold: true, color: C.amberInk }, k.note, new Date(k.reportedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })] }))}
            />
            <Text style={{ marginTop: 3, color: C.label, fontSize: 8 }}>{t("These minor damages were already open when the trailer left the yard. The driver is not charged for them.")}</Text>
          </View>
        )}

        {issues > 0 && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="!" color="#dc2626" sub={isIn ? "found at check-in" : "found at check-out"}>
              New damages
            </SectionTitle>
            <Table
              cols={isIn ? [{ label: "Item", flex: 1 }, { label: "Severity", width: 55 }, { label: "Description", flex: 3 }, { label: "Who pays", flex: 2 }] : [{ label: "Item", flex: 1 }, { label: "Severity", width: 60 }, { label: "Description", flex: 4 }]}
              rows={damageRows(h.checklist).map((i) => ({ bg: i.severity === "Major" ? C.redSoft : C.amberSoft, cells: [{ text: i.item, bold: true, color: C.red }, { text: i.severity.toUpperCase(), bold: true, color: i.severity === "Major" ? C.red : C.amberInk }, i.note || "-", ...(isIn ? [{ text: payerLabel(i), bold: i.payer === "driver" }] : [])] }))}
            />
            {isIn && <Text style={{ marginTop: 4, fontFamily: "Helvetica-Bold", fontSize: 10, color: C.navy }}>{t(`Total driver charges: ${money(driverTotal(damageRows(h.checklist)))}`)}</Text>}
          </View>
        )}

        {equip.length > 0 && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="E" color="#14b8a6">
              Equipment
            </SectionTitle>
            <Table cols={[{ label: "Item", flex: 2 }, { label: "Result", flex: 3 }]} rows={toRows(equip)} />
          </View>
        )}

        {(h.damageTags?.length ?? 0) > 0 && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="!" color="#dc2626">
              Damage tags
            </SectionTitle>
            {h.damageTags!.map((x, i) => (
              <Text key={i} style={{ color: C.red, fontFamily: "Helvetica-Bold", marginBottom: 2 }}>
                {t(`- ${x}`)}
              </Text>
            ))}
          </View>
        )}

        {h.review && <ReviewBlock h={h} tz={d.tz} />}

        {isIn && h.charges && <ChargesBlock charges={h.charges} />}

        {h.video && (
          <View style={s.section} wrap={false}>
            <SectionTitle mark="V" color="#8b5cf6">{d.videoFrames?.length ? "Walk-around snapshots" : "Walk-around video"}</SectionTitle>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {!d.videoFrames?.length && d.videoPoster && <Image src={d.videoPoster} style={{ width: 130, height: 73, objectFit: "cover", marginRight: 10, borderWidth: 0.75, borderColor: C.line, borderStyle: "solid" }} />}
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold" }}>{t(`Walk-around video recorded (${fmtVideoDuration(h.video.durationSec)}) — view in TrailerLog`)}</Text>
                <Text style={{ fontSize: 8, color: C.label, marginTop: 2 }}>{t(`${d.tz(h.video.recordedAt)} · ${h.video.recordedBy}`)}</Text>
              </View>
            </View>
            {!!d.videoFrames?.length && (
              <View style={{ flexDirection: "row", marginTop: 8, marginRight: -6 }}>
                {d.videoFrames.map((f, i) => (
                  <View key={i} style={{ width: "25%", paddingRight: 6 }}>
                    <Image src={f} style={{ width: "100%", height: 70, objectFit: "cover", borderWidth: 0.75, borderColor: C.line, borderStyle: "solid" }} />
                    <Text style={{ fontSize: 7, color: C.label, marginTop: 2 }}>{t(["Start", "25%", "50%", "75%"][i])}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {photoChunks.map((chunk, ci) => (
          <View key={ci} style={s.section} wrap={false} break={ci > 0}>
            <SectionTitle mark="P" color="#8b5cf6" sub={`${d.photos.length} photo${d.photos.length === 1 ? "" : "s"}`}>
              {ci === 0 ? "Photos" : "Photos (continued)"}
            </SectionTitle>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginRight: -10 }}>
              {chunk.map((p, i) => (
                <View key={i} style={{ width: "33.33%", paddingRight: 10, marginBottom: 10 }}>
                  <View style={{ borderWidth: p.damage ? 2.5 : 0.75, borderColor: p.damage ? "#dc2626" : C.line, borderStyle: "solid" }}>
                    <Image src={p.src} style={{ width: "100%", height: 108, objectFit: "cover" }} />
                  </View>
                  <Text style={{ fontSize: 7.5, marginTop: 2, color: p.damage ? C.red : C.body, fontFamily: p.damage ? "Helvetica-Bold" : "Helvetica" }}>{t(p.caption)}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        <View style={s.section} wrap={false}>
          <SectionTitle mark="S" color="#475569">
            Agreement and signatures
          </SectionTitle>
          <View style={{ borderWidth: 0.75, borderColor: C.line, padding: 8, marginBottom: 8 }}>
            <Text style={{ fontSize: 8, lineHeight: 1.4, color: C.body }}>{t(h.agreementText ?? settings.agreementText)}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 7 }}>
              <View style={{ width: 10, height: 10, borderWidth: 1, borderColor: C.ink, alignItems: "center", justifyContent: "center", marginRight: 5 }}>
                {h.agreed ? <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold", marginTop: -1 }}>X</Text> : null}
              </View>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>{h.agreed ? "Agreed by driver" : "Not agreed"}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row" }}>
            {(
              [
                ["Driver", d.signature, printedDriver, h.esign && !h.esign.signedAt ? "Pending eSign" : "Not signed"],
                ["Staff", d.staffSignature, h.createdBy ?? "—", "Not signed"],
              ] as const
            ).map(([role, img, name, empty], i) => (
              <View key={role} style={{ width: "50%", paddingRight: i === 0 ? 12 : 0, paddingLeft: i === 1 ? 12 : 0 }}>
                <Text style={s.lbl}>{role} signature</Text>
                <View style={{ height: 52, borderBottomWidth: 1, borderBottomColor: C.ink, justifyContent: "flex-end" }}>
                  {img ? <Image src={img} style={{ height: 48, objectFit: "contain", objectPositionX: 0 }} /> : <Text style={{ color: C.label, fontSize: 8, marginBottom: 3 }}>{empty}</Text>}
                </View>
                <Text style={{ fontFamily: "Helvetica-Bold", marginTop: 3 }}>{t(name)}</Text>
                <Text style={{ fontSize: 8, color: C.body }}>Date: {t(d.tz(signedAt))}</Text>
              </View>
            ))}
          </View>
        </View>
      </Page>
    </Document>
  );
}

const DECISION_STYLE: Record<string, { bg: string; ink: string }> = {
  "no-damage": { bg: C.greenSoft, ink: C.greenInk },
  "driver-charge": { bg: C.redSoft, ink: C.red },
  "not-driver": { bg: "#dbeafe", ink: "#1e40af" },
  maintenance: { bg: C.amberSoft, ink: C.amberInk },
};

function ReviewBlock({ h, tz }: { h: Handoff; tz: (iso: string) => string }) {
  const r = h.review!;
  const st = DECISION_STYLE[r.decision];
  return (
    <View style={s.section} wrap={false}>
      <SectionTitle mark="R" color="#2563eb">
        Review decision
      </SectionTitle>
      <View style={{ borderWidth: 0.75, borderColor: C.line }}>
        <View style={{ backgroundColor: st.bg, paddingVertical: 6, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: C.hair, flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 11, color: st.ink }}>{t(`DECISION: ${decisionLabel(r.decision).toUpperCase()}`)}</Text>
          {r.decision === "driver-charge" && r.amount !== undefined ? <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 11, color: st.ink }}>{money(r.amount)}</Text> : null}
        </View>
        <View style={{ padding: 8 }}>
          {r.reason ? <Text style={{ marginBottom: 3 }}>Reason: <Text style={{ fontFamily: "Helvetica-Bold" }}>{t(r.reason)}</Text></Text> : null}
          {r.note ? <Text style={{ marginBottom: 3 }}>Review note: <Text style={{ fontFamily: "Helvetica-Oblique" }}>{t(r.note)}</Text></Text> : null}
          <Text style={{ color: C.body, fontSize: 8 }}>Reviewed by {t(r.by)} · {t(tz(r.at))}</Text>
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- charges + invoice

function ChargesBlock({ charges }: { charges: Charges }) {
  return (
    <View style={s.section} wrap={false}>
      <SectionTitle mark="$" color="#16a34a">
        Charges summary
      </SectionTitle>
      <Table
        cols={[{ label: "Item", flex: 4 }, { label: "Qty", flex: 1.3 }, { label: "Rate", flex: 1.2, align: "right" }, { label: "Amount", flex: 1.2, align: "right" }]}
        rows={[
          ...charges.lines.map((l) => ({
            cells: [
              { text: `${l.label}${l.flag ? ` [${l.flag}]` : ""}${l.waived ? " [WAIVED]" : ""}`, note: l.reason ? `Reason: ${l.reason}` : undefined },
              `${l.qty} ${l.unit}`,
              { text: money(l.rate), align: "right" as const },
              { text: l.waived ? "$0.00" : money(l.amount), align: "right" as const },
            ],
          })),
          { bg: C.head, cells: [{ text: "GRAND TOTAL", bold: true }, "", "", { text: money(charges.total), bold: true, align: "right" }] },
        ]}
      />
    </View>
  );
}

export type InvoiceData = { handoff: Handoff; trailer?: Trailer; customer?: Customer; settings: DemoSettings; checkout?: Handoff };

export function InvoiceDocument({ d }: { d: InvoiceData }) {
  const { handoff: h, trailer, customer, settings, checkout } = d;
  const r = h.rental ?? checkout?.rental;
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { timeZone: settings.timeZone });
  const pairs: [string, string][] = [
    ["Invoice date", new Date().toLocaleDateString("en-US", { timeZone: settings.timeZone })],
    ["Reference", `${h.id}${checkout ? ` (check-out ${checkout.id})` : ""}`],
    ["Trailer", trailer?.unit ?? h.trailerId],
    ["LP # / State", r ? lpLabel(r.plate, r.plateState) : "—"],
    ["VIN", r?.vin ?? trailer?.vin ?? "—"],
    ["Driver", r?.driverName ?? "—"],
    ["Rented", checkout ? date(checkout.date) : r?.dateOfRent ?? "—"],
    ["Returned", date(h.date)],
  ];
  return (
    <Document title={`Invoice ${h.id}`} author="TrailerLog" creator="TrailerLog">
      <Page size="LETTER" style={s.page}>
        <Header settings={settings} title="RENTAL INVOICE" number={h.id} date={date(h.date)} color={C.navy} />
        <Footer />
        <View style={s.summary} wrap={false}>
          <Text style={[s.lbl, { marginBottom: 2 }]}>Bill to</Text>
          <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold", marginBottom: 2 }}>{t(r?.customerName ?? "—")}</Text>
          {customer && <Text style={{ color: C.body, marginBottom: 1 }}>{t([customer.contact, customer.phone].filter(Boolean).join(" · "))}</Text>}
          {customer && <Text style={{ color: C.body, marginBottom: 8 }}>{t(customer.address)}</Text>}
          <View style={s.grid}>
            {pairs.map(([k, v]) => (
              <View key={k} style={[s.cell, { width: "25%" }]}>
                <Text style={s.lbl}>{t(k)}</Text>
                <Text style={s.val}>{t(v)}</Text>
              </View>
            ))}
          </View>
        </View>
        {h.charges ? <ChargesBlock charges={h.charges} /> : <Text>No charges recorded for this handoff.</Text>}
        <Text style={{ fontSize: 8.5, color: C.body, lineHeight: 1.4 }}>{t(settings.invoiceFooter)}</Text>
      </Page>
    </Document>
  );
}

export { groupPhotos };
