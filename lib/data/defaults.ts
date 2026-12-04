/** Pure defaults (no storage access) so the seed data and settings can share them. */
export type ChecklistOption = { label: string; issue: boolean };
export type ChecklistItem = { id: string; label: string; options: ChecklistOption[]; /** default damage severity when the item is marked Issue (the user can change it) */ severity?: "Major" | "Minor"; /** section header in the wizard, e.g. "Exterior" */ group?: string };
/** The only department. Fixed: shown (locked) in the wizard and on every report. */
export const DEPARTMENT = "Rental";
export type VideoRule = "off" | "optional" | "required";
export type RentRounding = "up" | "nearest" | "exact";

export type DemoSettings = {
  companyName: string; location: string; timeZone: string; address: string; phone: string; email: string; invoiceFooter: string;
  greenThreshold: number; amberThreshold: number; brakeGreen: number; brakeAmber: number;
  photoAngles: string[]; yards: string[];
  weeklyRent: number; tireRate: number; brakeRate: number; rentRounding: RentRounding;
  /** walk-around video rule per handoff type, and the recording limit in seconds */ walkAroundOut: VideoRule; walkAroundIn: VideoRule; maxVideoSec: number;
  /** values pre-filled for a NEW trailer (tires and brakes); every value can be changed */ defaultTireBrand: string; defaultTread: number; defaultBrakeLining: number;
  /** Compliance: days before an inspection / registration date the trailer shows "Expiring soon" */ complianceWarnDays: number; /** Check-out: lock trailers with an expired inspection / registration */ blockExpiredCheckout: boolean;
  /** the ONE text every driver signs (Check-out and Check-in) */ agreementText: string; checklist: ChecklistItem[];
};

export const OK_ISSUE: ChecklistOption[] = [{ label: "OK", issue: false }, { label: "Issue", issue: true }];
export const EQUIPMENT: ChecklistOption[] = [
  { label: "Present, Good Condition", issue: false },
  { label: "Present, Damaged", issue: true },
  { label: "Not Present", issue: false },
];
export const BOX_CONDITION: ChecklistOption[] = [
  { label: "Clean no damage", issue: false },
  { label: "Dirty", issue: false },
  { label: "Damaged", issue: true },
];
export const OK_ISSUE_NA: ChecklistOption[] = [{ label: "OK", issue: false }, { label: "Issue", issue: true }, { label: "N/A", issue: false }];
const MAJOR = new Set(["Lights", "Doors", "Seals / locks", "Landing gear", "Brakes / air lines", "Reefer unit"]);
const item = (label: string, group: string, options: ChecklistOption[] = OK_ISSUE): ChecklistItem => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label, options, group, severity: MAJOR.has(label) ? "Major" : "Minor" });
/** Default severity of a checklist item (older saved checklists have none: fall back to the built-in default, else Minor). */
export const itemSeverity = (items: ChecklistItem[], label: string): "Major" | "Minor" => items.find((i) => i.label === label)?.severity ?? (MAJOR.has(label) ? "Major" : "Minor");

export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  item("Lights", "Exterior"), item("Roof", "Exterior"), item("Walls", "Exterior"), item("Mud flaps", "Exterior"), item("Reflective tape", "Exterior"),
  item("Doors", "Doors & box"), item("Seals / locks", "Doors & box"), item("Floor", "Doors & box"),
  item("Landing gear", "Running gear"), item("Brakes / air lines", "Running gear"),
  item("Inflation System", "Equipment", EQUIPMENT), item("Skirts", "Equipment", EQUIPMENT), item("GPS Tracking device", "Equipment", EQUIPMENT),
  item("Box Condition", "Equipment", BOX_CONDITION), item("Reefer unit", "Equipment", OK_ISSUE_NA),
];

export const DEFAULT_AGREEMENT =
  "I acknowledge the condition of the trailer as recorded above, including the listed damages. Any charges will be determined by the company and communicated to me.";

export const DEFAULT_SETTINGS: DemoSettings = {
  companyName: "Yopo Expedite Inc", location: "Chicago, IL", timeZone: "America/Chicago", address: "1200 W Pershing Rd, Chicago, IL 60609", phone: "(312) 555-0100", email: "billing@yopoexpedite.com",
  invoiceFooter: "Payment due within 15 days of invoice date. Thank you for renting with Yopo Expedite Inc.",
  greenThreshold: 6, amberThreshold: 4, brakeGreen: 5, brakeAmber: 3,
  photoAngles: ["Front", "Rear doors (closed)", "Left side", "Right side", "Interior (doors open)", "Tires – left side", "Tires – right side"],
  yards: ["Chicago Yard"],
  weeklyRent: 200, tireRate: 12, brakeRate: 25, rentRounding: "up",
  walkAroundOut: "optional", walkAroundIn: "optional", maxVideoSec: 120,
  defaultTireBrand: "Michelin", defaultTread: 12, defaultBrakeLining: 5,
  complianceWarnDays: 30, blockExpiredCheckout: true,
  agreementText: DEFAULT_AGREEMENT, checklist: DEFAULT_CHECKLIST,
};

export const TIRE_POSITIONS = ["1RO", "1RI", "1LO", "1LI", "2RO", "2RI", "2LO", "2LI"];
export const BRAKE_POSITIONS = ["1AR", "1AL", "2AR", "2AL"];
