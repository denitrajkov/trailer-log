import type { AuditEvent, BrakeReading, ChecklistAnswer, Company, Customer, DemoUser, Driver, Handoff, Issue, RentalInfo, TireReading, Trailer } from "./types";
import { DEFAULT_AGREEMENT, DEFAULT_CHECKLIST, DEFAULT_SETTINGS, BRAKE_POSITIONS, TIRE_POSITIONS } from "./defaults";
import { computeCharges } from "../charges";
import { gaugeSvg, photoSvg, signatureSvg } from "./placeholders";
import { US_STATES } from "../states";

export const company: Company = { id: "co-yopo", name: "Yopo Expedite Inc", location: "Chicago, IL" };
export const users: DemoUser[] = [
  { id: "u-admin", company_id: company.id, name: "Morgan Blake", email: "morgan@yopo.com", role: "Admin", initials: "MB" },
  { id: "u-safety", company_id: company.id, name: "Alex Rivera", email: "alex@yopo.com", role: "Dispatcher / Safety", initials: "AR" },
  { id: "u-driver", company_id: company.id, name: "Jordan Smith", email: "jordan@yopo.com", role: "Driver", initials: "JS" },
];

const DAY = 86_400_000;
const makes = ["Utility", "Wabash", "Great Dane", "Hyundai Translead", "Stoughton"];
const types = ["Dry Van", "Dry Van", "Dry Van", "Reefer"] as const;
const plateStates = ["ILLINOIS", "INDIANA", "WISCONSIN", "MICHIGAN", "MAINE", "OHIO", "IOWA"].filter((s) => US_STATES.includes(s));

/** yyyy-mm-dd, `offset` days from today (the compliance demo dates are relative to the first load). */
const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const yearBefore = (iso: string) => `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`;
/** H19416: showcase, everything valid (inspected 2 months ago). H19417: everything valid. H19418: registration expired 5 days ago. */
const COMPLIANCE = [
  { inspectionExpiry: inDays(305), registrationExpiry: inDays(365) },
  { inspectionExpiry: inDays(200), registrationExpiry: inDays(150) },
  { inspectionExpiry: inDays(120), registrationExpiry: inDays(-5) },
];

// Real demo photos (public/images/trailers/h19416, optimised JPEG), shared by every demo trailer.
const COVERS = ["cover.jpg", "cover-2.jpg", "cover-3.jpg"];
const IMG = "/images/trailers/h19416/";
const ANGLE_FILE: Record<string, string> = {
  Front: "front.jpg", "Rear doors (closed)": "rear-doors.jpg", "Left side": "left.jpg", "Right side": "right.jpg",
  "Interior (doors open)": "interior.jpg", "Tires – left side": "tire-left.jpg", "Tires – right side": "tire-right.jpg",
};
// tread-gauge proof photos, in the order 1LO 1LI 1RI 1RO 2LO 2LI 2RI 2RO; brake photos 1AL 1AR 2AL 2AR
const GAUGE_ORDER = ["1LO", "1LI", "1RI", "1RO", "2LO", "2LI", "2RI", "2RO"];
const BRAKE_ORDER = ["1AL", "1AR", "2AL", "2AR"];
const EXTRA_PHOTOS = Array.from({ length: 8 }, (_, i) => `${IMG}extra-${i + 1}.jpg`);

