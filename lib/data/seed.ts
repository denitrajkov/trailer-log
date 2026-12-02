import type { AuditEvent, Company, DemoUser, Driver, DamageReport, Handoff, Trailer, ActivityEvent } from "./types";

export const company: Company = { id: "co-yopo", name: "Yopo Expedite", location: "Chicago, IL" };
export const users: DemoUser[] = [
  { id: "u-admin", company_id: company.id, name: "Morgan Blake", email: "morgan@yopo.com", role: "Admin", initials: "MB" },
  { id: "u-safety", company_id: company.id, name: "Alex Rivera", email: "alex@yopo.com", role: "Dispatcher / Safety", initials: "AR" },
  { id: "u-driver", company_id: company.id, name: "Jordan Smith", email: "jordan@yopo.com", role: "Driver", initials: "JS" },
];

const makes = ["Utility", "Wabash", "Great Dane", "Hyundai Translead", "Stoughton"];
const types = ["Dry Van", "Dry Van", "Dry Van", "Reefer"] as const;
const tirePositions = ["LF Outer", "LF Inner", "RF Inner", "RF Outer", "LR Outer", "LR Inner", "RR Inner", "RR Outer"];

let outCount = 0;
export const trailers: Trailer[] = Array.from({ length: 200 }, (_, i) => {
  // ~5 Out of Service, ~13 In Maintenance, up to 36 Checked Out (one driver each), rest In Yard
  let status: Trailer["status"] = i % 40 === 7 ? "Out of Service" : i % 16 === 3 ? "In Maintenance" : i % 5 === 1 ? "Checked Out" : "In Yard";
  if (status === "Checked Out") { if (outCount < 36) outCount += 1; else status = "In Yard"; }
  const driverNo = status === "Checked Out" ? outCount : 0;
  const type = types[i % types.length];
  const make = makes[i % makes.length];
  const treadBase = 6 + ((i * 3) % 6); // 6..11
  const lowTire = i % 13 === 5 ? (i % 2 ? 3 : 2) : 0; // ~15 trailers have one tire below 4/32
  return {
    company_id: company.id, id: `tr-${i + 1}`, unit: `TR-${1001 + i}`, status, type, make,
    model: type === "Reefer" ? "Cargobull 3000R" : i % 2 ? "4000DX" : "VANMAX", year: 2015 + (i % 11),
    vin: `1UYVS253${String(12 + i).padStart(2, "0")}P${String(1000000 + i).slice(-7)}`,
    plate: `IL${String(47000 + i)}`, length: 53, registrationExpiry: i % 9 === 0 ? "01/15/2027" : "04/30/2027",
    notes: i % 17 === 0 ? "Monitor rear door seal." : "No special notes.", currentDriverId: driverNo ? `d-${driverNo}` : undefined,
    tires: tirePositions.map((position, t) => {
      const tread = lowTire && t === 6 ? lowTire : Math.max(5, treadBase - (t % 4 === 0 ? 1 : 0));
      return { position, brand: ["Michelin", "Goodyear", "Bridgestone"][t % 3], size: "275/80R22.5", tread, history: [tread + 2, tread + 1, tread] };
    })
  };
});

export const drivers: Driver[] = Array.from({ length: 40 }, (_, i) => {
  const held = trailers.find((t) => t.currentDriverId === `d-${i + 1}`);
  return {
    company_id: company.id, id: `d-${i + 1}`, name: ["Jordan Smith", "Maria Garcia", "Darius Cole", "Kevin Patel", "Luis Ortega"][i % 5] + (i > 4 ? ` ${i + 1}` : ""),
    phone: `(312) 555-${String(1000 + i).padStart(4, "0")}`, status: !held && i % 4 === 0 ? "Off duty" as const : "Active" as const,
    currentTrailerId: held?.id, initials: `D${i + 1}`,
  };
});