/** The demo starts with exactly three trailers. */
const UNITS = ["H19416", "H19417", "H19418"];
const STATUSES: Trailer["status"][] = ["In Yard", "Checked Out", "In Yard"];
export const trailers: Trailer[] = UNITS.map((unit, i) => {
  const status = STATUSES[i];
  const driverNo = status === "Checked Out" ? 2 : 0; // H19417 is rented to driver d-2 (one open rental per driver)
  const type = types[i % types.length];
  const make = makes[i % makes.length];
  const lowTire = i === 2 ? 3 : 0; // H19418 has one tire below 4/32
  const show = i === 0; // H19416: the "perfect" showcase trailer
  return {
    company_id: company.id, id: `tr-${i + 1}`, unit, status, type: show ? "Dry Van" : type, make: show ? "Wabash" : make,
    model: show ? "Dry Van Duraplate" : type === "Reefer" ? "Cargobull 3000R" : i % 2 ? "4000DX" : "VANMAX", year: show ? 2027 : 2015 + (i % 11),
    vin: show ? "1JJV532D6VL794542" : `1UYVS253${String(12 + i).padStart(2, "0")}P${String(1000000 + i).slice(-6)}`,
    plate: show ? "5587380" : String(5500000 + i * 37), plateState: show ? "MAINE" : plateStates[i % plateStates.length], length: 53, inspectionDate: show ? inDays(-60) : yearBefore(COMPLIANCE[i].inspectionExpiry), inspectionExpiry: COMPLIANCE[i].inspectionExpiry, registrationExpiry: COMPLIANCE[i].registrationExpiry,
    notes: "No special notes.", currentDriverId: driverNo ? `d-${driverNo}` : undefined,
    tires: TIRE_POSITIONS.map((position, t) => {
      // new-trailer defaults (Settings): every tire Michelin 12/32; H19418 keeps one worn tire for the low-tread demo
      const tread = lowTire && t === 6 ? lowTire : show ? (t % 2 ? 11 : 12) : DEFAULT_SETTINGS.defaultTread;
      return { position, brand: DEFAULT_SETTINGS.defaultTireBrand, size: "275/80R22.5", tread, history: [tread] };
    }),
    brakes: BRAKE_POSITIONS.map((position) => ({ position, lining: show ? 6 : DEFAULT_SETTINGS.defaultBrakeLining })),
    cover: `${IMG}${COVERS[i % COVERS.length]}`, photos: EXTRA_PHOTOS,
  };
});

/** Exactly five drivers. Handoffs, trailers and the driver list all refer to these records. */
const DRIVER_NAMES = ["Jordan Smith", "Maria Garcia", "Darius Cole", "Kevin Patel", "Luis Ortega"];
export const drivers: Driver[] = DRIVER_NAMES.map((name, i) => {
  const held = trailers.find((t) => t.currentDriverId === `d-${i + 1}`);
  return {
    company_id: company.id, id: `d-${i + 1}`, name,
    phone: `(312) 555-${String(1000 + i).padStart(4, "0")}`, status: !held && i === 4 ? ("Off duty" as const) : ("Active" as const),
    currentTrailerId: held?.id, initials: name.split(" ").map((w) => w[0]).join(""),
  };
});

/** The first customer is the default on every new Check-out. */
export const DEFAULT_CUSTOMER_ID = "c-1";
export const customers: Customer[] = [
  ["Yopo Expedite Inc", "Morgan Blake", "(312) 555-0100", "billing@yopoexpedite.com", "1200 W Pershing Rd, Chicago, IL 60609"],
  ["Lakeshore Freight LLC", "Dana Whitfield", "(312) 555-0141", "dispatch@lakeshorefreight.com", "410 N Michigan Ave, Chicago, IL"],
  ["Prairie Haulers Inc", "Tom Reyes", "(217) 555-0192", "tom@prairiehaulers.com", "88 County Rd 12, Springfield, IL"],
].map(([name, contact, phone, email, address], i) => ({ company_id: company.id, id: `c-${i + 1}`, name, contact, phone, email, address }));

const answers = (issue?: Record<string, string>, type?: Trailer["type"]): Record<string, ChecklistAnswer> =>
  Object.fromEntries(
    DEFAULT_CHECKLIST.filter((c) => c.label !== "Reefer unit" || type === "Reefer").map((c) => {
      const note = issue?.[c.label];
      const opt = note ? c.options.find((o) => o.issue) ?? c.options[0] : c.options.find((o) => o.label === "N/A") ?? c.options[0];
      return [c.label, { ok: !opt.issue, note: note ?? "", value: opt.label, severity: opt.issue ? ("Minor" as const) : undefined }];
    }),
  );
const rentalFor = (t: Trailer, n: number, driverName: string, dateOfRent: string): RentalInfo => {
  const c = customers[n % customers.length];
  return {
    customerId: c.id, customerName: c.name, dateOfRent, driverName, driverTruck: `T-${400 + n}`,
    unit: t.unit, vin: t.vin, year: t.year, make: t.make, plate: t.plate, plateState: t.plateState ?? "ILLINOIS",
    weeklyRent: n % 6 === 0 ? 375 : DEFAULT_SETTINGS.weeklyRent, tireRate: DEFAULT_SETTINGS.tireRate, brakeRate: DEFAULT_SETTINGS.brakeRate,
  };
};
const geo = (n: number) => ({ lat: 41.8369 + ((n * 13) % 10) / 1000, lng: -87.6847 + ((n * 7) % 10) / 1000, accuracy: 25 });
const withGauge = (tires: TireReading[]) => tires.map((x, i) => (i < 2 ? { ...x, gauge: gaugeSvg(x.tread) } : x));
const photosFor = (n: number, real = false) => DEFAULT_SETTINGS.photoAngles.map((a, i) => `${a}|${real && ANGLE_FILE[a] ? IMG + ANGLE_FILE[a] : photoSvg(a, 200 + ((n + i) * 17) % 120)}`);
const realGauges = (tires: TireReading[]) => tires.map((x) => (GAUGE_ORDER.includes(x.position) ? { ...x, gauge: `${IMG}tire-gauge-${GAUGE_ORDER.indexOf(x.position) + 1}.jpg` } : x));
const realBrakes = (brakes: BrakeReading[]) => brakes.map((b) => (BRAKE_ORDER.includes(b.position) ? { ...b, photo: `${IMG}brake-${BRAKE_ORDER.indexOf(b.position) + 1}.jpg` } : b));

// Closed rentals: a Check-out and its matching Check-in, with wear charges
const yard = trailers.filter((t) => t.status === "In Yard");
const closed: Handoff[] = Array.from({ length: 4 }, (_, n) => {
  const t = n === 0 ? yard[0] : yard[1]; // the only H19416 rental is n = 0 (the showcase rental)
  const show = n === 0;
  const real = true;
  const d = drivers[(n * 3) % drivers.length];
  const outAt = show ? Math.round((Date.now() - 21 * DAY) / 3_600_000) * 3_600_000 : Date.UTC(2026, 8, 1, 14) + n * 12 * DAY;
  const days = show ? 14 : 5 + ((n * 3) % 12);
  const inAt = outAt + days * DAY + (n % 5) * 3_600_000;
  const rental = rentalFor(t, n, d.name, new Date(outAt).toISOString().slice(0, 10));
  // position 1RO of every 7th rental came back with a new Bridgestone
  const inTires: TireReading[] = t.tires.map((x, idx) => (!show && n % 7 === 0 && idx === 0 ? { ...x, brand: "Bridgestone", replaced: true, replacedFrom: { brand: "Michelin", size: x.size, tread: Math.max(2, x.tread - 4) } } : x));
  const outTires: TireReading[] = inTires.map((x, idx) => {
    const replaced = !show && n % 7 === 0 && idx === 0;
    const w = show ? idx % 2 : (n + idx) % 5 === 0 ? 3 : (n + idx) % 3 === 0 ? 1 : 0;
    // a replaced position left the yard with an old, worn Michelin
    return replaced ? { ...x, brand: "Michelin", replaced: undefined, replacedFrom: undefined, tread: Math.max(2, x.tread - 4) } : { ...x, tread: x.tread + w };
  });
  // brake 1AL of the first rental was replaced (worn to 3/8 on the way out, new 8/8 on the way back)
  const inBrakes: BrakeReading[] = (t.brakes as BrakeReading[]).map((b, idx) => (!show && n === 0 && idx === 1 ? { ...b, lining: 8, replaced: true } : b));
  const outBrakes = inBrakes.map((b, idx) => (show ? { position: b.position, lining: b.lining } : { position: b.position, lining: Math.min(8, b.lining + ((n + idx) % 4 === 0 ? 2 : n % 3 === 0 && idx === 1 ? 1 : 0)) }));
  const charges = computeCharges({ outDate: new Date(outAt).toISOString(), inDate: new Date(inAt).toISOString(), rental, outTires, inTires, outBrakes, inBrakes, rounding: DEFAULT_SETTINGS.rentRounding });
  const base = { company_id: company.id, trailerId: t.id, driverId: d.id, status: "Completed" as const, createdBy: "Alex Rivera", department: "Rental", location: "Chicago Yard", agreed: true, agreementText: DEFAULT_AGREEMENT, rental, signature: signatureSvg(d.name), staffSignature: signatureSvg("Alex Rivera"), geo: geo(n) };
  const out: Handoff = { ...base, id: `HO-${2001 + 2 * n}`, type: "Check-out", date: new Date(outAt).toISOString(), state: "Closed", linkedId: `HO-${2002 + 2 * n}`, durationSec: 540 + n * 41, damageReported: false, checklist: answers(undefined, t.type), tires: real ? realGauges(outTires) : outTires, brakes: real ? realBrakes(outBrakes) : outBrakes, photos: n < 3 || show ? photosFor(n, real) : [] };
  const inn: Handoff = {
    ...base, id: `HO-${2002 + 2 * n}`, type: "Check-in", date: new Date(inAt).toISOString(), state: "Closed", linkedId: out.id, durationSec: 420 + n * 53,
    damageReported: false, damageTags: [],
    checklist: answers(undefined, t.type), tires: real ? realGauges(inTires) : n < 5 ? withGauge(inTires) : inTires, brakes: real ? realBrakes(inBrakes) : inBrakes, photos: n < 3 ? photosFor(n + 5, real) : [], charges,
  };
  return [out, inn];
}).flat();