export const damages: DamageReport[] = [
  { company_id: company.id, id: "DMG-1042", trailerId: "tr-3", title: "Right wall puncture", status: "Open", severity: "High", cost: 2850, reportedBy: "Jordan Smith", date: "11/28/2026", description: "12-inch puncture in right wall near rear axle." },
  { company_id: company.id, id: "DMG-1038", trailerId: "tr-18", title: "Rear door latch damage", status: "Under review", severity: "Medium", cost: 740, reportedBy: "Maria Garcia", date: "11/26/2026", description: "Latch housing bent after return." },
  { company_id: company.id, id: "DMG-1031", trailerId: "tr-72", title: "Roof panel dent", status: "Open", severity: "Low", cost: 420, reportedBy: "Darius Cole", date: "11/19/2026", description: "Dent above front curb-side corner." }
];

const checklistFor = (ok = true) => Object.fromEntries(
  ["Lights", "Doors", "Seals / locks", "Floor", "Roof", "Walls", "Landing gear", "Brakes / air lines", "Mud flaps", "Reflective tape"].map((k) => [k, { ok, note: "" }]),
);
const historic: Handoff[] = Array.from({ length: 80 }, (_, i) => {
  const trailer = trailers[(i * 5) % 200];
  return {
    company_id: company.id, id: `HO-${2050 - i}`, trailerId: trailer.id,
    driverId: `d-${1 + (i * 3) % 40}`, type: i % 2 ? "Check-in" : "Check-out",
    date: `2026-${String(10 - Math.floor(i / 20)).padStart(2, "0")}-${String(28 - (i % 28)).padStart(2, "0")}T12:00:00.000Z`,
    status: i % 8 === 0 ? "Pending review" : "Completed", createdBy: "Alex Rivera",
    odometer: 120000 + i * 731, checklist: checklistFor(i % 11 !== 0), tires: trailer.tires,
  } as Handoff;
});
/** One open Check-out for every checked-out trailer, so a Check-in always has something to compare against. */
const openCheckouts: Handoff[] = trailers.filter((t) => t.status === "Checked Out").map((t, n) => ({
  company_id: company.id, id: `HO-${3000 + n}`, trailerId: t.id, driverId: t.currentDriverId as string, type: "Check-out" as const,
  date: `2026-11-${String(10 + (n % 18)).padStart(2, "0")}T14:00:00.000Z`, status: "Completed" as const, createdBy: "Jordan Smith",
  odometer: 150000 + n * 913, destination: ["Milwaukee, WI", "Indianapolis, IN", "Detroit, MI", "St. Louis, MO"][n % 4],
  checklist: checklistFor(), tires: t.tires.map((x) => ({ ...x, tread: Math.min(32, x.tread + 1) })),
}));
export const handoffs: Handoff[] = [...openCheckouts, ...historic];

export const auditEvents: AuditEvent[] = [
  { company_id: company.id, id: "a-1", userId: "u-safety", userName: "Alex Rivera", action: "Damage report created", detail: "DMG-1042 — TR-1003", timestamp: "Nov 28, 2026, 10:42 AM", href: "/damages" },
  { company_id: company.id, id: "a-2", userId: "u-admin", userName: "Morgan Blake", action: "Trailer updated", detail: "TR-1018 tire threshold changed", timestamp: "Nov 28, 2026, 9:18 AM", href: "/trailers/tr-18" },
  { company_id: company.id, id: "a-3", userId: "u-driver", userName: "Jordan Smith", action: "Check-in completed", detail: "TR-1044 signed and submitted", timestamp: "Nov 27, 2026, 4:31 PM", href: "/trailers/tr-44" }
];

export const activities: ActivityEvent[] = [
  { id: "act-1", title: "TR-1003 damage reported", detail: "Right wall puncture · Alex Rivera", time: "12 min ago", tone: "red" },
  { id: "act-2", title: "TR-1044 checked in", detail: "Jordan Smith · Chicago yard", time: "38 min ago", tone: "green" },
  { id: "act-3", title: "Low tread alert", detail: "LR inner · 3/32 · TR-1058", time: "1 hr ago", tone: "orange" },
  { id: "act-4", title: "TR-1112 maintenance opened", detail: "Air line issue · Maria Garcia", time: "2 hrs ago", tone: "blue" }
];