// Open rentals: one Check-out for every checked-out trailer
const open: Handoff[] = trailers.filter((t) => t.status === "Checked Out").map((t, n) => {
  const d = drivers.find((x) => x.id === t.currentDriverId) as Driver;
  const at = new Date(`2026-11-${String(10 + (n % 18)).padStart(2, "0")}T14:00:00.000Z`).toISOString();
  return {
    company_id: company.id, id: `HO-${3000 + n}`, trailerId: t.id, driverId: d.id, type: "Check-out" as const, date: at, status: "Completed" as const,
    state: "Open" as const, createdBy: "Jordan Smith", department: "Rental", location: "Chicago Yard", durationSec: 600 + n * 37, damageReported: false,
    geo: geo(n + 3), rental: rentalFor(t, n + 3, d.name, at.slice(0, 10)), agreed: true, agreementText: DEFAULT_AGREEMENT,
    signature: signatureSvg(d.name), staffSignature: signatureSvg("Jordan Smith"), checklist: answers(undefined, t.type),
    tires: realGauges(t.tires.map((x) => ({ ...x, tread: Math.min(32, x.tread + 1) }))), brakes: realBrakes((t.brakes as BrakeReading[]).map((b) => ({ ...b, lining: Math.min(8, b.lining + 1) }))),
    photos: n < 4 ? photosFor(n + 11, true) : [],
  };
});
export const handoffs: Handoff[] = [...open, ...closed];

// The demo starts with NO damages: no issue records, no damage events in the audit log, no damage charges.
export const issues: Issue[] = [];

const unitOf = (id: string) => trailers.find((t) => t.id === id)?.unit ?? id;
const stamp = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });
/** Seed audit log, newest first, derived from the seeded handoffs. */
export const auditEvents: AuditEvent[] = [
  ...open.map((h) => ({ at: h.date, user: users.find((u) => u.name === h.createdBy), action: "Check-out completed", detail: `${h.id} · ${unitOf(h.trailerId)} · ${h.rental?.customerName ?? ""}`, href: `/handoffs/${h.id}` })),
  ...closed.filter((h) => h.type === "Check-in").map((h) => ({ at: h.date, user: users.find((u) => u.name === h.createdBy), action: "Check-in completed", detail: `${h.id} · ${unitOf(h.trailerId)}`, href: `/handoffs/${h.id}` })),
]
  .sort((a, b) => b.at.localeCompare(a.at))
  .map((e, n) => ({ company_id: company.id, id: `a-${n + 1}`, userId: e.user?.id ?? "u-safety", userName: e.user?.name ?? "Alex Rivera", action: e.action, detail: e.detail, timestamp: stamp(e.at), href: e.href }));
